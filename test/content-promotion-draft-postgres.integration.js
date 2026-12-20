'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs');
const url=new URL(process.env.PROMOTION_TEST_DATABASE_URL||'https://invalid.invalid');
if(process.env.NODE_ENV!=='test'||!['localhost','127.0.0.1'].includes(url.hostname)||url.pathname!=='/ebook_tests'||!['postgres:','postgresql:'].includes(url.protocol))throw Error('Explicit disposable local promotion test database required');
process.env.DATABASE_URL=url.toString();
process.env.EXAMPRO_ENV='production';
process.env.CONTENT_PROMOTION_RECEIVE='true';
process.env.CONTENT_PROMOTION_SECRET='ci-only-promotion-signing-secret-not-for-use-in-production';
process.env.CONTENT_PROMOTION_APPROVERS='owner@example.test';
process.env.CONTENT_PROMOTION_EXPECTED_DB_HOST=url.hostname;
process.env.CONTENT_PROMOTION_PEER_DB_HOST='staging.invalid';
process.env.ADMIN_EMAILS='owner@example.test';
const db=require('../src/config/database'),transfer=require('../src/services/content-promotion-draft-transfer.service'),publisher=require('../src/services/content-promotion-publisher.service');
const {PDFDocument}=require('pdf-lib');
const suffix=crypto.randomUUID().slice(0,8),slug='promotion-plan-'+suffix,book='promotion-book-'+suffix,exam='promotion-exam-'+suffix,sy=crypto.randomUUID(),stage=crypto.randomUUID();
const actor='owner@example.test';
const make=data=>({version:1,issuer:'exampro-staging',audience:'exampro-production',action:'draft-transfer',requestId:crypto.randomUUID(),issuedAt:Date.now(),actor,data});
const send=e=>publisher.receive(e,publisher.signature(e,process.env.CONTENT_PROMOTION_SECRET));
const publish=(e,revision)=>({...make({transferId:e.requestId,revision,acknowledged:true}),action:'draft-publish'});
test.before(async()=>{await db.query(fs.readFileSync('src/db/study-plans.sql','utf8'));await db.query(fs.readFileSync('src/db/content-promotion.sql','utf8'));});
test.after(async()=>{
 try{
 await db.query("DELETE FROM content_draft_transfer_events WHERE source_id=$1 OR result->>'slug'=$2",[book,slug]);
 await db.query('DELETE FROM study_task_questions WHERE task_id IN (SELECT t.id FROM study_tasks t JOIN study_plans p ON p.id=t.plan_id WHERE p.slug=$1)',[slug]);
 await db.query('DELETE FROM study_tasks WHERE plan_id IN (SELECT id FROM study_plans WHERE slug=$1)',[slug]);
 await db.query('DELETE FROM study_days WHERE plan_id IN (SELECT id FROM study_plans WHERE slug=$1)',[slug]);
 await db.query('DELETE FROM study_plans WHERE slug=$1',[slug]);
 await db.query('DELETE FROM study_topics WHERE syllabus_id=$1',[sy]);
 await db.query('DELETE FROM study_syllabuses WHERE id=$1',[sy]);
 await db.query('DELETE FROM study_exams WHERE id=$1',[exam]);
 await db.query('DELETE FROM ebook_pdf_assets WHERE slug=$1',[book]);
 await db.query('DELETE FROM ebooks WHERE slug=$1',[book]);
 }finally{await db.end();}
});
test('new private ebook transfers protected PDF atomically and retains preview access policy',async()=>{
 const seed=structuredClone(require('../content/ebooks-starter.json')[0]);
 const pdf=await PDFDocument.create();for(let i=0;i<4;i++)pdf.addPage();
 const bytes=Buffer.from(await pdf.save());
 const data={kind:'ebook',sourceId:book,sourceRevision:1,document:{...seed,visibility:'admin_only',accessLevel:'pro',freePreviewPages:2,allowFullPdfDownload:false,linkedMockTestId:'',pdfUrl:'/api/v1/ebooks/'+book+'/pdf'},asset:{filename:'fixture.pdf',base64:bytes.toString('base64')}};
 const e=make(data);const result=await send(e);
 assert.equal(result.status,'admin_only');assert.equal((await send(e)).replayed,true);
 await assert.rejects(send(make(data)),/already exists/);
 const b=(await db.query('SELECT * FROM ebooks WHERE slug=$1',[book])).rows[0];
 assert.equal(b.access_level,'pro');assert.equal(b.visibility,'admin_only');assert.equal(b.allow_full_pdf_download,false);
 const a=(await db.query('SELECT * FROM ebook_pdf_assets WHERE slug=$1',[book])).rows[0];
 assert.equal((await PDFDocument.load(a.bytes)).getPageCount(),4);
 assert.equal((await PDFDocument.load(a.preview_bytes)).getPageCount(),2);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM ebook_access WHERE slug=$1',[book])).rows[0].n,0);
 await assert.rejects(require('../src/services/ebooks.service').pdf(book,null),e=>[403,404].includes(e.statusCode));
 const pub=publish(e,result.revision);
 const visible=await send(pub);assert.equal(visible.status,'public');
 assert.equal((await send(pub)).replayed,true);
});
test('new study curriculum, tasks and plan transfer stay private and preserve existing editions',async()=>{
 // Build source in same disposable DB, then remove it to simulate an empty target.
 const v=require('../src/services/study-plans.validation');
 const graph=transfer.normalizeCurriculum({exam:{id:exam,name:'Synthetic exam',source_url:'https://example.test/exam',category:'IT Certifications'},sy:{id:sy,exam_id:exam,version:'test',source_url:'https://example.test/syllabus'},topics:[{id:stage,syllabus_id:sy,kind:'stage',name:'Stage'}],prereqs:[]});
 const p=v.plan({slug,exam_id:exam,syllabus_id:sy,title:'Synthetic plan',duration:1,daily_minutes:30});
 const t=v.task({day:1,title:'Synthetic reading',kind:'reading',minutes:30,topic_id:stage});
 const data={kind:'study',sourceId:crypto.randomUUID(),sourceRevision:1,plan:p,days:[{day:1,objectives:'Read'}],tasks:[{...t,question_ids:[]}],curriculum:graph,
 dependencies:transfer.digest({curriculum:graph,rr:[],mm:[],qq:[],py:[],bb:[]})};
 const bad=make({...data,dependencies:'0'.repeat(64)});
 await assert.rejects(send(bad),/dependencies differ/);
 assert.equal((await db.query('SELECT id FROM study_exams WHERE id=$1',[exam])).rowCount,0);
 const e=make(data),first=await send(e);
 assert.equal(first.status,'draft');assert.equal(first.edition,1);
 assert.equal((await send(e)).replayed,true);
 assert.equal((await db.query('SELECT status FROM study_exams WHERE id=$1',[exam])).rows[0].status,'draft');
 assert.equal((await db.query('SELECT verified_at FROM study_syllabuses WHERE id=$1',[sy])).rows[0].verified_at,null);
 assert.equal((await db.query('SELECT status FROM study_topics WHERE id=$1',[stage])).rows[0].status,'draft');
 await assert.rejects(send(make(data)),/draft already exists/);
 await assert.rejects(send(publish(e,first.revision)),/Not ready to publish/);
 // Test the real prerequisite review method, then publish through the bridge.
 const reviewed=await require('../src/services/study-plans.service').reviewPrerequisites({email:actor},first.targetId,{revision:first.revision,acknowledged:true,exam:true,syllabus:true,topics:true});
 const publishRequest=publish(e,reviewed.revision);
 assert.equal((await send(publishRequest)).status,'published');
 assert.equal((await send(publishRequest)).replayed,true);
 const second=await send(make(data));assert.equal(second.edition,2);assert.equal(second.status,'draft');
 assert.equal((await db.query('SELECT status FROM study_plans WHERE id=$1',[first.targetId])).rows[0].status,'published');
 assert.equal((await db.query('SELECT count(*)::int AS n FROM study_tasks WHERE plan_id=$1',[first.targetId])).rows[0].n,1);
});

test('seven reviewed mock releases with remapped topics can transfer the study plan only after exact dependency checks',async()=>{
 const release=require('../src/services/content-mock-release.service');
 const tag=crypto.randomUUID().slice(0,8),planSlug='linked-study-'+tag,examId='linked-exam-'+tag,syId=crypto.randomUUID(),stageId=crypto.randomUUID(),sourceId=crypto.randomUUID();
 const mocks=[],topics=[],releaseIds=[],packages=[],counts=[15,15,15,15,20,20,50];
 const request=(action,data,requestId=crypto.randomUUID())=>({...make(data),action,requestId});
 async function clearPlan(){
  await db.query('DELETE FROM study_task_questions WHERE task_id IN (SELECT t.id FROM study_tasks t JOIN study_plans p ON p.id=t.plan_id WHERE p.slug=$1)',[planSlug]);
  await db.query('DELETE FROM study_tasks WHERE plan_id IN (SELECT id FROM study_plans WHERE slug=$1)',[planSlug]);
  await db.query('DELETE FROM study_days WHERE plan_id IN (SELECT id FROM study_plans WHERE slug=$1)',[planSlug]);
  await db.query('DELETE FROM study_plans WHERE slug=$1',[planSlug]);
  await db.query('DELETE FROM study_topics WHERE syllabus_id=$1',[syId]);
  await db.query('DELETE FROM study_syllabuses WHERE id=$1',[syId]);
  await db.query('DELETE FROM study_exams WHERE id=$1',[examId]);
 }
 try{
  await db.query(fs.readFileSync('src/db/content-mock-release.sql','utf8'));
  await db.query('INSERT INTO study_exams(id,name,source_url) VALUES($1,$2,$3)',[examId,'Synthetic linked exam','https://example.test/exam']);
  await db.query('INSERT INTO study_syllabuses(id,exam_id,version,source_url) VALUES($1,$2,$3,$4)',[syId,examId,'fixture','https://example.test/syllabus']);
  await db.query("INSERT INTO study_topics(id,syllabus_id,kind,name) VALUES($1,$2,'stage','Stage')",[stageId,syId]);
  await db.query("INSERT INTO study_plans(id,slug,edition,exam_id,syllabus_id,title,duration,daily_minutes,access_policy,created_by) VALUES($1,$2,1,$3,$4,'Synthetic seven day study',7,82,'free',$5)",[sourceId,planSlug,examId,syId,actor]);
  for(let day=1;day<=7;day++){
   const topic='linked-topic-'+tag+'-'+day,mock='linked-mock-'+tag+'-'+day,n=counts[day-1];topics.push(topic);mocks.push(mock);
   await db.query('INSERT INTO mock_topics(id,name,category,active) VALUES($1,$2,$3,true)',[topic,'Synthetic topic '+day,'Training']);
   for(let pos=0;pos<n;pos++){
    await db.query("INSERT INTO mock_questions(id,topic_id,position,question,options,answer,explanation,difficulty,active,review_status,reviewed_at,reviewed_by,access_tier) VALUES($1,$2,$3,$4,$5::jsonb,$6,$7,'Easy',true,'published',$8,$9,'free')",[crypto.randomUUID(),topic,pos,'Synthetic '+tag+' day '+day+' question '+pos,JSON.stringify(['One','Two','Three','Four']),pos%4,'Synthetic rationale.','2026-01-01T00:00:00Z',actor]);
   }
   const sections=day===7?[{name:'Cloud concepts',parts:[{topic,from:0,to:14}]},{name:'Architecture',parts:[{topic,from:14,to:33}]},{name:'Governance',parts:[{topic,from:33,to:50}]}]:[{name:'Practice',parts:[{topic,from:0,to:n}]}];
   await db.query("INSERT INTO mock_tests(id,name,exam,minutes,marks_per_correct,negative_marks,pass_percent,level,tier,sections,active) VALUES($1,$2,'Training',$3,1,0,70,'Practice','free',$4::jsonb,false)",[mock,'Synthetic day '+day,n,JSON.stringify(sections)]);
   await db.query('INSERT INTO study_days(plan_id,day,objectives) VALUES($1,$2,$3)',[sourceId,day,'Study day '+day]);
   for(let order=1;order<=3;order++)await db.query('INSERT INTO study_tasks(plan_id,day,topic_id,title,kind,minutes,display_order,mock_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[sourceId,day,stageId,'Task '+order,order===3?'mock':order===2?'revision':'reading',order===3?n:order===2?20:40,order,order===3?mock:null]);
   packages.push(await release.source(mock));
  }
  const data=await transfer.source('study',sourceId);
  assert.equal(data.tasks.length,21);assert.equal(data.days.length,7);
  await clearPlan();
  for(const mock of mocks)await db.query('DELETE FROM mock_tests WHERE id=$1',[mock]);
  for(const topic of topics)await db.query('DELETE FROM mock_topics WHERE id=$1',[topic]);
  await assert.rejects(send(make(data)),/Linked mocks are missing/);
  assert.equal((await db.query('SELECT id FROM study_exams WHERE id=$1',[examId])).rowCount,0);
  for(const p of packages){
   const revision=release.summary(p).revision,transferId=crypto.randomUUID();releaseIds.push(transferId);
   const staged=await send(request('mock-transfer',{package:p,revision},transferId));assert.equal(staged.status,'private-draft');
   assert.equal((await db.query('SELECT id FROM mock_tests WHERE id=$1',[p.sourceId])).rowCount,0);
   const live=await send(request('mock-publish',{transferId,revision,acknowledged:true}));assert.equal(live.status,'published');
   assert.ok(live.ownedTopics.every(t=>!topics.includes(t)));
  }
  const qid=packages[0].questions[0].id;
  const original=packages[0].questions[0].explanation;
  await db.query('UPDATE mock_questions SET explanation=$2 WHERE id=$1',[qid,'Changed rationale.']);
  await assert.rejects(send(make(data)),/dependencies differ/);
  assert.equal((await db.query('SELECT id FROM study_exams WHERE id=$1',[examId])).rowCount,0);
  await db.query('UPDATE mock_questions SET explanation=$2 WHERE id=$1',[qid,original]);
  await db.query('UPDATE mock_tests SET minutes=minutes+1 WHERE id=$1',[mocks[0]]);
  await assert.rejects(send(make(data)),/dependencies differ/);
  await db.query('UPDATE mock_tests SET minutes=minutes-1 WHERE id=$1',[mocks[0]]);
  await db.query('UPDATE mock_tests SET active=false WHERE id=$1',[mocks[0]]);
  await assert.rejects(send(make(data)),/not published/);
  await db.query('UPDATE mock_tests SET active=true WHERE id=$1',[mocks[0]]);
  const e=make(data),received=await send(e);
  assert.equal(received.status,'draft');assert.equal((await send(e)).replayed,true);
  const saved=(await db.query('SELECT status,published_at FROM study_plans WHERE id=$1',[received.targetId])).rows[0];
  assert.deepEqual(saved,{status:'draft',published_at:null});
  const tasks=(await db.query('SELECT day,mock_id FROM study_tasks WHERE plan_id=$1 AND mock_id IS NOT NULL ORDER BY day',[received.targetId])).rows;
  assert.deepEqual(tasks.map(t=>t.mock_id),mocks);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM study_tasks WHERE plan_id=$1',[received.targetId])).rows[0].n,21);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM study_enrollments WHERE plan_id=$1',[received.targetId])).rows[0].n,0);
  await assert.rejects(send(publish(e,received.revision)),/Not ready to publish/);
  const reviewed=await require('../src/services/study-plans.service').reviewPrerequisites({email:actor},received.targetId,{revision:received.revision,acknowledged:true,exam:true,syllabus:true,topics:true});
  assert.equal((await send(publish(e,reviewed.revision))).status,'published');
 }finally{
  await db.query("DELETE FROM content_draft_transfer_events WHERE source_id=$1 OR result->>'slug'=$2",[sourceId,planSlug]);
  await clearPlan();
  for(const mock of mocks)await db.query('DELETE FROM mock_tests WHERE id=$1',[mock]);
  for(const t of topics)await db.query('DELETE FROM mock_topics WHERE id=$1',[t]);
  for(const rid of releaseIds){await db.query('DELETE FROM content_mock_release_events WHERE transfer_id=$1 OR request_id=$1',[rid]);await db.query('DELETE FROM mock_topics WHERE id LIKE $1',['nm-'+rid.replace(/-/g,'')+'-%']);}
 }
});
