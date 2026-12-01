'use strict';

// Read-only first increment. No production credentials, cross-environment requests,
// import, publishing, or mutation. A manifest pasted by an admin is untrusted;
// a future publisher MUST re-read and revalidate the target under a transaction.
const crypto = require('node:crypto');
const { isFullCglMock } = require('./ssc-full-mock-classifier');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]{1,38}$/;
const HEX = /^[0-9a-f]{64}$/;
const MAX_APPEND = 50;
const fail = (message, statusCode=409) => Object.assign(new Error(message), {statusCode});
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const stemHash = question => digest(String(question).normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase());
const configuredCount = section => section.parts.reduce((sum,p)=>sum+p.to-p.from,0);
function status(env = process.env.EXAMPRO_ENV) {
  return {environment: ['staging','production'].includes(env) ? env : 'unconfigured', mode:'preview-only', canPublish:false};
}
function validateTarget(target) {
  if (!target || target.version!==1 || target.environment!=='production' ||
      !SLUG.test(target.id||'') || typeof target.name!=='string' || target.name.length>120 ||
      target.tier!=='premium' || target.active!==true || target.fullSsc!==false ||
      !HEX.test(target.revision||'') || !Number.isInteger(target.minutes) || target.minutes<1 || target.minutes>300 ||
      !Array.isArray(target.sections) || !target.sections.length || target.sections.length>8 ||
      target.sections.some(s=>!s || typeof s.name!=='string' || !s.name || s.name.length>60 ||
        !Number.isInteger(s.count) || s.count<1 || s.count>6000 || !Number.isInteger(s.parts) || s.parts<1 || s.parts>12) ||
      !Array.isArray(target.questionIds) || !Array.isArray(target.stemHashes)) {
    throw fail('Provide a production manifest for a live, non-full-length-SSC Pro mock.',400);
  }
  const total=target.sections.reduce((sum,s)=>sum+s.count,0);
  if(total>48000 || target.questionIds.length!==total || target.stemHashes.length!==total ||
     target.questionIds.some(id=>typeof id!=='string'||!UUID.test(id)) ||
     new Set(target.questionIds).size!==total ||
     target.stemHashes.some(hash=>typeof hash!=='string'||!HEX.test(hash))) throw fail('Production manifest question mapping is invalid.',400);
  return total;
}
function validateSelection(ids) {
  if(!Array.isArray(ids)||!ids.length||ids.length>MAX_APPEND||
     ids.some(id=>typeof id!=='string'||!UUID.test(id))||
     new Set(ids.map(id=>id.toLowerCase())).size!==ids.length) throw fail('Select 1 to 50 distinct question IDs.',400);
  return ids.map(id=>id.toLowerCase());
}
function planAppend(target, sectionIndex, ids, rows, checkQuestion, revision) {
  const before=validateTarget(target);
  const selected=validateSelection(ids);
  if(!Number.isInteger(sectionIndex)||!target.sections[sectionIndex])throw fail('Choose a valid target section.',400);
  // A dedicated future topic/range needs a spare slot. Never expand existing ranges.
  if(target.sections[sectionIndex].parts>=12)throw fail('Target section has no spare question range.');
  const byId=new Map(rows.map(q=>[q.id,q]));
  const existingIds=new Set(target.questionIds.map(id=>id.toLowerCase()));
  const hashes=new Set(target.stemHashes);
  const questions=selected.map(id=>{
    const q=byId.get(id);
    if(!q||q.active!==true||q.topic_active!==true||q.access_tier!=='premium'||
       q.review_status!=='published'||!q.reviewed_at||!q.reviewed_by||
       !checkQuestion(q).ok)throw fail('Every selected question must be active, valid, Pro-only and human-reviewed/published in staging.');
    const hash=stemHash(q.question);
    if(existingIds.has(id)||hashes.has(hash))throw fail('Duplicate question detected in the target or selected batch.');
    hashes.add(hash);
    return {id,question:q.question,revision:revision(q)};
  });
  return {version:1,mode:'preview-only',canPublish:false,targetId:target.id,targetName:target.name,
    targetRevision:target.revision,sectionIndex,sectionName:target.sections[sectionIndex].name,
    before,after:before+questions.length,minutes:target.minutes,questions,
    warning:'Unverified production snapshot; revalidate on the production server before any future publication.'};
}
async function snapshot(client,id) {
  const content=require('./content.service');
  const workflow=require('./question-workflow.service');
    const {rows:[row]}=await client.query('SELECT * FROM mock_tests WHERE id=$1 AND active AND tier=$2',[id,'premium']);
    if(!row||isFullCglMock(row))throw fail('Only existing live, non-full-length-SSC Pro mocks are supported.');
    const raw=row.sections;
    if(!Array.isArray(raw)||raw.some(s=>!Array.isArray(s?.parts)))throw fail('Invalid target mapping.');
    const topicIds=[...new Set(raw.flatMap(s=>s.parts.map(p=>p.topic)))];
    const checked=content.checkTest({name:row.name,exam:row.exam,level:row.level,tier:row.tier,minutes:row.minutes,
      marksPerCorrect:row.marks_per_correct,negativeMarks:row.negative_marks,passPercent:row.pass_percent,sections:raw},topicIds);
    if(!checked.ok)throw fail(checked.error);
    const sections=checked.value.sections;
    const parts=sections.flatMap(s=>s.parts);
    const {rows}=await client.query(`SELECT q.id,q.topic_id,q.position,q.question,q.options,q.answer,q.explanation,q.difficulty,
      q.active,q.review_status,q.reviewed_at,q.access_tier,t.active AS topic_active FROM mock_questions q
      JOIN mock_topics t ON t.id=q.topic_id WHERE q.topic_id=ANY($1::text[]) ORDER BY q.topic_id,q.position`,[topicIds]);
    const selected=rows.filter(q=>parts.some(p=>p.topic===q.topic_id&&q.position>=p.from&&q.position<p.to));
    const total=sections.reduce((sum,s)=>sum+configuredCount(s),0);
    if(selected.length!==total||new Set(selected.map(q=>q.topic_id+':'+q.position)).size!==total||
       selected.some(q=>!q.active||!q.topic_active||q.review_status!=='published'||!q.reviewed_at))throw fail('Existing mock mapping is not publication-ready.');
    const result={version:1,environment:'production',id:row.id,name:row.name,tier:'premium',active:true,fullSsc:false,
      minutes:row.minutes,sections:sections.map(s=>({name:s.name,count:configuredCount(s),parts:s.parts.length})),
      revision:digest([row.id,checked.value,selected.map(q=>[q.id,q.topic_id,q.position,workflow.revision(q)])]),
      questionIds:selected.map(q=>q.id),stemHashes:selected.map(q=>stemHash(q.question))};
    validateTarget(result);
    return {manifest:result, definition:{...checked.value,id:row.id}, sections:raw};

}
async function manifest(id) {
  if(status().environment!=='production')throw fail('Production manifest export is only available in explicitly configured production.',404);
  if(!SLUG.test(id))throw fail('Invalid mock ID.',400);
  const db=require('../config/database');
  const client=await db.getClient();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const {manifest:result}=await snapshot(client,id);
    await client.query('COMMIT');
    return result;
  }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}
}
async function preview(input) {
  if(status().environment!=='staging')throw fail('Promotion previews are staging-only.',404);
  validateTarget(input?.target);
  const ids=validateSelection(input?.questionIds);
  const db=require('../config/database');
  const {rows}=await db.query(`SELECT q.id,q.question,q.options,q.answer,q.explanation,q.difficulty,
    q.active,q.review_status,q.reviewed_at,q.reviewed_by,q.access_tier,t.active AS topic_active
    FROM mock_questions q JOIN mock_topics t ON t.id=q.topic_id WHERE q.id=ANY($1::uuid[])`,[ids]);
  return planAppend(input.target,input.sectionIndex,ids,rows,require('./content.service').checkQuestion,
    require('./question-workflow.service').revision);
}
module.exports={status,manifest,preview,planAppend,stemHash,validateTarget,validateSelection,snapshot};
