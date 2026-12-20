'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const pub=require('../src/services/content-promotion-publisher.service');
const pre=require('../src/services/content-promotion-preflight.service');
const inv=require('../src/services/content-promotion-inventory.service');
const id='11111111-1111-4111-8111-111111111111',qid='22222222-2222-4222-8222-222222222222';
const env={EXAMPRO_ENV:'production',CONTENT_PROMOTION_RECEIVE:'true',CONTENT_PROMOTION_SECRET:'s'.repeat(64),
 CONTENT_PROMOTION_APPROVERS:'owner@example.test',DATABASE_URL:'postgresql://u:p@prod.example.test/db',
 CONTENT_PROMOTION_EXPECTED_DB_HOST:'prod.example.test',CONTENT_PROMOTION_PEER_DB_HOST:'staging.example.test'};
const envelope=(data={},action='append')=>({version:1,issuer:'exampro-staging',audience:'exampro-production',
 issuedAt:1000000,requestId:id,actor:'owner@example.test',action,data});
test('promotion is disabled by default, requires explicit environment and separate database endpoints',()=>{
 assert.equal(pub.gate({}).enabled,false);
 assert.equal(pub.gate(env).enabled,true);
 for(const patch of [{CONTENT_PROMOTION_RECEIVE:'false'},{EXAMPRO_ENV:'staging'},{DATABASE_URL:'postgresql://u:p@staging.example.test/db'},
   {CONTENT_PROMOTION_PEER_DB_HOST:'prod-pooler.example.test'},{CONTENT_PROMOTION_SECRET:'short'}])
   assert.equal(pub.gate({...env,...patch}).enabled,false);
});
test('receiver authenticates exact action, audience, time and approver',()=>{
 const e=envelope(),sign=x=>pub.signature(x,env.CONTENT_PROMOTION_SECRET);
 assert.equal(pub.verify(e,sign(e),env,e.issuedAt),e);
 assert.throws(()=>pub.verify({...e,action:'rollback'},sign(e),env,e.issuedAt),/signature/);
 for(const patch of [{actor:'other@example.test'},{issuer:'other'},{audience:'other'},{issuedAt:0}]){
  const other={...e,...patch};assert.throws(()=>pub.verify(other,sign(other),env,e.issuedAt),/authorization/);
 }
 assert.throws(()=>pub.verify(e,sign(e),{...env,CONTENT_PROMOTION_RECEIVE:'false'},e.issuedAt),/disabled/);
});
const snap=()=>({manifest:{revision:'a'.repeat(64),questionIds:['old-id'],stemHashes:[pre.stemHash('Old question')]},
 definition:{id:'pro-mock-1',name:'Practice mock',exam:'Banking'},
 sections:[{name:'Reasoning',parts:[{topic:'old-topic',from:0,to:1}]}]});
const data={targetRevision:'a'.repeat(64),sectionIndex:0};
test('append preserves all prior ranges, rejects stale revision and duplicate stems',()=>{
 const target=snap(),original=structuredClone(target);
 const next=pub.nextSections(target,data,'sync-topic',[{id:qid,question:'New question'}]);
 assert.deepEqual(target,original);
 assert.deepEqual(next[0].parts,[{topic:'old-topic',from:0,to:1},{topic:'sync-topic',from:0,to:1}]);
 assert.throws(()=>pub.nextSections(target,{...data,targetRevision:'b'.repeat(64)},'sync-topic',[]),/changed/);
 assert.throws(()=>pub.nextSections(target,data,'sync-topic',[{id:qid,question:'OLD QUESTION'}]),/Duplicate/);
 const official=snap();official.definition={id:'ssc-cgl-2026-mock-01',exam:'SSC',name:'SSC CGL'};
 assert.throws(()=>pub.nextSections(official,data,'sync-topic',[{id:qid,question:'New question'}]),/editorial/);
});
test('inventory is comparison-only and distinguishes missing production editions',()=>{
 const source={plans:[{slug:'md-102',edition:2,revision:3}],ebooks:[{slug:'test-book',revision:2}]};
 const target={plans:[{slug:'md-102',edition:1,revision:2}],ebooks:[{slug:'test-book',revision:1}]};
 const r=inv.compare(source,target);
 assert.equal(r.canPublish,false);assert.equal(r.plans[0].status,'missing-in-production');
 assert.equal(r.ebooks[0].status,'review-differences');assert.equal(r.ebooks[0].canPublish,false);
});
test('signed reviewed payload revalidates exact question revision and paid access',()=>{
 const workflow=require('../src/services/question-workflow.service');
 const q={id:qid,question:'Which answer is correct?',options:['A','B','C','D'],answer:0,explanation:'A is correct.',difficulty:'Moderate',
 active:true,topic_active:true,access_tier:'premium',review_status:'published',reviewed_at:'2026-01-01T00:00:00Z',reviewed_by:'teacher@example.test'};
 const payload={targetId:'pro-mock-1',...data,questions:[{...q,revision:workflow.revision(q)}]};
 assert.equal(pub.validateAppend(payload)[0].id,qid);
 assert.throws(()=>pub.validateAppend({...payload,questions:[{...payload.questions[0],question:'Edited after review'}]}),/revision/);
 assert.throws(()=>pub.validateAppend({...payload,questions:[{...payload.questions[0],access_tier:'free'}]}),/review/);
});
test('receiver rolls back a failed transactional insert without committing',async t=>{
 const db=require('../src/config/database'),workflow=require('../src/services/question-workflow.service');
 const oldEnv={};for(const [k,v] of Object.entries(env)){oldEnv[k]=process.env[k];process.env[k]=v;}
 t.after(()=>{for(const [k,v] of Object.entries(oldEnv)){if(v===undefined)delete process.env[k];else process.env[k]=v;}});
 const oldClient=db.getClient,oldSnapshot=pre.snapshot,queries=[];
 t.after(()=>{db.getClient=oldClient;pre.snapshot=oldSnapshot;});
 pre.snapshot=async()=>({...snap(),definition:{id:'pro-mock-1',name:'Practice mock',exam:'Banking',level:'Moderate',tier:'premium',minutes:30,marksPerCorrect:1,negativeMarks:0,passPercent:50}});
 db.getClient=async()=>({query:async(sql)=>{
  queries.push(sql);
  if(sql.includes('SELECT * FROM content_promotion_events'))return {rows:[]};
  if(sql.includes('INSERT INTO mock_questions'))throw Error('fixture insert failure');
  return {rows:[],rowCount:0};
 },release:()=>queries.push('RELEASE')});
 const q={id:qid,question:'A new valid question?',options:['A','B','C','D'],answer:0,explanation:'A is correct.',difficulty:'Moderate',active:true,topic_active:true,access_tier:'premium',review_status:'published',reviewed_at:'2026-01-01T00:00:00Z',reviewed_by:'teacher@example.test'};
 const e={...envelope({targetId:'pro-mock-1',...data,questions:[{...q,revision:workflow.revision(q)}]}),issuedAt:Date.now()};
 await assert.rejects(pub.receive(e,pub.signature(e,env.CONTENT_PROMOTION_SECRET)),/fixture insert failure/);
 assert.ok(queries.includes('ROLLBACK'));assert.ok(!queries.includes('COMMIT'));assert.ok(queries.includes('RELEASE'));
 assert.ok(!queries.some(x=>/UPDATE mock_tests|INSERT INTO content_promotion_events/.test(x)));
});
