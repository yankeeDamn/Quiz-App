# Phase D.2 — integrated staging release candidate

**Status: review and test only; no deployment or database migration approved.**

Source main dff29b9 (merged PR #152); staging baseline 27149a2 (PR #151). Both histories are retained in the candidate merge commit. Use the reviewed D.1 application tree as the shared release baseline rather than blindly merging divergent code. Confirmed identical core Jobs and PDF-first Studio files across both branches; retain main's modern homepage, shared exam language and daily challenge, ebook loading skeleton, batched catalogue reads, TLS validation, AI Studio A/B/C and Learning Intelligence. Content Sync navigation and independent ebook entitlement changes are already reconciled in main. Restore the prior Node 18/20/22 backend test matrix without changing the Node 22 deployment runtime or weakening any test. No application source changes beyond the reviewed main tree in this candidate. Review the complete staging-to-candidate diff before approval.

## Release gates
1. Complete post-merge CI #493 and candidate CI, including Docker, both ebook access policies, content transfer, Jobs ACL, institute isolation, consumer privacy, Cashfree synthetic checkout and browser tests. No live credentials in preview/CI. Node 18/20 are historical compatibility checks, not recommended deployment runtimes.
2. Confirm actual staging Neon project, branch, recovery point and expiry. Compare actual schemas read-only; do not copy or overwrite records. Rehearse only with separate authorization.
3. Staging Render service exampro-staging-api tracks staging, Auto-Deploy off, build command npm ci --omit=dev && npm run db:migrate. **Even a manual deploy runs schema and seed operations.** Do not deploy until migration effects are reviewed and approved, or a separately approved migration-free build is configured.
4. Existing automatic migrator includes jobs.sql and ebook schema/preview/monetization SQL plus legacy seeds. Inspect actual existing tables, constraints, data-preserving behavior and Neon TLS connectivity. PDF-first and independent chapter policy use existing schema/JSONB. content-promotion.sql and content-mock-release.sql are explicit opt-in audit ledgers outside automatic migrations. Verify whether already present; do not apply without approval. Beta invitation/feedback SQL and other historical release blockers require separate verification; do not assume resolved.
5. Keep CONTENT_PROMOTION_SEND and CONTENT_PROMOTION_RECEIVE disabled; no real content transfer or publication. Verify staging frontend API origin, APP_ENV/EXAMPRO_ENV, sandbox-only Cashfree, OAuth callbacks and distinct DB endpoints without exposing secrets. No production deployment.

## Staging acceptance (not yet executed)
- Owner: create a private PDF-only synthetic ebook, upload valid PDF, verify preview, separate management and PDF pages, edit/replace and reject invalid file; no existing draft or published content mutation.
- Guest/free/Pro synthetic accounts: all four chapter/PDF access combinations, direct PDF ACL, preview limits, existing entitlement and progress retention.
- Content Sync: inspect read-only workspace/history, confirm write actions denied when bridge disabled; disposable fixtures only for publishing tests.
- Jobs: public listings and legacy paths, authorized draft editing and unauthorized denial; no real listings published.
- Learning Intelligence: dashboard data/empty state, quiz attempts, saved progress, mobile layout and shared language/daily challenge.
- Institute: CSV import and test delivery with synthetic tenants, cross-tenant denial, no real student records touched.
- Cashfree: sandbox or synthetic provider only, checkout/webhook/idempotency and existing entitlement access; no real charge.
- Verify backend readiness and frontend status, OAuth login, mobile/desktop, errors, latency and rollback target. Document pass/fail evidence for each. Production remains NO-GO until independent approval.
