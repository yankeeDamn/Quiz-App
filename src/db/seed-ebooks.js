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
    const chapterOverrides = {
      "gh300-syllabus-overview-2027": {
        title: "GH-300 Exam Blueprint & Study Strategy",
        summary: "A structured, current study map for GitHub Copilot Certification preparation.",
        contentMarkdown: `# GitHub Copilot Certification Study Guide

## Exam snapshot

| Item | Study guidance |
| --- | --- |
| Passing score | 700 on Microsoft's scaled scoring system. Confirm the current exam details before booking. |
| Syllabus structure | Six domains with the percentage ranges shown in this guide. |
| Primary IDE lens | Visual Studio Code (VS Code), unless a scenario names another IDE. |
| Responsible AI | A recurring theme across the exam—not only Domain 1. |

> **Currency note:** Exam objectives, product names, plan features and weighting can change. Verify the current official GH-300 study guide before the exam.

## Exam strategy

GH-300 scenario questions emphasize practical Copilot usage, responsible AI and governance more than machine-learning theory. When two answers seem plausible, prefer the option that preserves:

- Human accountability
- Least privilege
- Data protection
- Explicit verification
- Safe rollback

Practice both the interface and the concepts. Use a disposable repository in VS Code to explore Chat, inline suggestions, context selection, agent workflows, extensions and repository instructions. Feature availability can vary by plan, organization policy, IDE and release.

## Six-domain map

| Domain | Guide weight | Core focus |
| --- | ---: | --- |
| 1. Use GitHub Copilot Responsibly | 15–20% | Human oversight, fairness, safety, IP and accountability |
| 2. Use GitHub Copilot Features | 25–30% | Chat, suggestions, agents, Spaces, CLI and plans |
| 3. Understand Copilot Data & Architecture | 10–15% | Context, model requests, filtering and IDE setup |
| 4. Apply Prompt Engineering & Context Crafting | 10–15% | Specific prompts, useful context and examples |
| 5. Improve Developer Productivity | 10–15% | SDLC tasks, tests, reviews and measurement |
| 6. Configure Privacy, Content Exclusions & Safeguards | 10–15% | Exclusions, permissions, isolation and policy |

## Recommended study method

1. Read one domain and summarize it in your own words.
2. Reproduce one workflow in a safe test repository.
3. Explain why the correct answer is safer or more effective than each distractor.
4. Check current official documentation for features that may have changed.
5. Revisit missed questions and record the underlying rule, not just the answer letter.
6. Finish with a timed mixed review across all six domains.

## Final review checklist

Before booking the exam, confirm that you can explain the difference between suggestions, Chat, Edit and Agent workflows; identify prompt-injection and hallucination risks; select appropriate context; protect secrets and excluded files; validate generated code; and apply organization-level governance.`,
        keyTakeaways: [
          "Use the current official GH-300 outline as the source of truth for changing details.",
          "Scenario answers should prioritize accountability, least privilege, verification and safe rollback.",
          "Study every domain and practice the workflows in a disposable repository."
        ]
      }
    };
    const incomingById = new Map((book.chapters || []).map((chapter) => [chapter.id, chapter]));
    const mergedChapters = (current.chapters || []).map((chapter) => {
      const fresh = incomingById.get(chapter.id) || chapterOverrides[chapter.id];
      return fresh
        ? { ...chapter, title: fresh.title, summary: fresh.summary, contentMarkdown: fresh.contentMarkdown, keyTakeaways: fresh.keyTakeaways, codeSnippet: fresh.codeSnippet || chapter.codeSnippet }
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
