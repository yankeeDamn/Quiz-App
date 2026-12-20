'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
// jose v6 uses WebCrypto; Node 18 exposes it via node:crypto.webcrypto.
if (!globalThis.crypto) globalThis.crypto = require('node:crypto').webcrypto;
const config = require('../src/config');
const db = require('../src/config/database');
const { allowNextAuthGuest } = require('../src/middleware/nextauth');
const f = require('../src/services/institutes/foundation');
const pay = require('../src/services/monetization-payments.service');
const billing = require('../src/services/institutes/billing');

test('resolveSslConfig enforces certificate verification in production and supports custom CA', () => {
  assert.equal(db.resolveSslConfig({ NODE_ENV: 'development' }), undefined);
  assert.deepEqual(db.resolveSslConfig({ NODE_ENV: 'production' }), {
    rejectUnauthorized: true,
  });
  assert.deepEqual(
    db.resolveSslConfig({
      NODE_ENV: 'production',
      DATABASE_CA_CERT: 'LINE1\\nLINE2',
    }),
    {
      rejectUnauthorized: true,
      ca: 'LINE1\nLINE2',
    }
  );
});

async function signToken(payload, secret) {
  const { SignJWT } = await import('jose');
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(secret));
}

async function runAllowGuest(payload) {
  const prevSecret = config.authSecret;
  const prevDbUrl = config.databaseUrl;
  config.authSecret = 'test-secret-for-unit-verification-only';
  config.databaseUrl = '';
  try {
    const token = await signToken(payload, config.authSecret);
    const req = { headers: { authorization: `Bearer ${token}` } };
    let nextCalled = false;
    await allowNextAuthGuest(req, {}, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    return req;
  } finally {
    config.authSecret = prevSecret;
    config.databaseUrl = prevDbUrl;
  }
}

test('allowNextAuthGuest demotes unverified or non-allowlisted providers to guest', async () => {
  const unverified = await runAllowGuest({
    sub: 'u1',
    provider: 'google',
    email: 'a@example.com',
    emailVerified: false,
  });
  assert.equal(unverified.isGuest, true);
  assert.equal(unverified.user.id, 'guest');

  const credentials = await runAllowGuest({
    sub: 'u2',
    provider: 'credentials',
    email: 'b@example.com',
    emailVerified: true,
  });
  assert.equal(credentials.isGuest, true);
  assert.equal(credentials.user.id, 'guest');

  const badEmail = await runAllowGuest({
    sub: 'u3',
    provider: 'github',
    email: 'not-an-email',
    emailVerified: true,
  });
  assert.equal(badEmail.isGuest, true);
  assert.equal(badEmail.user.id, 'guest');

  const verified = await runAllowGuest({
    sub: 'u4',
    provider: 'google',
    email: 'verified@example.com',
    emailVerified: true,
  });
  assert.equal(verified.isGuest, false);
  assert.equal(verified.user.email, 'verified@example.com');
  assert.equal(verified.user.provider, 'google');
});

test('institute billing createOrder releases DB transaction before calling Cashfree', async (t) => {
  const envKeys = [
    'INSTITUTE_BILLING_ENABLED',
    'MONETIZATION_CASHFREE_MODE',
    'APP_ENV',
    'MONETIZATION_CASHFREE_APP_ID',
    'MONETIZATION_CASHFREE_SECRET',
    'NEXT_PUBLIC_SITE_URL',
    'RENDER_EXTERNAL_URL',
  ];
  const prevEnv = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]));
  t.after(() => {
    for (const k of envKeys) {
      if (prevEnv[k] === undefined) delete process.env[k];
      else process.env[k] = prevEnv[k];
    }
  });

  process.env.INSTITUTE_BILLING_ENABLED = 'true';
  process.env.MONETIZATION_CASHFREE_MODE = 'sandbox';
  process.env.APP_ENV = 'staging';
  process.env.MONETIZATION_CASHFREE_APP_ID = 'test-app-id';
  process.env.MONETIZATION_CASHFREE_SECRET = 'test-secret';

  const orderId = '11111111-1111-4111-8111-111111111111';
  const instId = '22222222-2222-4222-8222-222222222222';
  const userId = '33333333-3333-4333-8333-333333333333';
  const expiresAt = new Date(Date.now() + 3600_000);

  let activeTx = 0;
  let gatewaySawActiveTx = null;
  let txCount = 0;

  t.mock.method(pay, 'settings', () => ({
    mode: 'sandbox',
    frontend: 'https://exampro.example.com',
    backend: 'https://api.example.com',
  }));

  t.mock.method(f, 'within', async (_user, _slug, _perm, fn) => {
    txCount += 1;
    activeTx += 1;
    const client = {
      query: async (sql) => {
        if (sql.includes('FROM pilot_billing_orders') && sql.includes('FOR SHARE')) {
          return {
            rows: [
              {
                status: 'quoted',
                mode: 'sandbox',
                amount_paise: 12345,
                expires_at: expiresAt,
                checked_at: new Date(),
                plan_code: 'BASIC',
                plan_snapshot: { limits: {} },
              },
            ],
          };
        }
        if (sql.includes('FROM pilot_subscriptions')) return { rows: [] };
        if (sql.includes('FROM pilot_billing_orders') && sql.includes('FOR UPDATE')) {
          return { rows: [{ status: 'quoted', mode: 'sandbox', amount_paise: 12345 }] };
        }
        return { rows: [], rowCount: 1 };
      },
    };
    try {
      return await fn(client, { institute: { id: instId } });
    } finally {
      activeTx -= 1;
    }
  });

  t.mock.method(f, 'audit', async () => {});

  t.mock.method(pay, 'gateway', async (method, path) => {
    assert.equal(method, 'POST');
    assert.equal(path, '/orders');
    gatewaySawActiveTx = activeTx;
    return { order_id: orderId, payment_session_id: 'sess-123' };
  });

  const out = await billing.createOrder(
    { id: userId, email: 'owner@example.com' },
    'demo-inst',
    orderId,
    '9876543210'
  );

  assert.equal(gatewaySawActiveTx, 0, 'Cashfree gateway must not run inside a DB transaction');
  assert.equal(txCount, 2, 'Authorization/state must be validated before and re-verified after Cashfree call');
  assert.equal(out.paymentSessionId, 'sess-123');
  assert.equal(out.amountPaise, 12345);
});

test('database module fails closed without silent mock fallback when Pool init throws', async () => {
  const fs = require('node:fs');
  const source = fs.readFileSync(require.resolve('../src/config/database.js'), 'utf8');
  assert.doesNotMatch(source, /mock active/i);
  assert.doesNotMatch(source, /query:\s*async\s*\(\)\s*=>\s*\(\{\s*rows:\s*\[\]/);

  const prevUrl = process.env.DATABASE_URL;
  try {
    delete process.env.DATABASE_URL;
    await db.end();
    assert.equal(await db.isHealthy(), false);
    await assert.rejects(() => db.query('SELECT 1'), /Database not configured/);
  } finally {
    if (prevUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevUrl;
  }
});

test('root and frontend package configs stay separated for Render, Vercel, and CI', () => {
  const fs = require('node:fs');
  const rootPkg = JSON.parse(fs.readFileSync(require.resolve('../package.json'), 'utf8'));
  const fePkg = JSON.parse(fs.readFileSync(require.resolve('../exam-practice-pro/package.json'), 'utf8'));
  const nextConfig = fs.readFileSync(require.resolve('../exam-practice-pro/next.config.ts'), 'utf8');

  assert.equal(rootPkg.workspaces, undefined, 'Root backend package.json must not declare npm workspaces');
  assert.equal(rootPkg.scripts.start, 'node src/server.js', 'Render npm start must launch the Express API');
  assert.doesNotMatch(rootPkg.scripts.lint, /workspace|eslint/, 'Backend CI lint must not invoke frontend ESLint');
  assert.equal(fs.existsSync(require.resolve('../package-lock.json')), true);
  assert.equal(fs.existsSync(require.resolve('../exam-practice-pro/package-lock.json')), true);

  assert.equal(fePkg.scripts.dev, 'next dev');
  assert.equal(fePkg.scripts.start, 'next start');
  assert.ok(fePkg.dependencies['@vercel/analytics'], '@vercel/analytics must remain installed');
  assert.match(nextConfig, /NEXT_OUTPUT_STANDALONE/);
});
