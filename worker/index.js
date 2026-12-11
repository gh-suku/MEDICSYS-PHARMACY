/**
 * Cloudflare Worker entrypoint for Medicsys Pharmacy.
 * Routes `/api/*` requests to D1 / Mailjet / Turnstile handlers,
 * and falls back to Cloudflare Static Assets (with SPA index.html fallback).
 */

import { errorResponse } from './lib/http.js';
import { handleAdminApiRequest, handleAdminPageRequest } from './routes/admin.js';
import { handleApiRequest } from './routes/auth.js';
import { handleCatalogAndOrderApi } from './routes/catalog.js';
import { handleServicesAndQrApi } from './routes/services.js';

function isAdminPagePath(pathname) {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/admin' || url.pathname.startsWith('/api/admin/')) {
      try {
        return await handleAdminApiRequest(request, env);
      } catch (err) {
        console.error('Worker Admin API error:', err);
        return errorResponse('An unexpected admin server error occurred. Please try again.', 500);
      }
    }

    if (
      url.pathname === '/api/catalog' ||
      url.pathname === '/api/orders' ||
      url.pathname === '/api/payments/razorpay/order'
    ) {
      try {
        const res = await handleCatalogAndOrderApi(request, env);
        if (res) return res;
      } catch (err) {
        console.error('Worker Catalog/Order API error:', err);
        return errorResponse('An unexpected catalog or checkout error occurred.', 500);
      }
    }

    if (
      url.pathname === '/api/consultations' ||
      url.pathname.startsWith('/api/consultations/') ||
      url.pathname === '/api/lab-tests' ||
      url.pathname.startsWith('/api/lab-tests/') ||
      url.pathname === '/api/prescriptions' ||
      url.pathname.startsWith('/api/prescriptions/') ||
      url.pathname.startsWith('/api/qr/')
    ) {
      try {
        const res = await handleServicesAndQrApi(request, env);
        if (res) return res;
      } catch (err) {
        console.error('Worker Services/QR API error:', err);
        return errorResponse('An unexpected services or verification error occurred.', 500);
      }
    }

    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApiRequest(request, env);
      } catch (err) {
        console.error('Worker API error:', err);
        return errorResponse('An unexpected server error occurred. Please try again.', 500);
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

    if (env?.ASSETS?.fetch) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
