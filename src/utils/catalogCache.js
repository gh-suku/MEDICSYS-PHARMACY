/**
 * Enterprise Client-Side Storefront Cache & Request Coalescer (`src/utils/catalogCache.js`).
 *
 * Two-tier caching strategy:
 *  1. In-memory LRU Map (instant 0ms reads during SPA navigation, max 80 entries)
 *  2. `sessionStorage` backing (survives soft page reloads within the same tab, zero DB hits)
 *  3. In-flight Promise coalescing (StrictMode double-mounts & concurrent components share 1 fetch)
 *  4. Cross-tab version invalidation via `localStorage` key (`medicsys_catalog_ver_v1`) so
 *     Admin mutations immediately bust stale storefront caches in the same or other open tabs.
 *  5. Safe non-looping image error fallback helper so broken image URLs never spam requests.
 */

export const CATALOG_CACHE_PREFIX = 'medicsys_cc_v1:';
export const CATALOG_VERSION_KEY = 'medicsys_catalog_ver_v1';
export const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const MAX_MEMORY_ENTRIES = 80;

const memoryCache = new Map();
const inFlightRequests = new Map();

function getSessionStorage() {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage || null;
  } catch {
    return null;
  }
}

function getLocalStorage() {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage || null;
  } catch {
    return null;
  }
}

export function getCatalogCacheVersion() {
  const storage = getLocalStorage();
  if (!storage) return '0';
  try {
    return storage.getItem(CATALOG_VERSION_KEY) || '0';
  } catch {
    return '0';
  }
}

function setMemoryEntry(key, entry) {
  if (memoryCache.has(key)) {
    memoryCache.delete(key);
  } else if (memoryCache.size >= MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey !== undefined) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, entry);
}

function buildVersionedKey(rawKey) {
  return `${CATALOG_CACHE_PREFIX}v${getCatalogCacheVersion()}:${rawKey}`;
}

export function readCatalogCache(rawKey) {
  const fullKey = buildVersionedKey(rawKey);
  const now = Date.now();

  const memHit = memoryCache.get(fullKey);
  if (memHit) {
    if (memHit.expiresAt > now) {
      memoryCache.delete(fullKey);
      memoryCache.set(fullKey, memHit);
      return memHit.value;
    }
    memoryCache.delete(fullKey);
  }

  const ss = getSessionStorage();
  if (!ss) return null;
  try {
    const text = ss.getItem(fullKey);
    if (!text) return null;
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || !(parsed.expiresAt > now)) {
      ss.removeItem(fullKey);
      return null;
    }
    setMemoryEntry(fullKey, parsed);
    return parsed.value;
  } catch {
    return null;
  }
}

export function writeCatalogCache(rawKey, value, ttlMs = DEFAULT_CACHE_TTL_MS) {
  const fullKey = buildVersionedKey(rawKey);
  const entry = {
    value,
    expiresAt: Date.now() + Math.max(0, ttlMs),
  };
  setMemoryEntry(fullKey, entry);

  const ss = getSessionStorage();
  if (ss) {
    try {
      ss.setItem(fullKey, JSON.stringify(entry));
    } catch {
      // Ignore quota or private-mode errors gracefully
    }
  }
  return value;
}

export function clearMemoryAndSessionCatalogCache() {
  memoryCache.clear();
  const ss = getSessionStorage();
  if (!ss) return;
  try {
    const keysToRemove = [];
    for (let i = 0; i < ss.length; i += 1) {
      const k = ss.key(i);
      if (k && k.startsWith(CATALOG_CACHE_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => ss.removeItem(k));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Invalidate all storefront catalog caches locally AND across other open browser tabs.
 */
export function invalidateClientCatalogCache() {
  clearMemoryAndSessionCatalogCache();
  inFlightRequests.clear();
  const ls = getLocalStorage();
  if (!ls) return;
  try {
    ls.setItem(CATALOG_VERSION_KEY, String(Date.now()));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Subscribe to cross-tab cache invalidations triggered by Admin edits.
 */
export function subscribeCatalogCacheInvalidation(callback) {
  if (typeof window === 'undefined') return () => {};
  const handler = (event) => {
    if (event.key === CATALOG_VERSION_KEY) {
      clearMemoryAndSessionCatalogCache();
      callback?.(event.newValue || '0');
    }
  };
  window.addEventListener('storage', handler);
  return () => window.removeEventListener('storage', handler);
}

/**
 * Cached fetch wrapper with TTL + in-flight singleflight coalescing.
 * Does not persist errors or empty unconfigured/unavailable payloads.
 */
export async function fetchWithCatalogCache({
  key,
  fetcher,
  ttlMs = DEFAULT_CACHE_TTL_MS,
  forceRefresh = false,
  shouldCache = (data) => Boolean(data && data.ok !== false && !data.catalogUnavailable),
}) {
  if (!forceRefresh) {
    const cached = readCatalogCache(key);
    if (cached !== null) {
      return cached;
    }
  }

  const fullKey = buildVersionedKey(key);
  const existing = inFlightRequests.get(fullKey);
  if (existing) {
    return existing;
  }

  const promise = Promise.resolve()
    .then(fetcher)
    .then((data) => {
      if (ttlMs > 0 && shouldCache(data)) {
        writeCatalogCache(key, data, ttlMs);
      }
      return data;
    })
    .finally(() => {
      if (inFlightRequests.get(fullKey) === promise) {
        inFlightRequests.delete(fullKey);
      }
    });

  inFlightRequests.set(fullKey, promise);
  return promise;
}

/**
 * Safe one-shot image fallback handler so broken catalog/avatar URLs never cause
 * infinite network retry loops across re-renders.
 */
export function applySafeImageFallback(
  event,
  fallbackSrc = '/images/products/tablets-capsules.svg'
) {
  const img = event?.currentTarget;
  if (!img) return;
  if (img.dataset.fallbackApplied === '1') return;
  img.dataset.fallbackApplied = '1';
  if (img.getAttribute('src') !== fallbackSrc) {
    img.src = fallbackSrc;
  }
}

/**
 * Helper to append catalog cache-bust query param only after an Admin mutation bumped the version.
 */
export function withCatalogVersionParam(path) {
  const version = getCatalogCacheVersion();
  if (!version || version === '0') return path;
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}cv=${encodeURIComponent(version)}`;
}
