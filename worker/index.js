/**
 * Medicsys Pharmacy — Cloudflare Worker Entry Point & Full-Stack API Gateway
 * - `/api/*` & `/admin*`: Strict backend routing (Auth, Catalog, Payments, Prescriptions, Admin Console)
 * - Public & dynamic HTML routes: Canonical 301 redirects, prerendered HTML delivery,
 *   Cloudflare HTMLRewriter edge fallback for newly added catalog pages, true 404/410 status codes,
 *   `X-Robots-Tag: noindex, nofollow` & strict `Referrer-Policy` headers on private/QR routes.
 */

import { applyPublicSecurityHeaders, errorResponse } from './lib/http.js';
import { withSingleflightCache } from './lib/queryCache.js';
import { safeDecodeURIComponent } from './lib/validation.js';
import { handleAdminApiRequest, handleAdminPageRequest } from './routes/admin.js';
import { handleApiRequest } from './routes/auth.js';
import { handleCatalogAndOrderApi } from './routes/catalog.js';
import { handleContactApi } from './routes/contact.js';
import { handleFeatureHealthApi } from './routes/health.js';
import { handleServicesAndQrApi } from './routes/services.js';
import {
  getRouteMeta,
  isPrivatePathname,
  isStaticPublicPathname,
  normalizePathname,
} from '../src/seo/routeMeta.js';
import {
  resolveSupabaseConfig,
  serializeCategoryRow,
  serializeProductRow,
  supabaseRestRequest,
} from './lib/supabase.js';
import {
  buildStandaloneFallbackHtml,
  renderEdgeFallbackBody,
  rewriteHtmlResponse,
  routeToPrerenderAssetPath,
} from './lib/seoRewriter.js';
import {
  buildCategoriesSitemapXml,
  buildPagesSitemapXml,
  buildProductsSitemapXml,
  buildSitemapIndexXml,
} from './lib/sitemap.js';
import {
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildPageMarkdown,
} from './lib/llmsGenerator.js';

const CANONICAL_APEX_HOST = 'medicsyspharmacy.in';
const CANONICAL_WWW_HOST = 'www.medicsyspharmacy.in';

function isAdminPagePath(pathname) {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

function isLocalOrPreviewHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.endsWith('.localhost') ||
    host.endsWith('.test') ||
    host.endsWith('.workers.dev')
  );
}

function isStaticAssetPath(pathname) {
  if (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/images/') ||
    pathname.startsWith('/.well-known/') ||
    pathname.startsWith('/@') ||
    pathname.startsWith('/src/') ||
    pathname.startsWith('/node_modules/')
  ) {
    return true;
  }
  return /\.(?:css|js|jsx|ts|tsx|mjs|cjs|map|json|webmanifest|txt|xml|png|jpe?g|webp|avif|svg|ico|woff2?|ttf|eot|wasm)$/i.test(
    pathname
  );
}

function withRobotsHeader(response, value = 'noindex, nofollow') {
  const headers = new Headers(response.headers);
  if (!headers.get('X-Robots-Tag')) {
    headers.set('X-Robots-Tag', value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function computeCanonicalRedirectUrl(url) {
  const host = url.hostname.toLowerCase();
  const isWww = host === CANONICAL_WWW_HOST;
  const shouldUpgradeHttps =
    url.protocol === 'http:' &&
    (host === CANONICAL_APEX_HOST || isWww || !isLocalOrPreviewHost(host));

  let targetPathname = url.pathname === '/index.html' ? '/' : url.pathname;
  const checkStaticFile = isStaticAssetPath(targetPathname);

  if (!checkStaticFile) {
    if (targetPathname.length > 1) {
      targetPathname = targetPathname.replace(/\/+$/, '') || '/';
    }
    targetPathname = targetPathname.toLowerCase();
  }

  const targetHost = isWww ? CANONICAL_APEX_HOST : url.host;
  const targetProtocol = shouldUpgradeHttps ? 'https:' : url.protocol;

  if (
    targetPathname !== url.pathname ||
    targetHost !== url.host ||
    targetProtocol !== url.protocol
  ) {
    const dest = new URL(url.toString());
    dest.protocol = targetProtocol;
    dest.host = targetHost;
    dest.pathname = targetPathname;
    return dest.toString();
  }

  return null;
}

async function routeApiRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === '/api/health/features') {
    try {
      const res = await handleFeatureHealthApi(request, env);
      if (res) return withRobotsHeader(res);
    } catch (err) {
      console.error('Worker Feature Health API error:', err);
      return withRobotsHeader(errorResponse('Unable to complete feature health check.', 500));
    }
  }

  if (
    path === '/api/catalog' ||
    path.startsWith('/api/catalog/') ||
    path === '/api/orders' ||
    path === '/api/payments/razorpay/order' ||
    path === '/api/payments/razorpay/webhook'
  ) {
    try {
      const res = await handleCatalogAndOrderApi(request, env);
      if (res) return withRobotsHeader(res);
    } catch (err) {
      console.error('Worker Catalog/Order API error:', err);
      return withRobotsHeader(errorResponse('An unexpected catalog or checkout error occurred.', 500));
    }
  }

  if (
    path === '/api/consultations' ||
    path.startsWith('/api/consultations/') ||
    path === '/api/lab-tests' ||
    path.startsWith('/api/lab-tests/') ||
    path === '/api/physiotherapy' ||
    path.startsWith('/api/physiotherapy/') ||
    path === '/api/vaccination' ||
    path.startsWith('/api/vaccination/') ||
    path === '/api/prescriptions' ||
    path.startsWith('/api/prescriptions/') ||
    path.startsWith('/api/qr/')
  ) {
    try {
      const res = await handleServicesAndQrApi(request, env);
      if (res) return withRobotsHeader(res);
    } catch (err) {
      console.error('Worker Services/QR API error:', err);
      return withRobotsHeader(
        errorResponse('An unexpected services or verification error occurred.', 500)
      );
    }
  }

  if (path === '/api/contact') {
    try {
      const res = await handleContactApi(request, env);
      if (res) return withRobotsHeader(res);
    } catch (err) {
      console.error('Worker Contact API error:', err);
      return withRobotsHeader(
        errorResponse('Unable to send your enquiry right now. Please try again shortly.', 500)
      );
    }
  }

  const res = await handleApiRequest(request, env);
  return withRobotsHeader(res);
}

async function fetchAsset(env, requestUrl, assetPath, method = 'GET') {
  if (!env?.ASSETS?.fetch) return null;
  const targetUrl = new URL(assetPath, requestUrl);
  const headers = assetPath === '/index.html' ? { Accept: 'text/html' } : undefined;
  return env.ASSETS.fetch(
    new Request(targetUrl.toString(), {
      method: method === 'HEAD' ? 'HEAD' : 'GET',
      ...(headers ? { headers } : {}),
    })
  );
}

async function safeSupabaseQuery(promise, timeoutMs = 2500) {
  let timerId;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timerId = setTimeout(() => reject(new Error('Catalog lookup timeout')), timeoutMs);
      }),
    ]);
  } finally {
    if (timerId) clearTimeout(timerId);
  }
}

async function lookupDynamicCatalogEntry(env, kind, slug) {
  const cfg = resolveSupabaseConfig(env);
  if (!cfg.hasReadAccess) {
    return { status: 'unconfigured' };
  }

  const encodedSlug = encodeURIComponent(slug);

  const { value } = await withSingleflightCache({
    namespace: 'seo',
    key: `dyn:${cfg.url}:${kind}:${slug.toLowerCase()}`,
    ttlMs: 60_000,
    shouldCache: (res) => res?.status === 'active' || res?.status === 'gone',
    loader: async () => {
      try {
        if (kind === 'category') {
          const rows = await safeSupabaseQuery(
            supabaseRestRequest({
              url: cfg.url,
              apiKey: cfg.readKey,
              path: `categories?select=id,name,slug,badge,subtitle,description,image_url,image_path,display_order,is_active&slug=eq.${encodedSlug}&limit=1`,
            })
          );
          if (!Array.isArray(rows) || rows.length === 0) {
            return { status: 'not_found' };
          }
          const row = rows[0];
          const category = serializeCategoryRow(row);
          if (row.is_active === false) {
            return { status: 'gone', category };
          }
          const prodRows = await safeSupabaseQuery(
            supabaseRestRequest({
              url: cfg.url,
              apiKey: cfg.readKey,
              path: `products?select=id,category_id,name,slug,sku,brand,dosage_form,pack_size,price,mrp,stock_count,requires_prescription,image_url,image_path,description,is_active&category_id=eq.${encodeURIComponent(category.id)}&is_active=eq.true&order=created_at.desc&limit=3`,
            })
          ).catch(() => []);
          const categoryMap = new Map([[category.id, category]]);
          const products = (Array.isArray(prodRows) ? prodRows : []).map((r) =>
            serializeProductRow(r, categoryMap)
          );
          return { status: 'active', category, products };
        }

        const prodRows = await safeSupabaseQuery(
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: `products?select=id,category_id,name,slug,sku,brand,dosage_form,pack_size,price,mrp,stock_count,requires_prescription,image_url,image_path,description,is_active&slug=eq.${encodedSlug}&limit=1`,
          })
        );
        if (!Array.isArray(prodRows) || prodRows.length === 0) {
          return { status: 'not_found' };
        }
        const prodRow = prodRows[0];
        let parentCat = null;
        if (prodRow.category_id) {
          const catRows = await safeSupabaseQuery(
            supabaseRestRequest({
              url: cfg.url,
              apiKey: cfg.readKey,
              path: `categories?select=id,name,slug,badge,subtitle,description,image_url,image_path,display_order,is_active&id=eq.${encodeURIComponent(prodRow.category_id)}&limit=1`,
            })
          ).catch(() => []);
          if (Array.isArray(catRows) && catRows[0]) {
            parentCat = serializeCategoryRow(catRows[0]);
          }
        }
        const categoryMap = parentCat ? new Map([[parentCat.id, parentCat]]) : new Map();
        const product = serializeProductRow(prodRow, categoryMap);
        if (prodRow.is_active === false) {
          return { status: 'gone', product, category: parentCat };
        }
        return { status: 'active', product, category: parentCat };
      } catch {
        return { status: 'error' };
      }
    },
  });

  return value;
}

async function serveErrorPage(env, requestUrl, { pathname, statusCode, category = null, product = null }) {
  const meta = getRouteMeta({ pathname, category, product, statusCode });
  const securityHeaders = {
    'X-Robots-Tag': 'noindex, nofollow',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };

  if (statusCode === 404) {
    const prerendered404 = await fetchAsset(env, requestUrl, '/__pages/404.html');
    if (prerendered404 && prerendered404.status === 200) {
      return rewriteHtmlResponse(prerendered404, {
        meta,
        statusCode: 404,
        headers: securityHeaders,
      });
    }
  }

  const edgeBodyHtml = renderEdgeFallbackBody({
    pathname,
    meta,
    category,
    product,
    statusCode,
  });

  const indexAsset = await fetchAsset(env, requestUrl, '/index.html');
  if (indexAsset && indexAsset.status === 200) {
    return rewriteHtmlResponse(indexAsset, {
      meta,
      edgeBodyHtml,
      initialData: { initialCatalog: null, statusCode },
      statusCode,
      headers: securityHeaders,
    });
  }

  return new Response(buildStandaloneFallbackHtml({ meta, bodyHtml: edgeBodyHtml }), {
    status: statusCode,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      ...securityHeaders,
    },
  });
}

async function handleSitemapRequest(request, env, url) {
  const path = url.pathname;
  const isLocalHost = isLocalOrPreviewHost(url.hostname);
  const headers = {
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': isLocalHost
      ? 'no-store'
      : 'public, max-age=300, stale-while-revalidate=3600',
    'X-Robots-Tag': 'noindex',
  };

  if (path === '/sitemap.xml') {
    const xml = buildSitemapIndexXml();
    return new Response(request.method === 'HEAD' ? null : xml, { status: 200, headers });
  }

  if (path === '/sitemap-pages.xml') {
    const xml = buildPagesSitemapXml();
    return new Response(request.method === 'HEAD' ? null : xml, { status: 200, headers });
  }

  const cfg = resolveSupabaseConfig(env);
  if (path === '/sitemap-categories.xml') {
    let rows = [];
    if (cfg.hasReadAccess) {
      try {
        const { value } = await withSingleflightCache({
          namespace: 'seo',
          key: `sitemap-cats:${cfg.url}`,
          ttlMs: 120_000,
          shouldCache: (res) => Array.isArray(res) && res.length > 0,
          loader: () =>
            safeSupabaseQuery(
              supabaseRestRequest({
                url: cfg.url,
                apiKey: cfg.readKey,
                path: 'categories?select=slug,is_active,created_at,updated_at&is_active=eq.true&order=display_order.asc,created_at.asc&limit=500',
              })
            ),
        });
        if (Array.isArray(value)) rows = value;
      } catch {
        const assetFallback = await fetchAsset(env, url, '/sitemap-categories.xml', request.method);
        if (assetFallback && assetFallback.status === 200) return assetFallback;
      }
    } else {
      const assetFallback = await fetchAsset(env, url, '/sitemap-categories.xml', request.method);
      if (assetFallback && assetFallback.status === 200) return assetFallback;
    }
    const xml = buildCategoriesSitemapXml({ categories: rows });
    return new Response(request.method === 'HEAD' ? null : xml, { status: 200, headers });
  }

  if (path === '/sitemap-products.xml') {
    let rows = [];
    if (cfg.hasReadAccess) {
      try {
        const { value } = await withSingleflightCache({
          namespace: 'seo',
          key: `sitemap-prods:${cfg.url}`,
          ttlMs: 120_000,
          shouldCache: (res) => Array.isArray(res) && res.length > 0,
          loader: () =>
            safeSupabaseQuery(
              supabaseRestRequest({
                url: cfg.url,
                apiKey: cfg.readKey,
                path: 'products?select=slug,is_active,created_at,updated_at&is_active=eq.true&order=created_at.desc&limit=500',
              })
            ),
        });
        if (Array.isArray(value)) rows = value;
      } catch {
        const assetFallback = await fetchAsset(env, url, '/sitemap-products.xml', request.method);
        if (assetFallback && assetFallback.status === 200) return assetFallback;
      }
    } else {
      const assetFallback = await fetchAsset(env, url, '/sitemap-products.xml', request.method);
      if (assetFallback && assetFallback.status === 200) return assetFallback;
    }
    const xml = buildProductsSitemapXml({ products: rows });
    return new Response(request.method === 'HEAD' ? null : xml, { status: 200, headers });
  }

  return null;
}

async function fetchPublicMarkdownCatalog(env) {
  const cfg = resolveSupabaseConfig(env);
  if (!cfg.hasReadAccess) {
    return { categories: [], products: [], doctors: [], labTests: [], physiotherapyServices: [], vaccinationServices: [] };
  }
  const { value } = await withSingleflightCache({
    namespace: 'seo',
    key: `llms-md:${cfg.url}`,
    ttlMs: 120_000,
    shouldCache: (res) => Boolean(res && (res.categories.length > 0 || res.products.length > 0)),
    loader: async () => {
      try {
        const [catRows, prodRows, docRows, labRows, physioRows, vacRows] = await Promise.all([
          safeSupabaseQuery(
            supabaseRestRequest({
              url: cfg.url,
              apiKey: cfg.readKey,
              path: 'categories?select=id,name,slug,badge,subtitle,description,is_active&is_active=eq.true&order=display_order.asc&limit=40',
            })
          ).catch(() => []),
          safeSupabaseQuery(
            supabaseRestRequest({
              url: cfg.url,
              apiKey: cfg.readKey,
              path: 'products?select=id,category_id,name,slug,sku,brand,pack_size,price,mrp,stock_count,requires_prescription,description,is_active&is_active=eq.true&order=created_at.desc&limit=60',
            })
          ).catch(() => []),
          safeSupabaseQuery(
            supabaseRestRequest({
              url: cfg.url,
              apiKey: cfg.readKey,
              path: 'doctors?select=id,full_name,specialty,consultation_fee,is_active&is_active=eq.true&limit=25',
            })
          ).catch(() => []),
          safeSupabaseQuery(
            supabaseRestRequest({
              url: cfg.url,
              apiKey: cfg.readKey,
              path: 'lab_tests?select=id,name,sample_type,report_time,price_inr,is_active&is_active=eq.true&limit=40',
            })
          ).catch(() => []),
          safeSupabaseQuery(
            supabaseRestRequest({
              url: cfg.url,
              apiKey: cfg.readKey,
              path: 'physiotherapy_services?select=id,name,category,therapist_name,session_duration,price_inr,is_active&is_active=eq.true&limit=40',
            })
          ).catch(() => []),
          safeSupabaseQuery(
            supabaseRestRequest({
              url: cfg.url,
              apiKey: cfg.readKey,
              path: 'vaccination_services?select=id,name,category,age_group,dose_info,price_inr,is_active&is_active=eq.true&limit=40',
            })
          ).catch(() => []),
        ]);
        const categories = (Array.isArray(catRows) ? catRows : []).map(serializeCategoryRow);
        const catMap = new Map(categories.map((c) => [c.id, c]));
        const products = (Array.isArray(prodRows) ? prodRows : []).map((r) => serializeProductRow(r, catMap));
        const doctors = (Array.isArray(docRows) ? docRows : []).map((d) => ({
          id: d.id,
          fullName: d.full_name,
          specialty: d.specialty,
          consultationFeeInr: Number(d.consultation_fee || 0) / 100,
          isActive: d.is_active !== false,
        }));
        const labTests = (Array.isArray(labRows) ? labRows : []).map((t) => ({
          id: t.id,
          name: t.name,
          sampleType: t.sample_type,
          reportTime: t.report_time,
          priceInr: Number(t.price_inr ?? t.price ?? 0),
          isActive: t.is_active !== false,
        }));
        const physiotherapyServices = (Array.isArray(physioRows) ? physioRows : []).map((p) => ({
          id: p.id,
          name: p.name,
          category: p.category,
          therapistName: p.therapist_name,
          sessionDuration: p.session_duration,
          priceInr: Number(p.price_inr ?? 0),
          isActive: p.is_active !== false,
        }));
        const vaccinationServices = (Array.isArray(vacRows) ? vacRows : []).map((v) => ({
          id: v.id,
          name: v.name,
          category: v.category,
          ageGroup: v.age_group,
          doseInfo: v.dose_info,
          priceInr: Number(v.price_inr ?? 0),
          isActive: v.is_active !== false,
        }));
        return { categories, products, doctors, labTests, physiotherapyServices, vaccinationServices };
      } catch {
        return { categories: [], products: [], doctors: [], labTests: [], physiotherapyServices: [], vaccinationServices: [] };
      }
    },
  });
  return value;
}

function buildMarkdownResponse(markdown, canonicalPath, method = 'GET', isLocalHost = false) {
  const canonicalUrl = `https://medicsyspharmacy.in${canonicalPath === '/' ? '/' : canonicalPath}`;
  return new Response(method === 'HEAD' ? null : markdown, {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'X-Robots-Tag': 'index, follow',
      Link: `<${canonicalUrl}>; rel="canonical"`,
      Vary: 'Accept',
      'Cache-Control': isLocalHost
        ? 'no-store'
        : 'public, max-age=300, stale-while-revalidate=3600',
    },
  });
}

async function handlePublicHtmlRequest(request, env) {
  const url = new URL(request.url);
  const rawPathname = url.pathname;

  if (rawPathname === '/__pages' || rawPathname.startsWith('/__pages/')) {
    return serveErrorPage(env, url, { pathname: rawPathname, statusCode: 404 });
  }

  if (request.method === 'GET' || request.method === 'HEAD') {
    const redirectLocation = computeCanonicalRedirectUrl(url);
    if (redirectLocation) {
      return new Response(null, {
        status: 301,
        headers: {
          Location: redirectLocation,
          'Cache-Control': 'public, max-age=3600',
        },
      });
    }

    if (
      rawPathname === '/sitemap.xml' ||
      rawPathname === '/sitemap-pages.xml' ||
      rawPathname === '/sitemap-categories.xml' ||
      rawPathname === '/sitemap-products.xml'
    ) {
      const sitemapRes = await handleSitemapRequest(request, env, url);
      if (sitemapRes) return sitemapRes;
    }

    if (rawPathname === '/llms.txt' || rawPathname === '/llms-full.txt') {
      const isLocalHost = isLocalOrPreviewHost(url.hostname);
      const mdCatalog = await fetchPublicMarkdownCatalog(env);
      const bodyText =
        rawPathname === '/llms-full.txt'
          ? buildLlmsFullTxt(mdCatalog)
          : buildLlmsTxt(mdCatalog);
      return new Response(request.method === 'HEAD' ? null : bodyText, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'X-Robots-Tag': 'index, follow',
          'Cache-Control': isLocalHost
            ? 'no-store'
            : 'public, max-age=300, stale-while-revalidate=3600',
        },
      });
    }

    const acceptHeader = String(request.headers.get('Accept') || '').toLowerCase();
    const isMdSuffix = rawPathname.toLowerCase().endsWith('.md');
    const prefersMarkdown = acceptHeader.includes('text/markdown') && !acceptHeader.includes('text/html');
    if (isMdSuffix || prefersMarkdown) {
      const isLocalHost = isLocalOrPreviewHost(url.hostname);
      const targetRawPath = isMdSuffix
        ? rawPathname.toLowerCase() === '/index.md'
          ? '/'
          : rawPathname.slice(0, -3) || '/'
        : rawPathname;
      const targetNorm = normalizePathname(targetRawPath);
      if (isPrivatePathname(targetNorm)) {
        return serveErrorPage(env, url, { pathname: targetNorm, statusCode: 404 });
      }
      if (targetNorm.startsWith('/category/') || targetNorm.startsWith('/product/')) {
        const isCat = targetNorm.startsWith('/category/');
        const slug = safeDecodeURIComponent(
          targetNorm.slice(isCat ? '/category/'.length : '/product/'.length)
        );
        if (!slug) {
          return serveErrorPage(env, url, { pathname: targetNorm, statusCode: 404 });
        }
        const lookup = await lookupDynamicCatalogEntry(env, isCat ? 'category' : 'product', slug);
        if (lookup.status === 'active') {
          const md = buildPageMarkdown({
            pathname: targetNorm,
            category: lookup.category || null,
            product: lookup.product || null,
            products: lookup.products || [],
          });
          if (md) return buildMarkdownResponse(md, targetNorm, request.method, isLocalHost);
        }
        return serveErrorPage(env, url, { pathname: targetNorm, statusCode: 404 });
      }
      if (isStaticPublicPathname(targetNorm)) {
        const mdCatalog =
          targetNorm === '/' ||
          targetNorm === '/products' ||
          targetNorm === '/doctor-consultancy' ||
          targetNorm === '/lab-tests' ||
          targetNorm === '/physiotherapy' ||
          targetNorm === '/vaccination'
            ? await fetchPublicMarkdownCatalog(env)
            : {};
        const md = buildPageMarkdown({ pathname: targetNorm, ...mdCatalog });
        if (md) return buildMarkdownResponse(md, targetNorm, request.method, isLocalHost);
      }
      return serveErrorPage(env, url, { pathname: targetNorm, statusCode: 404 });
    }
  }

  if (isStaticAssetPath(rawPathname)) {
    if (env?.ASSETS?.fetch) {
      const assetRes = await env.ASSETS.fetch(request);
      if (assetRes.status === 200 && rawPathname.startsWith('/assets/')) {
        const h = new Headers(assetRes.headers);
        if (!h.get('Cache-Control')) {
          h.set('Cache-Control', 'public, max-age=31536000, immutable');
        }
        return new Response(assetRes.body, { status: 200, headers: h });
      }
      return assetRes;
    }
    return new Response('Not Found', { status: 404 });
  }

  const pathname = normalizePathname(rawPathname);

  if (isPrivatePathname(pathname)) {
    const meta = getRouteMeta({ pathname });
    const referrerPolicy =
      pathname === '/scan-qr' ? 'no-referrer' : 'strict-origin-when-cross-origin';
    const headers = {
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      'Referrer-Policy': referrerPolicy,
    };
    const indexAsset = await fetchAsset(env, url, '/index.html');
    if (indexAsset && indexAsset.status === 200) {
      return rewriteHtmlResponse(indexAsset, { meta, statusCode: 200, headers });
    }
    return new Response(
      buildStandaloneFallbackHtml({ meta, bodyHtml: renderEdgeFallbackBody({ pathname, meta }) }),
      {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8', ...headers },
      }
    );
  }

  if (isStaticPublicPathname(pathname)) {
    const meta = getRouteMeta({ pathname });
    const isLocalHost = isLocalOrPreviewHost(url.hostname);
    const publicHeaders = {
      'X-Robots-Tag': 'index, follow',
      'Cache-Control': isLocalHost
        ? 'no-store'
        : 'public, max-age=300, stale-while-revalidate=3600',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    };

    const assetPath = routeToPrerenderAssetPath(pathname);
    if (assetPath) {
      const prerendered = await fetchAsset(env, url, assetPath);
      if (prerendered && prerendered.status === 200) {
        return new Response(prerendered.body, {
          status: 200,
          headers: (() => {
            const h = new Headers(prerendered.headers);
            if (!h.get('Content-Type')) h.set('Content-Type', 'text/html; charset=utf-8');
            for (const [k, v] of Object.entries(publicHeaders)) h.set(k, v);
            return h;
          })(),
        });
      }
    }

    const indexAsset = await fetchAsset(env, url, '/index.html');
    if (indexAsset && indexAsset.status === 200) {
      return rewriteHtmlResponse(indexAsset, {
        meta,
        statusCode: 200,
        headers: publicHeaders,
      });
    }
    return new Response(
      buildStandaloneFallbackHtml({ meta, bodyHtml: renderEdgeFallbackBody({ pathname, meta }) }),
      { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', ...publicHeaders } }
    );
  }

  if (pathname.startsWith('/category/') || pathname.startsWith('/product/')) {
    const isCategory = pathname.startsWith('/category/');
    const slug = safeDecodeURIComponent(
      pathname.slice(isCategory ? '/category/'.length : '/product/'.length)
    );
    if (!slug) {
      return serveErrorPage(env, url, { pathname, statusCode: 404 });
    }
    const prerenderPath = routeToPrerenderAssetPath(pathname);
    const [prerenderRes, liveLookup] = await Promise.all([
      prerenderPath ? fetchAsset(env, url, prerenderPath) : Promise.resolve(null),
      lookupDynamicCatalogEntry(env, isCategory ? 'category' : 'product', slug),
    ]);

    if (liveLookup.status === 'gone') {
      return serveErrorPage(env, url, {
        pathname,
        statusCode: 410,
        category: liveLookup.category || null,
        product: liveLookup.product || null,
      });
    }

    if (liveLookup.status === 'not_found') {
      return serveErrorPage(env, url, { pathname, statusCode: 404 });
    }

    const isLocalHost = isLocalOrPreviewHost(url.hostname);
    const dynamicHeaders = {
      'X-Robots-Tag': 'index, follow',
      'Cache-Control': isLocalHost
        ? 'no-store'
        : 'public, max-age=60, stale-while-revalidate=600',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    };

    if (prerenderRes && prerenderRes.status === 200) {
      const h = new Headers(prerenderRes.headers);
      if (!h.get('Content-Type')) h.set('Content-Type', 'text/html; charset=utf-8');
      for (const [k, v] of Object.entries(dynamicHeaders)) h.set(k, v);
      return new Response(prerenderRes.body, { status: 200, headers: h });
    }

    if (liveLookup.status === 'active') {
      const meta = getRouteMeta({
        pathname,
        category: liveLookup.category || null,
        product: liveLookup.product || null,
        products: liveLookup.products || [],
        statusCode: 200,
      });
      const edgeBodyHtml = renderEdgeFallbackBody({
        pathname,
        meta,
        category: liveLookup.category || null,
        categoryProducts: liveLookup.products || [],
        product: liveLookup.product || null,
      });
      const initialCatalog = {
        categories: liveLookup.category ? [liveLookup.category] : [],
        products: liveLookup.product
          ? [liveLookup.product]
          : Array.isArray(liveLookup.products)
            ? liveLookup.products
            : [],
      };
      const indexAsset = await fetchAsset(env, url, '/index.html');
      if (indexAsset && indexAsset.status === 200) {
        return rewriteHtmlResponse(indexAsset, {
          meta,
          edgeBodyHtml,
          initialData: { initialCatalog, statusCode: 200 },
          statusCode: 200,
          headers: dynamicHeaders,
        });
      }
      return new Response(buildStandaloneFallbackHtml({ meta, bodyHtml: edgeBodyHtml }), {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8', ...dynamicHeaders },
      });
    }

    if (liveLookup.status === 'error') {
      const meta = getRouteMeta({ pathname, statusCode: 200 });
      const fallbackHeaders = {
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      };
      const indexAsset = await fetchAsset(env, url, '/index.html');
      if (indexAsset && indexAsset.status === 200) {
        return rewriteHtmlResponse(indexAsset, {
          meta,
          statusCode: 200,
          headers: fallbackHeaders,
        });
      }
      return new Response(
        buildStandaloneFallbackHtml({ meta, bodyHtml: renderEdgeFallbackBody({ pathname, meta }) }),
        { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', ...fallbackHeaders } }
      );
    }

    return serveErrorPage(env, url, { pathname, statusCode: 404 });
  }

  return serveErrorPage(env, url, { pathname, statusCode: 404 });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/admin' || url.pathname.startsWith('/api/admin/')) {
      try {
        const res = await handleAdminApiRequest(request, env);
        return withRobotsHeader(res);
      } catch (err) {
        console.error('Worker Admin API error:', err);
        return withRobotsHeader(
          errorResponse('An unexpected admin server error occurred. Please try again.', 500)
        );
      }
    }

    if (url.pathname.startsWith('/api/')) {
      try {
        return await routeApiRequest(request, env);
      } catch (err) {
        console.error('Worker API error:', err);
        return withRobotsHeader(
          errorResponse('An unexpected server error occurred. Please try again.', 500)
        );
      }
    }

    if (isAdminPagePath(url.pathname)) {
      try {
        return await handleAdminPageRequest(request, env);
      } catch (err) {
        console.error('Worker Admin Page guard error:', err);
        return new Response('Admin access check failed.', { status: 500 });
      }
    }

    const publicRes = await handlePublicHtmlRequest(request, env);
    const ct = String(publicRes.headers.get('Content-Type') || '').toLowerCase();
    const h = new Headers(publicRes.headers);
    applyPublicSecurityHeaders(h, {
      request,
      isHtml: ct.includes('text/html'),
    });
    return new Response(publicRes.body, {
      status: publicRes.status,
      statusText: publicRes.statusText,
      headers: h,
    });
  },
};
