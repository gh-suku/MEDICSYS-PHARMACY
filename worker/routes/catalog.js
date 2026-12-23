/**
 * Public Storefront Catalog, Razorpay Payment & Checkout Order API routes
 * (`/api/catalog`, `/api/payments/razorpay/order`, `/api/orders`).
 * Reads ONLY Admin-created active categories & products from Supabase
 * (no hardcoded starter catalog fallback), enforces Store Pickup vs Satanpur-only
 * Home Delivery (first 5 km free, ₹20/km beyond 5 km, max 15 km), sends themed payment invoice emails with PDF
 * attachments from `account@medicsyspharmacy.in`, and generates Delivery QR tokens.
 */

import {
  calculateDeliveryFeeInr,
  CATALOG_PAGE_SIZE,
  DELIVERY_CONFIG,
  MAX_CATALOG_PAGE_SIZE,
} from '../../src/data/catalogDefaults.js';
import {
  cachedPublicJsonResponse,
  parsePaginationParams,
  sanitizePostgrestSearchTerm,
  withSingleflightCache,
} from '../lib/queryCache.js';
import {
  checkRateLimit,
  claimRedeemedPayment,
  recordSecurityAuditLog,
  releaseRedeemedPayment,
  resolveDatabase,
} from '../lib/db.js';
import {
  errorResponse,
  getClientIp,
  jsonResponse,
  parseJsonBody,
  readRawRequestBody,
  verifySameOriginMutation,
} from '../lib/http.js';
import { sendPaymentInvoiceEmail } from '../lib/mailjet.js';
import {
  buildQrScanUrl,
  createQrVerificationToken,
  resolvePublicOrigin,
} from '../lib/qr.js';
import {
  createCheckoutIntegrityToken,
  createRazorpayOrder,
  fetchRazorpayOrder,
  getRazorpayUnconfiguredMessage,
  resolveRazorpayConfig,
  resolveRazorpayWebhookSecret,
  verifyCheckoutIntegrityToken,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from '../lib/razorpay.js';
import {
  isMissingColumnError,
  isMissingRelationError,
  resolveSupabaseConfig,
  serializeCategoryRow,
  serializeProductRow,
  supabaseCountRows,
  supabasePagedRestRequest,
  supabaseRestRequest,
} from '../lib/supabase.js';
import { isValidEmail, normalizeEmail, normalizeFullName, normalizePhone } from '../lib/validation.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function enrichCategoriesWithCounts(categories, products) {
  const countMap = new Map();
  for (const prod of products) {
    const key = prod.categoryId || prod.categorySlug;
    countMap.set(key, (countMap.get(key) || 0) + 1);
  }
  return categories.map((cat) => ({
    ...cat,
    productCount: countMap.get(cat.id) ?? countMap.get(cat.slug) ?? 0,
  }));
}

function generateOrderNumber() {
  return `MED-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto
    .randomUUID()
    .slice(0, 6)
    .toUpperCase()}`;
}

function isLegacyPaymentMethodConstraintError(err) {
  const code = String(err?.code || '');
  const message = `${err?.message || ''} ${err?.details || ''}`.toLowerCase();
  return (
    code === '23514' &&
    (message.includes('orders_payment_method_check') || message.includes('payment_method'))
  );
}

const CATEGORY_SELECT_FIELDS =
  'id,name,slug,badge,subtitle,description,image_url,image_path,display_order,is_active,created_at';
const PRODUCT_SELECT_FIELDS =
  'id,category_id,name,slug,sku,brand,dosage_form,pack_size,price,mrp,stock_count,requires_prescription,image_url,image_path,description,is_active,created_at';

function unconfiguredCatalogState(cfg) {
  return {
    source: 'unconfigured',
    supabaseConfigured: false,
    supabaseTablesReady: false,
    urlConfigured: Boolean(cfg.url),
    readKeyConfigured: Boolean(cfg.readKey),
  };
}

function shouldCacheCatalogResult(result) {
  return Boolean(
    result &&
      result.source === 'supabase' &&
      result.supabaseTablesReady === true &&
      !result.catalogUnavailable
  );
}

async function fetchCategoryMapByIds(cfg, categoryIds = [], existingMap = new Map()) {
  const missingIds = [
    ...new Set(
      categoryIds.filter((id) => typeof id === 'string' && UUID_REGEX.test(id) && !existingMap.has(id))
    ),
  ];
  if (missingIds.length === 0) return existingMap;

  const map = new Map(existingMap);
  try {
    const rows = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.readKey,
      path: `categories?select=${CATEGORY_SELECT_FIELDS}&id=in.(${missingIds.join(',')})&limit=${missingIds.length}`,
    });
    for (const row of Array.isArray(rows) ? rows : []) {
      const cat = serializeCategoryRow(row);
      map.set(cat.id, cat);
    }
  } catch {
    // Non-fatal: products still serialize without parent category enrichment
  }
  return map;
}

async function attachExactProductCounts(cfg, categories = []) {
  if (!Array.isArray(categories) || categories.length === 0) return [];
  const counts = await Promise.all(
    categories.map((cat) =>
      cat?.id && UUID_REGEX.test(cat.id)
        ? supabaseCountRows({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: `products?select=id&category_id=eq.${encodeURIComponent(cat.id)}&is_active=eq.true`,
          }).catch(() => 0)
        : Promise.resolve(0)
    )
  );
  return categories.map((cat, idx) => ({
    ...cat,
    productCount: Number(counts[idx] || 0),
  }));
}

async function queryPaginatedCategories(cfg, { offset = 0, limit = CATALOG_PAGE_SIZE, q = '' } = {}) {
  const cleanQ = sanitizePostgrestSearchTerm(q);
  const filters = ['is_active=eq.true'];
  if (cleanQ) {
    const encoded = encodeURIComponent(`*${cleanQ}*`);
    filters.push(`or=(name.ilike.${encoded},slug.ilike.${encoded},badge.ilike.${encoded})`);
  }

  const page = await supabasePagedRestRequest({
    url: cfg.url,
    apiKey: cfg.readKey,
    path: `categories?select=${CATEGORY_SELECT_FIELDS}&${filters.join('&')}&order=display_order.asc,created_at.asc&limit=${limit}&offset=${offset}`,
  });

  const rawCategories = page.rows.map(serializeCategoryRow);
  const categories = await attachExactProductCounts(cfg, rawCategories);
  const total = page.hasExactCount ? page.total : offset + categories.length;
  const hasMore = page.hasExactCount ? offset + categories.length < total : categories.length >= limit;

  return { categories, total, hasMore, hasExactCount: page.hasExactCount };
}

function mapSortToPostgrestOrder(sortBy) {
  if (sortBy === 'price_asc') return 'price.asc,created_at.desc';
  if (sortBy === 'price_desc') return 'price.desc,created_at.desc';
  return 'created_at.desc';
}

async function queryPaginatedProducts(
  cfg,
  {
    offset = 0,
    limit = CATALOG_PAGE_SIZE,
    category = '',
    q = '',
    rx = 'all',
    sort = 'featured',
    knownCategoryMap = new Map(),
  } = {}
) {
  const filters = ['is_active=eq.true'];
  let activeCategory = null;
  let categoryMap = new Map(knownCategoryMap);

  const cleanCategory = String(category || '').trim();
  if (cleanCategory) {
    const matchFromMap = [...categoryMap.values()].find(
      (c) => c.slug === cleanCategory || c.id === cleanCategory
    );
    if (matchFromMap) {
      activeCategory = matchFromMap;
    } else {
      const catFilter = UUID_REGEX.test(cleanCategory)
        ? `id=eq.${encodeURIComponent(cleanCategory)}`
        : `slug=eq.${encodeURIComponent(cleanCategory)}`;
      const catRows = await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.readKey,
        path: `categories?select=${CATEGORY_SELECT_FIELDS}&${catFilter}&is_active=eq.true&limit=1`,
      }).catch(() => []);
      if (Array.isArray(catRows) && catRows[0]) {
        activeCategory = serializeCategoryRow(catRows[0]);
        categoryMap.set(activeCategory.id, activeCategory);
      } else {
        return { products: [], total: 0, hasMore: false, activeCategory: null };
      }
    }
    filters.push(`category_id=eq.${encodeURIComponent(activeCategory.id)}`);
  }

  if (rx === 'otc') {
    filters.push('requires_prescription=eq.false');
  } else if (rx === 'rx') {
    filters.push('requires_prescription=eq.true');
  }

  const cleanQ = sanitizePostgrestSearchTerm(q);
  if (cleanQ) {
    const encoded = encodeURIComponent(`*${cleanQ}*`);
    filters.push(`or=(name.ilike.${encoded},brand.ilike.${encoded},sku.ilike.${encoded})`);
  }

  const order = mapSortToPostgrestOrder(sort);
  const page = await supabasePagedRestRequest({
    url: cfg.url,
    apiKey: cfg.readKey,
    path: `products?select=${PRODUCT_SELECT_FIELDS}&${filters.join('&')}&order=${order}&limit=${limit}&offset=${offset}`,
  });

  if (page.rows.length > 0) {
    categoryMap = await fetchCategoryMapByIds(
      cfg,
      page.rows.map((r) => r.category_id),
      categoryMap
    );
  }

  let products = page.rows.map((row) => serializeProductRow(row, categoryMap));
  if (sort === 'discount' && products.length > 1) {
    const pct = (item) => {
      const p = Number(item.price || 0);
      const m = Number(item.mrp ?? p);
      return m > p && p > 0 ? (m - p) / m : 0;
    };
    products = [...products].sort((a, b) => pct(b) - pct(a));
  }

  const total = page.hasExactCount ? page.total : offset + products.length;
  const hasMore = page.hasExactCount ? offset + products.length < total : products.length >= limit;

  return { products, total, hasMore, hasExactCount: page.hasExactCount, activeCategory };
}

async function fetchLiveCatalog(
  env,
  {
    catLimit = CATALOG_PAGE_SIZE,
    catOffset = 0,
    prodLimit = CATALOG_PAGE_SIZE,
    prodOffset = 0,
    ttlMs = 0,
    cacheKey = '',
  } = {}
) {
  const cfg = resolveSupabaseConfig(env);
  if (!cfg.hasReadAccess) {
    return {
      ...unconfiguredCatalogState(cfg),
      categories: [],
      categoriesTotal: 0,
      categoriesHasMore: false,
      products: [],
      productsTotal: 0,
      productsHasMore: false,
      navCategories: [],
      navProducts: [],
    };
  }

  const key = cacheKey || `home:${cfg.url}:${catOffset}:${catLimit}:${prodOffset}:${prodLimit}`;
  const { value, cacheStatus } = await withSingleflightCache({
    namespace: 'catalog',
    key,
    ttlMs,
    shouldCache: shouldCacheCatalogResult,
    loader: async () => {
      try {
        const [catPage, prodPage] = await Promise.all([
          supabasePagedRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: `categories?select=${CATEGORY_SELECT_FIELDS}&is_active=eq.true&order=display_order.asc,created_at.asc&limit=${catLimit}&offset=${catOffset}`,
          }),
          supabasePagedRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: `products?select=${PRODUCT_SELECT_FIELDS}&is_active=eq.true&order=created_at.desc&limit=${prodLimit}&offset=${prodOffset}`,
          }),
        ]);

        const baseCategories = catPage.rows.map(serializeCategoryRow);
        const categoryMap = await fetchCategoryMapByIds(
          cfg,
          prodPage.rows.map((r) => r.category_id),
          new Map(baseCategories.map((c) => [c.id, c]))
        );
        const products = prodPage.rows.map((row) => serializeProductRow(row, categoryMap));
        const categories =
          catPage.hasExactCount || prodPage.hasExactCount
            ? await attachExactProductCounts(cfg, baseCategories)
            : enrichCategoriesWithCounts(baseCategories, products);

        const categoriesTotal = catPage.hasExactCount
          ? catPage.total
          : catOffset + categories.length;
        const productsTotal = prodPage.hasExactCount
          ? prodPage.total
          : prodOffset + products.length;

        return {
          source: 'supabase',
          supabaseConfigured: true,
          supabaseTablesReady: true,
          categories,
          categoriesTotal,
          categoriesHasMore: catPage.hasExactCount
            ? catOffset + categories.length < categoriesTotal
            : categories.length >= catLimit,
          products,
          productsTotal,
          productsHasMore: prodPage.hasExactCount
            ? prodOffset + products.length < productsTotal
            : products.length >= prodLimit,
          // Navbar reuses the exact same bounded home slice — 0 extra DB calls
          navCategories: categories.slice(0, CATALOG_PAGE_SIZE),
          navProducts: products.slice(0, CATALOG_PAGE_SIZE),
        };
      } catch (err) {
        if (isMissingRelationError(err)) {
          return {
            source: 'supabase',
            supabaseConfigured: true,
            supabaseTablesReady: false,
            categories: [],
            categoriesTotal: 0,
            categoriesHasMore: false,
            products: [],
            productsTotal: 0,
            productsHasMore: false,
            navCategories: [],
            navProducts: [],
          };
        }

        return {
          source: 'supabase',
          supabaseConfigured: true,
          supabaseTablesReady: false,
          catalogUnavailable: true,
          warning: 'Storefront catalog is temporarily unavailable.',
          categories: [],
          categoriesTotal: 0,
          categoriesHasMore: false,
          products: [],
          productsTotal: 0,
          productsHasMore: false,
          navCategories: [],
          navProducts: [],
        };
      }
    },
  });

  return { ...value, _cacheStatus: cacheStatus };
}

async function handleGetCatalogHome(request, env, url) {
  const { limit: catLimit } = parsePaginationParams(url.searchParams, {
    defaultLimit: CATALOG_PAGE_SIZE,
    maxLimit: 12,
    limitParam: 'catLimit',
    offsetParam: 'catOffset',
  });
  const { limit: prodLimit } = parsePaginationParams(url.searchParams, {
    defaultLimit: CATALOG_PAGE_SIZE,
    maxLimit: 12,
    limitParam: 'prodLimit',
    offsetParam: 'prodOffset',
  });

  const catalog = await fetchLiveCatalog(env, {
    catLimit,
    catOffset: 0,
    prodLimit,
    prodOffset: 0,
    ttlMs: 60_000,
  });
  const { _cacheStatus, ...cleanCatalog } = catalog;
  const rzp = resolveRazorpayConfig(env);
  const payload = {
    ok: true,
    deliveryConfig: DELIVERY_CONFIG,
    paymentConfig: {
      razorpayConfigured: rzp.configured,
      razorpayMode: rzp.mode,
    },
    ...cleanCatalog,
  };

  if (!shouldCacheCatalogResult(cleanCatalog)) {
    return jsonResponse(payload);
  }
  return cachedPublicJsonResponse(request, payload, {
    maxAgeSeconds: 60,
    staleWhileRevalidateSeconds: 300,
    cacheStatus: _cacheStatus,
  });
}

async function handleGetPaginatedCategories(request, env, url) {
  const cfg = resolveSupabaseConfig(env);
  const { limit, offset } = parsePaginationParams(url.searchParams, {
    defaultLimit: CATALOG_PAGE_SIZE,
    maxLimit: MAX_CATALOG_PAGE_SIZE,
  });
  const q = url.searchParams.get('q') || '';

  if (!cfg.hasReadAccess) {
    return jsonResponse({
      ok: true,
      ...unconfiguredCatalogState(cfg),
      items: [],
      categories: [],
      total: 0,
      offset,
      limit,
      hasMore: false,
    });
  }

  const { value, cacheStatus } = await withSingleflightCache({
    namespace: 'catalog',
    key: `cats:${cfg.url}:${offset}:${limit}:${q.trim().toLowerCase().slice(0, 64)}`,
    ttlMs: 60_000,
    shouldCache: shouldCacheCatalogResult,
    loader: async () => {
      try {
        const result = await queryPaginatedCategories(cfg, { offset, limit, q });
        return {
          source: 'supabase',
          supabaseConfigured: true,
          supabaseTablesReady: true,
          items: result.categories,
          categories: result.categories,
          total: result.total,
          offset,
          limit,
          hasMore: result.hasMore,
        };
      } catch (err) {
        return {
          source: 'supabase',
          supabaseConfigured: true,
          supabaseTablesReady: false,
          catalogUnavailable: !isMissingRelationError(err),
          items: [],
          categories: [],
          total: 0,
          offset,
          limit,
          hasMore: false,
        };
      }
    },
  });

  const payload = { ok: true, ...value };
  if (!shouldCacheCatalogResult(value)) {
    return jsonResponse(payload);
  }
  return cachedPublicJsonResponse(request, payload, {
    maxAgeSeconds: 60,
    staleWhileRevalidateSeconds: 300,
    cacheStatus,
  });
}

async function handleGetPaginatedProducts(request, env, url) {
  const cfg = resolveSupabaseConfig(env);
  const { limit, offset } = parsePaginationParams(url.searchParams, {
    defaultLimit: CATALOG_PAGE_SIZE,
    maxLimit: MAX_CATALOG_PAGE_SIZE,
  });
  const category = url.searchParams.get('category') || '';
  const q = url.searchParams.get('q') || '';
  const rxRaw = String(url.searchParams.get('rx') || 'all').toLowerCase();
  const rx = rxRaw === 'otc' || rxRaw === 'rx' ? rxRaw : 'all';
  const sortRaw = String(url.searchParams.get('sort') || 'featured').toLowerCase();
  const sort = ['featured', 'price_asc', 'price_desc', 'discount'].includes(sortRaw)
    ? sortRaw
    : 'featured';

  if (!cfg.hasReadAccess) {
    return jsonResponse({
      ok: true,
      ...unconfiguredCatalogState(cfg),
      items: [],
      products: [],
      total: 0,
      offset,
      limit,
      hasMore: false,
      activeCategory: null,
    });
  }

  const { value, cacheStatus } = await withSingleflightCache({
    namespace: 'catalog',
    key: `prods:${cfg.url}:${offset}:${limit}:${category.toLowerCase()}:${rx}:${sort}:${q
      .trim()
      .toLowerCase()
      .slice(0, 64)}`,
    ttlMs: 60_000,
    shouldCache: shouldCacheCatalogResult,
    loader: async () => {
      try {
        const result = await queryPaginatedProducts(cfg, {
          offset,
          limit,
          category,
          q,
          rx,
          sort,
        });
        return {
          source: 'supabase',
          supabaseConfigured: true,
          supabaseTablesReady: true,
          items: result.products,
          products: result.products,
          total: result.total,
          offset,
          limit,
          hasMore: result.hasMore,
          activeCategory: result.activeCategory || null,
        };
      } catch (err) {
        return {
          source: 'supabase',
          supabaseConfigured: true,
          supabaseTablesReady: false,
          catalogUnavailable: !isMissingRelationError(err),
          items: [],
          products: [],
          total: 0,
          offset,
          limit,
          hasMore: false,
          activeCategory: null,
        };
      }
    },
  });

  const payload = { ok: true, ...value };
  if (!shouldCacheCatalogResult(value)) {
    return jsonResponse(payload);
  }
  return cachedPublicJsonResponse(request, payload, {
    maxAgeSeconds: 60,
    staleWhileRevalidateSeconds: 300,
    cacheStatus,
  });
}

async function handleGetSingleProduct(request, env, slugOrId) {
  const cfg = resolveSupabaseConfig(env);
  const cleanKey = String(slugOrId || '').trim();
  if (!cleanKey) {
    return errorResponse('Product identifier is required.', 400);
  }
  if (!cfg.hasReadAccess) {
    return errorResponse('Product not found.', 404);
  }

  const { value, cacheStatus } = await withSingleflightCache({
    namespace: 'catalog',
    key: `pdp:${cfg.url}:${cleanKey.toLowerCase()}`,
    ttlMs: 60_000,
    shouldCache: (res) => Boolean(res && res.found === true),
    loader: async () => {
      try {
        const filter = UUID_REGEX.test(cleanKey)
          ? `id=eq.${encodeURIComponent(cleanKey)}`
          : `slug=eq.${encodeURIComponent(cleanKey)}`;
        const prodRows = await supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.readKey,
          path: `products?select=${PRODUCT_SELECT_FIELDS}&${filter}&is_active=eq.true&limit=1`,
        });
        const row = Array.isArray(prodRows) ? prodRows[0] : null;
        if (!row) return { found: false, status: 404 };

        let category = null;
        if (row.category_id) {
          const catRows = await supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: `categories?select=${CATEGORY_SELECT_FIELDS}&id=eq.${encodeURIComponent(
              row.category_id
            )}&limit=1`,
          }).catch(() => []);
          if (Array.isArray(catRows) && catRows[0]) {
            category = serializeCategoryRow(catRows[0]);
          }
        }

        const categoryMap = category ? new Map([[category.id, category]]) : new Map();
        const product = serializeProductRow(row, categoryMap);

        let relatedProducts = [];
        if (row.category_id) {
          const relRows = await supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: `products?select=${PRODUCT_SELECT_FIELDS}&category_id=eq.${encodeURIComponent(
              row.category_id
            )}&id=neq.${encodeURIComponent(row.id)}&is_active=eq.true&order=created_at.desc&limit=${CATALOG_PAGE_SIZE}`,
          }).catch(() => []);
          relatedProducts = (Array.isArray(relRows) ? relRows : []).map((r) =>
            serializeProductRow(r, categoryMap)
          );
        }

        return {
          found: true,
          product,
          category,
          relatedProducts,
        };
      } catch {
        return { found: false, status: 502 };
      }
    },
  });

  if (!value.found) {
    return errorResponse(
      value.status === 502 ? 'Unable to load product details right now.' : 'Product not found.',
      value.status || 404
    );
  }

  return cachedPublicJsonResponse(
    request,
    {
      ok: true,
      product: value.product,
      category: value.category,
      relatedProducts: value.relatedProducts,
    },
    { maxAgeSeconds: 60, staleWhileRevalidateSeconds: 300, cacheStatus }
  );
}

async function handleCatalogSearch(request, env, url) {
  const cfg = resolveSupabaseConfig(env);
  const { limit } = parsePaginationParams(url.searchParams, {
    defaultLimit: CATALOG_PAGE_SIZE,
    maxLimit: 12,
  });
  const q = sanitizePostgrestSearchTerm(url.searchParams.get('q') || '');

  if (!cfg.hasReadAccess) {
    return jsonResponse({
      ok: true,
      query: q,
      categories: [],
      products: [],
      categoriesTotal: 0,
      productsTotal: 0,
    });
  }

  const { value, cacheStatus } = await withSingleflightCache({
    namespace: 'catalog',
    key: `search:${cfg.url}:${limit}:${q.toLowerCase()}`,
    ttlMs: 30_000,
    shouldCache: shouldCacheCatalogResult,
    loader: async () => {
      try {
        const [catRes, prodRes] = await Promise.all([
          queryPaginatedCategories(cfg, { offset: 0, limit, q }),
          queryPaginatedProducts(cfg, { offset: 0, limit, q }),
        ]);
        return {
          source: 'supabase',
          supabaseTablesReady: true,
          query: q,
          categories: catRes.categories,
          categoriesTotal: catRes.total,
          products: prodRes.products,
          productsTotal: prodRes.total,
        };
      } catch {
        return {
          source: 'supabase',
          supabaseTablesReady: false,
          catalogUnavailable: true,
          query: q,
          categories: [],
          categoriesTotal: 0,
          products: [],
          productsTotal: 0,
        };
      }
    },
  });

  const payload = { ok: true, ...value };
  if (!shouldCacheCatalogResult(value)) {
    return jsonResponse(payload);
  }
  return cachedPublicJsonResponse(request, payload, {
    maxAgeSeconds: 30,
    staleWhileRevalidateSeconds: 120,
    cacheStatus,
  });
}

async function validateAndPrepareOrderData(payload, env) {
  const {
    customerName,
    customerPhone,
    customerEmail = '',
    fulfillmentType,
    villageName = '',
    addressLine = '',
    landmark = '',
    distanceKm = 0,
    notes = '',
    items,
  } = payload;

  const cleanName = normalizeFullName(customerName);
  const cleanPhone = normalizePhone(customerPhone);
  const cleanEmail = customerEmail ? normalizeEmail(customerEmail) : '';

  if (cleanName.length < 2 || cleanName.length > 100) {
    return { ok: false, response: errorResponse('Please enter your full name (2 to 100 characters).', 400) };
  }
  if (!cleanPhone) {
    return { ok: false, response: errorResponse('Please enter a valid 10-digit Indian mobile number.', 400) };
  }
  if (cleanEmail && !isValidEmail(cleanEmail)) {
    return {
      ok: false,
      response: errorResponse('Please enter a valid email address or leave it blank.', 400),
    };
  }

  if (fulfillmentType !== 'pickup' && fulfillmentType !== 'delivery') {
    return {
      ok: false,
      response: errorResponse('Please select either Pickup from Store or Delivery at Home.', 400),
    };
  }

  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return {
      ok: false,
      response: errorResponse('Your cart must contain at least 1 item to place an order.', 400),
    };
  }

  let validatedVillage = DELIVERY_CONFIG.allowedVillage;
  let validatedAddress = `Store Counter Pickup — ${DELIVERY_CONFIG.storeAddress}`;
  let validatedLandmark = '';
  let validatedDistanceKm = 0;
  let deliveryFeeInr = 0;

  if (fulfillmentType === 'delivery') {
    const cleanVillage = normalizeFullName(villageName);
    if (cleanVillage.toLowerCase() !== DELIVERY_CONFIG.allowedVillage.toLowerCase()) {
      return {
        ok: false,
        response: errorResponse(
          `Home delivery is currently available exclusively for ${DELIVERY_CONFIG.allowedVillage} village. Please choose Pickup from Store for other locations.`,
          400
        ),
      };
    }

    const cleanAddress = typeof addressLine === 'string' ? addressLine.trim().slice(0, 220) : '';
    if (cleanAddress.length < 5) {
      return {
        ok: false,
        response: errorResponse('Please enter your complete house / street address in Satanpur.', 400),
      };
    }

    const numericDistance = Number(distanceKm);
    if (!Number.isFinite(numericDistance) || numericDistance <= 0) {
      return {
        ok: false,
        response: errorResponse(
          `Please enter your distance from our Satanpur pharmacy (greater than 0 km and up to ${DELIVERY_CONFIG.maxDistanceKm} km).`,
          400
        ),
      };
    }

    if (numericDistance > DELIVERY_CONFIG.maxDistanceKm) {
      return {
        ok: false,
        response: errorResponse(
          `Delivery is not available beyond ${DELIVERY_CONFIG.maxDistanceKm} km from our ${DELIVERY_CONFIG.allowedVillage} store. Please select Pickup from Store.`,
          400
        ),
      };
    }

    validatedVillage = DELIVERY_CONFIG.allowedVillage;
    validatedAddress = cleanAddress;
    validatedLandmark = typeof landmark === 'string' ? landmark.trim().slice(0, 120) : '';
    validatedDistanceKm = Math.round(numericDistance * 100) / 100;
    deliveryFeeInr = calculateDeliveryFeeInr(validatedDistanceKm);
  }

  // Verify authoritative product prices from Admin-added Supabase products
  const cfg = resolveSupabaseConfig(env);
  const uniqueUuidIds = [
    ...new Set(
      items
        .map((item) =>
          typeof item?.id === 'string' && UUID_REGEX.test(item.id.trim()) ? item.id.trim() : null
        )
        .filter(Boolean)
    ),
  ];

  const liveProductsById = new Map();
  let catalogHasProducts = false;

  if (cfg.hasReadAccess) {
    if (uniqueUuidIds.length > 0) {
      try {
        const rows = await supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.readKey,
          path: `products?select=id,name,price,is_active&id=in.(${uniqueUuidIds.join(',')})`,
        });
        if (Array.isArray(rows)) {
          for (const row of rows) {
            if (row.is_active !== false) {
              liveProductsById.set(row.id, row);
            }
          }
        }
        if (liveProductsById.size > 0) {
          catalogHasProducts = true;
        }
      } catch (err) {
        if (cfg.hasWriteAccess && !isMissingRelationError(err)) {
          return {
            ok: false,
            response: errorResponse(
              'Unable to verify product pricing right now. Please try again.',
              502
            ),
          };
        }
      }
    }

    // When any item lacked an active UUID match, probe whether the live catalog has products
    // so attackers cannot bypass server-side pricing using fake slugs or unknown UUIDs.
    if (liveProductsById.size < uniqueUuidIds.length || uniqueUuidIds.length < items.length) {
      try {
        const activeProbe = await supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.readKey,
          path: 'products?select=id&is_active=eq.true&limit=1',
        });
        if (Array.isArray(activeProbe) && activeProbe.length > 0) {
          catalogHasProducts = true;
        }
      } catch (err) {
        if (cfg.hasWriteAccess && !isMissingRelationError(err)) {
          return {
            ok: false,
            response: errorResponse(
              'Unable to verify product pricing right now. Please try again.',
              502
            ),
          };
        }
      }
    }
  }

  const normalizedItems = [];
  let subtotalInr = 0;

  for (const rawItem of items) {
    const qty = Number.parseInt(String(rawItem?.quantity ?? 0), 10);
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
      return {
        ok: false,
        response: errorResponse('Each cart item quantity must be between 1 and 99.', 400),
      };
    }

    const itemId = typeof rawItem?.id === 'string' ? rawItem.id.trim() : '';
    const liveMatch = liveProductsById.get(itemId);

    if (cfg.hasReadAccess && catalogHasProducts && !liveMatch) {
      return {
        ok: false,
        response: errorResponse('One or more selected products are unavailable in our active catalog.', 400),
      };
    }

    const authoritativePrice = liveMatch ? Number(liveMatch.price) : Number(rawItem?.price);

    if (!Number.isFinite(authoritativePrice) || authoritativePrice <= 0) {
      return {
        ok: false,
        response: errorResponse('One or more cart items are missing a valid price.', 400),
      };
    }

    const itemName =
      liveMatch?.name ||
      (typeof rawItem?.name === 'string' ? rawItem.name.trim().slice(0, 120) : '');
    if (!itemName) {
      return {
        ok: false,
        response: errorResponse('Each cart item must include a product name.', 400),
      };
    }

    const lineTotal = Math.round(authoritativePrice * qty * 100) / 100;
    subtotalInr = Math.round((subtotalInr + lineTotal) * 100) / 100;

    normalizedItems.push({
      productId: liveMatch ? liveMatch.id : null,
      productName: itemName,
      categoryName:
        typeof rawItem?.category === 'string' ? rawItem.category.trim().slice(0, 80) : '',
      unitPriceInr: authoritativePrice,
      quantity: qty,
      lineTotalInr: lineTotal,
    });
  }

  const totalInr = Math.round((subtotalInr + deliveryFeeInr) * 100) / 100;
  const amountPaise = Math.round(totalInr * 100);

  return {
    ok: true,
    data: {
      cfg,
      cleanName,
      cleanPhone,
      cleanEmail,
      fulfillmentType,
      validatedVillage,
      validatedAddress,
      validatedLandmark,
      validatedDistanceKm,
      subtotalInr,
      deliveryFeeInr,
      totalInr,
      amountPaise,
      normalizedItems,
      cleanNotes: typeof notes === 'string' ? notes.trim().slice(0, 300) : '',
    },
  };
}

async function handleCreateRazorpayOrder(request, env) {
  const parsed = await parseJsonBody(request, 64 * 1024);
  if (!parsed.ok) return errorResponse(parsed.error, parsed.status);

  const rzp = resolveRazorpayConfig(env);
  if (!rzp.configured) {
    return errorResponse(getRazorpayUnconfiguredMessage(rzp, 'Offline Payment'), 503);
  }

  const preparedResult = await validateAndPrepareOrderData(parsed.data, env);
  if (!preparedResult.ok) return preparedResult.response;
  const prepared = preparedResult.data;

  const orderNumber = generateOrderNumber();

  let rzpOrder;
  try {
    rzpOrder = await createRazorpayOrder({
      keyId: rzp.keyId,
      keySecret: rzp.keySecret,
      amountPaise: prepared.amountPaise,
      currency: 'INR',
      receipt: orderNumber,
      notes: {
        store: 'Medicsys Pharmacy (Satanpur)',
        fulfillment_type: prepared.fulfillmentType,
        customer_phone: prepared.cleanPhone,
      },
      request,
      env,
    });
  } catch (err) {
    return errorResponse(err.message || 'Unable to initiate Razorpay payment.', err.status || 502);
  }

  const tokenSecret = String(env?.AUTH_SESSION_SECRET || '').trim() || rzp.keySecret;
  const checkoutToken = await createCheckoutIntegrityToken({
    razorpayOrderId: rzpOrder.id,
    amountPaise: prepared.amountPaise,
    orderNumber,
    secret: tokenSecret,
  });

  return jsonResponse(
    {
      ok: true,
      keyId: rzp.keyId,
      mode: rzp.mode,
      razorpayOrderId: rzpOrder.id,
      amount: Number(rzpOrder.amount ?? prepared.amountPaise),
      currency: rzpOrder.currency || 'INR',
      orderNumber,
      checkoutToken,
      pricing: {
        subtotalInr: prepared.subtotalInr,
        deliveryFeeInr: prepared.deliveryFeeInr,
        totalInr: prepared.totalInr,
      },
    },
    201
  );
}

async function handleCreateOrder(request, env) {
  const parsed = await parseJsonBody(request, 64 * 1024);
  if (!parsed.ok) return errorResponse(parsed.error, parsed.status);

  const {
    paymentMethod,
    razorpayOrderId = '',
    razorpayPaymentId = '',
    razorpaySignature = '',
    checkoutToken = '',
  } = parsed.data;

  if (paymentMethod !== 'razorpay' && paymentMethod !== 'offline') {
    return errorResponse('Please select either Razorpay Online Payment or Offline payment.', 400);
  }

  let preVerifiedRazorpay = null;
  if (paymentMethod === 'razorpay') {
    const rzp = resolveRazorpayConfig(env);
    if (!rzp.configured) {
      return errorResponse(getRazorpayUnconfiguredMessage(rzp, 'Offline Payment'), 503);
    }

    const cleanOrderId = typeof razorpayOrderId === 'string' ? razorpayOrderId.trim() : '';
    const cleanPaymentId = typeof razorpayPaymentId === 'string' ? razorpayPaymentId.trim() : '';
    const cleanSignature = typeof razorpaySignature === 'string' ? razorpaySignature.trim() : '';

    if (!cleanOrderId || !cleanPaymentId || !cleanSignature) {
      return errorResponse(
        'Please complete the Razorpay payment before placing your order.',
        400
      );
    }

    const sigValid = await verifyRazorpayPaymentSignature({
      orderId: cleanOrderId,
      paymentId: cleanPaymentId,
      signature: cleanSignature,
      keySecret: rzp.keySecret,
    });
    if (!sigValid) {
      return errorResponse(
        'Razorpay payment signature verification failed. Order was not confirmed.',
        400
      );
    }

    preVerifiedRazorpay = { rzp, cleanOrderId, cleanPaymentId };
  }

  const preparedResult = await validateAndPrepareOrderData(parsed.data, env);
  if (!preparedResult.ok) return preparedResult.response;
  const prepared = preparedResult.data;

  let orderNumber = generateOrderNumber();
  let paymentStatus = 'pending';
  let paymentReference = 'OFFLINE-PAY';
  let verifiedRazorpayOrderId = '';

  if (preVerifiedRazorpay) {
    const { rzp, cleanOrderId, cleanPaymentId } = preVerifiedRazorpay;

    if (typeof checkoutToken === 'string' && checkoutToken.trim()) {
      const tokenSecret = String(env?.AUTH_SESSION_SECRET || '').trim() || rzp.keySecret;
      const tokenCheck = await verifyCheckoutIntegrityToken({
        token: checkoutToken,
        razorpayOrderId: cleanOrderId,
        amountPaise: prepared.amountPaise,
        secret: tokenSecret,
      });
      if (!tokenCheck.ok) {
        return errorResponse(tokenCheck.error, 400);
      }
      orderNumber = tokenCheck.orderNumber;
    } else {
      let rzpOrder;
      try {
        rzpOrder = await fetchRazorpayOrder({
          keyId: rzp.keyId,
          keySecret: rzp.keySecret,
          razorpayOrderId: cleanOrderId,
          request,
          env,
        });
      } catch (err) {
        return errorResponse(
          err.message || 'Unable to verify Razorpay order amount.',
          err.status || 502
        );
      }

      if (
        Number(rzpOrder.amount) !== prepared.amountPaise ||
        String(rzpOrder.currency || '').toUpperCase() !== 'INR'
      ) {
        return errorResponse(
          'Razorpay order amount does not match the current cart total.',
          400
        );
      }
      if (rzpOrder.receipt && /^[A-Za-z0-9-]+$/.test(String(rzpOrder.receipt))) {
        orderNumber = String(rzpOrder.receipt);
      }
    }

    paymentStatus = 'paid';
    paymentReference = cleanPaymentId;
    verifiedRazorpayOrderId = cleanOrderId;
  }

  const dbCheck = resolveDatabase(env);
  let redeemedClaimed = false;
  if (paymentMethod === 'razorpay' && dbCheck.ok) {
    const claim = await claimRedeemedPayment(dbCheck.db, {
      paymentId: paymentReference,
      razorpayOrderId: verifiedRazorpayOrderId,
      entityType: 'order',
      referenceNumber: orderNumber,
      amountPaise: prepared.amountPaise,
    });
    if (!claim.ok) {
      return errorResponse(claim.error, 409);
    }
    redeemedClaimed = true;
  }

  const origin = resolvePublicOrigin(request);
  const qrToken =
    prepared.fulfillmentType === 'delivery'
      ? await createQrVerificationToken({
          kind: 'order',
          refNumber: orderNumber,
          customerName: prepared.cleanName,
          env,
        })
      : '';
  const qrVerifyUrl =
    prepared.fulfillmentType === 'delivery'
      ? buildQrScanUrl({
          origin,
          kind: 'order',
          refNumber: orderNumber,
          customerName: prepared.cleanName,
          token: qrToken,
        })
      : '';

  const createdAt = new Date().toISOString();

  const orderSummary = {
    orderNumber,
    customerName: prepared.cleanName,
    customerPhone: prepared.cleanPhone,
    customerEmail: prepared.cleanEmail,
    fulfillmentType: prepared.fulfillmentType,
    paymentMethod,
    paymentStatus,
    paymentReference,
    ...(verifiedRazorpayOrderId ? { razorpayOrderId: verifiedRazorpayOrderId } : {}),
    ...(qrToken ? { qrToken, qrVerifyUrl } : {}),
    villageName: prepared.validatedVillage,
    addressLine: prepared.validatedAddress,
    landmark: prepared.validatedLandmark,
    distanceKm: prepared.validatedDistanceKm,
    subtotalInr: prepared.subtotalInr,
    deliveryFeeInr: prepared.deliveryFeeInr,
    totalInr: prepared.totalInr,
    orderStatus: 'placed',
    items: prepared.normalizedItems,
    createdAt,
  };

  let emailNotification = { attempted: false, sent: false };
  const maybeSendInvoice = async () => {
    if (paymentMethod !== 'razorpay') return;
    if (!prepared.cleanEmail) {
      emailNotification = {
        attempted: false,
        sent: false,
        reason: 'No email address was provided at checkout.',
      };
      return;
    }
    const mailRes = await sendPaymentInvoiceEmail({
      toEmail: prepared.cleanEmail,
      toName: prepared.cleanName,
      customerPhone: prepared.cleanPhone,
      invoiceType: 'Pharmacy Order',
      referenceNumber: orderNumber,
      razorpayPaymentId: paymentReference,
      razorpayOrderId: verifiedRazorpayOrderId,
      items: prepared.normalizedItems,
      subtotalInr: prepared.subtotalInr,
      extraFeeLabel:
        prepared.fulfillmentType === 'delivery'
          ? `Satanpur Home Delivery (${prepared.validatedDistanceKm} km)`
          : 'Store Pickup',
      extraFeeInr: prepared.deliveryFeeInr,
      totalInr: prepared.totalInr,
      fulfillmentSummary:
        prepared.fulfillmentType === 'delivery'
          ? `Home Delivery — ${prepared.validatedAddress} (${prepared.validatedDistanceKm} km)`
          : `Store Pickup — ${DELIVERY_CONFIG.storeAddress}`,
      qrVerifyUrl,
      qrToken,
      createdAt,
      env,
    });
    emailNotification = mailRes.ok
      ? {
          attempted: true,
          sent: true,
          fromEmail: mailRes.fromEmail,
          filename: mailRes.filename,
        }
      : {
          attempted: true,
          sent: false,
          error: mailRes.error,
        };
  };

  if (prepared.cfg.hasWriteAccess) {
    const buildOrderRow = (dbPaymentMethod, includeQrCols = true) => ({
      order_number: orderNumber,
      customer_name: prepared.cleanName,
      customer_phone: prepared.cleanPhone,
      customer_email: prepared.cleanEmail,
      fulfillment_type: prepared.fulfillmentType,
      payment_method: dbPaymentMethod,
      payment_status: paymentStatus,
      payment_reference: paymentReference,
      ...(includeQrCols
        ? {
            razorpay_order_id: verifiedRazorpayOrderId,
            qr_token: qrToken,
          }
        : {}),
      village_name: prepared.validatedVillage,
      address_line: prepared.validatedAddress,
      landmark: prepared.validatedLandmark,
      distance_km: prepared.validatedDistanceKm,
      subtotal_inr: prepared.subtotalInr,
      delivery_fee_inr: prepared.deliveryFeeInr,
      total_inr: prepared.totalInr,
      order_status: 'placed',
      notes: prepared.cleanNotes,
    });

    const insertOrderWithFallbacks = async () => {
      try {
        return await supabaseRestRequest({
          url: prepared.cfg.url,
          apiKey: prepared.cfg.secretKey,
          path: 'orders',
          method: 'POST',
          prefer: 'return=representation',
          body: buildOrderRow(paymentMethod, true),
        });
      } catch (insertErr) {
        const legacyPay =
          paymentMethod === 'razorpay' && isLegacyPaymentMethodConstraintError(insertErr);
        const missingQrCol = isMissingColumnError(insertErr);
        if (!legacyPay && !missingQrCol) throw insertErr;

        try {
          return await supabaseRestRequest({
            url: prepared.cfg.url,
            apiKey: prepared.cfg.secretKey,
            path: 'orders',
            method: 'POST',
            prefer: 'return=representation',
            body: buildOrderRow(legacyPay ? 'upi_razorpay_mock' : paymentMethod, !missingQrCol),
          });
        } catch (secondErr) {
          if (isMissingColumnError(secondErr)) {
            return await supabaseRestRequest({
              url: prepared.cfg.url,
              apiKey: prepared.cfg.secretKey,
              path: 'orders',
              method: 'POST',
              prefer: 'return=representation',
              body: buildOrderRow(legacyPay ? 'upi_razorpay_mock' : paymentMethod, false),
            });
          }
          throw secondErr;
        }
      }
    };

    try {
      const insertedOrders = await insertOrderWithFallbacks();
      const createdOrder = Array.isArray(insertedOrders) ? insertedOrders[0] : insertedOrders;
      if (createdOrder?.id) {
        await supabaseRestRequest({
          url: prepared.cfg.url,
          apiKey: prepared.cfg.secretKey,
          path: 'order_items',
          method: 'POST',
          prefer: 'return=minimal',
          body: prepared.normalizedItems.map((item) => ({
            order_id: createdOrder.id,
            product_id: item.productId,
            product_name: item.productName,
            category_name: item.categoryName,
            unit_price_inr: item.unitPriceInr,
            quantity: item.quantity,
            line_total_inr: item.lineTotalInr,
          })),
        });

        await maybeSendInvoice();

        return jsonResponse(
          {
            ok: true,
            persistedToSupabase: true,
            emailNotification,
            order: {
              id: createdOrder.id,
              ...orderSummary,
            },
          },
          201
        );
      }
    } catch (err) {
      if (redeemedClaimed && dbCheck.ok) {
        await releaseRedeemedPayment(dbCheck.db, paymentReference);
      }
      const errMsg = String(err?.message || '').toLowerCase();
      if (String(err?.code || '') === '23505' || err?.status === 409 || errMsg.includes('duplicate')) {
        return errorResponse('This payment transaction has already been applied to an order.', 409);
      }
      if (!isMissingRelationError(err)) {
        return errorResponse('Unable to save your order right now. Please try again.', 502);
      }
    }
  }

  await maybeSendInvoice();

  return jsonResponse(
    {
      ok: true,
      persistedToSupabase: false,
      emailNotification,
      notice:
        'Order confirmed in preview mode. Online order history will be saved once store setup is finalized.',
      order: orderSummary,
    },
    201
  );
}

/**
 * Handle server-to-server Razorpay Webhook callbacks (`POST /api/payments/razorpay/webhook`)
 * with fail-closed HMAC-SHA256 verification over raw bytes and idempotent replay prevention.
 */
async function handleRazorpayWebhook(request, env) {
  const webhookSecret = resolveRazorpayWebhookSecret(env);
  if (!webhookSecret) {
    return errorResponse('Webhook verification is not configured on this server.', 503);
  }

  const signature = request.headers.get('X-Razorpay-Signature') || '';
  if (!signature) {
    return errorResponse('Missing webhook signature header.', 401);
  }

  const rawBodyCheck = await readRawRequestBody(request, 128 * 1024);
  if (!rawBodyCheck.ok) {
    return errorResponse(rawBodyCheck.error, rawBodyCheck.status);
  }

  const sigValid = await verifyRazorpayWebhookSignature({
    rawBody: rawBodyCheck.rawText,
    signature,
    webhookSecret,
  });
  if (!sigValid) {
    return errorResponse('Invalid webhook signature.', 401);
  }

  let event;
  try {
    event = JSON.parse(rawBodyCheck.rawText);
  } catch {
    return errorResponse('Invalid webhook JSON payload.', 400);
  }

  const eventType = String(event?.event || '').trim();
  const paymentEntity = event?.payload?.payment?.entity || null;
  const orderEntity = event?.payload?.order?.entity || null;
  const razorpayPaymentId = String(paymentEntity?.id || '').trim();
  const razorpayOrderId = String(orderEntity?.id || paymentEntity?.order_id || '').trim();
  const paidAmountPaise = Number(paymentEntity?.amount ?? orderEntity?.amount_paid ?? orderEntity?.amount ?? 0);
  const currency = String(paymentEntity?.currency || orderEntity?.currency || 'INR').toUpperCase();
  const eventId =
    String(request.headers.get('X-Razorpay-Event-Id') || '').trim() ||
    (razorpayPaymentId ? `webhook:${eventType}:${razorpayPaymentId}` : '');

  if (currency !== 'INR') {
    return errorResponse('Unsupported webhook payment currency.', 400);
  }

  const dbCheck = resolveDatabase(env);
  if (dbCheck.ok && eventId) {
    const claim = await claimRedeemedPayment(dbCheck.db, {
      paymentId: eventId,
      razorpayOrderId: '',
      entityType: 'webhook',
      referenceNumber: razorpayOrderId || eventType,
      amountPaise: paidAmountPaise,
    });
    if (!claim.ok) {
      return jsonResponse({ ok: true, idempotent: true, event: eventType });
    }
  }

  if (eventType !== 'payment.captured' && eventType !== 'order.paid') {
    return jsonResponse({ ok: true, ignored: true, event: eventType });
  }

  const cfg = resolveSupabaseConfig(env);
  if (!cfg.hasWriteAccess || !razorpayOrderId) {
    return jsonResponse({ ok: true, verified: true, event: eventType });
  }

  const targets = [
    { table: 'orders', totalField: 'total_inr', multiplier: 100 },
    { table: 'doctor_bookings', totalField: 'consultation_fee', multiplier: 1 },
    { table: 'lab_test_bookings', totalField: 'total_inr', multiplier: 100 },
    { table: 'physiotherapy_bookings', totalField: 'total_inr', multiplier: 100 },
    { table: 'vaccination_bookings', totalField: 'total_inr', multiplier: 100 },
  ];

  let updatedCount = 0;
  for (const target of targets) {
    const rows = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `${target.table}?razorpay_order_id=eq.${encodeURIComponent(razorpayOrderId)}&limit=1`,
    }).catch(() => []);
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) continue;

    const expectedPaise = Math.round(Number(row[target.totalField] || 0) * target.multiplier);
    if (!Number.isFinite(paidAmountPaise) || paidAmountPaise < expectedPaise || expectedPaise <= 0) {
      return errorResponse('Webhook payment amount mismatch.', 400);
    }

    if (row.payment_status !== 'paid') {
      await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `${target.table}?id=eq.${encodeURIComponent(row.id)}`,
        method: 'PATCH',
        prefer: 'return=minimal',
        body: {
          payment_status: 'paid',
          ...(razorpayPaymentId ? { payment_reference: razorpayPaymentId } : {}),
        },
      }).catch(() => null);
      updatedCount += 1;
    }
    break;
  }

  if (dbCheck.ok) {
    await recordSecurityAuditLog(dbCheck.db, {
      actorType: 'webhook',
      action: 'razorpay_webhook_verified',
      targetType: 'razorpay_order',
      targetId: razorpayOrderId,
      ipAddress: getClientIp(request),
      metadata: { eventType, paidAmountPaise, updatedCount },
    });
  }

  return jsonResponse({ ok: true, verified: true, event: eventType, updatedCount });
}

/**
 * Dispatch public catalog, Razorpay order creation, and order checkout requests
 * (`/api/catalog`, `/api/payments/razorpay/order`, `/api/payments/razorpay/webhook`, `/api/orders`).
 */
export async function handleCatalogAndOrderApi(request, env) {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method.toUpperCase();

  if (pathname === '/api/catalog/home' && method === 'GET') {
    return handleGetCatalogHome(request, env, url);
  }

  if (pathname === '/api/catalog/categories' && method === 'GET') {
    return handleGetPaginatedCategories(request, env, url);
  }

  if (pathname === '/api/catalog/products' && method === 'GET') {
    return handleGetPaginatedProducts(request, env, url);
  }

  if (pathname.startsWith('/api/catalog/product/') && method === 'GET') {
    const slugOrId = decodeURIComponent(pathname.slice('/api/catalog/product/'.length));
    return handleGetSingleProduct(request, env, slugOrId);
  }

  if (pathname === '/api/catalog/search' && method === 'GET') {
    return handleCatalogSearch(request, env, url);
  }

  if (pathname === '/api/catalog' && method === 'GET') {
    const { limit: catLimit, offset: catOffset } = parsePaginationParams(url.searchParams, {
      defaultLimit: CATALOG_PAGE_SIZE,
      maxLimit: MAX_CATALOG_PAGE_SIZE,
      limitParam: 'catLimit',
      offsetParam: 'catOffset',
    });
    const { limit: prodLimit, offset: prodOffset } = parsePaginationParams(url.searchParams, {
      defaultLimit: CATALOG_PAGE_SIZE,
      maxLimit: MAX_CATALOG_PAGE_SIZE,
      limitParam: 'limit',
      offsetParam: 'offset',
    });
    const catalog = await fetchLiveCatalog(env, {
      catLimit,
      catOffset,
      prodLimit,
      prodOffset,
      ttlMs: 0, // Coalesce concurrent requests without returning stale no-store responses
    });
    const { _cacheStatus: _omitCache, ...cleanCatalog } = catalog;
    const rzp = resolveRazorpayConfig(env);
    return jsonResponse({
      ok: true,
      deliveryConfig: DELIVERY_CONFIG,
      paymentConfig: {
        razorpayConfigured: rzp.configured,
        razorpayMode: rzp.mode,
      },
      ...cleanCatalog,
    });
  }

  if (pathname === '/api/payments/razorpay/webhook' && method === 'POST') {
    return handleRazorpayWebhook(request, env);
  }

  if (
    (pathname === '/api/payments/razorpay/order' || pathname === '/api/orders') &&
    method === 'POST'
  ) {
    const originCheck = verifySameOriginMutation(request);
    if (!originCheck.ok) {
      return errorResponse(originCheck.error, 403);
    }

    const dbCheck = resolveDatabase(env);
    if (dbCheck.ok) {
      const clientIp = getClientIp(request) || 'unknown';
      const rate = await checkRateLimit(dbCheck.db, {
        key: `ip:checkout:${clientIp}`,
        limit: 60,
        windowSeconds: 60,
        blockSeconds: 180,
      });
      if (!rate.allowed) {
        return errorResponse(
          'Too many checkout attempts. Please wait a moment and try again.',
          429,
          {},
          { 'Retry-After': String(rate.retryAfterSeconds) }
        );
      }
    }
  }

  if (pathname === '/api/payments/razorpay/order' && method === 'POST') {
    return handleCreateRazorpayOrder(request, env);
  }

  if (pathname === '/api/orders' && method === 'POST') {
    return handleCreateOrder(request, env);
  }

  return null;
}
