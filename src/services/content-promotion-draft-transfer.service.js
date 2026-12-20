'use strict';
// Transfer only private drafts/new editions. Existing live content, ACLs, purchases,
// student progress and published syllabus rows are never overwritten by this adapter.
const crypto=require('node:crypto');
const v=require('./study-plans.validation');
const fail=(message,statusCode=409)=>Object.assign(new Error(message),{statusCode});
const stable=x=>x===null||typeof x!=='object'?x:Array.isArray(x)?x.map(stable):Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])]));
const digest=x=>crypto.createHash('sha256').update(JSON.stringify(stable(x))).digest('hex');
const rows=async(c,sql,args=[]) => (await c.query(sql,args)).rows;
const one=async(c,sql,args=[])=>{const a=await rows(c,sql,args);if(a.length!==1)throw fail('Required content dependency is missing or ambiguous.');return a[0];};
const MAX_BYTES=850000;
function bound(data){if(Buffer.byteLength(JSON.stringify(data))>MAX_BYTES)throw fail('Content package exceeds the safe transfer limit. Split the content or use the existing production editor.',413);}
function cleanPlan(p){return v.plan(p);}
function cleanTask(t){return {...v.task(t),question_ids:(t.question_ids||[]).map(v.id)};}
function cleanDay(d){return {day:v.integer(d.day,'Day',1,365),objectives:v.text(d.objectives,'Objectives')};}
async function sourcePlan(c,id){
 const p=await one(c,'SELECT * FROM study_plans WHERE id=$1 AND status<>$2',[v.id(id),'archived']);
 const plan=cleanPlan(p);
 const days=(await rows(c,'SELECT day,objectives FROM study_days WHERE plan_id=$1 ORDER BY day',[id])).map(cleanDay);
 const tasks=(await rows(c,`SELECT t.*,ARRAY(SELECT question_id FROM study_task_questions q WHERE q.task_id=t.id ORDER BY display_order,question_id) AS question_ids
 FROM study_tasks t WHERE t.plan_id=$1 ORDER BY day,display_order,id`,[id])).map(cleanTask);
 if(!days.length||!tasks.length||tasks.length>2000)throw fail('Choose a nonempty plan with at most 2,000 tasks.');
 // Fingerprints include dependency content and not only IDs. Missing or divergent
 // production dependencies must be reviewed/created using the original editors.
 const curriculum=await readCurriculum(c,plan);
 const dependencies=await planDependencies(c,plan,tasks,curriculum);
 const data={kind:'study',sourceId:id,sourceRevision:p.revision,plan,days,tasks,curriculum,dependencies};
 bound(data);return data;
}
async function readCurriculum(c,plan){
 const exam=await one(c,'SELECT * FROM study_exams WHERE id=$1',[plan.exam_id]);
 const sy=await one(c,'SELECT * FROM study_syllabuses WHERE id=$1 AND exam_id=$2',[plan.syllabus_id,plan.exam_id]);
 const topics=await rows(c,'SELECT * FROM study_topics WHERE syllabus_id=$1 ORDER BY id',[plan.syllabus_id]);
 const prereqs=await rows(c,'SELECT p.* FROM study_prerequisites p JOIN study_topics t ON t.id=p.topic_id WHERE t.syllabus_id=$1 ORDER BY p.topic_id,p.prerequisite_id',[plan.syllabus_id]);
 return normalizeCurriculum({exam,sy,topics,prereqs});
}
function normalizeCurriculum(raw){
 if(!raw||!Array.isArray(raw.topics)||!Array.isArray(raw.prereqs)||raw.topics.length>2000||raw.prereqs.length>10000)throw fail('Invalid syllabus graph.');
 if(raw.exam.status==='archived'||raw.topics.some(t=>t.status==='archived'))throw fail('Archived curriculum requires individual review.');
 const exam=v.exam({...raw.exam,status:'draft'});
 const {verified,...sy}=v.syllabus({...raw.sy,verified:false});
 const syllabus={id:v.id(raw.sy.id),...sy};
 if(syllabus.exam_id!==exam.id)throw fail('Syllabus exam mismatch.');
 const topics=raw.topics.map(t=>({id:v.id(t.id),...v.topic({...t,status:'draft'})})).sort((a,b)=>a.id.localeCompare(b.id));
 const prereqs=raw.prereqs.map(p=>({topic_id:v.id(p.topic_id),prerequisite_id:v.id(p.prerequisite_id)})).sort((a,b)=>(a.topic_id+':'+a.prerequisite_id).localeCompare(b.topic_id+':'+b.prerequisite_id));
 const map=new Map(topics.map(t=>[t.id,t]));
 if(map.size!==topics.length||new Set(prereqs.map(p=>p.topic_id+':'+p.prerequisite_id)).size!==prereqs.length)throw fail('Duplicate syllabus nodes or prerequisites.');
 const parentKind={stage:null,subject:'stage',chapter:'subject',topic:'chapter'};
 for(const t of topics){
  if(t.syllabus_id!==syllabus.id||(t.kind==='stage'?t.parent_id!==null:map.get(t.parent_id)?.kind!==parentKind[t.kind]))throw fail('Invalid syllabus hierarchy.');
 }
 const edges=new Map();
 for(const p of prereqs){
  if(map.get(p.topic_id)?.kind!=='topic'||map.get(p.prerequisite_id)?.kind!=='topic'||p.topic_id===p.prerequisite_id)throw fail('Invalid syllabus prerequisite.');
  if(!edges.has(p.topic_id))edges.set(p.topic_id,[]);
  edges.get(p.topic_id).push(p.prerequisite_id);
 }
 const seen=new Set(),visiting=new Set();
 function visit(id){if(visiting.has(id))throw fail('Cyclic syllabus prerequisite.');if(seen.has(id))return;visiting.add(id);for(const next of edges.get(id)||[])visit(next);visiting.delete(id);seen.add(id);}
 for(const id of edges.keys())visit(id);
 return {exam,sy:syllabus,topics,prereqs};
}
async function ensureCurriculum(c,plan,raw){
 const graph=normalizeCurriculum(raw);
 if(graph.exam.id!==plan.exam_id||graph.sy.id!==plan.syllabus_id)throw fail('Plan curriculum identity mismatch.');
 const current=(await rows(c,'SELECT * FROM study_exams WHERE id=$1',[plan.exam_id]))[0];
 if(current){
  if(current.status==='archived'||digest(v.exam({...current,status:'draft'}))!==digest(graph.exam))throw fail('Production exam differs; review it first.');
 }else await insert(c,'study_exams',graph.exam);
 const sy=(await rows(c,'SELECT id FROM study_syllabuses WHERE id=$1 OR (exam_id=$2 AND version=$3)',[graph.sy.id,graph.sy.exam_id,graph.sy.version]));
 if(sy.length){
  if(sy.length!==1||sy[0].id!==graph.sy.id||digest(await readCurriculum(c,plan))!==digest(graph))throw fail('Production syllabus differs; review it first.');
 }else{
  await insert(c,'study_syllabuses',graph.sy);
  const order=['stage','subject','chapter','topic'];
  for(const kind of order)for(const t of graph.topics.filter(t=>t.kind===kind))await insert(c,'study_topics',t);
  for(const p of graph.prereqs)await insert(c,'study_prerequisites',p);
 }
 return graph;
}
// A complete mock release deliberately allocates new bank topics and positions.
// Compare the ordered, reviewed assessment itself, not its physical storage ranges.
// Only the destination must be active: a reviewed inactive source definition can
// be released through the existing separate, explicit mock publication workflow.
function canonicalMock(def,questions,{target=false}={}){
 const content=require('./content.service');
 if(target&&def.active!==true)throw fail('Linked production mock is not published: '+def.id);
 const {id,name,exam,level,tier,minutes}=def;
 const marksPerCorrect=Number(def.marks_per_correct),negativeMarks=Number(def.negative_marks),passPercent=Number(def.pass_percent);
 const checked=content.checkTest({name,exam,level,tier,minutes,marksPerCorrect,negativeMarks,passPercent,sections:def.sections},[...new Set(questions.map(q=>q.topic_id))]);
 if(!checked.ok)throw fail('Linked mock '+id+': '+checked.error);
 const byPosition=new Map(),seenIds=new Set();
 for(const q of questions){
  const key=q.topic_id+':'+q.position;
  if(byPosition.has(key))throw fail('Duplicate linked mock question position: '+id);
  byPosition.set(key,q);
 }
 const sections=checked.value.sections.map(s=>({name:s.name,parts:s.parts.map(p=>{
  const ordered=[];
  for(let i=p.from;i<p.to;i++){
   const q=byPosition.get(p.topic+':'+i);
   if(!q||seenIds.has(q.id))throw fail('Missing or duplicate linked mock question: '+id);
   if(!content.checkQuestion(q).ok||q.active!==true||q.topic_active!==true||q.review_status!=='published'||!q.reviewed_by||!q.reviewed_at||!Number.isFinite(Date.parse(q.reviewed_at))||!['free','premium'].includes(q.access_tier)||(tier==='free'&&(q.access_tier!=='free'||q.reserved===true)))throw fail('Linked mock questions must be reviewed, active and eligible: '+id);
   seenIds.add(q.id);
   // The stable question UUID, option ordering, answer, editorial revision inputs
   // and review attribution are all retained by the real complete mock release.
   ordered.push({id:q.id,question:q.question,options:q.options,answer:q.answer,explanation:q.explanation,difficulty:q.difficulty,active:q.active,review_status:q.review_status,reviewed_at:new Date(q.reviewed_at).toISOString(),reviewed_by:q.reviewed_by,access_tier:q.access_tier});
  }
  return ordered;
 })}));
 return {id,name,exam,level,tier,minutes,marks_per_correct:marksPerCorrect,negative_marks:negativeMarks,pass_percent:passPercent,sections};
}
async function mockDependency(c,def,target){
 const questions=await rows(c,`SELECT q.id,q.topic_id,q.position,q.question,q.options,q.answer,q.explanation,q.difficulty,q.active,q.review_status,q.reviewed_at,q.reviewed_by,q.access_tier,t.active AS topic_active,
 EXISTS(SELECT 1 FROM mock_tests m CROSS JOIN LATERAL jsonb_array_elements(m.sections) s CROSS JOIN LATERAL jsonb_array_elements(s->'parts') part WHERE m.tier IN ('premium','pro') AND part->>'topic'=q.topic_id AND q.position >= (part->>'from')::int AND q.position < (part->>'to')::int) AS reserved
 FROM mock_questions q JOIN mock_topics t ON t.id=q.topic_id
 WHERE EXISTS(SELECT 1 FROM jsonb_array_elements($1::jsonb) s CROSS JOIN LATERAL jsonb_array_elements(s->'parts') p WHERE p->>'topic'=q.topic_id AND q.position >= (p->>'from')::int AND q.position < (p->>'to')::int)
 ORDER BY q.topic_id,q.position`,[JSON.stringify(def.sections)]);
 const canonical=canonicalMock(def,questions,{target});
 const ready=await require('./content.service').publicationReadiness({id:def.id,name:def.name,exam:def.exam,level:def.level,tier:def.tier,minutes:def.minutes,marksPerCorrect:Number(def.marks_per_correct),negativeMarks:Number(def.negative_marks),passPercent:Number(def.pass_percent),sections:def.sections},c);
 if(!ready.ok)throw fail('Linked mock '+def.id+': '+ready.error);
 return digest(canonical);
}
async function planDependencies(c,plan,tasks,curriculum,{target=false}={}){
 const topics=curriculum.topics;
 const unique=xs=>[...new Set(xs.filter(Boolean))].sort();
 const resources=unique(tasks.map(t=>t.resource_id)),mocks=unique(tasks.map(t=>t.mock_id)),questions=unique(tasks.flatMap(t=>t.question_ids));
 const rr=await rows(c,'SELECT * FROM study_resources WHERE id=ANY($1::uuid[]) ORDER BY id',[resources]);
 const mm=await rows(c,'SELECT id,name,exam,level,tier,active,minutes,marks_per_correct,negative_marks,pass_percent,sections FROM mock_tests WHERE id=ANY($1::text[]) ORDER BY id',[mocks]);
 const qq=await rows(c,'SELECT id,topic_id,position,question,options,answer,explanation,difficulty,active,review_status,access_tier FROM mock_questions WHERE id=ANY($1::uuid[]) ORDER BY id',[questions]);
 const py=await rows(c,'SELECT question_id,exam_id,topic_id,exam_year,stage,session,language,source,verification,rights_notes FROM study_pyq_metadata WHERE question_id=ANY($1::uuid[]) ORDER BY question_id',[questions]);
 const books=unique(rr.map(x=>x.ebook_slug));
 const bb=await rows(c,'SELECT slug,document,visibility,access_level,archived FROM ebooks WHERE slug=ANY($1::text[]) ORDER BY slug',[books]);
 if(mm.length!==mocks.length)throw fail('Linked mocks are missing. Complete their reviewed release first.');
 if(rr.length!==resources.length||qq.length!==questions.length||bb.length!==books.length)throw fail('Some referenced content is missing.');
 for(const t of tasks){const m=mm.find(x=>x.id===t.mock_id);if(m&&(plan.access_policy==='free'||t.preview)&&m.tier!=='free')throw fail('Free study tasks cannot link Pro mocks.');}
 const mockFingerprints=[];
 for(const m of mm)mockFingerprints.push({id:m.id,digest:await mockDependency(c,m,target)});
 if(tasks.some(t=>t.topic_id&&!topics.some(x=>x.id===t.topic_id)))throw fail('Task points outside its syllabus.');
 // Ignore environment-local timestamps and editor identities, but require exact
 // curriculum, question, resource and publication/access settings.
 const omit=(obj,keys)=>Object.fromEntries(Object.entries(obj).filter(([k])=>!keys.includes(k)));
 return digest({curriculum,
 rr:rr.map(x=>omit(x,['uploaded_by','uploaded_at'])),mm:mockFingerprints,qq,py,
 bb:bb.map(x=>({...x,document:omit(x.document,['ownerEmail','fullPdfStorageKey','previewPdfStorageKey'])}))});
}
async function sourceEbook(c,slug){
 v.slug(slug);
 const b=await one(c,'SELECT * FROM ebooks WHERE slug=$1 AND NOT archived',[slug]);
 if(b.is_bundled_public_edition)throw fail('Bundled public editions remain managed by their existing workflow.');
 if(b.document.pdfOnlyPro===true||b.document.chapterOnlyPro===true)throw fail('Independent PDF access policies must be applied in the destination Ebook Studio; cross-environment transfer is not supported.');
 const assets=await rows(c,'SELECT filename,bytes FROM ebook_pdf_assets WHERE slug=$1',[slug]);
 const asset=assets[0];
 if(asset&&asset.bytes.length>500000)throw fail('PDF exceeds 500 KB transfer limit; use protected production upload.',413);
 if(!asset&&b.document.pdfUrl)throw fail('External/missing PDF cannot be transferred as a private draft.');
 const document={...b.document,visibility:'admin_only',accessLevel:b.access_level,freePreviewPages:b.free_preview_pages,
 allowFullPdfDownload:b.allow_full_pdf_download,pdfUrl:asset?'/api/v1/ebooks/'+slug+'/pdf':'',pdfFileName:asset?.filename||''};
 delete document.ownerEmail;delete document.fullPdfStorageKey;delete document.previewPdfStorageKey;
 const data={kind:'ebook',sourceId:slug,sourceRevision:b.revision,document,asset:asset?{filename:asset.filename,base64:asset.bytes.toString('base64')}:null};
 bound(data);return data;
}
async function source(kind,id,db=require('../config/database')){
 const c=await db.getClient();
 try{await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const data=kind==='study'?await sourcePlan(c,id):kind==='ebook'?await sourceEbook(c,id):(()=>{throw fail('Unsupported content kind.',400);})();
 await c.query('COMMIT');return data;
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
}
async function inspect(kind,id){
 const data=await source(kind,id);
 return {kind,sourceId:id,sourceRevision:data.sourceRevision,revision:digest(data),
 title:kind==='study'?data.plan.title:data.document.title,days:data.days?.length||0,tasks:data.tasks?.length||0,hasPdf:!!data.asset};
}
async function insert(c,table,obj){
 // Only fixed table names and keys from existing validators / server code.
 const keys=Object.keys(obj);
 return one(c,'INSERT INTO '+table+'('+keys.join(',')+') VALUES('+keys.map((_,i)=>'$'+(i+1)).join(',')+') RETURNING *',Object.values(obj));
}
async function importStudy(c,data,actor){
 const plan=cleanPlan(data.plan);
 if(!Array.isArray(data.days)||!Array.isArray(data.tasks)||!data.days.length||!data.tasks.length||data.days.length>365||data.tasks.length>2000)throw fail('Invalid plan package.',400);
 const days=data.days.map(cleanDay),tasks=data.tasks.map(cleanTask);
 const daySet=new Set(days.map(d=>d.day));
 if(daySet.size!==days.length||days.some(d=>d.day>plan.duration)||tasks.some(t=>!daySet.has(t.day)||t.question_ids.length>200||new Set(t.question_ids).size!==t.question_ids.length))throw fail('Invalid day or question mapping.',400);
 await c.query('LOCK TABLE study_plans,study_days,study_tasks,study_task_questions,study_exams,study_syllabuses,study_topics,study_prerequisites,study_resources,study_pyq_metadata,mock_tests,mock_topics,mock_questions,ebooks IN SHARE ROW EXCLUSIVE MODE');
 const curriculum=await ensureCurriculum(c,plan,data.curriculum);
 if(await planDependencies(c,plan,tasks,curriculum,{target:true})!==data.dependencies)throw fail('Production dependencies differ from staging. Review them first; nothing was copied.');
 const prior=await rows(c,'SELECT * FROM study_plans WHERE slug=$1 ORDER BY edition DESC',[plan.slug]);
 if(prior.some(p=>p.status==='draft'))throw fail('A production draft already exists. Review it before importing a new edition.');
 if(prior.some(p=>p.exam_id!==plan.exam_id))throw fail('Production slug belongs to another exam.');
 const created=await insert(c,'study_plans',{...plan,edition:(prior[0]?.edition||0)+1,created_by:actor});
 for(const d of days)await insert(c,'study_days',{plan_id:created.id,...d});
 for(const t of tasks){
   const {question_ids,...fields}=t;
   const task=await insert(c,'study_tasks',{plan_id:created.id,...fields});
   for(let i=0;i<question_ids.length;i++)await c.query('INSERT INTO study_task_questions(task_id,question_id,display_order) VALUES($1,$2,$3)',[task.id,question_ids[i],i]);
 }
 return {kind:'study',targetId:created.id,slug:plan.slug,edition:created.edition,status:'draft',revision:created.revision};
}
async function importEbook(c,data,actor){
 const slug=v.slug(data.sourceId);
 const books=require('./ebooks.service');
 const raw=data.document;
 if(raw?.visibility!=='admin_only')throw fail('Ebook transfer must create a private draft.',400);
 const document=books.validateBook(raw,slug);
 if(data.document?.pdfOnlyPro===true||data.document?.chapterOnlyPro===true)throw fail('Independent PDF access policies are not supported by this transfer workflow.');
 if(document.isBundledPublicEdition||document.studyProOnly&&document.accessLevel!=='pro')throw fail('Protected ebook access policy conflict.');
 await c.query('LOCK TABLE ebooks,ebook_pdf_assets,mock_tests IN SHARE ROW EXCLUSIVE MODE');
 if((await rows(c,'SELECT slug FROM ebooks WHERE slug=$1',[slug])).length)throw fail('Production ebook already exists. Use its editor; transfer never overwrites purchases or existing progress.');
 if(document.linkedMockTestId&&!(await rows(c,'SELECT id FROM mock_tests WHERE id=$1',[document.linkedMockTestId])).length)throw fail('Linked production mock is missing.');
 let bytes=null,preview=null,filename=null;
 if(data.asset){
   const a=data.asset;if(typeof a.base64!=='string'||a.base64.length>666668||typeof a.filename!=='string'||a.filename.length>180)throw fail('Invalid PDF package.',400);
   bytes=Buffer.from(a.base64,'base64');
   if(bytes.length>500000||bytes.length<8||bytes.toString('base64')!==a.base64||bytes.subarray(0,5).toString()!=='%PDF-')throw fail('Invalid PDF bytes.',400);
   filename=a.filename.replace(/[^a-zA-Z0-9._ -]/g,'_');
   preview=await require('./ebook-pdf-preview').createPdfPreview(bytes,document.freePreviewPages);
   document.pdfUrl='/api/v1/ebooks/'+slug+'/pdf';document.pdfFileName=filename;
   document.fullPdfStorageKey='postgres://ebook_pdf_assets/'+slug+'/full';
   document.previewPdfStorageKey='postgres://ebook_pdf_assets/'+slug+'/preview';
 }else if(document.pdfUrl)throw fail('Missing private PDF asset.');
 document.ownerEmail=actor;
 await c.query(`INSERT INTO ebooks(slug,document,visibility,access_level,free_preview_pages,allow_full_pdf_download,full_pdf_storage_key,preview_pdf_storage_key,is_bundled_public_edition)
 VALUES($1,$2::jsonb,'admin_only',$3,$4,$5,$6,$7,false)`,[slug,JSON.stringify(document),document.accessLevel,document.freePreviewPages,document.allowFullPdfDownload,document.fullPdfStorageKey,document.previewPdfStorageKey]);
 if(bytes)await c.query('INSERT INTO ebook_pdf_assets(slug,filename,bytes,preview_bytes,preview_pages) VALUES($1,$2,$3,$4,$5)',[slug,filename,bytes,preview,document.freePreviewPages]);
 return {kind:'ebook',targetId:slug,status:'admin_only',revision:1,hasPdf:!!bytes};
}
async function receive(envelope,db=require('../config/database')){
 const data=envelope.data;bound(data);
 if(!data||!['study','ebook'].includes(data.kind))throw fail('Invalid content package.',400);
 const fingerprint=digest([envelope.actor,data]);
 const c=await db.getClient();
 try{
 await c.query('BEGIN');await c.query("SET LOCAL lock_timeout='5s'");await c.query("SET LOCAL statement_timeout='20s'");
 await c.query('LOCK TABLE content_draft_transfer_events IN SHARE ROW EXCLUSIVE MODE');
 const prior=(await rows(c,'SELECT fingerprint,result FROM content_draft_transfer_events WHERE request_id=$1',[envelope.requestId]))[0];
 if(prior){if(prior.fingerprint!==fingerprint)throw fail('Request ID was reused with different content.');await c.query('COMMIT');return {...prior.result,replayed:true};}
 const result=data.kind==='study'?await importStudy(c,data,envelope.actor):await importEbook(c,data,envelope.actor);
 await c.query('INSERT INTO content_draft_transfer_events(request_id,actor,kind,source_id,fingerprint,result) VALUES($1,$2,$3,$4,$5,$6::jsonb)',[envelope.requestId,envelope.actor,data.kind,data.sourceId,fingerprint,JSON.stringify(result)]);
 await c.query('COMMIT');return {...result,replayed:false};
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
}
async function history(db=require('../config/database')){
 return (await db.query("SELECT request_id,kind,source_id,result,created_at FROM content_draft_transfer_events WHERE result->>'status' IN ('draft','admin_only') ORDER BY created_at DESC LIMIT 100")).rows;
}
async function status(transferId,actor,db=require('../config/database')){
 const e=await one(db,"SELECT kind,result FROM content_draft_transfer_events WHERE request_id=$1 AND result->>'status' IN ('draft','admin_only')",[v.id(transferId)]);
 const id=e.result.targetId,user={email:actor};
 if(e.kind==='study'){
  const p=await one(db,'SELECT id,title,status,revision FROM study_plans WHERE id=$1',[id]);
  const report=await require('./study-plans.service').readiness(user,id);
  return {kind:e.kind,targetId:id,title:p.title,status:p.status,revision:p.revision,ready:report.ready,checks:report.checks};
 }
 const b=await one(db,'SELECT * FROM ebooks WHERE slug=$1 AND NOT archived',[id]);
 let ready=false,blocker=null;
 try{require('./ebooks.service').validateBook({...b.document,visibility:'public'},id);ready=b.visibility==='admin_only';}
 catch(error){blocker=error.message;}
 return {kind:e.kind,targetId:id,title:b.document.title,status:b.visibility,revision:b.revision,ready,blocker};
}
async function publish(envelope,db=require('../config/database')){
 const input=envelope.data;
 if(!input||input.acknowledged!==true||!Number.isInteger(input.revision)||input.revision<1)throw fail('Review the production draft and explicitly acknowledge the publication checks.',400);
 const transferId=v.id(input.transferId);
 const fingerprint=digest([envelope.actor,envelope.action,input]);
 const c=await db.getClient();
 try{
 await c.query('BEGIN');await c.query("SET LOCAL lock_timeout='5s'");await c.query("SET LOCAL statement_timeout='20s'");
 await c.query('LOCK TABLE content_draft_transfer_events IN SHARE ROW EXCLUSIVE MODE');
 const previous=(await rows(c,'SELECT fingerprint,result FROM content_draft_transfer_events WHERE request_id=$1',[envelope.requestId]))[0];
 if(previous){if(previous.fingerprint!==fingerprint)throw fail('Request ID was reused with different content.');await c.query('COMMIT');return {...previous.result,replayed:true};}
 const event=await one(c,"SELECT kind,source_id,result FROM content_draft_transfer_events WHERE request_id=$1 AND result->>'status' IN ('draft','admin_only')",[transferId]);
 const target=event.result.targetId,user={email:envelope.actor};
 let result;
 if(event.kind==='study'){
  // Original service checks the actual target's review, syllabus and all task dependencies.
  const saved=await require('./study-plans.service').publishInTransaction(c,user,target,{revision:input.revision,acknowledged:true});
  result={kind:'study',targetId:target,slug:saved.slug,edition:saved.edition,status:saved.status,revision:saved.revision};
 }else{
  const b=await one(c,'SELECT * FROM ebooks WHERE slug=$1 AND NOT archived FOR UPDATE',[target]);
  if(b.visibility!=='admin_only'||b.revision!==input.revision)throw fail('Production ebook changed or is already visible. Review again.');
  if(b.document.pdfUrl){
   const a=await one(c,'SELECT slug,preview_pages,octet_length(preview_bytes) AS preview_size FROM ebook_pdf_assets WHERE slug=$1',[target]);
   if(!a.preview_size||a.preview_pages!==b.free_preview_pages)throw fail('Protected PDF preview is missing or inconsistent.');
  }
  const saved=await require('./ebooks.service').updateVisibilityInTransaction(c,target,{revision:input.revision,visibility:'public'},user);
  result={kind:'ebook',targetId:target,status:saved.visibility,revision:saved.revision};
 }
 result.transferId=transferId;
 await c.query('INSERT INTO content_draft_transfer_events(request_id,actor,kind,source_id,fingerprint,result) VALUES($1,$2,$3,$4,$5,$6::jsonb)',[envelope.requestId,envelope.actor,event.kind,event.source_id,fingerprint,JSON.stringify(result)]);
 await c.query('COMMIT');return {...result,replayed:false};
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
}
module.exports={digest,source,inspect,receive,importStudy,importEbook,normalizeCurriculum,canonicalMock,history,status,publish};
