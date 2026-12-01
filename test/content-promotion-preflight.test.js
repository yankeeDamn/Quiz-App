'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const p=require('../src/services/content-promotion-preflight.service');
const id='11111111-1111-4111-8111-111111111111', other='22222222-2222-4222-8222-222222222222';
const target=()=>({version:1,environment:'production',id:'pro-mock-1',name:'Pro mock',tier:'premium',active:true,fullSsc:false,
  minutes:30,revision:'a'.repeat(64),sections:[{name:'Section 1',count:1,parts:1}],questionIds:[other],stemHashes:[p.stemHash('Existing question')]});
const q=()=>({id,question:'A fresh question',active:true,topic_active:true,access_tier:'premium',review_status:'published',reviewed_at:'2026-01-01',reviewed_by:'reviewer'});
const plan=(t=target(),rows=[q()],ids=[id],section=0)=>p.planAppend(t,section,ids,rows,()=>({ok:true}),()=> 'b'.repeat(64));
test('preview adds only reviewed new questions and cannot publish',()=>{
  const t=target(),original=structuredClone(t);
  const v=plan(t);
  assert.equal(v.before,1);assert.equal(v.after,2);assert.equal(v.canPublish,false);assert.equal(v.mode,'preview-only');
  assert.deepEqual(t,original);assert.equal(v.questions[0].id,id);assert.equal(v.minutes,30);
  assert.equal('answer' in v.questions[0],false);
});
test('blocks draft, free, retired, inactive topic and absent human review',()=>{
  for(const patch of [{review_status:'draft'},{access_tier:'free'},{active:false},{topic_active:false},{reviewed_at:null},{reviewed_by:null}]){
    assert.throws(()=>plan(target(),[{...q(),...patch}]),/human-reviewed/);
  }
  assert.throws(()=>plan(target(),[]),/human-reviewed/);
});
test('blocks duplicates, malformed manifests, full SSC and exhausted mappings',()=>{
  assert.throws(()=>plan(target(),[q()],[id,id]),/distinct/);
  assert.throws(()=>plan({...target(),questionIds:[id]}),/Duplicate/);
  assert.throws(()=>plan(target(),[{...q(),question:'  EXISTING   QUESTION '}]),/Duplicate/);
  assert.throws(()=>plan({...target(),fullSsc:true}),/manifest/);
  assert.throws(()=>plan({...target(),environment:'staging'}),/manifest/);
  assert.throws(()=>plan({...target(),sections:[{name:'Section 1',count:1,parts:12}]}),/spare/);
  assert.throws(()=>plan(target(),[q()],[id],1),/section/);
});
test('unconfigured and both environments never allow publishing',()=>{
  for(const env of ['','staging','production','unknown'])assert.equal(p.status(env).canPublish,false);
});
test('wrong environment rejects before database access',async()=>{
  const old=process.env.EXAMPRO_ENV;
  try{process.env.EXAMPRO_ENV='staging';await assert.rejects(p.manifest('pro-mock-1'),/only available/);
      process.env.EXAMPRO_ENV='production';await assert.rejects(p.preview({}),/staging-only/);}
  finally{if(old===undefined)delete process.env.EXAMPRO_ENV;else process.env.EXAMPRO_ENV=old;}
});
