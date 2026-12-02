'use strict';
// Private package ledger, no writes to the question bank until explicit publication.
const crypto=require('node:crypto');
const content=require('./content.service'),workflow=require('./question-workflow.service');
const {stemHash}=require('./content-promotion-preflight.service');
const {isFullCglMock}=require('./ssc-full-mock-classifier');
const {digest}=require('./content-promotion-draft-transfer.service');
const fail=(message,statusCode=409)=>Object.assign(new Error(message),{statusCode});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SLUG=/^[a-z0-9][a-z0-9-]{1,38}$/;
const HEX=/^[0-9a-f]{64}$/;
const MAX=200, MAX_BYTES=850000;
const rows=async(c,s,a=[]) => (await c.query(s,a)).rows;
const one=async(c,s,a=[])=>{const r=await rows(c,s,a);if(r.length!==1)throw fail('Mock or release not found.',404);return r[0];};
const definition=r=>({name:r.name,exam:r.exam,level:r.level,tier:r.tier,minutes:r.minutes,marksPerCorrect:Number(r.marks_per_correct),negativeMarks:Number(r.negative_marks),passPercent:Number(r.pass_percent),sections:r.sections});
const count=d=>d.sections.flatMap(s=>s.parts).reduce((n,p)=>n+p.to-p.from,0);
const key=q=>q.topic_id+':'+q.position;
function validate(data){
 if(!data||!SLUG.test(data.sourceId||'')||data.sourceId.startsWith('topic-')||!Array.isArray(data.questions)||!data.questions.length||data.questions.length>MAX||Buffer.byteLength(JSON.stringify(data))>MAX_BYTES)throw fail('Invalid mock package or transfer limit exceeded.',400);
 const d=data.definition;
 if(!d||!['free','premium'].includes(d.tier)||!Array.isArray(d.sections)||d.sections.length>8)throw fail('Invalid mock definition.',400);
 const ids=[...new Set(data.questions.map(q=>q?.topic_id))];
 if(ids.some(id=>!SLUG.test(id||'')))throw fail('Invalid source topics.',400);
 const checked=content.checkTest(d,ids);
 if(!checked.ok)throw fail(checked.error,400);
 if(isFullCglMock({...checked.value,id:data.sourceId}))throw fail('Official full-length SSC CGL requires its separate academic and bilingual review workflow.');
 if(count(checked.value)!==data.questions.length)throw fail('Incomplete question mapping.');
 const byPosition=new Map(),uuid=new Set(),stems=new Set();
 for(const q of data.questions){
  if(!q||!UUID.test(q.id||'')||!Number.isSafeInteger(q.position)||q.position<0||q.active!==true||q.topic_active!==true||q.access_tier!==d.tier||q.review_status!=='published'||typeof q.reviewed_by!=='string'||!q.reviewed_by.trim()||q.reviewed_by.length>255||!q.reviewed_at||!Number.isFinite(Date.parse(q.reviewed_at))||!HEX.test(q.revision||'')||workflow.revision(q)!==q.revision||!content.checkQuestion(q).ok)throw fail('All questions must have current human review, be published, active, valid and match the mock access tier.');
  const hash=stemHash(q.question);
  if(byPosition.has(key(q))||uuid.has(q.id)||stems.has(hash))throw fail('Duplicate question, position or normalized stem.');
  byPosition.set(key(q),q);uuid.add(q.id);stems.add(hash);
 }
 for(const p of checked.value.sections.flatMap(s=>s.parts))for(let i=p.from;i<p.to;i++)if(!byPosition.has(p.topic+':'+i))throw fail('Missing source question position.');
 return {sourceId:data.sourceId,definition:checked.value,questions:data.questions};
}
async function snapshot(c,id){
 if(!SLUG.test(id||''))throw fail('Invalid mock ID.',400);
 const row=await one(c,'SELECT * FROM mock_tests WHERE id=$1',[id]);
 const d=definition(row),parts=d.sections.flatMap(s=>s.parts);
 const all=await rows(c,`SELECT q.id,q.topic_id,q.position,q.question,q.options,q.answer,q.explanation,q.difficulty,q.active,q.review_status,q.reviewed_at,q.reviewed_by,q.access_tier,t.active AS topic_active
 FROM mock_questions q JOIN mock_topics t ON t.id=q.topic_id WHERE q.topic_id=ANY($1::text[]) ORDER BY q.topic_id,q.position`,[[...new Set(parts.map(p=>p.topic))]]);
 const questions=all.filter(q=>parts.some(p=>p.topic===q.topic_id&&q.position>=p.from&&q.position<p.to)).map(q=>({...q,reviewed_at:q.reviewed_at?new Date(q.reviewed_at).toISOString():null,revision:workflow.revision(q)}));
 const data=validate({sourceId:id,definition:d,questions});
 const ready=await content.publicationReadiness({...data.definition,id},c);
 if(!ready.ok)throw fail(ready.error);
 return data;
}
async function source(id,db=require('../config/database')){
 const c=await db.getClient();
 try{await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');const data=await snapshot(c,id);await c.query('COMMIT');return data;}
 catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
}
function summary(data){return {sourceId:data.sourceId,title:data.definition.name,tier:data.definition.tier,minutes:data.definition.minutes,marksPerCorrect:data.definition.marksPerCorrect,negativeMarks:data.definition.negativeMarks,passPercent:data.definition.passPercent,sections:data.definition.sections.map(s=>({name:s.name,count:s.parts.reduce((n,p)=>n+p.to-p.from,0)})),questionCount:data.questions.length,revision:digest(data)};}
async function inspect(id){const d=await source(id);return summary(d);}
async function plan(c,data,transferId){
 validate(data);
 if((await rows(c,'SELECT id FROM mock_tests WHERE id=$1',[data.sourceId])).length)throw fail('Production mock ID already exists; nothing will be overwritten.');
 const existing=await rows(c,`SELECT q.*,t.active AS topic_active FROM mock_questions q JOIN mock_topics t ON t.id=q.topic_id WHERE q.id=ANY($1::uuid[])`,[data.questions.map(q=>q.id)]);
 const byId=new Map(existing.map(q=>[q.id,q])),byPosition=new Map(data.questions.map(q=>[key(q),q]));
 for(const q of data.questions){const old=byId.get(q.id);if(old&&(!old.active||!old.topic_active||old.topic_id!==q.topic_id||old.position!==q.position||old.reviewed_by!==q.reviewed_by||workflow.revision(old)!==q.revision))throw fail('Existing production question differs or is inactive; review it first.');}
 // Reject duplicate new stems against the production bank. No overwrite or automatic merge.
 const newQuestions=data.questions.filter(q=>!byId.has(q.id));
 if(newQuestions.length){
  const wanted=new Set(newQuestions.map(q=>stemHash(q.question)));
  const all=await rows(c,'SELECT question FROM mock_questions');
  if(all.some(q=>wanted.has(stemHash(q.question))))throw fail('New question duplicates an existing production stem; resolve in the editor.');
 }
 const owned=[],sections=[];let index=0;
 for(const s of data.definition.sections){
  const parts=[];
  for(const p of s.parts){
   const qs=[];for(let i=p.from;i<p.to;i++)qs.push(byPosition.get(p.topic+':'+i));
   const reused=qs.filter(q=>byId.has(q.id)).length;
   if(reused&&reused!==qs.length)throw fail('Mixed new/existing questions in a range; split the range in staging and inspect again.');
   if(reused){parts.push(p);continue;}
   const topic='nm-'+transferId.replace(/-/g,'')+'-'+index++;
   if((await rows(c,'SELECT id FROM mock_topics WHERE id=$1',[topic])).length)throw fail('Release topic ID collision.');
   owned.push({topic,name:s.name,questions:qs});
   parts.push({topic,from:0,to:qs.length});
  }
  sections.push({name:s.name,parts});
 }
 // Existing Free questions reserved by a Pro definition may not be reused.
 if(data.definition.tier==='free'&&existing.length){
  const reserved=await rows(c,`SELECT q.id FROM mock_questions q WHERE q.id=ANY($1::uuid[]) AND EXISTS(SELECT 1 FROM mock_tests m CROSS JOIN LATERAL jsonb_array_elements(m.sections) s CROSS JOIN LATERAL jsonb_array_elements(s->'parts') p WHERE m.tier IN ('premium','pro') AND p->>'topic'=q.topic_id AND q.position >= (p->>'from')::int AND q.position < (p->>'to')::int)`,[existing.map(q=>q.id)]);
  if(reserved.length)throw fail('Free mock cannot include questions reserved by Pro definitions.');
 }
 const checked=content.checkTest({...data.definition,sections},[...new Set(sections.flatMap(s=>s.parts.map(p=>p.topic)))]);
 if(!checked.ok)throw fail(checked.error);
 return {definition:checked.value,owned,reused:existing.length};
}
async function history(db=require('../config/database')){
 return rows(db,"SELECT request_id,action,source_id,transfer_id,result,created_at FROM content_mock_release_events ORDER BY created_at DESC LIMIT 100");
}
async function status(transferId,db=require('../config/database')){
 if(!UUID.test(transferId||''))throw fail('Invalid transfer ID.',400);
 const c=await db.getClient();
 try{
 await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const e=await one(c,"SELECT package,result FROM content_mock_release_events WHERE request_id=$1 AND action='mock-transfer'",[transferId]);
 const events=await rows(c,"SELECT action,result FROM content_mock_release_events WHERE transfer_id=$1 ORDER BY created_at",[transferId]);
 const last=events.at(-1);
 let blocker=null;
 if(!last){try{await plan(c,e.package,transferId);}catch(err){blocker=err.message;}}
 await c.query('COMMIT');
 return {...summary(e.package),transferId,status:last?.result.status||'private-draft',releaseRevision:last?.result.releaseRevision||null,ready:!last&&!blocker,blocker,questions:e.package.questions.map(q=>({question:q.question,options:q.options,answer:q.answer,explanation:q.explanation}))};
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
}
async function receive(envelope,db=require('../config/database')){
 const {action,data,requestId,actor}=envelope;
 if(action==='mock-history')return {events:await history(db)};
 if(action==='mock-status')return status(data?.transferId,db);
 if(!['mock-transfer','mock-publish','mock-rollback'].includes(action)||!UUID.test(requestId||''))throw fail('Invalid mock release request.',400);
 const fingerprint=digest([actor,action,data]);
 const c=await db.getClient();
 try{
 await c.query('BEGIN');await c.query("SET LOCAL lock_timeout='5s'");await c.query("SET LOCAL statement_timeout='20s'");
 await c.query('LOCK TABLE mock_tests,mock_topics,mock_questions,content_mock_release_events IN SHARE ROW EXCLUSIVE MODE');
 const prior=(await rows(c,'SELECT fingerprint,result FROM content_mock_release_events WHERE request_id=$1',[requestId]))[0];
 if(prior){if(prior.fingerprint!==fingerprint)throw fail('Request ID was reused with different content.');await c.query('COMMIT');return {...prior.result,replayed:true};}
 let result,sourceId,transferId=null,pack=null;
 if(action==='mock-transfer'){
  pack=validate(data?.package);sourceId=pack.sourceId;
  if(data.revision!==digest(pack))throw fail('Package revision mismatch.');
  if((await rows(c,"SELECT 1 FROM content_mock_release_events WHERE source_id=$1 AND action='mock-transfer'",[sourceId])).length)throw fail('A release already exists for this mock ID; review history.');
  const p=await plan(c,pack,requestId);
  result={...summary(pack),transferId:requestId,status:'private-draft',reused:p.reused};
 }else{
  if(!UUID.test(data?.transferId||'')||data.acknowledged!==true||!HEX.test(data.revision||''))throw fail('Explicit current revision acknowledgement required.',400);
  transferId=data.transferId;
  const e=await one(c,"SELECT package FROM content_mock_release_events WHERE request_id=$1 AND action='mock-transfer'",[transferId]);
  const pkg=validate(e.package);sourceId=pkg.sourceId;
  const events=await rows(c,"SELECT action,result FROM content_mock_release_events WHERE transfer_id=$1 ORDER BY created_at",[transferId]);
  if(action==='mock-publish'){
   if(events.length||digest(pkg)!==data.revision)throw fail('Draft already released or changed.');
   const p=await plan(c,pkg,transferId),d=p.definition;
   for(const o of p.owned){
    await c.query('INSERT INTO mock_topics(id,name,category,active) VALUES($1,$2,$3,true)',[o.topic,o.name,d.exam]);
    for(let i=0;i<o.questions.length;i++){const q=o.questions[i];await c.query("INSERT INTO mock_questions(id,topic_id,position,question,options,answer,explanation,difficulty,active,review_status,reviewed_at,reviewed_by,access_tier) VALUES($1,$2,$3,$4,$5::jsonb,$6,$7,$8,true,'published',$9,$10,$11)",[q.id,o.topic,i,q.question,JSON.stringify(q.options),q.answer,q.explanation,q.difficulty,q.reviewed_at,q.reviewed_by,q.access_tier]);}
   }
   await c.query('INSERT INTO mock_tests(id,name,exam,minutes,marks_per_correct,negative_marks,level,tier,sections,pass_percent,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,false)',[sourceId,d.name,d.exam,d.minutes,d.marksPerCorrect,d.negativeMarks,d.level,d.tier,JSON.stringify(d.sections),d.passPercent]);
   const ready=await content.publicationReadiness({...d,id:sourceId},c);
   if(!ready.ok)throw fail(ready.error);
   await c.query('UPDATE mock_tests SET active=true,updated_at=now() WHERE id=$1',[sourceId]);
   const current=await snapshot(c,sourceId);
   result={...summary(pkg),transferId,status:'published',releaseRevision:digest(current),ownedTopics:p.owned.map(o=>o.topic)};
  }else{
   if(events.length!==1||events[0].action!=='mock-publish'||events[0].result.releaseRevision!==data.revision)throw fail('No current publication to roll back.');
   const row=await one(c,'SELECT active FROM mock_tests WHERE id=$1',[sourceId]);
   if(!row.active||digest(await snapshot(c,sourceId))!==data.revision)throw fail('Production mock changed after publication; rollback blocked.');
   // Hide only the new definition. Retain all question/topic records and existing
   // student snapshots, bookmarks, study references and other mocks. Free questions
   // may remain visible as practice; bank withdrawal is a separate editorial action.
   await c.query('UPDATE mock_tests SET active=false,updated_at=now() WHERE id=$1',[sourceId]);
   result={...summary(pkg),transferId,status:'rolled-back',retainedQuestions:true};
  }
 }
 await c.query('INSERT INTO content_mock_release_events(request_id,action,source_id,transfer_id,actor,fingerprint,package,result) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb)',[requestId,action,sourceId,transferId,actor,fingerprint,pack?JSON.stringify(pack):null,JSON.stringify(result)]);
 await c.query('COMMIT');require('./mocks.service').invalidate();return {...result,replayed:false};
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
}
module.exports={validate,source,inspect,summary,plan,status,history,receive};
