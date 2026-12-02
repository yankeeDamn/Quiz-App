'use strict';
// Local synthetic browser acceptance; no deployed origin or live credentials.
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const frontend=path.resolve(__dirname,'../exam-practice-pro');
const origin='http://127.0.0.1:3023';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const server=spawn(process.execPath,[path.join(frontend,'node_modules/next/dist/bin/next'),'start','--hostname','127.0.0.1','--port','3023'],{cwd:frontend,env:{...process.env,AUTH_SECRET:'synthetic-daily-test-only',NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'});
 let browser;
 try{
  let ready=false;
  for(let i=0;i<100;i++){try{if((await fetch(origin)).ok){ready=true;break;}}catch{}await delay(250);}
  assert.ok(ready,'local Next app did not start');
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
  for(const viewport of [{width:360,height:640},{width:1440,height:900}]){
   const context=await browser.newContext({viewport,reducedMotion:'reduce'});
   await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/api/auth/session')return route.fulfill({json:null});
    if(url.pathname.startsWith('/api/v1/')){
     const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*'};
     if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
     const data=url.pathname.endsWith('/stats')?{bankQuestions:100,availableQuestions:50,notYetAvailable:50,liveTests:0,publishedMocks:0,topicTests:0}:url.pathname.endsWith('/practice/library')?{overrides:[],additions:[]}:{tests:[],user:{plan:'free',planActive:false}};
     return route.fulfill({headers,json:{success:true,data}});
    }
    return url.origin===origin?route.continue():route.abort();
   });
   const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin);
   const stats=page.getByLabel('ExamPro content statistics');
   await stats.getByText('50+',{exact:true}).waitFor();
   assert.equal(await stats.getByText('100',{exact:true}).count(),0,'homepage shows eligible Free questions, not total bank');
   await page.getByRole('link',{name:/Browse Live Tests/}).first().waitFor();
   await page.getByRole('link',{name:/IT Ebooks & Certs/}).first().waitFor();
   if(viewport.width>=1280){
    const nav=page.getByRole('navigation',{name:'Primary navigation'});
    await nav.waitFor();
    assert.equal(await nav.locator('a[href="/jobs"]').count(),1,'unified Jobs route remains in desktop header');
    await nav.getByRole('button',{name:'More'}).waitFor();
   }else{
    await page.getByRole('button',{name:/open menu/i}).click();
    const nav=page.getByRole('navigation',{name:'Mobile navigation'});
    await nav.waitFor();
    assert.equal(await nav.locator('a[href="/jobs"]').count(),1,'unified Jobs route remains in mobile header');
    await page.keyboard.press('Escape');
    await nav.waitFor({state:'hidden'});
   }
   const widget=page.locator('#daily-streak');
   const launch=widget.getByRole('button',{name:"Play today's 5 questions"});
   await launch.waitFor();
   assert.equal(await page.getByRole('dialog').count(),0,'no auto-open');
   await launch.click();
   const dialog=page.getByRole('dialog');await dialog.waitFor();
   const box=await dialog.boundingBox();assert.ok(box&&box.x>=0&&box.y>=0&&box.x+box.width<=viewport.width+1&&box.y+box.height<=viewport.height+1,'dialog stays inside viewport');
   await dialog.getByRole('group',{name:'Answer choices'}).getByRole('button').first().click();
   await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
   await delay(1000);
   assert.equal(await page.evaluate(()=>localStorage.getItem('exampro-daily-streak-v1')),null,'abandoned attempt must not write');
   await launch.click();await dialog.getByText(/^Q1 \/ 5/).waitFor();
   for(let i=1;i<=5;i++){
    await dialog.getByText(new RegExp('^Q'+i+' / 5')).waitFor();
    await dialog.getByRole('group',{name:'Answer choices'}).getByRole('button').first().click();
   }
   await dialog.getByText('Progress is saved on this device.',{exact:true}).waitFor();
   const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('exampro-daily-streak-v1')));
   assert.equal(saved.currentStreak,1);assert.equal(saved.todayAnswers.length,5);
   await dialog.getByRole('button',{name:'Close',exact:true}).last().click();await dialog.waitFor({state:'hidden'});
   assert.equal(await widget.getByRole('button',{name:'Completed today'}).isDisabled(),true);
   await page.reload();await widget.getByRole('button',{name:'Completed today'}).waitFor();
   assert.deepEqual(errors,[]);await context.close();
  }
 }finally{await browser?.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
