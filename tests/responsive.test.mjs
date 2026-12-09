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
  DELIVERY_CONFIG,
  STARTER_CATEGORIES,
  STARTER_PRODUCTS,
} from '../src/data/catalogDefaults.js';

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
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function assertBalancedBraces(cssText, label) {
  let depth = 0;
  for (let i = 0; i < cssText.length; i += 1) {
    const ch = cssText[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      assert.ok(depth >= 0, `Unexpected closing brace in ${label} at char ${i}`);
    }
  }
  assert.equal(depth, 0, `Unclosed CSS brace block in ${label}`);
}

function startStaticAndMockApiServer(clientRootDir) {
  return new Promise((resolveServer) => {
    const server = http.createServer(async (req, res) => {
      const reqUrl = new URL(req.url, 'http://127.0.0.1');
      const { pathname } = reqUrl;
      const cookies = req.headers.cookie || '';

      const sendJson = (obj, status = 200) => {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(obj));
      };

      if (pathname === '/api/catalog') {
        return sendJson({
          ok: true,
          source: 'starter-fallback',
          deliveryConfig: DELIVERY_CONFIG,
          paymentConfig: { razorpayConfigured: true, razorpayMode: 'test' },
          categories: STARTER_CATEGORIES,
          products: STARTER_PRODUCTS,
        });
      }

      if (pathname === '/api/auth/config' || pathname === '/api/admin/config') {
        return sendJson({ ok: true, turnstileSiteKey: '1x00000000000000000000AA' });
      }

      if (pathname === '/api/auth/me') {
        return sendJson({ ok: true, authenticated: false, user: null });
      }

      if (pathname === '/api/admin/me') {
        if (cookies.includes('mock_admin=1')) {
          return sendJson({
            ok: true,
            authenticated: true,
            admin: { id: 'admin-1', fullName: 'Raju Kumar', email: 'admin@medicsyspharmacy.in', role: 'admin' },
          });
        }
        return sendJson({ ok: true, authenticated: false, admin: null });
      }

      if (pathname === '/api/admin/overview') {
        return sendJson({
          ok: true,
          admin: { id: 'admin-1', fullName: 'Raju Kumar', email: 'admin@medicsyspharmacy.in', role: 'admin' },
          supabase: { urlConfigured: true, hasReadAccess: true, hasWriteAccess: true, tablesReady: true, bucketName: 'medicsys-catalog' },
          categories: STARTER_CATEGORIES,
          products: STARTER_PRODUCTS,
          orders: [
            {
              id: 'ord-1',
              order_number: 'MED-20261208-ABC123',
              customer_name: 'Ramesh Kumar',
              customer_phone: '+919876543210',
              fulfillment_type: 'delivery',
              distance_km: 3,
              payment_method: 'razorpay',
              payment_status: 'paid',
              payment_reference: 'pay_mock_987654',
              total_inr: 245,
              delivery_fee_inr: 60,
              address_line: 'Ward 4, Satanpur',
            },
          ],
        });
      }

      if (pathname === '/api/payments/razorpay/order' && req.method === 'POST') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        const subtotal = (body.items || []).reduce((sum, i) => sum + Number(i.price || 0) * Number(i.quantity || 1), 0);
        const deliveryFee = body.fulfillmentType === 'delivery' ? Number(body.distanceKm || 0) * 20 : 0;
        const total = subtotal + deliveryFee;
        return sendJson(
          {
            ok: true,
            keyId: 'rzp_test_responsive_e2e',
            mode: 'test',
            razorpayOrderId: 'order_ResponsiveE2E01',
            amount: Math.round(total * 100),
            currency: 'INR',
            orderNumber: 'MED-20261209-E2E001',
            checkoutToken: 'MED-20261209-E2E001.9999999999999.' + 'a'.repeat(64),
          },
          201
        );
      }

      if (pathname === '/api/orders' && req.method === 'POST') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        const subtotal = (body.items || []).reduce((sum, i) => sum + Number(i.price || 0) * Number(i.quantity || 1), 0);
        const deliveryFee = body.fulfillmentType === 'delivery' ? Number(body.distanceKm || 0) * 20 : 0;
        const isRazorpay = body.paymentMethod === 'razorpay';
        return sendJson(
          {
            ok: true,
            persistedToSupabase: true,
            order: {
              id: 'order-mock-1',
              orderNumber: 'MED-20261209-E2E001',
              customerName: body.customerName || 'Customer',
              customerPhone: body.customerPhone || '9876543210',
              fulfillmentType: body.fulfillmentType || 'pickup',
              paymentMethod: body.paymentMethod || 'offline',
              paymentStatus: isRazorpay ? 'paid' : 'pending',
              paymentReference: body.razorpayPaymentId || 'OFFLINE-PAY',
              razorpayOrderId: body.razorpayOrderId || '',
              addressLine: body.addressLine || `Store Counter Pickup — ${DELIVERY_CONFIG.storeAddress}`,
              landmark: body.landmark || '',
              distanceKm: body.distanceKm || 0,
              subtotalInr: subtotal,
              deliveryFeeInr: deliveryFee,
              totalInr: subtotal + deliveryFee,
              items: body.items || [],
            },
          },
          201
        );
      }

      // Serve static build files with SPA fallback to index.html
      const safePath = normalize(pathname).replace(/^(\.\.[/\\])+/, '');
      let targetFile = join(clientRootDir, safePath === '/' ? 'index.html' : safePath);
      if (!existsSync(targetFile) || !extname(targetFile)) {
        targetFile = join(clientRootDir, 'index.html');
      }
      const ext = extname(targetFile).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      res.end(readFileSync(targetFile));
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolveServer({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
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

// ============================================================================
// Static CSS & Breakpoint Responsiveness Audit
// ============================================================================

test('Responsiveness: HTML viewport meta, balanced CSS braces, overflow protection, and fluid images', () => {
  const indexHtml = readFileSync(join(PROJECT_ROOT, 'index.html'), 'utf8');
  assert.match(indexHtml, /<meta\s+name=["']viewport["']\s+content=["'][^"']*width=device-width[^"']*initial-scale=1\.0/i);

  const globalCss = readFileSync(join(PROJECT_ROOT, 'src/styles/global.css'), 'utf8');
  const componentsCss = readFileSync(join(PROJECT_ROOT, 'src/styles/components.css'), 'utf8');
  const tokensCss = readFileSync(join(PROJECT_ROOT, 'src/theme/tokens.css'), 'utf8');

  assertBalancedBraces(globalCss, 'global.css');
  assertBalancedBraces(componentsCss, 'components.css');
  assertBalancedBraces(tokensCss, 'tokens.css');

  assert.match(globalCss, /box-sizing:\s*border-box/);
  assert.match(globalCss, /overflow-x:\s*hidden/);
  assert.match(globalCss, /overflow-x:\s*clip/);
  assert.match(globalCss, /max-width:\s*100%/);
  assert.match(globalCss, /@media\s*\(\s*max-width:\s*640px\s*\)/);

  // Verify breakpoint cascade in components.css
  for (const mq of [
    /@media\s*\(\s*max-width:\s*1180px\s*\)/,
    /@media\s*\(\s*min-width:\s*961px\s*\)\s*and\s*\(\s*max-width:\s*1180px\s*\)/,
    /@media\s*\(\s*max-width:\s*960px\s*\)/,
    /@media\s*\(\s*max-width:\s*640px\s*\)/,
    /@media\s*\(\s*max-width:\s*380px\s*\)/,
  ]) {
    assert.match(componentsCss, mq, `Missing responsive media query: ${mq}`);
  }

  // Verify every major responsive component grid & overlay adapts on smaller viewports
  const expectedSelectors = [
    '.header-bar',
    '.mobile-toggle',
    '.mobile-drawer',
    '.hero-grid',
    '.benefits-grid',
    '.services-layout',
    '.services-grid',
    '.products-grid',
    '.sku-grid',
    '.tips-layout',
    '.trust-strip',
    '.faq-layout',
    '.footer-grid',
    '.modal-panel',
    '.drawer-panel',
    '.auth-layout',
    '.auth-two-col',
    '.account-layout',
    '.policy-grid',
    '.error-state-card',
    '.cookie-banner',
    '.admin-kpi-grid',
    '.admin-three-col',
    '.checkout-layout',
    '.checkout-option-grid',
    '.product-detail-grid',
    '.catalog-toolbar',
  ];
  for (const sel of expectedSelectors) {
    assert.ok(componentsCss.includes(sel), `Expected responsive selector "${sel}" in components.css`);
  }

  // Verify JS responsive hooks listen to mobile breakpoint media query
  const featuredJsx = readFileSync(join(PROJECT_ROOT, 'src/components/FeaturedProducts.jsx'), 'utf8');
  const popularJsx = readFileSync(join(PROJECT_ROOT, 'src/components/PopularProducts.jsx'), 'utf8');
  assert.match(featuredJsx, /matchMedia\(['"]\(max-width:\s*640px\)['"]\)/);
  assert.match(popularJsx, /matchMedia\(['"]\(max-width:\s*640px\)['"]\)/);
});

// ============================================================================
// Real Headless Chromium Multi-Viewport E2E Responsiveness Test
// ============================================================================

test('Responsiveness E2E: headless Chrome renders all routes & interactive flows across 320px..1440px without overflow', async (t) => {
  if (!hasPythonPlaywright()) {
    t.skip('Python Playwright is not installed in this environment');
    return;
  }

  const tempDist = mkdtempSync(join(tmpdir(), 'medicsys-resp-dist-'));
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

    server = await startStaticAndMockApiServer(tempDist);
    const scriptPath = join(PROJECT_ROOT, 'tests/responsive_browser.py');

    const result = await runPythonScript(scriptPath, [server.url], {
      cwd: PROJECT_ROOT,
      timeoutMs: 120_000,
    });

    if (result.code !== 0) {
      if (result.stdout.includes('NO_BROWSER_BINARY')) {
        t.skip('No Chrome/Edge binary found for real-browser responsiveness check');
        return;
      }
      const details = [result.stdout, result.stderr].filter(Boolean).join('\n');
      assert.fail(`Browser responsiveness test failed (exit ${result.code}):\n${details}`);
    }

    const parsed = JSON.parse(result.stdout.trim());
    assert.equal(parsed.ok, true);
    assert.equal(parsed.viewports_tested, 6);
    assert.ok(parsed.routes_tested >= 60);
  } finally {
    if (server) await server.close();
    rmSync(tempDist, { recursive: true, force: true });
  }
});
