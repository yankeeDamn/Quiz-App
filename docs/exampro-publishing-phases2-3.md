# ExamPro phases 2–3

This PR preserves existing route URLs and uses the existing mock_tests.sections topic-position ranges, review workflow and study_tasks.mock_id / study_task_questions links. Topic drills choose a stable question set when saved, not random questions on every student visit.

## Optional additive migration (required for reusable syllabus tags)

Apply src/db/study-question-topics.sql using the environment's approved migration process, after study-plans.sql. It creates a many-to-many mapping table and index only; no deletes, backfills or alterations to existing tables. Fresh schema installation includes the same idempotent definition. Legacy APIs and explicit bank-topic drill generation do not require this table. Do not point tests at production.

## Verification

- Build the Next.js app and run existing backend, admin browser, Cashfree and PostgreSQL integration CI.
- In isolated staging, filter/select questions and bulk publish reviewed rows only; verify stale and unreviewed questions cannot bypass review.
- Assign eligible rows to an inactive draft and reorder ranges. The draft remains inactive; Pro assignment of Free rows is restricted to avoid reserving existing Free practice. Run the publication check and verify learner visibility.
- Tag questions against a syllabus node, create a draft study task using tagged questions or a bank topic and verify the requested count/access. Publish only with explicit approval.
- As an enrolled student, submit a linked mock via the existing timed player and verify completion; submit a topic drill and verify completion. Wrong-account, unfinished and wrong-mock attempts must not complete a linked task.
- Verify Free preview, Pro access, private draft tests and existing Ebook Studio routes. No production payment, authentication, deployment or publication changes are authorized by this PR.
