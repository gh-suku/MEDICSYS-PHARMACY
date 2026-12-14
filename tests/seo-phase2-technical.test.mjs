import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as viteBuild, createServer as createViteServer } from 'vite';
import react from '@vitejs/plugin-react';

import worker from '../worker/index.js';
import {
  DEFAULT_OG_IMAGE_HEIGHT,
  DEFAULT_OG_IMAGE_WIDTH,
  PRIVATE_NOINDEX_ROUTES,
  STATIC_PUBLIC_ROUTES,
  getRouteMeta,
} from '../src/seo/routeMeta.js';
import { runPrerender } from '../scripts/prerender.mjs';
import { theme } from '../src/theme/theme.js';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

function contrastRatioHex(fgHex, bgHex) {
  const lum = (hex) => {
    const clean = hex.replace('#', '');
    const channels = [0, 2, 4].map((idx) => {
      const v = parseInt(clean.slice(idx, idx + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const l1 = lum(fgHex);
  const l2 = lum(bgHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('Phase 2 Meta: every indexable page has unique <=60 title, unique <=155 description, OG 1200x630 & Rx Option A safety', () => {
  const seenTitles = new Set();
  const seenDescs = new Set();

  for (const route of STATIC_PUBLIC_ROUTES) {
    const meta = getRouteMeta({ pathname: route });
    assert.ok(meta.title.length >= 15 && meta.title.length <= 60, `Title length out of bounds on ${route}: ${meta.title}`);
    assert.ok(meta.description.length >= 50 && meta.description.length <= 155, `Description length out of bounds on ${route}: ${meta.description}`);
    assert.equal(meta.description.endsWith('…'), false, `Static route ${route} description truncated with ellipsis`);
    assert.equal(seenTitles.has(meta.title), false, `Duplicate title on ${route}: ${meta.title}`);
    assert.equal(seenDescs.has(meta.description), false, `Duplicate description on ${route}`);
    seenTitles.add(meta.title);
    seenDescs.add(meta.description);

    assert.equal(meta.ogLocale, 'en_IN');
    assert.equal(meta.twitterCard, 'summary_large_image');
    assert.equal(meta.ogImage, 'https://medicsyspharmacy.in/images/og-medicsys.png');
    assert.equal(meta.ogImageWidth, DEFAULT_OG_IMAGE_WIDTH);
    assert.equal(meta.ogImageHeight, DEFAULT_OG_IMAGE_HEIGHT);
    assert.equal(meta.preloadHero, route === '/');
  }

  // Category meta
  const catMeta = getRouteMeta({
    pathname: '/category/fever-pain',
    category: { slug: 'fever-pain', name: 'Fever & Pain' },
  });
  assert.ok(catMeta.title.length <= 60);
  assert.match(catMeta.title, /Fever & Pain Online in Samastipur/i);

  // OTC vs Option A Prescription Product meta
  const otcMeta = getRouteMeta({
    pathname: '/product/cetaphil-cleanser',
    product: {
      slug: 'cetaphil-cleanser',
      name: 'Cetaphil Cleanser',
      packSize: '125 ml',
      price: 399,
      stockCount: 10,
      requiresPrescription: false,
    },
  });
  assert.ok(otcMeta.title.length <= 60);
  assert.match(otcMeta.title, /Price & Uses/i);
  assert.equal(otcMeta.robots, 'index, follow');

  const rxMeta = getRouteMeta({
    pathname: '/product/amoxicillin-500',
    product: {
      slug: 'amoxicillin-500',
      name: 'Amoxicillin 500mg',
      packSize: '10 Capsules',
      price: 95,
      stockCount: 20,
      requiresPrescription: true,
    },
  });
  assert.equal(rxMeta.robots, 'index, follow');
  assert.ok(rxMeta.title.length <= 60);
  assert.match(rxMeta.title, /Amoxicillin 500mg/i);
  assert.doesNotMatch(rxMeta.title, /–\s*Price\s*&?\s*\|/i);
  assert.match(rxMeta.description, /prescription required/i);
  const rxProd = rxMeta.jsonLd['@graph'].find((n) => n['@type'] === 'Product');
  assert.ok(rxProd);
  assert.equal(rxProd.offers, undefined, 'Rx products omit promotional offers in JSON-LD');
});

test('Phase 2 Assets: optimized AVIF/WebP images, 1200x630 PNG OG image, favicons & manifest exist', () => {
  const requiredFiles = [
    'public/favicon.ico',
    'public/favicon-16x16.png',
    'public/favicon-32x32.png',
    'public/apple-touch-icon.png',
    'public/manifest.webmanifest',
    'public/_headers',
    'public/images/og-medicsys.png',
    'public/images/icon-192.png',
    'public/images/icon-512.png',
    'public/images/doctor.avif',
    'public/images/doctor.webp',
    'public/images/doctor-560.avif',
    'public/images/doctor-560.webp',
    'public/images/family-health.avif',
    'public/images/family-health.webp',
    'public/images/medicine-bottle.avif',
    'public/images/medicine-bottle.webp',
  ];
  for (const rel of requiredFiles) {
    assert.equal(existsSync(join(PROJECT_ROOT, rel)), true, `Missing asset: ${rel}`);
  }

  // Verify substantial byte reduction vs original 1.57 MB hero PNG
  assert.ok(statSync(join(PROJECT_ROOT, 'public/images/doctor-560.avif')).size < 60_000);
  assert.ok(statSync(join(PROJECT_ROOT, 'public/images/doctor.avif')).size < 120_000);
  assert.ok(statSync(join(PROJECT_ROOT, 'public/images/family-health.avif')).size < 50_000);
  assert.ok(statSync(join(PROJECT_ROOT, 'public/images/medicine-bottle.avif')).size < 35_000);

  const manifest = JSON.parse(readFileSync(join(PROJECT_ROOT, 'public/manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.lang, 'en-IN');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);

  const indexHtml = readFileSync(join(PROJECT_ROOT, 'index.html'), 'utf8');
  assert.match(indexHtml, /<html\s+lang="en-IN">/i);
  assert.match(indexHtml, /name="theme-color"/i);
  assert.match(indexHtml, /rel="manifest"\s+href="\/manifest\.webmanifest"/i);
  assert.match(indexHtml, /rel="apple-touch-icon"/i);
  assert.match(indexHtml, /media="print"\s+onload="this\.media='all'"/i);
  assert.equal(/checkout\.razorpay\.com|turnstile/i.test(indexHtml), false);
});

test('Phase 2 Contrast Tokens: derived button and badge tokens meet WCAG AA >= 4.5:1 against white', async () => {
  const assigned = new Map();
  const prevDoc = globalThis.document;
  globalThis.document = {
    documentElement: {
      style: {
        setProperty(k, v) {
          assigned.set(k, v);
        },
      },
    },
  };
  const vite = await createViteServer({
    root: PROJECT_ROOT,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
  });
  try {
    const { applyThemeTokens } = await vite.ssrLoadModule('/src/theme/ThemeProvider.jsx');
    applyThemeTokens(theme);
  } finally {
    globalThis.document = prevDoc;
    await vite.close();
  }

  const primaryContrast = assigned.get('--color-primary-contrast');
  const accentContrast = assigned.get('--color-accent-contrast');
  assert.match(primaryContrast, /^#[0-9a-f]{6}$/i);
  assert.match(accentContrast, /^#[0-9a-f]{6}$/i);
  assert.ok(contrastRatioHex(primaryContrast, '#FFFFFF') >= 4.5, `Primary contrast ${primaryContrast} below 4.5:1`);
  assert.ok(contrastRatioHex(accentContrast, '#FFFFFF') >= 4.5, `Accent contrast ${accentContrast} below 4.5:1`);
});

test('Phase 2 Robots & Dynamic Split Sitemaps: only canonical 200 URLs indexed; private & parameterized routes excluded', async () => {
  const robots = readFileSync(join(PROJECT_ROOT, 'public/robots.txt'), 'utf8');
  for (const dis of ['/admin', '/api/', '/scan-qr', '/checkout', '/login', '/signup', '/account', '/profile', '/error']) {
    assert.ok(robots.includes(`Disallow: ${dis}`), `robots.txt missing Disallow: ${dis}`);
  }
  assert.match(robots, /Disallow:\s*\/\*\?\*cart=/i);
  assert.match(robots, /Sitemap:\s*https:\/\/medicsyspharmacy\.in\/sitemap\.xml/i);

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const urlStr = typeof input === 'string' ? input : input.url;
    if (urlStr.includes('/rest/v1/categories')) {
      return new Response(
        JSON.stringify([
          { slug: 'fever-pain', is_active: true, updated_at: '2026-12-10T10:00:00Z' },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (urlStr.includes('/rest/v1/products')) {
      return new Response(
        JSON.stringify([
          { slug: 'paracetamol-500', is_active: true, updated_at: '2026-12-12T10:00:00Z' },
          { slug: 'amoxicillin-rx', is_active: true, updated_at: '2026-12-13T10:00:00Z' },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const env = {
      supabase_url: 'https://demo-project.supabase.co',
      supabase_api: 'sb_publishable_demo_public_key',
    };

    const idxRes = await worker.fetch(new Request('https://medicsyspharmacy.in/sitemap.xml'), env);
    assert.equal(idxRes.status, 200);
    assert.match(idxRes.headers.get('Content-Type') || '', /application\/xml/);
    const idxXml = await idxRes.text();
    assert.match(idxXml, /<sitemapindex/);
    assert.match(idxXml, /sitemap-pages\.xml/);
    assert.match(idxXml, /sitemap-categories\.xml/);
    assert.match(idxXml, /sitemap-products\.xml/);

    const pagesRes = await worker.fetch(new Request('https://medicsyspharmacy.in/sitemap-pages.xml'), env);
    assert.equal(pagesRes.status, 200);
    const pagesXml = await pagesRes.text();
    for (const r of STATIC_PUBLIC_ROUTES) {
      const expectedLoc = r === '/' ? 'https://medicsyspharmacy.in/' : `https://medicsyspharmacy.in${r}`;
      assert.ok(pagesXml.includes(`<loc>${expectedLoc}</loc>`), `Missing ${expectedLoc} in sitemap-pages.xml`);
    }
    for (const priv of PRIVATE_NOINDEX_ROUTES) {
      assert.equal(pagesXml.includes(priv), false, `Private route ${priv} leaked into sitemap-pages.xml`);
    }

    const catsRes = await worker.fetch(new Request('https://medicsyspharmacy.in/sitemap-categories.xml'), env);
    const catsXml = await catsRes.text();
    assert.match(catsXml, /https:\/\/medicsyspharmacy\.in\/category\/fever-pain/);
    assert.match(catsXml, /2026-12-10/);

    const prodsRes = await worker.fetch(new Request('https://medicsyspharmacy.in/sitemap-products.xml'), env);
    const prodsXml = await prodsRes.text();
    assert.match(prodsXml, /https:\/\/medicsyspharmacy\.in\/product\/paracetamol-500/);
    assert.match(prodsXml, /https:\/\/medicsyspharmacy\.in\/product\/amoxicillin-rx/);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Phase 2 Built Prerender & Headless Accessibility: picture/preload, single H1, sequential headings, breadcrumbs & labels', async (t) => {
  const tempDist = mkdtempSync(join(tmpdir(), 'medicsys-p2-dist-'));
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

    await runPrerender({
      projectRoot: PROJECT_ROOT,
      distClientDir: tempDist,
      overrideCatalog: {
        source: 'phase2-fixture',
        categories: [
          {
            id: 'cat-1',
            name: 'Skin Cleanser',
            slug: 'skin-cleanser',
            badge: 'Gentle Care',
            subtitle: 'Daily gentle cleansers.',
            description: 'Shop gentle skin cleansers.',
            imageUrl: '/images/products/personal-care.svg',
            displayOrder: 1,
            isActive: true,
            productCount: 1,
          },
        ],
        products: [
          {
            id: 'prod-1',
            categoryId: 'cat-1',
            categorySlug: 'skin-cleanser',
            categoryName: 'Skin Cleanser',
            name: 'Gentle Wash',
            slug: 'gentle-wash',
            sku: 'MED-GW-1',
            brand: 'Medicsys',
            dosageForm: 'Liquid',
            packSize: '125 ml',
            price: 250,
            mrp: 300,
            stockCount: 12,
            requiresPrescription: false,
            imageUrl: '/images/products/personal-care.svg',
            description: 'Soap-free daily gentle cleanser.',
            isActive: true,
          },
        ],
        doctors: [],
        doctorSlots: [],
        labTests: [],
        labSlots: [],
      },
    });

    const homeHtml = readFileSync(join(tempDist, '__pages/index.html'), 'utf8');
    assert.match(homeHtml, /<link rel="preload" as="image" href="\/images\/doctor-560\.avif"/);
    assert.match(homeHtml, /<picture>[\s\S]*doctor-560\.avif[\s\S]*fetchpriority="high"/i);
    assert.match(homeHtml, /loading="lazy"/i);
    assert.match(homeHtml, /width="1124"\s+height="1399"/i);
    assert.equal(/checkout\.razorpay\.com|turnstile/i.test(homeHtml), false);

    const innerHtml = readFileSync(join(tempDist, '__pages/products.html'), 'utf8');
    assert.equal(innerHtml.includes('doctor-560.avif'), false, 'Inner page must not preload unused hero image');
    assert.match(innerHtml, /aria-label="Breadcrumb"/i);

    // Verify sitemaps written at build time cleanly
    assert.equal(existsSync(join(tempDist, 'sitemap.xml')), true);
    assert.match(readFileSync(join(tempDist, 'sitemap-products.xml'), 'utf8'), /gentle-wash/);

    const mimeByExt = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.avif': 'image/avif',
      '.ico': 'image/x-icon',
      '.webmanifest': 'application/manifest+json; charset=utf-8',
      '.xml': 'application/xml; charset=utf-8',
    };
    const env = {
      ASSETS: {
        async fetch(req) {
          const p = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '') || 'index.html';
          const safe = normalize(p).replace(/^(\.\.[\\/])+/, '');
          const full = join(tempDist, safe);
          if (!existsSync(full)) return new Response('Not Found', { status: 404 });
          return new Response(readFileSync(full), {
            status: 200,
            headers: { 'Content-Type': mimeByExt[extname(full).toLowerCase()] || 'application/octet-stream' },
          });
        },
      },
    };

    server = http.createServer(async (req, res) => {
      const workerRes = await worker.fetch(new Request(`http://${req.headers.host || '127.0.0.1'}${req.url || '/'}`), env);
      const out = {};
      workerRes.headers.forEach((v, k) => {
        out[k] = v;
      });
      res.writeHead(workerRes.status, out);
      res.end(Buffer.from(await workerRes.arrayBuffer()));
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // Verify immutable Cache-Control on /assets/*.js
    const assetMatch = homeHtml.match(/\/assets\/[^"']+\.js/);
    assert.ok(assetMatch);
    const assetRes = await fetch(`${baseUrl}${assetMatch[0]}`);
    assert.equal(assetRes.status, 200);
    assert.match(assetRes.headers.get('Cache-Control') || '', /immutable/);

    // Check Python Playwright availability for DOM heading order & unlabeled input check
    let hasPy = false;
    try {
      execFileSync('python', ['-c', 'import playwright'], { stdio: 'ignore' });
      hasPy = true;
    } catch {
      hasPy = false;
    }
    if (!hasPy) {
      t.skip('Python Playwright unavailable');
      return;
    }

    const pyCode = `
import json, os, sys
from playwright.sync_api import sync_playwright
exe = next((p for p in [
  os.environ.get("CHROME_BIN", ""),
  r"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  r"C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  r"C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
] if p and os.path.exists(p)), None)
if not exe:
  print("NO_BROWSER")
  sys.exit(2)
with sync_playwright() as p:
  b = p.chromium.launch(executable_path=exe, headless=True)
  c = b.new_context(viewport={"width": 1280, "height": 800})
  pg = c.new_page()
  for r in ["/", "/products", "/category/skin-cleanser", "/product/gentle-wash", "/prescription-medicines", "/doctor-consultancy", "/lab-tests", "/otc-health-products", "/privacy-policy"]:
    pg.goto(sys.argv[1] + r, wait_until="domcontentloaded")
    pg.wait_for_timeout(120)
    res = pg.evaluate("""() => {
      const hs = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6')).map(e => Number(e.tagName.slice(1)));
      let skipped = [];
      for (let i = 1; i < hs.length; i++) {
        if (hs[i] - hs[i-1] > 1) skipped.push(hs[i-1] + '->' + hs[i]);
      }
      const controls = Array.from(document.querySelectorAll('input,select,textarea')).filter(el => {
        const s = window.getComputedStyle(el);
        return el.type !== 'hidden' && s.display !== 'none' && s.visibility !== 'hidden';
      });
      const unlabeled = controls.filter(el => {
        const hasAria = (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || '').trim();
        const hasLabel = el.closest('label') || (el.id && document.querySelector('label[for="' + el.id + '"]'));
        return !hasAria && !hasLabel;
      }).map(el => el.outerHTML.slice(0, 80));
      return {
        lang: document.documentElement.getAttribute('lang'),
        h1: document.querySelectorAll('h1').length,
        skipped,
        unlabeled,
        hasBreadcrumbs: Boolean(document.querySelector('nav[aria-label="Breadcrumb"]')),
      };
    }""")
    assert res["lang"] == "en-IN", f"Bad lang on {r}: {res['lang']}"
    assert res["h1"] == 1, f"Expected 1 h1 on {r}, got {res['h1']}"
    assert len(res["skipped"]) == 0, f"Skipped heading levels on {r}: {res['skipped']}"
    assert len(res["unlabeled"]) == 0, f"Unlabeled inputs on {r}: {res['unlabeled']}"
    if r != "/":
      assert res["hasBreadcrumbs"], f"Missing visible breadcrumbs on {r}"
  b.close()
print(json.dumps({"ok": True}))
`;
    const pyOut = await new Promise((resolvePromise, rejectPromise) => {
      const ch = spawn('python', ['-c', pyCode, baseUrl], { cwd: PROJECT_ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '', err = '';
      ch.stdout.on('data', (d) => (out += d.toString()));
      ch.stderr.on('data', (d) => (err += d.toString()));
      ch.on('close', (code) => resolvePromise({ code, out, err }));
      ch.on('error', rejectPromise);
    });
    if (pyOut.code === 2 && pyOut.out.includes('NO_BROWSER')) {
      t.skip('No Chrome/Edge binary');
      return;
    }
    assert.equal(pyOut.code, 0, `Phase 2 Chromium check failed:\n${pyOut.out}\n${pyOut.err}`);
  } finally {
    if (server) await new Promise((r) => server.close(r));
    rmSync(tempDist, { recursive: true, force: true });
  }
});
