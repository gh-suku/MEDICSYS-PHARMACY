import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as viteBuild, createServer as createViteServer } from 'vite';
import react from '@vitejs/plugin-react';

import {
  DEFAULT_LANGUAGE,
  DEVANAGARI_FONT_URL,
  LANGUAGE_META,
  LANGUAGE_OPTIONS,
  LANGUAGE_STORAGE_KEY,
  SUPPORTED_LANGUAGES,
  createTranslator,
  formatTemplate,
  loadSavedLanguage,
  normalizeLanguage,
  saveLanguagePreference,
} from '../src/i18n/languages.js';
import { enMessages } from '../src/i18n/en.js';
import { hiMessages } from '../src/i18n/hi.js';
import { hinglishMessages } from '../src/i18n/hinglish.js';
import { enGuides } from '../src/i18n/enGuides.js';
import { hiGuides } from '../src/i18n/hiGuides.js';
import { hinglishGuides } from '../src/i18n/hinglishGuides.js';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const FORBIDDEN_VENDOR_WORDS = [
  'supabase',
  'mailjet',
  'turnstile',
  'cloudflare',
  'postgres',
  'wrangler',
  'd1',
];

function extractPlaceholders(template) {
  const matches = String(template || '').match(/\{([a-zA-Z0-9_]+)\}/g) || [];
  return [...new Set(matches)].sort();
}

function hasPythonPlaywright() {
  try {
    execFileSync('python', ['-c', 'import playwright.sync_api'], {
      stdio: 'ignore',
      timeout: 5000,
    });
    return true;
  } catch {
    return false;
  }
}

function runPythonInline(scriptCode, args = [], { timeoutMs = 240_000 } = {}) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn('python', ['-c', scriptCode, ...args], {
      cwd: PROJECT_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONUTF8: '1' },
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      rejectRun(new Error(`Playwright i18n check timed out after ${timeoutMs}ms\n${stdout}\n${stderr}`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      rejectRun(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolveRun({ code, stdout, stderr });
    });
  });
}

function getMimeType(filePath) {
  const ext = extname(filePath).toLowerCase();
  const map = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.ico': 'image/x-icon',
  };
  return map[ext] || 'application/octet-stream';
}

function startStaticTestServer(distDir) {
  const publicDir = join(PROJECT_ROOT, 'public');

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = decodeURIComponent(reqUrl.pathname);

    if (pathname.startsWith('/api/')) {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      if (pathname === '/api/bootstrap') {
        res.end(
          JSON.stringify({
            ok: true,
            authenticated: false,
            user: null,
            categories: [],
            products: [],
            deliveryConfig: { allowedVillage: 'Satanpur', freeDistanceKm: 5, ratePerKmInr: 20, maxDistanceKm: 15 },
          })
        );
        return;
      }
      if (pathname === '/api/catalog') {
        res.end(JSON.stringify({ ok: true, categories: [], products: [] }));
        return;
      }
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    const relPath = normalize(pathname).replace(/^[/\\]+/, '');
    const candidateDist = join(distDir, relPath);
    const candidatePublic = join(publicDir, relPath);
    let targetFile = null;

    if (relPath && candidateDist.startsWith(distDir) && existsSync(candidateDist) && !candidateDist.endsWith('\\')) {
      targetFile = candidateDist;
    } else if (relPath && candidatePublic.startsWith(publicDir) && existsSync(candidatePublic)) {
      targetFile = candidatePublic;
    } else {
      targetFile = join(distDir, 'index.html');
    }

    try {
      const content = readFileSync(targetFile);
      res.writeHead(200, { 'Content-Type': getMimeType(targetFile) });
      res.end(content);
    } catch {
      const fallback = readFileSync(join(distDir, 'index.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(fallback);
    }
  });

  return new Promise((resolveServer) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolveServer({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

// ----------------------------------------------------------------------------
// 1. Language Configuration & Utilities
// ----------------------------------------------------------------------------

test('i18n 01: language constants, metadata, and normalization behave deterministically', () => {
  assert.equal(LANGUAGE_STORAGE_KEY, 'medicsys_language');
  assert.equal(DEFAULT_LANGUAGE, 'en');
  assert.deepEqual(SUPPORTED_LANGUAGES, ['en', 'hi', 'hinglish']);
  assert.equal(LANGUAGE_OPTIONS.length, 3);
  assert.equal(LANGUAGE_META.en.htmlLang, 'en-IN');
  assert.equal(LANGUAGE_META.hi.htmlLang, 'hi-IN');
  assert.equal(LANGUAGE_META.hinglish.htmlLang, 'hi-Latn-IN');
  assert.ok(DEVANAGARI_FONT_URL.includes('Noto+Sans+Devanagari'));

  assert.equal(normalizeLanguage('hi'), 'hi');
  assert.equal(normalizeLanguage('  Hindi '), 'hi');
  assert.equal(normalizeLanguage('hinglish'), 'hinglish');
  assert.equal(normalizeLanguage('hi-Latn-IN'), 'hinglish');
  assert.equal(normalizeLanguage('en'), 'en');
  assert.equal(normalizeLanguage('fr-unknown'), 'en');
  assert.equal(normalizeLanguage(null), 'en');
});

test('i18n 02: formatTemplate and createTranslator handle placeholders and fallbacks safely', () => {
  assert.equal(
    formatTemplate('First {freeKm} km FREE, then ₹{rate}/km', { freeKm: 5, rate: 20 }),
    'First 5 km FREE, then ₹20/km'
  );
  assert.equal(formatTemplate('Hello {name} {missing}', { name: 'Raju' }), 'Hello Raju {missing}');
  assert.equal(formatTemplate(null, { name: 'Ignored' }), '');

  const t = createTranslator(
    { 'a.greeting': 'Namaste {name}' },
    { 'a.greeting': 'Hello {name}', 'b.onlyFallback': 'Store Open' }
  );
  assert.equal(t('a.greeting', { name: 'Satanpur' }), 'Namaste Satanpur');
  assert.equal(t('b.onlyFallback'), 'Store Open');
  assert.equal(t('missing.key'), 'missing.key');
});

test('i18n 03: storage helpers fail safe in SSR and restricted browser storage contexts', () => {
  const prevWindow = globalThis.window;
  try {
    delete globalThis.window;
    assert.equal(loadSavedLanguage(), 'en');
    assert.equal(saveLanguagePreference('hi'), 'hi');

    globalThis.window = {
      localStorage: {
        getItem() {
          throw new Error('Blocked');
        },
        setItem() {
          throw new Error('Blocked');
        },
      },
      dispatchEvent() {
        throw new Error('Blocked');
      },
    };
    assert.equal(loadSavedLanguage(), 'en');
    assert.equal(saveLanguagePreference('hinglish'), 'hinglish');
  } finally {
    if (prevWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWindow;
    }
  }
});

// ----------------------------------------------------------------------------
// 2. Dictionary Parity, Placeholders & Medical Transliteration Rules
// ----------------------------------------------------------------------------

test('i18n 04: en, hi, and hinglish dictionaries have exact 100% key and placeholder parity', () => {
  const enKeys = Object.keys(enMessages).sort();
  const hiKeys = Object.keys(hiMessages).sort();
  const hinglishKeys = Object.keys(hinglishMessages).sort();

  assert.ok(enKeys.length >= 400, `Expected comprehensive storefront dictionary, got ${enKeys.length} keys`);
  assert.deepEqual(hiKeys, enKeys, 'hiMessages keys must match enMessages 1:1');
  assert.deepEqual(hinglishKeys, enKeys, 'hinglishMessages keys must match enMessages 1:1');

  assert.deepEqual(Object.keys(hiGuides).sort(), Object.keys(enGuides).sort(), 'hiGuides keys mismatch');
  assert.deepEqual(
    Object.keys(hinglishGuides).sort(),
    Object.keys(enGuides).sort(),
    'hinglishGuides keys mismatch'
  );

  for (const key of enKeys) {
    for (const [langCode, dict] of [
      ['en', enMessages],
      ['hi', hiMessages],
      ['hinglish', hinglishMessages],
    ]) {
      const val = dict[key];
      assert.equal(typeof val, 'string', `${langCode}[${key}] must be a string`);
      assert.ok(val.trim().length > 0, `${langCode}[${key}] must not be empty`);
    }

    const enPh = extractPlaceholders(enMessages[key]);
    assert.deepEqual(
      extractPlaceholders(hiMessages[key]),
      enPh,
      `Placeholder mismatch in hiMessages[${key}]`
    );
    assert.deepEqual(
      extractPlaceholders(hinglishMessages[key]),
      enPh,
      `Placeholder mismatch in hinglishMessages[${key}]`
    );
  }
});

test('i18n 05: Hindi dictionary uses casual Devanagari with transliterated English medical terms', () => {
  const devanagariMatches = Object.values(hiMessages).filter((v) => /[\u0900-\u097F]/.test(v));
  assert.ok(
    devanagariMatches.length >= Object.keys(hiMessages).length * 0.9,
    'At least 90% of hiMessages must render Devanagari script'
  );

  // Explicit user requirement: medical & commerce English terms written in Devanagari in Hindi mode
  assert.ok(hiMessages['common.bookDoctor'].includes('डॉक्टर'));
  assert.ok(hiMessages['common.uploadRx'].includes('प्रिस्क्रिप्शन'));
  assert.ok(hiMessages['common.bookLabTests'].includes('लैब टेस्ट'));
  assert.ok(hiMessages['common.bookPhysio'].includes('फिज़ियोथेरेपी'));
  assert.ok(hiMessages['common.bookVaccination'].includes('वैक्सीनेशन'));
  assert.ok(hiMessages['common.homeDelivery'].includes('डिलीवरी'));
});

test('i18n 06: Zero backend vendor names or hardcoded hex colors exist in i18n dictionaries and switcher', () => {
  const switcherSrc = readFileSync(join(PROJECT_ROOT, 'src/components/LanguageSwitcher.jsx'), 'utf8');
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(switcherSrc), false, 'LanguageSwitcher.jsx must not hardcode hex colors');

  const files = ['en.js', 'hi.js', 'hinglish.js', 'enGuides.js', 'hiGuides.js', 'hinglishGuides.js'];
  for (const name of files) {
    const content = readFileSync(join(PROJECT_ROOT, 'src/i18n', name), 'utf8').toLowerCase();
    for (const vendor of FORBIDDEN_VENDOR_WORDS) {
      const pattern = new RegExp(`\\b${vendor}\\b`, 'i');
      assert.equal(pattern.test(content), false, `Forbidden vendor word "${vendor}" found in src/i18n/${name}`);
    }
  }
});

// ----------------------------------------------------------------------------
// 3. Architecture, Lazy Loading & Storefront-Only Isolation
// ----------------------------------------------------------------------------

test('i18n 07: Admin, staff QR, and legal policy pages remain strictly untranslated (English-only)', () => {
  const excludedPages = [
    'src/pages/AdminConsolePage.jsx',
    'src/pages/AdminLoginPage.jsx',
    'src/pages/ScanQrPage.jsx',
    'src/pages/PolicyPage.jsx',
    'src/pages/EditorialPolicyPage.jsx',
  ];

  for (const rel of excludedPages) {
    const src = readFileSync(join(PROJECT_ROOT, rel), 'utf8');
    assert.equal(/useLanguage|i18n\/languages/.test(src), false, `${rel} must remain English-only`);
  }
});

test('i18n 08: Unified first-visit banner, header menus, account settings, and lazy LanguageProvider wiring exist', () => {
  const providerSrc = readFileSync(join(PROJECT_ROOT, 'src/i18n/LanguageProvider.jsx'), 'utf8');
  const cookieSrc = readFileSync(join(PROJECT_ROOT, 'src/components/CookieConsent.jsx'), 'utf8');
  const headerSrc = readFileSync(join(PROJECT_ROOT, 'src/components/Header.jsx'), 'utf8');
  const accountSrc = readFileSync(join(PROJECT_ROOT, 'src/pages/AccountSettingsPage.jsx'), 'utf8');
  const appSrc = readFileSync(join(PROJECT_ROOT, 'src/App.jsx'), 'utf8');
  const indexHtml = readFileSync(join(PROJECT_ROOT, 'index.html'), 'utf8');
  const themeSrc = readFileSync(join(PROJECT_ROOT, 'src/theme/theme.js'), 'utf8');

  assert.match(providerSrc, /import\('\.\/hi\.js'\)/);
  assert.match(providerSrc, /import\('\.\/hinglish\.js'\)/);
  assert.match(providerSrc, /ensureDevanagariFontLoaded/);

  assert.match(appSrc, /<LanguageProvider>/);
  assert.match(indexHtml, /<html[^>]+lang="en-IN"/);
  assert.match(themeSrc, /Noto Sans Devanagari/);

  assert.match(cookieSrc, /<LanguageSwitcher\s+variant="banner"/);
  assert.match(cookieSrc, /<LanguageSwitcher\s+variant="panel"/);
  assert.match(headerSrc, /header-lang-trigger/);
  assert.match(headerSrc, /mobile-lang-bar/);
  assert.match(accountSrc, /<LanguageSwitcher\s+variant="panel"/);
});

test('i18n 09: Vite SSR renders English storefront cleanly with default en-IN language', async () => {
  const vite = await createViteServer({
    root: PROJECT_ROOT,
    configFile: false,
    plugins: [react()],
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const { renderPrerenderedPage } = await vite.ssrLoadModule('/src/entry-server.jsx');
    const home = renderPrerenderedPage({
      pathname: '/',
      initialCatalog: { categories: [], products: [] },
      statusCode: 200,
    });
    assert.ok(home.appHtml.includes('Shop Medicines'));
    assert.ok(home.appHtml.includes('Choose language'));
    assert.ok(home.appHtml.includes('Accept All'));
  } finally {
    await vite.close();
  }
});

// ----------------------------------------------------------------------------
// 4. Lazy Bundle Split + Real Browser Switching E2E (Desktop 1440 & Mobile 320)
// ----------------------------------------------------------------------------

test('i18n 10: Build emits separate lazy hi/hinglish chunks and live browser switching works without overflow', async (t) => {
  const tempDist = mkdtempSync(join(tmpdir(), 'medicsys-i18n-dist-'));
  let server = null;

  try {
    await viteBuild({
      root: PROJECT_ROOT,
      configFile: false,
      plugins: [react()],
      logLevel: 'silent',
      build: {
        outDir: tempDist,
        emptyOutDir: true,
        target: 'es2022',
        minify: 'oxc',
        cssMinify: 'lightningcss',
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                {
                  name: 'vendor-react',
                  test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                },
                {
                  name: 'vendor-qr',
                  test: /[\\/]node_modules[\\/](jsqr|qrcode)[\\/]/,
                },
                {
                  name: 'vendor-icons',
                  test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
                },
              ],
            },
          },
        },
      },
    });

    const assetsDir = join(tempDist, 'assets');
    const jsFiles = readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
    assert.ok(jsFiles.length >= 3, 'Expected entry + lazy language chunks in built assets');

    let entryChunk = null;
    let hiChunkCount = 0;
    let hinglishChunkCount = 0;

    for (const file of jsFiles) {
      const fullPath = join(assetsDir, file);
      const sizeBytes = readFileSync(fullPath).byteLength;
      assert.ok(sizeBytes <= 500 * 1024, `Chunk ${file} exceeded 500 kB (${sizeBytes} bytes)`);
      const text = readFileSync(fullPath, 'utf8');
      if (text.includes('Choose language') && text.includes('Shop Medicines')) {
        entryChunk = text;
      }
      if (text.includes('दवाइयाँ ऑर्डर करें')) {
        hiChunkCount += 1;
      }
      if (text.includes('Dawai Order Karein')) {
        hinglishChunkCount += 1;
      }
    }

    assert.ok(entryChunk, 'Expected canonical English bundle inside built entry chunk');
    assert.equal(
      entryChunk.includes('दवाइयाँ ऑर्डर करें'),
      false,
      'Hindi dictionary must stay code-split out of initial entry bundle'
    );
    assert.equal(
      entryChunk.includes('Dawai Order Karein'),
      false,
      'Hinglish dictionary must stay code-split out of initial entry bundle'
    );
    assert.ok(hiChunkCount >= 1, 'Expected dedicated Hindi dictionary chunk');
    assert.ok(hinglishChunkCount >= 1, 'Expected dedicated Hinglish dictionary chunk');

    if (!hasPythonPlaywright()) {
      t.skip('Python Playwright is not installed in this environment');
      return;
    }

    server = await startStaticTestServer(tempDist);

    const pyScript = `
import json, os, sys
from playwright.sync_api import sync_playwright

base_url = sys.argv[1]
browser_paths = [
    r"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    r"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    r"C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
]
exe = next((p for p in browser_paths if os.path.exists(p)), None)
if not exe:
    print("NO_BROWSER_BINARY")
    sys.exit(2)

def install_external_stubs(ctx):
    def handle_external(route):
        if "fonts.googleapis.com" in route.request.url:
            route.fulfill(status=200, content_type="text/css", body="")
            return
        route.abort()
    ctx.route("https://**/*", handle_external)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=exe, headless=True)

    # Desktop 1440x900 flow
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    install_external_stubs(ctx)
    page = ctx.new_page()
    page.goto(f"{base_url}/", wait_until="domcontentloaded")
    page.locator("main").wait_for(state="visible")

    assert page.evaluate("document.documentElement.lang") == "en-IN"
    banner = page.locator(".cookie-banner")
    banner.wait_for(state="visible")
    assert banner.locator(".lang-switcher--banner").is_visible()

    # Switch to Hindi right inside first-visit Cookie & Language banner
    banner.locator('.lang-switcher--banner button[lang="hi-IN"]').click()
    page.wait_for_function("document.documentElement.lang === 'hi-IN'")
    assert page.evaluate("document.documentElement.getAttribute('data-language')") == "hi"
    assert page.locator('head link[data-medicsys-font="devanagari"]').count() == 1
    assert "दवाइयाँ ऑर्डर करें" in page.locator("main").inner_text()

    # Dismiss cookie banner in Hindi mode & confirm reload persistence
    banner.get_by_role("button", name="सब स्वीकार करें").click()
    banner.wait_for(state="hidden")
    page.reload(wait_until="domcontentloaded")
    page.wait_for_function("document.documentElement.lang === 'hi-IN'")
    assert page.evaluate("localStorage.getItem('medicsys_language')") == "hi"
    assert page.locator(".cookie-banner").count() == 0

    # Switch to Hinglish from desktop header switcher
    page.locator(".header-lang-trigger").click()
    page.locator('.header-lang-dropdown [role="menuitemradio"][lang="hi-Latn-IN"]').click()
    page.wait_for_function("document.documentElement.lang === 'hi-Latn-IN'")
    assert "Dawai Order Karein" in page.locator("main").inner_text()
    desktop_overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    assert desktop_overflow <= 1, f"Desktop overflow in Hinglish: {desktop_overflow}"

    # Verify desktop logged-out Login / Sign Up button stays inside .header-bar across tight desktop widths in Hinglish
    for vw in (961, 1024, 1180, 1181, 1240, 1280, 1440):
        page.set_viewport_size({"width": vw, "height": 900})
        page.wait_for_timeout(40)
        hdr = page.evaluate("""() => {
            const bar = document.querySelector('.header-bar');
            const btn = document.querySelector('.header-login-btn');
            const br = bar.getBoundingClientRect();
            const btr = btn.getBoundingClientRect();
            return { barScroll: bar.scrollWidth, barClient: bar.clientWidth, barRight: br.right, btnRight: btr.right };
        }""")
        assert hdr["barScroll"] <= hdr["barClient"] + 1, f"Hinglish header overflow at {vw}px: {hdr}"
        assert hdr["btnRight"] <= hdr["barRight"] - 4, f"Hinglish login button outside navbar at {vw}px: {hdr}"
    page.set_viewport_size({"width": 1440, "height": 900})

    # Verify excluded Admin & Legal routes remain English even when Hinglish is active
    page.goto(f"{base_url}/admin/login", wait_until="domcontentloaded")
    page.get_by_text("Administrator Sign In").wait_for(state="visible")
    assert "Administrator Sign In" in page.locator("body").inner_text()
    page.goto(f"{base_url}/privacy-policy", wait_until="domcontentloaded")
    page.locator("main h1").wait_for(state="visible")
    assert "Privacy Policy" in page.locator("main").inner_text()
    ctx.close()

    # Mobile 320x640 compact viewport check
    mctx = browser.new_context(viewport={"width": 320, "height": 640})
    install_external_stubs(mctx)
    mpage = mctx.new_page()
    mpage.goto(f"{base_url}/", wait_until="domcontentloaded")
    mbanner = mpage.locator(".cookie-banner")
    mbanner.wait_for(state="visible")
    mbanner.locator('.lang-switcher--banner button[lang="hi-IN"]').click()
    mpage.wait_for_function("document.documentElement.lang === 'hi-IN'")
    mob_overflow_banner = mpage.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    assert mob_overflow_banner <= 1, f"Mobile 320px overflow with Hindi banner: {mob_overflow_banner}"

    # Accept banner & switch back via mobile drawer bar
    mbanner.get_by_role("button", name="सब स्वीकार करें").click()
    mbanner.wait_for(state="hidden")
    mpage.locator(".mobile-toggle").click()
    mpage.locator(".mobile-lang-bar").wait_for(state="visible")
    mpage.locator('.mobile-lang-bar button[lang="en-IN"]').click()
    mpage.wait_for_function("document.documentElement.lang === 'en-IN'")
    mob_overflow_en = mpage.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    assert mob_overflow_en <= 1, f"Mobile 320px overflow after drawer switch: {mob_overflow_en}"
    mctx.close()

    browser.close()
print(json.dumps({"ok": True}))
`;

    const result = await runPythonInline(pyScript, [server.url]);
    if (result.code !== 0) {
      if (result.stdout.includes('NO_BROWSER_BINARY')) {
        t.skip('No Chrome/Edge binary found for headless i18n check');
        return;
      }
      const details = [result.stdout, result.stderr].filter(Boolean).join('\n');
      assert.fail(`Headless i18n E2E failed (exit ${result.code}):\n${details}`);
    }
    const parsed = JSON.parse(result.stdout.trim());
    assert.equal(parsed.ok, true);
  } finally {
    if (server) await server.close();
    rmSync(tempDist, { recursive: true, force: true });
  }
});
