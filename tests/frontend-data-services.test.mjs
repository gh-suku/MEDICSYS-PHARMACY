import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DELIVERY_CONFIG,
  DESKTOP_INITIAL_CATEGORY_COUNT,
  MOBILE_INITIAL_CATEGORY_COUNT,
  STARTER_CATEGORIES,
  STARTER_PRODUCTS,
} from '../src/data/catalogDefaults.js';
import { assets } from '../src/assets/images.js';
import { theme } from '../src/theme/theme.js';
import * as authApi from '../src/services/authApi.js';
import * as adminApi from '../src/services/adminApi.js';
import * as catalogApi from '../src/services/catalogApi.js';
import { createServer as createViteServer } from 'vite';
import react from '@vitejs/plugin-react';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

function flattenAssetPaths(obj) {
  const paths = [];
  for (const val of Object.values(obj)) {
    if (typeof val === 'string') paths.push(val);
    else if (val && typeof val === 'object') paths.push(...flattenAssetPaths(val));
  }
  return paths;
}

// ============================================================================
// Catalog, Site Data, Assets & SQL Seed Consistency Tests
// ============================================================================

test('Data: starter catalog has 16 valid categories, 18 valid products, and matches Supabase seed SQL', () => {
  assert.equal(STARTER_CATEGORIES.length, 16);
  assert.equal(DESKTOP_INITIAL_CATEGORY_COUNT, 6);
  assert.equal(MOBILE_INITIAL_CATEGORY_COUNT, 4);
  assert.equal(DELIVERY_CONFIG.allowedVillage, 'Satanpur');
  assert.equal(DELIVERY_CONFIG.ratePerKmInr, 20);
  assert.equal(DELIVERY_CONFIG.maxDistanceKm, 5);

  const catIds = new Set();
  const catSlugs = new Set();

  for (const cat of STARTER_CATEGORIES) {
    assert.ok(cat.name.length >= 2 && cat.name.length <= 80);
    assert.match(cat.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.equal(catIds.has(cat.id), false, `Duplicate category id: ${cat.id}`);
    assert.equal(catSlugs.has(cat.slug), false, `Duplicate category slug: ${cat.slug}`);
    catIds.add(cat.id);
    catSlugs.add(cat.slug);

    const diskPath = join(PROJECT_ROOT, 'public', cat.imageUrl.replace(/^\//, ''));
    assert.equal(existsSync(diskPath), true, `Missing category image asset on disk: ${cat.imageUrl}`);
  }

  assert.equal(STARTER_PRODUCTS.length, 18);
  const prodIds = new Set();
  const prodSlugs = new Set();
  const prodSkus = new Set();

  for (const prod of STARTER_PRODUCTS) {
    assert.ok(prod.name.length >= 2 && prod.name.length <= 120);
    assert.match(prod.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.equal(prodIds.has(prod.id), false, `Duplicate product id: ${prod.id}`);
    assert.equal(prodSlugs.has(prod.slug), false, `Duplicate product slug: ${prod.slug}`);
    assert.equal(prodSkus.has(prod.sku), false, `Duplicate product sku: ${prod.sku}`);
    prodIds.add(prod.id);
    prodSlugs.add(prod.slug);
    prodSkus.add(prod.sku);

    assert.ok(catIds.has(prod.categoryId), `Product ${prod.id} references unknown category ${prod.categoryId}`);
    assert.ok(prod.price > 0, `Product ${prod.id} must have positive price`);
    assert.ok(prod.mrp >= prod.price, `Product ${prod.id} MRP must be >= price`);
    assert.ok(prod.stockCount >= 0, `Product ${prod.id} stockCount must be >= 0`);

    const diskPath = join(PROJECT_ROOT, 'public', prod.imageUrl.replace(/^\//, ''));
    assert.equal(existsSync(diskPath), true, `Missing product image asset on disk: ${prod.imageUrl}`);
  }

  // Verify SQL seed file stays in sync with catalogDefaults.js
  const seedSql = readFileSync(
    join(PROJECT_ROOT, 'supabase/sql/5_seed_categories_and_products.sql'),
    'utf8'
  );
  for (const slug of catSlugs) {
    assert.ok(seedSql.includes(`'${slug}'`), `Seed SQL missing category slug: ${slug}`);
  }
  for (const slug of prodSlugs) {
    assert.ok(seedSql.includes(`'${slug}'`), `Seed SQL missing product slug: ${slug}`);
  }
});

test('Assets & SiteData: all referenced images, nav links, policies, and public crawl files exist', async () => {
  const vite = await createViteServer({
    root: PROJECT_ROOT,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
  });

  try {
    const {
      companyInfo,
      faqItems,
      footerColumns,
      healthTipsList,
      heroHighlights,
      navigationLinks,
      pharmacyServices,
      productCategories,
      trustPillars,
      whyChooseBenefits,
    } = await vite.ssrLoadModule('/src/data/siteData.js');
    const { POLICY_PAGES } = await vite.ssrLoadModule('/src/data/policiesData.js');

    for (const assetUrl of flattenAssetPaths(assets)) {
      const filePath = join(PROJECT_ROOT, 'public', assetUrl.replace(/^\//, ''));
      assert.equal(existsSync(filePath), true, `Missing asset in public/: ${assetUrl}`);
    }

    assert.equal(companyInfo.domain, 'medicsyspharmacy.in');
    assert.equal(companyInfo.grievanceOfficer.name, 'Raju Kumar');
    assert.equal(heroHighlights.length, 3);
    assert.equal(whyChooseBenefits.length, 4);
    assert.equal(pharmacyServices.length, 6);
    assert.equal(productCategories.length, 16);
    assert.equal(healthTipsList.length, 4);
    assert.equal(trustPillars.length, 5);
    assert.equal(faqItems.length, 6);

    const catIdSet = new Set(STARTER_CATEGORIES.map((c) => c.id));
    const tipIdSet = new Set(healthTipsList.map((t) => t.id));
    for (const nav of navigationLinks) {
      for (const sub of nav.dropdown || []) {
        if (sub.categoryId) assert.ok(catIdSet.has(sub.categoryId), `Unknown nav categoryId: ${sub.categoryId}`);
        if (sub.tipId) assert.ok(tipIdSet.has(sub.tipId), `Unknown nav tipId: ${sub.tipId}`);
      }
    }

    for (const col of footerColumns) {
      for (const link of col.links) {
        if (link.external) {
          const publicFile = join(PROJECT_ROOT, 'public', link.href.replace(/^\//, ''));
          assert.equal(existsSync(publicFile), true, `Missing footer external static file: ${link.href}`);
        }
      }
    }

    const expectedPolicies = [
      '/privacy-policy',
      '/terms-and-conditions',
      '/cookie-policy',
      '/refund-policy',
      '/shipping-policy',
    ];
    for (const route of expectedPolicies) {
      const page = POLICY_PAGES[route];
      assert.ok(page, `Missing policy data for ${route}`);
      assert.ok(Array.isArray(page.sections) && page.sections.length >= 5);
    }
    assert.equal(POLICY_PAGES['/cookie-policy'].hasConsentTrigger, true);
  } finally {
    await vite.close();
  }
});

// ============================================================================
// Theme System & Design Token Contract Tests
// ============================================================================

test('Theme: applyThemeTokens defines every CSS variable referenced by global/components/tokens CSS', async () => {
  const vite = await createViteServer({
    root: PROJECT_ROOT,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
  });

  const assignedVars = new Map();
  const prevDoc = globalThis.document;
  globalThis.document = {
    documentElement: {
      style: {
        setProperty(name, value) {
          assignedVars.set(name, value);
        },
      },
    },
  };

  try {
    const { applyThemeTokens } = await vite.ssrLoadModule('/src/theme/ThemeProvider.jsx');
    applyThemeTokens(theme);
  } finally {
    globalThis.document = prevDoc;
    await vite.close();
  }

  // Extract computed variables declared in tokens.css
  const tokensCss = readFileSync(join(PROJECT_ROOT, 'src/theme/tokens.css'), 'utf8');
  for (const match of tokensCss.matchAll(/(--[a-z0-9-]+)\s*:/gi)) {
    assignedVars.set(match[1], 'defined-in-tokens-css');
  }

  assert.ok(assignedVars.size >= 60, 'Expected full set of design tokens to be applied');

  // Verify every var(--...) used across all stylesheets is defined!
  const cssFiles = [
    join(PROJECT_ROOT, 'src/styles/global.css'),
    join(PROJECT_ROOT, 'src/styles/components.css'),
    join(PROJECT_ROOT, 'src/theme/tokens.css'),
  ];
  for (const file of cssFiles) {
    const css = readFileSync(file, 'utf8');
    for (const match of css.matchAll(/var\((--[a-z0-9-]+)\)/gi)) {
      const varName = match[1];
      assert.equal(
        assignedVars.has(varName),
        true,
        `Undefined CSS variable "${varName}" used in ${file}`
      );
    }
  }
});

test('Design System: components and pages avoid hardcoded hex color literals', () => {
  const uiDirs = [join(PROJECT_ROOT, 'src/components'), join(PROJECT_ROOT, 'src/pages')];
  for (const dir of uiDirs) {
    for (const entry of readdirSync(dir)) {
      if (!entry.endsWith('.jsx')) continue;
      const content = readFileSync(join(dir, entry), 'utf8');
      assert.equal(
        /#(?:[0-9a-f]{3}|[0-9a-f]{6})\b/i.test(content),
        false,
        `UI file ${entry} contains hardcoded hex color literal; use theme CSS tokens instead.`
      );
    }
  }
});

// ============================================================================
// Frontend API Service Client Tests
// ============================================================================

test('Frontend Services: authApi, adminApi, and catalogApi build proper requests and errors', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  let nextMode = 'ok';

  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (nextMode === 'network-err') {
      throw new Error('Failed to fetch');
    }
    if (nextMode === 'http-400') {
      return new Response(JSON.stringify({ ok: false, error: 'Invalid input', field: 'otp' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (nextMode === 'http-500-nonjson') {
      return new Response('Bad Gateway', { status: 502 });
    }
    return new Response(JSON.stringify({ ok: true, echoedUrl: String(url) }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    // authApi endpoints
    await authApi.fetchAuthConfig();
    await authApi.fetchCurrentUser();
    await authApi.logoutUser();
    await authApi.requestSignupOtp({ email: 'a@b.com' });
    await authApi.verifySignupOtp({ challengeId: '1', otp: '123456' });
    await authApi.loginWithPassword({ identifier: 'a@b.com', password: 'pw' });
    await authApi.requestLoginOtp({ email: 'a@b.com' });
    await authApi.verifyLoginOtp({ challengeId: '1', otp: '123456' });
    await authApi.requestPasswordResetOtp({ email: 'a@b.com' });
    await authApi.confirmPasswordReset({ challengeId: '1', otp: '123456', newPassword: 'pw2' });
    await authApi.updateAccountProfile({ fullName: 'Raju' });

    assert.equal(calls.length, 11);
    assert.equal(calls[0].url, '/api/auth/config');
    assert.equal(calls[0].init.credentials, 'include');
    assert.equal(calls[3].init.method, 'POST');
    assert.equal(calls[3].init.headers['Content-Type'], 'application/json');
    assert.equal(calls[10].init.method, 'PUT');

    // adminApi endpoints including FormData & URL-encoded DELETE
    calls.length = 0;
    await adminApi.fetchAdminConfig();
    await adminApi.fetchCurrentAdmin();
    await adminApi.loginAdmin({ email: 'a@b.com', password: 'pw' });
    await adminApi.logoutAdmin();
    await adminApi.fetchAdminOverview();
    const fd = new FormData();
    fd.append('name', 'Supplements');
    await adminApi.createCategoryInSupabase(fd);
    await adminApi.deleteCategoryInSupabase('cat/id?x=1');
    await adminApi.createProductInSupabase(fd);
    await adminApi.deleteProductInSupabase('prod/id?y=2');

    assert.equal(calls.length, 9);
    assert.equal(calls[5].init.method, 'POST');
    assert.ok(calls[5].init.body instanceof FormData);
    assert.equal('Content-Type' in calls[5].init.headers, false, 'FormData must not force Content-Type header');
    assert.equal(calls[6].url, '/api/admin/categories/cat%2Fid%3Fx%3D1');
    assert.equal(calls[6].init.method, 'DELETE');
    assert.equal(calls[8].url, '/api/admin/products/prod%2Fid%3Fy%3D2');

    // catalogApi endpoints
    calls.length = 0;
    await catalogApi.fetchStorefrontCatalog();
    await catalogApi.createRazorpayCheckoutOrder({ fulfillmentType: 'pickup' });
    await catalogApi.submitCheckoutOrder({ fulfillmentType: 'pickup' });
    assert.equal(calls[0].url, '/api/catalog');
    assert.equal(calls[1].url, '/api/payments/razorpay/order');
    assert.equal(calls[1].init.method, 'POST');
    assert.equal(calls[2].url, '/api/orders');
    assert.equal(calls[2].init.method, 'POST');

    // Structured API error handling
    nextMode = 'http-400';
    await assert.rejects(
      () => authApi.verifyLoginOtp({ challengeId: '1', otp: '000000' }),
      (err) => err.status === 400 && err.message === 'Invalid input' && err.data.field === 'otp'
    );

    nextMode = 'http-500-nonjson';
    await assert.rejects(
      () => adminApi.fetchAdminOverview(),
      (err) => err.status === 502 && /502/.test(err.message)
    );

    nextMode = 'network-err';
    await assert.rejects(
      () => catalogApi.fetchStorefrontCatalog(),
      /Unable to reach Medicsys Pharmacy server/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// ============================================================================
// Worker/SPA Config & Admin CLI Guard Tests
// ============================================================================

test('Config & CLI: wrangler.jsonc routes worker first for /api/* and /admin*, and create-admin CLI validates flags', () => {
  const wranglerRaw = readFileSync(join(PROJECT_ROOT, 'wrangler.jsonc'), 'utf8');
  const wranglerCfg = JSON.parse(wranglerRaw);
  assert.equal(wranglerCfg.main, './worker/index.js');
  assert.equal(wranglerCfg.assets.not_found_handling, 'single-page-application');
  assert.deepEqual(wranglerCfg.assets.run_worker_first, ['/api/*', '/admin', '/admin/*']);

  const cliPath = join(PROJECT_ROOT, 'scripts/create-admin.mjs');
  const helpOut = execFileSync(process.execPath, [cliPath, '--help'], {
    cwd: PROJECT_ROOT,
    encoding: 'utf8',
  });
  assert.match(helpOut, /Medicsys Pharmacy.*Admin CLI Utility/);

  assert.throws(
    () => execFileSync(process.execPath, [cliPath, '--local', '--remote'], { cwd: PROJECT_ROOT, stdio: 'pipe' }),
    /Command failed/
  );
  assert.throws(
    () => execFileSync(process.execPath, [cliPath, '--activate', '--deactivate'], { cwd: PROJECT_ROOT, stdio: 'pipe' }),
    /Command failed/
  );
  assert.throws(
    () => execFileSync(process.execPath, [cliPath, '--bad-flag'], { cwd: PROJECT_ROOT, stdio: 'pipe' }),
    /Command failed/
  );
});

// ============================================================================
// React Component & Page SSR Smoke Render Tests
// ============================================================================

test('React UI: all major pages and components render valid HTML cleanly without runtime errors', async () => {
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
    const { POLICY_PAGES } = await vite.ssrLoadModule('/src/data/policiesData.js');
    const { CategoryPage } = await vite.ssrLoadModule('/src/pages/CategoryPage.jsx');
    const { ProductDetailPage } = await vite.ssrLoadModule('/src/pages/ProductDetailPage.jsx');
    const { CheckoutPage } = await vite.ssrLoadModule('/src/pages/CheckoutPage.jsx');
    const { LoginPage, SignupPage } = await vite.ssrLoadModule('/src/pages/AuthPages.jsx');
    const { AccountSettingsPage } = await vite.ssrLoadModule('/src/pages/AccountSettingsPage.jsx');
    const { AdminLoginPage } = await vite.ssrLoadModule('/src/pages/AdminLoginPage.jsx');
    const AdminConsolePage = (await vite.ssrLoadModule('/src/pages/AdminConsolePage.jsx')).default;
    const { PolicyPage } = await vite.ssrLoadModule('/src/pages/PolicyPage.jsx');
    const { ErrorPage } = await vite.ssrLoadModule('/src/pages/ErrorPage.jsx');
    const { NotFoundPage } = await vite.ssrLoadModule('/src/pages/NotFoundPage.jsx');
    const { SearchModal, CartDrawer, CategoryModal, TipModal, InfoPreviewModal } =
      await vite.ssrLoadModule('/src/components/FrontendOverlays.jsx');
    const { FeaturedProducts } = await vite.ssrLoadModule('/src/components/FeaturedProducts.jsx');
    const { CookieConsent } = await vite.ssrLoadModule('/src/components/CookieConsent.jsx');

    const appHtml = renderToStaticMarkup(React.createElement(App));
    assert.match(appHtml, /Medicsys/);
    assert.match(appHtml, /Popular/);
    assert.match(appHtml, /Trusted by/);

    const featuredWithNewHtml = renderToStaticMarkup(
      React.createElement(FeaturedProducts, {
        categories: [
          ...STARTER_CATEGORIES,
          {
            id: 'custom-skin',
            name: 'Skin Cleanser',
            slug: 'skin-cleanser',
            badge: 'Essential Care',
            subtitle: 'Gentle cleanser',
            imageUrl: '/images/products/personal-care.svg',
            displayOrder: 17,
          },
        ],
      })
    );
    assert.match(featuredWithNewHtml, /Skin Cleanser/);
    assert.match(featuredWithNewHtml, />New</);

    const catHtml = renderToStaticMarkup(
      React.createElement(CategoryPage, { categorySlug: 'tablets-capsules' })
    );
    assert.match(catHtml, /Tablets &amp; Capsules/);
    assert.match(catHtml, /Medicsys Daily Multivitamin/);

    const pdpHtml = renderToStaticMarkup(
      React.createElement(ProductDetailPage, { productSlug: 'medicsys-daily-multivitamin' })
    );
    assert.match(pdpHtml, /Add to Cart/);
    assert.match(pdpHtml, /Buy Now/);
    assert.match(pdpHtml, /Satanpur/);

    const pdpMissingHtml = renderToStaticMarkup(
      React.createElement(ProductDetailPage, { productSlug: 'missing-product-xyz' })
    );
    assert.match(pdpMissingHtml, /Product.*Not Found/);

    const checkoutEmptyHtml = renderToStaticMarkup(
      React.createElement(CheckoutPage, { cartItems: [] })
    );
    assert.match(checkoutEmptyHtml, /Empty/);

    const checkoutWithItemHtml = renderToStaticMarkup(
      React.createElement(CheckoutPage, {
        cartItems: [
          {
            id: STARTER_PRODUCTS[0].id,
            name: STARTER_PRODUCTS[0].name,
            category: STARTER_PRODUCTS[0].categoryName,
            price: STARTER_PRODUCTS[0].price,
            mrp: STARTER_PRODUCTS[0].mrp,
            quantity: 2,
          },
        ],
      })
    );
    assert.match(checkoutWithItemHtml, /Pickup from Store/);
    assert.match(checkoutWithItemHtml, /Delivery at Home/);
    assert.match(checkoutWithItemHtml, /Razorpay/);
    assert.match(checkoutWithItemHtml, /Bill Summary/);
    assert.match(checkoutWithItemHtml, /You save/);
    assert.match(checkoutWithItemHtml, /To Pay/);

    const checkoutLoggedInHtml = renderToStaticMarkup(
      React.createElement(CheckoutPage, {
        currentUser: {
          fullName: 'Raju Kumar',
          phone: '+919876543210',
        },
        cartItems: [
          {
            id: STARTER_PRODUCTS[0].id,
            name: STARTER_PRODUCTS[0].name,
            price: STARTER_PRODUCTS[0].price,
            quantity: 1,
          },
        ],
      })
    );
    assert.match(checkoutLoggedInHtml, /Raju Kumar/);
    assert.match(checkoutLoggedInHtml, /\+919876543210/);

    const loginHtml = renderToStaticMarkup(React.createElement(LoginPage, {}));
    assert.match(loginHtml, /Account Login/);
    const signupHtml = renderToStaticMarkup(React.createElement(SignupPage, {}));
    assert.match(signupHtml, /Create Account/);

    const accountHtml = renderToStaticMarkup(
      React.createElement(AccountSettingsPage, {
        initialUser: {
          fullName: 'Aarav Sharma',
          email: 'aarav@example.com',
          phone: '+919876543210',
        },
      })
    );
    assert.match(accountHtml, /Aarav Sharma/);

    const adminLoginHtml = renderToStaticMarkup(React.createElement(AdminLoginPage, {}));
    assert.match(adminLoginHtml, /Administrator Sign In/);

    const adminConsoleHtml = renderToStaticMarkup(
      React.createElement(AdminConsolePage, {
        currentAdmin: { fullName: 'Raju Kumar', email: 'admin@medicsyspharmacy.in' },
      })
    );
    assert.match(adminConsoleHtml, /Admin Console/);
    assert.match(adminConsoleHtml, /Storefront Overview/);

    const policyHtmlList = [];
    for (const policyPath of Object.keys(POLICY_PAGES)) {
      const pHtml = renderToStaticMarkup(
        React.createElement(PolicyPage, { routePath: policyPath })
      );
      assert.match(pHtml, /Raju Kumar/);
      policyHtmlList.push(pHtml);
    }

    const errHtml = renderToStaticMarkup(React.createElement(ErrorPage, {}));
    assert.match(errHtml, /500/);
    const notFoundHtml = renderToStaticMarkup(React.createElement(NotFoundPage, {}));
    assert.match(notFoundHtml, /404/);

    const searchHtml = renderToStaticMarkup(React.createElement(SearchModal, { onClose: () => {} }));
    assert.match(searchHtml, /Search Medicsys Pharmacy/);
    const cartHtml = renderToStaticMarkup(
      React.createElement(CartDrawer, { items: [], onClose: () => {} })
    );
    assert.match(cartHtml, /Your cart is empty/);
    const catModalHtml = renderToStaticMarkup(
      React.createElement(CategoryModal, { categoryId: 'tablets-capsules', onClose: () => {} })
    );
    assert.match(catModalHtml, /Tablets &amp; Capsules/);
    const tipModalHtml = renderToStaticMarkup(
      React.createElement(TipModal, { tipId: 'nutrition', onClose: () => {} })
    );
    assert.match(tipModalHtml, /Eat Nutritious Food/);
    const contactHtml = renderToStaticMarkup(
      React.createElement(InfoPreviewModal, { mode: 'contact', onClose: () => {} })
    );
    assert.match(contactHtml, /Contact Medicsys Pharmacy/);
    const authNoticeHtml = renderToStaticMarkup(
      React.createElement(InfoPreviewModal, { mode: 'auth', onClose: () => {} })
    );
    const cookieHtml = renderToStaticMarkup(
      React.createElement(CookieConsent, { isOpen: true, onClose: () => {} })
    );
    assert.match(cookieHtml, /Cookie Consent/);

    // Ensure rendered end-user & admin UI never leaks backend infrastructure terms
    const renderedViews = [
      appHtml,
      catHtml,
      pdpHtml,
      checkoutWithItemHtml,
      loginHtml,
      signupHtml,
      accountHtml,
      adminLoginHtml,
      adminConsoleHtml,
      authNoticeHtml,
      catModalHtml,
      ...policyHtmlList,
    ];
    for (const html of renderedViews) {
      const visibleText = html.replace(/<[^>]+>/g, ' ');
      assert.equal(
        /\b(?:Cloudflare|Supabase|Mailjet|Turnstile|Postgres|wrangler|medicsys-catalog|D1)\b/i.test(
          visibleText
        ),
        false,
        `Rendered UI leaked backend infrastructure wording: ${visibleText.slice(0, 120)}`
      );
    }
  } finally {
    await vite.close();
  }
});
