"use strict";
// Only run against a disposable database: EBOOK_TEST_DATABASE_URL must be explicit.
const test = require("node:test"),
  assert = require("node:assert/strict");
if (!process.env.EBOOK_TEST_DATABASE_URL)
  throw Error(
    "EBOOK_TEST_DATABASE_URL is required; never target a production database.",
  );
process.env.DATABASE_URL = process.env.EBOOK_TEST_DATABASE_URL;
process.env.ADMIN_EMAILS = "ebook-owner@example.com";
process.env.AUTH_SECRET = "ebook-integration-only-secret";
process.env.NODE_ENV = "test";
const jwt = require("jsonwebtoken");
const db = require("../src/config/database"),
  seeds = require("../content/ebooks-starter.json");
const app = require("../src/app");
let server, base;
const users = {
  owner: "ebook-owner@example.com",
  reader: "ebook-reader@example.com",
  editor: "ebook-editor@example.com",
  other: "ebook-other@example.com",
};
function token(who) {
  return jwt.sign(
    {
      sub: who,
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
const book = () => ({
  ...structuredClone(seeds[0]),
  slug: "restricted-learning",
  visibility: "admin_only",
});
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
test("seed migration is idempotent and reader APIs strip answer keys and owner contact details", async () => {
  const { seedEbooks } = require("../src/db/seed-ebooks");
  await seedEbooks(db);
  await seedEbooks(db);
  assert.equal(
    (await db.query("SELECT count(*)::int AS n FROM ebooks")).rows[0].n,
    10,
  );
  const list = await call("/ebooks");
  assert.equal(list.status, 200);
  assert.equal(list.json.data.ebooks.length, 10);
  assert.equal(list.json.data.ebooks[0].chapters, undefined);
  const read = await call("/ebooks/python-mastery");
  assert.equal(read.status, 200);
  assert.equal(read.json.data.ebook.finalExamQuestions, undefined);
  assert.equal(read.json.data.ebook.ownerEmail, undefined);
  const edited = await call("/ebooks/python-mastery", "owner");
  assert.equal(edited.json.data.ebook.finalExamQuestions.length, 15);
});
test("owner admin inventory returns every non-archived ebook ordered by latest update", async () => {
  const inventory = await call("/admin/ebooks", "owner");
  assert.equal(inventory.status, 200);
  assert.ok(inventory.json.data.ebooks.length >= 10);
  assert.ok(inventory.json.data.ebooks.every((ebook) => ebook.permissions.canEdit));
  const timestamps = inventory.json.data.ebooks.map((ebook) => new Date(ebook.updatedAt).getTime());
  assert.deepEqual(timestamps, [...timestamps].sort((a, b) => b - a));
  assert.equal((await call("/admin/ebooks", "reader")).status, 200);
  assert.equal((await call("/admin/ebooks")).status, 401);
});

test("owner access changes persist immediately, regenerate previews, and enforce tier in reader routes", async () => {
  const slug = "instant-tier-controls";
  const created = await call("/admin/ebooks", "owner", "POST", {
    ...book(), slug, visibility: "public",
  });
  assert.equal(created.status, 200);
  let revision = created.json.data.ebook.revision;

  const pdf = await require("pdf-lib").PDFDocument.create();
  for (let page = 0; page < 6; page++) pdf.addPage();
  const source = Buffer.from(await pdf.save());
  const upload = await fetch(
    base + "/api/v1/admin/ebooks/" + slug +
    "/pdf?filename=guide.pdf&revision=" + revision,
    { method: "POST", headers: {
        "Content-Type": "application/pdf",
        Authorization: "Bearer " + token("owner"),
      },
      body: source,
    },
  );
  assert.equal(upload.status, 200);
  revision = (await upload.json()).data.ebook.revision;

  const change = async (who, values) =>
    call("/admin/ebooks/" + slug + "/access", who, "PATCH", {
      revision, ...values,
    });

  assert.equal((await change("reader", { accessLevel: "pro" })).status, 403);
  assert.equal((await change("owner", { accessLevel: "invalid" })).status, 400);
  let result = await change("owner", {
    accessLevel: "pro",
    freePreviewPages: 3,
    allowFullPdfDownload: false,
  });
  assert.equal(result.status, 200);
  revision = result.json.data.ebook.revision;
  assert.equal(result.json.data.ebook.accessLevel, "pro");
  assert.equal(result.json.data.ebook.freePreviewPages, 3);
  assert.equal(result.json.data.ebook.allowFullPdfDownload, false);
  assert.equal((await change("owner", { accessLevel: "free", revision: revision - 1 })).status, 409);

  const inventory = await call("/admin/ebooks", "owner");
  const record = inventory.json.data.ebooks.find((entry) => entry.slug === slug);
  assert.equal(record.accessLevel, "pro");
  assert.equal(record.freePreviewPages, 3);
  const reader = await call("/ebooks/" + slug);
  assert.equal(reader.status, 200);
  assert.equal(reader.json.data.ebook.chapters.length, 2);
  assert.equal(reader.json.data.ebook.finalExamQuestions, undefined);

  const stream = await fetch(base + "/api/v1/ebooks/" + slug + "/pdf");
  assert.equal(stream.status, 200);
  assert.equal(stream.headers.get("x-ebook-preview"), "true");
  assert.equal((await require("pdf-lib").PDFDocument.load(await stream.arrayBuffer())).getPageCount(), 3);
  assert.equal((await fetch(base + "/api/v1/ebooks/" + slug + "/download")).status, 403);

  result = await change("owner", { allowFullPdfDownload: true });
  assert.equal(result.status, 200);
  revision = result.json.data.ebook.revision;
  const guestDownload = await fetch(base + "/api/v1/ebooks/" + slug + "/download");
  assert.equal(guestDownload.status, 200);
  assert.equal((await require("pdf-lib").PDFDocument.load(await guestDownload.arrayBuffer())).getPageCount(), 3);

  result = await change("owner", { accessLevel: "free" });
  assert.equal(result.status, 200);
  revision = result.json.data.ebook.revision;
  const guestFull = await fetch(base + "/api/v1/ebooks/" + slug + "/pdf");
  assert.equal((await require("pdf-lib").PDFDocument.load(await guestFull.arrayBuffer())).getPageCount(), 6);
  assert.equal((await call("/admin/ebooks/python-mastery/access", "owner", "PATCH", {
    revision: (await call("/admin/ebooks/python-mastery", "owner")).json.data.ebook.revision,
    accessLevel: "pro",
  })).status, 400);

  const visibility = await call("/admin/ebooks/" + slug + "/visibility", "owner", "PATCH", {
    revision, visibility: "admin_only",
  });
  assert.equal(visibility.status, 200);
  assert.equal(visibility.json.data.ebook.visibility, "admin_only");
  assert.equal((await call("/ebooks/" + slug)).status, 404);
});

test("private content is hidden, invite reads require approval, and approval uses verified identity", async () => {
  assert.equal(
    (await call("/admin/ebooks", "reader", "POST", book())).status,
    403,
  );
  assert.equal(
    (await call("/admin/ebooks", "owner", "POST", book())).status,
    200,
  );
  assert.equal(
    (await call("/ebooks/restricted-learning", "reader")).status,
    404,
  );
  assert.equal(
    (
      await call(
        "/ebooks/restricted-learning/request-access",
        "reader",
        "POST",
        { note: "Please approve", email: users.owner },
      )
    ).status,
    404,
  );
  let draft = (await call("/ebooks/restricted-learning", "owner")).json.data
    .ebook;
  draft.visibility = "invite_only";
  assert.equal(
    (await call("/admin/ebooks/restricted-learning", "owner", "PUT", draft))
      .status,
    200,
  );
  const denied = await call("/ebooks/restricted-learning", "reader");
  assert.equal(denied.status, 403);
  assert.equal(denied.json.data, undefined);
  assert.equal(
    (
      await call(
        "/ebooks/restricted-learning/request-access",
        "reader",
        "POST",
        { note: "Need this track", email: users.owner, role: "editor" },
      )
    ).status,
    200,
  );
  const queue = (await call("/admin/ebooks/requests", "owner")).json.data
    .requests;
  assert.equal(queue[0].email, users.reader);
  assert.equal(queue[0].role, "reader");
  assert.equal(
    (
      await call(
        "/admin/ebooks/restricted-learning/approve-access",
        "reader",
        "POST",
        { email: users.reader, role: "editor", status: "approved" },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await call(
        "/admin/ebooks/restricted-learning/approve-access",
        "owner",
        "POST",
        { email: users.reader, role: "reader", status: "approved" },
      )
    ).status,
    200,
  );
  const visible = await call("/ebooks/restricted-learning", "reader");
  assert.equal(visible.status, 200);
  assert.equal(visible.json.data.ebook.permissions.canEdit, false);
  assert.equal(visible.json.data.ebook.finalExamQuestions, undefined);
  assert.equal(
    (
      await call(
        "/admin/ebooks/restricted-learning",
        "reader",
        "PUT",
        visible.json.data.ebook,
      )
    ).status,
    403,
  );
});
test("approved editors edit content but cannot create books, change visibility, approve or archive", async () => {
  await call(
    "/admin/ebooks/restricted-learning/approve-access",
    "owner",
    "POST",
    { email: users.editor, role: "editor", status: "approved" },
  );
  const current = (await call("/ebooks/restricted-learning", "editor")).json
    .data.ebook;
  assert.equal(current.permissions.canEdit, true);
  assert.equal(current.permissions.canManageAccess, false);
  assert.equal(
    (
      await call("/admin/ebooks", "editor", "POST", {
        ...book(),
        slug: "editor-created",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await call("/admin/ebooks/restricted-learning", "editor", "PUT", {
        ...current,
        title: "Edited learning track",
      })
    ).status,
    200,
  );
  assert.equal(
    (await call("/admin/ebooks/restricted-learning", "editor", "PUT", current))
      .status,
    409,
  );
  const fresh = (await call("/ebooks/restricted-learning", "editor")).json.data
    .ebook;
  assert.equal(
    (
      await call("/admin/ebooks/restricted-learning", "editor", "PUT", {
        ...fresh,
        visibility: "public",
      })
    ).status,
    403,
  );
  assert.equal(
    (await call("/admin/ebooks/restricted-learning", "editor", "DELETE"))
      .status,
    403,
  );
  assert.equal((await call("/admin/ebooks/requests", "editor")).status, 403);
});
test("progress is scoped to account and revocation blocks reading, saving, editing and exam start", async () => {
  await call("/ebooks/restricted-learning/progress", "reader", "PUT", {
    completed: ["python-model"],
    bookmark: "python-model",
  });
  assert.deepEqual(
    (await call("/ebooks/restricted-learning/progress", "reader")).json.data
      .completed,
    ["python-model"],
  );
  assert.deepEqual(
    (await call("/ebooks/restricted-learning/progress", "editor")).json.data
      .completed,
    [],
  );
  await call(
    "/admin/ebooks/restricted-learning/approve-access",
    "owner",
    "POST",
    { email: users.reader, role: "reader", status: "revoked" },
  );
  assert.equal(
    (await call("/ebooks/restricted-learning", "reader")).status,
    403,
  );
  assert.equal(
    (
      await call("/ebooks/restricted-learning/progress", "reader", "PUT", {
        completed: [],
      })
    ).status,
    403,
  );
  assert.equal(
    (await call("/ebooks/restricted-learning/attempts", "reader", "POST", {}))
      .status,
    403,
  );
  assert.equal(
    (await call("/ebooks/restricted-learning/practice", "reader")).status,
    403,
  );
});
test("timed exams hide keys, enforce ownership, grade saved snapshots and submit idempotently", async () => {
  const started = await call(
    "/ebooks/python-mastery/attempts",
    "reader",
    "POST",
    { negativeMarking: false },
  );
  assert.equal(started.status, 200);
  const attempt = started.json.data.attempt,
    id = attempt.id;
  assert.ok(
    attempt.questions.every(
      (q) => q.answer === undefined && q.explanation === undefined,
    ),
  );
  assert.equal((await call("/ebooks/attempts/" + id, "other")).status, 404);
  const answers = Object.fromEntries(
    seeds[0].finalExamQuestions.map((q) => [q.id, q.answer]),
  );
  assert.equal(
    (
      await call("/ebooks/attempts/" + id, "reader", "PUT", {
        answers: { unknown: 0 },
      })
    ).status,
    400,
  );
  const finished = await call(
    "/ebooks/attempts/" + id + "/submit",
    "reader",
    "POST",
    { answers, percentage: 0, passed: false },
  );
  assert.equal(finished.json.data.attempt.result.percentage, 100);
  const again = await call(
    "/ebooks/attempts/" + id + "/submit",
    "reader",
    "POST",
    { answers: {} },
  );
  assert.equal(again.json.data.attempt.result.percentage, 100);
  assert.equal((await call("/ebooks/certificates/" + id)).status, 404);
  assert.equal(
    (await call("/ebooks/attempts/" + id + "/share", "other", "POST", {}))
      .status,
    404,
  );
  assert.equal(
    (await call("/ebooks/attempts/" + id + "/share", "reader", "POST", {}))
      .status,
    200,
  );
  const shared = (await call("/ebooks/certificates/" + id)).json.data
    .certificate;
  assert.equal(shared.name, "Ebook reader");
  assert.equal(shared.percentage, 100);
  assert.equal(shared.email, undefined);
  assert.ok(
    (await call("/ebooks/attempts", "reader")).json.data.attempts.some(
      (a) => a.id === id,
    ),
  );
});
test("expired submissions ignore late answers and read-only results survive an API restart", async () => {
  const start = (
    await call("/ebooks/python-mastery/attempts", "reader", "POST", {})
  ).json.data.attempt;
  const q = seeds[0].finalExamQuestions[0];
  await call("/ebooks/attempts/" + start.id, "reader", "PUT", {
    answers: { [q.id]: q.answer },
  });
  await db.query(
    "UPDATE ebook_attempts SET expires_at=NOW()-INTERVAL '1 second' WHERE id=$1",
    [start.id],
  );
  assert.equal(
    (
      await call("/ebooks/attempts/" + start.id, "reader", "PUT", {
        answers: { [q.id]: 3 },
      })
    ).status,
    409,
  );
  const answers = Object.fromEntries(
    seeds[0].finalExamQuestions.map((q) => [q.id, q.answer]),
  );
  const finished = await call(
    "/ebooks/attempts/" + start.id + "/submit",
    "reader",
    "POST",
    { answers },
  );
  assert.equal(finished.json.data.attempt.result.correct, 1);
  const dbUser = (
    await db.query("SELECT id FROM users WHERE email=$1", [users.reader])
  ).rows[0];
  const freshService =
    require("../src/services/ebooks.service").createEbooksService(db);
  assert.equal(
    (
      await freshService.attempt(start.id, {
        id: dbUser.id,
        email: users.reader,
      })
    ).result.correct,
    1,
  );
});
test("private certificates cannot be published, seed fallbacks cannot be restricted, and archival is durable", async () => {
  let doc = (await call("/ebooks/restricted-learning", "owner")).json.data
    .ebook;
  assert.equal(
    (
      await call("/admin/ebooks/python-mastery", "owner", "PUT", {
        ...(await call("/ebooks/python-mastery", "owner")).json.data.ebook,
        visibility: "admin_only",
      })
    ).status,
    400,
  );
  await call(
    "/admin/ebooks/restricted-learning/approve-access",
    "owner",
    "POST",
    { email: users.reader, role: "reader", status: "approved" },
  );
  const started = (
    await call("/ebooks/restricted-learning/attempts", "reader", "POST", {})
  ).json.data.attempt;
  const answers = Object.fromEntries(
    seeds[0].finalExamQuestions.map((q, i) => [
      `restricted-learning-q${i + 1}`,
      q.answer,
    ]),
  );
  await call("/ebooks/attempts/" + started.id + "/submit", "reader", "POST", {
    answers,
  });
  assert.equal(
    (
      await call(
        "/ebooks/attempts/" + started.id + "/share",
        "reader",
        "POST",
        {},
      )
    ).status,
    403,
  );
  assert.equal(
    (await call("/admin/ebooks/restricted-learning", "owner", "DELETE")).status,
    200,
  );
  assert.equal(
    (await call("/ebooks/restricted-learning", "owner")).status,
    404,
  );
});

test("PDF uploads persist, require revisions, and recheck reader/editor access on every retrieval", async () => {
  const slug = "private-pdf-track";
  let current = (
    await call("/admin/ebooks", "owner", "POST", { ...book(), slug })
  ).json.data.ebook;
  const pdf = await require("pdf-lib").PDFDocument.create();
  pdf.addPage();
  const bytes = Buffer.from(await pdf.save());
  const upload = async (who, body = bytes, revision = current.revision) => {
    const response = await fetch(
      base +
        "/api/v1/admin/ebooks/" +
        slug +
        "/pdf?filename=study.pdf&revision=" +
        revision,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/pdf",
          ...(who ? { Authorization: "Bearer " + token(who) } : {}),
        },
        body,
      },
    );
    return { status: response.status, json: await response.json() };
  };
  const get = async (who, download = "") =>
    fetch(base + "/api/v1/ebooks/" + slug + "/pdf" + download, {
      headers: who ? { Authorization: "Bearer " + token(who) } : {},
    });
  assert.equal((await upload()).status, 401);
  assert.equal((await upload("reader")).status, 404);
  assert.equal((await upload("owner", Buffer.from("not a pdf"))).status, 400);
  const saved = await upload("owner");
  assert.equal(saved.status, 200);
  assert.equal(saved.json.data.ebook.revision, current.revision + 1);
  assert.equal((await upload("owner")).status, 409);
  current = saved.json.data.ebook;
  assert.equal((await get()).status, 404);
  assert.equal((await get("reader")).status, 404);
  let response = await get("owner");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /application\/pdf/);
  assert.match(response.headers.get("cache-control"), /private/);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  current = (
    await call("/admin/ebooks/" + slug, "owner", "PUT", {
      ...current,
      visibility: "invite_only",
      allowPdfDownload: false,
    })
  ).json.data.ebook;
  assert.equal((await get("reader")).status, 403);
  for (const who of ["reader", "editor"])
    assert.equal(
      (
        await call(
          "/admin/ebooks/" + slug + "/approve-access",
          "owner",
          "POST",
          {
            email: users[who],
            role: who === "editor" ? "editor" : "reader",
            status: "approved",
          },
        )
      ).status,
      200,
    );
  assert.equal((await get("reader")).status, 200);
  assert.equal((await get("reader", "?download=1")).status, 403);
  assert.equal((await upload("reader")).status, 403);
  let edited = await upload("editor");
  assert.equal(edited.status, 200);
  current = edited.json.data.ebook;
  await call("/admin/ebooks/" + slug + "/approve-access", "owner", "POST", {
    email: users.editor,
    role: "editor",
    status: "revoked",
  });
  assert.equal((await get("editor")).status, 403);
  assert.equal((await upload("editor")).status, 403);
  const tooLarge = await upload(
    "owner",
    Buffer.concat([bytes, Buffer.alloc(3 * 1024 * 1024)]),
  );
  assert.equal(tooLarge.status, 413);
  const detached = await call("/admin/ebooks/" + slug, "owner", "PUT", {
    ...current,
    pdfUrl: "",
    pdfFileName: "",
  });
  assert.equal(detached.status, 200);
  assert.equal((await get("owner")).status, 404);
});
test("configured exam scoring survives later edits and API recreation", async () => {
  const slug = "configured-score-track";
  let current = (
    await call("/admin/ebooks", "owner", "POST", {
      ...book(),
      slug,
      passPercent: 80,
      marksPerCorrect: 2,
      negativeMarks: 0.25,
      finalExamQuestions: seeds[0].finalExamQuestions
        .slice(0, 5)
        .map((q, i) => ({ ...q, domain: i < 3 ? "Core" : "Application" })),
    })
  ).json.data.ebook;
  const started = await call(
    "/ebooks/" + slug + "/attempts",
    "owner",
    "POST",
    {},
  );
  assert.equal(started.status, 200);
  const attempt = started.json.data.attempt;
  assert.equal(attempt.negativeMarks, 0.25);
  assert.equal(attempt.passPercent, 80);
  assert.equal(attempt.marksPerCorrect, 2);
  assert.equal(
    (
      await call("/admin/ebooks/" + slug, "owner", "PUT", {
        ...current,
        passPercent: 20,
        marksPerCorrect: 1,
      })
    ).status,
    200,
  );
  const answers = Object.fromEntries(
    current.finalExamQuestions.map((q, i) => [
      q.id,
      i === 4 ? (q.answer + 1) % 4 : q.answer,
    ]),
  );
  const submitted = await call(
    "/ebooks/attempts/" + attempt.id + "/submit",
    "owner",
    "POST",
    { answers },
  );
  assert.equal(submitted.status, 200);
  assert.equal(submitted.json.data.attempt.result.percentage, 77.5);
  assert.equal(submitted.json.data.attempt.result.passed, false);
  assert.equal(submitted.json.data.attempt.result.maxScore, 10);
  assert.equal(submitted.json.data.attempt.result.domains.length, 2);
  const service = require("../src/services/ebooks.service").createEbooksService(
    db,
  );
  const row = (
    await db.query("SELECT user_id FROM ebook_attempts WHERE id=$1", [
      attempt.id,
    ])
  ).rows[0];
  const persisted = await service.attempt(attempt.id, {
    id: row.user_id,
    email: users.owner,
  });
  assert.equal(persisted.result.passPercent, 80);
  assert.equal(persisted.result.percentage, 77.5);
});

test("bundled Free to separate Pro edition preserves source and learner access, copies PDF privately and requires controlled publication", async () => {
  const sourceSlug = "python-mastery", slug = "python-mastery-pro-ci";
  const sourceUrl = "/admin/ebooks/" + sourceSlug;
  const source = (await call(sourceUrl, "owner")).json.data.ebook;
  const create = (who, overrides = {}) => call(sourceUrl + "/pro-edition", who, "POST", {
    slug, title: "Python Mastery Pro Edition", sourceRevision: source.revision,
    freePreviewPages: 2, allowFullPdfDownload: false, copyUploadedPdf: true,
    acknowledged: true, ...overrides,
  });
  assert.equal((await create(null)).status, 401);
  assert.equal((await create("reader")).status, 403);
  assert.equal((await create("owner", {acknowledged: false})).status, 400);
  assert.equal((await create("owner", {sourceRevision: source.revision - 1})).status, 409);
  assert.equal((await create("owner", {slug: sourceSlug})).status, 400);
  assert.equal((await create("owner", {freePreviewPages: 0})).status, 400);
  const original = (await db.query("SELECT * FROM ebooks WHERE slug=$1", [sourceSlug])).rows[0];
  const originalPdf = (await db.query("SELECT * FROM ebook_pdf_assets WHERE slug=$1", [sourceSlug])).rows[0];
  const chapterId = source.chapters[0].id;
  assert.equal((await call("/ebooks/"+sourceSlug+"/progress", "reader", "PUT", {completed:[chapterId],bookmark:chapterId})).status,200);
  const originalProgress = (await call("/ebooks/"+sourceSlug+"/progress","reader")).json.data;
  // Test-only uploaded PDF fixture on a disposable database; restore source at the end.
  const pdf = await require("pdf-lib").PDFDocument.create();
  for(let i=0;i<5;i++) pdf.addPage();
  const upload = await fetch(base+"/api/v1"+sourceUrl+"/pdf?filename=source.pdf&revision="+source.revision,{
    method:"POST",headers:{"Content-Type":"application/pdf",Authorization:"Bearer "+token("owner")},body:Buffer.from(await pdf.save()),
  });
  assert.equal(upload.status,200);
  const uploaded = (await upload.json()).data.ebook;
  try {
    const sourceBefore = (await db.query("SELECT * FROM ebooks WHERE slug=$1",[sourceSlug])).rows[0];
    const assetBefore = (await db.query("SELECT * FROM ebook_pdf_assets WHERE slug=$1",[sourceSlug])).rows[0];
    const result = await create("owner",{sourceRevision:uploaded.revision,visibility:"public",accessLevel:"free"});
    assert.equal(result.status,200);
    const edition = result.json.data.ebook;
    assert.equal(result.json.data.pdfCopied,true);
    assert.equal(edition.slug,slug);
    assert.equal(edition.visibility,"admin_only");
    assert.equal(edition.accessLevel,"pro");
    assert.equal(edition.isBundledPublicEdition,false);
    assert.equal(edition.freePreviewPages,2);
    assert.equal(edition.allowFullPdfDownload,false);
    assert.equal(edition.pdfUrl,"/api/v1/ebooks/"+slug+"/pdf");
    assert.equal(edition.examId,"ebook-"+slug);
    assert.equal(edition.chapters.length,source.chapters.length);
    assert.deepEqual(edition.chapters.map(c=>c.contentMarkdown),source.chapters.map(c=>c.contentMarkdown));
    assert.equal(edition.finalExamQuestions.length,source.finalExamQuestions.length);
    assert.notEqual(edition.finalExamQuestions[0].id,source.finalExamQuestions[0].id);
    assert.equal((await create("owner",{sourceRevision:uploaded.revision})).status,409);
    assert.equal((await call("/ebooks/"+slug)).status,404);
    assert.equal((await fetch(base+"/api/v1/ebooks/"+slug+"/pdf")).status,404);
    assert.equal((await call("/ebooks")).json.data.ebooks.some(b=>b.slug===slug),false);
    assert.equal((await call("/admin/ebooks/"+slug+"/visibility","reader","PATCH",{revision:edition.revision,visibility:"public"})).status,403);
    assert.equal((await call("/admin/ebooks/"+slug+"/visibility","owner","PATCH",{revision:edition.revision-1,visibility:"public"})).status,409);
    const published = await call("/admin/ebooks/"+slug+"/visibility","owner","PATCH",{revision:edition.revision,visibility:"public"});
    assert.equal(published.status,200);
    const publicPreview = await call("/ebooks/"+slug);
    assert.equal(publicPreview.status,200);
    assert.equal(publicPreview.json.data.ebook.finalExamQuestions,undefined);
    assert.equal(publicPreview.json.data.ebook.chapters.length,2);
    assert.equal((await call("/ebooks/"+slug+"/practice","reader")).status,403);
    const preview = await fetch(base+"/api/v1/ebooks/"+slug+"/pdf");
    assert.equal(preview.status,200);
    assert.equal(preview.headers.get("x-ebook-preview"),"true");
    assert.equal((await require("pdf-lib").PDFDocument.load(await preview.arrayBuffer())).getPageCount(),2);
    assert.equal((await fetch(base+"/api/v1/ebooks/"+slug+"/download")).status,403);
    const originalFull = await fetch(base+"/api/v1/ebooks/"+sourceSlug+"/pdf");
    assert.equal((await require("pdf-lib").PDFDocument.load(await originalFull.arrayBuffer())).getPageCount(),5);
    assert.deepEqual((await db.query("SELECT * FROM ebooks WHERE slug=$1",[sourceSlug])).rows[0],sourceBefore);
    assert.deepEqual((await db.query("SELECT * FROM ebook_pdf_assets WHERE slug=$1",[sourceSlug])).rows[0],assetBefore);
    assert.deepEqual((await call("/ebooks/"+sourceSlug+"/progress","reader")).json.data,originalProgress);
    // Existing Pro subscriber logic, not a payment mutation or new product.
    await call("/ebooks/"+sourceSlug,"other");
    const prior = (await db.query("SELECT plan,plan_expires_at FROM users WHERE email=$1",[users.other])).rows[0];
    try {
      await db.query("UPDATE users SET plan='pro',plan_expires_at=now()+interval '1 day' WHERE email=$1",[users.other]);
      const full = await fetch(base+"/api/v1/ebooks/"+slug+"/pdf",{headers:{Authorization:"Bearer "+token("other")}});
      assert.equal(full.status,200);
      assert.equal(full.headers.get("x-ebook-preview"),"false");
      assert.equal((await require("pdf-lib").PDFDocument.load(await full.arrayBuffer())).getPageCount(),5);
      assert.equal((await call("/ebooks/"+slug+"/practice","other")).status,200);
      assert.deepEqual((await call("/ebooks/"+slug+"/progress","other")).json.data.completed,[]);
    } finally {
      await db.query("UPDATE users SET plan=$2,plan_expires_at=$3 WHERE email=$1",[users.other,prior.plan,prior.plan_expires_at]);
    }
  } finally {
    await db.query("DELETE FROM ebooks WHERE slug=$1",[slug]);
    await db.query("DELETE FROM ebook_pdf_assets WHERE slug=$1",[sourceSlug]);
    if(originalPdf) await db.query("INSERT INTO ebook_pdf_assets(slug,filename,bytes,preview_bytes,preview_pages) VALUES($1,$2,$3,$4,$5)",[sourceSlug,originalPdf.filename,originalPdf.bytes,originalPdf.preview_bytes,originalPdf.preview_pages]);
    await db.query("UPDATE ebooks SET document=$2,revision=$3,full_pdf_storage_key=$4,preview_pdf_storage_key=$5,updated_at=$6 WHERE slug=$1",[sourceSlug,JSON.stringify(original.document),original.revision,original.full_pdf_storage_key,original.preview_pdf_storage_key,original.updated_at]);
  }
});
