# Selective production release — Jobs and Daily Challenge

Status: draft, not approved for merge, production deployment or database migration. Issue #131 remains a release gate. Source: staging PRs #134, Jobs-only fix in #136, #140 and updated homepage/navigation regression in #141. Preserve main homepage/theme, Netlify config, existing authentication, payments, published content and legacy government job routes. No staging data transfer, automatic publication, payment activation or Content Sync code.

## Preflight and approval
- Require green CI (backend, Next.js build/type/lint, browser, disposable PostgreSQL tests), review the exact diff and address outstanding release gate requirements or obtain explicit scoped release authorization.
- Verify actual production frontend and backend branch/commit, environment isolation, and deployment/preview configuration. Render blueprint currently executes npm run db:migrate during build: disable/hold production auto-deploy before merging until migration and deployment are separately authorized. Do not allow any preview to use production credentials.
- Take a verified backup or recovery branch of the actual production Neon database; record restore point and verify target database/branch without sharing credentials.
- Review schema and any existing career_jobs/career_job_sync definitions. The additive src/db/jobs.sql only creates two tables if absent; no data import, delete, update or seed. The regular migrator includes other existing migrations, so review its full effects before running it.
- After explicit migration authorization only, use an approved direct production connection to run the narrow SQL inside a transaction (psql -X -v ON_ERROR_STOP=1 --single-transaction -f src/db/jobs.sql with connection provided securely). Confirm the tables, columns, constraints and no changes to existing content. Re-running the SQL is intended to be idempotent.
- After separately approved deployment, deploy backend before frontend, confirm /api/v1/health/ready, /api/v1/jobs and /jobs?tab=it; verify legacy routes, government feed/application tracker, anonymous reads, student denial and admin Jobs Manager. Use synthetic fixtures on staging/CI, not published production listings without editorial approval.
- Verify five-question dialog on phone/laptop; open only on click, dismiss/reopen, scoring, translations, same localStorage key, existing 90-second elapsed cap (not auto-submit), persistence on same device. Run existing mock/auth/study/ebook/payment smoke tests.
- Production jobs inventory starts empty if tables are new. Existing published listings are not copied from staging. Only explicitly reviewed jobs can be published. Keep permission-gated providers disabled unless separately approved. No external provider calls in regression tests.

## Rollback
Revert the feature commit or restore prior backend/frontend deployments on explicit approval. Leave the additive tables and their data intact; do not drop them. Restore from backup only if a verified data incident requires it and the owner approves. Do not close #131 until release criteria are met.
