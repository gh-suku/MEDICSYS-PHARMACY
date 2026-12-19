import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer as createViteServer } from 'vite';

import worker from '../worker/index.js';
import { hashAdminSessionToken, hashPassword, hashSessionToken } from '../worker/lib/crypto.js';
import { ADMIN_SESSION_COOKIE_NAME, SESSION_COOKIE_NAME } from '../worker/lib/http.js';
import { parseVerifyCliArgs } from '../scripts/verify-all-features.mjs';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

function createD1() {
  const sqlite = new DatabaseSync(':memory:');
  for (const rel of [
    'migrations/0001_init.sql',
    'migrations/0002_admin_portal.sql',
    'migrations/0003_security_hardening.sql',
  ]) {
    sqlite.exec(readFileSync(join(PROJECT_ROOT, rel), 'utf8'));
  }
  const wrap = (sql, params = []) => ({
    bind: (...p) => wrap(sql, p),
    first: async (col) => {
      const row = sqlite.prepare(sql).get(...params) ?? null;
      return row ? (col ? row[col] : row) : null;
    },
    all: async () => ({
      success: true,
      results: sqlite.prepare(sql).all(...params),
      meta: { changes: 0 },
    }),
    run: async () => ({
      success: true,
      results: [],
      meta: { changes: sqlite.prepare(sql).run(...params).changes ?? 0 },
    }),
  });
  return {
    sqlite,
    prepare: (sql) => wrap(sql),
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

function createEnv(db, overrides = {}) {
  return {
    DB: db,
    VITE_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    TURNSTILE_SECRET_KEY: 'health-turnstile-secret',
    AUTH_SESSION_SECRET: 'health-hmac-secret-0123456789abcdef',
    MAILJET_API_KEY: 'health-mj-key',
    MAILJET_SECRET_KEY: 'health-mj-secret',
    MAILJET_FROM_EMAIL: 'no-reply@medicsyspharmacy.in',
    SUPABASE_URL: 'https://demo-proj.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_demo_key',
    SUPABASE_SECRET_KEY: 'sb_secret_demo_key',
    RAZORPAY_KEY_ID: 'rzp_test_health_01',
    RAZORPAY_KEY_SECRET: 'rzp_health_sec_01',
    RAZORPAY_WEBHOOK_SECRET: 'whsec_health_01',
    ASSETS: {
      async fetch() {
        return new Response('<!doctype html><html><head><title>Status</title></head><body>ok</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      },
    },
    ...overrides,
  };
}

function withMockedFetch(handler, fn) {
  const orig = globalThis.fetch;
  globalThis.fetch = handler;
  return Promise.resolve().then(fn).finally(() => {
    globalThis.fetch = orig;
  });
}

test('Feature Health 01: GET /api/health/features returns all 12 operational subsystems without secrets or vendor leaks', async () => {
  const db = createD1();
  const env = createEnv(db);

  await withMockedFetch(
    async (url) => {
      const u = String(url);
      if (u.includes('/storage/v1/bucket/medicsys-prescriptions')) {
        return new Response(JSON.stringify({ id: 'medicsys-prescriptions', public: false }), { status: 200 });
      }
      return new Response(JSON.stringify([{ id: '11111111-1111-4111-8111-111111111111' }]), { status: 200 });
    },
    async () => {
      const res = await worker.fetch(new Request('https://medicsyspharmacy.in/api/health/features'), env);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff');
      assert.match(res.headers.get('X-Robots-Tag') || '', /noindex/i);
      const raw = await res.text();
      const json = JSON.parse(raw);

      assert.equal(json.ok, true);
      assert.equal(json.overallStatus, 'operational');
      assert.equal(json.summary.total, 12);
      assert.equal(json.summary.healthy, 12);
      assert.equal(json.features.length, 12);

      // Zero internal vendor names or secrets leaked
      assert.equal(raw.includes(env.RAZORPAY_KEY_SECRET), false);
      assert.equal(raw.includes(env.SUPABASE_SECRET_KEY), false);
      assert.equal(raw.includes(env.MAILJET_SECRET_KEY), false);
      assert.equal(/\b(?:supabase|mailjet|postgres|wrangler|turnstile|d1)\b/i.test(raw), false);
    }
  );
});

test('Feature Health 02: detects public-bucket privacy violation on prescription vault with error status', async () => {
  const db = createD1();
  const env = createEnv(db);

  await withMockedFetch(
    async (url) => {
      if (String(url).includes('/storage/v1/bucket/medicsys-prescriptions')) {
        return new Response(JSON.stringify({ id: 'medicsys-prescriptions', public: true }), { status: 200 });
      }
      return new Response('[]', { status: 200 });
    },
    async () => {
      const res = await worker.fetch(new Request('https://medicsyspharmacy.in/api/health/features'), env);
      assert.equal(res.status, 503);
      const json = await res.json();
      assert.equal(json.overallStatus, 'degraded');
      const rx = json.features.find((f) => f.id === 'prescriptions');
      assert.equal(rx.status, 'error');
    }
  );
});

test('Feature Health 03: rejects non-GET methods (405) and enforces IP rate limit (429)', async () => {
  const db = createD1();
  const env = createEnv(db);

  const postRes = await worker.fetch(
    new Request('https://medicsyspharmacy.in/api/health/features', { method: 'POST' }),
    env
  );
  assert.equal(postRes.status, 405);

  await withMockedFetch(
    async () => new Response('[]', { status: 200 }),
    async () => {
      for (let i = 0; i < 30; i += 1) {
        const r = await worker.fetch(
          new Request('https://medicsyspharmacy.in/api/health/features', {
            headers: { 'CF-Connecting-IP': '198.51.100.77' },
          }),
          env
        );
        assert.equal(r.status === 200 || r.status === 503, true);
      }
      const blocked = await worker.fetch(
        new Request('https://medicsyspharmacy.in/api/health/features', {
          headers: { 'CF-Connecting-IP': '198.51.100.77' },
        }),
        env
      );
      assert.equal(blocked.status, 429);
    }
  );
});

test('Feature Health 04: POST /api/admin/health/deep enforces admin RBAC (401 customer/unauth, 200 admin)', async () => {
  const db = createD1();
  const env = createEnv(db);
  const now = new Date().toISOString();
  const future = new Date(Date.now() + 3600_000).toISOString();
  const pw = await hashPassword('StrongPass!9');

  db.sqlite
    .prepare('INSERT INTO users (id, full_name, email, phone, password_hash, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)')
    .run('u1', 'Customer', 'cust@example.com', '+919876543210', pw, now, now);
  db.sqlite
    .prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run('s1', 'u1', await hashSessionToken('cust-tok', env), future, now, now);

  db.sqlite
    .prepare('INSERT INTO admins (id, full_name, email, password_hash, role, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)')
    .run('a1', 'Raju Kumar', 'admin@medicsyspharmacy.in', pw, 'admin', now, now);
  db.sqlite
    .prepare('INSERT INTO admin_sessions (id, admin_id, token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run('as1', 'a1', await hashAdminSessionToken('adm-tok', env), future, now, now);

  const unauth = await worker.fetch(
    new Request('https://medicsyspharmacy.in/api/admin/health/deep', {
      method: 'POST',
      headers: { Origin: 'https://medicsyspharmacy.in' },
    }),
    env
  );
  assert.equal(unauth.status, 401);

  const custAttempt = await worker.fetch(
    new Request('https://medicsyspharmacy.in/api/admin/health/deep', {
      method: 'POST',
      headers: {
        Origin: 'https://medicsyspharmacy.in',
        Cookie: `${SESSION_COOKIE_NAME}=cust-tok`,
      },
    }),
    env
  );
  assert.equal(custAttempt.status, 401);

  let pingedGateway = false;
  await withMockedFetch(
    async (url) => {
      const u = String(url);
      if (u.startsWith('https://api.razorpay.com/v1/orders?count=1')) {
        pingedGateway = true;
        return new Response(JSON.stringify({ items: [] }), { status: 200 });
      }
      if (u.includes('/storage/v1/bucket/medicsys-prescriptions')) {
        return new Response(JSON.stringify({ id: 'medicsys-prescriptions', public: false }), { status: 200 });
      }
      return new Response('[]', { status: 200 });
    },
    async () => {
      const admRes = await worker.fetch(
        new Request('https://medicsyspharmacy.in/api/admin/health/deep', {
          method: 'POST',
          headers: {
            Origin: 'https://medicsyspharmacy.in',
            Cookie: `${ADMIN_SESSION_COOKIE_NAME}=adm-tok`,
          },
        }),
        env
      );
      assert.equal(admRes.status, 200);
      assert.equal(pingedGateway, true);
      const json = await admRes.json();
      assert.equal(json.summary.healthy, 12);
    }
  );
});

test('Feature Health 05: SystemStatusPage SSR renders themed status UI & verify-all-features CLI args parse cleanly', async () => {
  const parsed = parseVerifyCliArgs(['--url=https://medicsyspharmacy.in/', '--browser']);
  assert.equal(parsed.url, 'https://medicsyspharmacy.in');
  assert.equal(parsed.browser, true);

  const db = createD1();
  const env = createEnv(db);
  const statusPageHtmlRes = await worker.fetch(new Request('https://medicsyspharmacy.in/status'), env);
  assert.equal(statusPageHtmlRes.status, 200);
  assert.match(statusPageHtmlRes.headers.get('X-Robots-Tag') || '', /noindex,\s*nofollow/);

  const vite = await createViteServer({
    root: PROJECT_ROOT,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
  });
  try {
    const { RouterProvider } = await vite.ssrLoadModule('/src/router/RouterContext.jsx');
    const { SystemStatusPage } = await vite.ssrLoadModule('/src/pages/SystemStatusPage.jsx');
    const markup = renderToStaticMarkup(
      React.createElement(RouterProvider, { initialPath: '/status' }, React.createElement(SystemStatusPage))
    );
    assert.match(markup, /Feature Status &amp; Diagnostics/);
    assert.match(markup, /Re-Run All Checks/);
    assert.equal(/\b(?:Supabase|Mailjet|Postgres|wrangler|D1)\b/i.test(markup), false);
  } finally {
    await vite.close();
  }
});
