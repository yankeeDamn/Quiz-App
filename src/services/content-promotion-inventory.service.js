'use strict';
// Content-only inventories; no student, billing, answer, or file contents.
async function inventory(db=require('../config/database')){
 const client=await db.getClient();
 try{
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const available=(await client.query("SELECT to_regclass('public.study_plans') IS NOT NULL AS study,to_regclass('public.ebooks') IS NOT NULL AS ebooks")).rows[0];
  const plans=available.study?(await client.query(`SELECT p.id,p.slug,p.edition,p.title,p.status,p.revision,p.access_policy,e.category,
    (SELECT count(*)::int FROM study_days d WHERE d.plan_id=p.id) AS days,
    (SELECT count(*)::int FROM study_tasks t WHERE t.plan_id=p.id) AS tasks,
    (SELECT count(DISTINCT t.mock_id)::int FROM study_tasks t WHERE t.plan_id=p.id) AS mock_dependencies,
    (SELECT count(DISTINCT t.resource_id)::int FROM study_tasks t WHERE t.plan_id=p.id) AS resource_dependencies,
    (SELECT count(DISTINCT q.question_id)::int FROM study_tasks t JOIN study_task_questions q ON q.task_id=t.id WHERE t.plan_id=p.id) AS question_dependencies,
    (SELECT count(*)::int FROM study_topics t WHERE t.syllabus_id=p.syllabus_id AND t.status<>'published') AS unpublished_topics
    FROM study_plans p JOIN study_exams e ON e.id=p.exam_id ORDER BY p.slug,p.edition DESC LIMIT 500`)).rows:[];
  const ebooks=available.ebooks?(await client.query(`SELECT e.slug,e.document->>'title' AS title,e.revision,e.visibility,e.access_level,e.free_preview_pages,e.allow_full_pdf_download,
    e.is_bundled_public_edition, a.slug IS NOT NULL AS has_pdf, COALESCE(a.preview_pages,0) AS actual_preview_pages
    FROM ebooks e LEFT JOIN ebook_pdf_assets a ON a.slug=e.slug WHERE NOT e.archived ORDER BY e.slug LIMIT 500`)).rows:[];
  await client.query('COMMIT');
  return {mode:'inventory-only',canPublish:false,available,plans,ebooks};
 }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}
}
function compare(staging,production){
 const index=(rows,key)=>new Map(rows.map(x=>[key(x),x]));
 const planKey=p=>p.slug+':'+p.edition;
 const p=index(production.plans,planKey),e=index(production.ebooks,b=>b.slug);
 const compareRows=(rows,map,key)=>rows.map(row=>{const target=map.get(key(row));return {source:row,target:target||null,
   status:!target?'missing-in-production':JSON.stringify(row)===JSON.stringify(target)?'metadata-match':'review-differences',canPublish:false};});
 return {mode:'inventory-only',canPublish:false,plans:compareRows(staging.plans,p,planKey),ebooks:compareRows(staging.ebooks,e,b=>b.slug)};
}
module.exports={inventory,compare};
