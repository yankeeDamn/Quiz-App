'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs');
const url=new URL(process.env.PROMOTION_TEST_DATABASE_URL||'https://invalid.invalid');
if(process.env.NODE_ENV!=='test'||!['localhost','127.0.0.1'].includes(url.hostname)||url.pathname!=='/ebook_tests'||!['postgres:','postgresql:'].includes(url.protocol))throw Error('Explicit disposable loopback promotion database required.');
process.env.DATABASE_URL=url.href;process.env.EXAMPRO_ENV='production';process.env.CONTENT_PROMOTION_RECEIVE='true';
process.env.CONTENT_PROMOTION_SECRET='synthetic-mock-release-secret-only-for-ci-not-production';
process.env.CONTENT_PROMOTION_APPROVERS='owner@example.test';process.env.CONTENT_PROMOTION_EXPECTED_DB_HOST=url.hostname;process.env.CONTENT_PROMOTION_PEER_DB_HOST='staging.invalid';
const db=require('../src/config/database'),pub=require('../src/services/content-promotion-publisher.service'),release=require('../src/services/content-mock-release.service'),workflow=require('../src/services/question-workflow.service'),mocks=require('../src/services/mocks.service');
const ids=[],transfers=[],user=crypto.randomUUID();
const request=(action,data,requestId=crypto.randomUUID())=>({version:1,issuer:'exampro-staging',audience:'exampro-production',issuedAt:Date.now(),requestId,actor:'owner@example.test',action,data});
const receive=e=>pub.receive(e,pub.signature(e,process.env.CONTENT_PROMOTION_SECRET));
function packageFor(tier){
 const sourceId='new-mock-'+crypto.randomUUID().slice(0,8);ids.push(sourceId);
 const q={id:crypto.randomUUID(),topic_id:'source-topic',position:0,question:'Synthetic question for '+sourceId,options:['One','Two','Three','Four'],answer:0,explanation:'Synthetic explanation.',difficulty:'Easy',active:true,topic_active:true,review_status:'published',reviewed_at:new Date().toISOString(),reviewed_by:'reviewer@example.test',access_tier:tier};
 return {sourceId,definition:{name:'Synthetic complete mock',exam:'Banking',tier,level:'Easy',minutes:15,marksPerCorrect:2,negativeMarks:0.5,passPercent:50,sections:[{name:'Reasoning',parts:[{topic:q.topic_id,from:0,to:1}]}]},questions:[{...q,revision:workflow.revision(q)}]};
}
test.before(async()=>{const sql=fs.readFileSync('src/db/content-mock-release.sql','utf8');await db.query(sql);await db.query(sql);await db.query('INSERT INTO users(id,email) VALUES($1,$2)',[user,user+'@example.test']);});
test.after(async()=>{try{
 await db.query('DELETE FROM users WHERE id=$1',[user]);
 for(const id of ids)await db.query('DELETE FROM mock_tests WHERE id=$1',[id]);
 for(const id of transfers){await db.query('DELETE FROM content_mock_release_events WHERE transfer_id=$1',[id]);await db.query('DELETE FROM content_mock_release_events WHERE request_id=$1',[id]);await db.query('DELETE FROM mock_topics WHERE id LIKE $1',['nm-'+id.replace(/-/g,'')+'-%']);}
 }finally{await db.end();}});
test('signed complete mock lifecycle for Free and Pro, no draft leak, exact publication and guarded rollback',async()=>{
 for(const tier of ['free','premium']){
  const p=packageFor(tier),revision=release.summary(p).revision,transferId=crypto.randomUUID();transfers.push(transferId);
  const e=request('mock-transfer',{package:p,revision},transferId);
  await assert.rejects(pub.receive(e,'0'.repeat(64)),/signature/);
  const draft=await receive(e);assert.equal(draft.status,'private-draft');assert.equal((await receive(e)).replayed,true);
  assert.equal((await db.query('SELECT id FROM mock_questions WHERE id=$1',[p.questions[0].id])).rowCount,0);
  assert.equal((await db.query('SELECT id FROM mock_tests WHERE id=$1',[p.sourceId])).rowCount,0);
  const preview=await receive(request('mock-status',{transferId}));assert.equal(preview.ready,true);assert.equal(preview.questions[0].answer,0);
  await assert.rejects(receive(request('mock-publish',{transferId,revision:'0'.repeat(64),acknowledged:true})),/changed/);
  await assert.rejects(receive(request('mock-publish',{transferId,revision,acknowledged:false})),/acknowledgement/);
  const publishing=request('mock-publish',{transferId,revision,acknowledged:true});
  const live=await receive(publishing);assert.equal(live.status,'published');assert.equal((await receive(publishing)).replayed,true);
  const actual=await mocks.findMock(p.sourceId);assert.ok(actual);assert.equal(actual.build().questions.length,1);assert.equal(actual.build().tier,tier);
  assert.equal((await db.query('SELECT access_tier FROM mock_questions WHERE id=$1',[p.questions[0].id])).rows[0].access_tier,tier);
  const snapshot={questions:[{id:live.ownedTopics[0]+':0',question:p.questions[0].question}],name:p.definition.name,minutes:15};
  await db.query('INSERT INTO exam_attempts_v2(user_id,test_id,snapshot,deadline_at) VALUES($1,$2,$3::jsonb,now()+interval \'15 minutes\')',[user,p.sourceId,JSON.stringify(snapshot)]);
  const attempts=async()=>(await db.query('SELECT id,snapshot,result FROM exam_attempts_v2 WHERE user_id=$1 AND test_id=$2',[user,p.sourceId])).rows;
  const before=await attempts();
  await assert.rejects(receive(request('mock-rollback',{transferId,revision:'0'.repeat(64),acknowledged:true})),/current publication/);
  const undone=await receive(request('mock-rollback',{transferId,revision:live.releaseRevision,acknowledged:true}));
  assert.equal(undone.status,'rolled-back');assert.equal((await db.query('SELECT active FROM mock_tests WHERE id=$1',[p.sourceId])).rows[0].active,false);
  assert.equal((await db.query('SELECT id FROM mock_questions WHERE id=$1',[p.questions[0].id])).rowCount,1);assert.deepEqual(await attempts(),before);
  assert.equal((await receive(request('mock-status',{transferId}))).status,'rolled-back');
  const duplicate=request('mock-transfer',{package:p,revision});await assert.rejects(receive(duplicate),/already exists/);
 }
});
