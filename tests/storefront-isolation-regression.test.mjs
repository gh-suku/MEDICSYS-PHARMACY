import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build as viteBuild, createServer as createViteServer } from 'vite';
import react from '@vitejs/plugin-react';

import worker from '../worker/index.js';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const ADMIN_LEAK_REGEX =
  /\b(?:Admin portal|Admin Console|Admin-approved|Admin-assigned|Add Category|Create Category|No Products Added Yet|No Doctors Added Yet|No Lab Tests Added Yet|Store Catalog Updating)\b/i;

const VENDOR_LEAK_REGEX =
  /\b(?:Supabase|Mailjet|Turnstile|Postgres|wrangler|medicsys-catalog|medicsys-prescriptions|D1)\b/i;

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

function hasPythonPlaywright() {
  try {
    execFileSync('python', ['-c', 'import playwright'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_BIN || '',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return candidates.find((p) => p && existsSync(p)) || '';
}

function runPythonInline(script, args, { timeoutMs = 180_000 } = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn('python', ['-c', script, ...args], {
      cwd: PROJECT_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c) => {
      stdout += c.toString('utf8');
    });
    child.stderr.on('data', (c) => {
      stderr += c.toString('utf8');
    });
    const timer = setTimeout(() => {
      child.kill();
      rejectPromise(new Error(`Python script timed out\n${stdout}\n${stderr}`));
    }, timeoutMs);
    child.on('error', (err) => {
      clearTimeout(timer);
      rejectPromise(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolvePromise({ code, stdout, stderr });
    });
  });
}

test('Storefront Isolation 01: non-admin JSX components and pages never import FolderPlus, adminApi, or admin copy', () => {
  for (const dir of ['src/components', 'src/pages']) {
    const absDir = join(PROJECT_ROOT, dir);
    for (const file of readdirSync(absDir)) {
      if (!file.endsWith('.jsx')) continue;
      if (file === 'AdminConsolePage.jsx' || file === 'AdminLoginPage.jsx') continue;

      const content = stripComments(readFileSync(join(absDir, file), 'utf8'));
      assert.equal(
        /\bFolderPlus\b/.test(content),
        false,
        `Public UI ${dir}/${file} must never use admin FolderPlus icon`
      );
      assert.equal(
        /adminApi/.test(content),
        false,
        `Public UI ${dir}/${file} must never import adminApi`
      );
      assert.equal(
        ADMIN_LEAK_REGEX.test(content),
        false,
        `Public UI ${dir}/${file} contains admin-facing copy`
      );
    }
  }
});

test('Storefront SSR 02: Homepage, CategoryPage, ProductDetailPage, DoctorConsultancyPage, LabTestsPage, and ScanQrPage render clean customer-only loading and empty states', async () => {
  const vite = await createViteServer({
    root: PROJECT_ROOT,
    configFile: false,
    plugins: [react()],
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
  });

  try {
    const { App } = await vite.ssrLoadModule('/src/App.jsx');
    const { FeaturedProducts } = await vite.ssrLoadModule('/src/components/FeaturedProducts.jsx');
    const { CategoryPage } = await vite.ssrLoadModule('/src/pages/CategoryPage.jsx');
    const { ProductDetailPage } = await vite.ssrLoadModule('/src/pages/ProductDetailPage.jsx');
    const { DoctorConsultancyPage } = await vite.ssrLoadModule('/src/pages/DoctorConsultancyPage.jsx');
    const { LabTestsPage } = await vite.ssrLoadModule('/src/pages/LabTestsPage.jsx');
    const { ScanQrPage } = await vite.ssrLoadModule('/src/pages/ScanQrPage.jsx');

    // Initial App SSR starts in loading state instead of flashing empty catalog / FolderPlus
    const appHtml = renderToStaticMarkup(React.createElement(App));
    assert.match(appHtml, /Loading Pharmacy Categories/);
    assert.equal(ADMIN_LEAK_REGEX.test(appHtml), false);

    const featuredLoadingHtml = renderToStaticMarkup(
      React.createElement(FeaturedProducts, {
        categories: [],
        products: [],
        loading: true,
        loadError: false,
      })
    );
    assert.match(featuredLoadingHtml, /Loading Pharmacy Categories/);
    assert.doesNotMatch(featuredLoadingHtml, /Store Catalog Updating|Book Doctor Consultancy/);

    const featuredEmptyHtml = renderToStaticMarkup(
      React.createElement(FeaturedProducts, {
        categories: [],
        products: [],
        loading: false,
        loadError: false,
      })
    );
    assert.match(featuredEmptyHtml, /Medicines Catalog Refreshing/);
    assert.match(featuredEmptyHtml, /Upload Prescription \(Rx\)/);
    assert.match(featuredEmptyHtml, /Book Doctor Consultancy/);
    assert.match(featuredEmptyHtml, /Book Lab Tests/);
    assert.equal(ADMIN_LEAK_REGEX.test(featuredEmptyHtml), false);

    const featuredErrorHtml = renderToStaticMarkup(
      React.createElement(FeaturedProducts, {
        categories: [],
        products: [],
        loading: false,
        loadError: true,
        onRetry: () => {},
      })
    );
    assert.match(featuredErrorHtml, /Catalog Temporarily Unavailable/);
    assert.match(featuredErrorHtml, /Refresh Catalog/);

    const catLoadingHtml = renderToStaticMarkup(
      React.createElement(CategoryPage, {
        categories: [],
        products: [],
        catalogLoading: true,
      })
    );
    assert.match(catLoadingHtml, /Loading Pharmacy Catalog/);
    assert.equal(ADMIN_LEAK_REGEX.test(catLoadingHtml), false);

    const catEmptyHtml = renderToStaticMarkup(
      React.createElement(CategoryPage, {
        categories: [],
        products: [],
        catalogLoading: false,
        catalogError: false,
      })
    );
    assert.match(catEmptyHtml, /Catalog Updating Soon/);
    assert.equal(ADMIN_LEAK_REGEX.test(catEmptyHtml), false);

    const pdpLoadingHtml = renderToStaticMarkup(
      React.createElement(ProductDetailPage, {
        productSlug: 'cetaphil-gentle',
        categories: [],
        products: [],
        catalogLoading: true,
      })
    );
    assert.match(pdpLoadingHtml, /Loading.*Product Details/);
    assert.doesNotMatch(pdpLoadingHtml, /Product.*Not Found/);

    const doctorHtml = renderToStaticMarkup(React.createElement(DoctorConsultancyPage, {}));
    const labHtml = renderToStaticMarkup(React.createElement(LabTestsPage, {}));
    const qrHtml = renderToStaticMarkup(React.createElement(ScanQrPage, {}));

    for (const html of [
      appHtml,
      featuredLoadingHtml,
      featuredEmptyHtml,
      featuredErrorHtml,
      catLoadingHtml,
      catEmptyHtml,
      pdpLoadingHtml,
      doctorHtml,
      labHtml,
      qrHtml,
    ]) {
      const visible = html.replace(/<[^>]+>/g, ' ');
      assert.equal(ADMIN_LEAK_REGEX.test(visible), false, `Admin wording leaked: ${visible.slice(0, 160)}`);
      assert.equal(VENDOR_LEAK_REGEX.test(visible), false, `Vendor wording leaked: ${visible.slice(0, 160)}`);
      assert.equal(/\badministrator\b/i.test(visible), false, `Exposed administrator term in public UI`);
    }
  } finally {
    await vite.close();
  }
});

test('Public Worker API 03: catalog and services endpoints sanitize upstream errors without leaking vendor or admin terms', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new TypeError('Unable to reach Supabase REST endpoint.');
  };

  const env = {
    SUPABASE_URL: 'https://demo-proj.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_demo_public_key',
    SUPABASE_SECRET_KEY: 'sb_secret_demo_secret_key',
    AUTH_SESSION_SECRET: 'unit-isolation-secret-0123456789abcdef',
  };

  try {
    const catRes = await worker.fetch(new Request('https://medicsyspharmacy.in/api/catalog'), env);
    assert.equal(catRes.status, 200);
    const catJson = await catRes.json();
    assert.equal(catJson.catalogUnavailable, true);
    assert.deepEqual(catJson.categories, []);
    assert.equal(VENDOR_LEAK_REGEX.test(catJson.warning || ''), false);

    for (const path of ['/api/consultations', '/api/lab-tests']) {
      const res = await worker.fetch(new Request(`https://medicsyspharmacy.in${path}`), env);
      assert.equal(res.status, 502);
      const body = await res.json();
      assert.equal(VENDOR_LEAK_REGEX.test(body.error || ''), false, `Vendor leaked in ${path}: ${body.error}`);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Storefront Browser E2E 04: Chromium verifies delayed catalog loading -> live category transition and clean empty state without FolderPlus/Admin leaks', async (t) => {
  if (!hasPythonPlaywright()) {
    t.skip('Python Playwright is not installed');
    return;
  }
  const executable = findBrowserExecutable();
  if (!executable) {
    t.skip('No Chrome/Edge binary found');
    return;
  }

  const tempDist = mkdtempSync(join(tmpdir(), 'medicsys-isolation-dist-'));
  let server = null;

  try {
    await viteBuild({
      root: PROJECT_ROOT,
      configFile: false,
      plugins: [react()],
      logLevel: 'silent',
      build: {
        outDir: tempDist,
        emptyOutDir: true,
      },
    });

    const mimeTypes = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.webp': 'image/webp',
    };

    let mode = 'delayed'; // 'delayed' | 'empty'
    let releaseResolvers = [];
    let catalogReleased = false;
    const releaseCatalog = () => {
      catalogReleased = true;
      for (const fn of releaseResolvers.splice(0)) fn();
    };
    server = await new Promise((resolveServer) => {
      const srv = http.createServer(async (req, res) => {
        const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
        if (pathname === '/__test-mode/release') {
          releaseCatalog();
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: true, released: true }));
          return;
        }
        if (pathname === '/__test-mode/empty') {
          releaseCatalog();
          mode = 'empty';
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: true, mode }));
          return;
        }
        const sendJson = (obj, status = 200) => {
          res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify(obj));
        };

        if (pathname === '/api/catalog' || pathname === '/api/catalog/home') {
          if (mode === 'delayed') {
            if (!catalogReleased) {
              await new Promise((r) => releaseResolvers.push(r));
            }
            return sendJson({
              ok: true,
              source: 'supabase',
              supabaseConfigured: true,
              supabaseTablesReady: true,
              categories: [
                {
                  id: '11111111-1111-4111-8111-111111111111',
                  name: 'Skin Cleanser',
                  slug: 'skin-cleanser',
                  badge: 'Essential Care',
                  subtitle: 'Gentle Skin Cleanser',
                  imageUrl: '/images/products/personal-care.svg',
                  productCount: 1,
                },
              ],
              categoriesTotal: 1,
              categoriesHasMore: false,
              products: [
                {
                  id: '22222222-2222-4222-8222-222222222222',
                  categoryId: '11111111-1111-4111-8111-111111111111',
                  categorySlug: 'skin-cleanser',
                  categoryName: 'Skin Cleanser',
                  name: 'Cetaphil Gentle',
                  slug: 'cetaphil-gentle',
                  price: 220,
                  mrp: 250,
                  stockCount: 10,
                  imageUrl: '/images/products/personal-care.svg',
                },
              ],
              productsTotal: 1,
              productsHasMore: false,
            });
          }
          return sendJson({
            ok: true,
            source: 'supabase',
            supabaseConfigured: true,
            supabaseTablesReady: true,
            categories: [],
            categoriesTotal: 0,
            categoriesHasMore: false,
            products: [],
            productsTotal: 0,
            productsHasMore: false,
          });
        }
        if (pathname === '/api/consultations') {
          return sendJson({ ok: true, tablesReady: true, doctors: [], slots: [] });
        }
        if (pathname === '/api/lab-tests') {
          return sendJson({ ok: true, tablesReady: true, labTests: [], slots: [], doctors: [] });
        }
        if (pathname === '/api/auth/me') {
          return sendJson({ ok: true, authenticated: false, user: null });
        }
        if (pathname === '/api/auth/config') {
          return sendJson({ ok: true, turnstileSiteKey: '1x00000000000000000000AA' });
        }

        const safePath = normalize(pathname).replace(/^(\.\.[/\\])+/, '');
        let targetFile = join(tempDist, safePath === '/' ? 'index.html' : safePath);
        if (!existsSync(targetFile) || !extname(targetFile)) {
          targetFile = join(tempDist, 'index.html');
        }
        res.writeHead(200, { 'Content-Type': mimeTypes[extname(targetFile).toLowerCase()] || 'application/octet-stream' });
        res.end(readFileSync(targetFile));
      });
      srv.listen(0, '127.0.0.1', () => {
        const addr = srv.address();
        resolveServer({
          url: `http://127.0.0.1:${addr.port}`,
          setMode: (m) => {
            mode = m;
          },
          close: () => {
            releaseCatalog();
            return new Promise((r) => srv.close(r));
          },
        });
      });
    });

    const pyScript = `
import json, sys, urllib.request
from playwright.sync_api import sync_playwright

base_url, exe = sys.argv[1], sys.argv[2]
forbidden = ["Admin portal", "Admin Console", "Admin-approved", "Add Category", "Store Catalog Updating", "No Products Added Yet", "No Doctors Added Yet", "No Lab Tests Added Yet"]
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=exe, headless=True)
    try:
        # Phase 1: Delayed catalog load must show loading card (never Store Catalog Updating / Admin copy)
        ctx = browser.new_context(viewport={"width": 414, "height": 896})
        ctx.route("https://**/*", lambda route: route.abort())
        page = ctx.new_page()

        page.goto(f"{base_url}/", wait_until="domcontentloaded")
        page.wait_for_selector("#products")
        loading_text = page.locator("#products").inner_text()
        assert "Loading Pharmacy Categories" in loading_text, loading_text
        assert "Store Catalog Updating" not in loading_text, loading_text
        assert "Admin" not in loading_text, loading_text

        # Release /api/catalog and confirm live category appears cleanly
        urllib.request.urlopen(f"{base_url}/__test-mode/release", timeout=5).read()
        page.wait_for_selector("#products .product-card", timeout=10000)
        loaded_text = page.locator("#products").inner_text()
        assert "Skin Cleanser" in loaded_text, loaded_text
        ctx.close()

        # Phase 2: Switch mock server to empty catalog and verify clean storefront empty state
        urllib.request.urlopen(f"{base_url}/__test-mode/empty", timeout=5).read()
        ctx2 = browser.new_context(viewport={"width": 414, "height": 896})
        ctx2.route("https://**/*", lambda route: route.abort())
        page2 = ctx2.new_page()
        for route in ["/", "/products", "/doctor-consultancy", "/lab-tests"]:
            page2.goto(f"{base_url}{route}", wait_until="networkidle")
            body_text = page2.locator("main").inner_text()
            for needle in forbidden:
                assert needle.lower() not in body_text.lower(), f"Found '{needle}' on {route}: {body_text}"
        ctx2.close()
    finally:
        browser.close()
print(json.dumps({"ok": True}))
`;

    const res = await runPythonInline(pyScript, [server.url, executable]);
    assert.equal(res.code, 0, `${res.stdout}\n${res.stderr}`);
  } finally {
    if (server) await server.close();
    rmSync(tempDist, { recursive: true, force: true });
  }
});
