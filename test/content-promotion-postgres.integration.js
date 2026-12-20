'use strict';
// This test MUST run on the disposable local CI postgres instance, never Neon.
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const url=new URL(process.env.PROMOTION_TEST_DATABASE_URL||'https://invalid.invalid');
if(process.env.NODE_ENV!=='test'||!['localhost','127.0.0.1'].includes(url.hostname)||url.pathname!=='/ebook_tests'||!['postgres:','postgresql:'].includes(url.protocol))
 throw Error('Explicit disposable local promotion test DB required');
process.env.DATABASE_URL=url.toString();
process.env.EXAMPRO_ENV='production';
process.env.CONTENT_PROMOTION_RECEIVE='true';
process.env.CONTENT_PROMOTION_SECRET='ci-only-promotion-signing-secret-not-for-use-in-production';
process.env.CONTENT_PROMOTION_APPROVERS='owner@example.test';
process.env.CONTENT_PROMOTION_EXPECTED_DB_HOST=url.hostname;
process.env.CONTENT_PROMOTION_PEER_DB_HOST='staging.invalid';
const db=require('../src/config/database'),pub=require('../src/services/content-promotion-publisher.service'),
 pre=require('../src/services/content-promotion-preflight.service'),workflow=require('../src/services/question-workflow.service');
const mocks=require('../src/services/mocks.service');
const uid=crypto.randomUUID(),qid=crypto.randomUUID(),newId=crypto.randomUUID(),appendId=crypto.randomUUID(),undoId=crypto.randomUUID();
const topic='sync-fixture-'+uid.slice(0,8),target='pro-fixture-'+uid.slice(0,8),newTopic='sync-'+appendId.replace(/-/g,'');
const q={id:newId,question:'New synthetic question '+uid,options:['Label A','Label B','Label C','Label D'],answer:0,explanation:'Synthetic answer is A.',difficulty:'Easy',active:true,topic_active:true,access_tier:'premium',review_status:'published',reviewed_at:new Date().toISOString(),reviewed_by:'teacher@example.test'};
const request=(action,requestId,data)=>({version:1,issuer:'exampro-staging',audience:'exampro-production',issuedAt:Date.now(),requestId,actor:'owner@example.test',action,data});
const receive=e=>pub.receive(e,pub.signature(e,process.env.CONTENT_PROMOTION_SECRET));
test.before(async()=>{
 const sql=fs.readFileSync(path.join(__dirname,'../src/db/content-promotion.sql'),'utf8');
 await db.query(sql);await db.query(sql);
 await db.query('INSERT INTO mock_topics(id,name,category,active) VALUES($1,$2,$3,true)',[topic,'Synthetic source','Banking']);
 await db.query("INSERT INTO mock_questions(id,topic_id,position,question,options,answer,explanation,difficulty,active,review_status,reviewed_at,reviewed_by,access_tier) VALUES($1,$2,0,$3,$4::jsonb,0,'Old explanation','Easy',true,'published',now(),'teacher@example.test','premium')",[qid,topic,'Old synthetic question '+uid,JSON.stringify(q.options)]);
 await db.query("INSERT INTO mock_tests(id,name,exam,minutes,marks_per_correct,negative_marks,level,tier,sections,active,pass_percent) VALUES($1,'Synthetic Pro mock','Banking',30,1,0,'Moderate','premium',$2::jsonb,true,50)",[target,JSON.stringify([{name:'Reasoning',parts:[{topic,from:0,to:1}]}])]);
 await db.query('INSERT INTO users(id,email) VALUES($1,$2)',[uid,uid+'@example.test']);
 const snapshot={questions:[{id:topic+':0',question:'old'}],name:'old version',minutes:30};
 await db.query("INSERT INTO exam_attempts_v2(user_id,test_id,snapshot,deadline_at) VALUES($1,$2,$3::jsonb,now()+interval '30 minutes')",[uid,target,JSON.stringify(snapshot)]);
 await db.query("INSERT INTO exam_attempts_v2(user_id,test_id,snapshot,deadline_at,submitted_at,result) VALUES($1,$2,$3::jsonb,now(),now(),$4::jsonb)",[uid,target,JSON.stringify(snapshot),JSON.stringify({score:1,total:1})]);
});
test.after(async()=>{
 try{
  await db.query('DELETE FROM content_promotion_events WHERE request_id=$1',[undoId]);
  await db.query('DELETE FROM content_promotion_events WHERE request_id=$1',[appendId]);
  await db.query('DELETE FROM mock_tests WHERE id=$1',[target]);
  await db.query('DELETE FROM mock_topics WHERE id=ANY($1::text[])',[[topic,newTopic]]);
  await db.query('DELETE FROM users WHERE id=$1',[uid]);
 }finally{await db.end();}
});
test('real SQL append, idempotent retry, stale rejection and rollback preserve attempts and question identifiers',async()=>{
 const attempts=async()=>(await db.query('SELECT id,snapshot,result FROM exam_attempts_v2 WHERE user_id=$1 ORDER BY id',[uid])).rows;
 const beforeAttempts=await attempts();
 const original=await pre.manifest(target);
 assert.equal(original.questionIds.length,1);
 const data={targetId:target,targetRevision:original.revision,sectionIndex:0,questions:[{...q,revision:workflow.revision(q)}]};
 const e=request('append',appendId,data);
 const added=await receive(e);assert.equal(added.after,2);assert.equal(added.before,1);
 assert.deepEqual((await pre.manifest(target)).questionIds.sort(),[qid,newId].sort());
 assert.equal((await receive(e)).replayed,true);
 await assert.rejects(receive(request('append',appendId,{...data,sectionIndex:1})),/reused/);
 await assert.rejects(receive(request('append',crypto.randomUUID(),data)),/changed/);
 const live=await mocks.findMock(target);assert.ok(live);assert.equal(live.build().questions.length,2);
 assert.deepEqual(await attempts(),beforeAttempts);
 const undone=await receive(request('rollback',undoId,{sourceId:appendId,targetRevision:added.revision}));
 assert.equal(undone.after,1);assert.equal(undone.revision,original.revision);
 assert.equal((await db.query('SELECT id FROM mock_questions WHERE id=$1',[newId])).rowCount,1);
 assert.equal((await mocks.findMock(target)).build().questions.length,1);
 assert.deepEqual(await attempts(),beforeAttempts);
 assert.equal((await db.query('SELECT request_id FROM content_promotion_events WHERE target_id=$1',[target])).rowCount,2);
});
