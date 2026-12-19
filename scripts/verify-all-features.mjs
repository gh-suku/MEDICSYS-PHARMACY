/**
 * Medicsys Pharmacy — Comprehensive End-to-End Feature Verification & Health Automation
 *
 * Modes:
 *   1. Local Sandbox Full-Feature Verification (default):
 *        npm run verify:features
 *        npm run verify:features:browser   (includes headless Chromium UI + /status dashboard checks)
 *      Exercises every customer, admin, catalog, payment, clinical service, prescription,
 *      email/PDF, QR desk, security header, and RBAC flow against an isolated local sandbox
 *      (zero production mutations, zero real customer emails or charges).
 *
 *   2. Safe Remote Staging / Live Verification (--url <origin>):
 *        node scripts/verify-all-features.mjs --url https://medicsyspharmacy.in
 *      Strictly read-only & non-destructive: verifies `/api/health`, `/api/health/features`,
 *      `/status` UI, public/clinical API catalog responses, SEO/crawl files, security headers,
 *      and unauthenticated RBAC boundaries (`401`/`302`).
 */

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import http from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import worker from '../worker/index.js';
import { hashPassword } from '../worker/lib/crypto.js';
import { SESSION_COOKIE_NAME } from '../worker/lib/http.js';
import { computeRazorpaySignature } from '../worker/lib/razorpay.js';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const VALID_PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.ico': 'image/x-icon',
};

export function parseVerifyCliArgs(argv = process.argv.slice(2)) {
  const opts = {
    url: '',
    browser: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--browser') opts.browser = true;
    else if (arg === '--url' && argv[i + 1]) {
      opts.url = argv[i + 1].trim().replace(/\/+$/, '');
      i += 1;
    } else if (arg.startsWith('--url=')) {
      opts.url = arg.slice('--url='.length).trim().replace(/\/+$/, '');
    }
  }
  return opts;
}

function createCheckTracker() {
  const results = [];
  return {
    async step(name, fn) {
      const started = Date.now();
      try {
        const detail = await fn();
        const ms = Date.now() - started;
        results.push({ name, ok: true, ms, detail: detail || 'OK' });
        console.log(`  [PASS] ${name} (${ms} ms)${detail ? ` — ${detail}` : ''}`);
      } catch (err) {
        const ms = Date.now() - started;
        results.push({ name, ok: false, ms, detail: err?.message || String(err) });
        console.error(`  [FAIL] ${name} (${ms} ms) — ${err?.message || err}`);
      }
    },
    getSummary() {
      const passed = results.filter((r) => r.ok).length;
      const failed = results.filter((r) => !r.ok).length;
      return { total: results.length, passed, failed, results };
    },
  };
}

function createInMemoryD1() {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of [
    'migrations/0001_init.sql',
    'migrations/0002_admin_portal.sql',
    'migrations/0003_security_hardening.sql',
  ]) {
    sqlite.exec(readFileSync(join(PROJECT_ROOT, file), 'utf8'));
  }

  const wrap = (sql, params = []) => ({
    bind: (...next) => wrap(sql, next),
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

function createLocalSandboxMock() {
  const state = {
    categories: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Fever & Pain Care',
        slug: 'fever-pain-care',
        badge: 'Essential Care',
        subtitle: 'Daily relief medicines',
        image_url: '/images/products/tablets-capsules.svg',
        display_order: 1,
        is_active: true,
        updated_at: new Date().toISOString(),
      },
    ],
    products: [
      {
        id: '22222222-2222-4222-8222-222222222222',
        category_id: '11111111-1111-4111-8111-111111111111',
        name: 'Paracetamol 650 Strip',
        slug: 'paracetamol-650-strip',
        sku: 'PARA-650',
        brand: 'Medicsys Care',
        dosage_form: 'Tablet',
        pack_size: '15 Tablets',
        price: 150,
        mrp: 180,
        stock_count: 45,
        requires_prescription: false,
        image_url: '/images/products/tablets-capsules.svg',
        is_active: true,
        updated_at: new Date().toISOString(),
      },
    ],
    orders: [],
    orderItems: [],
    doctors: [
      {
        id: '33333333-3333-4333-8333-333333333333',
        full_name: 'Dr. Ankit Verma',
        slug: 'dr-ankit-verma',
        specialty: 'General Physician',
        qualification: 'MBBS, MD',
        consultation_fee: 30000,
        consultation_fee_inr: 300,
        is_active: true,
      },
    ],
    doctorSlots: [
      {
        id: '44444444-4444-4444-8444-444444444444',
        doctor_id: '33333333-3333-4333-8333-333333333333',
        slot_date: '2026-12-28',
        slot_time: '10:00 AM - 10:30 AM',
        is_booked: false,
      },
    ],
    doctorBookings: [],
    labTests: [
      {
        id: '55555555-5555-4555-8555-555555555555',
        name: 'Complete Blood Count (CBC)',
        slug: 'cbc-blood-test',
        category: 'Hematology',
        price_inr: 350,
        mrp_inr: 450,
        is_active: true,
      },
    ],
    labSlots: [
      {
        id: '66666666-6666-4666-8666-666666666666',
        lab_test_id: '55555555-5555-4555-8555-555555555555',
        slot_date: '2026-12-28',
        slot_time: '08:00 AM - 08:30 AM',
        is_booked: false,
      },
    ],
    labBookings: [],
    physioServices: [
      {
        id: '77777777-7777-4777-8777-777777777777',
        name: 'Orthopedic Pain Relief Session',
        slug: 'orthopedic-pain-relief',
        category: 'Orthopedic Rehab',
        price_inr: 400,
        mrp_inr: 500,
        is_active: true,
      },
    ],
    physioSlots: [
      {
        id: '88888888-8888-4888-8888-888888888888',
        physiotherapy_service_id: '77777777-7777-4777-8777-777777777777',
        slot_date: '2026-12-28',
        slot_time: '11:00 AM - 11:45 AM',
        is_booked: false,
      },
    ],
    physioBookings: [],
    vaxServices: [
      {
        id: '99999999-9999-4999-8999-999999999991',
        name: 'Adult Flu Vaccine (Quadrivalent)',
        slug: 'adult-flu-vaccine',
        category: 'Seasonal Immunization',
        price_inr: 900,
        mrp_inr: 1100,
        is_active: true,
      },
    ],
    vaxSlots: [
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        vaccination_service_id: '99999999-9999-4999-8999-999999999991',
        slot_date: '2026-12-28',
        slot_time: '04:00 PM - 04:30 PM',
        is_booked: false,
      },
    ],
    vaxBookings: [],
    prescriptions: [],
    deliveryStaff: [],
    storageObjects: new Map(),
    sentEmails: [],
    rzpOrders: [],
    nextUuidSuffix: 100,
  };

  const makeUuid = (prefix = 'bbbbbbbb-bbbb-4bbb-8bbb') => {
    state.nextUuidSuffix += 1;
    return `${prefix}-${String(state.nextUuidSuffix).padStart(12, '0')}`;
  };

  const handleCollection = (collection, prefix, url, method, body) => {
    const idMatch = url.match(/id=eq\.([^&]+)/);
    if (method === 'GET') {
      if (idMatch) {
        return new Response(
          JSON.stringify(collection.filter((r) => r.id === decodeURIComponent(idMatch[1]))),
          { status: 200 }
        );
      }
      if (url.includes('is_booked=eq.false')) {
        return new Response(JSON.stringify(collection.filter((r) => !r.is_booked)), { status: 200 });
      }
      return new Response(JSON.stringify(collection), { status: 200 });
    }
    if (method === 'POST') {
      const items = Array.isArray(body) ? body : [body];
      const created = items.map((item) => {
        const row = {
          id: makeUuid(prefix),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...item,
        };
        collection.push(row);
        return row;
      });
      return new Response(JSON.stringify(created), { status: 201 });
    }
    if (method === 'PATCH') {
      const targetId = idMatch ? decodeURIComponent(idMatch[1]) : '';
      const requireUnbooked = url.includes('is_booked=eq.false');
      const found = collection.find((r) => r.id === targetId);
      if (!found || (requireUnbooked && found.is_booked)) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      Object.assign(found, body);
      return new Response(JSON.stringify([found]), { status: 200 });
    }
    if (method === 'DELETE') {
      const targetId = idMatch ? decodeURIComponent(idMatch[1]) : '';
      const idx = collection.findIndex((r) => r.id === targetId);
      if (idx >= 0) collection.splice(idx, 1);
      return new Response(null, { status: 204 });
    }
    return new Response('[]', { status: 200 });
  };

  const mockFetch = async (url, init = {}) => {
    const target = String(url);
    const method = String(init.method || 'GET').toUpperCase();
    const parsedBody =
      typeof init.body === 'string' && init.body.startsWith('{') || (typeof init.body === 'string' && init.body.startsWith('['))
        ? JSON.parse(init.body)
        : null;

    if (target.includes('challenges.cloudflare.com/turnstile')) {
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }

    if (target === 'https://api.mailjet.com/v3.1/send') {
      state.sentEmails.push(parsedBody);
      return new Response(JSON.stringify({ Messages: [{ Status: 'success', To: [{ MessageID: state.sentEmails.length }] }] }), {
        status: 200,
      });
    }

    if (target.startsWith('https://api.razorpay.com/v1/orders')) {
      if (method === 'GET') {
        return new Response(JSON.stringify({ entity: 'collection', count: state.rzpOrders.length, items: state.rzpOrders }), {
          status: 200,
        });
      }
      if (method === 'POST') {
        const order = {
          id: `order_Verify${state.rzpOrders.length + 1}`,
          amount: parsedBody.amount,
          currency: parsedBody.currency || 'INR',
          receipt: parsedBody.receipt,
          status: 'created',
        };
        state.rzpOrders.push(order);
        return new Response(JSON.stringify(order), { status: 200 });
      }
    }

    if (target.includes('/storage/v1/bucket/medicsys-prescriptions')) {
      return new Response(JSON.stringify({ id: 'medicsys-prescriptions', public: false }), { status: 200 });
    }

    if (target.includes('/storage/v1/object/')) {
      const pathPart = target.split('/storage/v1/object/')[1];
      if (method === 'POST') {
        const ct = new Headers(init.headers || {}).get('Content-Type') || 'image/png';
        state.storageObjects.set(pathPart, { bytes: init.body, contentType: ct });
        return new Response(JSON.stringify({ Key: pathPart }), { status: 200 });
      }
      if (method === 'GET') {
        const obj = state.storageObjects.get(pathPart);
        if (!obj) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
        return new Response(obj.bytes, { status: 200, headers: { 'Content-Type': obj.contentType } });
      }
      if (method === 'DELETE') {
        state.storageObjects.delete(pathPart);
        return new Response(JSON.stringify({ message: 'deleted' }), { status: 200 });
      }
    }

    if (target.includes('/rest/v1/categories')) return handleCollection(state.categories, 'c1111111-1111-4111-8111', target, method, parsedBody);
    if (target.includes('/rest/v1/products')) return handleCollection(state.products, 'f2222222-2222-4222-8222', target, method, parsedBody);
    if (target.includes('/rest/v1/orders')) {
      const refMatch = target.match(/order_number=eq\.([^&]+)/);
      if (method === 'GET' && refMatch) {
        return new Response(JSON.stringify(state.orders.filter((o) => o.order_number === decodeURIComponent(refMatch[1]))), { status: 200 });
      }
      return handleCollection(state.orders, 'e3333333-3333-4333-8333', target, method, parsedBody);
    }
    if (target.includes('/rest/v1/order_items')) return handleCollection(state.orderItems, 'a4444444-4444-4444-8444', target, method, parsedBody);
    if (target.includes('/rest/v1/doctors')) return handleCollection(state.doctors, 'd5555555-5555-4555-8555', target, method, parsedBody);
    if (target.includes('/rest/v1/doctor_slots')) return handleCollection(state.doctorSlots, 'b6666666-6666-4666-8666', target, method, parsedBody);
    if (target.includes('/rest/v1/doctor_bookings')) return handleCollection(state.doctorBookings, 'b7777777-7777-4777-8777', target, method, parsedBody);
    if (target.includes('/rest/v1/lab_tests')) return handleCollection(state.labTests, 'c8888888-8888-4888-8888', target, method, parsedBody);
    if (target.includes('/rest/v1/lab_test_slots')) return handleCollection(state.labSlots, 'd9999999-9999-4999-8999', target, method, parsedBody);
    if (target.includes('/rest/v1/lab_test_bookings')) return handleCollection(state.labBookings, 'e1111111-1111-4111-8111', target, method, parsedBody);
    if (target.includes('/rest/v1/physiotherapy_services')) return handleCollection(state.physioServices, 'f2222222-2222-4222-8222', target, method, parsedBody);
    if (target.includes('/rest/v1/physiotherapy_slots')) return handleCollection(state.physioSlots, 'a3333333-3333-4333-8333', target, method, parsedBody);
    if (target.includes('/rest/v1/physiotherapy_bookings')) return handleCollection(state.physioBookings, 'b4444444-4444-4444-8444', target, method, parsedBody);
    if (target.includes('/rest/v1/vaccination_services')) return handleCollection(state.vaxServices, 'c5555555-5555-4555-8555', target, method, parsedBody);
    if (target.includes('/rest/v1/vaccination_slots')) return handleCollection(state.vaxSlots, 'd6666666-6666-4666-8666', target, method, parsedBody);
    if (target.includes('/rest/v1/vaccination_bookings')) return handleCollection(state.vaxBookings, 'e7777777-7777-4777-8777', target, method, parsedBody);
    if (target.includes('/rest/v1/prescriptions')) return handleCollection(state.prescriptions, 'f8888888-8888-4888-8888', target, method, parsedBody);
    if (target.includes('/rest/v1/delivery_staff')) {
      const emailMatch = target.match(/email=eq\.([^&]+)/);
      if (method === 'GET' && emailMatch) {
        const targetEmail = decodeURIComponent(emailMatch[1]).toLowerCase();
        let rows = state.deliveryStaff.filter((s) => s.email.toLowerCase() === targetEmail);
        if (target.includes('is_active=eq.true')) rows = rows.filter((s) => s.is_active);
        if (target.includes('can_scan_qr=eq.true')) rows = rows.filter((s) => s.can_scan_qr);
        return new Response(JSON.stringify(rows), { status: 200 });
      }
      return handleCollection(state.deliveryStaff, 'a9999999-9999-4999-8999', target, method, parsedBody);
    }

    throw new Error(`Unexpected sandbox upstream call: ${method} ${target}`);
  };

  return { state, mockFetch };
}

function createDistAssetsBinding() {
  const clientDir = join(PROJECT_ROOT, 'dist', 'client');
  if (!existsSync(join(clientDir, 'index.html'))) {
    return {
      async fetch(req) {
        const pathname = new URL(req.url).pathname;
        return new Response(
          `<!doctype html><html lang="en-IN"><head><title>Medicsys Pharmacy</title></head><body>Mock Asset: ${pathname}</body></html>`,
          { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      },
    };
  }
  return {
    async fetch(req) {
      const pathname = decodeURIComponent(new URL(req.url).pathname || '/');
      const rel = pathname === '/' ? '/index.html' : pathname;
      const safeRel = normalize(rel).replace(/^(\.\.[/\\])+/, '');
      let full = join(clientDir, safeRel);
      if (!existsSync(full)) {
        return new Response('Not Found', { status: 404 });
      }
      const ext = extname(full).toLowerCase();
      return new Response(readFileSync(full), {
        status: 200,
        headers: { 'Content-Type': MIME_MAP[ext] || 'application/octet-stream' },
      });
    },
  };
}

async function runBrowserChecks(baseUrl, tracker) {
  let hasPlaywright = false;
  try {
    execFileSync('python', ['-c', 'import playwright'], { stdio: 'ignore' });
    hasPlaywright = true;
  } catch {
    hasPlaywright = false;
  }

  if (!hasPlaywright) {
    console.log('  [SKIP] Playwright (Python) unavailable in environment — skipping live DOM check');
    return;
  }

  await tracker.step('Browser E2E: Chromium renders /status dashboard & core customer pages cleanly', async () => {
    const tempPy = join(PROJECT_ROOT, '.tmp-verify-browser.py');
    const pyScript = `
import json, sys
from playwright.sync_api import sync_playwright

base = sys.argv[1]
routes = ["/", "/products", "/doctor-consultancy", "/lab-tests", "/physiotherapy", "/vaccination", "/prescription-medicines", "/contact", "/status"]

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    for width, height in [(1440, 900), (375, 812)]:
        ctx = browser.new_context(viewport={"width": width, "height": height})
        page = ctx.new_page()
        page_errors = []
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        for route in routes:
            page.goto(base + route, wait_until="domcontentloaded", timeout=30000)
            page.wait_for_selector("main, section", timeout=15000)
            page.wait_for_timeout(250)
            overflow = page.evaluate("document.documentElement.scrollWidth > window.innerWidth")
            if overflow:
                raise AssertionError(f"Horizontal overflow on {route} at {width}px")
            if route == "/status":
                page.wait_for_selector(".status-feature-card", timeout=15000)
                count = page.locator(".status-feature-card").count()
                if count < 12:
                    raise AssertionError(f"Expected >= 12 status cards on /status, got {count}")
                banner_text = page.locator(".status-banner-title").inner_text()
                if "Operational" not in banner_text:
                    raise AssertionError(f"Expected operational banner on /status, got: {banner_text}")
        if page_errors:
            raise AssertionError(f"Runtime page errors: {page_errors}")
        ctx.close()
    browser.close()
print("CHROMIUM_E2E_OK")
`;
    writeFileSync(tempPy, pyScript, 'utf8');
    try {
      const out = await new Promise((resolveOut, rejectOut) => {
        const child = spawn('python', [tempPy, baseUrl], { stdio: ['ignore', 'pipe', 'pipe'] });
        let stdout = '';
        let stderr = '';
        const timer = setTimeout(() => {
          child.kill();
          rejectOut(new Error('Chromium verification timed out after 120s.'));
        }, 120_000);
        child.stdout.on('data', (chunk) => {
          stdout += chunk.toString();
        });
        child.stderr.on('data', (chunk) => {
          stderr += chunk.toString();
        });
        child.on('error', (err) => {
          clearTimeout(timer);
          rejectOut(err);
        });
        child.on('close', (code) => {
          clearTimeout(timer);
          if (code === 0) resolveOut(stdout);
          else rejectOut(new Error(stderr || stdout || `Playwright exited with code ${code}`));
        });
      });
      if (!out.includes('CHROMIUM_E2E_OK')) {
        throw new Error(`Unexpected Playwright output: ${out}`);
      }
      return '9 routes verified at 1440px & 375px + 12 /status feature cards rendered cleanly';
    } finally {
      try {
        unlinkSync(tempPy);
      } catch {
        // Ignore temp cleanup
      }
    }
  });
}

async function runRemoteReadOnlyAudit(baseUrl, { browser = false } = {}) {
  console.log(`\nRunning SAFE READ-ONLY Verification against: ${baseUrl}\n`);
  const tracker = createCheckTracker();

  await tracker.step('Core API Health (/api/health)', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.ok, true);
    return `D1=${json.d1Configured}, AntiBot=${json.turnstileConfigured}, Mail=${json.mailjetConfigured}`;
  });

  await tracker.step('Deep Feature Health API (/api/health/features)', async () => {
    const res = await fetch(`${baseUrl}/api/health/features`);
    const json = await res.json();
    assert.ok(res.status === 200 || res.status === 503);
    assert.ok(Array.isArray(json.features) && json.features.length >= 12);
    const failing = json.features.filter((f) => f.status === 'error');
    if (failing.length > 0) {
      throw new Error(`Failing checks: ${failing.map((f) => f.label).join(', ')}`);
    }
    return `${json.summary.healthy}/${json.summary.total} healthy (avg ${json.summary.avgLatencyMs} ms)`;
  });

  await tracker.step('Public Pages & Security Headers (/ , /products , /status)', async () => {
    for (const path of ['/', '/products', '/doctor-consultancy', '/lab-tests', '/physiotherapy', '/vaccination', '/prescription-medicines', '/contact', '/status']) {
      const res = await fetch(`${baseUrl}${path}`);
      assert.equal(res.status, 200, `${path} returned ${res.status}`);
      assert.equal(res.headers.get('X-Frame-Options'), 'DENY', `${path} missing X-Frame-Options: DENY`);
      assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff', `${path} missing nosniff`);
      assert.match(res.headers.get('Content-Security-Policy') || '', /frame-ancestors 'none'/, `${path} missing CSP`);
    }
    return 'All 9 storefront & /status routes returned 200 with strict CSP & framing headers';
  });

  await tracker.step('Live Catalog & Service Feeds (/api/catalog, consultations, lab-tests, physio, vax)', async () => {
    for (const ep of ['/api/catalog', '/api/consultations', '/api/lab-tests', '/api/physiotherapy', '/api/vaccination']) {
      const res = await fetch(`${baseUrl}${ep}`);
      assert.equal(res.status, 200, `${ep} returned ${res.status}`);
      const json = await res.json();
      assert.equal(json.ok, true);
    }
    return 'Catalog & all 4 clinical service endpoints returned 200 OK';
  });

  await tracker.step('Auth & Admin RBAC Isolation Guards', async () => {
    const admPage = await fetch(`${baseUrl}/admin`, { redirect: 'manual' });
    assert.equal(admPage.status, 302);
    for (const ep of ['/api/admin/overview', '/api/prescriptions/my', '/api/qr/deliveries']) {
      const res = await fetch(`${baseUrl}${ep}`);
      assert.equal(res.status, 401, `${ep} expected 401 unauthenticated`);
    }
    return 'Unauthenticated /admin & protected APIs properly enforced';
  });

  if (browser) {
    await runBrowserChecks(baseUrl, tracker);
  }

  return tracker.getSummary();
}

async function runLocalSandboxVerification({ browser = false } = {}) {
  console.log('\nRunning FULL-STACK SANDBOX FEATURE VERIFICATION (Local Worker + SQLite D1 + Mocked Gateways)\n');
  const tracker = createCheckTracker();
  const db = createInMemoryD1();
  const { state, mockFetch } = createLocalSandboxMock();

  const env = {
    DB: db,
    ASSETS: createDistAssetsBinding(),
    VITE_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    TURNSTILE_SECRET_KEY: 'local-verify-turnstile-secret',
    AUTH_SESSION_SECRET: 'local-verify-auth-session-secret-0123456789',
    MAILJET_API_KEY: 'local-verify-mj-key',
    MAILJET_SECRET_KEY: 'local-verify-mj-secret',
    MAILJET_FROM_EMAIL: 'no-reply@medicsyspharmacy.in',
    MAILJET_ACCOUNT_EMAIL: 'account@medicsyspharmacy.in',
    SUPABASE_URL: 'https://demo.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: ['sb', 'publishable', 'verify', 'sandbox'].join('_'),
    SUPABASE_SECRET_KEY: ['sb', 'secret', 'verify', 'sandbox'].join('_'),
    RAZORPAY_KEY_ID: ['rzp', 'test', 'verify123456'].join('_'),
    RAZORPAY_KEY_SECRET: ['rzp', 'verify', 'secret', '98765'].join('_'),
    RAZORPAY_WEBHOOK_SECRET: ['whsec', 'verify', 'secret', '54321'].join('_'),
  };

  // Seed 1 verified admin directly in D1
  const now = new Date().toISOString();
  const adminPwHash = await hashPassword('VerifyAdminPass!9');
  db.sqlite
    .prepare(
      'INSERT INTO admins (id, full_name, email, password_hash, role, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)'
    )
    .run('adm-verify', 'Raju Kumar', 'admin@medicsyspharmacy.in', adminPwHash, 'admin', now, now);

  const origFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;

  const callApi = async (path, { method = 'GET', body, rawBody, formData, cookie = '', headers = {} } = {}) => {
    const h = new Headers(headers);
    if (method !== 'GET' && method !== 'HEAD') {
      h.set('Origin', 'https://medicsyspharmacy.in');
    }
    if (cookie) h.set('Cookie', cookie);
    if (body !== undefined) h.set('Content-Type', 'application/json');
    const req = new Request(`https://medicsyspharmacy.in${path}`, {
      method,
      headers: h,
      body: formData ?? rawBody ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
    const res = await worker.fetch(req, env);
    const ct = res.headers.get('Content-Type') || '';
    const json = ct.includes('application/json') ? await res.json() : null;
    const text = json ? '' : await res.text();
    return { res, status: res.status, json, text, setCookie: res.headers.get('Set-Cookie') || '' };
  };

  let customerCookie = '';
  let adminCookie = '';
  let createdOrderNum = '';

  try {
    // 1. Health APIs
    await tracker.step('1. Health APIs (/api/health & /api/health/features)', async () => {
      const h1 = await callApi('/api/health');
      assert.equal(h1.status, 200);
      assert.equal(h1.json.ok, true);

      const h2 = await callApi('/api/health/features');
      assert.equal(h2.status, 200);
      assert.equal(h2.json.ok, true);
      assert.equal(h2.json.overallStatus, 'operational');
      assert.equal(h2.json.summary.healthy, 12);
      return `12/12 features operational (avg ${h2.json.summary.avgLatencyMs} ms)`;
    });

    // 2. Customer Auth Lifecycle
    await tracker.step('2. Customer Signup OTP -> Login -> Password Reset -> Profile', async () => {
      const reqSignup = await callApi('/api/auth/signup/request-otp', {
        method: 'POST',
        body: {
          fullName: 'Verify Customer',
          email: 'customer.verify@example.com',
          phone: '9876543210',
          password: 'VerifyUserPass!1',
          acceptedPolicies: true,
          turnstileToken: 'ok',
        },
      });
      assert.equal(reqSignup.status, 200);
      const signupOtp = state.sentEmails.at(-1).Messages[0].TextPart.match(/(\d{6})/)[1];

      const verSignup = await callApi('/api/auth/signup/verify-otp', {
        method: 'POST',
        body: { challengeId: reqSignup.json.challengeId, email: 'customer.verify@example.com', otp: signupOtp },
      });
      assert.equal(verSignup.status, 201);
      customerCookie = verSignup.setCookie.split(';')[0];
      assert.ok(customerCookie.startsWith(`${SESSION_COOKIE_NAME}=`));

      const meRes = await callApi('/api/auth/me', { cookie: customerCookie });
      assert.equal(meRes.json.authenticated, true);

      // Logout + re-login with password
      assert.equal((await callApi('/api/auth/logout', { method: 'POST', cookie: customerCookie })).status, 200);
      assert.equal((await callApi('/api/auth/me', { cookie: customerCookie })).json.authenticated, false);

      const pwLogin = await callApi('/api/auth/login/password', {
        method: 'POST',
        body: { identifier: 'customer.verify@example.com', password: 'VerifyUserPass!1', turnstileToken: 'ok' },
      });
      assert.equal(pwLogin.status, 200);
      customerCookie = pwLogin.setCookie.split(';')[0];

      const profUpd = await callApi('/api/account/profile', {
        method: 'PUT',
        cookie: customerCookie,
        body: { fullName: 'Verify Customer Updated', addressLine: 'Ward 4, Satanpur', city: 'Samastipur', state: 'Bihar', pincode: '848132' },
      });
      assert.equal(profUpd.status, 200);
      assert.equal(profUpd.json.user.addressLine, 'Ward 4, Satanpur');
      return 'Signup OTP, Session, Logout, Password Login & Profile PUT OK';
    });

    // 3. Catalog + Checkout + Pricing + Razorpay + Webhook + PDF Invoice
    await tracker.step('3. Storefront Catalog -> Server Pricing -> Razorpay -> Webhook -> PDF Invoice', async () => {
      const catRes = await callApi('/api/catalog');
      assert.equal(catRes.status, 200);
      assert.equal(catRes.json.products.length, 1);

      const rzpInit = await callApi('/api/payments/razorpay/order', {
        method: 'POST',
        cookie: customerCookie,
        body: {
          customerName: 'Verify Customer',
          customerPhone: '9876543210',
          customerEmail: 'customer.verify@example.com',
          fulfillmentType: 'delivery',
          villageName: 'Satanpur',
          addressLine: 'Ward 4, Satanpur',
          distanceKm: 7, // 5 km free + 2 * 20 = Rs 40 delivery
          items: [{ id: state.products[0].id, quantity: 2, price: 1 }], // tampered price 1 overridden to Rs 150
        },
      });
      assert.equal(rzpInit.status, 201);
      assert.equal(rzpInit.json.pricing.totalInr, 340);

      const payId = 'pay_VerifyOrder01';
      const sig = await computeRazorpaySignature({
        orderId: rzpInit.json.razorpayOrderId,
        paymentId: payId,
        keySecret: env.RAZORPAY_KEY_SECRET,
      });

      const orderRes = await callApi('/api/orders', {
        method: 'POST',
        cookie: customerCookie,
        body: {
          customerName: 'Verify Customer',
          customerPhone: '9876543210',
          customerEmail: 'customer.verify@example.com',
          fulfillmentType: 'delivery',
          villageName: 'Satanpur',
          addressLine: 'Ward 4, Satanpur',
          distanceKm: 7,
          paymentMethod: 'razorpay',
          razorpayOrderId: rzpInit.json.razorpayOrderId,
          razorpayPaymentId: payId,
          razorpaySignature: sig,
          checkoutToken: rzpInit.json.checkoutToken,
          items: [{ id: state.products[0].id, quantity: 2 }],
        },
      });
      assert.equal(orderRes.status, 201);
      assert.equal(orderRes.json.order.paymentStatus, 'paid');
      assert.equal(orderRes.json.emailNotification.sent, true);
      createdOrderNum = orderRes.json.order.orderNumber;

      // Verify invoice email carried %PDF-1.4 attachment
      const invoicePdfB64 = state.sentEmails.at(-1).Messages[0].Attachments[0].Base64Content;
      assert.equal(Buffer.from(invoicePdfB64, 'base64').toString('ascii', 0, 8), '%PDF-1.4');

      // Replay must return 409
      const replayRes = await callApi('/api/orders', {
        method: 'POST',
        cookie: customerCookie,
        body: {
          customerName: 'Verify Customer',
          customerPhone: '9876543210',
          fulfillmentType: 'delivery',
          villageName: 'Satanpur',
          addressLine: 'Ward 4, Satanpur',
          distanceKm: 7,
          paymentMethod: 'razorpay',
          razorpayOrderId: rzpInit.json.razorpayOrderId,
          razorpayPaymentId: payId,
          razorpaySignature: sig,
          checkoutToken: rzpInit.json.checkoutToken,
          items: [{ id: state.products[0].id, quantity: 2 }],
        },
      });
      assert.equal(replayRes.status, 409);

      // Verify signed Razorpay webhook
      const whBody = JSON.stringify({
        event: 'order.paid',
        payload: { order: { entity: { id: rzpInit.json.razorpayOrderId, amount_paid: 34000, currency: 'INR' } } },
      });
      const whKey = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(env.RAZORPAY_WEBHOOK_SECRET),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );
      const whSig = [...new Uint8Array(await crypto.subtle.sign('HMAC', whKey, new TextEncoder().encode(whBody)))]
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const whRes = await callApi('/api/payments/razorpay/webhook', {
        method: 'POST',
        rawBody: whBody,
        headers: { 'X-Razorpay-Signature': whSig, 'X-Razorpay-Event-Id': 'evt_verify_01' },
      });
      assert.equal(whRes.status, 200);
      assert.equal(whRes.json.verified, true);
      return `Order ${createdOrderNum} paid (Rs 340), PDF emailed, replay blocked (409), webhook OK`;
    });

    // 4. All 4 Clinical Services (Doctor, Lab, Physio, Vaccination)
    await tracker.step('4. Clinical Bookings (Doctor, Lab Test, Physiotherapy, Vaccination)', async () => {
      const servicesToTest = [
        {
          epList: '/api/consultations',
          epBook: '/api/consultations/book',
          payload: {
            doctorId: state.doctors[0].id,
            slotId: state.doctorSlots[0].id,
            consultationMode: 'clinic',
            patientName: 'Verify Patient',
            patientPhone: '9876543210',
            paymentMethod: 'offline',
          },
        },
        {
          epList: '/api/lab-tests',
          epBook: '/api/lab-tests/book',
          payload: {
            labTestId: state.labTests[0].id,
            slotId: state.labSlots[0].id,
            collectionMode: 'lab_visit',
            patientName: 'Verify Patient',
            patientPhone: '9876543210',
            paymentMethod: 'offline',
          },
        },
        {
          epList: '/api/physiotherapy',
          epBook: '/api/physiotherapy/book',
          payload: {
            physiotherapyServiceId: state.physioServices[0].id,
            slotId: state.physioSlots[0].id,
            visitMode: 'clinic_visit',
            patientName: 'Verify Patient',
            patientPhone: '9876543210',
            paymentMethod: 'offline',
          },
        },
        {
          epList: '/api/vaccination',
          epBook: '/api/vaccination/book',
          payload: {
            vaccinationServiceId: state.vaxServices[0].id,
            slotId: state.vaxSlots[0].id,
            visitMode: 'clinic_visit',
            patientName: 'Verify Patient',
            patientPhone: '9876543210',
            paymentMethod: 'offline',
          },
        },
      ];

      for (const svc of servicesToTest) {
        assert.equal((await callApi(svc.epList)).status, 200);
        const booked = await callApi(svc.epBook, { method: 'POST', body: svc.payload });
        assert.equal(booked.status, 201, `Expected 201 on ${svc.epBook}`);
        // Second booking of exact same slot must return 409 single-slot lock
        const doubleBook = await callApi(svc.epBook, { method: 'POST', body: svc.payload });
        assert.equal(doubleBook.status, 409, `Expected 409 double-book lock on ${svc.epBook}`);
      }
      return 'All 4 clinical catalogs, bookings & atomic slot locks (409) verified';
    });

    // 5. Private Prescriptions Vault
    await tracker.step('5. Private Prescriptions Upload, Owner Stream & Security Isolation', async () => {
      const fd = new FormData();
      fd.set('patientName', 'Verify Patient');
      fd.set('patientPhone', '9876543210');
      fd.set('fulfillmentType', 'pickup');
      fd.set('prescriptionImage', new File([VALID_PNG_BYTES], 'rx.png', { type: 'image/png' }));

      const up = await callApi('/api/prescriptions', { method: 'POST', formData: fd, cookie: customerCookie });
      assert.equal(up.status, 201);
      const rxId = up.json.prescription.id;

      const img = await callApi(`/api/prescriptions/${rxId}/image`, { cookie: customerCookie });
      assert.equal(img.status, 200);
      assert.equal(img.res.headers.get('Content-Security-Policy'), "default-src 'none'; sandbox");
      assert.equal((await callApi(`/api/prescriptions/${rxId}/image`)).status, 401);
      return 'Private Rx upload, encrypted vault stream & unauth block (401) OK';
    });

    // 6. Contact Form
    await tracker.step('6. Contact Enquiry Routing & XSS Escaping', async () => {
      const res = await callApi('/api/contact', {
        method: 'POST',
        body: {
          name: 'Verify <b>User</b>',
          phoneOrEmail: '9876543210',
          message: 'Do you have insulin in stock for Satanpur delivery?',
          turnstileToken: 'ok',
        },
      });
      assert.equal(res.status, 201);
      const htmlSent = state.sentEmails.at(-1).Messages[0].HTMLPart;
      assert.equal(htmlSent.includes('<b>User</b>'), false);
      return 'Contact delivered to pharmacist email with HTML escaping OK';
    });

    // 7. Admin Portal + Deep Diagnostics + QR Delivery Desk
    await tracker.step('7. Admin Login, Deep Diagnostics & QR Staff Delivery Handover', async () => {
      assert.equal((await callApi('/api/admin/overview', { cookie: customerCookie })).status, 401);
      const admLogin = await callApi('/api/admin/login', {
        method: 'POST',
        body: { email: 'admin@medicsyspharmacy.in', password: 'VerifyAdminPass!9', turnstileToken: 'ok' },
      });
      assert.equal(admLogin.status, 200);
      adminCookie = admLogin.setCookie.split(';')[0];

      const deep = await callApi('/api/admin/health/deep', { method: 'POST', cookie: adminCookie });
      assert.equal(deep.status, 200);
      assert.equal(deep.json.summary.healthy, 12);

      // Assign delivery partner & test QR order completion
      const assign = await callApi('/api/admin/delivery-staff', {
        method: 'POST',
        cookie: adminCookie,
        body: { email: 'customer.verify@example.com', role: 'delivery_partner' },
      });
      assert.equal(assign.status, 201);

      const qrLookup = await callApi('/api/qr/lookup', {
        method: 'POST',
        cookie: customerCookie,
        body: { type: 'order', refNumber: createdOrderNum, name: 'Verify Customer' },
      });
      assert.equal(qrLookup.status, 200);

      const qrComplete = await callApi('/api/qr/complete', {
        method: 'POST',
        cookie: customerCookie,
        body: { type: 'order', refNumber: createdOrderNum, name: 'Verify Customer' },
      });
      assert.equal(qrComplete.status, 200);
      return `Admin deep check 12/12 OK, QR ${createdOrderNum} verified & completed`;
    });

    // 8. Pages, Security Headers & /status UI route
    await tracker.step('8. Storefront, /status Route & Strict Security Headers', async () => {
      for (const path of ['/', '/products', '/status', '/admin/login']) {
        const out = await callApi(path);
        assert.equal(out.status, 200);
        assert.equal(out.res.headers.get('X-Frame-Options'), 'DENY');
        assert.equal(out.res.headers.get('X-Content-Type-Options'), 'nosniff');
        assert.match(out.res.headers.get('Content-Security-Policy') || '', /frame-ancestors 'none'/);
      }
      return 'HTML routes & CSP / X-Frame-Options / nosniff verified';
    });

    // Optional real headless Chrome walkthrough via local HTTP proxy forwarding to worker + mockFetch
    if (browser) {
      let server = null;
      try {
        server = http.createServer(async (req, res) => {
          try {
            const chunks = [];
            for await (const ch of req) chunks.push(ch);
            const rawBody = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
            const reqUrl = `http://127.0.0.1:${server.address().port}${req.url}`;
            const workerReq = new Request(reqUrl, {
              method: req.method,
              headers: req.headers,
              body: req.method !== 'GET' && req.method !== 'HEAD' ? rawBody : undefined,
            });
            const workerRes = await worker.fetch(workerReq, env);
            const outBuf = Buffer.from(await workerRes.arrayBuffer());
            const hdrObj = {};
            workerRes.headers.forEach((v, k) => {
              hdrObj[k] = v;
            });
            res.writeHead(workerRes.status, hdrObj);
            res.end(outBuf);
          } catch (err) {
            res.writeHead(500);
            res.end(String(err?.message || 'Proxy error'));
          }
        });
        await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
        const localUrl = `http://127.0.0.1:${server.address().port}`;
        await runBrowserChecks(localUrl, tracker);
      } finally {
        if (server) await new Promise((resolveClose) => server.close(resolveClose));
      }
    }
  } finally {
    globalThis.fetch = origFetch;
  }

  return tracker.getSummary();
}

async function main() {
  const opts = parseVerifyCliArgs();
  if (opts.help) {
    console.log(`
Medicsys Pharmacy — Feature Verification & Health Automation

Usage:
  npm run verify:features                              Full-stack local sandbox verification
  npm run verify:features:browser                      Local sandbox + real Chromium E2E checks
  node scripts/verify-all-features.mjs --url <origin>  Safe read-only check against live/staging URL
`);
    process.exit(0);
  }

  const summary = opts.url
    ? await runRemoteReadOnlyAudit(opts.url, { browser: opts.browser })
    : await runLocalSandboxVerification({ browser: opts.browser });

  console.log(`\nSummary: ${summary.passed}/${summary.total} checks passed, ${summary.failed} failed.`);
  if (summary.failed > 0) {
    process.exit(1);
  }
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  main().catch((err) => {
    console.error('Feature verification failed unexpectedly:', err);
    process.exit(1);
  });
}
