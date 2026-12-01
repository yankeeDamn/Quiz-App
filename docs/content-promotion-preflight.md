# Content Sync & Publishing Center — Phase 1 (preview only)

## Release gate

Issue #131 remains NO-GO. This branch adds no production writes, credentials, migrations,
cross-environment network requests, auto-sync, or publication. Do not merge to main or
deploy to production until the existing release gate is cleared and the owner approves.
Staging changes and normal Save/Publish operations still stay local.

## Workflow

1. Once this code is independently released to production, a signed-in human admin on
   the production Mocks page can export a read-only manifest of a live Pro mock.
   Production must explicitly identify itself via EXAMPRO_ENV=production.
2. In staging (EXAMPRO_ENV=staging), paste the manifest, select its section number,
   select an active staging topic, and load up to 50 reviewed, published Pro questions.
3. Compare the proposed additions. Existing question IDs and normalized question stems
   are checked for exact duplicates; the mock's original question count and duration
   are shown. Only the preview result is returned; nothing is saved to either DB.
4. For staging QA before production release, use a synthetic manifest from the regression
   tests. Never label a staging DB as production or point staging at production credentials.

The manifest contains IDs, counts, normalized stem hashes and a baseline revision, not
question answers. Pasted manifests are **untrusted** and may be stale or fabricated.
This preview is not approval, not a transferable authorization, and not a release gate.
Full-length SSC CGL mocks, free mocks, incomplete target mappings and sections with no
spare range are excluded. Questions without recorded human reviewer identity are rejected.
The preflight accepts one staging topic per selection; similarity/paraphrase detection is
not included.

## Required phase 2 before live publication

- Use a production-side narrowly scoped, authenticated and authorized publishing endpoint;
  never share production DB credentials with staging or the browser. Validate issuer,
  audience, reviewer identity, request freshness, explicit consent and idempotency.
- Obtain a fresh authoritative target snapshot and reject any revision conflict. Revalidate
  every approved staging question, provenance, access tier, and editorial requirement;
  do not trust the client manifest or preview response. Use a server-authenticated reviewed
  payload and a separately authorized production release control.
- Implement append-only, transactional publication into a dedicated Pro-only topic/range.
  Preserve existing topic:position identifiers, mock ID, purchase bindings, saved attempts
  and completed grades. Check both before and after readiness, including SSC classification
  and all tier/reservation gates. Reject duplicate IDs/stems and rollback on any failure.
- Keep duration and scoring explicit, require reviewer confirmation, write immutable audit
  records and implement rollback that never deletes questions referenced by learner history.
- Regression-test concurrent updates, retries, rollback, data/role/environment isolation,
  free-user access, Pro purchases, and in-progress/completed attempts. Test on an isolated
  production-like fixture before enabling production writes.
- Keep the feature disabled by default and require explicit approval for deployment/enabling.
  Study plans, ebooks and other content types need their own dependency-aware publishers.
