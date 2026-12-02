'use strict';
// Disposable loopback CI database only; never use ambient DATABASE_URL.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const target=new URL(process.env.JOBS_TEST_DATABASE_URL||'');
if(!['localhost','127.0.0.1','[::1]'].includes(target.hostname)||target.pathname!=='/ebook_tests')throw Error('Disposable loopback ebook_tests database required');
process.env.DATABASE_URL=target.href;
process.env.NODE_ENV='test';
process.env.AUTH_SECRET='synthetic-jobs-auth-only';
process.env.ADMIN_EMAILS='jobs-owner@example.test';
const db=require('../src/config/database'),app=require('../src/app'),jwt=require('jsonwebtoken');
let server,base;
async function call(path,who,method='GET',body){
 const headers={'Content-Type':'application/json'};
 if(who)headers.Authorization='Bearer '+jwt.sign({sub:'jobs-'+who,email:'jobs-'+who+'@example.test',provider:'google',emailVerified:true},process.env.AUTH_SECRET,{expiresIn:'1h'});
 const r=await fetch(base+'/api/v1'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
 return {status:r.status,json:await r.json(),cache:r.headers.get('cache-control')};
}
async function ok(path,who,method,body,status=200){const r=await call(path,who,method,body);assert.equal(r.status,status,JSON.stringify(r.json));return r.json.data;}
test.before(async()=>{
 const sql=fs.readFileSync('src/db/jobs.sql','utf8');
 await db.query(sql);await db.query(sql);
 server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port;
});
test.after(async()=>{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await db.end();});
test('public reads, protected admin CRUD, draft isolation and soft deletion',async()=>{
 assert.equal((await call('/admin/jobs')).status,401);
 assert.equal((await call('/admin/jobs','student')).status,403);
 assert.equal((await call('/admin/jobs/sync','student','POST')).status,403);
 const input={track:'it',title:'Synthetic Release Test',organization:'Fixture only',applyUrl:'https://example.test/career',status:'published'};
 assert.equal((await call('/admin/jobs','student','POST',input)).status,403);
 const created=await ok('/admin/jobs','owner','POST',input,201);
 try{
  assert.equal(created.status,'draft');
  const publicJobs=await call('/jobs');assert.equal(publicJobs.status,200);assert.equal(publicJobs.cache,'no-store');
  assert.ok(!publicJobs.json.data.some(j=>j.id===created.id));
  assert.ok((await ok('/admin/jobs','owner')).jobs.some(j=>j.id===created.id));
  await ok('/admin/jobs/'+created.id,'owner','PUT',{status:'published'});
  assert.ok((await ok('/jobs')).some(j=>j.id===created.id));
  assert.equal((await call('/admin/jobs/'+created.id,'student','DELETE')).status,403);
  await ok('/admin/jobs/'+created.id,'owner','PUT',{status:'draft'});
  assert.ok(!(await ok('/jobs')).some(j=>j.id===created.id));
  await ok('/admin/jobs/'+created.id,'owner','DELETE');
  assert.ok(!(await ok('/admin/jobs','owner')).jobs.some(j=>j.id===created.id));
 }finally{await db.query('DELETE FROM career_jobs WHERE id=$1',[created.id]);}
});
