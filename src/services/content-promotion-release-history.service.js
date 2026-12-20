'use strict';
// Local production read-only audit. Never enables the receiver or transmits content.
async function releaseHistory(db=require('../config/database'),env=process.env){
 if(env.EXAMPRO_ENV!=='production')throw Object.assign(new Error('Production audit only.'),{statusCode:404});
 const client=await db.getClient();
 try{
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const available=(await client.query("SELECT to_regclass('public.content_promotion_events') IS NOT NULL AS mocks,to_regclass('public.content_draft_transfer_events') IS NOT NULL AS drafts")).rows[0];
  const mocks=available.mocks?(await client.query("SELECT request_id,'mock' AS kind,action,target_id,NULL::text AS status,created_at FROM content_promotion_events ORDER BY created_at DESC LIMIT 100")).rows:[];
  const drafts=available.drafts?(await client.query("SELECT request_id,kind,CASE WHEN result ? 'transferId' THEN 'publish' ELSE 'draft-transfer' END AS action,result->>'targetId' AS target_id,result->>'status' AS status,created_at FROM content_draft_transfer_events ORDER BY created_at DESC LIMIT 100")).rows:[];
  await client.query('COMMIT');
  return {available,events:[...mocks,...drafts].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)).slice(0,100)};
 }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}
}
module.exports={releaseHistory};
