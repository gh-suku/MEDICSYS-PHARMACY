import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { POLICY_PAGES } from '../src/data/policiesData.js';
import {
  expandedFaqItems,
  faqItems,
  faqTopics,
  healthTipsList,
} from '../src/data/siteData.js';
import { STATIC_PUBLIC_ROUTES, getRouteMeta } from '../src/seo/routeMeta.js';
import { runPrerender } from '../scripts/prerender.mjs';
import { routeToPrerenderAssetPath } from '../worker/lib/seoRewriter.js';
import { buildPagesSitemapXml } from '../worker/lib/sitemap.js';

const ROOT_DIR = resolve('.');

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function extractJsonLd(html) {
  const match = html.match(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i
  );
  assert.ok(match, 'Expected JSON-LD script block');
  return JSON.parse(match[1]);
}

test('Phase 5 Data & Refund Policy: expanded FAQ topics, health tips enrichment, and Razorpay 5-7 day refund timeline', () => {
  assert.equal(faqItems.length, 6, 'Backwards-compatible core faqItems stays 6');
  assert.ok(faqTopics.length >= 4, 'FAQs organized into distinct topics');
  assert.ok(
    expandedFaqItems.length >= 15 && expandedFaqItems.length <= 25,
    `Expected 15-25 FAQs, got ${expandedFaqItems.length}`
  );

  for (const item of expandedFaqItems) {
    assert.ok(item.question.length >= 15, `Question too short: ${item.id}`);
    assert.ok(item.answer.length >= 45, `Answer too thin: ${item.id}`);
  }

  assert.equal(healthTipsList.length, 4);
  for (const tip of healthTipsList) {
    assert.ok(tip.slug && tip.href === `/health-tips/${tip.slug}`);
    assert.ok(STATIC_PUBLIC_ROUTES.includes(tip.href), `Missing static route for ${tip.href}`);
    assert.ok(tip.metaDescription && tip.metaDescription.length <= 155);
    assert.ok(tip.directAnswer && tip.directAnswer.split(/\s+/).length >= 30);
    assert.ok(Array.isArray(tip.keyFacts) && tip.keyFacts.length >= 3);
    assert.ok(Array.isArray(tip.steps) && tip.steps.length >= 3);
    assert.ok(Array.isArray(tip.references) && tip.references.length >= 2);
    assert.ok(/not a substitute/i.test(tip.disclaimer));
  }

  const refundBody = POLICY_PAGES['/refund-policy'].sections.map((s) => s.body).join(' ');
  assert.match(refundBody, /Razorpay/i);
  assert.match(refundBody, /5[–-]7 business days/i);
});

test('Phase 5 Prerender & AEO Markup: FAQ "See more" toggle, question-led H2s, tables, ordered steps, and indexable health-tip pages', async () => {
  const distDir = join(ROOT_DIR, 'dist/client');
  assert.equal(existsSync(join(distDir, 'index.html')), true, 'Run npm run build before Phase 5 test');

  const tempDist = join(ROOT_DIR, 'dist/test-phase5-prerender');
  rmSync(tempDist, { recursive: true, force: true });
  cpSync(distDir, tempDist, { recursive: true });

  try {
    await runPrerender({
      distClientDir: tempDist,
      overrideCatalog: { source: 'test-aeo', categories: [], products: [], doctors: [], labTests: [] },
    });

    const homeHtml = decodeHtmlEntities(readFileSync(join(tempDist, '__pages/index.html'), 'utf8'));
    assert.match(homeHtml, /See More FAQs/i);
    assert.match(homeHtml, /aria-expanded="false"/i);
    assert.match(homeHtml, /id="faq-more-topics"[^>]*hidden=""/i);

    for (const item of expandedFaqItems) {
      assert.ok(homeHtml.includes(item.question), `Home SSR missing FAQ question: ${item.question}`);
      assert.ok(homeHtml.includes(item.answer), `Home SSR missing FAQ answer: ${item.id}`);
    }
    for (const topic of faqTopics.slice(1)) {
      assert.ok(homeHtml.includes(topic.title), `Missing FAQ topic heading: ${topic.title}`);
    }

    for (const tip of healthTipsList) {
      assert.ok(
        homeHtml.includes(`href="${tip.href}"`),
        `Home SSR HealthTips missing crawlable <a href="${tip.href}"> link`
      );
    }
    assert.ok(
      homeHtml.includes('href="/satanpur-delivery"'),
      'Home SSR Services should link cleanly to dedicated /satanpur-delivery page'
    );
    assert.equal(
      homeHtml.includes('id="satanpur-delivery-summary"'),
      false,
      'Home SSR should keep full Satanpur delivery table on dedicated /satanpur-delivery page'
    );
    assert.match(homeHtml, /class="tip-see-more-btn"/);
    assert.match(homeHtml, /Read More/);

    const pagesSitemap = buildPagesSitemapXml();
    assert.ok(pagesSitemap.includes('<loc>https://medicsyspharmacy.in/health-tips</loc>'));

    for (const tip of healthTipsList) {
      assert.ok(pagesSitemap.includes(`<loc>https://medicsyspharmacy.in${tip.href}</loc>`));
      const tipHtmlPath = join(tempDist, routeToPrerenderAssetPath(tip.href).replace(/^\/+/, ''));
      assert.equal(existsSync(tipHtmlPath), true, `Missing prerendered guide: ${tip.href}`);
      const html = decodeHtmlEntities(readFileSync(tipHtmlPath, 'utf8'));
      assert.ok(html.includes(`<h1 class="page-title">${tip.title}</h1>`), `Missing H1 on ${tip.href}`);
      assert.ok(html.includes(tip.headlineQuestion), `Missing question H2 on ${tip.href}`);
      assert.ok(html.includes(tip.directAnswer), `Missing direct answer on ${tip.href}`);
      assert.match(html, /<table class="aeo-key-facts__table">/);
      assert.match(html, /<ol class="aeo-steps-list">/);
      assert.match(html, /rel="noopener noreferrer"/);
      assert.match(html, /Last updated:/);

      const ld = extractJsonLd(readFileSync(tipHtmlPath, 'utf8'));
      const medicalWebPage = ld['@graph'].find((n) => n['@type'] === 'MedicalWebPage');
      const article = ld['@graph'].find((n) => n['@type'] === 'Article');
      assert.ok(medicalWebPage && article, `Missing MedicalWebPage/Article schema on ${tip.href}`);
      assert.equal(Boolean(medicalWebPage.reviewedBy), false, 'Do not fabricate reviewedBy without verified person');
      assert.equal(/AggregateRating|reviewCount/i.test(JSON.stringify(ld)), false);
    }

    for (const serviceRoute of [
      '/satanpur-delivery',
      '/prescription-medicines',
      '/doctor-consultancy',
      '/lab-tests',
      '/otc-health-products',
    ]) {
      const htmlPath = join(tempDist, routeToPrerenderAssetPath(serviceRoute).replace(/^\/+/, ''));
      const html = readFileSync(htmlPath, 'utf8');
      assert.match(html, /class="aeo-key-facts__table"/, `Missing key-facts table on ${serviceRoute}`);
      assert.match(html, /class="aeo-brief-card__question"/, `Missing question H2 on ${serviceRoute}`);
    }

    for (const srcRel of [
      'src/components/AeoKeyFacts.jsx',
      'src/pages/DeliveryGuidePage.jsx',
      'src/pages/HealthTipPage.jsx',
      'src/components/FAQ.jsx',
      'src/components/HealthTips.jsx',
    ]) {
      const code = readFileSync(join(ROOT_DIR, srcRel), 'utf8');
      assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(code), false, `Disallowed hex color in ${srcRel}`);
    }

    const notFoundMeta = getRouteMeta({ pathname: '/health-tips/does-not-exist', statusCode: 404 });
    assert.match(notFoundMeta.robots, /noindex/);
  } finally {
    rmSync(tempDist, { recursive: true, force: true });
  }
});
