import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import worker from '../worker/index.js';
import { hashAdminSessionToken, hashPassword, hashSessionToken } from '../worker/lib/crypto.js';
import { ADMIN_SESSION_COOKIE_NAME, SESSION_COOKIE_NAME } from '../worker/lib/http.js';
import {
  deleteImageFromSupabaseBucket,
  extractCatalogObjectPathFromUrl,
  SUPABASE_CATALOG_BUCKET,
} from '../worker/lib/supabase.js';
import {
  ALL_CATEGORY_PRESET_URLS,
  GENERATED_CATEGORY_IMAGE_PRESETS,
} from '../src/data/categoryImagePresets.js';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const MIGRATION_0001 = readFileSync(join(PROJECT_ROOT, 'migrations/0001_init.sql'), 'utf8');
const MIGRATION_0002 = readFileSync(join(PROJECT_ROOT, 'migrations/0002_admin_portal.sql'), 'utf8');

const CAT_A = '11111111-1111-4111-8111-111111111111';
const CAT_B = '22222222-2222-4222-8222-222222222222';
const PROD_A = '33333333-3333-4333-8333-333333333333';
const BASE_URL = 'https://demo-proj.supabase.co';
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const VENDOR_LEAK_REGEX = /\b(?:Supabase|Mailjet|Turnstile|Postgres|wrangler|medicsys-catalog|D1)\b/i;

function createTestD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(MIGRATION_0001);
  sqlite.exec(MIGRATION_0002);
  function wrap(sql, params = []) {
    return {
      bind(...next) {
        return wrap(sql, next);
      },
      async first(col) {
        const row = sqlite.prepare(sql).get(...params) ?? null;
        if (!row) return null;
        return col ? row[col] : row;
      },
      async all() {
        return { success: true, results: sqlite.prepare(sql).all(...params), meta: { changes: 0 } };
      },
      async run() {
        const info = sqlite.prepare(sql).run(...params);
        return { success: true, results: [], meta: { changes: info.changes ?? 0 } };
      },
    };
  }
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
    AUTH_SESSION_SECRET: 'cat-edit-test-session-secret-0123456789',
    VITE_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    TURNSTILE_SECRET_KEY: 'test-turnstile-secret',
    SUPABASE_URL: BASE_URL,
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_demo_public_key',
    SUPABASE_SECRET_KEY: 'sb_secret_demo_secret_key',
    ...overrides,
  };
}

async function seedAdminCookie(db, env) {
  const now = new Date().toISOString();
  const future = new Date(Date.now() + 3600_000).toISOString();
  const pwHash = await hashPassword('StrongAdminPass!1');
  db.sqlite
    .prepare(
      'INSERT INTO admins (id, full_name, email, password_hash, role, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)'
    )
    .run('adm-cat-1', 'Raju Kumar', 'admin@medicsyspharmacy.in', pwHash, 'admin', now, now);
  const raw = 'raw-admin-cat-token';
  const hash = await hashAdminSessionToken(raw, env);
  db.sqlite
    .prepare(
      'INSERT INTO admin_sessions (id, admin_id, token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run('asess-cat-1', 'adm-cat-1', hash, future, now, now);
  return `${ADMIN_SESSION_COOKIE_NAME}=${raw}`;
}

async function seedCustomerCookie(db, env) {
  const now = new Date().toISOString();
  const future = new Date(Date.now() + 3600_000).toISOString();
  const pwHash = await hashPassword('CustomerPass!1');
  db.sqlite
    .prepare(
      'INSERT INTO users (id, full_name, email, phone, password_hash, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)'
    )
    .run('cust-cat-1', 'Customer', 'cust@example.com', '+919876543210', pwHash, now, now);
  const raw = 'raw-cust-cat-token';
  const hash = await hashSessionToken(raw, env);
  db.sqlite
    .prepare(
      'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run('csess-cat-1', 'cust-cat-1', hash, future, now, now);
  return `${SESSION_COOKIE_NAME}=${raw}`;
}

async function callApi(env, path, { method = 'GET', body, formData, cookie = '', origin = 'https://medicsyspharmacy.in' } = {}) {
  const headers = new Headers();
  if (method !== 'GET' && method !== 'HEAD' && origin) headers.set('Origin', origin);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  if (cookie) headers.set('Cookie', cookie);
  const req = new Request(`https://medicsyspharmacy.in${path}`, {
    method,
    headers,
    body: formData || (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const res = await worker.fetch(req, env);
  const json = await res.json().catch(() => null);
  return { res, status: res.status, json };
}

function createMockSupabaseFetch(state) {
  return async (url, init = {}) => {
    const target = String(url);
    const method = String(init.method || 'GET').toUpperCase();

    if (target.startsWith(`${BASE_URL}/storage/v1/object/${SUPABASE_CATALOG_BUCKET}/`)) {
      const encoded = target.slice(`${BASE_URL}/storage/v1/object/${SUPABASE_CATALOG_BUCKET}/`.length);
      const objectPath = encoded.split('/').map(decodeURIComponent).join('/');
      if (method === 'POST') {
        state.storage.add(objectPath);
        state.uploads.push(objectPath);
        return new Response(JSON.stringify({ Key: `${SUPABASE_CATALOG_BUCKET}/${objectPath}` }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'DELETE') {
        state.deletes.push(objectPath);
        const existed = state.storage.delete(objectPath);
        return new Response(JSON.stringify({ message: existed ? 'deleted' : 'missing' }), {
          status: existed ? 200 : 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    const matchRest = target.match(/\/rest\/v1\/([^?]+)(?:\?(.*))?$/);
    if (matchRest) {
      const table = matchRest[1];
      const query = new URLSearchParams(matchRest[2] || '');

      if (table === 'categories') {
        if (method === 'GET') {
          let rows = [...state.categories];
          const idEq = query.get('id');
          if (idEq?.startsWith('eq.')) rows = rows.filter((r) => r.id === idEq.slice(3));
          const pathEq = query.get('image_path');
          if (pathEq?.startsWith('eq.')) rows = rows.filter((r) => r.image_path === pathEq.slice(3));
          const urlEq = query.get('image_url');
          if (urlEq?.startsWith('eq.')) rows = rows.filter((r) => r.image_url === urlEq.slice(3));
          return new Response(JSON.stringify(rows), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (method === 'PATCH') {
          const idEq = query.get('id') || '';
          const id = idEq.replace(/^eq\./, '');
          const patch = JSON.parse(init.body || '{}');
          if (state.failCategoryPatch) {
            return new Response(
              JSON.stringify(state.failCategoryPatch),
              { status: state.failCategoryPatch.status || 409, headers: { 'Content-Type': 'application/json' } }
            );
          }
          const idx = state.categories.findIndex((r) => r.id === id);
          if (idx < 0) return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
          state.categories[idx] = { ...state.categories[idx], ...patch };
          return new Response(JSON.stringify([state.categories[idx]]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (method === 'DELETE') {
          const id = (query.get('id') || '').replace(/^eq\./, '');
          const idx = state.categories.findIndex((r) => r.id === id);
          if (idx >= 0) state.categories.splice(idx, 1);
          return new Response(null, { status: 204 });
        }
      }

      if (table === 'products') {
        let rows = [...state.products];
        const pathEq = query.get('image_path');
        if (pathEq?.startsWith('eq.')) rows = rows.filter((r) => r.image_path === pathEq.slice(3));
        const urlEq = query.get('image_url');
        if (urlEq?.startsWith('eq.')) rows = rows.filter((r) => r.image_url === urlEq.slice(3));
        return new Response(JSON.stringify(rows), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // Optional service tables return empty arrays cleanly
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`Unexpected fetch: ${method} ${target}`);
  };
}

test('Category Helpers 01: extractCatalogObjectPathFromUrl validates origin, bucket, and rejects traversal', () => {
  const validUrl = `${BASE_URL}/storage/v1/object/public/${SUPABASE_CATALOG_BUCKET}/categories/abc-skin.webp?v=1`;
  assert.equal(
    extractCatalogObjectPathFromUrl(validUrl, BASE_URL, SUPABASE_CATALOG_BUCKET),
    'categories/abc-skin.webp'
  );
  assert.equal(
    extractCatalogObjectPathFromUrl(
      `${BASE_URL}/storage/v1/object/public/${SUPABASE_CATALOG_BUCKET}/categories/..%2Fsecret.png`,
      BASE_URL,
      SUPABASE_CATALOG_BUCKET
    ),
    ''
  );
  assert.equal(
    extractCatalogObjectPathFromUrl(
      'https://evil.example/storage/v1/object/public/medicsys-catalog/categories/a.webp',
      BASE_URL,
      SUPABASE_CATALOG_BUCKET
    ),
    ''
  );
  assert.equal(
    extractCatalogObjectPathFromUrl('/images/categories/skin-cleanser.webp', BASE_URL, SUPABASE_CATALOG_BUCKET),
    ''
  );
});

test('Category Helpers 02: deleteImageFromSupabaseBucket handles 200, 404, 500, and unsafe paths', async () => {
  const orig = globalThis.fetch;
  try {
    const skipped = await deleteImageFromSupabaseBucket({
      url: BASE_URL,
      secretKey: 'sb_secret_demo_secret_key',
      objectPath: '../evil.png',
    });
    assert.equal(skipped.ok, false);
    assert.equal(skipped.skipped, true);

    globalThis.fetch = async () => new Response(null, { status: 404 });
    const gone = await deleteImageFromSupabaseBucket({
      url: BASE_URL,
      secretKey: 'sb_secret_demo_secret_key',
      objectPath: 'categories/old.webp',
    });
    assert.equal(gone.ok, true);

    globalThis.fetch = async () => new Response(null, { status: 500 });
    const failed = await deleteImageFromSupabaseBucket({
      url: BASE_URL,
      secretKey: 'sb_secret_demo_secret_key',
      objectPath: 'categories/old.webp',
    });
    assert.equal(failed.ok, false);
  } finally {
    globalThis.fetch = orig;
  }
});

test('Category Update/Delete RBAC 03: unauth, customer cookie, CSRF, invalid UUID, and missing secret are blocked', async () => {
  const db = createTestD1();
  const env = createEnv(db);
  const adminCookie = await seedAdminCookie(db, env);
  const custCookie = await seedCustomerCookie(db, env);

  const unauthPatch = await callApi(env, `/api/admin/categories/${CAT_A}`, {
    method: 'PATCH',
    body: { name: 'Updated' },
  });
  assert.equal(unauthPatch.status, 401);

  const custPatch = await callApi(env, `/api/admin/categories/${CAT_A}`, {
    method: 'PATCH',
    cookie: custCookie,
    body: { name: 'Updated' },
  });
  assert.equal(custPatch.status, 401);

  const custDelImg = await callApi(env, `/api/admin/categories/${CAT_A}/image`, {
    method: 'DELETE',
    cookie: custCookie,
  });
  assert.equal(custDelImg.status, 401);

  const csrfPatch = await callApi(env, `/api/admin/categories/${CAT_A}`, {
    method: 'PATCH',
    cookie: adminCookie,
    origin: 'https://attacker.example',
    body: { name: 'Updated' },
  });
  assert.equal(csrfPatch.status, 403);

  const badId = await callApi(env, '/api/admin/categories/not-a-uuid', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { name: 'Updated' },
  });
  assert.equal(badId.status, 400);

  const badImgId = await callApi(env, '/api/admin/categories/not-a-uuid/image', {
    method: 'DELETE',
    cookie: adminCookie,
  });
  assert.equal(badImgId.status, 400);

  const envNoSecret = createEnv(db, { SUPABASE_SECRET_KEY: '' });
  const noSec = await callApi(envNoSecret, `/api/admin/categories/${CAT_A}`, {
    method: 'PATCH',
    cookie: adminCookie,
    body: { name: 'Updated' },
  });
  assert.equal(noSec.status, 503);
});

test('Category Update 04: replacing image deletes unused previous object, preserves image on text-only edits, and switches to preset cleanly', async () => {
  const db = createTestD1();
  const env = createEnv(db);
  const adminCookie = await seedAdminCookie(db, env);
  const oldPath = 'categories/old-skin-cleanser.webp';
  const oldUrl = `${BASE_URL}/storage/v1/object/public/${SUPABASE_CATALOG_BUCKET}/${oldPath}`;

  const state = {
    categories: [
      {
        id: CAT_A,
        name: 'Skin Cleanser',
        slug: 'skin-cleanser',
        badge: 'Essential Care',
        subtitle: 'Gentle cleanser',
        description: '',
        image_url: oldUrl,
        image_path: oldPath,
        display_order: 10,
        is_active: true,
        created_at: new Date().toISOString(),
      },
    ],
    products: [],
    storage: new Set([oldPath]),
    uploads: [],
    deletes: [],
    failCategoryPatch: null,
  };

  const orig = globalThis.fetch;
  globalThis.fetch = createMockSupabaseFetch(state);
  try {
    // 1. Metadata-only edit keeps the existing uploaded image intact
    const textOnly = await callApi(env, `/api/admin/categories/${CAT_A}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { badge: 'Derma Care', subtitle: 'Updated tagline', displayOrder: 5, isActive: false },
    });
    assert.equal(textOnly.status, 200);
    assert.equal(textOnly.json.category.badge, 'Derma Care');
    assert.equal(textOnly.json.category.isActive, false);
    assert.equal(textOnly.json.category.imagePath, oldPath);
    assert.equal(state.storage.has(oldPath), true);
    assert.equal(state.deletes.length, 0);

    // 2. Upload replacement image -> old unused image deleted
    const form = new FormData();
    form.append('name', 'Skin Cleanser');
    form.append('imageFile', new File([PNG_BYTES], 'new-cleanser.png', { type: 'image/png' }));
    const replaced = await callApi(env, `/api/admin/categories/${CAT_A}`, {
      method: 'PATCH',
      cookie: adminCookie,
      formData: form,
    });
    assert.equal(replaced.status, 200);
    assert.equal(replaced.json.previousImageDeleted, true);
    assert.equal(replaced.json.imageCleanupStatus, 'deleted');
    const secondPath = replaced.json.category.imagePath;
    assert.ok(secondPath && secondPath !== oldPath);
    assert.equal(state.storage.has(oldPath), false);
    assert.equal(state.storage.has(secondPath), true);

    // 3. Switch to 3D preset -> second uploaded image deleted
    const presetSwitch = await callApi(env, `/api/admin/categories/${CAT_A}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { imageUrl: '/images/categories/skin-cleanser.webp' },
    });
    assert.equal(presetSwitch.status, 200);
    assert.equal(presetSwitch.json.category.imageUrl, '/images/categories/skin-cleanser.webp');
    assert.equal(presetSwitch.json.category.imagePath, '');
    assert.equal(presetSwitch.json.previousImageDeleted, true);
    assert.equal(state.storage.has(secondPath), false);

    // 4. Validation rejects invalid name, slug, unsafe imageUrl, and empty patch
    const badName = await callApi(env, `/api/admin/categories/${CAT_A}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { name: 'A' },
    });
    assert.equal(badName.status, 400);
    assert.equal(VENDOR_LEAK_REGEX.test(badName.json.error || ''), false);

    const badImg = await callApi(env, `/api/admin/categories/${CAT_A}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { imageUrl: 'javascript:alert(1)' },
    });
    assert.equal(badImg.status, 400);
  } finally {
    globalThis.fetch = orig;
  }
});

test('Category Cleanup Safety 05: shared image is NOT deleted when referenced by another row; DB error rolls back new upload', async () => {
  const db = createTestD1();
  const env = createEnv(db);
  const adminCookie = await seedAdminCookie(db, env);
  const sharedPath = 'categories/shared-icon.webp';
  const sharedUrl = `${BASE_URL}/storage/v1/object/public/${SUPABASE_CATALOG_BUCKET}/${sharedPath}`;

  const state = {
    categories: [
      {
        id: CAT_A,
        name: 'Cat A',
        slug: 'cat-a',
        badge: 'Care',
        subtitle: '',
        description: '',
        image_url: sharedUrl,
        image_path: sharedPath,
        display_order: 1,
        is_active: true,
        created_at: new Date().toISOString(),
      },
      {
        id: CAT_B,
        name: 'Cat B',
        slug: 'cat-b',
        badge: 'Care',
        subtitle: '',
        description: '',
        image_url: sharedUrl,
        image_path: '', // Legacy row referencing via image_url only
        display_order: 2,
        is_active: true,
        created_at: new Date().toISOString(),
      },
    ],
    products: [],
    storage: new Set([sharedPath]),
    uploads: [],
    deletes: [],
    failCategoryPatch: null,
  };

  const orig = globalThis.fetch;
  globalThis.fetch = createMockSupabaseFetch(state);
  try {
    // 1. Delete image on Cat A -> DB updated, storage KEPT because Cat B still uses its URL
    const delImgShared = await callApi(env, `/api/admin/categories/${CAT_A}/image`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    assert.equal(delImgShared.status, 200);
    assert.equal(delImgShared.json.category.imagePath, '');
    assert.equal(delImgShared.json.category.imageUrl, '/images/products/tablets-capsules.svg');
    assert.equal(delImgShared.json.previousImageDeleted, false);
    assert.equal(delImgShared.json.imageCleanupStatus, 'still_in_use');
    assert.equal(state.storage.has(sharedPath), true);

    // 2. Also test product reference protecting delete on Cat B
    state.products.push({
      id: PROD_A,
      category_id: CAT_B,
      image_path: sharedPath,
      image_url: sharedUrl,
    });
    const delCatB = await callApi(env, `/api/admin/categories/${CAT_B}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    assert.equal(delCatB.status, 200);
    assert.equal(delCatB.json.previousImageDeleted, false);
    assert.equal(delCatB.json.imageCleanupStatus, 'still_in_use');
    assert.equal(state.storage.has(sharedPath), true);

    // 3. Re-add Cat B with unique image, force DB 409 on PATCH -> new upload rolled back, old kept
    const uniquePath = 'categories/unique-b.webp';
    state.categories.push({
      id: CAT_B,
      name: 'Cat B',
      slug: 'cat-b',
      badge: 'Care',
      subtitle: '',
      description: '',
      image_url: `${BASE_URL}/storage/v1/object/public/${SUPABASE_CATALOG_BUCKET}/${uniquePath}`,
      image_path: uniquePath,
      display_order: 2,
      is_active: true,
      created_at: new Date().toISOString(),
    });
    state.storage.add(uniquePath);
    state.failCategoryPatch = { status: 409, code: '23505', message: 'duplicate key value' };

    const failForm = new FormData();
    failForm.append('slug', 'cat-a');
    failForm.append('imageFile', new File([PNG_BYTES], 'rollback.png', { type: 'image/png' }));
    const failRes = await callApi(env, `/api/admin/categories/${CAT_B}`, {
      method: 'PATCH',
      cookie: adminCookie,
      formData: failForm,
    });
    assert.equal(failRes.status, 409);
    assert.equal(VENDOR_LEAK_REGEX.test(failRes.json.error || ''), false);
    assert.equal(state.storage.has(uniquePath), true);
    const uploadedRollbackPath = state.uploads[state.uploads.length - 1];
    assert.equal(state.storage.has(uploadedRollbackPath), false);

    // 4. Now allow DB patch and delete unused image via DELETE /image endpoint
    state.failCategoryPatch = null;
    state.products = [];
    const delImgOk = await callApi(env, `/api/admin/categories/${CAT_B}/image`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    assert.equal(delImgOk.status, 200);
    assert.equal(delImgOk.json.previousImageDeleted, true);
    assert.equal(delImgOk.json.imageCleanupStatus, 'deleted');
    assert.equal(state.storage.has(uniquePath), false);
  } finally {
    globalThis.fetch = orig;
  }
});

test('Category Image Presets 06: generated category artwork assets exist and are optimized WebP files', () => {
  assert.equal(GENERATED_CATEGORY_IMAGE_PRESETS.length, 13);
  const uniqueUrls = new Set(GENERATED_CATEGORY_IMAGE_PRESETS.map((p) => p.url));
  assert.equal(uniqueUrls.size, 13);

  for (const preset of GENERATED_CATEGORY_IMAGE_PRESETS) {
    assert.ok(ALL_CATEGORY_PRESET_URLS.has(preset.url));
    assert.match(preset.url, /^\/images\/categories\/[a-z0-9-]+\.webp$/);
    const absPath = join(PROJECT_ROOT, 'public', preset.url.replace(/^\/+/, ''));
    assert.equal(existsSync(absPath), true, `Missing generated category image: ${preset.url}`);
    const size = statSync(absPath).size;
    assert.ok(size > 1000 && size < 300 * 1024, `Unexpected image size (${size} bytes) for ${preset.url}`);
  }
});
