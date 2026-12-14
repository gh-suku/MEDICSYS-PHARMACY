import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as viteBuild } from 'vite';
import react from '@vitejs/plugin-react';

import worker from '../worker/index.js';
import { STATIC_PUBLIC_ROUTES, PRIVATE_NOINDEX_ROUTES } from '../src/seo/routeMeta.js';
import { routeToPrerenderAssetPath } from '../worker/lib/seoRewriter.js';
import { runPrerender } from '../scripts/prerender.mjs';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const MOCK_CATALOG = {
  source: 'test-fixture',
  categories: [
    {
      id: '10000000-0000-4000-8000-000000000001',
      name: 'Fever & Pain Relief',
      slug: 'fever-pain-relief',
      badge: 'Fast Relief',
      subtitle: 'Clinically trusted antipyretics and analgesics.',
      description: 'Order verified fever and pain relief essentials in Satanpur.',
      imageUrl: '/images/products/tablets-capsules.svg',
      displayOrder: 1,
      isActive: true,
      productCount: 1,
    },
  ],
  products: [
    {
      id: '20000000-0000-4000-8000-000000000001',
      categoryId: '10000000-0000-4000-8000-000000000001',
      categorySlug: 'fever-pain-relief',
      categoryName: 'Fever & Pain Relief',
      name: 'Medicsys Vitamin C 500mg',
      slug: 'medicsys-vitamin-c-500mg',
      sku: 'MED-VITC-500',
      brand: 'Medicsys Care',
      dosageForm: 'Tablet',
      packSize: 'Strip of 15 Tablets',
      price: 120,
      mrp: 150,
      priceInr: 120,
      mrpInr: 150,
      stockCount: 40,
      requiresPrescription: false,
      imageUrl: '/images/products/tablets-capsules.svg',
      description: 'Daily immunity vitamin C chewable tablet.',
      isActive: true,
    },
  ],
  doctors: [],
  doctorSlots: [],
  labTests: [],
  labSlots: [],
};

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function createFsAssetsBinding(distRoot) {
  return {
    async fetch(req) {
      const reqUrl = new URL(req.url);
      let rel = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
      if (!rel) rel = 'index.html';
      const safeRel = normalize(rel).replace(/^(\.\.[\\/])+/, '');
      const fullPath = join(distRoot, safeRel);
      if (!existsSync(fullPath)) {
        return new Response('Not Found', { status: 404 });
      }
      const ext = extname(fullPath).toLowerCase();
      const mime = MIME_BY_EXT[ext] || 'application/octet-stream';
      const body = readFileSync(fullPath);
      return new Response(body, {
        status: 200,
        headers: { 'Content-Type': mime },
      });
    },
  };
}

function hasPythonPlaywright() {
  try {
    execFileSync('python', ['-c', 'import playwright'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function runPythonScript(scriptPath, args, { cwd, timeoutMs = 120_000 } = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn('python', [scriptPath, ...args], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    const timer = setTimeout(() => {
      child.kill();
      rejectPromise(new Error(`Timed out after ${timeoutMs}ms\n${stdout}\n${stderr}`));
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

function createInMemoryD1() {
  const sqlite = new DatabaseSync(':memory:');
  const wrapStmt = (sql, params = []) => ({
    bind(...args) {
      return wrapStmt(sql, args);
    },
    async first() {
      return sqlite.prepare(sql).get(...params) ?? null;
    },
    async all() {
      return { results: sqlite.prepare(sql).all(...params), success: true };
    },
    async run() {
      const info = sqlite.prepare(sql).run(...params);
      return { success: true, meta: { changes: info.changes } };
    },
    _raw() {
      return { sql, params };
    },
  });
  return {
    prepare(sql) {
      return wrapStmt(sql);
    },
    async batch(stmts) {
      const results = [];
      for (const st of stmts) {
        results.push(await st.run());
      }
      return results;
    },
    close() {
      sqlite.close();
    },
  };
}

async function startWorkerHttpServer(distRoot) {
  const db = createInMemoryD1();
  const env = { DB: db, ASSETS: createFsAssetsBinding(distRoot) };
  const server = http.createServer(async (req, res) => {
    try {
      const host = req.headers.host || '127.0.0.1';
      const fullUrl = `http://${host}${req.url || '/'}`;
      const webReq = new Request(fullUrl, {
        method: req.method || 'GET',
        headers: req.headers,
      });
      const workerRes = await worker.fetch(webReq, env);
      const outHeaders = {};
      workerRes.headers.forEach((v, k) => {
        outHeaders[k] = v;
      });
      res.writeHead(workerRes.status, outHeaders);
      const buf = Buffer.from(await workerRes.arrayBuffer());
      res.end(buf);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(err?.message || 'Server error');
    }
  });

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const addr = server.address();
  return {
    url: `http://127.0.0.1:${addr.port}`,
    close: () =>
      new Promise((r) =>
        server.close(() => {
          db.close();
          r();
        })
      ),
  };
}

test('Phase 1 Worker: 301 canonicalization, X-Robots-Tag noindex, strict QR Referrer-Policy, and true 404/410', async () => {
  const templateHtml = readFileSync(join(PROJECT_ROOT, 'index.html'), 'utf8');
  const assets = {
    async fetch(req) {
      const p = new URL(req.url).pathname;
      if (p === '/index.html') {
        return new Response(templateHtml, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
      if (p === '/__pages/products.html') {
        return new Response(
          templateHtml.replace('<div id="root"></div>', '<div id="root" data-prerendered="react"><h1>All Medicines &amp; Pharmacy Products</h1></div>'),
          { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
      if (
        p === '/@vite/client' ||
        p === '/@react-refresh' ||
        p === '/src/main.jsx' ||
        p.startsWith('/node_modules/')
      ) {
        return new Response(`ASSET:${p}`, {
          status: 200,
          headers: { 'Content-Type': 'application/javascript; charset=utf-8' },
        });
      }
      return new Response('Not Found', { status: 404 });
    },
  };

  const env = { ASSETS: assets };

  // 1. Canonical 301 redirects
  const rHttp = await worker.fetch(new Request('http://medicsyspharmacy.in/products'), env);
  assert.equal(rHttp.status, 301);
  assert.equal(rHttp.headers.get('Location'), 'https://medicsyspharmacy.in/products');

  const rWww = await worker.fetch(new Request('https://www.medicsyspharmacy.in/otc-health-products/'), env);
  assert.equal(rWww.status, 301);
  assert.equal(rWww.headers.get('Location'), 'https://medicsyspharmacy.in/otc-health-products');

  const rCase = await worker.fetch(new Request('https://medicsyspharmacy.in/Doctor-Consultancy/'), env);
  assert.equal(rCase.status, 301);
  assert.equal(rCase.headers.get('Location'), 'https://medicsyspharmacy.in/doctor-consultancy');

  const rIndex = await worker.fetch(new Request('https://medicsyspharmacy.in/index.html'), env);
  assert.equal(rIndex.status, 301);
  assert.equal(rIndex.headers.get('Location'), 'https://medicsyspharmacy.in/');

  // 2. Direct /__pages/* blocked with 404 noindex
  const rHidden = await worker.fetch(new Request('https://medicsyspharmacy.in/__pages/index.html'), env);
  assert.equal(rHidden.status, 404);
  assert.match(rHidden.headers.get('X-Robots-Tag') || '', /noindex/);

  // 3. Unknown URL returns real HTTP 404 + helpful HTML links (no soft 404)
  const r404 = await worker.fetch(new Request('https://medicsyspharmacy.in/nonexistent-medicine-page'), env);
  assert.equal(r404.status, 404);
  assert.match(r404.headers.get('X-Robots-Tag') || '', /noindex,\s*nofollow/);
  const html404 = await r404.text();
  assert.match(html404, /\/products/);
  assert.match(html404, /\/prescription-medicines/);

  // 4. Private HTML routes enforce X-Robots-Tag: noindex, nofollow & strict Referrer-Policy
  for (const privRoute of PRIVATE_NOINDEX_ROUTES) {
    const rPriv = await worker.fetch(
      new Request(`https://medicsyspharmacy.in${privRoute}?token=sensitive123`),
      env
    );
    assert.equal(rPriv.status, 200);
    assert.match(rPriv.headers.get('X-Robots-Tag') || '', /noindex,\s*nofollow/);
    assert.match(rPriv.headers.get('Cache-Control') || '', /no-store/);
    const expectedRef = privRoute === '/scan-qr' ? 'no-referrer' : 'strict-origin-when-cross-origin';
    assert.equal(rPriv.headers.get('Referrer-Policy'), expectedRef);
    const privHtml = await rPriv.text();
    assert.match(privHtml, /<meta[^>]+name="robots"[^>]+noindex/i);
  }

  // 5. /api/* endpoints send X-Robots-Tag: noindex, nofollow
  const rApi = await worker.fetch(new Request('https://medicsyspharmacy.in/api/health'), env);
  assert.equal(rApi.status, 200);
  assert.match(rApi.headers.get('X-Robots-Tag') || '', /noindex,\s*nofollow/);

  // 6. Vite dev modules & source files always pass through cleanly without 404 or 301 mangling
  for (const devPath of ['/@vite/client', '/@react-refresh', '/src/main.jsx', '/node_modules/.vite/deps/react.js?v=1']) {
    const rDev = await worker.fetch(new Request(`http://localhost:5173${devPath}`), env);
    assert.equal(rDev.status, 200, `Expected dev asset ${devPath} to return 200`);
    assert.match(await rDev.text(), /^ASSET:/);
  }

  // 7. Local dev host HTML disables browser caching (no-store) while production host allows caching
  const rLocalHtml = await worker.fetch(new Request('http://localhost:5173/'), env);
  assert.equal(rLocalHtml.status, 200);
  assert.equal(rLocalHtml.headers.get('Cache-Control'), 'no-store');
  const rProdHtml = await worker.fetch(new Request('https://medicsyspharmacy.in/products'), env);
  assert.equal(rProdHtml.status, 200);
  assert.match(rProdHtml.headers.get('Cache-Control') || '', /max-age=300/);
});

test('Phase 1 Edge Dynamic Routes: un-prerendered active product gets edge SEO metadata + SWR cache, discontinued gets 410', async () => {
  const templateHtml = readFileSync(join(PROJECT_ROOT, 'index.html'), 'utf8');
  const origFetch = globalThis.fetch;

  globalThis.fetch = async (input) => {
    const urlStr = typeof input === 'string' ? input : input.url;
    if (urlStr.includes('/rest/v1/products') && urlStr.includes('new-postbuild-syrup')) {
      return new Response(
        JSON.stringify([
          {
            id: '90000000-0000-4000-8000-000000000009',
            category_id: '80000000-0000-4000-8000-000000000008',
            name: 'Cough Relief Syrup',
            slug: 'new-postbuild-syrup',
            sku: 'MED-COUGH-100',
            brand: 'Medicsys',
            dosage_form: 'Syrup',
            pack_size: '100 ml Bottle',
            price: 95,
            mrp: 110,
            stock_count: 18,
            requires_prescription: false,
            image_url: '/images/medicine-bottle.png',
            description: 'Soothing cough formula.',
            is_active: true,
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (urlStr.includes('/rest/v1/categories') && urlStr.includes('80000000-0000-4000-8000-000000000008')) {
      return new Response(
        JSON.stringify([
          {
            id: '80000000-0000-4000-8000-000000000008',
            name: 'Syrups & Tonics',
            slug: 'syrups-tonics',
            is_active: true,
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (urlStr.includes('/rest/v1/products') && urlStr.includes('discontinued-item')) {
      return new Response(
        JSON.stringify([
          {
            id: '90000000-0000-4000-8000-000000000099',
            name: 'Old Medicine',
            slug: 'discontinued-item',
            is_active: false,
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (urlStr.includes('/rest/v1/products') && urlStr.includes('missing-item')) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const env = {
      supabase_url: 'https://demo-project.supabase.co',
      supabase_api: 'sb_publishable_demo_public_key',
      ASSETS: {
        async fetch(req) {
          const p = new URL(req.url).pathname;
          if (p === '/index.html') {
            return new Response(templateHtml, {
              status: 200,
              headers: { 'Content-Type': 'text/html; charset=utf-8' },
            });
          }
          return new Response('Not Found', { status: 404 });
        },
      },
    };

    const resNew = await worker.fetch(
      new Request('https://medicsyspharmacy.in/product/new-postbuild-syrup?utm_source=ig'),
      env
    );
    assert.equal(resNew.status, 200);
    assert.match(resNew.headers.get('Cache-Control') || '', /stale-while-revalidate/);
    const htmlNew = await resNew.text();
    assert.match(htmlNew, /<title>Cough Relief Syrup/i);
    assert.match(
      htmlNew,
      /<link rel="canonical" href="https:\/\/medicsyspharmacy\.in\/product\/new-postbuild-syrup"/i
    );
    assert.match(htmlNew, /"@type":\s*"Product"/);
    assert.match(htmlNew, /data-edge-seo="true"/);
    assert.match(htmlNew, /<h1>Cough Relief Syrup/);

    const resGone = await worker.fetch(
      new Request('https://medicsyspharmacy.in/product/discontinued-item'),
      env
    );
    assert.equal(resGone.status, 410);
    assert.match(resGone.headers.get('X-Robots-Tag') || '', /noindex/);

    const resMissing = await worker.fetch(
      new Request('https://medicsyspharmacy.in/product/missing-item'),
      env
    );
    assert.equal(resMissing.status, 404);
    assert.match(resMissing.headers.get('X-Robots-Tag') || '', /noindex/);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Phase 1 Prerender & Headless Chromium: all public/dynamic routes render non-JS HTML & hydrate cleanly in Chrome', async (t) => {
  const tempDist = mkdtempSync(join(tmpdir(), 'medicsys-p1-dist-'));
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

    const written = await runPrerender({
      projectRoot: PROJECT_ROOT,
      distClientDir: tempDist,
      overrideCatalog: MOCK_CATALOG,
    });

    // All static routes + category + product + 404 prerendered
    assert.equal(written.length, STATIC_PUBLIC_ROUTES.length + 3);
    for (const route of STATIC_PUBLIC_ROUTES) {
      const rel = routeToPrerenderAssetPath(route).replace(/^\/+/, '');
      const fullFile = join(tempDist, rel);
      assert.equal(existsSync(fullFile), true, `Expected prerendered file for ${route}`);
      const html = readFileSync(fullFile, 'utf8');
      assert.match(html, /<noscript>/i);
      assert.match(html, /<script id="medicsys-jsonld" type="application\/ld\+json">/);
      assert.match(html, /data-prerendered="react"/);
    }

    // Homepage prerendered HTML contains all FAQ answers and health tip summaries visibly
    const homeHtml = readFileSync(join(tempDist, '__pages/index.html'), 'utf8');
    assert.match(homeHtml, /class="faq-panel"/);
    assert.match(homeHtml, /class="tip-row-card__note"/);
    assert.match(homeHtml, /Satanpur/);

    server = await startWorkerHttpServer(tempDist);

    if (!hasPythonPlaywright()) {
      t.skip('Python Playwright not installed — skipping browser hydration check');
      return;
    }

    const scriptPath = join(PROJECT_ROOT, 'tests/seo_phase1_browser.py');
    const result = await runPythonScript(scriptPath, [server.url], {
      cwd: PROJECT_ROOT,
      timeoutMs: 120_000,
    });

    if (result.code !== 0) {
      if (result.stdout.includes('NO_BROWSER_BINARY')) {
        t.skip('No Chrome/Edge binary found for headless crawler check');
        return;
      }
      assert.fail(`Phase 1 Chromium verification failed:\n${result.stdout}\n${result.stderr}`);
    }

    const parsed = JSON.parse(result.stdout.trim());
    assert.equal(parsed.ok, true);
    assert.equal(parsed.noJsCount, 11);
    assert.ok(parsed.hydratedCount >= 6);
  } finally {
    if (server) await server.close();
    rmSync(tempDist, { recursive: true, force: true });
  }
});
