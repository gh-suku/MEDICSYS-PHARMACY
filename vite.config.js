import http from 'node:http';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cloudflare } from '@cloudflare/vite-plugin';

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const RAZORPAY_API_BASE = 'https://api.razorpay.com';
const MAX_DEV_PROXY_BODY_BYTES = 32 * 1024;

/**
 * Starts a local IPv4-only proxy for external HTTPS APIs (Turnstile & Razorpay) during `vite dev`.
 * Local `workerd` on Windows can fail with IPv6 ENETUNREACH when resolving dual-stack
 * domains, whereas Node's fetch handles IPv4 fallback cleanly.
 */
function startDevExternalApiProxy() {
  return new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      const reqUrl = String(req.url || '');
      const method = String(req.method || 'GET').toUpperCase();

      const isTurnstile = method === 'POST' && reqUrl === '/siteverify';
      const isRazorpayOrderPost = method === 'POST' && reqUrl === '/razorpay/v1/orders';
      const isRazorpayOrderGet =
        method === 'GET' && /^\/razorpay\/v1\/orders\/order_[A-Za-z0-9]+$/.test(reqUrl);

      if (!isTurnstile && !isRazorpayOrderPost && !isRazorpayOrderGet) {
        res.writeHead(404).end();
        return;
      }

      const chunks = [];
      let totalBytes = 0;
      if (method !== 'GET' && method !== 'HEAD') {
        for await (const chunk of req) {
          totalBytes += chunk.length;
          if (totalBytes > MAX_DEV_PROXY_BODY_BYTES) {
            res.writeHead(413).end();
            return;
          }
          chunks.push(chunk);
        }
      }

      try {
        const targetUrl = isTurnstile
          ? TURNSTILE_VERIFY_URL
          : `${RAZORPAY_API_BASE}${reqUrl.slice('/razorpay'.length)}`;

        const headers = { 'Content-Type': 'application/json' };
        if (!isTurnstile && req.headers.authorization) {
          headers.Authorization = String(req.headers.authorization);
        }

        const upstream = await fetch(targetUrl, {
          method,
          headers,
          body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
        });
        const bodyText = await upstream.text();
        res.writeHead(upstream.status, { 'Content-Type': 'application/json' });
        res.end(bodyText);
      } catch (err) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            success: false,
            'error-codes': ['internal-error'],
            error: { description: err?.message || 'Dev proxy fetch failed' },
            detail: err?.message || 'Dev proxy fetch failed',
          })
        );
      }
    });

    server.unref();
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const base = `http://127.0.0.1:${addr.port}`;
      resolve({
        turnstileUrl: `${base}/siteverify`,
        razorpayBaseUrl: `${base}/razorpay`,
        close: () => server.close(),
      });
    });
  });
}

export default defineConfig(async ({ command, isPreview }) => {
  const isDevServer = command === 'serve' && !isPreview;
  const devProxy = isDevServer ? await startDevExternalApiProxy() : null;

  const plugins = [
    react(),
    cloudflare(
      devProxy
        ? {
            config: (workerConfig) => ({
              vars: {
                ...(workerConfig.vars || {}),
                DEV_TURNSTILE_VERIFY_URL: devProxy.turnstileUrl,
                DEV_RAZORPAY_API_BASE: devProxy.razorpayBaseUrl,
              },
            }),
          }
        : undefined
    ),
  ];

  if (devProxy) {
    plugins.push({
      name: 'close-dev-external-api-proxy',
      configureServer(server) {
        server.httpServer?.once('close', () => devProxy.close());
      },
    });
  }

  return { plugins };
});
