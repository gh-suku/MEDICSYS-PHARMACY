/**
 * Storefront Catalog & Checkout Order API client.
 */

import { CATALOG_PAGE_SIZE } from '../data/catalogDefaults.js';
import {
  fetchWithCatalogCache,
  withCatalogVersionParam,
} from '../utils/catalogCache.js';

async function catalogRequest(path, { method = 'GET', body } = {}) {
  const options = {
    method,
    credentials: 'include',
    headers: {},
  };

  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error('Unable to reach Medicsys Pharmacy server. Please check your connection.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const err = new Error(data?.error || `Request failed with status ${response.status}.`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data || { ok: true };
}

export function fetchStorefrontCatalog() {
  return catalogRequest('/api/catalog');
}

export function fetchHomeCatalog({
  catLimit = CATALOG_PAGE_SIZE,
  prodLimit = CATALOG_PAGE_SIZE,
  forceRefresh = false,
} = {}) {
  const path = withCatalogVersionParam(
    `/api/catalog/home?catLimit=${encodeURIComponent(catLimit)}&prodLimit=${encodeURIComponent(prodLimit)}`
  );
  return fetchWithCatalogCache({
    key: `home:${catLimit}:${prodLimit}`,
    forceRefresh,
    shouldCache: (res) => Boolean(res && res.ok !== false && res.source === 'supabase' && res.supabaseTablesReady && !res.catalogUnavailable),
    fetcher: () => catalogRequest(path),
  });
}

export function fetchPaginatedCategories({
  offset = 0,
  limit = CATALOG_PAGE_SIZE,
  q = '',
  forceRefresh = false,
} = {}) {
  const params = new URLSearchParams({
    offset: String(offset),
    limit: String(limit),
  });
  if (q && q.trim()) params.set('q', q.trim());
  const path = withCatalogVersionParam(`/api/catalog/categories?${params.toString()}`);
  return fetchWithCatalogCache({
    key: `cats:${params.toString()}`,
    forceRefresh,
    shouldCache: (res) => Boolean(res && res.ok !== false && res.source === 'supabase' && res.supabaseTablesReady && !res.catalogUnavailable),
    fetcher: () => catalogRequest(path),
  });
}

export function fetchPaginatedProducts({
  offset = 0,
  limit = CATALOG_PAGE_SIZE,
  category = '',
  q = '',
  rx = 'all',
  sort = 'featured',
  forceRefresh = false,
} = {}) {
  const params = new URLSearchParams({
    offset: String(offset),
    limit: String(limit),
  });
  if (category && category.trim()) params.set('category', category.trim());
  if (q && q.trim()) params.set('q', q.trim());
  if (rx && rx !== 'all') params.set('rx', rx);
  if (sort && sort !== 'featured') params.set('sort', sort);
  const path = withCatalogVersionParam(`/api/catalog/products?${params.toString()}`);
  return fetchWithCatalogCache({
    key: `prods:${params.toString()}`,
    forceRefresh,
    shouldCache: (res) => Boolean(res && res.ok !== false && res.source === 'supabase' && res.supabaseTablesReady && !res.catalogUnavailable),
    fetcher: () => catalogRequest(path),
  });
}

export function fetchProductBySlug(slugOrId, { forceRefresh = false } = {}) {
  const clean = encodeURIComponent(String(slugOrId || '').trim());
  const path = withCatalogVersionParam(`/api/catalog/product/${clean}`);
  return fetchWithCatalogCache({
    key: `pdp:${clean}`,
    forceRefresh,
    shouldCache: (res) => Boolean(res && res.ok !== false && res.product),
    fetcher: () => catalogRequest(path),
  });
}

export function searchCatalog({
  q = '',
  limit = CATALOG_PAGE_SIZE,
  forceRefresh = false,
} = {}) {
  const params = new URLSearchParams({
    q: String(q || '').trim(),
    limit: String(limit),
  });
  const path = withCatalogVersionParam(`/api/catalog/search?${params.toString()}`);
  return fetchWithCatalogCache({
    key: `search:${params.toString()}`,
    ttlMs: 60 * 1000,
    forceRefresh,
    shouldCache: (res) => Boolean(res && res.ok !== false && !res.catalogUnavailable),
    fetcher: () => catalogRequest(path),
  });
}

export function createRazorpayCheckoutOrder(payload) {
  return catalogRequest('/api/payments/razorpay/order', {
    method: 'POST',
    body: payload,
  });
}

export function submitCheckoutOrder(payload) {
  return catalogRequest('/api/orders', {
    method: 'POST',
    body: payload,
  });
}
