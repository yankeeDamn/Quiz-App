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
