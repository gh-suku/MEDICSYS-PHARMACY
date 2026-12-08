import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/index.js';
import { hashPassword } from '../worker/lib/crypto.js';

const MIGRATION_0001 = readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8');
const MIGRATION_0002 = readFileSync(
  new URL('../migrations/0002_admin_portal.sql', import.meta.url),
  'utf8'
);

function createTestD1Database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(MIGRATION_0001);
  sqlite.exec(MIGRATION_0002);

  function wrapStatement(sql, boundParams = []) {
    return {
      bind(...params) {
        return wrapStatement(sql, params);
      },
      async first(columnName) {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...boundParams) ?? null;
        if (!row) return null;
        return columnName ? row[columnName] : row;
      },
      async all() {
        const stmt = sqlite.prepare(sql);
        const results = stmt.all(...boundParams);
        return { success: true, results, meta: { changes: 0 } };
      },
      async run() {
        const stmt = sqlite.prepare(sql);
        const info = stmt.run(...boundParams);
        return { success: true, results: [], meta: { changes: info.changes ?? 0 } };
      },
    };
  }

  return {
    sqlite,
    prepare(sql) {
      return wrapStatement(sql);
    },
    async batch(statements) {
      const results = [];
      for (const stmt of statements) {
        results.push(await stmt.run());
      }
      return results;
    },
  };
}

function createTestEnv(db, { includeSecret = true } = {}) {
  return {
    DB: db,
    VITE_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    TURNSTILE_SECRET_KEY: 'test-turnstile-secret',
    AUTH_SESSION_SECRET: 'test-admin-session-secret-0123456789abcdef',
    supabase_url: 'https://demo-project.supabase.co',
    supabase_api: 'sb_publishable_demo_public_key',
    ...(includeSecret ? { SUPABASE_SECRET_KEY: 'sb_secret_demo_secret_key' } : {}),
    ASSETS: {
      async fetch() {
        return new Response('<!doctype html><html><body>SPA</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      },
    },
  };
}

function extractCookiePair(setCookieHeader) {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0];
}

async function seedAdmin(
  db,
  {
    email = 'admin@medicsyspharmacy.in',
    password = 'AdminStrongPassword!99',
    fullName = 'Raju Kumar',
    isActive = 1,
  } = {}
) {
  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO admins (
         id, full_name, email, password_hash, role, is_active, failed_login_attempts, locked_until, last_login_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, 'admin', ?, 0, NULL, NULL, ?, ?)`
    )
    .bind(id, fullName, email, passwordHash, isActive, nowIso, nowIso)
    .run();
  return id;
}

async function callWorker(
  env,
  path,
  { method = 'GET', body, formData, cookie = '', headers: extra = {} } = {}
) {
  const headers = new Headers(extra);
  if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (cookie) {
    headers.set('Cookie', cookie);
  }
  const request = new Request(`https://medicsyspharmacy.in${path}`, {
    method,
    headers,
    body: formData || (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const response = await worker.fetch(request, env);
  const contentType = response.headers.get('Content-Type') || '';
  const data = contentType.includes('application/json') ? await response.json() : await response.text();
  return { response, data, setCookie: response.headers.get('Set-Cookie') };
}

test('Admin URL guard, Turnstile login, customer isolation, lockout, and Supabase bucket/table CRUD', async () => {
  const db = createTestD1Database();
  const env = createTestEnv(db);
  const originalFetch = globalThis.fetch;

  const supabaseCategories = [];
  const supabaseProducts = [];
  const storageObjects = new Map();
  let lastStorageUploadHeaders = null;

  globalThis.fetch = async (url, init = {}) => {
    const target = String(url);
    const method = String(init.method || 'GET').toUpperCase();

    if (target.startsWith('https://challenges.cloudflare.com/turnstile/v0/siteverify')) {
      const parsed = JSON.parse(init.body);
      const valid = parsed.response === 'valid-admin-turnstile';
      return new Response(
        JSON.stringify(
          valid
            ? { success: true, action: 'admin_login', hostname: 'medicsyspharmacy.in' }
            : { success: false, 'error-codes': ['invalid-input-response'] }
        ),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (target.startsWith('https://demo-project.supabase.co/storage/v1/object/medicsys-catalog/')) {
      const objectPath = target.split('/storage/v1/object/medicsys-catalog/')[1];
      const headers = new Headers(init.headers || {});
      lastStorageUploadHeaders = Object.fromEntries(headers.entries());

      // Opaque sb_secret_ keys must be sent in `apikey` and NEVER as Authorization: Bearer
      assert.equal(headers.get('apikey'), 'sb_secret_demo_secret_key');
      assert.equal(headers.has('authorization'), false);

      if (method === 'POST') {
        storageObjects.set(objectPath, {
          contentType: headers.get('content-type'),
          bytes: init.body,
        });
        return new Response(JSON.stringify({ Key: `medicsys-catalog/${objectPath}` }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (method === 'DELETE') {
        storageObjects.delete(objectPath);
        return new Response(JSON.stringify({ message: 'deleted' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    if (target.startsWith('https://demo-project.supabase.co/rest/v1/categories')) {
      if (method === 'GET') {
        const idMatch = target.match(/id=eq\.([^&]+)/);
        const rows = idMatch
          ? supabaseCategories.filter((c) => c.id === decodeURIComponent(idMatch[1]))
          : supabaseCategories;
        return new Response(JSON.stringify(rows), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'POST') {
        const body = JSON.parse(init.body);
        const created = {
          id: '11111111-1111-4111-8111-111111111111',
          ...body,
          created_at: new Date().toISOString(),
        };
        supabaseCategories.push(created);
        return new Response(JSON.stringify([created]), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    if (target.startsWith('https://demo-project.supabase.co/rest/v1/products')) {
      if (method === 'GET') {
        const idMatch = target.match(/id=eq\.([^&]+)/);
        const rows = idMatch
          ? supabaseProducts.filter((p) => p.id === decodeURIComponent(idMatch[1]))
          : supabaseProducts;
        return new Response(JSON.stringify(rows), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'POST') {
        const body = JSON.parse(init.body);
        const created = {
          id: '22222222-2222-4222-8222-222222222222',
          ...body,
          created_at: new Date().toISOString(),
        };
        supabaseProducts.push(created);
        return new Response(JSON.stringify([created]), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'DELETE') {
        const idMatch = target.match(/id=eq\.([^&]+)/);
        if (idMatch) {
          const idx = supabaseProducts.findIndex((p) => p.id === decodeURIComponent(idMatch[1]));
          if (idx >= 0) supabaseProducts.splice(idx, 1);
        }
        return new Response(null, { status: 204 });
      }
    }

    if (target.startsWith('https://demo-project.supabase.co/rest/v1/orders')) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`Unexpected external fetch: ${method} ${target}`);
  };

  try {
    await seedAdmin(db);

    // 1. Unauthenticated access to /admin and /admin/* must redirect to /admin/login with strict headers
    const unauthAdmin = await callWorker(env, '/admin');
    assert.equal(unauthAdmin.response.status, 302);
    assert.equal(unauthAdmin.response.headers.get('Location'), '/admin/login');
    assert.equal(unauthAdmin.response.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive');
    assert.match(unauthAdmin.response.headers.get('Cache-Control') || '', /no-store/);
    assert.equal(unauthAdmin.response.headers.get('X-Frame-Options'), 'DENY');

    const unauthSub = await callWorker(env, '/admin/products');
    assert.equal(unauthSub.response.status, 302);
    assert.equal(unauthSub.response.headers.get('Location'), '/admin/login');

    const unauthLoginPage = await callWorker(env, '/admin/login');
    assert.equal(unauthLoginPage.response.status, 200);

    // 2. Unauthenticated calls to protected /api/admin/* endpoints must return 401
    const unauthOverview = await callWorker(env, '/api/admin/overview');
    assert.equal(unauthOverview.response.status, 401);

    const unauthCat = await callWorker(env, '/api/admin/categories', {
      method: 'POST',
      body: { name: 'Test Cat' },
    });
    assert.equal(unauthCat.response.status, 401);

    const unauthProd = await callWorker(env, '/api/admin/products', {
      method: 'POST',
      body: { name: 'Test Prod', categoryId: '11111111-1111-4111-8111-111111111111', price: 100 },
    });
    assert.equal(unauthProd.response.status, 401);

    // 3. Regular customer session MUST NOT grant admin access
    const fakeCustCookie = 'medicsys_session=some-customer-token';
    const custAdminOverview = await callWorker(env, '/api/admin/overview', {
      cookie: fakeCustCookie,
    });
    assert.equal(custAdminOverview.response.status, 401);

    // 4. Reject missing/invalid Turnstile token & CSRF
    const badTurnstile = await callWorker(env, '/api/admin/login', {
      method: 'POST',
      body: {
        email: 'admin@medicsyspharmacy.in',
        password: 'AdminStrongPassword!99',
        turnstileToken: 'bad-token',
      },
    });
    assert.equal(badTurnstile.response.status, 400);

    const csrfBlocked = await callWorker(env, '/api/admin/login', {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' },
      body: {
        email: 'admin@medicsyspharmacy.in',
        password: 'AdminStrongPassword!99',
        turnstileToken: 'valid-admin-turnstile',
      },
    });
    assert.equal(csrfBlocked.response.status, 403);

    // 5. Brute-force lockout after 5 failed attempts
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const wrong = await callWorker(env, '/api/admin/login', {
        method: 'POST',
        body: {
          email: 'admin@medicsyspharmacy.in',
          password: 'WrongPassword123',
          turnstileToken: 'valid-admin-turnstile',
        },
      });
      assert.equal(wrong.response.status, 401);
    }

    const lockedOut = await callWorker(env, '/api/admin/login', {
      method: 'POST',
      body: {
        email: 'admin@medicsyspharmacy.in',
        password: 'WrongPassword123',
        turnstileToken: 'valid-admin-turnstile',
      },
    });
    assert.equal(lockedOut.response.status, 429);

    await db
      .prepare('UPDATE admins SET failed_login_attempts = 0, locked_until = NULL WHERE email = ?')
      .bind('admin@medicsyspharmacy.in')
      .run();

    // 6. Valid Turnstile + admin credentials succeeds
    const loginOk = await callWorker(env, '/api/admin/login', {
      method: 'POST',
      body: {
        email: 'admin@medicsyspharmacy.in',
        password: 'AdminStrongPassword!99',
        turnstileToken: 'valid-admin-turnstile',
      },
    });
    assert.equal(loginOk.response.status, 200);
    assert.match(loginOk.setCookie || '', /medicsys_admin_session=/);
    const adminCookie = extractCookiePair(loginOk.setCookie);

    // 7. Create category in Supabase
    const createCat = await callWorker(env, '/api/admin/categories', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        name: 'Ayurvedic & Herbal',
        badge: 'Herbal',
        subtitle: 'Traditional immunity formulations',
      },
    });
    assert.equal(createCat.response.status, 201);
    assert.equal(createCat.data.category.slug, 'ayurvedic-herbal');
    assert.equal(supabaseCategories.length, 1);

    // 8. Create product with Name, Price, and Image uploaded to Supabase Storage Bucket
    const prodForm = new FormData();
    prodForm.append('name', 'Medicsys Giloy Immunity');
    prodForm.append('categoryId', createCat.data.category.id);
    prodForm.append('price', '249');
    prodForm.append('mrp', '299');
    prodForm.append('stockCount', '40');
    prodForm.append(
      'imageFile',
      new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'giloy.png', {
        type: 'image/png',
      })
    );

    const createProd = await callWorker(env, '/api/admin/products', {
      method: 'POST',
      cookie: adminCookie,
      formData: prodForm,
    });
    assert.equal(createProd.response.status, 201);
    assert.equal(createProd.data.product.name, 'Medicsys Giloy Immunity');
    assert.equal(createProd.data.product.price, 249);
    assert.match(
      createProd.data.product.imageUrl,
      /^https:\/\/demo-project\.supabase\.co\/storage\/v1\/object\/public\/medicsys-catalog\/products\//
    );
    assert.equal(storageObjects.size, 1);
    assert.ok(lastStorageUploadHeaders);

    // 9. Delete product removes both DB row and Storage bucket object
    const deleteProd = await callWorker(
      env,
      `/api/admin/products/${createProd.data.product.id}`,
      { method: 'DELETE', cookie: adminCookie }
    );
    assert.equal(deleteProd.response.status, 200);
    assert.equal(supabaseProducts.length, 0);
    assert.equal(storageObjects.size, 0);

    // 10. Missing SUPABASE_SECRET_KEY (only publishable key) returns clear 503
    const envReadOnly = createTestEnv(db, { includeSecret: false });
    const noSecretCat = await callWorker(envReadOnly, '/api/admin/categories', {
      method: 'POST',
      cookie: adminCookie,
      body: { name: 'Blocked Without Secret' },
    });
    assert.equal(noSecretCat.response.status, 503);
    assert.match(noSecretCat.data.error, /SUPABASE_SECRET_KEY/);

    // 10b. Publishable key placed in SUPABASE_SECRET_KEY is rejected before hitting Supabase RLS
    const envInvalidSecret = {
      ...envReadOnly,
      SUPABASE_SECRET_KEY: 'sb_publishable_demo_public_key',
    };
    const invalidSecretCat = await callWorker(envInvalidSecret, '/api/admin/categories', {
      method: 'POST',
      cookie: adminCookie,
      body: { name: 'Blocked With Publishable Key' },
    });
    assert.equal(invalidSecretCat.response.status, 503);
    assert.match(invalidSecretCat.data.error, /publishable\/anon key/i);

    const invalidSecretProd = await callWorker(envInvalidSecret, '/api/admin/products', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        name: 'Blocked Product',
        categoryId: '11111111-1111-4111-8111-111111111111',
        price: 100,
        imageUrl: '/images/products/tablets-capsules.svg',
      },
    });
    assert.equal(invalidSecretProd.response.status, 503);
    assert.match(invalidSecretProd.data.error, /publishable\/anon key/i);

    // 11. Logout revokes admin session
    const logout = await callWorker(env, '/api/admin/logout', {
      method: 'POST',
      cookie: adminCookie,
    });
    assert.equal(logout.response.status, 200);
    const afterLogout = await callWorker(env, '/api/admin/overview', { cookie: adminCookie });
    assert.equal(afterLogout.response.status, 401);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
