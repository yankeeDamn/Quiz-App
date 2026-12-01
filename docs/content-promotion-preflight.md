# Content Sync & Publishing Center — controlled release

## Release gate

Issue #131 remains NO-GO. The code is reviewed on a feature branch targeting staging.
No production deployment, data write, environment variable, migration, payment or content
publication is authorized by this PR. Normal staging Save/Publish remains isolated.
The bridge is disabled by default; do not enable until explicit owner approval and
all live acceptance gates have passed.

## Implemented scope

- Read-only manifests and question previews (including manual export/paste fallback).
- When the bridge is enabled, staging human approvers can discover production Pro mocks,
  fetch the current manifest, preview approved additions and explicitly publish.
- Production verifies a dedicated signed short-lived request, environment/DB endpoint
  separation, approver allowlist, current target revision and reviewed question revisions.
- Transactional append: one dedicated Pro-only topic per update, unchanged existing
  mock ID, ranges, tier, scoring and duration; no student, purchase or attempt writes.
- Existing reviewed question UUID collision or duplicate normalized stem fails closed;
  no overwrite. Full-length SSC CGL and free mocks are excluded.
- Durable production audit record and request-id idempotency; rollback restores the
  old mapping only if the mock is unchanged. Added questions remain in the DB to preserve
  references and snapshots. Reusing a retained UUID requires a separately designed workflow.
- Study plans (government exams and IT certifications): transfer a new private edition,
  creating missing syllabus/exam graphs as drafts with verification reset. Existing
  curriculum must match; linked resources, mocks and question dependencies must already
  exist and match. Existing drafts and live editions are never overwritten. Production
  readiness and prerequisite review remain mandatory.
- Ebooks: new non-bundled slugs only; create private draft and optionally copy a private
  PDF (up to 500,000 bytes) while regenerating its preview using the existing PDF service.
  Existing books, external PDFs, larger files and conflicting dependencies require
  the existing editors. No access grants or learner history are transferred.
- After reviewing the actual production draft, the signed bridge can check its readiness
  and explicitly publish the exact current revision via the original study or ebook
  publication validators; transfer and publication are audited in the same transaction
  as their respective writes. Ordinary saves never publish across environments.
- Content packages are bounded to 850 KB under the existing admin request limit.
  No blanket synchronization of databases, pricing, payments, or student information.

## Operational configuration (NOT applied)

Both backends must be intentionally configured with their own environment:

| Variable | Staging | Production |
|---|---|---|
| EXAMPRO_ENV | staging | production |
| CONTENT_PROMOTION_SEND | true only after approval | unset |
| CONTENT_PROMOTION_RECEIVE | unset | true only after approval |
| CONTENT_PROMOTION_SECRET | same dedicated random secret, >=48 characters | same dedicated secret |
| CONTENT_PROMOTION_APPROVERS | explicitly approved administrator email(s) | same approved email(s) |
| CONTENT_PROMOTION_EXPECTED_DB_HOST | exact hostname from staging DATABASE_URL | exact hostname from production DATABASE_URL |
| CONTENT_PROMOTION_PEER_DB_HOST | production hostname | staging hostname |
| CONTENT_PROMOTION_PRODUCTION_ORIGIN | exact HTTPS production API origin, no path | unset |

Never use the admin API key, auth secret or database password as the promotion secret.
Keep it server-only and rotate both sides together. Distinct Neon endpoints must be
verified privately; matching configured hostnames is an extra guard, not proof by itself.
Apply only the additive src/db/content-promotion.sql to an approved disposable test
database first; it is intentionally outside automatic migrations. A production migration,
deployment and flag activation require independent approval. Disable receive first to
stop live writes.

## Verification checklist

- Existing CI: backend unit and syntax, frontend lint/types/build/browser smoke, all
  previous database, auth, mock, study, ebook and payment tests.
- New unit tests: authorization, tampering, stale revision, wrong environment, duplicate
  detection, protected mock, simulated transaction failure and metadata inventory.
- New local-only CI PostgreSQL fixture: append, repeat request, changed request rejection,
  stale target rejection, actual catalogue and rollback, retained question IDs, unchanged
  in-progress and completed attempts. Additional disposable PostgreSQL tests cover
  curriculum transfer, dependency conflicts, private PDF preview and guarded publication.
- Pending live isolated two-environment acceptance: independently verify DB endpoints,
  role denial, source edit after preview, network failure/retry and concurrent updates;
  test real free/Pro access, existing paid purchase, attempt/resume/grading, study plan
  dependencies, ebook private PDF and Cashfree sandbox. Never use production for these tests.
- Verify production API points to its own Neon endpoint, audit retention/backup policy,
  secret management and operational rollback; keep #131 open until independently signed off.

The UI preserves the request ID for an identical retry in the current session. If a
response is lost and the browser is reloaded, inspect the production audit history
before submitting again. A stale manifest or exact question UUID prevents a second
successful append. No automatic full-database sync or ordinary Save-to-live behavior.
