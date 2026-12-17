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
import * as servicesApi from '../src/services/servicesApi.js';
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

test('Data: hardcoded starter catalog is removed so only Admin-added categories and products appear', () => {
  assert.equal(STARTER_CATEGORIES.length, 0);
  assert.equal(STARTER_PRODUCTS.length, 0);
  assert.equal(DESKTOP_INITIAL_CATEGORY_COUNT, 6);
  assert.equal(MOBILE_INITIAL_CATEGORY_COUNT, 4);
  assert.equal(DELIVERY_CONFIG.allowedVillage, 'Satanpur');
  assert.equal(DELIVERY_CONFIG.ratePerKmInr, 20);
  assert.equal(DELIVERY_CONFIG.freeDistanceKm, 5);
  assert.equal(DELIVERY_CONFIG.maxDistanceKm, 15);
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
    assert.equal(companyInfo.accountEmail, 'account@medicsyspharmacy.in');
    assert.equal(companyInfo.grievanceOfficer.name, 'Raju Kumar');
    assert.equal(heroHighlights.length, 3);
    assert.equal(whyChooseBenefits.length, 4);
    assert.equal(pharmacyServices.length, 6);
    assert.equal(productCategories.length, 0);
    assert.equal(healthTipsList.length, 4);
    assert.equal(trustPillars.length, 5);
    assert.equal(faqItems.length, 6);

    const servicesNav = navigationLinks.find((n) => n.id === 'services');
    assert.ok(servicesNav && Array.isArray(servicesNav.dropdown));
    const servicePaths = servicesNav.dropdown.map((d) => d.href);
    assert.ok(servicePaths.includes('/prescription-medicines'));
    assert.ok(servicePaths.includes('/doctor-consultancy'));
    assert.ok(servicePaths.includes('/lab-tests'));
    assert.ok(servicePaths.includes('/physiotherapy'));
    assert.ok(servicePaths.includes('/vaccination'));
    assert.ok(servicePaths.includes('/satanpur-delivery'));
    assert.ok(servicePaths.includes('/#services'));
    assert.equal(servicePaths.includes('/otc-health-products'), false, 'Nav Services dropdown must not keep category-named guides');
    assert.equal(servicePaths.includes('/wellness-nutrition'), false, 'Nav Services dropdown must not keep category-named guides');
    assert.equal(servicePaths.includes('/baby-care-products'), false, 'Nav Services dropdown must not keep category-named guides');
    assert.equal(servicePaths.includes('/scan-qr'), false, 'Scan QR must not be publicly exposed in navigation');

    const headerSrc = readFileSync(join(PROJECT_ROOT, 'src/components/Header.jsx'), 'utf8');
    assert.equal(headerSrc.includes('/category/${encodeURIComponent'), false, 'Products nav dropdown must list products, not category links');
    assert.match(headerSrc, /\/product\/\$\{encodeURIComponent/);

    for (const svc of pharmacyServices) {
      assert.ok(typeof svc.href === 'string' && svc.href.startsWith('/'), `Service ${svc.id} missing href`);
    }

    const tipIdSet = new Set(healthTipsList.map((t) => t.id));
    for (const nav of navigationLinks) {
      for (const sub of nav.dropdown || []) {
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

    // catalogApi & servicesApi endpoints
    calls.length = 0;
    await catalogApi.fetchStorefrontCatalog();
    await catalogApi.createRazorpayCheckoutOrder({ fulfillmentType: 'pickup' });
    await catalogApi.submitCheckoutOrder({ fulfillmentType: 'pickup' });
    await servicesApi.fetchConsultationsCatalog();
    await servicesApi.createConsultationRazorpayOrder({ doctorId: 'd1', slotId: 's1' });
    await servicesApi.submitConsultationBooking({ doctorId: 'd1', slotId: 's1' });
    await servicesApi.fetchLabTestsCatalog();
    await servicesApi.createLabTestRazorpayOrder({ labTestId: 't1', slotId: 'ls1' });
    await servicesApi.submitLabTestBooking({ labTestId: 't1', slotId: 'ls1' });
    await servicesApi.fetchQrDeliveries();
    await servicesApi.lookupQrVerification({ name: 'Ramesh', refNumber: 'MED-1' });
    await servicesApi.completeQrVerification({ name: 'Ramesh', refNumber: 'MED-1' });
    await servicesApi.submitPrescriptionRequest(fd);
    await servicesApi.fetchMyPrescriptions();
    await servicesApi.submitContactEnquiry({ name: 'Ramesh', phoneOrEmail: '9876543210', message: 'Hello', turnstileToken: 'ok' });
    assert.equal(calls[0].url, '/api/catalog');
    assert.equal(calls[1].url, '/api/payments/razorpay/order');
    assert.equal(calls[2].url, '/api/orders');
    assert.equal(calls[3].url, '/api/consultations');
    assert.equal(calls[6].url, '/api/lab-tests');
    assert.equal(calls[9].url, '/api/qr/deliveries');
    assert.equal(calls[10].url, '/api/qr/lookup');
    assert.equal(calls[11].url, '/api/qr/complete');
    assert.equal(calls[12].url, '/api/prescriptions');
    assert.ok(calls[12].init.body instanceof FormData);
    assert.equal(calls[13].url, '/api/prescriptions/my');
    assert.equal(calls[14].url, '/api/contact');
    assert.equal(calls[14].init.method, 'POST');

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

test('Config & CLI: wrangler.jsonc routes worker first for public/API/admin paths, and create-admin CLI validates flags', () => {
  const wranglerRaw = readFileSync(join(PROJECT_ROOT, 'wrangler.jsonc'), 'utf8');
  const wranglerCfg = JSON.parse(wranglerRaw);
  assert.equal(wranglerCfg.main, './worker/index.js');
  assert.equal(wranglerCfg.assets.not_found_handling, 'none');
  assert.equal(wranglerCfg.assets.html_handling, 'none');
  assert.deepEqual(wranglerCfg.assets.run_worker_first, [
    '/*',
    '!/assets/*',
    '!/images/*',
    '!/@*',
    '!/src/*',
    '!/node_modules/*',
  ]);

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
    const { DoctorConsultancyPage } = await vite.ssrLoadModule('/src/pages/DoctorConsultancyPage.jsx');
    const { LabTestsPage } = await vite.ssrLoadModule('/src/pages/LabTestsPage.jsx');
    const { PrescriptionMedicinesPage } = await vite.ssrLoadModule('/src/pages/PrescriptionMedicinesPage.jsx');
    const { ServiceGuidePage } = await vite.ssrLoadModule('/src/pages/ServiceGuidePage.jsx');
    const { SERVICE_GUIDES } = await vite.ssrLoadModule('/src/data/serviceGuidesData.js');
    const { Services } = await vite.ssrLoadModule('/src/components/Services.jsx');
    const { ScanQrPage } = await vite.ssrLoadModule('/src/pages/ScanQrPage.jsx');
    const { QrPassCard } = await vite.ssrLoadModule('/src/components/QrPassCard.jsx');
    const { PolicyPage } = await vite.ssrLoadModule('/src/pages/PolicyPage.jsx');
    const { ErrorPage } = await vite.ssrLoadModule('/src/pages/ErrorPage.jsx');
    const { NotFoundPage } = await vite.ssrLoadModule('/src/pages/NotFoundPage.jsx');
    const { SearchModal, CartDrawer, CategoryModal, TipModal, InfoPreviewModal } =
      await vite.ssrLoadModule('/src/components/FrontendOverlays.jsx');
    const { FeaturedProducts } = await vite.ssrLoadModule('/src/components/FeaturedProducts.jsx');
    const { CookieConsent } = await vite.ssrLoadModule('/src/components/CookieConsent.jsx');

    const sampleCat = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Tablets & Capsules',
      slug: 'tablets-capsules',
      badge: 'Essential Care',
      subtitle: 'Oral formulations',
      imageUrl: '/images/products/tablets-capsules.svg',
      displayOrder: 1,
    };
    const sampleProd = {
      id: '22222222-2222-4222-8222-222222222222',
      categoryId: sampleCat.id,
      categorySlug: sampleCat.slug,
      categoryName: sampleCat.name,
      name: 'Medicsys Daily Multivitamin',
      slug: 'medicsys-daily-multivitamin',
      price: 185,
      mrp: 220,
      stockCount: 25,
      imageUrl: '/images/products/tablets-capsules.svg',
    };

    const appHtml = renderToStaticMarkup(React.createElement(App));
    assert.match(appHtml, /Medicsys/);
    assert.match(appHtml, /Trusted by/);

    const featuredWithNewHtml = renderToStaticMarkup(
      React.createElement(FeaturedProducts, {
        categories: [
          sampleCat,
          {
            id: 'custom-skin',
            name: 'Skin Cleanser',
            slug: 'skin-cleanser',
            badge: 'Essential Care',
            subtitle: 'Gentle cleanser',
            imageUrl: '/images/products/personal-care.svg',
            displayOrder: 2,
          },
        ],
      })
    );
    assert.match(featuredWithNewHtml, /Skin Cleanser/);

    const catHtml = renderToStaticMarkup(
      React.createElement(CategoryPage, {
        categorySlug: 'tablets-capsules',
        categories: [sampleCat],
        products: [sampleProd],
      })
    );
    assert.match(catHtml, /Tablets &amp; Capsules/);
    assert.match(catHtml, /Medicsys Daily Multivitamin/);

    const pdpHtml = renderToStaticMarkup(
      React.createElement(ProductDetailPage, {
        productSlug: 'medicsys-daily-multivitamin',
        categories: [sampleCat],
        products: [sampleProd],
      })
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
            id: sampleProd.id,
            name: sampleProd.name,
            category: sampleProd.categoryName,
            price: sampleProd.price,
            mrp: sampleProd.mrp,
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
            id: sampleProd.id,
            name: sampleProd.name,
            price: sampleProd.price,
            quantity: 1,
          },
        ],
      })
    );
    assert.match(checkoutLoggedInHtml, /Raju Kumar/);
    assert.match(checkoutLoggedInHtml, /\+919876543210/);

    const doctorPageHtml = renderToStaticMarkup(React.createElement(DoctorConsultancyPage, {}));
    assert.match(doctorPageHtml, /Doctor Consultation/);
    const labPageHtml = renderToStaticMarkup(React.createElement(LabTestsPage, {}));
    assert.match(labPageHtml, /Lab Tests/);
    const rxPageHtml = renderToStaticMarkup(React.createElement(PrescriptionMedicinesPage, {}));
    assert.match(rxPageHtml, /Upload.*Prescription Medicines/);

    const guideHtmlList = [];
    for (const guideRoute of Object.keys(SERVICE_GUIDES)) {
      const gHtml = renderToStaticMarkup(
        React.createElement(ServiceGuidePage, {
          routePath: guideRoute,
          products: [sampleProd],
        })
      );
      assert.match(gHtml, /Quick Safety Self-Check/);
      guideHtmlList.push(gHtml);
    }

    const servicesPublicHtml = renderToStaticMarkup(React.createElement(Services, { canScanQr: false }));
    assert.doesNotMatch(servicesPublicHtml, /Delivery QR Desk/);
    assert.doesNotMatch(servicesPublicHtml, /\/scan-qr/);
    const servicesStaffHtml = renderToStaticMarkup(React.createElement(Services, { canScanQr: true }));
    assert.match(servicesStaffHtml, /Delivery QR Desk/);

    const scanQrHtml = renderToStaticMarkup(React.createElement(ScanQrPage, {}));
    assert.match(scanQrHtml, /Delivery &amp; QR Desk/);
    const qrCardHtml = renderToStaticMarkup(
      React.createElement(QrPassCard, {
        kind: 'order',
        refNumber: 'MED-20261209-123456',
        customerName: 'Ramesh Kumar',
        qrToken: 'MQR-ABCDEF',
      })
    );
    assert.match(qrCardHtml, /MED-20261209-123456/);
    assert.match(qrCardHtml, /<svg/);

    const loginHtml = renderToStaticMarkup(React.createElement(LoginPage, {}));
    assert.match(loginHtml, /Account Login/);
    const signupHtml = renderToStaticMarkup(React.createElement(SignupPage, {}));
    assert.match(signupHtml, /Create Account/);

    const authPagesSrc = readFileSync(join(PROJECT_ROOT, 'src/pages/AuthPages.jsx'), 'utf8');
    assert.match(authPagesSrc, /const completeAuth = \(user\) => \{[\s\S]*?navigate\('\/'\);/);
    assert.match(authPagesSrc, /verifySignupOtp[\s\S]*?onAuthSuccess\?\.\(res\.user\);\s*navigate\('\/'\);/);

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
      React.createElement(CategoryModal, {
        categoryId: 'tablets-capsules',
        categories: [sampleCat],
        products: [sampleProd],
        onClose: () => {},
      })
    );
    assert.match(catModalHtml, /Tablets &amp; Capsules/);
    const tipModalHtml = renderToStaticMarkup(
      React.createElement(TipModal, { tipId: 'nutrition', onClose: () => {} })
    );
    assert.match(tipModalHtml, /Eat Nutritious Food/);
    const infoModalHtml = renderToStaticMarkup(
      React.createElement(InfoPreviewModal, { detailLabel: 'Pharmacist Guide', onClose: () => {} })
    );
    assert.match(infoModalHtml, /Pharmacist Guide/);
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
      doctorPageHtml,
      labPageHtml,
      rxPageHtml,
      servicesPublicHtml,
      servicesStaffHtml,
      scanQrHtml,
      qrCardHtml,
      loginHtml,
      signupHtml,
      accountHtml,
      adminLoginHtml,
      adminConsoleHtml,
      authNoticeHtml,
      catModalHtml,
      ...guideHtmlList,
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

test('Storefront Info Regression: renders updated Satanpur Ward 01 address, Pharmacist Raju Kumar, and Developer Sudhanshu Kumar', async () => {
  const vite = await createViteServer({
    root: PROJECT_ROOT,
    configFile: false,
    plugins: [react()],
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
  });

  try {
    const { companyInfo } = await vite.ssrLoadModule('/src/data/siteData.js');
    const { Footer } = await vite.ssrLoadModule('/src/components/Footer.jsx');
    const { AboutPage } = await vite.ssrLoadModule('/src/pages/AboutPage.jsx');
    const { ContactPage } = await vite.ssrLoadModule('/src/pages/ContactPage.jsx');
    const { EditorialPolicyPage } = await vite.ssrLoadModule('/src/pages/EditorialPolicyPage.jsx');
    const { DeliveryGuidePage } = await vite.ssrLoadModule('/src/pages/DeliveryGuidePage.jsx');
    const { PrescriptionMedicinesPage } = await vite.ssrLoadModule(
      '/src/pages/PrescriptionMedicinesPage.jsx'
    );

    const expectedAddress =
      'Satanpur Ward Number 01, Chok NH28, Mahadev Asthan, Post Satanpur, Dist. Samastipur, Bihar 848132';
    assert.equal(companyInfo.address, expectedAddress);
    assert.equal(companyInfo.regulatory.pharmacistNameAndReg, 'Raju Kumar (Reg. No. 42866)');
    assert.equal(companyInfo.developer.name, 'Sudhanshu Kumar');
    assert.equal(companyInfo.developer.websiteUrl, 'https://sudhanshu.pixir.in');
    assert.equal(companyInfo.developer.email, 'sudhanshu@pixir.in');

    const footerHtml = renderToStaticMarkup(React.createElement(Footer, { onOpenCookiePrefs: () => {} }));
    assert.ok(footerHtml.includes(expectedAddress));
    assert.match(footerHtml, /Pharmacist:[\s\S]*Raju Kumar \(Reg\. No\. 42866\)/);
    assert.ok(footerHtml.includes('Developed by Sudhanshu'));
    assert.ok(footerHtml.includes('https://sudhanshu.pixir.in'));
    assert.equal(footerHtml.includes('footer-developer'), false, 'Footer developer credit must stay compact');

    for (const Component of [AboutPage, ContactPage]) {
      const html = renderToStaticMarkup(React.createElement(Component, {}));
      assert.ok(html.includes(expectedAddress), 'Expected updated address on About/Contact');
      assert.ok(html.includes('Raju Kumar (Reg. No. 42866)'), 'Expected Pharmacist Raju Kumar (Reg. No. 42866) on About/Contact');
    }

    const editorialHtml = renderToStaticMarkup(React.createElement(EditorialPolicyPage, {}));
    assert.ok(editorialHtml.includes(expectedAddress));
    assert.ok(editorialHtml.includes('Raju Kumar (Reg. No. 42866)'));

    const deliveryHtml = renderToStaticMarkup(React.createElement(DeliveryGuidePage, {}));
    assert.ok(deliveryHtml.includes('Satanpur Ward Number 01, Chok NH28, Mahadev Asthan'));

    const rxHtml = renderToStaticMarkup(React.createElement(PrescriptionMedicinesPage, {}));
    assert.ok(rxHtml.includes('Licensed Pharmacist Raju Kumar (Reg. No. 42866)'));

    for (const relPath of [
      'src/components/Footer.jsx',
      'src/pages/AboutPage.jsx',
      'src/pages/ContactPage.jsx',
      'src/data/siteData.js',
      'src/data/catalogDefaults.js',
      'index.html',
      'public/llms.txt',
      'public/llms-full.txt',
      'public/llm.txt',
    ]) {
      const content = readFileSync(join(PROJECT_ROOT, relPath), 'utf8');
      assert.equal(/Salempur/i.test(content), false, `Stale address found in ${relPath}`);
      assert.equal(/\bAshan\b/i.test(content), false, `Typo "Ashan" found in ${relPath}`);
      assert.equal(
        /\[PHARMACIST NAME \+ REGISTRATION NO\.\]/i.test(content),
        false,
        `Stale pharmacist placeholder found in ${relPath}`
      );
      if (relPath.endsWith('.jsx')) {
        assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(content), false, `Hardcoded hex color in ${relPath}`);
      }
    }
  } finally {
    await vite.close();
  }
});
