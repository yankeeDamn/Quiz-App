'use strict';
const {randomUUID,createHash}=require('node:crypto');
const TTL=6*60*60*1000;
const MAX_BYTES=2*1024*1024;
const sources=['Jobicy','Remotive','Arbeitnow','Greenhouse'];
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const plain=(v,n=220)=>String(v??'').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|amp|quot|#39);/gi,' ').replace(/\s+/g,' ').trim().slice(0,n);
function httpsUrl(value){
 if(typeof value!=='string'||value.length>2048)throw fail('Valid HTTPS application URL required.');
 let u;try{u=new URL(value);}catch{throw fail('Valid HTTPS application URL required.');}
 if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.'))throw fail('Valid HTTPS application URL required.');
 return u.href;
}
function prep(value){if(!value)return undefined;if(typeof value!=='string'||!/^\/(?:india-mocks|certifications|study-plans)(?:\/[a-z0-9-]+)*\/?(?:\?tab=start-learning)?$/.test(value))throw fail('Use an internal preparation link.');return value;}
function date(value){if(!value)return undefined;if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw fail('Invalid deadline date.');return value;}
function normalize(input,prior={}){
 if(!input||typeof input!=='object'||Array.isArray(input))throw fail('Job details required.');
 const x={...prior,...input};
 if(!['govt','it'].includes(x.track)||!['draft','published','expired'].includes(x.status??'draft'))throw fail('Invalid track or status.');
 const title=plain(x.title,160),organization=plain(x.organization,160);
 if(!title||!organization)throw fail('Title and organization required.');
 if(x.eligibilityOrSkills!==undefined&&(!Array.isArray(x.eligibilityOrSkills)||x.eligibilityOrSkills.length>20))throw fail('Skills must be an array of at most 20 values.');
 return {id:prior.id||randomUUID(),track:x.track,title,organization,category:plain(x.category,80)||'Other',location:plain(x.location,120)||'Not specified',isRemote:x.isRemote===true,vacanciesOrSalary:plain(x.vacanciesOrSalary,120)||'Not disclosed',eligibilityOrSkills:(x.eligibilityOrSkills||[]).map(s=>plain(s,60)).filter(Boolean),summary:plain(x.summary),deadlineDate:date(x.deadlineDate),applyUrl: httpsUrl(x.applyUrl),sourceName:prior.sourceName||(x.track==='govt'?'Official Portal':'Direct'),prepLink:prep(x.prepLink),prepLabel:plain(x.prepLabel,80)||undefined,isFeatured:x.isFeatured===true,status:x.status||'draft',postedAt:prior.postedAt||new Date().toISOString()};
}
function effective(x,now=today()){return x.deadlineDate&&x.deadlineDate<now?{...x,status:'expired'}:x;}
function key(x){return createHash('sha256').update(x.title.toLowerCase().replace(/\W/g,'')+'|'+x.organization.toLowerCase().replace(/\W/g,'')).digest('hex');}
function dedupe(items){const seen=new Set(),urls=new Set();return items.filter(x=>{const k=key(x);if(seen.has(k)||urls.has(x.applyUrl))return false;seen.add(k);urls.add(x.applyUrl);return true;});}
function category(title,tags){const s=title+' '+tags.join(' ');return /python|machine learning|data scien|artificial intelligence|\bai\b|llm/i.test(s)?'Python & AI':/devops|cloud|aws|azure|kubernetes/i.test(s)?'Cloud & DevOps':/java\b|backend|back.end/i.test(s)?'Java & Backend':'Software Engineering';}
function mapJob(provider,item,company){
 const title=item.jobTitle||item.title,organization=item.companyName||item.company_name||company;
 const tags=Array.isArray(item.tags)?item.tags.slice(0,8):Array.isArray(item.jobIndustry)?item.jobIndustry.slice(0,8):[];
 if(!title||!organization)return null;
 if(['Arbeitnow','Greenhouse'].includes(provider)&&! /engineer|developer|software|data|cloud|devops|security|programmer|architect|technical|technology|infrastructure|qa\b/i.test(title+' '+tags.join(' ')))return null;
 try{
 const x=normalize({track:'it',title,organization,category:category(title,tags),location:item.jobGeo||item.candidate_required_location||item.location?.name||item.location||'Not specified',isRemote:provider==='Jobicy'||provider==='Remotive'||item.remote===true,vacanciesOrSalary:item.salary||'Not disclosed',eligibilityOrSkills:tags,summary:item.jobExcerpt||item.description||item.content,applyUrl:item.absolute_url||item.url,status:'draft',prepLink:'/certifications?tab=start-learning'});
 return {...x,sourceName:provider};
 }catch{return null;}
}
function providers(env=process.env){
 const result=[{name:'Jobicy',url:'https://jobicy.com/api/v2/remote-jobs?count=20&industry=engineering',array:'jobs'}];
 if(env.JOBS_REMOTIVE_APPROVED==='true')result.push({name:'Remotive',url:'https://remotive.com/api/remote-jobs?category=software-dev&limit=20',array:'jobs'});
 if(env.JOBS_ARBEITNOW_APPROVED==='true')result.push({name:'Arbeitnow',url:'https://www.arbeitnow.com/api/job-board-api',array:'data'});
 for(const slug of [...new Set((env.JOBS_GREENHOUSE_BOARDS||'').split(',').map(s=>s.trim()).filter(s=>/^[a-zA-Z0-9_-]{1,80}$/.test(s)))].slice(0,10))result.push({name:'Greenhouse:'+slug,provider:'Greenhouse',company:slug,url:'https://boards-api.greenhouse.io/v1/boards/'+slug+'/jobs?content=true',array:'jobs'});
 return result;
}
async function fetchProvider(p,fetchImpl=globalThis.fetch){
 const res=await fetchImpl(p.url,{signal:AbortSignal.timeout(8000),redirect:'error',headers:{Accept:'application/json'}});
 if(!res.ok||!res.body)throw Error('Provider unavailable');
 const reader=res.body.getReader();let size=0;const parts=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_BYTES){await reader.cancel();throw Error('Provider response too large');}parts.push(Buffer.from(value));}}finally{reader.releaseLock();}
 const body=JSON.parse(Buffer.concat(parts).toString('utf8'));if(!Array.isArray(body[p.array]))throw Error('Invalid provider response');
 return dedupe(body[p.array].slice(0,200).map(i=>mapJob(p.provider||p.name,i,p.company)).filter(Boolean));
}
const database=()=>require('../config/database');
async function list(admin=false){
 const {rows}=await database().query("SELECT listing FROM career_jobs WHERE NOT deleted AND ($1::boolean OR (listing->>'status'='published' AND (source_key IS NULL OR last_seen_at >= now()-interval '7 days'))) ORDER BY updated_at DESC",[admin]);
 const items=rows.map(r=>effective(r.listing)).filter(x=>admin||x.status==='published').sort((a,b)=>Number(b.isFeatured)-Number(a.isFeatured)||b.postedAt.localeCompare(a.postedAt));
 return admin?items:dedupe(items);
}
async function create(input){const job=normalize(input);job.status='draft';await database().query('INSERT INTO career_jobs(id,listing) VALUES($1,$2)',[job.id,job]);return job;}
async function update(id,input){
 const db=database(), client=await db.getClient();
 try{await client.query('BEGIN');const {rows}=await client.query('SELECT listing,source_key FROM career_jobs WHERE id=$1 AND NOT deleted FOR UPDATE',[id]);if(!rows.length)throw fail('Job not found.',404);
 const old=rows[0].listing;const next=normalize(input,old);
 if(rows[0].source_key&&(next.applyUrl!==old.applyUrl||next.title!==old.title||next.organization!==old.organization||next.track!==old.track))throw fail('Imported title, employer, track and source link are immutable.');
 if(next.status==='published'&&effective(next).status==='expired')throw fail('Cannot publish an expired job.');
 await client.query('UPDATE career_jobs SET listing=$2,updated_at=now() WHERE id=$1',[id,next]);await client.query('COMMIT');return next;
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}
async function remove(id){const r=await database().query('UPDATE career_jobs SET deleted=true,updated_at=now() WHERE id=$1 AND NOT deleted',[id]);if(!r.rowCount)throw fail('Job not found.',404);return {id};}
async function syncState(){const {rows}=await database().query('SELECT * FROM career_job_sync ORDER BY provider');return {providers:providers().map(p=>p.name),results:rows};}
async function syncOne(p){
 const db=database();
 const lock=await db.query("INSERT INTO career_job_sync(provider,attempted_at,state) VALUES($1,now(),'running') ON CONFLICT(provider) DO UPDATE SET attempted_at=now(),state='running' WHERE career_job_sync.attempted_at <= now()-interval '6 hours' RETURNING provider",[p.name]);
 if(!lock.rowCount)return {provider:p.name,state:'cached',imported:0};
 try{const items=await fetchProvider(p);const client=await db.getClient();let imported=0;
 try{await client.query('BEGIN');for(const x of items){const id=key(x);const r=await client.query("INSERT INTO career_jobs(id,listing,source_key,last_seen_at) VALUES($1,$2,$3,now()) ON CONFLICT(source_key) DO UPDATE SET last_seen_at=now() WHERE NOT career_jobs.deleted RETURNING (xmax=0) AS inserted",[x.id,x,id]);if(r.rows[0]?.inserted)imported++;}
 await client.query("UPDATE career_job_sync SET state='ok',succeeded_at=now(),imported=$2 WHERE provider=$1",[p.name,imported]);await client.query('COMMIT');}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
 return {provider:p.name,state:'ok',imported};
 }catch{await db.query("UPDATE career_job_sync SET state='failed' WHERE provider=$1",[p.name]);return {provider:p.name,state:'failed',imported:0};}
}
async function sync(){const results=await Promise.allSettled(providers().map(syncOne));return results.map(r=>r.status==='fulfilled'?r.value:{state:'failed',imported:0});}
module.exports={list,create,update,remove,sync,syncState,normalize,effective,dedupe,mapJob,providers,fetchProvider,TTL,sources};
