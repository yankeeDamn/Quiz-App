"use strict";
// Only run against a disposable database: EBOOK_TEST_DATABASE_URL must be explicit.
const test = require("node:test"),
  assert = require("node:assert/strict");
if (!process.env.EBOOK_TEST_DATABASE_URL)
  throw Error(
    "EBOOK_TEST_DATABASE_URL is required; never target a production database.",
  );
// Refuse any non-disposable database before importing the application.
const target = new URL(process.env.EBOOK_TEST_DATABASE_URL);
if (!["localhost","127.0.0.1","[::1]"].includes(target.hostname) || target.pathname !== "/ebook_tests")
  throw Error("Independent ebook tests require a local disposable ebook_tests database.");
process.env.DATABASE_URL = process.env.EBOOK_TEST_DATABASE_URL;
process.env.ADMIN_EMAILS = "ebook-access-owner@example.com";
process.env.AUTH_SECRET = "ebook-integration-only-secret";
process.env.NODE_ENV = "test";
const jwt = require("jsonwebtoken");
const db = require("../src/config/database");
const app = require("../src/app");
let server, base;
const users = {
  owner: "ebook-access-owner@example.com",
  reader: "ebook-access-reader@example.com",
  editor: "ebook-access-editor@example.com",
  other: "ebook-access-other@example.com",
};
function token(who) {
  return jwt.sign(
    {
      sub: "independent-access-"+who,
      email: users[who],
      name: `Ebook ${who}`,
      provider: "google",
      emailVerified: true,
    },
    process.env.AUTH_SECRET,
    { expiresIn: "1h" },
  );
}
async function call(path, who, method = "GET", body) {
  const response = await fetch(base + "/api/v1" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(who ? { Authorization: "Bearer " + token(who) } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, json: await response.json() };
}
test.before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await db.end();
});
test("PDF-only Pro controls preserve bundled Free chapters, existing progress and paid entitlements", async () => {
  const slug = "python-mastery", route = "/admin/ebooks/"+slug;
  const before = (await call(route,"owner")).json.data.ebook;
  const original = (await db.query("SELECT * FROM ebooks WHERE slug=$1",[slug])).rows[0];
  const originalAsset = (await db.query("SELECT * FROM ebook_pdf_assets WHERE slug=$1",[slug])).rows[0];
  const change = (who, revision, patch) => call(route+"/access",who,"PATCH",{revision,...patch});
  const enable = {pdfOnlyPro:true,confirmPdfAccessChange:true,freePreviewPages:2,allowFullPdfDownload:false};
  assert.equal((await change("reader",before.revision,enable)).status,403);
  assert.equal((await change("owner",before.revision-1,enable)).status,409);
  if (!originalAsset) assert.equal((await change("owner",before.revision,enable)).status,400);
  const pdf = await require("pdf-lib").PDFDocument.create();
  for(let i=0;i<6;i++) pdf.addPage();
  const bytes = Buffer.from(await pdf.save());
  const pdfUrl = base+"/api/v1/ebooks/"+slug;
  const auth = who => ({headers:{Authorization:"Bearer "+token(who)}});
  const pageCount = async response => (await require("pdf-lib").PDFDocument.load(await response.arrayBuffer())).getPageCount();
  const chapterId = before.chapters[0].id;
  assert.equal((await call("/ebooks/"+slug+"/progress","reader","PUT",{completed:[chapterId],bookmark:chapterId})).status,200);
  const progress = (await call("/ebooks/"+slug+"/progress","reader")).json.data;
  const readerBefore = (await call("/ebooks/"+slug,"reader")).json.data.ebook;
  await call("/ebooks/"+slug,"other");
  const paid = (await db.query("SELECT id,plan,plan_expires_at FROM users WHERE email=$1",[users.other])).rows[0];
  const grantRef = "ci-pdf-only-"+require("node:crypto").randomUUID();
  try {
    const upload = await fetch(base+"/api/v1"+route+"/pdf?filename=fixture.pdf&revision="+before.revision,{
      method:"POST",headers:{"Content-Type":"application/pdf",Authorization:"Bearer "+token("owner")},body:bytes
    });
    assert.equal(upload.status,200);
    const uploaded=(await upload.json()).data.ebook;
    assert.equal(await pageCount(await fetch(pdfUrl+"/pdf")),6);
    assert.equal((await change("owner",uploaded.revision,{...enable,confirmPdfAccessChange:false})).status,400);
    const applied=await change("owner",uploaded.revision,enable);
    assert.equal(applied.status,200);
    let current=applied.json.data.ebook;
    assert.equal(current.accessLevel,"free");
    assert.equal(current.pdfAccessLevel,"pro");
    assert.equal(current.pdfOnlyPro,true);
    assert.equal(current.visibility,"public");
    assert.equal((await call("/ebooks/"+slug)).json.data.ebook.chapters.length,before.chapters.length);
    const afterReader=(await call("/ebooks/"+slug,"reader")).json.data.ebook;
    assert.deepEqual(afterReader.chapters,readerBefore.chapters);
    assert.deepEqual((await call("/ebooks/"+slug+"/progress","reader")).json.data,progress);
    assert.equal((await call("/ebooks/"+slug+"/practice","reader")).status,200);
    for(const suffix of ["/pdf","/read"]){
      const guest=await fetch(pdfUrl+suffix);
      assert.equal(guest.status,200);
      assert.equal(guest.headers.get("x-ebook-preview"),"true");
      assert.equal(await pageCount(guest),2);
    }
    assert.equal((await fetch(pdfUrl+"/download")).status,403);
    assert.equal((await fetch(pdfUrl+"/pdf?download=1")).status,403);
    assert.equal((await call(route,"owner","PUT",{...current,pdfOnlyPro:false})).status,403);
    assert.equal((await call(route,"owner","PUT",{...current,pdfUrl:"https://example.test/file.pdf"})).status,400);
    const {pdfOnlyPro: omitted, ...olderClient}=current;
    const saved=await call(route,"owner","PUT",olderClient);
    assert.equal(saved.status,200);
    current=saved.json.data.ebook;
    assert.equal(current.pdfOnlyPro,true);
    assert.equal(await pageCount(await fetch(pdfUrl+"/pdf")),2);
    const settings=await change("owner",current.revision,{freePreviewPages:3,allowFullPdfDownload:true,confirmPdfAccessChange:true});
    assert.equal(settings.status,200);current=settings.json.data.ebook;
    assert.equal(await pageCount(await fetch(pdfUrl+"/pdf")),3);
    assert.equal(await pageCount(await fetch(pdfUrl+"/download")),3);
    // Existing paid ebook pack and subscription authorization are both retained.
    await db.query("INSERT INTO monetization_grants(user_id,code,resource_id,expires_at,reference,granted_by) VALUES($1,'IT_EBOOK_PACK_99','',now()+interval '1 day',$2,$3)",[paid.id,grantRef,users.owner]);
    const pass=await fetch(pdfUrl+"/download",auth("other"));
    assert.equal(pass.headers.get("x-ebook-preview"),"false");assert.equal(await pageCount(pass),6);
    await db.query("DELETE FROM monetization_grants WHERE reference=$1",[grantRef]);
    await db.query("UPDATE users SET plan='pro',plan_expires_at=now()+interval '1 day' WHERE id=$1",[paid.id]);
    const full=await fetch(pdfUrl+"/pdf",auth("other"));
    assert.equal(full.headers.get("x-ebook-preview"),"false");assert.equal(await pageCount(full),6);
    const reverted=await change("owner",current.revision,{pdfOnlyPro:false,confirmPdfAccessChange:true});
    assert.equal(reverted.status,200);assert.equal(reverted.json.data.ebook.pdfAccessLevel,"free");
    assert.equal(await pageCount(await fetch(pdfUrl+"/pdf")),6);
  }finally{
    await db.query("DELETE FROM monetization_grants WHERE reference=$1",[grantRef]);
    await db.query("UPDATE users SET plan=$2,plan_expires_at=$3 WHERE id=$1",[paid.id,paid.plan,paid.plan_expires_at]);
    await db.query("DELETE FROM ebook_pdf_assets WHERE slug=$1",[slug]);
    if(originalAsset)await db.query("INSERT INTO ebook_pdf_assets(slug,filename,bytes,preview_bytes,preview_pages) VALUES($1,$2,$3,$4,$5)",[slug,originalAsset.filename,originalAsset.bytes,originalAsset.preview_bytes,originalAsset.preview_pages]);
    await db.query("UPDATE ebooks SET document=$2,revision=$3,full_pdf_storage_key=$4,preview_pdf_storage_key=$5,free_preview_pages=$6,allow_full_pdf_download=$7,updated_at=$8 WHERE slug=$1",[slug,JSON.stringify(original.document),original.revision,original.full_pdf_storage_key,original.preview_pdf_storage_key,original.free_preview_pages,original.allow_full_pdf_download,original.updated_at]);
  }
});

test("bundled chapter and PDF policies are independent and preserve prior learner records", async()=>{
 const slug="python-mastery", route="/admin/ebooks/"+slug;
 const original=(await db.query("SELECT * FROM ebooks WHERE slug=$1",[slug])).rows[0];
 const source=(await call(route,"owner")).json.data.ebook;
 const first=source.chapters[0].id,last=source.chapters.at(-1).id;
 const change=(who,revision,patch)=>call(route+"/access",who,"PATCH",{revision,...patch});
 const enable={chapterOnlyPro:true,freePreviewChapters:2,confirmChapterAccessChange:true};
 const originalAsset=(await db.query("SELECT * FROM ebook_pdf_assets WHERE slug=$1",[slug])).rows[0];
 await call("/ebooks/"+slug,"other");
 const paidUser=(await db.query("SELECT id,plan,plan_expires_at FROM users WHERE email=$1",[users.other])).rows[0];
 const grantRef="ci-chapter-"+require("node:crypto").randomUUID();
 let current=source;
 try{
  const pdf=await require("pdf-lib").PDFDocument.create();for(let i=0;i<6;i++)pdf.addPage();
  const upload=await fetch(base+"/api/v1"+route+"/pdf?filename=chapter-fixture.pdf&revision="+current.revision,{method:"POST",headers:{"Content-Type":"application/pdf",Authorization:"Bearer "+token("owner")},body:Buffer.from(await pdf.save())});
  assert.equal(upload.status,200);current=(await upload.json()).data.ebook;
  const pdfUrl=base+"/api/v1/ebooks/"+slug+"/pdf";
  const count=async(response)=>(await require("pdf-lib").PDFDocument.load(await response.arrayBuffer())).getPageCount();
  assert.equal((await call("/ebooks/"+slug+"/progress","reader","PUT",{completed:[last],bookmark:last})).status,200);
  const attempt=await call("/ebooks/"+slug+"/attempts","reader","POST",{});
  assert.equal(attempt.status,200);
  assert.equal((await change("reader",current.revision,enable)).status,403);
  assert.equal((await change("owner",current.revision-1,enable)).status,409);
  assert.equal((await change("owner",current.revision,{...enable,confirmChapterAccessChange:false})).status,400);
  assert.equal((await change("owner",current.revision,{...enable,freePreviewChapters:51})).status,400);
  const result=await change("owner",current.revision,enable);assert.equal(result.status,200);current=result.json.data.ebook;
  assert.equal(current.accessLevel,"free");assert.equal(current.chapterAccessLevel,"pro");assert.equal(current.pdfAccessLevel,"free");
  const guest=(await call("/ebooks/"+slug)).json.data.ebook;
  assert.equal(guest.chapters.length,2);
  assert.equal(guest.chapterOutline.length,source.chapters.length);
  assert.equal(guest.chapterOutline.at(-1).contentMarkdown,undefined);
  assert.equal(guest.finalExamQuestions,undefined);
  assert.equal(guest.monetization.locked,true);
  assert.equal((await call("/ebooks/"+slug+"/practice","reader")).status,403);
  assert.equal((await call("/ebooks/"+slug+"/attempts","reader","POST",{})).status,403);
  assert.equal((await call("/ebooks/attempts/"+attempt.json.data.attempt.id,"reader")).status,200);
  assert.equal((await call("/ebooks/"+slug+"/progress","reader","PUT",{completed:[first],bookmark:first})).status,200);
  assert.ok((await call("/ebooks/"+slug+"/progress","reader")).json.data.completed.includes(last));
  assert.equal((await call("/ebooks/"+slug+"/progress","reader","PUT",{completed:[source.chapters[2].id]})).status,403);
  assert.equal(await count(await fetch(pdfUrl)),6);
  assert.equal((await call(route,"owner","PUT",{...current,chapterOnlyPro:false})).status,403);
  const {chapterOnlyPro:omitted,freePreviewChapters:omittedCount,...olderClient}=current;
  const saved=await call(route,"owner","PUT",olderClient);assert.equal(saved.status,200);current=saved.json.data.ebook;
  assert.equal(current.chapterOnlyPro,true);
  const both=await change("owner",current.revision,{pdfOnlyPro:true,confirmPdfAccessChange:true,freePreviewPages:2,freePreviewChapters:3,confirmChapterAccessChange:true});
  assert.equal(both.status,200);current=both.json.data.ebook;
  assert.equal((await call("/ebooks/"+slug)).json.data.ebook.chapters.length,3);
  assert.equal(await count(await fetch(pdfUrl)),2);
  await db.query("INSERT INTO monetization_grants(user_id,code,resource_id,expires_at,reference,granted_by) VALUES($1,'IT_EBOOK_PACK_99','',now()+interval '1 day',$2,$3)",[paidUser.id,grantRef,users.owner]);
  assert.equal((await call("/ebooks/"+slug,"other")).json.data.ebook.chapters.length,source.chapters.length);
  assert.equal((await call("/ebooks/"+slug+"/practice","other")).status,200);
  assert.equal(await count(await fetch(pdfUrl,{headers:{Authorization:"Bearer "+token("other")}})),6);
  await db.query("DELETE FROM monetization_grants WHERE reference=$1",[grantRef]);
  await db.query("UPDATE users SET plan='pro',plan_expires_at=now()+interval '1 day' WHERE id=$1",[paidUser.id]);
  assert.equal((await call("/ebooks/"+slug,"other")).json.data.ebook.chapters.length,source.chapters.length);
  const pdfOnly=await change("owner",current.revision,{chapterOnlyPro:false,confirmChapterAccessChange:true});
  assert.equal(pdfOnly.status,200);current=pdfOnly.json.data.ebook;
  assert.equal((await call("/ebooks/"+slug)).json.data.ebook.chapters.length,source.chapters.length);
  assert.equal(await count(await fetch(pdfUrl)),2);
  const restored=await change("owner",current.revision,{pdfOnlyPro:false,confirmPdfAccessChange:true});
  assert.equal(restored.status,200);assert.equal(await count(await fetch(pdfUrl)),6);
 }finally{
  await db.query("DELETE FROM monetization_grants WHERE reference=$1",[grantRef]);
  await db.query("UPDATE users SET plan=$2,plan_expires_at=$3 WHERE id=$1",[paidUser.id,paidUser.plan,paidUser.plan_expires_at]);
  await db.query("DELETE FROM ebook_pdf_assets WHERE slug=$1",[slug]);
  if(originalAsset)await db.query("INSERT INTO ebook_pdf_assets(slug,filename,bytes,preview_bytes,preview_pages) VALUES($1,$2,$3,$4,$5)",[slug,originalAsset.filename,originalAsset.bytes,originalAsset.preview_bytes,originalAsset.preview_pages]);
  await db.query("UPDATE ebooks SET document=$2,revision=$3,full_pdf_storage_key=$4,preview_pdf_storage_key=$5,free_preview_pages=$6,allow_full_pdf_download=$7,updated_at=$8 WHERE slug=$1",[slug,JSON.stringify(original.document),original.revision,original.full_pdf_storage_key,original.preview_pdf_storage_key,original.free_preview_pages,original.allow_full_pdf_download,original.updated_at]);
 }
});


test("PDF-first editions require real protected assets and preserve interactive publishing rules", async () => {
  const slug = "pdf-first-" + require("node:crypto").randomUUID().slice(0,8);
  const route = "/admin/ebooks/" + slug;
  const draft = {slug,title:"PDF first fixture",subtitle:"PDF reading only",category:"Python",level:"Beginner to Pro",visibility:"admin_only",pdfEditionOnly:true,accessLevel:"free",freePreviewPages:2,allowFullPdfDownload:false,chapters:[],finalExamQuestions:[],examMinutes:20};
  try {
    const created = await call("/admin/ebooks","owner","POST",draft);
    assert.ok([200,201].includes(created.status), JSON.stringify(created.json));
    const book = created.json.data.ebook;
    const publish = revision => call(route+"/visibility","owner","PATCH",{revision,visibility:"public"});
    assert.equal((await publish(book.revision)).status,400);
    assert.equal((await call(route,"owner","PUT",{...book,visibility:"public",pdfUrl:"/api/v1/ebooks/"+slug+"/pdf"})).status,400);
    const pdf = await require("pdf-lib").PDFDocument.create();
    for(let i=0;i<4;i++) pdf.addPage();
    const upload = await fetch(base+"/api/v1"+route+"/pdf?filename=reading.pdf&revision="+book.revision,{method:"POST",headers:{"Content-Type":"application/pdf",Authorization:"Bearer "+token("owner")},body:Buffer.from(await pdf.save())});
    assert.equal(upload.status,200);
    const uploaded = (await upload.json()).data.ebook;
    assert.equal(uploaded.visibility,"admin_only");
    assert.equal((await fetch(base+"/api/v1/ebooks/"+slug+"/pdf")).status,404);
    const published = await publish(uploaded.revision);
    assert.equal(published.status,200,JSON.stringify(published.json));
    const live = published.json.data.ebook;
    assert.equal(live.pdfEditionOnly,true);
    const reader = await call("/ebooks/"+slug);
    assert.equal(reader.json.data.ebook.pdfEditionOnly,true);
    assert.equal(reader.json.data.ebook.chapters.length,0);
    assert.equal((await fetch(base+"/api/v1/ebooks/"+slug+"/pdf")).status,200);
    assert.equal((await call(route,"owner","PUT",{...live,pdfUrl:""})).status,400);
    assert.equal((await call(route,"owner","PUT",{...live,pdfEditionOnly:false})).status,400);
    const interactive = await call("/admin/ebooks","owner","POST",{...draft,slug:slug+"-interactive",pdfEditionOnly:false,visibility:"public"});
    assert.equal(interactive.status,400);
  } finally {
    // Remove dependent test PDF assets before their parent ebook records.
    await db.query("DELETE FROM ebook_pdf_assets WHERE slug=$1 OR slug=$2",[slug,slug+"-interactive"]);
    await db.query("DELETE FROM ebooks WHERE slug=$1 OR slug=$2",[slug,slug+"-interactive"]);
  }
});
