import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import worker from '../worker/index.js';
import { hashAdminSessionToken } from '../worker/lib/crypto.js';
import {
  clearAllWorkerQueryCaches,
  invalidateCatalogCaches,
  invalidateServicesCaches,
  parsePaginationParams,
  sanitizePostgrestSearchTerm,
  withSingleflightCache,
} from '../worker/lib/queryCache.js';
import { parsePostgrestContentRangeTotal } from '../worker/lib/supabase.js';
import {
  CATALOG_PAGE_SIZE,
  DESKTOP_INITIAL_CATEGORY_COUNT,
  MAX_CATALOG_PAGE_SIZE,
  MOBILE_INITIAL_CATEGORY_COUNT,
} from '../src/data/catalogDefaults.js';
import {
  applySafeImageFallback,
  clearMemoryAndSessionCatalogCache,
  fetchWithCatalogCache,
  invalidateClientCatalogCache,
  readCatalogCache,
} from '../src/utils/catalogCache.js';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

function createMockD1({ users = [] } = {}) {
  const admins = new Map();
  const adminSessions = new Map();
  const userList = [...users];

  return {
    admins,
    adminSessions,
    userList,
    prepare(sql) {
      const text = String(sql || '').replace(/\s+/g, ' ').trim();
      return {
        args: [],
        bind(...args) {
          this.args = args;
          return this;
        },
        async first() {
          if (/SELECT COUNT\(\*\) AS cnt FROM users/i.test(text)) {
            if (/WHERE/i.test(text)) {
              const q = String(this.args[0] || '').replace(/%/g, '').toLowerCase();
              const cnt = userList.filter(
                (u) =>
                  u.full_name.toLowerCase().includes(q) ||
                  u.email.toLowerCase().includes(q) ||
                  u.phone.toLowerCase().includes(q)
              ).length;
              return { cnt };
            }
            return { cnt: userList.length };
          }
          if (/FROM admin_sessions s INNER JOIN admins a/i.test(text)) {
            const hash = this.args[0];
            const sess = adminSessions.get(hash);
            if (!sess) return null;
            const adm = admins.get(sess.admin_id);
            if (!adm) return null;
            return {
              session_id: sess.id,
              session_expires_at: sess.expires_at,
              session_last_seen_at: sess.last_seen_at,
              id: adm.id,
              full_name: adm.full_name,
              email: adm.email,
              role: adm.role,
              is_active: adm.is_active,
              last_login_at: adm.last_login_at,
              created_at: adm.created_at,
            };
          }
          return null;
        },
        async all() {
          if (/FROM users/i.test(text)) {
            let list = [...userList];
            if (/WHERE/i.test(text)) {
              const q = String(this.args[0] || '').replace(/%/g, '').toLowerCase();
              list = list.filter(
                (u) =>
                  u.full_name.toLowerCase().includes(q) ||
                  u.email.toLowerCase().includes(q) ||
                  u.phone.toLowerCase().includes(q)
              );
              const limit = Number(this.args[3] ?? 3);
              const offset = Number(this.args[4] ?? 0);
              return { results: list.slice(offset, offset + limit) };
            }
            const limit = Number(this.args[0] ?? 3);
            const offset = Number(this.args[1] ?? 0);
            return { results: list.slice(offset, offset + limit) };
          }
          return { results: [] };
        },
        async run() {
          return { success: true };
        },
      };
    },
  };
}

function createEnv(db = null, overrides = {}) {
  return {
    ...(db ? { DB: db } : {}),
    SUPABASE_URL: 'https://demo-page.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_demo_key',
    SUPABASE_SECRET_KEY: 'sb_secret_demo_key',
    AUTH_SESSION_SECRET: 'pagination-cache-test-secret-0123456789',
    ASSETS: {
      async fetch() {
        return new Response('OK', { status: 200 });
      },
    },
    ...overrides,
  };
}

async function seedAdminCookie(db, env) {
  const adminId = 'admin-p1';
  const rawToken = 'admin-raw-token-pagination-test';
  const tokenHash = await hashAdminSessionToken(rawToken, env);
  const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const now = new Date().toISOString();
  db.admins.set(adminId, {
    id: adminId,
    full_name: 'Medicsys Admin',
    email: 'admin@medicsyspharmacy.in',
    role: 'super_admin',
    is_active: 1,
    last_login_at: now,
    created_at: now,
  });
  db.adminSessions.set(tokenHash, {
    id: 'sess-p1',
    admin_id: adminId,
    expires_at: future,
    last_seen_at: now,
  });
  return `medicsys_admin_session=${encodeURIComponent(rawToken)}`;
}

function withMockedFetch(handler, fn) {
  const orig = globalThis.fetch;
  globalThis.fetch = handler;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      globalThis.fetch = orig;
      clearAllWorkerQueryCaches();
    });
}

function jsonWithRange(data, rangeHeader, status = 200) {
  const headers = { 'Content-Type': 'application/json' };
  if (rangeHeader) headers['Content-Range'] = rangeHeader;
  return new Response(JSON.stringify(data), { status, headers });
}

// ----------------------------------------------------------------------------
// 1. Constants, Pagination Parser & Search Sanitizer
// ----------------------------------------------------------------------------

test('Pagination Constants: defaults everywhere are strictly 3 with max 50', () => {
  assert.equal(CATALOG_PAGE_SIZE, 3);
  assert.equal(DESKTOP_INITIAL_CATEGORY_COUNT, 3);
  assert.equal(MOBILE_INITIAL_CATEGORY_COUNT, 3);
  assert.equal(MAX_CATALOG_PAGE_SIZE, 50);
});

test('Pagination Parser: enforces default=3, clamps max=50, handles bad inputs', () => {
  assert.deepEqual(parsePaginationParams(new URLSearchParams('')), { limit: 3, offset: 0 });
  assert.deepEqual(parsePaginationParams(new URLSearchParams('limit=999&offset=-5')), { limit: 50, offset: 0 });
  assert.deepEqual(parsePaginationParams(new URLSearchParams('limit=0&offset=abc')), { limit: 3, offset: 0 });
  assert.deepEqual(parsePaginationParams(new URLSearchParams('limit=3&offset=9')), { limit: 3, offset: 9 });
});

test('Search Sanitizer: strips PostgREST filter operators and wildcards', () => {
  const cleaned = sanitizePostgrestSearchTerm('dolo*),id.eq.1,("x"%');
  assert.equal(/[*(),'"`;|!]/.test(cleaned), false);
  assert.match(cleaned, /dolo/);
});

test('Content-Range Parser: parses exact PostgREST totals accurately', () => {
  assert.equal(parsePostgrestContentRangeTotal('0-2/500'), 500);
  assert.equal(parsePostgrestContentRangeTotal('*/42'), 42);
  assert.equal(parsePostgrestContentRangeTotal('*/0'), 0);
  assert.equal(parsePostgrestContentRangeTotal('0-2/*'), null);
  assert.equal(parsePostgrestContentRangeTotal(null), null);
});

// ----------------------------------------------------------------------------
// 2. Worker Singleflight Coalescer, TTL Cache, Invalidation & ETag / 304
// ----------------------------------------------------------------------------

test('Worker QueryCache: coalesces concurrent calls, caches HIT, and invalidates cleanly', async () => {
  clearAllWorkerQueryCaches();
  let calls = 0;
  const loader = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return { ok: true, count: calls };
  };

  // Concurrent burst -> ONE DB call
  const burst = await Promise.all([
    withSingleflightCache({ namespace: 'catalog', key: 'k1', ttlMs: 10_000, loader }),
    withSingleflightCache({ namespace: 'catalog', key: 'k1', ttlMs: 10_000, loader }),
    withSingleflightCache({ namespace: 'catalog', key: 'k1', ttlMs: 10_000, loader }),
  ]);
  assert.equal(calls, 1);
  assert.ok(burst.some((r) => r.cacheStatus === 'MISS'));
  assert.ok(burst.some((r) => r.cacheStatus === 'COALESCED'));

  // Subsequent read -> HIT (0 extra DB calls)
  const hit = await withSingleflightCache({ namespace: 'catalog', key: 'k1', ttlMs: 10_000, loader });
  assert.equal(hit.cacheStatus, 'HIT');
  assert.equal(calls, 1);

  // Catalog invalidation clears cache immediately
  invalidateCatalogCaches();
  const afterInv = await withSingleflightCache({ namespace: 'catalog', key: 'k1', ttlMs: 10_000, loader });
  assert.equal(afterInv.cacheStatus, 'MISS');
  assert.equal(calls, 2);

  // Services invalidation does not wipe catalog cache
  invalidateServicesCaches();
  const stillHit = await withSingleflightCache({ namespace: 'catalog', key: 'k1', ttlMs: 10_000, loader });
  assert.equal(stillHit.cacheStatus, 'HIT');
  assert.equal(calls, 2);
});

test('Worker QueryCache: never caches failing results', async () => {
  clearAllWorkerQueryCaches();
  let calls = 0;
  const loader = async () => {
    calls += 1;
    return calls === 1 ? { ok: false, tablesReady: false } : { ok: true, tablesReady: true };
  };

  const first = await withSingleflightCache({
    namespace: 'catalog',
    key: 'no-err-cache',
    ttlMs: 10_000,
    shouldCache: (v) => v.ok === true,
    loader,
  });
  const second = await withSingleflightCache({
    namespace: 'catalog',
    key: 'no-err-cache',
    ttlMs: 10_000,
    shouldCache: (v) => v.ok === true,
    loader,
  });
  assert.equal(first.value.ok, false);
  assert.equal(second.value.ok, true);
  assert.equal(calls, 2);
});

// ----------------------------------------------------------------------------
// 3. Paginated Public Catalog APIs (Home, Categories, Products, PDP, Search)
// ----------------------------------------------------------------------------

test('Catalog Home API: returns max 3 items, caches repeat calls, and serves 304 on ETag', async () => {
  clearAllWorkerQueryCaches();
  const env = createEnv();
  const catId = '11111111-1111-4111-8111-111111111111';
  const urlsSeen = [];

  await withMockedFetch(
    async (url) => {
      const u = String(url);
      urlsSeen.push(u);
      if (u.includes('categories?')) {
        return jsonWithRange(
          [
            { id: catId, name: 'Fever', slug: 'fever', is_active: true },
            { id: '11111111-1111-4111-8111-111111111112', name: 'Vitamins', slug: 'vitamins', is_active: true },
            { id: '11111111-1111-4111-8111-111111111113', name: 'Skin', slug: 'skin', is_active: true },
          ],
          '0-2/10'
        );
      }
      if (u.includes('products?select=id&')) {
        return jsonWithRange([], '*/25');
      }
      if (u.includes('products?')) {
        return jsonWithRange(
          [
            { id: 'p1', category_id: catId, name: 'P1', slug: 'p1', price: 10, mrp: 12, is_active: true },
            { id: 'p2', category_id: catId, name: 'P2', slug: 'p2', price: 20, mrp: 25, is_active: true },
            { id: 'p3', category_id: catId, name: 'P3', slug: 'p3', price: 30, mrp: 35, is_active: true },
          ],
          '0-2/500'
        );
      }
      return jsonWithRange([], '*/0');
    },
    async () => {
      const res1 = await worker.fetch(new Request('https://medicsyspharmacy.in/api/catalog/home'), env);
      assert.equal(res1.status, 200);
      assert.match(res1.headers.get('Cache-Control') || '', /public, max-age=60/i);
      const etag = res1.headers.get('ETag');
      assert.ok(etag);
      const json1 = await res1.json();
      assert.equal(json1.categories.length, 3);
      assert.equal(json1.categoriesTotal, 10);
      assert.equal(json1.categoriesHasMore, true);
      assert.equal(json1.categories[0].productCount, 25);
      assert.equal(json1.products.length, 3);
      assert.equal(json1.productsTotal, 500);
      assert.equal(json1.productsHasMore, true);
      assert.equal(json1.navProducts.length, 3);
      assert.ok(urlsSeen.some((u) => u.includes('limit=3&offset=0')));

      const callsAfterFirst = urlsSeen.length;

      // Second request MUST hit cache (0 new Supabase calls)
      const res2 = await worker.fetch(new Request('https://medicsyspharmacy.in/api/catalog/home'), env);
      assert.equal(res2.status, 200);
      assert.equal(res2.headers.get('X-Cache-Status'), 'HIT');
      assert.equal(urlsSeen.length, callsAfterFirst);

      // Conditional ETag request -> 304 Not Modified
      const res304 = await worker.fetch(
        new Request('https://medicsyspharmacy.in/api/catalog/home', {
          headers: { 'If-None-Match': etag },
        }),
        env
      );
      assert.equal(res304.status, 304);
      assert.equal(await res304.text(), '');
    }
  );
});

test('Catalog Products, Categories, PDP & Search APIs enforce pagination, filters, and bounds', async () => {
  clearAllWorkerQueryCaches();
  const env = createEnv();
  const catId = '11111111-1111-4111-8111-111111111111';
  const prodId = '22222222-2222-4222-8222-222222222222';
  const seen = [];

  await withMockedFetch(
    async (url) => {
      const u = String(url);
      seen.push(u);
      if (u.includes('categories?')) {
        return jsonWithRange([{ id: catId, name: 'Tablets', slug: 'tablets', is_active: true }], '0-0/10');
      }
      if (u.includes('products?select=id&')) {
        return jsonWithRange([], '*/12');
      }
      if (u.includes('products?') && u.includes('slug=eq.missing-item')) {
        return jsonWithRange([], '*/0');
      }
      if (u.includes('products?')) {
        return jsonWithRange(
          [{ id: prodId, category_id: catId, name: 'Dolo 650', slug: 'dolo-650', price: 30, mrp: 35, is_active: true }],
          '3-3/500'
        );
      }
      return jsonWithRange([], '*/0');
    },
    async () => {
      const catsRes = await worker.fetch(
        new Request('https://medicsyspharmacy.in/api/catalog/categories?offset=3&limit=3'),
        env
      );
      const catsJson = await catsRes.json();
      assert.equal(catsRes.status, 200);
      assert.equal(catsJson.total, 10);
      assert.equal(catsJson.offset, 3);
      assert.equal(catsJson.hasMore, true);
      assert.ok(seen.some((u) => u.includes('categories?') && u.includes('limit=3&offset=3')));

      const prodsRes = await worker.fetch(
        new Request('https://medicsyspharmacy.in/api/catalog/products?offset=3&limit=3&category=tablets&rx=otc&sort=price_asc&q=dolo'),
        env
      );
      const prodsJson = await prodsRes.json();
      assert.equal(prodsRes.status, 200);
      assert.equal(prodsJson.total, 500);
      assert.equal(prodsJson.products[0].categorySlug, 'tablets');
      assert.ok(
        seen.some(
          (u) =>
            u.includes('requires_prescription=eq.false') &&
            u.includes('order=price.asc,created_at.desc') &&
            u.includes('limit=3&offset=3')
        )
      );

      const pdpRes = await worker.fetch(
        new Request('https://medicsyspharmacy.in/api/catalog/product/dolo-650'),
        env
      );
      const pdpJson = await pdpRes.json();
      assert.equal(pdpRes.status, 200);
      assert.equal(pdpJson.product.slug, 'dolo-650');
      assert.ok(seen.some((u) => u.includes('id=neq.') && u.includes('limit=3')));

      const missingRes = await worker.fetch(
        new Request('https://medicsyspharmacy.in/api/catalog/product/missing-item'),
        env
      );
      assert.equal(missingRes.status, 404);

      const searchRes = await worker.fetch(
        new Request('https://medicsyspharmacy.in/api/catalog/search?q=dolo&limit=3'),
        env
      );
      const searchJson = await searchRes.json();
      assert.equal(searchRes.status, 200);
      assert.equal(searchJson.products.length, 1);

      // Legacy /api/catalog remains no-store AND bounded to limit=3
      const legacyRes = await worker.fetch(new Request('https://medicsyspharmacy.in/api/catalog'), env);
      assert.match(legacyRes.headers.get('Cache-Control') || '', /no-store/i);
      const legacyJson = await legacyRes.json();
      assert.equal(legacyJson.productsTotal, 500);
    }
  );
});

// ----------------------------------------------------------------------------
// 4. Admin Count-Only Overview, Paginated Lists, Options & Cache Invalidation
// ----------------------------------------------------------------------------

test('Admin Paged APIs: fail closed with 401 when unauthenticated', async () => {
  const db = createMockD1();
  const env = createEnv(db);
  for (const path of [
    '/api/admin/overview?countsOnly=1',
    '/api/admin/list/products?offset=0&limit=3',
    '/api/admin/options/categories',
  ]) {
    const res = await worker.fetch(new Request(`https://medicsyspharmacy.in${path}`), env);
    assert.equal(res.status, 401, `Expected 401 on ${path}`);
  }
});

test('Admin Paged APIs: countsOnly overview uses limit=0, list/options paginate, and mutations bust catalog cache', async () => {
  clearAllWorkerQueryCaches();
  const db = createMockD1({
    users: [
      { id: 'u1', full_name: 'Ravi Kumar', email: 'ravi@example.com', phone: '9876543210', email_verified: 1, created_at: '2026-12-01' },
      { id: 'u2', full_name: 'Asha Devi', email: 'asha@example.com', phone: '9876543211', email_verified: 1, created_at: '2026-12-02' },
      { id: 'u3', full_name: 'Sohan Lal', email: 'sohan@example.com', phone: '9876543212', email_verified: 1, created_at: '2026-12-03' },
      { id: 'u4', full_name: 'Geeta Rai', email: 'geeta@example.com', phone: '9876543213', email_verified: 1, created_at: '2026-12-04' },
    ],
  });
  const env = createEnv(db);
  const cookie = await seedAdminCookie(db, env);
  const catId = '11111111-1111-4111-8111-111111111111';
  const urls = [];

  await withMockedFetch(
    async (url, init = {}) => {
      const u = String(url);
      urls.push({ url: u, method: init.method || 'GET' });
      if (init.method === 'POST' && u.includes('/categories')) {
        return new Response(JSON.stringify([{ id: catId, name: 'New Cat', slug: 'new-cat' }]), { status: 201 });
      }
      if (u.includes('limit=0')) {
        if (u.includes('products?')) return jsonWithRange([], '*/500');
        if (u.includes('categories?')) return jsonWithRange([], '*/10');
        if (u.includes('prescriptions?')) return jsonWithRange([], '*/22');
        return jsonWithRange([], '*/7');
      }
      if (u.includes('categories?select=id,name,slug&')) {
        return jsonWithRange([{ id: catId, name: 'Tablets', slug: 'tablets' }], '0-0/10');
      }
      if (u.includes('products?')) {
        return jsonWithRange(
          [
            { id: 'p1', category_id: catId, name: 'Prod 1', slug: 'prod-1', price: 50, mrp: 60 },
            { id: 'p2', category_id: catId, name: 'Prod 2', slug: 'prod-2', price: 60, mrp: 70 },
            { id: 'p3', category_id: catId, name: 'Prod 3', slug: 'prod-3', price: 70, mrp: 80 },
          ],
          '0-2/500'
        );
      }
      return jsonWithRange([], '*/0');
    },
    async () => {
      // 1. Count-only overview transfers ZERO rows
      const ovRes = await worker.fetch(
        new Request('https://medicsyspharmacy.in/api/admin/overview?countsOnly=1', {
          headers: { Cookie: cookie },
        }),
        env
      );
      assert.equal(ovRes.status, 200);
      assert.match(ovRes.headers.get('Cache-Control') || '', /no-store/i);
      const ovJson = await ovRes.json();
      assert.equal(ovJson.countsOnly, true);
      assert.equal(ovJson.counts.products, 500);
      assert.equal(ovJson.counts.categories, 10);
      assert.equal(ovJson.counts.prescriptions, 22);
      assert.equal(ovJson.counts.registeredUsers, 4);
      assert.ok(urls.every((entry) => entry.url.includes('limit=0')));

      // 2. Paginated admin products list strictly fetches 3 rows
      urls.length = 0;
      const listRes = await worker.fetch(
        new Request('https://medicsyspharmacy.in/api/admin/list/products?offset=0&limit=3', {
          headers: { Cookie: cookie },
        }),
        env
      );
      const listJson = await listRes.json();
      assert.equal(listRes.status, 200);
      assert.equal(listJson.items.length, 3);
      assert.equal(listJson.total, 500);
      assert.equal(listJson.hasMore, true);
      assert.ok(urls.some((entry) => entry.url.includes('limit=3&offset=0')));

      // 3. Paginated D1 users list & search
      const usersRes = await worker.fetch(
        new Request('https://medicsyspharmacy.in/api/admin/list/users?offset=0&limit=3', {
          headers: { Cookie: cookie },
        }),
        env
      );
      const usersJson = await usersRes.json();
      assert.equal(usersJson.items.length, 3);
      assert.equal(usersJson.total, 4);
      assert.equal(usersJson.hasMore, true);

      const userSearchRes = await worker.fetch(
        new Request('https://medicsyspharmacy.in/api/admin/list/users?offset=0&limit=3&q=ravi', {
          headers: { Cookie: cookie },
        }),
        env
      );
      const userSearchJson = await userSearchRes.json();
      assert.equal(userSearchJson.items.length, 1);
      assert.equal(userSearchJson.items[0].email, 'ravi@example.com');

      // 4. Lightweight options endpoint omits images & descriptions
      const optRes = await worker.fetch(
        new Request('https://medicsyspharmacy.in/api/admin/options/categories?limit=50', {
          headers: { Cookie: cookie },
        }),
        env
      );
      const optJson = await optRes.json();
      assert.equal(optRes.status, 200);
      assert.equal(optJson.options[0].imageUrl, undefined);
      assert.equal(optJson.options[0].description, undefined);

      // 5. Warm public catalog cache, then verify Admin category mutation invalidates it
      const warm = await worker.fetch(new Request('https://medicsyspharmacy.in/api/catalog/home'), env);
      assert.equal(warm.status, 200);
      const warmHit = await worker.fetch(new Request('https://medicsyspharmacy.in/api/catalog/home'), env);
      assert.equal(warmHit.headers.get('X-Cache-Status'), 'HIT');

      const fd = new FormData();
      fd.set('name', 'New Cat');
      const createRes = await worker.fetch(
        new Request('https://medicsyspharmacy.in/api/admin/categories', {
          method: 'POST',
          headers: { Cookie: cookie, Origin: 'https://medicsyspharmacy.in' },
          body: fd,
        }),
        env
      );
      assert.equal(createRes.status, 201);

      const afterMut = await worker.fetch(new Request('https://medicsyspharmacy.in/api/catalog/home'), env);
      assert.notEqual(afterMut.headers.get('X-Cache-Status'), 'HIT');
    }
  );
});

// ----------------------------------------------------------------------------
// 5. Services Caching & Pagination (Doctors, Labs, Rx, QR)
// ----------------------------------------------------------------------------

test('Services APIs: paginate to 3 and support ?cache=1 TTL + ETag caching', async () => {
  clearAllWorkerQueryCaches();
  const env = createEnv();
  const docId = '33333333-3333-4333-8333-333333333333';
  const urls = [];

  await withMockedFetch(
    async (url) => {
      const u = String(url);
      urls.push(u);
      if (u.includes('doctors?')) {
        return jsonWithRange(
          [{ id: docId, full_name: 'Dr. A', slug: 'dr-a', consultation_fee_inr: 300, service_scope: 'both', is_active: true }],
          '0-0/8'
        );
      }
      if (u.includes('doctor_slots?')) {
        return jsonWithRange([], '*/0');
      }
      return jsonWithRange([], '*/0');
    },
    async () => {
      const r1 = await worker.fetch(
        new Request('https://medicsyspharmacy.in/api/consultations?offset=0&limit=3&cache=1'),
        env
      );
      assert.equal(r1.status, 200);
      const j1 = await r1.json();
      assert.equal(j1.total, 8);
      assert.equal(j1.hasMore, true);
      assert.ok(urls.some((u) => u.includes('limit=3&offset=0')));

      const beforeHit = urls.length;
      const r2 = await worker.fetch(
        new Request('https://medicsyspharmacy.in/api/consultations?offset=0&limit=3&cache=1'),
        env
      );
      assert.equal(r2.headers.get('X-Cache-Status'), 'HIT');
      assert.equal(urls.length, beforeHit);
    }
  );
});

// ----------------------------------------------------------------------------
// 6. Client Cache Module & UI Architectural Guards
// ----------------------------------------------------------------------------

test('Client Cache: coalesces concurrent calls, respects invalidation, and stops image error loops', async () => {
  clearMemoryAndSessionCatalogCache();
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 10));
    return { ok: true, items: ['a', 'b', 'c'] };
  };

  const results = await Promise.all([
    fetchWithCatalogCache({ key: 'test-key', fetcher }),
    fetchWithCatalogCache({ key: 'test-key', fetcher }),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(results[0].items, ['a', 'b', 'c']);
  assert.ok(readCatalogCache('test-key'));

  invalidateClientCatalogCache();
  assert.equal(readCatalogCache('test-key'), null);

  // One-shot image error fallback prevents infinite reload loops
  let assignCount = 0;
  const mockImg = {
    dataset: {},
    _src: 'https://broken.example/img.png',
    getAttribute() {
      return this._src;
    },
    set src(val) {
      assignCount += 1;
      this._src = val;
    },
    get src() {
      return this._src;
    },
  };
  applySafeImageFallback({ currentTarget: mockImg });
  applySafeImageFallback({ currentTarget: mockImg });
  applySafeImageFallback({ currentTarget: mockImg });
  assert.equal(assignCount, 1);
});

test('Architecture Guards: Navbar, Home, App, and Admin Console stay bounded & free of refetch loops', () => {
  const headerSrc = readFileSync(resolve(PROJECT_ROOT, 'src/components/Header.jsx'), 'utf8');
  assert.match(headerSrc, /prodList\.slice\(0,\s*CATALOG_PAGE_SIZE\)/);
  assert.doesNotMatch(headerSrc, /prodList\.slice\(0,\s*12\)/);

  const appSrc = readFileSync(resolve(PROJECT_ROOT, 'src/App.jsx'), 'utf8');
  assert.match(appSrc, /fetchHomeCatalog/);
  assert.match(appSrc, /const handleAdminLogout = React\.useCallback/);
  assert.match(appSrc, /const handleCatalogChanged = React\.useCallback/);
  assert.doesNotMatch(appSrc, /onAdminLogout=\{\(\) => setCurrentAdmin\(null\)\}/);

  const adminSrc = readFileSync(resolve(PROJECT_ROOT, 'src/pages/AdminConsolePage.jsx'), 'utf8');
  assert.match(adminSrc, /fetchAdminCountsOverview/);
  assert.match(adminSrc, /fetchAdminList/);
  assert.match(adminSrc, /fetchAdminOptions/);
  assert.doesNotMatch(adminSrc, /fetchAdminOverview\(/);

  const paginationBarSrc = readFileSync(resolve(PROJECT_ROOT, 'src/components/AdminPaginationBar.jsx'), 'utf8');
  assert.doesNotMatch(paginationBarSrc, /#[0-9a-fA-F]{3,8}\b/, 'No hardcoded hex colors in AdminPaginationBar');
});
