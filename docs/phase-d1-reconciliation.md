# Phase D.1 — ExamPro feature reconciliation

**Draft candidate only. Do not merge or deploy.** Baseline main 8313a59; staging source 27149a2; common ancestor 7e960ce. Main and staging diverged (84 staging-only, 22 main-only commits).

## Promotion matrix
- PDF-first Ebook Studio (PR #151), separate management/PDF pages, independent chapter/PDF access (PR #146): selectively imported source and tests; three-way reconciled ebook reader, ebook service and monetization service to retain main changes.
- Content Sync & Publishing Center, including controlled mock and private draft transfer workflows: imported dedicated routes, UI, services, explicit opt-in SQL and tests. Retained Jobs navigation and combined CI suites. No activation or publication authorized.
- Jobs Portal/Manager: core jobs page, tabs, listings, manager, service, schema, routes, client library and unit test were byte-identical on main and staging; retain main implementation and main-only Jobs PostgreSQL test.
- Daily Challenge, modern home/dashboard, Learning Intelligence, auth, institute isolation, TLS fix, Node 18 compatibility: keep main-side code; reconcile ebook integrations rather than replace main. Other staging design changes not blanket-promoted.
- Cashfree: retain main workflow; bring staging guard that rejects production-mode payments when APP_ENV or EXAMPRO_ENV identifies staging.

## Migration gates
- Independent chapter and PDF access and PDF-only edition flag use existing ebook JSONB and protected PDF schema; verify existing schema and asset columns before release.
- jobs.sql is already in main's regular migrator; check actual schema and backup before any authorized deployment.
- content-promotion.sql and content-mock-release.sql are explicit opt-in additive audit ledgers and remain outside the normal migrator. Do not apply automatically. Review and rehearse on disposable PostgreSQL then approved isolated Neon branch.
- Retain main's resolveSslConfig production TLS verification; verify actual Neon connectivity.
- Render build may run existing db:migrate and seed steps; audit before any production deployment. Do not change production flags or credentials. Content bridge remains disabled unless separately authorized.

## Acceptance / blockers
- Require fresh CI including Node 18/20/22, frontend, Docker, existing Jobs, ebook independent access, content promotion, draft transfer, complete mock release, Cashfree and institute/privacy tests. This draft is not a claim of successful regression or security testing.
- Review semantic conflicts and dependencies, browser tests, all four ebook entitlement combinations, PDF-only draft creation/upload/publish on disposable data, direct asset denial, existing learner progress and billing, admin roles, Jobs, learning intelligence, and safe failure when environment is missing/mismatched.
- Verify staging frontend/API and isolated database, no production credentials in previews. Require owner sign-off on open release blockers and backup/rehearsal before any production migration, merge, or deployment.
- Do not enable cross-environment send/receive, publish drafts, transfer content, activate live payments, or overwrite production records.
