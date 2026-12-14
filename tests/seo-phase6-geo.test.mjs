import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import worker from '../worker/index.js';
import {
  CANONICAL_ORIGIN,
  PRIVATE_NOINDEX_ROUTES,
  STATIC_PUBLIC_ROUTES,
} from '../src/seo/routeMeta.js';
import { expandedFaqItems, healthTipsList } from '../src/data/siteData.js';
import { buildLlmsFullTxt, buildLlmsTxt } from '../worker/lib/llmsGenerator.js';
import { INDEXNOW_KEY, submitIndexNow } from '../scripts/ping-indexnow.mjs';
import {
  detectAiReferrer,
  initConsentAnalytics,
  resetAnalyticsStateForTests,
  trackEvent,
} from '../src/utils/analytics.js';

const ROOT_DIR = resolve('.');

function createMemoryAssets(extraMap = {}) {
  const distRoot = join(ROOT_DIR, 'dist/client');
  return {
    async fetch(req) {
      const url = new URL(req.url);
      if (extraMap[url.pathname]) {
        return new Response(extraMap[url.pathname], {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
      const rel = url.pathname.replace(/^\/+/, '') || 'index.html';
      const diskPath = join(distRoot, rel);
      if (existsSync(diskPath)) {
        return new Response(readFileSync(diskPath), {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
      return new Response('Not Found', { status: 404 });
    },
  };
}

test('Phase 6 GEO Robots: explicitly permits AI Search crawlers, includes training toggle, and blocks private routes', () => {
  const robots = readFileSync(join(ROOT_DIR, 'public/robots.txt'), 'utf8');
  for (const bot of [
    'OAI-SearchBot',
    'ChatGPT-User',
    'PerplexityBot',
    'Perplexity-User',
    'Claude-SearchBot',
    'Claude-User',
    'GPTBot',
    'ClaudeBot',
    'Google-Extended',
    'Applebot-Extended',
    'Bingbot',
  ]) {
    assert.ok(robots.includes(`User-agent: ${bot}`), `robots.txt missing ${bot}`);
  }
  assert.match(robots, /TRAINING vs SEARCH POLICY TOGGLE/i);
  assert.match(robots, /Cloudflare/i);
  assert.match(robots, /Disallow:\s*\/admin/i);
  assert.match(robots, /Disallow:\s*\/scan-qr/i);
  assert.match(robots, /Sitemap:\s*https:\/\/medicsyspharmacy\.in\/sitemap\.xml/i);
});

test('Phase 6 GEO LLMs & Markdown Endpoints: llms.txt, llms-full.txt, *.md suffix, and Accept header negotiation', async () => {
  const publicLlms = readFileSync(join(ROOT_DIR, 'public/llms.txt'), 'utf8');
  const publicLlmsFull = readFileSync(join(ROOT_DIR, 'public/llms-full.txt'), 'utf8');

  assert.equal(publicLlms, buildLlmsTxt());
  assert.equal(publicLlmsFull, buildLlmsFullTxt());

  for (const forbidden of ['Supabase', 'Mailjet', 'Turnstile', '/scan-qr', '/admin', '/checkout']) {
    assert.equal(publicLlms.includes(forbidden), false, `llms.txt must not expose ${forbidden}`);
    assert.equal(publicLlmsFull.includes(forbidden), false, `llms-full.txt must not expose ${forbidden}`);
  }

  for (const q of expandedFaqItems) {
    assert.ok(publicLlmsFull.includes(q.question), `llms-full.txt missing FAQ: ${q.question}`);
    assert.ok(publicLlmsFull.includes(q.answer), `llms-full.txt missing answer: ${q.id}`);
  }
  assert.match(publicLlmsFull, /5[–-]7 business days/);
  assert.match(publicLlmsFull, /₹20|INR 20/);

  // Verify every canonical URL linked in llms.txt maps to a valid route or .md variant or llms-full.txt
  const urls = [...publicLlms.matchAll(/https:\/\/medicsyspharmacy\.in([^\s)`]*)/g)].map(
    (m) => (m[1] || '/').replace(/[.,;:]+$/, '')
  );
  assert.ok(urls.length >= 12);
  for (const p of urls) {
    const cleanRoute = p.endsWith('.md') ? p.slice(0, -3) || '/' : p;
    assert.ok(
      p === '/llms-full.txt' || STATIC_PUBLIC_ROUTES.includes(cleanRoute),
      `Unexpected / broken link in llms.txt: ${p}`
    );
  }

  const env = { ASSETS: createMemoryAssets() };

  const llmsRes = await worker.fetch(new Request(`${CANONICAL_ORIGIN}/llms.txt`), env);
  assert.equal(llmsRes.status, 200);
  assert.match(await llmsRes.text(), /Satanpur/);

  const llmsFullRes = await worker.fetch(new Request(`${CANONICAL_ORIGIN}/llms-full.txt`), env);
  assert.equal(llmsFullRes.status, 200);
  assert.match(await llmsFullRes.text(), /Frequently Asked Questions/);

  for (const mdPath of ['/about.md', '/doctor-consultancy.md', `/health-tips/${healthTipsList[0].slug}.md`]) {
    const res = await worker.fetch(new Request(`${CANONICAL_ORIGIN}${mdPath}`), env);
    assert.equal(res.status, 200, `Expected 200 for ${mdPath}`);
    assert.match(res.headers.get('Content-Type') || '', /text\/markdown/);
    assert.match(res.headers.get('Link') || '', /rel="canonical"/);
  }

  // Accept: text/markdown negotiation on public HTML route
  const acceptMdRes = await worker.fetch(
    new Request(`${CANONICAL_ORIGIN}/about`, { headers: { Accept: 'text/markdown' } }),
    env
  );
  assert.equal(acceptMdRes.status, 200);
  assert.match(acceptMdRes.headers.get('Content-Type') || '', /text\/markdown/);
  assert.match(await acceptMdRes.text(), /Satanpur/);

  // Private/unknown .md endpoints must return 404
  for (const blockedMd of ['/admin.md', '/checkout.md', '/scan-qr.md', '/nonexistent-page.md']) {
    const res = await worker.fetch(new Request(`${CANONICAL_ORIGIN}${blockedMd}`), env);
    assert.equal(res.status, 404, `Private or missing markdown ${blockedMd} must 404`);
  }
});

test('Phase 6 Editorial Policy, IndexNow & Consent-Gated GA4 + AI Referrals', async () => {
  const edSrc = readFileSync(join(ROOT_DIR, 'src/pages/EditorialPolicyPage.jsx'), 'utf8');
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(edSrc), false);
  const edPrerender = readFileSync(join(ROOT_DIR, 'dist/client/__pages/editorial-policy.html'), 'utf8');
  assert.match(edPrerender, /CDSCO/i);
  assert.match(edPrerender, /MoHFW/i);
  assert.match(edPrerender, /ICMR/i);
  assert.match(edPrerender, /WHO/i);
  assert.match(edPrerender, /not a substitute/i);

  const keyFile = join(ROOT_DIR, `public/${INDEXNOW_KEY}.txt`);
  assert.equal(existsSync(keyFile), true, 'Missing public IndexNow key file');
  assert.equal(readFileSync(keyFile, 'utf8').trim(), INDEXNOW_KEY);

  const dryIndexNow = await submitIndexNow({ dryRun: true });
  assert.equal(dryIndexNow.ok, true);
  assert.equal(dryIndexNow.payload.host, 'medicsyspharmacy.in');
  for (const priv of PRIVATE_NOINDEX_ROUTES) {
    assert.equal(
      dryIndexNow.payload.urlList.some((u) => u.endsWith(priv)),
      false,
      `IndexNow payload must not include private route ${priv}`
    );
  }

  // Test AI referrer detection & cookie-consent GA4 gating
  assert.equal(detectAiReferrer('https://chatgpt.com/?q=satanpur'), 'chatgpt');
  assert.equal(detectAiReferrer('https://www.perplexity.ai/search'), 'perplexity');
  assert.equal(detectAiReferrer('https://claude.ai/chat/123'), 'claude');
  assert.equal(detectAiReferrer('https://gemini.google.com/app'), 'gemini');
  assert.equal(detectAiReferrer('https://copilot.microsoft.com/'), 'copilot');
  assert.equal(detectAiReferrer('https://google.com/search?q=medicsys'), null);

  const prevWindow = global.window;
  const prevDoc = global.document;
  try {
    const store = new Map();
    const headScripts = [];
    global.window = {
      localStorage: {
        getItem: (k) => store.get(k) ?? null,
        setItem: (k, v) => store.set(k, v),
      },
      dataLayer: [],
    };
    global.document = {
      referrer: 'https://perplexity.ai/search/pharmacy',
      head: {
        querySelector: () => null,
        appendChild: (el) => headScripts.push(el),
      },
      createElement: () => ({ setAttribute() {} }),
    };

    resetAnalyticsStateForTests();
    store.set('medicsys_cookie_consent', JSON.stringify({ essential: true, analytics: false }));
    const blocked = trackEvent('view_item', { value: 99 }, { measurementId: 'G-TEST12345' });
    assert.equal(blocked.sent, false);
    assert.equal(blocked.reason, 'consent_declined');
    assert.equal(headScripts.length, 0);

    // Placeholder ID remains inert even when opted in
    store.set('medicsys_cookie_consent', JSON.stringify({ essential: true, analytics: true }));
    const placeholderBlocked = initConsentAnalytics();
    assert.equal(placeholderBlocked.active, false);
    assert.equal(headScripts.length, 0);

    // With valid GA4 ID + consent, GA4 initializes and fires events with AI referral attribution
    resetAnalyticsStateForTests();
    const ok = trackEvent(
      'book_lab_test',
      { value: 299, collection_mode: 'home' },
      { measurementId: 'G-TEST12345', injectScript: true }
    );
    assert.equal(ok.sent, true);
    assert.equal(ok.payload.ai_referrer_source, 'perplexity');
    assert.equal(headScripts.length, 1);
    assert.ok(global.window.dataLayer.length >= 3);
  } finally {
    global.window = prevWindow;
    global.document = prevDoc;
  }
});

test('Phase 6 CWV & SEO Budget Config: lighthouserc.json and Hero/aspect-ratio asset optimization rules are enforced', () => {
  const lhci = JSON.parse(readFileSync(join(ROOT_DIR, 'lighthouserc.json'), 'utf8'));
  const asserts = lhci.ci.assert.assertions;
  assert.ok(asserts['categories:seo'][1].minScore >= 0.95);
  assert.ok(asserts['largest-contentful-paint'][1].maxNumericValue <= 2500);
  assert.ok(asserts['cumulative-layout-shift'][1].maxNumericValue <= 0.1);
  assert.ok(asserts['interaction-to-next-paint'][1].maxNumericValue <= 200);

  const heroSrc = readFileSync(join(ROOT_DIR, 'src/components/Hero.jsx'), 'utf8');
  assert.match(heroSrc, /sizes="\(max-width: 640px\) 130px, 480px"/);
  assert.match(heroSrc, /fetchPriority="high"/);

  const css = readFileSync(join(ROOT_DIR, 'src/styles/components.css'), 'utf8');
  assert.match(css, /\.faq-visual-card__img[\s\S]*aspect-ratio:\s*420\s*\/\s*380/);
  assert.match(css, /\.hero-visual__img--doctor[\s\S]*aspect-ratio:\s*1124\s*\/\s*1399/);

  const homeHtml = readFileSync(join(ROOT_DIR, 'dist/client/__pages/index.html'), 'utf8');
  assert.doesNotMatch(homeHtml, /checkout\.razorpay\.com|challenges\.cloudflare\.com\/turnstile/);
});
