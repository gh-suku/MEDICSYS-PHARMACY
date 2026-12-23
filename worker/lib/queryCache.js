/**
 * Enterprise Worker-side Cache & Singleflight Coalescer (`worker/lib/queryCache.js`).
 *
 * Provides:
 *  - Versioned namespaces (`catalog`, `services`, `seo`) so Admin writes or slot bookings
 *    immediately invalidate stale reads without flushing unrelated caches.
 *  - LRU-bounded in-memory TTL cache (caps memory usage inside Worker isolates).
 *  - Singleflight in-flight Promise coalescing so concurrent cold requests share ONE DB call.
 *  - Deterministic weak ETag generation & HTTP `304 Not Modified` helpers for public read routes.
 *  - Safe PostgREST search-term sanitization and bounded pagination param parsing (`default=3`).
 */

const MAX_CACHE_ENTRIES = 200;

const cacheStore = new Map();
const inFlightStore = new Map();
const namespaceVersions = new Map([
  ['catalog', 1],
  ['services', 1],
  ['seo', 1],
]);

export const DEFAULT_PAGE_LIMIT = 3;
export const MAX_PAGE_LIMIT = 50;

export function getNamespaceVersion(namespace = 'catalog') {
  return namespaceVersions.get(namespace) || 1;
}

export function bumpNamespaceVersion(namespace = 'catalog') {
  const next = getNamespaceVersion(namespace) + 1;
  namespaceVersions.set(namespace, next);

  const prefix = `${namespace}:`;
  for (const key of cacheStore.keys()) {
    if (key.startsWith(prefix)) {
      cacheStore.delete(key);
    }
  }
  return next;
}

/**
 * Invalidate catalog (and dependent SEO markdown/sitemap) caches after Admin writes.
 */
export function invalidateCatalogCaches() {
  bumpNamespaceVersion('catalog');
  bumpNamespaceVersion('seo');
}

/**
 * Invalidate clinical services caches after Admin updates or patient slot bookings.
 */
export function invalidateServicesCaches() {
  bumpNamespaceVersion('services');
  bumpNamespaceVersion('seo');
}

export function clearAllWorkerQueryCaches() {
  cacheStore.clear();
  inFlightStore.clear();
  namespaceVersions.set('catalog', 1);
  namespaceVersions.set('services', 1);
  namespaceVersions.set('seo', 1);
}

function makeCacheKey(namespace, rawKey) {
  return `${namespace}:v${getNamespaceVersion(namespace)}:${rawKey}`;
}

function setLruEntry(key, value, ttlMs) {
  if (cacheStore.has(key)) {
    cacheStore.delete(key);
  } else if (cacheStore.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cacheStore.keys().next().value;
    if (oldestKey !== undefined) cacheStore.delete(oldestKey);
  }
  cacheStore.set(key, {
    value,
    expiresAt: Date.now() + Math.max(0, ttlMs),
  });
}

/**
 * Execute `loader` with singleflight coalescing across concurrent identical callers,
 * optionally caching successful results for `ttlMs`.
 * Errors and results failing `shouldCache(value)` are never persisted in cache.
 */
export async function withSingleflightCache({
  namespace = 'catalog',
  key,
  ttlMs = 60_000,
  shouldCache = () => true,
  loader,
}) {
  const fullKey = makeCacheKey(namespace, key);
  const now = Date.now();

  if (ttlMs > 0) {
    const hit = cacheStore.get(fullKey);
    if (hit) {
      if (hit.expiresAt > now) {
        // Refresh recency for LRU eviction
        cacheStore.delete(fullKey);
        cacheStore.set(fullKey, hit);
        return { value: hit.value, cacheStatus: 'HIT' };
      }
      cacheStore.delete(fullKey);
    }
  }

  const pending = inFlightStore.get(fullKey);
  if (pending) {
    const value = await pending;
    return { value, cacheStatus: 'COALESCED' };
  }

  const promise = Promise.resolve()
    .then(loader)
    .then((result) => {
      if (ttlMs > 0 && shouldCache(result)) {
        // Only write back if namespace version did not bump while in flight
        if (fullKey.startsWith(`${namespace}:v${getNamespaceVersion(namespace)}:`)) {
          setLruEntry(fullKey, result, ttlMs);
        }
      }
      return result;
    })
    .finally(() => {
      if (inFlightStore.get(fullKey) === promise) {
        inFlightStore.delete(fullKey);
      }
    });

  inFlightStore.set(fullKey, promise);
  const value = await promise;
  return { value, cacheStatus: 'MISS' };
}

/**
 * Parse bounded pagination query params (`limit` defaults to 3, max 50; `offset` defaults to 0).
 */
export function parsePaginationParams(
  searchParams,
  {
    defaultLimit = DEFAULT_PAGE_LIMIT,
    maxLimit = MAX_PAGE_LIMIT,
    limitParam = 'limit',
    offsetParam = 'offset',
  } = {}
) {
  const rawLimit = searchParams?.get?.(limitParam);
  const rawOffset = searchParams?.get?.(offsetParam);

  let limit = defaultLimit;
  if (rawLimit !== null && rawLimit !== undefined && rawLimit !== '') {
    const parsed = Number.parseInt(String(rawLimit), 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      limit = Math.min(parsed, maxLimit);
    }
  }

  let offset = 0;
  if (rawOffset !== null && rawOffset !== undefined && rawOffset !== '') {
    const parsed = Number.parseInt(String(rawOffset), 10);
    if (Number.isFinite(parsed) && parsed >= 0) {
      offset = Math.min(parsed, 100_000);
    }
  }

  return { limit, offset };
}

/**
 * Strip PostgREST control syntax from user search terms so `or=(name.ilike.*q*)`
 * queries cannot inject arbitrary operators or wildcards.
 */
export function sanitizePostgrestSearchTerm(raw) {
  return String(raw || '')
    .trim()
    .replace(/[%*,()\\'"`:;&|!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
}

/**
 * Compute a deterministic lightweight weak ETag string (FNV-1a 64-bit split as two 32-bit hashes).
 */
export function computeWeakETag(payloadText) {
  const str = String(payloadText || '');
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `W/"${str.length.toString(16)}-${part1}${part2}"`;
}

/**
 * Build a cacheable public JSON response with ETag + `304 Not Modified` support
 * and stale-while-revalidate caching headers.
 */
export function cachedPublicJsonResponse(
  request,
  data,
  {
    status = 200,
    maxAgeSeconds = 60,
    staleWhileRevalidateSeconds = 300,
    cacheStatus = '',
  } = {}
) {
  const bodyText = JSON.stringify(data);
  const etag = computeWeakETag(bodyText);
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': `public, max-age=${maxAgeSeconds}, stale-while-revalidate=${staleWhileRevalidateSeconds}`,
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
  });
  if (cacheStatus) {
    headers.set('X-Cache-Status', cacheStatus);
  }

  const ifNoneMatch = request?.headers?.get?.('If-None-Match') || '';
  if (ifNoneMatch) {
    const candidates = ifNoneMatch.split(',').map((token) => token.trim());
    if (candidates.includes(etag) || candidates.includes('*')) {
      return new Response(null, { status: 304, headers });
    }
  }

  return new Response(bodyText, { status, headers });
}
