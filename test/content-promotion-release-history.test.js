'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {releaseHistory}=require('../src/services/content-promotion-release-history.service');
test('production audit rejects staging and unknown environments before database access',async()=>{
 for(const env of [{},{EXAMPRO_ENV:'staging'}])await assert.rejects(releaseHistory({getClient(){throw Error('DB accessed');}},env),/Production audit only/);
});
function fixture(available){
 const calls=[];let released=false;
 const db={getClient:async()=>({query:async sql=>{
  calls.push(sql);
  if(sql.includes('to_regclass'))return {rows:[available]};
  if(sql.includes('FROM content_promotion_events'))return {rows:[{request_id:'m',kind:'mock',action:'append',target_id:'mock',created_at:'2026-01-01'}]};
  if(sql.includes('FROM content_draft_transfer_events'))return {rows:[{request_id:'d',kind:'study',action:'publish',target_id:'plan',created_at:'2026-01-02'}]};
  return {rows:[]};
 },release(){released=true;}})};
 return {db,calls,released:()=>released};
}
test('missing ledgers return explicit unavailable status, not query failures',async()=>{
 const f=fixture({mocks:false,drafts:false});
 assert.deepEqual(await releaseHistory(f.db,{EXAMPRO_ENV:'production'}),{available:{mocks:false,drafts:false},events:[]});
 assert.equal(f.calls.length,3);assert.match(f.calls[0],/READ ONLY/);assert.equal(f.released(),true);
});
test('both ledgers provide bounded chronological metadata with receiver disabled',async()=>{
 const f=fixture({mocks:true,drafts:true});const result=await releaseHistory(f.db,{EXAMPRO_ENV:'production',CONTENT_PROMOTION_RECEIVE:'false'});
 assert.deepEqual(result.events.map(e=>e.request_id),['d','m']);
 assert.ok(f.calls.every(s=>/^(BEGIN|SELECT|COMMIT)/.test(s)));assert.ok(f.calls.filter(s=>s.includes('ORDER BY')).every(s=>s.includes('LIMIT 100')));
 assert.equal(f.released(),true);
});
