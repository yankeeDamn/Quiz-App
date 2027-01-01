"use strict";
const seeds = require("../../content/ebooks-starter.json");
async function seedEbooks(client) {
  for (const book of seeds) {
    const existing = await client.query(
      "SELECT document FROM ebooks WHERE slug = $1",
      [book.slug],
    );
    if (!existing.rowCount) {
      await client.query(
        `INSERT INTO ebooks (slug,document,visibility) VALUES ($1,$2,'public')`,
        [book.slug, JSON.stringify(book)],
      );
      continue;
    }
    if (book.slug !== "github-copilot-gh300") continue;
    const current = existing.rows[0].document || {};
    const incomingById = new Map((book.chapters || []).map((chapter) => [chapter.id, chapter]));
    const mergedChapters = (current.chapters || []).map((chapter) => {
      const fresh = incomingById.get(chapter.id);
      return fresh
        ? { ...chapter, title: fresh.title, summary: fresh.summary, contentMarkdown: fresh.contentMarkdown, keyTakeaways: fresh.keyTakeaways, codeSnippet: fresh.codeSnippet }
        : chapter;
    });
    const merged = {
      ...current,
      title: book.title,
      subtitle: book.subtitle,
      examMinutes: book.examMinutes,
      updatedAt: book.updatedAt,
      finalExamQuestions: book.finalExamQuestions,
      chapters: mergedChapters,
    };
    await client.query(
      "UPDATE ebooks SET document = $2, revision = revision + 1 WHERE slug = $1",
      [book.slug, JSON.stringify(merged)],
    );
  }
}
module.exports = { seedEbooks };
