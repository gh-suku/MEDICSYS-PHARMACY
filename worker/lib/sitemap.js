/**
 * XML Sitemap Index & Sub-Sitemap Generators (`sitemap.xml`, `sitemap-pages.xml`,
 * `sitemap-categories.xml`, `sitemap-products.xml`).
 * Only includes canonical HTTP 200 indexable URLs (zero private, auth, admin, or QR pages).
 */

import { CANONICAL_ORIGIN, STATIC_PUBLIC_ROUTES } from '../../src/seo/routeMeta.js';
import { escapeHtmlText } from './seoRewriter.js';

const STATIC_PRIORITY = {
  '/': '1.0',
  '/products': '0.9',
  '/doctor-consultancy': '0.9',
  '/lab-tests': '0.9',
  '/physiotherapy': '0.9',
  '/vaccination': '0.9',
  '/prescription-medicines': '0.9',
  '/satanpur-delivery': '0.9',
  '/otc-health-products': '0.8',
  '/wellness-nutrition': '0.8',
  '/baby-care-products': '0.8',
  '/personal-care': '0.7',
  '/health-devices': '0.7',
  '/health-tips': '0.8',
  '/health-tips/eat-nutritious-food': '0.8',
  '/health-tips/stay-active': '0.8',
  '/health-tips/drink-enough-water': '0.8',
  '/health-tips/manage-stress': '0.8',
  '/about': '0.8',
  '/contact': '0.8',
  '/editorial-policy': '0.6',
  '/privacy-policy': '0.5',
  '/terms-and-conditions': '0.5',
  '/cookie-policy': '0.5',
  '/refund-policy': '0.5',
  '/shipping-policy': '0.5',
};

const STATIC_CHANGEFREQ = {
  '/': 'daily',
  '/products': 'daily',
  '/doctor-consultancy': 'daily',
  '/lab-tests': 'daily',
  '/physiotherapy': 'daily',
  '/vaccination': 'daily',
  '/prescription-medicines': 'weekly',
  '/otc-health-products': 'monthly',
  '/wellness-nutrition': 'monthly',
  '/baby-care-products': 'monthly',
  '/personal-care': 'monthly',
  '/health-devices': 'monthly',
};

export function toW3cDate(value, fallbackDate = new Date().toISOString().slice(0, 10)) {
  if (!value) return fallbackDate;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return fallbackDate;
  return parsed.toISOString();
}

export function buildSitemapIndexXml({
  origin = CANONICAL_ORIGIN,
  lastmod = new Date().toISOString().slice(0, 10),
} = {}) {
  const base = String(origin || CANONICAL_ORIGIN).replace(/\/+$/, '');
  const cleanDate = escapeHtmlText(toW3cDate(lastmod));
  const files = ['sitemap-pages.xml', 'sitemap-categories.xml', 'sitemap-products.xml'];

  const items = files
    .map(
      (file) =>
        `  <sitemap>\n    <loc>${base}/${file}</loc>\n    <lastmod>${cleanDate}</lastmod>\n  </sitemap>`
    )
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    items,
    '</sitemapindex>',
    '',
  ].join('\n');
}

export function buildUrlsetXml(entries = []) {
  const items = entries
    .map((entry) => {
      const lines = [`  <url>`, `    <loc>${escapeHtmlText(entry.loc)}</loc>`];
      if (entry.lastmod) lines.push(`    <lastmod>${escapeHtmlText(entry.lastmod)}</lastmod>`);
      if (entry.changefreq) lines.push(`    <changefreq>${escapeHtmlText(entry.changefreq)}</changefreq>`);
      if (entry.priority) lines.push(`    <priority>${escapeHtmlText(entry.priority)}</priority>`);
      lines.push(`  </url>`);
      return lines.join('\n');
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...(items ? [items] : []),
    '</urlset>',
    '',
  ].join('\n');
}

export function buildPagesSitemapXml({
  origin = CANONICAL_ORIGIN,
  lastmod = new Date().toISOString().slice(0, 10),
} = {}) {
  const base = String(origin || CANONICAL_ORIGIN).replace(/\/+$/, '');
  const cleanDate = toW3cDate(lastmod);
  const entries = STATIC_PUBLIC_ROUTES.map((route) => ({
    loc: route === '/' ? `${base}/` : `${base}${route}`,
    lastmod: cleanDate,
    changefreq: STATIC_CHANGEFREQ[route] || 'monthly',
    priority: STATIC_PRIORITY[route] || '0.6',
  }));
  return buildUrlsetXml(entries);
}

export function buildCategoriesSitemapXml({
  categories = [],
  origin = CANONICAL_ORIGIN,
  fallbackLastmod = new Date().toISOString().slice(0, 10),
} = {}) {
  const base = String(origin || CANONICAL_ORIGIN).replace(/\/+$/, '');
  const entries = (Array.isArray(categories) ? categories : [])
    .filter((c) => c && c.slug && c.isActive !== false && c.is_active !== false)
    .map((c) => ({
      loc: `${base}/category/${encodeURIComponent(c.slug)}`,
      lastmod: toW3cDate(c.updatedAt || c.updated_at || c.createdAt || c.created_at, fallbackLastmod),
      changefreq: 'daily',
      priority: '0.8',
    }));
  return buildUrlsetXml(entries);
}

export function buildProductsSitemapXml({
  products = [],
  origin = CANONICAL_ORIGIN,
  fallbackLastmod = new Date().toISOString().slice(0, 10),
} = {}) {
  const base = String(origin || CANONICAL_ORIGIN).replace(/\/+$/, '');
  const entries = (Array.isArray(products) ? products : [])
    .filter((p) => p && p.slug && p.isActive !== false && p.is_active !== false)
    .map((p) => ({
      loc: `${base}/product/${encodeURIComponent(p.slug)}`,
      lastmod: toW3cDate(p.updatedAt || p.updated_at || p.createdAt || p.created_at, fallbackLastmod),
      changefreq: 'daily',
      priority: '0.7',
    }));
  return buildUrlsetXml(entries);
}

export function buildAllSitemapXmlMap({
  categories = [],
  products = [],
  origin = CANONICAL_ORIGIN,
  lastmod = new Date().toISOString().slice(0, 10),
} = {}) {
  return {
    'sitemap.xml': buildSitemapIndexXml({ origin, lastmod }),
    'sitemap-pages.xml': buildPagesSitemapXml({ origin, lastmod }),
    'sitemap-categories.xml': buildCategoriesSitemapXml({
      categories,
      origin,
      fallbackLastmod: lastmod,
    }),
    'sitemap-products.xml': buildProductsSitemapXml({
      products,
      origin,
      fallbackLastmod: lastmod,
    }),
  };
}
