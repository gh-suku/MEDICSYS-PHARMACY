import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as viteBuild } from 'vite';
import react from '@vitejs/plugin-react';

import worker from '../worker/index.js';
import { hashPassword } from '../worker/lib/crypto.js';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const TEXT_EXTENSIONS = new Set([
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.css',
  '.html',
  '.json',
  '.jsonc',
  '.md',
  '.sql',
  '.txt',
  '.xml',
  '.svg',
  '.yml',
  '.yaml',
  '.py',
]);

const SKIP_DIRS = new Set(['node_modules', '.git', '.wrangler', 'dist', '.vite']);

function walkFiles(dirPath, { includeExtensions = TEXT_EXTENSIONS, skipDirs = SKIP_DIRS } = {}) {
  const results = [];
  if (!existsSync(dirPath)) return results;

  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue;
      results.push(...walkFiles(join(dirPath, entry.name), { includeExtensions, skipDirs }));
    } else if (entry.isFile()) {
      const fullPath = join(dirPath, entry.name);
      const ext = extname(entry.name).toLowerCase();
      if (!includeExtensions || includeExtensions.has(ext) || entry.name === 'env.example' || entry.name === '.gitignore') {
        results.push(fullPath);
      }
    }
  }
  return results;
}

function parseEnvFileSafe(envPath) {
  const entries = new Map();
  if (!existsSync(envPath)) return entries;
  const content = readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    entries.set(key, value);
  }
  return entries;
}

function isPlaceholderValue(value) {
  if (!value) return true;
  const lower = value.toLowerCase();
  if (lower === 'true' || lower === 'false' || lower.length < 8) return true;
  if (
    lower.includes('your_') ||
    lower.includes('your-') ||
    lower.includes('replace_with') ||
    lower.includes('example') ||
    lower.includes('demo') ||
    /^0x4a+x+$/i.test(value) ||
    /^0x4a+y+$/i.test(value) ||
    value === '1x00000000000000000000AA' ||
    value === 'no-reply@medicsyspharmacy.in' ||
    value === 'account@medicsyspharmacy.in' ||
    value === 'Medicsys Pharmacy'
  ) {
    return true;
  }
  return false;
}

const PUBLIC_BINDING_KEYS_IN_WRANGLER = new Set(['CLOUDFLARE_D1_DATABASE_ID']);

function runGit(args) {
  try {
    return execFileSync('git', args, { cwd: PROJECT_ROOT, encoding: 'utf8' });
  } catch {
    return null;
  }
}

function assertNoSensitiveKeysInObject(obj, forbiddenValues = [], path = 'root') {
  if (obj === null || obj === undefined) return;
  if (typeof obj === 'string') {
    for (const secret of forbiddenValues) {
      assert.equal(
        obj.includes(secret),
        false,
        `API response leaked sensitive secret material at ${path}`
      );
    }
    return;
  }
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => assertNoSensitiveKeysInObject(item, forbiddenValues, `${path}[${idx}]`));
    return;
  }
  if (typeof obj === 'object') {
    const bannedKeys = new Set([
      'password',
      'password_hash',
      'passwordHash',
      'otp_hash',
      'otpHash',
      'otp_salt',
      'otpSalt',
      'token_hash',
      'tokenHash',
      'TURNSTILE_SECRET_KEY',
      'MAILJET_API_KEY',
      'MAILJET_SECRET_KEY',
      'AUTH_SESSION_SECRET',
      'SUPABASE_SECRET_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
      'CLOUDFLARE_API_TOKEN',
      'RAZORPAY_KEY_SECRET',
      'razorpay_test_secret',
    ]);
    for (const [key, val] of Object.entries(obj)) {
      assert.equal(bannedKeys.has(key), false, `API response must not expose field "${key}" at ${path}`);
      assertNoSensitiveKeysInObject(val, forbiddenValues, `${path}.${key}`);
    }
  }
}

test('Security: .gitignore blocks all secret, env, database, and build artifacts from GitHub', () => {
  const gitignore = readFileSync(join(PROJECT_ROOT, '.gitignore'), 'utf8');
  const lines = gitignore
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  for (const required of ['.env', '.env.*', '.dev.vars', '.dev.vars.*', '.wrangler', 'dist', 'node_modules']) {
    assert.ok(lines.includes(required), `.gitignore must ignore "${required}"`);
  }
  assert.ok(
    lines.includes('!env.example') || lines.includes('!.env.example'),
    '.gitignore should explicitly keep env.example shareable'
  );

  // If git is initialized, verify git check-ignore protects secret file names
  const gitStatus = runGit(['status', '--porcelain']);
  if (gitStatus !== null) {
    for (const candidate of ['.env', '.env.local', '.env.production', '.dev.vars', '.dev.vars.local']) {
      try {
        execFileSync('git', ['check-ignore', '-q', candidate], { cwd: PROJECT_ROOT });
      } catch {
        assert.fail(`Git does not ignore "${candidate}" — risk of pushing secrets to GitHub`);
      }
    }
  }
});

test('Security: no .env, .dev.vars, private keys, or local DB files are tracked or staged in Git', () => {
  const trackedRaw = runGit(['ls-files']);
  if (trackedRaw !== null) {
    const trackedFiles = trackedRaw
      .split(/\r?\n/)
      .map((f) => f.trim())
      .filter(Boolean);

    for (const relPath of trackedFiles) {
      assert.equal(
        /(^|\/)\.env(\.|$)/i.test(relPath) && !relPath.endsWith('env.example'),
        false,
        `Sensitive env file is tracked by git: ${relPath}`
      );
      assert.equal(/(^|\/)\.dev\.vars/i.test(relPath), false, `Dev vars file tracked by git: ${relPath}`);
      assert.equal(/\.(sqlite|sqlite3|db|pem|key|p12|pfx)$/i.test(relPath), false, `Sensitive DB/key file tracked by git: ${relPath}`);
      assert.equal(relPath.startsWith('.wrangler/'), false, `.wrangler state tracked by git: ${relPath}`);
      assert.equal(relPath.startsWith('dist/'), false, `Build output dist/ tracked by git: ${relPath}`);
      assert.equal(relPath.startsWith('node_modules/'), false, `node_modules tracked by git: ${relPath}`);
    }
  }

  const statusRaw = runGit(['status', '--porcelain']);
  if (statusRaw !== null) {
    const statusLines = statusRaw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (const line of statusLines) {
      const filePart = line.slice(2).trim();
      assert.equal(
        /(^|\/)\.env(\.|$)/i.test(filePart) && !filePart.endsWith('env.example'),
        false,
        `Unignored .env file detected in git status: ${filePart}`
      );
      assert.equal(/(^|\/)\.dev\.vars/i.test(filePart), false, `Unignored .dev.vars in git status: ${filePart}`);
      assert.equal(/\.(pem|key|sqlite|db)$/i.test(filePart), false, `Unignored key/DB file in git status: ${filePart}`);
    }
  }
});

test('Security: zero secret values from local .env are hardcoded anywhere in repo or client bundle', async () => {
  const envMap = parseEnvFileSafe(join(PROJECT_ROOT, '.env'));
  const privateEnvValues = [];
  const allNonPublicEnvValues = [];

  for (const [key, value] of envMap.entries()) {
    if (isPlaceholderValue(value)) continue;
    allNonPublicEnvValues.push({ key, value });
    // VITE_* variables are intentionally injected into client builds by Vite;
    // every other variable must stay strictly out of client bundle too.
    if (!key.startsWith('VITE_')) {
      privateEnvValues.push({ key, value });
    }
  }

  // 1. Ensure ZERO .env secret values appear in any source/config/doc/test file
  const repoFiles = walkFiles(PROJECT_ROOT);
  for (const fullPath of repoFiles) {
    const relPath = relative(PROJECT_ROOT, fullPath).replace(/\\/g, '/');
    if (relPath === '.env' || relPath.startsWith('.env.')) continue;
    const content = readFileSync(fullPath, 'utf8');

    for (const { key, value } of allNonPublicEnvValues) {
      if (relPath === 'wrangler.jsonc' && PUBLIC_BINDING_KEYS_IN_WRANGLER.has(key)) {
        continue;
      }
      assert.equal(
        content.includes(value),
        false,
        `Hardcoded value for "${key}" from .env found in ${relPath}! Never commit real credentials.`
      );
    }
  }

  // 2. Build an isolated client bundle and ensure ZERO private .env values or non-VITE secret reads leak into browser JS/HTML
  const tempOutDir = mkdtempSync(join(tmpdir(), 'medicsys-sec-client-'));
  try {
    await viteBuild({
      root: PROJECT_ROOT,
      configFile: false,
      plugins: [react()],
      logLevel: 'silent',
      build: {
        outDir: tempOutDir,
        emptyOutDir: true,
      },
    });

    const bundleFiles = walkFiles(tempOutDir, {
      includeExtensions: new Set(['.js', '.mjs', '.css', '.html']),
      skipDirs: new Set(),
    });
    assert.ok(bundleFiles.length > 0, 'Expected isolated client bundle files to inspect');

    const forbiddenServerSecrets = [
      'TURNSTILE_SECRET_KEY',
      'MAILJET_API_KEY',
      'MAILJET_SECRET_KEY',
      'AUTH_SESSION_SECRET',
      'SUPABASE_SERVICE_ROLE_KEY',
      'CLOUDFLARE_API_TOKEN',
      'RAZORPAY_KEY_SECRET',
      'razorpay_test_secret',
    ];

    for (const file of bundleFiles) {
      const bundleContent = readFileSync(file, 'utf8');
      const rel = relative(tempOutDir, file).replace(/\\/g, '/');

      for (const secretName of forbiddenServerSecrets) {
        assert.equal(
          bundleContent.includes(secretName),
          false,
          `Server secret identifier "${secretName}" leaked into client bundle (${rel})`
        );
      }

      for (const { key, value } of privateEnvValues) {
        assert.equal(
          bundleContent.includes(value),
          false,
          `Private env secret for "${key}" leaked into client bundle (${rel})`
        );
      }
    }
  } finally {
    rmSync(tempOutDir, { recursive: true, force: true });
  }
});

test('Security: source, worker, config, and SQL files contain no hardcoded API keys, JWTs, or private keys', () => {
  const filesToScan = walkFiles(PROJECT_ROOT);

  const secretPatterns = [
    { name: 'Private Key Block', regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/ },
    { name: 'AWS Access Key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
    { name: 'GitHub Classic Token', regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/ },
    { name: 'GitHub Fine-Grained Token', regex: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
    { name: 'Google API Key', regex: /\bAIza[0-9A-Za-z_-]{35}\b/ },
    { name: 'Live Stripe/Razorpay Key', regex: /\b(?:sk_live|rk_live|rzp_live)_[A-Za-z0-9]{10,}\b/ },
    { name: 'SendGrid API Key', regex: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/ },
    { name: 'Slack Token', regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
    { name: 'OpenAI/Anthropic style secret key', regex: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{24,}\b/ },
    { name: 'Database URL with password', regex: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/[^:\s/'"]+:[^@\s/'"]+@/i },
    { name: 'Hardcoded Basic Auth header', regex: /Authorization['"]?\s*[:=]\s*['"]Basic\s+[A-Za-z0-9+/=]{12,}/i },
    { name: 'Hardcoded Bearer secret', regex: /Authorization['"]?\s*[:=]\s*['"]Bearer\s+[A-Za-z0-9._-]{20,}/i },
  ];

  for (const fullPath of filesToScan) {
    const relPath = relative(PROJECT_ROOT, fullPath).replace(/\\/g, '/');
    const content = readFileSync(fullPath, 'utf8');
    const isTestFile = relPath.startsWith('tests/');
    const isExampleEnv = relPath === 'env.example';

    for (const { name, regex } of secretPatterns) {
      assert.equal(regex.test(content), false, `${name} detected in ${relPath}`);
    }

    // Check Supabase keys & URLs outside env.example and test mocks
    if (!isTestFile && !isExampleEnv) {
      const sbSecrets = content.match(/\bsb_secret_[A-Za-z0-9_-]{8,}/g) || [];
      for (const hit of sbSecrets) {
        assert.ok(
          isPlaceholderValue(hit),
          `Hardcoded Supabase secret key found in ${relPath}`
        );
      }
      const sbPubs = content.match(/\bsb_publishable_[A-Za-z0-9_-]{8,}/g) || [];
      for (const hit of sbPubs) {
        assert.ok(
          isPlaceholderValue(hit),
          `Hardcoded Supabase publishable key found in ${relPath}`
        );
      }
      assert.equal(
        /https:\/\/[a-z0-9-]{12,}\.supabase\.co/i.test(content),
        false,
        `Hardcoded Supabase project URL found in ${relPath}`
      );
      assert.equal(
        /\b0x4AAA[A-Za-z0-9_-]{12,}/.test(content),
        false,
        `Hardcoded Turnstile key found in ${relPath}`
      );
      // JWT token check (e.g. legacy Supabase service_role or anon JWT)
      assert.equal(
        /\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\b/.test(content),
        false,
        `Hardcoded JWT token found in ${relPath}`
      );
    }
  }
});

test('Security: client src/ never imports worker/scripts or accesses server-only env secrets', () => {
  const srcFiles = walkFiles(join(PROJECT_ROOT, 'src'));
  srcFiles.push(join(PROJECT_ROOT, 'index.html'));

  const allowedViteBuiltins = new Set(['MODE', 'BASE_URL', 'PROD', 'DEV', 'SSR']);

  for (const file of srcFiles) {
    const relPath = relative(PROJECT_ROOT, file).replace(/\\/g, '/');
    const content = readFileSync(file, 'utf8');

    assert.equal(
      content.includes('process.env'),
      false,
      `Client file ${relPath} must never reference process.env`
    );

    const envReads = [...content.matchAll(/import\.meta\.env\.([A-Za-z0-9_]+)/g)];
    for (const match of envReads) {
      const varName = match[1];
      assert.ok(
        varName.startsWith('VITE_') || allowedViteBuiltins.has(varName),
        `Client file ${relPath} must never read non-public env var import.meta.env.${varName}`
      );
    }

    for (const token of [
      'TURNSTILE_SECRET_KEY',
      'MAILJET_API_KEY',
      'MAILJET_SECRET_KEY',
      'AUTH_SESSION_SECRET',
      'SUPABASE_SERVICE_ROLE_KEY',
      'CLOUDFLARE_API_TOKEN',
      'CLOUDFLARE_ACCOUNT_ID',
      'CLOUDFLARE_D1_DATABASE_ID',
      'supabase_url',
      'supabase_api',
      'RAZORPAY_KEY_SECRET',
      'razorpay_test_secret',
      'razorpay_test_api',
    ]) {
      assert.equal(
        content.includes(token),
        false,
        `Client file ${relPath} must never reference server-only variable "${token}"`
      );
    }

    assert.equal(
      /from\s+['"]\.\.?\/(?:\.\.\/)*(?:worker|scripts)\//.test(content),
      false,
      `Client file ${relPath} must not import backend worker/scripts code`
    );
  }
});

test('Security: worker libs never fall back to hardcoded API secrets and wrangler.jsonc holds no secrets', () => {
  const workerFiles = walkFiles(join(PROJECT_ROOT, 'worker'));
  const secretVars = [
    'AUTH_SESSION_SECRET',
    'TURNSTILE_SECRET_KEY',
    'MAILJET_API_KEY',
    'MAILJET_SECRET_KEY',
    'SUPABASE_SECRET_KEY',
    'CLOUDFLARE_API_TOKEN',
    'RAZORPAY_KEY_SECRET',
    'razorpay_test_secret',
  ];

  for (const file of workerFiles) {
    const relPath = relative(PROJECT_ROOT, file).replace(/\\/g, '/');
    const content = readFileSync(file, 'utf8');

    for (const varName of secretVars) {
      const hardcodedFallback = new RegExp(`env\\?\\.${varName}\\s*\\|\\|\\s*['"\`][^'"\`]+['"\`]`);
      assert.equal(
        hardcodedFallback.test(content),
        false,
        `Worker file ${relPath} has a hardcoded fallback for ${varName}`
      );
    }
  }

  const wranglerRaw = readFileSync(join(PROJECT_ROOT, 'wrangler.jsonc'), 'utf8');
  for (const varName of secretVars) {
    assert.equal(
      wranglerRaw.includes(varName),
      false,
      `wrangler.jsonc must not contain secret "${varName}" (use wrangler secret put instead)`
    );
  }

  // Ensure vite dev proxy binds strictly to 127.0.0.1 and enforces a body cap
  const viteConfig = readFileSync(join(PROJECT_ROOT, 'vite.config.js'), 'utf8');
  assert.match(viteConfig, /listen\(0,\s*['"]127\.0\.0\.1['"]/);
  assert.match(viteConfig, /MAX_DEV_PROXY_BODY_BYTES/);

  // Ensure env.example only uses safe non-live placeholder values
  const exampleEnv = parseEnvFileSafe(join(PROJECT_ROOT, 'env.example'));
  for (const [k, v] of exampleEnv.entries()) {
    assert.ok(
      isPlaceholderValue(v),
      `env.example entry "${k}" looks like a real value instead of a safe placeholder`
    );
  }
});

test('Security: public crawl/trust files keep /admin, /account, and /api/ unindexed and free of secrets', () => {
  const robots = readFileSync(join(PROJECT_ROOT, 'public/robots.txt'), 'utf8');
  assert.match(robots, /Disallow:\s*\/admin/i);
  assert.match(robots, /Disallow:\s*\/account/i);
  assert.match(robots, /Disallow:\s*\/api\//i);

  const sitemap = readFileSync(join(PROJECT_ROOT, 'public/sitemap.xml'), 'utf8');
  assert.equal(/\/admin/i.test(sitemap), false, 'sitemap.xml must never list /admin');
  assert.equal(/\/account/i.test(sitemap), false, 'sitemap.xml must never list /account');
  assert.equal(/\/api\//i.test(sitemap), false, 'sitemap.xml must never list /api/');

  const secTxt = readFileSync(join(PROJECT_ROOT, 'public/security.txt'), 'utf8');
  const wellKnownSecTxt = readFileSync(join(PROJECT_ROOT, 'public/.well-known/security.txt'), 'utf8');
  assert.equal(secTxt, wellKnownSecTxt);
  assert.match(secTxt, /Contact:\s*mailto:/i);
  assert.match(secTxt, /Expires:/i);
});

test('Security: API responses never leak secret env keys, password hashes, OTP hashes, or session hashes', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(join(PROJECT_ROOT, 'migrations/0001_init.sql'), 'utf8'));
  sqlite.exec(readFileSync(join(PROJECT_ROOT, 'migrations/0002_admin_portal.sql'), 'utf8'));

  const db = {
    prepare(sql) {
      const wrap = (params = []) => ({
        bind: (...p) => wrap(p),
        first: async (col) => {
          const row = sqlite.prepare(sql).get(...params) ?? null;
          if (!row) return null;
          return col ? row[col] : row;
        },
        all: async () => ({ success: true, results: sqlite.prepare(sql).all(...params), meta: { changes: 0 } }),
        run: async () => ({ success: true, results: [], meta: { changes: sqlite.prepare(sql).run(...params).changes ?? 0 } }),
      });
      return wrap();
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };

  const forbiddenSecrets = [
    'secret-turnstile-unit-value',
    'secret-mailjet-api-unit',
    'secret-mailjet-key-unit',
    'secret-auth-hmac-unit-value',
    'sb_secret_unit_secret_key_value',
    'secret-cf-token-unit-value',
    'SuperSecretPass!99',
    'secret-razorpay-unit-value',
  ];

  const env = {
    DB: db,
    VITE_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    TURNSTILE_SECRET_KEY: forbiddenSecrets[0],
    MAILJET_API_KEY: forbiddenSecrets[1],
    MAILJET_SECRET_KEY: forbiddenSecrets[2],
    MAILJET_FROM_EMAIL: 'no-reply@medicsyspharmacy.in',
    AUTH_SESSION_SECRET: forbiddenSecrets[3],
    supabase_url: 'https://demo-project.supabase.co',
    supabase_api: 'sb_publishable_demo_public_key',
    SUPABASE_SECRET_KEY: forbiddenSecrets[4],
    CLOUDFLARE_API_TOKEN: forbiddenSecrets[5],
    razorpay_test_api: 'rzp_test_unit_key_public',
    razorpay_test_secret: forbiddenSecrets[7],
  };

  const adminId = crypto.randomUUID();
  const pwdHash = await hashPassword(forbiddenSecrets[6]);
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO admins (id, full_name, email, password_hash, role, is_active, failed_login_attempts, created_at, updated_at)
       VALUES (?, 'Audit Admin', 'audit@medicsyspharmacy.in', ?, 'admin', 1, 0, ?, ?)`
    )
    .bind(adminId, pwdHash, now, now)
    .run();

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const target = String(url);
    if (target.includes('turnstile')) {
      return new Response(JSON.stringify({ success: true, action: 'admin_login' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (target.includes('/rest/v1/')) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    throw new Error(`Unexpected fetch: ${target}`);
  };

  try {
    for (const path of ['/api/health', '/api/auth/config', '/api/admin/config', '/api/catalog', '/api/auth/me', '/api/admin/me']) {
      const res = await worker.fetch(new Request(`https://medicsyspharmacy.in${path}`), env);
      const data = await res.json();
      assertNoSensitiveKeysInObject(data, forbiddenSecrets, path);
    }

    const loginRes = await worker.fetch(
      new Request('https://medicsyspharmacy.in/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'audit@medicsyspharmacy.in',
          password: forbiddenSecrets[6],
          turnstileToken: 'ok',
        }),
      }),
      env
    );
    const loginData = await loginRes.json();
    assert.equal(loginRes.status, 200);
    assertNoSensitiveKeysInObject(loginData, forbiddenSecrets, '/api/admin/login');

    const adminCookie = (loginRes.headers.get('Set-Cookie') || '').split(';')[0];
    const overviewRes = await worker.fetch(
      new Request('https://medicsyspharmacy.in/api/admin/overview', {
        headers: { Cookie: adminCookie },
      }),
      env
    );
    const overviewData = await overviewRes.json();
    assert.equal(overviewRes.status, 200);
    assertNoSensitiveKeysInObject(overviewData, forbiddenSecrets, '/api/admin/overview');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
