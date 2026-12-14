/**
 * Mobile Core Web Vitals & SEO Budget Gate (`npm run seo:audit`).
 * Launches the real Cloudflare Worker handler + built `dist/client` assets on loopback HTTP
 * and validates headless Chromium CWV (`LCP < 2.5s`, `CLS < 0.1`, `INP < 200ms`) + `SEO >= 95`.
 */

import http from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import worker from '../worker/index.js';

const ROOT_DIR = resolve('.');
const DIST_CLIENT = join(ROOT_DIR, 'dist/client');

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function createAssetsBinding(distRoot) {
  return {
    async fetch(req) {
      const reqUrl = new URL(req.url);
      let rel = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
      if (!rel) rel = 'index.html';
      const safeRel = normalize(rel).replace(/^(\.\.[\\/])+/, '');
      const fullPath = join(distRoot, safeRel);
      if (!existsSync(fullPath)) {
        return new Response('Not Found', { status: 404 });
      }
      const ext = extname(fullPath).toLowerCase();
      return new Response(readFileSync(fullPath), {
        status: 200,
        headers: { 'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream' },
      });
    },
  };
}

function createInMemoryD1() {
  const sqlite = new DatabaseSync(':memory:');
  const wrapStmt = (sql, params = []) => ({
    bind(...args) {
      return wrapStmt(sql, args);
    },
    async first() {
      return sqlite.prepare(sql).get(...params) ?? null;
    },
    async all() {
      return { results: sqlite.prepare(sql).all(...params), success: true };
    },
    async run() {
      const info = sqlite.prepare(sql).run(...params);
      return { success: true, meta: { changes: info.changes } };
    },
  });
  return {
    prepare: (sql) => wrapStmt(sql),
    async batch(stmts) {
      const results = [];
      for (const s of stmts) results.push(await s.run());
      return results;
    },
    close: () => sqlite.close(),
  };
}

export async function runCwvSeoBudgetAudit({ distClientDir = DIST_CLIENT } = {}) {
  if (!existsSync(join(distClientDir, 'index.html'))) {
    throw new Error('dist/client/index.html missing — run npm run build first.');
  }
  execFileSync('python', ['-c', 'import playwright'], { stdio: 'ignore' });

  const db = createInMemoryD1();
  const env = { DB: db, ASSETS: createAssetsBinding(distClientDir) };
  const server = http.createServer(async (req, res) => {
    try {
      const host = req.headers.host || '127.0.0.1';
      const webReq = new Request(`http://${host}${req.url || '/'}`, {
        method: req.method || 'GET',
        headers: req.headers,
      });
      const workerRes = await worker.fetch(webReq, env);
      const outHeaders = {};
      workerRes.headers.forEach((v, k) => {
        outHeaders[k] = v;
      });
      const rawBuf = Buffer.from(await workerRes.arrayBuffer());
      const contentType = String(outHeaders['content-type'] || outHeaders['Content-Type'] || '').toLowerCase();
      const acceptEnc = String(req.headers['accept-encoding'] || '').toLowerCase();
      const compressible =
        rawBuf.length > 512 &&
        /(text\/|application\/javascript|application\/json|application\/xml|image\/svg\+xml)/.test(
          contentType
        );
      let bodyOut = rawBuf;
      if (compressible && acceptEnc.includes('br')) {
        bodyOut = brotliCompressSync(rawBuf);
        outHeaders['Content-Encoding'] = 'br';
        delete outHeaders['content-length'];
      } else if (compressible && acceptEnc.includes('gzip')) {
        bodyOut = gzipSync(rawBuf);
        outHeaders['Content-Encoding'] = 'gzip';
        delete outHeaders['content-length'];
      }
      res.writeHead(workerRes.status, outHeaders);
      res.end(bodyOut);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(err?.message || 'Error');
    }
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const pyScript = join(ROOT_DIR, 'scripts/seo_cwv_audit.py');
    const result = await new Promise((resolvePromise, rejectPromise) => {
      const child = spawn('python', [pyScript, baseUrl], {
        cwd: ROOT_DIR,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (d) => {
        stdout += d.toString('utf8');
      });
      child.stderr.on('data', (d) => {
        stderr += d.toString('utf8');
      });
      child.on('error', rejectPromise);
      child.on('close', (code) => resolvePromise({ code, stdout, stderr }));
    });

    if (result.code !== 0) {
      throw new Error(`CWV/SEO budget gate failed (exit ${result.code}):\n${result.stderr}\n${result.stdout}`);
    }
    return JSON.parse(result.stdout);
  } finally {
    await new Promise((r) =>
      server.close(() => {
        db.close();
        r();
      })
    );
  }
}

if (process.argv[1] && resolve(process.argv[1]) === join(ROOT_DIR, 'scripts/seo-cwv-budget.mjs')) {
  runCwvSeoBudgetAudit()
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
    })
    .catch((err) => {
      console.error(err.message || err);
      process.exit(1);
    });
}
