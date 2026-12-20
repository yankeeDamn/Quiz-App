'use strict';
const crypto=require('node:crypto');
const pre=require('./content-promotion-preflight.service');
const {isFullCglMock}=require('./ssc-full-mock-classifier');
const fail=(message,statusCode=409)=>Object.assign(new Error(message),{statusCode});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SLUG=/^[a-z0-9][a-z0-9-]{1,38}$/;
const HEX=/^[a-f0-9]{64}$/;
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function gate(env=process.env){
 const secret=env.CONTENT_PROMOTION_SECRET||'';
 const side=env.EXAMPRO_ENV;
 let dbHost='';
 try{const u=new URL(env.DATABASE_URL||'');if(['postgres:','postgresql:'].includes(u.protocol))dbHost=u.hostname;}catch{}
 const expected=env.CONTENT_PROMOTION_EXPECTED_DB_HOST||'',peer=env.CONTENT_PROMOTION_PEER_DB_HOST||'';
 const distinct=expected&&peer&&expected.replace('-pooler.','.')!==peer.replace('-pooler.','.');
 const enabled=secret.length>=48&&distinct&&dbHost===expected&&
   (side==='staging'?env.CONTENT_PROMOTION_SEND==='true':side==='production'&&env.CONTENT_PROMOTION_RECEIVE==='true');
 return {side,enabled:!!enabled};
}
function allowedActor(actor,env=process.env){
 return typeof actor==='string'&&actor.length<=255&&(env.CONTENT_PROMOTION_APPROVERS||'').split(',').map(e=>e.trim().toLowerCase()).filter(Boolean).includes(actor.toLowerCase());
}
function signature(envelope,secret){
 return crypto.createHmac('sha256',secret).update(JSON.stringify(envelope)).digest('hex');
}
function verify(envelope,sig,env=process.env,now=Date.now()){
 const g=gate(env);
 if(g.side!=='production'||!g.enabled)throw fail('Production publishing is disabled.',404);
 if(!envelope||!HEX.test(sig||'')||!crypto.timingSafeEqual(Buffer.from(sig,'hex'),Buffer.from(signature(envelope,env.CONTENT_PROMOTION_SECRET),'hex')))throw fail('Invalid publishing signature.',401);
 if(envelope.version!==1||envelope.issuer!=='exampro-staging'||envelope.audience!=='exampro-production'||!Number.isSafeInteger(envelope.issuedAt)||Math.abs(now-envelope.issuedAt)>120000||!allowedActor(envelope.actor,env))throw fail('Invalid or expired publishing authorization.',403);
 if(!UUID.test(envelope.requestId||'')||!['append','rollback','catalogue','manifest','history','inventory','draft-transfer','draft-publish','draft-status','draft-history','mock-transfer','mock-publish','mock-rollback','mock-status','mock-history'].includes(envelope.action))throw fail('Invalid publishing request.',400);
 return envelope;
}
function validateAppend(data){
 if(!data||!SLUG.test(data.targetId||'')||!HEX.test(data.targetRevision||'')||!Number.isInteger(data.sectionIndex)||!Array.isArray(data.questions)||!data.questions.length||data.questions.length>50)throw fail('Invalid append request.',400);
 pre.validateSelection(data.questions.map(q=>q?.id));
 const check=require('./content.service').checkQuestion;
 const rev=require('./question-workflow.service').revision;
 return data.questions.map(q=>{
   if(q.active!==true||q.topic_active!==true||q.access_tier!=='premium'||q.review_status!=='published'||typeof q.reviewed_by!=='string'||!q.reviewed_by.trim()||q.reviewed_by.length>255||!q.reviewed_at||!Number.isFinite(Date.parse(q.reviewed_at))||!HEX.test(q.revision||'')||rev(q)!==q.revision)throw fail('Question review or revision is invalid.');
   const checked=check(q);
   if(!checked.ok)throw fail(checked.error,400);
   return {...checked.value,id:q.id,reviewed_by:q.reviewed_by,reviewed_at:q.reviewed_at};
 });
}
function nextSections(snap,data,topic,rows){
 if(snap.manifest.revision!==data.targetRevision)throw fail('Production mock changed. Refresh its manifest and preview again.');
 const sections=structuredClone(snap.sections);
 if(!sections[data.sectionIndex]||sections[data.sectionIndex].parts.length>=12)throw fail('Target section is missing or has no spare range.');
 const ids=new Set(snap.manifest.questionIds),stems=new Set(snap.manifest.stemHashes);
 for(const q of rows){const h=pre.stemHash(q.question);if(ids.has(q.id)||stems.has(h))throw fail('Duplicate question detected.');ids.add(q.id);stems.add(h);}
 sections[data.sectionIndex].parts.push({topic,from:0,to:rows.length});
 if(isFullCglMock({...snap.definition,sections}))throw fail('Official full-length SSC CGL requires its own editorial workflow.');
 return sections;
}
async function receive(envelope,sig){
 verify(envelope,sig);
 if(envelope.action.startsWith('mock-'))return require('./content-mock-release.service').receive(envelope);
 if(envelope.action==='draft-history')return {events:await require('./content-promotion-draft-transfer.service').history()};
 if(envelope.action==='draft-status')return require('./content-promotion-draft-transfer.service').status(envelope.data?.transferId,envelope.actor);
 if(envelope.action==='draft-publish')return require('./content-promotion-draft-transfer.service').publish(envelope);
 if(envelope.action==='draft-transfer')return require('./content-promotion-draft-transfer.service').receive(envelope);
 if(envelope.action==='manifest')return pre.manifest(envelope.data?.targetId);
 if(envelope.action==='history')return {events:await history()};
 if(envelope.action==='inventory')return require('./content-promotion-inventory.service').inventory();
 if(envelope.action==='catalogue'){
   const tests=await require('./content.service').listTests();
   return {tests:tests.filter(t=>t.active&&t.liveInCatalogue&&t.tier==='premium'&&!isFullCglMock(t)).map(t=>({id:t.id,name:t.name}))};
 }
 const db=require('../config/database');
 const client=await db.getClient();
 const data=envelope.data;
 const fingerprint=hash([envelope.actor,envelope.action,data]);
 try{
   await client.query('BEGIN');
   await client.query("SET LOCAL lock_timeout='5s'");
   await client.query("SET LOCAL statement_timeout='20s'");
   // Serialize with all existing writers; no changes to their transaction APIs.
   await client.query('LOCK TABLE mock_tests, mock_topics, mock_questions, content_promotion_events IN SHARE ROW EXCLUSIVE MODE');
   const previous=(await client.query('SELECT * FROM content_promotion_events WHERE request_id=$1',[envelope.requestId])).rows[0];
   if(previous){
     if(previous.fingerprint!==fingerprint)throw fail('Request ID was reused with different content.');
     await client.query('COMMIT');return {requestId:envelope.requestId,...previous.result,replayed:true};
   }
   let result,beforeSections=null,topic=null,sourceId=null,targetId;
   if(envelope.action==='append'){
     const rows=validateAppend(data);
     targetId=data.targetId;
     const snap=await pre.snapshot(client,targetId);
     beforeSections=snap.sections;
     topic='sync-'+envelope.requestId.replace(/-/g,'');
     const sections=nextSections(snap,data,topic,rows);
     const checked=require('./content.service').checkTest({...snap.definition,sections},[...new Set(sections.flatMap(s=>s.parts.map(p=>p.topic)))]);
     if(!checked.ok)throw fail(checked.error);
     await client.query('INSERT INTO mock_topics(id,name,category,active) VALUES($1,$2,$3,true)',[topic,'Reviewed additions '+envelope.requestId.slice(0,8),snap.definition.exam]);
     for(let i=0;i<rows.length;i++){
       const q=rows[i];
       await client.query(`INSERT INTO mock_questions(id,topic_id,position,question,options,answer,explanation,difficulty,active,review_status,reviewed_at,reviewed_by,access_tier)
          VALUES($1,$2,$3,$4,$5::jsonb,$6,$7,$8,true,'published',$9,$10,'premium')`,[q.id,topic,i,q.question,JSON.stringify(q.options),q.answer,q.explanation,q.difficulty,q.reviewed_at,q.reviewed_by]);
     }
     await client.query('UPDATE mock_tests SET sections=$2::jsonb,updated_at=NOW() WHERE id=$1',[targetId,JSON.stringify(sections)]);
     const after=await pre.snapshot(client,targetId);
     result={action:'append',targetId,before:snap.manifest.questionIds.length,after:after.manifest.questionIds.length,revision:after.manifest.revision};
   }else{
     if(!data||!UUID.test(data.sourceId||'')||!HEX.test(data.targetRevision||''))throw fail('Invalid rollback request.',400);
     sourceId=data.sourceId;
     const event=(await client.query("SELECT * FROM content_promotion_events WHERE request_id=$1 AND action='append'",[sourceId])).rows[0];
     if(!event)throw fail('Promotion not found.',404);
     if((await client.query("SELECT 1 FROM content_promotion_events WHERE source_id=$1 AND action='rollback'",[sourceId])).rowCount)throw fail('This promotion was already rolled back.');
     targetId=event.target_id;
     const snap=await pre.snapshot(client,targetId);
     if(snap.manifest.revision!==event.result.revision||data.targetRevision!==event.result.revision)throw fail('Mock changed after promotion; automatic rollback is blocked.');
     beforeSections=snap.sections;
     // Restore only the definition. Never delete or retire IDs that another
     // content type or an existing student snapshot may still reference.
     await client.query('UPDATE mock_tests SET sections=$2::jsonb,updated_at=NOW() WHERE id=$1',[targetId,JSON.stringify(event.before_sections)]);
     const after=await pre.snapshot(client,targetId);
     result={action:'rollback',targetId,before:snap.manifest.questionIds.length,after:after.manifest.questionIds.length,revision:after.manifest.revision,retainedQuestionIds:true};
   }
   await client.query(`INSERT INTO content_promotion_events(request_id,action,target_id,actor,fingerprint,before_sections,topic_id,source_id,result)
      VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9::jsonb)`,[envelope.requestId,envelope.action,targetId,envelope.actor,fingerprint,JSON.stringify(beforeSections),topic,sourceId,JSON.stringify(result)]);
   await client.query('COMMIT');
   return {requestId:envelope.requestId,...result,replayed:false};
 }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}
}
async function send(input,actor){
 const env=process.env,g=gate(env);
 if(g.side!=='staging'||!g.enabled||!allowedActor(actor,env))throw fail('Staging production publishing is disabled or not authorized.',403);
 if(!input||!UUID.test(input.requestId||'')||!['append','rollback','catalogue','manifest','history','inventory','draft-transfer','draft-publish','draft-status','draft-history','mock-transfer','mock-publish','mock-rollback','mock-status','mock-history'].includes(input.action))throw fail('Valid promotion request required.',400);
 if(['append','rollback','draft-transfer','draft-publish','mock-transfer','mock-publish','mock-rollback'].includes(input.action)&&input.confirmProduction!==true)throw fail('Explicit production confirmation required.',400);
 let data;
 if(input.action==='append'){
   const ids=pre.validateSelection(input.questionIds);
   if(!Array.isArray(input.revisions)||input.revisions.length!==ids.length||input.revisions.some(x=>!HEX.test(x||'')))throw fail('Refresh the comparison first.',400);
   const db=require('../config/database'),workflow=require('./question-workflow.service');
   const {rows}=await db.query(`SELECT q.id,q.question,q.options,q.answer,q.explanation,q.difficulty,q.active,q.review_status,q.reviewed_at,q.reviewed_by,q.access_tier,t.active AS topic_active FROM mock_questions q JOIN mock_topics t ON t.id=q.topic_id WHERE q.id=ANY($1::uuid[])`,[ids]);
   const byId=new Map(rows.map(q=>[q.id,q]));
   const questions=ids.map((id,i)=>{const q=byId.get(id);if(!q||workflow.revision(q)!==input.revisions[i])throw fail('Staging question changed. Compare again.');return {...q,revision:input.revisions[i]};});
   data={targetId:input.targetId,targetRevision:input.targetRevision,sectionIndex:input.sectionIndex,questions};
   validateAppend(data);
 }else if(input.action==='rollback'){
   if(!UUID.test(input.sourceId||'')||!HEX.test(input.targetRevision||''))throw fail('Invalid rollback request.',400);
   data={sourceId:input.sourceId,targetRevision:input.targetRevision};
 }else if(input.action==='draft-status'||input.action==='draft-publish'){
   if(!UUID.test(input.transferId||''))throw fail('Invalid transfer ID.',400);
   if(input.action==='draft-publish'&&(input.acknowledged!==true||!Number.isInteger(input.revision)||input.revision<1))throw fail('Review current production draft before publishing.',400);
   data=input.action==='draft-publish'?{transferId:input.transferId,revision:input.revision,acknowledged:true}:{transferId:input.transferId};
 }else if(input.action==='draft-transfer'){
   if(!['study','ebook'].includes(input.kind)||!HEX.test(input.sourceRevision||''))throw fail('Inspect the source draft before transfer.',400);
   const transfer=require('./content-promotion-draft-transfer.service');
   data=await transfer.source(input.kind,input.sourceId);
   if(transfer.digest(data)!==input.sourceRevision)throw fail('Source content changed; inspect again.');
 }else if(input.action==='mock-transfer'){
   if(!HEX.test(input.sourceRevision||''))throw fail('Inspect the source mock first.',400);
   const release=require('./content-mock-release.service');
   const pack=await release.source(input.sourceId);
   const revision=release.summary(pack).revision;
   if(revision!==input.sourceRevision)throw fail('Staging mock changed; inspect again.');
   data={package:pack,revision};
 }else if(input.action==='mock-status'||input.action==='mock-publish'||input.action==='mock-rollback'){
   if(!UUID.test(input.transferId||''))throw fail('Invalid mock transfer ID.',400);
   if(input.action==='mock-status')data={transferId:input.transferId};
   else{
    if(input.acknowledged!==true||!HEX.test(input.revision||''))throw fail('Review the exact production revision and acknowledge.',400);
    if(input.action==='mock-publish'){
     const release=require('./content-mock-release.service');
     const current=await release.source(input.sourceId);
     if(release.summary(current).revision!==input.revision)throw fail('Staging mock changed after transfer; publication blocked.');
    }
    data={transferId:input.transferId,revision:input.revision,acknowledged:true};
   }
 }else if(input.action==='manifest'){
   if(!SLUG.test(input.targetId||''))throw fail('Invalid target mock.',400);
   data={targetId:input.targetId};
 }else{data={};}
 const url=new URL(env.CONTENT_PROMOTION_PRODUCTION_ORIGIN||'https://invalid.invalid');
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||url.hostname==='invalid.invalid')throw fail('Configure an exact HTTPS production API origin.',503);
 const envelope={version:1,issuer:'exampro-staging',audience:'exampro-production',issuedAt:Date.now(),requestId:input.requestId,actor,action:input.action,data};
 let response;
 try{response=await fetch(new URL('/api/v1/admin/content-promotion/receive',url),{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),headers:{'content-type':'application/json','x-content-promotion-signature':signature(envelope,env.CONTENT_PROMOTION_SECRET)},body:JSON.stringify(envelope)});}
 catch{throw fail('Production result unknown. Retry with the same request ID after checking connectivity.',503);}
 const body=await response.json().catch(()=>null);
 if(!response.ok||body?.success!==true)throw fail(body?.error?.message||'Production rejected promotion.',response.status>=400&&response.status<600?response.status:502);
 return body.data;
}
async function history(){
 if(gate().side!=='production')throw fail('Production audit only.',404);
 const {rows}=await require('../config/database').query('SELECT request_id,action,target_id,actor,source_id,result,created_at FROM content_promotion_events ORDER BY created_at DESC LIMIT 100');
 return rows;
}
module.exports={gate,allowedActor,signature,verify,validateAppend,nextSections,receive,send,history};
