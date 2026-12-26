"use strict";
// Synthetic browser acceptance. No real identities, data, API requests or writes.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = path.resolve(__dirname, "..");
const frontend = path.join(root, "exam-practice-pro");
const output = process.env.STUDY_UI_ARTIFACT_DIR || path.join(root, "test-results", "study-plan-ui");
fs.mkdirSync(output, { recursive: true });
const port = Number(process.env.STUDY_UI_PORT || 3309);
const origin = "http://127.0.0.1:" + port;
const id = "11111111-1111-4111-8111-111111111111";
const slug = "az-900-ui-fixture";
const title = "Microsoft AZ-900 — synthetic study plan";
const plan = {
  id, slug, edition: 1, title, name: "Microsoft AZ-900 — Azure Fundamentals",
  description: "Learn cloud concepts. Official reference: https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/az-900",
  syllabus_version: "Synthetic fixture", duration: 2, daily_minutes: 30,
  access_policy: "free", access: true, preview: false, track: "it-certifications",
  subjects: ["Cloud concepts"], modules: 2,
  weekly_goals: "Understand the fundamentals.", completion_criteria: "Complete the two required tasks.",
  milestones: [{ day: 2, title: "Final revision", kind: "revision" }],
  days: [{ day: 1, objectives: "Understand cloud concepts", tasks: 1, previews: 1 }, { day: 2, objectives: "Review weak areas", tasks: 1, previews: 0 }]
};
const draftPlan = {...plan, status:"draft", revision:1, exam_id:"synthetic-exam", syllabus_id:"synthetic-syllabus"};
const adminTasks = [1,2,3,4,5].map((n)=>({
  id:"admin-task-"+n, day:n===5?2:1, display_order:n===5?1:n,
  title:"Synthetic admin task "+n, description:"Synthetic guidance "+n,
  kind:n===3?"mock":n===2?"revision":"reading", minutes:15+n, required:true, preview:true, question_ids:[]
}));
let enrolled = false, completed = false, mode = "free", mutations = [], previewReads = 0;
const progress = () => enrolled ? {
  total: 2, completed: completed ? 1 : 0, pending: completed ? 1 : 2, percentage: completed ? 50 : 0,
  completedDays: completed ? [1] : [], completedTopics: [], nextTaskId: completed ? "task-2" : "task-1",
  completions: completed ? [{ task_id: "task-1", completed_at: "2026-12-20T00:00:00Z" }] : [],
  enrollment: { start_date: "2026-12-20", current_day: completed ? 2 : 1 }, results: []
} : null;
const daily = (day, preview) => ({
  planId: id, title, day, duration: 2, access: preview || mode === "free", preview,
  objectives: mode === "locked" && !preview ? "" : plan.days[day - 1].objectives,
  tasks: mode === "locked" && day === 2 && !preview ? [] : [{
    id: "task-" + day, day, title: day === 1 ? "Read approved notes" : "Final revision",
    description: "Read https://learn.microsoft.com/en-us/azure/ and write a summary.",
    kind: day === 1 ? "reading" : "revision", minutes: 30, required: true, preview: day === 1,
    mock_id: null, questions: [], resource: day === 1 ? {id: "resource-1", title: "Synthetic notes", kind: "notes"} : null
  }]
});
async function intercept(route) {
  const request = route.request(), url = new URL(request.url()), method = request.method();
  const headers = {"access-control-allow-origin":"*","access-control-allow-headers":"Content-Type,Authorization","access-control-allow-methods":"GET,POST,PUT,OPTIONS"};
  const reply = (data, status=200) => route.fulfill({status, headers, contentType:"application/json", body:JSON.stringify(data)});
  const ok = data => reply({success:true,data});
  if (method === "OPTIONS") return route.fulfill({status:204,headers});
  if (url.pathname === "/api/auth/session") return reply({user:{id:"synthetic-owner",email:"study-owner@example.test",name:"Owner"},expires:"2099-01-01T00:00:00.000Z"});
  if (url.pathname === "/api/auth/backend-token") return reply({token:"synthetic-not-real"});
  if (url.pathname === "/api/v1/admin/me") return ok({via:"account",email:"study-owner@example.test"});
  const p = url.pathname;
  if (p === "/api/v1/admin/study-plans" && method === "GET") return ok({plans:[draftPlan],exams:[{id:"synthetic-exam",name:"Synthetic exam"}],syllabuses:[{id:"synthetic-syllabus",exam_id:"synthetic-exam",version:"Fixture"}],topics:[],resources:[],ebooks:[],mocks:[],bankTopics:[]});
  if (p === "/api/v1/admin/study-plans/plans/"+id && method === "GET") return ok({...draftPlan,tasks:adminTasks});
  if (p === "/api/v1/admin/study-plans/plans/"+id+"/readiness" && method === "GET") return ok({ready:false,revision:1,checks:[{code:"fixture",label:"Fixture",passed:false,issues:[{code:"fixture",message:"Review synthetic task",day:2,taskId:"admin-task-5",taskTitle:"Synthetic admin task 5"}]}],review:{examStatus:"draft",syllabusVerified:false,draftTopics:0,archivedTopics:0}});
  if (p === "/api/v1/admin/study-plans/plans/"+id+"/preview" && method === "GET") {
    previewReads++; return ok({...plan,preview:true,progress:null});
  }
  if (p === "/api/v1/admin/study-plans/plans/"+id+"/preview/day/1" && method === "GET") {
    previewReads++; return ok(daily(1,true));
  }
  if (p === "/api/v1/study-plans" && method === "GET") return ok({plans:[plan,{...plan,id:"gov",slug:"ssc-ui-fixture",title:"SSC CGL synthetic plan",name:"SSC CGL",track:"government-exams"}],upcoming:[]});
  if (p === "/api/v1/study-plans/"+slug && method === "GET") return ok(mode === "locked" ? {...plan,access_policy:"pro",access:false,progress:null,weekly_goals:undefined,completion_criteria:undefined,milestones:undefined,days:plan.days.map(d=>({...d,objectives:""}))} : {...plan,progress:progress()});
  if (p === "/api/v1/study-plans/"+slug+"/enroll" && method === "POST") {
    assert.equal(mode,"free"); assert.match(request.postDataJSON().start_date,/^\d{4}-\d{2}-\d{2}$/); mutations.push("enroll"); enrolled=true; return ok(progress());
  }
  if (p === "/api/v1/study-plans/"+slug+"/tasks/task-1/complete" && method === "PUT") {
    assert.equal(mode,"free"); assert.equal(request.postDataJSON().completed,true); mutations.push("complete"); completed=true; return ok(progress());
  }
  if (p === "/api/v1/study-plans/"+slug+"/day/1" && method === "GET") return ok(daily(1,false));
  if (p === "/api/v1/study-plans/"+slug+"/day/2" && method === "GET") return ok(daily(2,false));
  if (p.startsWith("/api/v1/study-plans") || p.startsWith("/api/v1/admin/study-plans")) throw Error("Unexpected study request "+method+" "+p);
  if (p.startsWith("/api/v1/")) return ok({user:{plan:"free",planActive:false},isGuest:false,tests:[]});
  if (url.origin === origin) return route.continue();
  return route.abort();
}
(async () => {
  let browser, server, serverLogs = "";
  try {
    server = spawn(process.execPath,[path.join(frontend,"node_modules/next/dist/bin/next"),"start","--hostname","127.0.0.1","--port",String(port)],{cwd:frontend,env:{...process.env,NODE_ENV:"production",AUTH_SECRET:"synthetic-ui-test-only-secret",NEXT_TELEMETRY_DISABLED:"1"},stdio:["ignore","pipe","pipe"]});
    server.stdout.on("data",b=>{serverLogs+=b;});server.stderr.on("data",b=>{serverLogs+=b;});
    let ready=false;
    for(let i=0;i<80;i++){try{if((await fetch(origin+"/study-plans",{signal:AbortSignal.timeout(2000)})).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}
    assert.ok(ready,"Local application did not start: "+serverLogs);
    browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
    const page=await browser.newPage({viewport:{width:390,height:844}});
    await page.route("**/*",intercept);
    const noOverflow=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);
    const screenshot=name=>page.screenshot({path:path.join(output,name+".png"),fullPage:true,animations:"disabled"});
    await page.goto(origin+"/study-plans");
    await page.getByRole("heading",{name:"SSC CGL synthetic plan"}).waitFor();
    await page.getByRole("button",{name:/IT Certifications/}).click();
    await page.getByRole("heading",{name:title,exact:true}).waitFor();
    await noOverflow(); await screenshot("catalogue-mobile");
    await page.getByRole("link",{name:"Open plan",exact:true}).click();
    await page.getByRole("heading",{name:title,exact:true}).waitFor();
    await page.getByRole("heading",{name:"Your learning roadmap"}).waitFor();
    await page.getByRole("link",{name:/Open resource · learn.microsoft.com/}).first().waitFor();
    await page.locator("summary").filter({hasText:"Day 1"}).click();
    await page.getByRole("link",{name:"Open day 1"}).waitFor();
    await noOverflow(); await screenshot("overview-mobile");
    await page.getByRole("button",{name:"Start Learning",exact:true}).click();
    await page.getByRole("link",{name:"Resume Learning"}).waitFor();
    await page.getByRole("link",{name:"Resume Learning"}).click();
    await page.getByLabel("Mark task complete").waitFor();
    assert.equal(await page.getByLabel("Mark task complete").isChecked(),false);
    assert.equal(await page.getByRole("link",{name:/Read: Synthetic notes/}).getAttribute("href"),"/api/study-plans/"+slug+"/tasks/task-1/resource");
    // Completion is server-confirmed: controlled checkbox state updates after the API reload.
    const saved = page.waitForResponse(response => new URL(response.url()).pathname === "/api/v1/study-plans/"+slug+"/tasks/task-1/complete" && response.request().method() === "PUT");
    await page.getByLabel("Mark task complete").click();
    assert.ok((await saved).ok(), "Completion request must succeed");
    await page.getByText("50%",{exact:true}).waitFor();
    await page.locator('input[type="checkbox"]:checked').and(page.getByLabel("Mark task complete")).waitFor();
    assert.equal(await page.getByLabel("Mark task complete").isChecked(), true);
    await noOverflow(); await screenshot("day-mobile");
    await page.getByRole("link",{name:"Plan overview"}).click();
    await page.getByRole("link",{name:"Resume Learning"}).waitFor();
    assert.equal(await page.getByRole("link",{name:"Resume Learning"}).getAttribute("href"),"/study-plans/"+slug+"/day/2");
    await page.setViewportSize({width:1440,height:1000});
    await noOverflow(); await screenshot("overview-desktop");
    mode="locked";
    await page.goto(origin+"/study-plans/"+slug);
    await page.getByRole("heading",{name:"Continue your preparation with Pro"}).waitFor();
    assert.equal(await page.getByRole("button",{name:"Start Learning",exact:true}).count(),0);
    await page.locator("summary").filter({hasText:"Day 2"}).click();
    await page.getByRole("link",{name:"View day access 2"}).click();
    await page.getByText("This day requires Pro access.",{exact:false}).waitFor();
    assert.equal(await page.getByLabel("Mark task complete").count(),0);
    mode="free";
    await page.goto(origin+"/admin/study-plans/preview/"+id);
    await page.getByRole("heading",{name:title,exact:true}).waitFor();
    await page.getByRole("link",{name:"Preview first study day"}).waitFor();
    assert.equal(await page.getByRole("button",{name:"Start Learning",exact:true}).count(),0);
    await noOverflow(); await screenshot("admin-preview-desktop");
    await page.getByRole("link",{name:"Preview first study day"}).click();
    await page.getByText("Preview only; student download is not enabled here.",{exact:false}).waitFor();
    assert.equal(await page.getByLabel("Mark task complete").count(),0);
    assert.equal(await page.getByRole("link",{name:"Download permitted PDF"}).count(),0);
    assert.ok(previewReads>=2);
    // Admin task selection is local and must move the correct editor into view.
    await page.setViewportSize({width:390,height:844});
    await page.goto(origin+"/admin/study-plans");
    await page.getByRole("button",{name:new RegExp(title)}).click();
    const editor=page.locator("#study-plan-task-editor");
    const heading=editor.getByRole("heading",{name:"Edit task",exact:true});
    const selectTask=async(n)=>{
      const card=page.getByRole("button",{name:new RegExp("Synthetic admin task "+n+"(?: |$)")});
      await card.click();
      await heading.waitFor();
      assert.equal(await card.getAttribute("aria-pressed"),"true");
      assert.equal(await editor.getByLabel("Title",{exact:true}).inputValue(),"Synthetic admin task "+n);
      assert.equal(await editor.getByLabel("Day number",{exact:true}).inputValue(),n===5?"2":"1");
      assert.equal(await editor.locator("label").filter({hasText:"Daily learning objectives"}).locator("textarea").inputValue(),n===5?"Review weak areas":"Understand cloud concepts");
      await page.waitForFunction(()=>{
        const h=document.querySelector("#study-plan-task-editor h3");
        const header=document.querySelector(".ep-admin header");
        if(!h||!header)return false;
        const bounds=h.getBoundingClientRect();
        return document.activeElement===h&&bounds.top>=header.getBoundingClientRect().bottom&&bounds.bottom<=innerHeight;
      });
      await noOverflow();
    };
    for(const n of [1,2,3,4,4]) {
      await selectTask(n);
      await editor.getByRole("button",{name:"Back to tasks"}).click();
    }
    await page.getByRole("button",{name:"Find task"}).click();
    assert.equal(await editor.getByLabel("Title",{exact:true}).inputValue(),"Synthetic admin task 5");
    assert.equal(await page.getByLabel("Filter by day").inputValue(),"2");
    await page.waitForFunction(()=>document.activeElement===document.querySelector("#study-plan-task-editor h3"));
    await editor.getByRole("button",{name:"New task"}).click();
    assert.equal(await editor.getByLabel("Title",{exact:true}).inputValue(),"");
    await page.setViewportSize({width:1440,height:1000});
    await page.getByLabel("Filter by day").selectOption("");
    await selectTask(2);
    await screenshot("admin-task-editor-desktop");
    assert.deepEqual(mutations,["enroll","complete"]);
    console.log("PASS: government/certification catalogue, responsive roadmap, enrol/resume, progress mutation, Pro gate, read-only admin preview.");
  } finally { await browser?.close(); server?.kill("SIGTERM"); }
})().catch(e=>{console.error(e);process.exitCode=1;});
