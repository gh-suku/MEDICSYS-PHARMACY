import http from 'node:http';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cloudflare } from '@cloudflare/vite-plugin';

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const MAX_DEV_PROXY_BODY_BYTES = 32 * 1024;

/**
 * Starts a local IPv4-only proxy for Cloudflare Turnstile verification during `vite dev`.
 * Local `workerd` on Windows can fail with IPv6 ENETUNREACH when resolving dual-stack
 * Cloudflare domains, whereas Node's fetch handles IPv4 fallback cleanly.
 */
function startDevTurnstileProxy() {
  return new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      if (req.method !== 'POST' || req.url !== '/siteverify') {
        res.writeHead(404).end();
        return;
      }

      const chunks = [];
      let totalBytes = 0;
      for await (const chunk of req) {
        totalBytes += chunk.length;
        if (totalBytes > MAX_DEV_PROXY_BODY_BYTES) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }

      try {
        const upstream = await fetch(TURNSTILE_VERIFY_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: Buffer.concat(chunks),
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
            detail: err?.message || 'Dev proxy fetch failed',
          })
        );
      }
    });

    server.unref();
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        url: `http://127.0.0.1:${addr.port}/siteverify`,
        close: () => server.close(),
      });
    });
  });
}

export default defineConfig(async ({ command, isPreview }) => {
  const isDevServer = command === 'serve' && !isPreview;
  const devProxy = isDevServer ? await startDevTurnstileProxy() : null;

  const plugins = [
    react(),
    cloudflare(
      devProxy
        ? {
            config: (workerConfig) => ({
              vars: {
                ...(workerConfig.vars || {}),
                DEV_TURNSTILE_VERIFY_URL: devProxy.url,
              },
            }),
          }
        : undefined
    ),
  ];

  if (devProxy) {
    plugins.push({
      name: 'close-dev-turnstile-proxy',
      configureServer(server) {
        server.httpServer?.once('close', () => devProxy.close());
      },
    });
  }

  return { plugins };
});
