/**
 * Cloudflare Worker entrypoint for Medicsys Pharmacy.
 * Routes `/api/*` requests to D1 / Mailjet / Turnstile handlers,
 * and falls back to Cloudflare Static Assets (with SPA index.html fallback).
 */

import { errorResponse } from './lib/http.js';
import { handleApiRequest } from './routes/auth.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApiRequest(request, env);
      } catch (err) {
        console.error('Worker API error:', err);
        return errorResponse('An unexpected server error occurred. Please try again.', 500);
      }
    }

    if (env?.ASSETS?.fetch) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
