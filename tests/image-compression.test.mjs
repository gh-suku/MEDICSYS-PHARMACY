import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as viteBuild } from 'vite';
import react from '@vitejs/plugin-react';

import {
  calculateProportionalDimensions,
  chooseOutputMimeType,
  compressImageForUpload,
  detectAlphaTransparency,
  formatByteSize,
  IMAGE_COMPRESSION_PRESETS,
  minifySvgText,
  replaceExtensionForMime,
} from '../src/utils/imageCompression.js';
import { uploadImageToSupabaseBucket } from '../worker/lib/supabase.js';
import { DELIVERY_CONFIG } from '../src/data/catalogDefaults.js';

const MOCK_ADMIN_CATEGORY = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Tablets & Capsules',
  slug: 'tablets-capsules',
  badge: 'Essential Care',
  subtitle: 'Oral formulations',
  description: 'Admin-added pharmacy category.',
  imageUrl: '/images/products/tablets-capsules.svg',
  displayOrder: 1,
  isActive: true,
};

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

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

// ============================================================================
// Pure Unit Tests for Compression Algorithm & Ratio Preservation
// ============================================================================

test('ImageCompression: proportional dimension calculator strictly preserves aspect ratio and never upscales', () => {
  // Wide landscape 16:9 (3200x1800 -> 1200x675)
  const wide = calculateProportionalDimensions(3200, 1800, 1200);
  assert.equal(wide.width, 1200);
  assert.equal(wide.height, 675);
  assert.equal(wide.resized, true);
  assert.ok(Math.abs(wide.width / wide.height - 3200 / 1800) < 0.001);

  // Tall portrait 2:3 (1600x2400 -> 800x1200)
  const tall = calculateProportionalDimensions(1600, 2400, 1200);
  assert.equal(tall.width, 800);
  assert.equal(tall.height, 1200);
  assert.equal(tall.resized, true);
  assert.ok(Math.abs(tall.width / tall.height - 1600 / 2400) < 0.001);

  // Category preset cap (800px) on ultra-wide 21:9 (2520x1080 -> 800x343)
  const ultraWide = calculateProportionalDimensions(2520, 1080, 800);
  assert.equal(ultraWide.width, 800);
  assert.equal(ultraWide.height, 343);
  assert.ok(Math.abs(ultraWide.width / ultraWide.height - 2520 / 1080) < 0.01);

  // Small image is NEVER upscaled
  const small = calculateProportionalDimensions(400, 250, 1200);
  assert.deepEqual(small, { width: 400, height: 250, scale: 1, resized: false });

  // Invalid dimensions fail safely
  assert.throws(() => calculateProportionalDimensions(0, 500, 1200), /invalid dimensions/i);
  assert.throws(() => calculateProportionalDimensions(-10, 500, 1200), /invalid dimensions/i);
});

test('ImageCompression: transparency detection, output MIME choice, filename mapping, and SVG minification', async () => {
  const opaqueBuf = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]);
  assert.equal(detectAlphaTransparency(opaqueBuf), false);

  const transparentBuf = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 120]);
  assert.equal(detectAlphaTransparency(transparentBuf), true);

  assert.equal(
    chooseOutputMimeType({ inputMimeType: 'image/svg+xml', hasTransparency: true, supportsWebp: true }),
    'image/svg+xml'
  );
  assert.equal(
    chooseOutputMimeType({ inputMimeType: 'image/png', hasTransparency: true, supportsWebp: true }),
    'image/webp'
  );
  assert.equal(
    chooseOutputMimeType({ inputMimeType: 'image/png', hasTransparency: true, supportsWebp: false }),
    'image/png'
  );
  assert.equal(
    chooseOutputMimeType({ inputMimeType: 'image/png', hasTransparency: false, supportsWebp: false }),
    'image/jpeg'
  );

  assert.equal(replaceExtensionForMime('photo.jpg', 'image/webp'), 'photo.webp');
  assert.equal(replaceExtensionForMime('my.product.png', 'image/jpeg'), 'my.product.jpg');
  assert.equal(replaceExtensionForMime('icon', 'image/svg+xml'), 'icon.svg');

  assert.equal(formatByteSize(512), '512 B');
  assert.equal(formatByteSize(15360), '15 KB');
  assert.equal(formatByteSize(1_572_864), '1.50 MB');

  const noisySvg = `
    <!-- large XML comment block to strip -->
    <svg xmlns="http://www.w3.org/2000/svg"   viewBox="0 0 100 100">
      <rect   x="10"   y="10" width="80" height="80" />
    </svg>
  `;
  const svgFile = new File([noisySvg], 'pill.svg', { type: 'image/svg+xml' });
  const compressedSvg = await compressImageForUpload(svgFile, { preset: 'product' });
  assert.equal(compressedSvg.compressed, true);
  assert.ok(compressedSvg.compressedBytes < compressedSvg.originalBytes);
  assert.ok(minifySvgText(noisySvg).includes('viewBox="0 0 100 100"'));

  await assert.rejects(
    () => compressImageForUpload(new File(['abc'], 'bad.gif', { type: 'image/gif' })),
    /JPEG, PNG, WebP, or SVG/
  );
  assert.ok(IMAGE_COMPRESSION_PRESETS.product.targetMaxBytes <= 350 * 1024);
});

test('Worker Storage: SVG upload compacts XML whitespace/comments and sets immutable Cache-Control', async () => {
  const originalFetch = globalThis.fetch;
  let uploadedBody = null;
  let uploadedHeaders = null;

  globalThis.fetch = async (_url, init) => {
    uploadedHeaders = init.headers;
    uploadedBody = new TextDecoder().decode(init.body);
    return new Response(JSON.stringify({ Key: 'ok' }), { status: 200 });
  };

  try {
    const rawSvg = '<!-- comment --><svg viewBox="0 0 24 24">   <circle cx="12" cy="12" r="10"/>   </svg>';
    const file = new File([rawSvg], 'badge.svg', { type: 'image/svg+xml' });
    await uploadImageToSupabaseBucket({
      url: 'https://demo-project.supabase.co',
      secretKey: 'sb_secret_demo',
      folder: 'categories',
      slugHint: 'badge',
      file,
    });
    assert.equal(uploadedBody, '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>');
    assert.equal(uploadedHeaders['Cache-Control'], '31536000');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// ============================================================================
// Real Chrome E2E: Canvas Image Compression Upload + Aspect Ratio & No-Crop UI
// ============================================================================

test('ImageCompression E2E: browser compresses wide & tall uploads proportionally and renders uncropped', async (t) => {
  if (!hasPythonPlaywright()) {
    t.skip('Python Playwright is not installed in this environment');
    return;
  }

  const tempDist = mkdtempSync(join(tmpdir(), 'medicsys-img-dist-'));
  let server = null;
  const uploadedStorage = new Map();
  const createdProducts = [];
  const uploadedProductSizes = [];

  try {
    await viteBuild({
      root: PROJECT_ROOT,
      configFile: false,
      plugins: [react()],
      logLevel: 'silent',
      build: { outDir: tempDist, emptyOutDir: true },
    });

    server = await new Promise((resolveServer) => {
      const srv = http.createServer(async (req, res) => {
        const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
        const sendJson = (obj, status = 200) => {
          res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify(obj));
        };

        if (pathname === '/api/catalog' || pathname === '/api/catalog/home') {
          return sendJson({
            ok: true,
            source: 'supabase',
            supabaseConfigured: true,
            supabaseTablesReady: true,
            deliveryConfig: DELIVERY_CONFIG,
            categories: [MOCK_ADMIN_CATEGORY],
            categoriesTotal: 1,
            categoriesHasMore: false,
            products: createdProducts.slice(0, 3),
            productsTotal: createdProducts.length,
            productsHasMore: createdProducts.length > 3,
          });
        }
        if (pathname === '/api/catalog/products') {
          return sendJson({
            ok: true,
            source: 'supabase',
            supabaseConfigured: true,
            supabaseTablesReady: true,
            items: createdProducts.slice(0, 3),
            products: createdProducts.slice(0, 3),
            total: createdProducts.length,
            offset: 0,
            limit: 3,
            hasMore: createdProducts.length > 3,
          });
        }
        if (pathname === '/api/catalog/categories') {
          return sendJson({
            ok: true,
            source: 'supabase',
            supabaseConfigured: true,
            supabaseTablesReady: true,
            items: [MOCK_ADMIN_CATEGORY],
            categories: [MOCK_ADMIN_CATEGORY],
            total: 1,
            offset: 0,
            limit: 3,
            hasMore: false,
          });
        }
        if (pathname === '/api/auth/me') return sendJson({ ok: true, authenticated: false, user: null });
        if (pathname === '/api/auth/config' || pathname === '/api/admin/config') {
          return sendJson({ ok: true, turnstileSiteKey: '1x00000000000000000000AA' });
        }
        if (pathname === '/api/admin/me') {
          return sendJson({
            ok: true,
            authenticated: true,
            admin: { id: 'a1', fullName: 'Raju Kumar', email: 'admin@medicsyspharmacy.in', role: 'admin' },
          });
        }
        if (pathname === '/api/admin/overview') {
          return sendJson({
            ok: true,
            countsOnly: true,
            admin: { id: 'a1', fullName: 'Raju Kumar', email: 'admin@medicsyspharmacy.in', role: 'admin' },
            supabase: { urlConfigured: true, hasReadAccess: true, hasWriteAccess: true, tablesReady: true, servicesTablesReady: true, bucketName: 'medicsys-catalog' },
            counts: { categories: 1, products: createdProducts.length, orders: 0, doctors: 0, doctorBookings: 0, labTests: 0, labBookings: 0, physiotherapyServices: 0, physiotherapyBookings: 0, vaccinationServices: 0, vaccinationBookings: 0, prescriptions: 0, prescriptionsNew: 0, deliveryStaff: 0, deliveryStaffActive: 0, registeredUsers: 0 },
            categories: [MOCK_ADMIN_CATEGORY],
            products: createdProducts,
            doctors: [],
            doctorSlots: [],
            doctorBookings: [],
            labTests: [],
            labSlots: [],
            labBookings: [],
            orders: [],
          });
        }
        if (pathname === '/api/admin/options/categories') {
          return sendJson({
            ok: true,
            resource: 'categories',
            options: [{ id: MOCK_ADMIN_CATEGORY.id, name: MOCK_ADMIN_CATEGORY.name, slug: MOCK_ADMIN_CATEGORY.slug }],
          });
        }
        if (pathname === '/api/admin/list/products') {
          return sendJson({
            ok: true,
            resource: 'products',
            items: createdProducts.slice(0, 3),
            total: createdProducts.length,
            offset: 0,
            limit: 3,
            hasMore: createdProducts.length > 3,
            tablesReady: true,
          });
        }
        if (pathname === '/api/admin/list/categories') {
          return sendJson({
            ok: true,
            resource: 'categories',
            items: [MOCK_ADMIN_CATEGORY],
            total: 1,
            offset: 0,
            limit: 3,
            hasMore: false,
            tablesReady: true,
          });
        }
        if (pathname.startsWith('/api/admin/list/') || pathname.startsWith('/api/admin/options/')) {
          return sendJson({ ok: true, items: [], options: [], total: 0, offset: 0, limit: 3, hasMore: false, tablesReady: true });
        }

        if (pathname === '/api/admin/products' && req.method === 'POST') {
          const chunks = [];
          for await (const c of req) chunks.push(c);
          const rawBuf = Buffer.concat(chunks);
          const contentType = req.headers['content-type'] || '';
          const fakeReq = new Request('http://127.0.0.1/api/admin/products', {
            method: 'POST',
            headers: { 'Content-Type': contentType },
            body: rawBuf,
          });
          const form = await fakeReq.formData();
          const name = String(form.get('name') || 'Uploaded');
          const price = Number(form.get('price') || 100);
          const imgFile = form.get('imageFile');
          const imgBytes = Buffer.from(await imgFile.arrayBuffer());
          const imgPath = `/mock-bucket/${createdProducts.length}-${imgFile.name}`;
          uploadedStorage.set(imgPath, { bytes: imgBytes, mime: imgFile.type });
          uploadedProductSizes.push({ name, bytes: imgBytes.byteLength, mime: imgFile.type });

          const created = {
            id: `uploaded-${createdProducts.length}`,
            categoryId: MOCK_ADMIN_CATEGORY.id,
            categorySlug: MOCK_ADMIN_CATEGORY.slug,
            categoryName: MOCK_ADMIN_CATEGORY.name,
            name,
            slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
            sku: `SKU-${createdProducts.length}`,
            brand: 'Medicsys Care',
            price,
            mrp: price,
            stockCount: 25,
            requiresPrescription: false,
            imageUrl: imgPath,
          };
          createdProducts.unshift(created);
          return sendJson({ ok: true, product: created }, 201);
        }

        if (uploadedStorage.has(pathname)) {
          const item = uploadedStorage.get(pathname);
          res.writeHead(200, { 'Content-Type': item.mime });
          res.end(item.bytes);
          return;
        }

        const safePath = normalize(pathname).replace(/^(\.\.[/\\])+/, '');
        let targetFile = join(tempDist, safePath === '/' ? 'index.html' : safePath);
        if (!existsSync(targetFile) || !extname(targetFile)) {
          targetFile = join(tempDist, 'index.html');
        }
        const ext = extname(targetFile).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        res.end(readFileSync(targetFile));
      });

      srv.listen(0, '127.0.0.1', () => {
        const addr = srv.address();
        resolveServer({
          url: `http://127.0.0.1:${addr.port}`,
          close: () => new Promise((r) => srv.close(r)),
        });
      });
    });

    const result = await runPythonScript(join(PROJECT_ROOT, 'tests/image_compression_e2e.py'), [server.url], {
      cwd: PROJECT_ROOT,
      timeoutMs: 180_000, // 3 minutes for slower systems under load
    });

    if (result.code !== 0) {
      if (result.stdout.includes('NO_BROWSER_BINARY')) {
        t.skip('No Chrome/Edge binary found for E2E image compression test');
        return;
      }
      assert.fail(`Image compression E2E failed:\n${result.stdout}\n${result.stderr}`);
    }

    const parsed = JSON.parse(result.stdout.trim());
    assert.equal(parsed.ok, true);
    assert.equal(uploadedProductSizes.length, 2);

    // Verify compressed payloads actually uploaded are drastically smaller than raw originals & <= 350 KB
    assert.ok(uploadedProductSizes[0].bytes < parsed.wideOriginalBytes);
    assert.ok(uploadedProductSizes[0].bytes <= 350 * 1024);
    assert.equal(uploadedProductSizes[0].mime, 'image/webp');

    assert.ok(uploadedProductSizes[1].bytes < parsed.tallOriginalBytes);
    assert.ok(uploadedProductSizes[1].bytes <= 350 * 1024);
    assert.equal(uploadedProductSizes[1].mime, 'image/webp');
  } finally {
    if (server) await server.close();
    rmSync(tempDist, { recursive: true, force: true });
  }
});
