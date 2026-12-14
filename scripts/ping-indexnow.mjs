/**
 * IndexNow Ping Utility (`scripts/ping-indexnow.mjs`).
 * Submits canonical URLs from the static routes & live sitemap to IndexNow (Bing, Yandex, Seznam)
 * after deployment or catalog updates. Supports `--dry-run` for offline testing.
 */

import { STATIC_PUBLIC_ROUTES, CANONICAL_ORIGIN } from '../src/seo/routeMeta.js';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export const INDEXNOW_KEY = '8f3c2e19a47b4d0591e6b83f20c417d9';
export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';

export function buildIndexNowPayload({
  urls = STATIC_PUBLIC_ROUTES.map((r) => (r === '/' ? `${CANONICAL_ORIGIN}/` : `${CANONICAL_ORIGIN}${r}`)),
  origin = CANONICAL_ORIGIN,
  key = INDEXNOW_KEY,
} = {}) {
  const host = new URL(origin).hostname;
  return {
    host,
    key,
    keyLocation: `${origin.replace(/\/+$/, '')}/${key}.txt`,
    urlList: [...new Set(urls)],
  };
}

export async function submitIndexNow({
  urls,
  origin = CANONICAL_ORIGIN,
  key = INDEXNOW_KEY,
  endpoint = INDEXNOW_ENDPOINT,
  dryRun = false,
  fetchImpl = fetch,
} = {}) {
  const payload = buildIndexNowPayload({ urls, origin, key });
  if (dryRun) {
    return { ok: true, dryRun: true, status: 200, payload };
  }

  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
  });

  return {
    ok: res.status >= 200 && res.status < 300,
    dryRun: false,
    status: res.status,
    payload,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const dryRun = process.argv.includes('--dry-run');
  submitIndexNow({ dryRun })
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
      if (!result.ok) process.exit(1);
    })
    .catch((err) => {
      console.error('[indexnow] Failed:', err.message);
      process.exit(1);
    });
}
