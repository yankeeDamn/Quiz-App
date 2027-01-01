# GH-300 interactive scenarios — staging rollout

This feature is deliberately isolated from the automatic migration chain. It does not create tables or seed content during a normal production build.

## Apply to staging only

1. Confirm the connection string is for the isolated Neon project/branch `exampro-staging`, never `exampro-prod`.
2. From the repository root, apply the additive schema and two idempotently seeded GH-300 scenarios:

```bash
psql "$STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 -f src/db/scenarios-gh300.sql
```

3. Deploy the feature branch to the staging API/frontend only. The API exposes `GET /api/v1/scenarios` and `GET /api/v1/scenarios/:slug`.
4. Verify the staging API is configured with the existing monetization schema and Cashfree sandbox settings. Checkout uses the existing `POST /api/v1/payments/create-order` and signed webhook flow. Do not set live payment mode on staging.
5. Run `npm test` from the repository root and `npm run build --prefix exam-practice-pro`. Do not merge or deploy production until those checks and manual acceptance pass.

## Acceptance checklist

- `/scenarios` lists exactly the two GH-300 scenarios.
- The free content-exclusions scenario reveals all steps.
- The Pro agent/CLI/MCP scenario exposes context and Step 1 to visitors; Step 2 onward is omitted by the API until a verified entitlement exists.
- Checkout only creates an order through the existing server-side Cashfree flow. The browser redirect never grants access; the verified webhook does.
- The new tab appears in the certification hub. Other certification tabs, quizzes, mock flows, and course content remain unchanged.
- Test on staging mobile and desktop, including anonymous, signed-in Free, and entitled Pro accounts.

The scenario descriptions are original practice material and should not be represented as official exam questions. Confirm current GH-300 objective wording against the official study guide before public release.
