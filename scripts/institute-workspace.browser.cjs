'use strict';
// Synthetic UI-only acceptance. Provider OAuth and real DB are separate suites.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{spawn}=require('node:child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..'),frontend=path.join(root,'exam-practice-pro'),origin='http://127.0.0.1:3021';
const output=path.join(root,'test-results','institute-workspace');fs.mkdirSync(output,{recursive:true});
let server,browser,page,role='owner',invites=[],calls=[],savedProfile={};
const perms={owner:['workspace:read','members:read','members:invite','members:revoke','staff:admin','settings:write'],student:['workspace:read']};
async function intercept(route,anonymous=false){const request=route.request(),u=new URL(request.url()),reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 if(u.pathname==='/api/auth/session')return reply(anonymous?null:{user:{name:role==='student'?'Synthetic Student':'Synthetic Owner',email:role==='student'?'student@example.test':'synthetic@example.test'},expires:'2099-01-01T00:00:00Z'});
 if(u.pathname==='/api/auth/backend-token')return anonymous?reply({error:'Unauthenticated'},401):reply({token:'synthetic-ui-only'});
 if(u.pathname.startsWith('/api/v1/')){
  const p=u.pathname;calls.push({path:p,method:request.method()});
  if(p==='/api/v1/exampro/competitive-topics'||p==='/api/v1/exampro/topic-accuracy')return reply({success:true,data:{topics:[]}});
  if(p==='/api/v1/mocks')return reply({success:true,data:{tests:[]}});
  if(p==='/api/v1/institutes/my')return reply({success:true,data:{institutes:[{id:'a',slug:'synthetic-alpha',name:'Synthetic Alpha',status:'trial',role},{id:'b',slug:'synthetic-beta',name:'Synthetic Beta',status:'active',role:'student'}]}});
  if(p.endsWith('/workspace'))return reply({success:true,data:{institute:{id:'a',slug:'synthetic-alpha',name:'Synthetic Alpha',status:'trial',profile:savedProfile},role,permissions:perms[role],counts:role==='owner'?{students:10,batches:0,published_exams:0,submitted_attempts:0}:null,activity:[]}});
  if(p.endsWith('/members'))return reply({success:true,data:{members:[{user_id:'u',name:'Synthetic Student',email:'student@example.test',role:'student',status:'active'}]}});
  if(p.endsWith('/invitations')&&request.method()==='GET')return reply({success:true,data:{invitations:invites}});
  if(p.endsWith('/invitations')&&request.method()==='POST'){assert.equal(request.postDataJSON().email,'invited@example.test');invites=[{id:'i',email:'invited@example.test',role:'teacher',expires_at:'2099-01-01',accepted_at:null,revoked_at:null}];return reply({success:true,data:{id:'i',token:'synthetic-invitation-token'}});}
  if(p.endsWith('/settings')){assert.equal(role,'owner');const {logo,tagline,contactEmail,accentColor}=request.postDataJSON();savedProfile={logo,tagline,contactEmail,accentColor};return reply({success:true,data:{}});}
  if(p==='/api/v1/institutes/public/synthetic-alpha')return reply({success:true,data:{name:'Synthetic Alpha',profile:savedProfile}});
  return reply({success:true,data:{user:{plan:'free',planActive:false},isGuest:false,tests:[]}});
 }
 if(u.origin===origin)return route.continue();return route.abort();
}
(async()=>{try{
 server=spawn(process.execPath,[path.join(frontend,'node_modules/next/dist/bin/next'),'start','--hostname','127.0.0.1','--port','3021'],{cwd:frontend,env:{...process.env,NODE_ENV:'production',AUTH_SECRET:'synthetic-ui-only'},stdio:'ignore'});
 for(let i=0;i<80;i++){try{if((await fetch(origin+'/institute')).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),args:['--disable-dev-shm-usage']});
 const context=await browser.newContext({viewport:{width:1440,height:1000}});await context.route('**/*',route=>intercept(route));page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/institute');await page.getByRole('link',{name:'Synthetic Alpha owner · trial'}).waitFor();
 await page.getByRole('link',{name:'Synthetic Alpha owner · trial'}).click();await page.getByRole('heading',{name:'Synthetic Alpha',exact:true}).waitFor();
 await page.getByRole('link',{name:'Members & invitations'}).click();await page.getByText('student@example.test',{exact:true}).waitFor();
 await page.getByLabel('Verified email',{exact:true}).fill('invited@example.test');await page.getByLabel('Member role',{exact:true}).selectOption('teacher');await page.getByRole('button',{name:'Create invitation'}).click();
 await page.getByLabel('Invitation token',{exact:true}).waitFor();assert.equal(await page.getByLabel('Invitation token',{exact:true}).inputValue(),'synthetic-invitation-token');
 await page.getByRole('button',{name:'Hide token'}).click();assert.equal(await page.getByLabel('Invitation token',{exact:true}).count(),0);
 await page.getByLabel('Search members',{exact:true}).fill('student');assert.equal(await page.getByLabel('Search members',{exact:true}).inputValue(),'student');
 await page.getByRole('button',{name:'Revoke access',exact:true}).click();await page.getByRole('alertdialog').waitFor();await page.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.equal(calls.some(c=>c.path.endsWith('/revoke')),false,'cancel must not revoke access');
 await page.screenshot({path:path.join(output,'members-desktop.png'),fullPage:true});
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>document.documentElement.classList.add('dark'));await page.screenshot({path:path.join(output,'members-mobile-dark.png'),fullPage:true});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'workspace must fit mobile width');
 await page.getByRole('link',{name:'Branding & settings'}).click();
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
 await page.getByLabel('Upload or replace logo').setInputFiles({name:'logo.png',mimeType:'image/png',buffer:png});
 await page.getByAltText('Institute logo preview').waitFor();
 await page.getByRole('button',{name:'Save branding'}).click();
 await page.getByText('Saved.',{exact:true}).waitFor();assert.match(savedProfile.logo,/^data:image\/(png|webp);base64,/);
 const guest=await browser.newContext();await guest.route('**/*',route=>intercept(route,true));const guestPage=await guest.newPage();
 await guestPage.goto(origin+'/institute-portal/synthetic-alpha');await guestPage.getByAltText('Synthetic Alpha logo').waitFor();
 await page.reload();await page.getByAltText('Institute logo preview').waitFor();
 await page.getByRole('button',{name:'Remove logo'}).click();await page.getByRole('button',{name:'Save branding'}).click();await page.getByText('Saved.',{exact:true}).waitFor();assert.equal(savedProfile.logo,'');
 await guestPage.reload();await guestPage.getByRole('heading',{name:'Synthetic Alpha',exact:true}).waitFor();assert.equal(await guestPage.getByAltText('Synthetic Alpha logo').count(),0);await guest.close();
 // Start a fresh student session and navigate directly to the protected routes.
 // A Link click followed immediately by reload can reload the previous settings URL.
 // Exercise the anonymous builder separately from the approved institute settings.
 const preview=await browser.newContext({viewport:{width:390,height:844}});
 await preview.route('**/*',route=>intercept(route,true));const previewPage=await preview.newPage();const ownerPage=page;page=previewPage;previewPage.on('pageerror',e=>errors.push(e.message));
 await previewPage.goto(origin+'/exampro#portal');
 await previewPage.getByText('Branding updated. Open or share the public portal using the buttons below.',{exact:true}).waitFor();
 await previewPage.getByLabel('Institute name',{exact:true}).fill('Synthetic Preview');
 await previewPage.getByLabel('Upload or replace preview logo').setInputFiles({name:'preview.png',mimeType:'image/png',buffer:png});
 await previewPage.getByAltText('Uploaded portal logo',{exact:true}).waitFor();
 await previewPage.getByAltText('Preview of institute logo',{exact:true}).waitFor();
 await previewPage.getByAltText('Uploaded portal logo',{exact:true}).evaluate(img=>img.decode());
 assert.ok(await previewPage.getByAltText('Uploaded portal logo',{exact:true}).evaluate(img=>img.complete&&img.naturalWidth>0));
 await previewPage.getByRole('link',{name:'Open public portal preview',exact:true}).click();
 await previewPage.waitForURL('**/exampro/portal?*');
 await previewPage.getByAltText('Synthetic Preview logo',{exact:true}).waitFor();
 await previewPage.reload();await previewPage.getByAltText('Synthetic Preview logo',{exact:true}).waitFor();
 const shareUrl=new URL(previewPage.url());shareUrl.searchParams.delete('localPreview');
 const sharedContext=await browser.newContext();await sharedContext.route('**/*',route=>intercept(route,true));
 const sharedPage=await sharedContext.newPage();await sharedPage.goto(shareUrl.href);
 await sharedPage.getByRole('heading',{name:'Synthetic Preview',exact:true}).waitFor();
 assert.equal(await sharedPage.getByAltText('Synthetic Preview logo',{exact:true}).count(),0,'anonymous shared link must not expose local image');
 await sharedContext.close();
 await previewPage.goto(origin+'/exampro#portal');await previewPage.getByAltText('Uploaded portal logo',{exact:true}).waitFor();
 await previewPage.getByRole('button',{name:'Remove logo',exact:true}).click();
 await previewPage.getByRole('link',{name:'Open public portal preview',exact:true}).click();
 await previewPage.waitForURL('**/exampro/portal?*');
 await previewPage.getByRole('heading',{name:'Synthetic Preview',exact:true}).waitFor();
 assert.equal(await previewPage.getByAltText('Synthetic Preview logo',{exact:true}).count(),0);
 await preview.close();page=ownerPage;
 await context.close();role='student';calls=[];
 const student=await browser.newContext({viewport:{width:390,height:844}});
 await student.route('**/*',route=>intercept(route));page=await student.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/institute/synthetic-alpha/students');
 await page.getByText('Your role cannot view institute member records.',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Create invitation'}).count(),0);
 assert.equal(await page.getByRole('link',{name:'Members & invitations'}).count(),0);
 assert.equal(calls.some(c=>c.path.endsWith('/members')||c.path.endsWith('/invitations')),false);
 await page.goto(origin+'/institute/synthetic-alpha/settings');
 await page.getByText('Only the institute owner can change branding.',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Save branding'}).count(),0);
 assert.equal(await page.getByLabel('Upload or replace logo').count(),0);
 assert.equal(calls.some(c=>c.path.endsWith('/settings')),false);
 assert.deepEqual(errors,[]);console.log('PASS: institute navigation, invitation, cancel, mobile width, role menus and console checks');
 }catch(error){if(page)await page.screenshot({path:path.join(output,'failure.png'),fullPage:true}).catch(()=>{});throw error;}finally{await browser?.close();server?.kill('SIGTERM');}})().catch(e=>{console.error(e);process.exitCode=1;});
