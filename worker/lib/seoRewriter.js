/**
 * Shared HTML SEO injection and Worker edge HTMLRewriter helpers.
 * Used both at build time (`scripts/prerender.mjs`) and at Cloudflare Worker runtime (`worker/index.js`).
 */

import { companyInfo } from '../../src/data/siteData.js';
import { buildThemeCssStyleText } from '../../src/theme/themeCssVars.js';

export function escapeHtmlAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeHtmlText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeInlineJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function isSafeSlug(slug) {
  return /^[a-z0-9][a-z0-9-_]{0,120}$/i.test(String(slug || ''));
}

/**
 * Deterministic mapping from canonical route pathname to hidden prerender asset path under `/__pages/`.
 */
export function routeToPrerenderAssetPath(pathname) {
  const clean = String(pathname || '/').replace(/\/+$/, '') || '/';
  if (clean === '/') return '/__pages/index.html';
  if (clean === '/404') return '/__pages/404.html';
  if (clean.startsWith('/category/')) {
    const slug = clean.slice('/category/'.length);
    if (!isSafeSlug(slug)) return null;
    return `/__pages/category/${slug}.html`;
  }
  if (clean.startsWith('/product/')) {
    const slug = clean.slice('/product/'.length);
    if (!isSafeSlug(slug)) return null;
    return `/__pages/product/${slug}.html`;
  }
  if (clean.startsWith('/health-tips/')) {
    const slug = clean.slice('/health-tips/'.length);
    if (!isSafeSlug(slug)) return null;
    return `/__pages/health-tips/${slug}.html`;
  }
  const segment = clean.slice(1);
  if (!isSafeSlug(segment)) return null;
  return `/__pages/${segment}.html`;
}

export function renderHeadTagsHtml(meta) {
  if (!meta) return '';
  const tags = [
    `<style id="medicsys-theme-tokens">${buildThemeCssStyleText()}</style>`,
    `<title>${escapeHtmlText(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(meta.description)}" />`,
    `<meta name="robots" content="${escapeHtmlAttr(meta.robots || 'index, follow')}" />`,
  ];

  if (meta.canonical) {
    tags.push(`<link rel="canonical" href="${escapeHtmlAttr(meta.canonical)}" />`);
    tags.push(`<meta property="og:url" content="${escapeHtmlAttr(meta.canonical)}" />`);
  }

  tags.push(
    `<meta property="og:title" content="${escapeHtmlAttr(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(meta.description)}" />`,
    `<meta property="og:type" content="${escapeHtmlAttr(meta.ogType || 'website')}" />`,
    `<meta property="og:locale" content="${escapeHtmlAttr(meta.ogLocale || 'en_IN')}" />`,
    `<meta property="og:site_name" content="Medicsys Pharmacy" />`
  );

  if (meta.ogImage) {
    tags.push(`<meta property="og:image" content="${escapeHtmlAttr(meta.ogImage)}" />`);
    if (meta.ogImageWidth && meta.ogImageHeight) {
      tags.push(`<meta property="og:image:width" content="${escapeHtmlAttr(meta.ogImageWidth)}" />`);
      tags.push(`<meta property="og:image:height" content="${escapeHtmlAttr(meta.ogImageHeight)}" />`);
    }
    if (meta.ogImageAlt) {
      tags.push(`<meta property="og:image:alt" content="${escapeHtmlAttr(meta.ogImageAlt)}" />`);
    }
    tags.push(`<meta name="twitter:image" content="${escapeHtmlAttr(meta.ogImage)}" />`);
  }

  if (meta.preloadHero) {
    tags.push(
      '<link rel="preload" as="image" href="/images/doctor-560.avif" imagesrcset="/images/doctor-560.avif 560w, /images/doctor.avif 1124w" imagesizes="(max-width: 640px) 130px, 480px" fetchpriority="high" />'
    );
  }

  tags.push(
    `<meta name="twitter:card" content="${escapeHtmlAttr(meta.twitterCard || 'summary_large_image')}" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(meta.description)}" />`
  );

  if (meta.jsonLd) {
    tags.push(
      `<script id="medicsys-jsonld" type="application/ld+json">${escapeInlineJson(meta.jsonLd)}</script>`
    );
  }

  return tags.join('\n    ');
}

export function injectPrerenderedDocument(templateHtml, { meta, appHtml, initialData }) {
  let html = String(templateHtml || '');
  html = stripManagedHeadTags(html);

  const headTags = renderHeadTagsHtml(meta);
  html = html.replace(/<\/head>/i, `    ${headTags}\n  </head>`);

  const bootScript = initialData
    ? `\n    <script id="__MEDICSYS_DATA__" type="application/json">${escapeInlineJson(initialData)}</script>`
    : '';

  html = html.replace(
    /<div\b[^>]*id=["']root["'][^>]*>\s*<\/div>/i,
    () => `<div id="root" data-prerendered="react">${appHtml}</div>${bootScript}`
  );

  return html;
}

function stripManagedHeadTags(html) {
  return String(html || '')
    .replace(/<style\b[^>]*id=["']medicsys-theme-tokens["'][^>]*>[\s\S]*?<\/style>\s*/gi, '')
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>\s*/gi, '')
    .replace(/<meta\b[^>]*name=["'](?:description|robots|twitter:[^"']+)["'][^>]*\/?>\s*/gi, '')
    .replace(/<meta\b[^>]*property=["']og:[^"']+["'][^>]*\/?>\s*/gi, '')
    .replace(/<link\b[^>]*rel=["']canonical["'][^>]*\/?>\s*/gi, '')
    .replace(/<script\b[^>]*id=["']medicsys-jsonld["'][^>]*>[\s\S]*?<\/script>\s*/gi, '')
    .replace(/<script\b[^>]*id=["']__MEDICSYS_DATA__["'][^>]*>[\s\S]*?<\/script>\s*/gi, '');
}

export function renderEdgeFallbackBody({
  pathname = '/',
  meta,
  category = null,
  categoryProducts = [],
  product = null,
  statusCode = 200,
} = {}) {
  const navLinks = [
    ['Home', '/'],
    ['All Medicines & Products', '/products'],
    ['Upload Prescription (Rx)', '/prescription-medicines'],
    ['Doctor Consultancy', '/doctor-consultancy'],
    ['Diagnostic Lab Tests', '/lab-tests'],
    ['Physiotherapy', '/physiotherapy'],
    ['Vaccination', '/vaccination'],
    ['OTC Health Products', '/otc-health-products'],
    ['Wellness & Nutrition', '/wellness-nutrition'],
    ['Baby Care Products', '/baby-care-products'],
  ]
    .map(([label, href]) => `<a href="${href}">${escapeHtmlText(label)}</a>`)
    .join(' | ');

  if (statusCode === 410) {
    return [
      '<section class="section page-hero-surface">',
      '<div class="container">',
      '<h1>Item Discontinued at Medicsys Pharmacy</h1>',
      `<p>${escapeHtmlText(meta?.description || 'This medicine or product has been discontinued or removed from our active catalog.')}</p>`,
      `<nav aria-label="Pharmacy Categories">${navLinks}</nav>`,
      '</div>',
      '</section>',
    ].join('');
  }

  if (statusCode === 404) {
    return [
      '<section class="section page-hero-surface">',
      '<div class="container">',
      '<h1>Page Not Found — Medicsys Pharmacy Satanpur</h1>',
      `<p>${escapeHtmlText(meta?.description || 'The requested page could not be found. Browse our verified pharmacy categories and clinical services below.')}</p>`,
      `<nav aria-label="Pharmacy Categories">${navLinks}</nav>`,
      '</div>',
      '</section>',
    ].join('');
  }

  if (product) {
    const price = Number(product.priceInr || 0).toFixed(2);
    const catHref = product.categorySlug ? `/category/${encodeURIComponent(product.categorySlug)}` : '/products';
    const catLabel = product.categoryName || 'Products';
    return [
      '<section class="section page-hero-surface">',
      '<div class="container">',
      `<nav aria-label="Breadcrumb"><a href="/">Home</a> &rsaquo; <a href="/products">Products</a> &rsaquo; <a href="${catHref}">${escapeHtmlText(catLabel)}</a></nav>`,
      `<h1>${escapeHtmlText(product.name)}${product.packSize ? ` (${escapeHtmlText(product.packSize)})` : ''}</h1>`,
      `<p>${escapeHtmlText(product.description || meta?.description || '')}</p>`,
      `<p>Price: ₹${price}${product.brand ? ` &bull; Brand: ${escapeHtmlText(product.brand)}` : ''}${product.requiresPrescription ? ' &bull; Valid prescription required' : ''}</p>`,
      `<p>Store pickup free at ${escapeHtmlText(companyInfo.address)}. Home delivery available within 15 km of Satanpur (first 5 km free, then ₹20/km).</p>`,
      `<nav aria-label="Pharmacy Links">${navLinks}</nav>`,
      '</div>',
      '</section>',
    ].join('');
  }

  if (category) {
    const prodList = Array.isArray(categoryProducts) && categoryProducts.length > 0
      ? `<ul>${categoryProducts
          .slice(0, 24)
          .map(
            (p) =>
              `<li><a href="/product/${encodeURIComponent(p.slug || p.id)}">${escapeHtmlText(p.name)}</a> — ₹${Number(p.priceInr || 0).toFixed(2)}</li>`
          )
          .join('')}</ul>`
      : '';
    return [
      '<section class="section page-hero-surface">',
      '<div class="container">',
      `<nav aria-label="Breadcrumb"><a href="/">Home</a> &rsaquo; <a href="/products">Products</a> &rsaquo; <span>${escapeHtmlText(category.name)}</span></nav>`,
      `<h1>${escapeHtmlText(category.name)} Online in Samastipur</h1>`,
      `<p>${escapeHtmlText(category.description || category.subtitle || meta?.description || '')}</p>`,
      prodList,
      `<nav aria-label="Pharmacy Links">${navLinks}</nav>`,
      '</div>',
      '</section>',
    ].join('');
  }

  return [
    '<section class="section page-hero-surface">',
    '<div class="container">',
    `<h1>${escapeHtmlText(meta?.title || 'Medicsys Pharmacy — Satanpur, Samastipur')}</h1>`,
    `<p>${escapeHtmlText(meta?.description || `Medicsys Pharmacy community medical store (${pathname}) in Satanpur, Samastipur, Bihar.`)}</p>`,
    `<nav aria-label="Pharmacy Links">${navLinks}</nav>`,
    '</div>',
    '</section>',
  ].join('');
}

export function buildStandaloneFallbackHtml({ meta, bodyHtml }) {
  return [
    '<!doctype html>',
    '<html lang="en-IN">',
    '<head>',
    '  <meta charset="UTF-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `  ${renderHeadTagsHtml(meta)}`,
    '</head>',
    '<body>',
    `  <div id="root" data-edge-seo="true">${bodyHtml || ''}</div>`,
    '</body>',
    '</html>',
  ].join('\n');
}

/**
 * Rewrites an HTML Response with canonical head tags, optional edge-rendered fallback body,
 * optional `__MEDICSYS_DATA__`, status code, and response headers.
 * Uses Cloudflare `HTMLRewriter` in Workers and clean string transformation in Node tests.
 */
export async function rewriteHtmlResponse(
  baseResponse,
  { meta, edgeBodyHtml = '', initialData = null, statusCode, headers: extraHeaders = {} } = {}
) {
  const finalStatus = statusCode || baseResponse.status || 200;
  const outHeaders = new Headers(baseResponse.headers);
  if (!outHeaders.get('Content-Type')) {
    outHeaders.set('Content-Type', 'text/html; charset=utf-8');
  }
  for (const [k, v] of Object.entries(extraHeaders)) {
    if (v !== undefined && v !== null) {
      outHeaders.set(k, String(v));
    }
  }

  const dataJson = initialData ? escapeInlineJson(initialData) : '';

  if (typeof HTMLRewriter === 'function') {
    const headTags = renderHeadTagsHtml(meta);
    let rewriter = new HTMLRewriter()
      .on('style#medicsys-theme-tokens', { element: (el) => el.remove() })
      .on('title', { element: (el) => el.remove() })
      .on('meta[name="description"]', { element: (el) => el.remove() })
      .on('meta[name="robots"]', { element: (el) => el.remove() })
      .on('link[rel="canonical"]', { element: (el) => el.remove() })
      .on('meta[property^="og:"]', { element: (el) => el.remove() })
      .on('meta[name^="twitter:"]', { element: (el) => el.remove() })
      .on('script#medicsys-jsonld', { element: (el) => el.remove() })
      .on('script#__MEDICSYS_DATA__', { element: (el) => el.remove() })
      .on('head', {
        element: (el) => {
          el.append(headTags, { html: true });
        },
      });

    if (edgeBodyHtml || dataJson) {
      rewriter = rewriter.on('div#root', {
        element: (el) => {
          el.setAttribute('data-edge-seo', 'true');
          if (edgeBodyHtml) {
            el.setInnerContent(edgeBodyHtml, { html: true });
          }
          if (dataJson) {
            el.after(
              `<script id="__MEDICSYS_DATA__" type="application/json">${dataJson}</script>`,
              { html: true }
            );
          }
        },
      });
    }

    const transformed = rewriter.transform(baseResponse);
    return new Response(transformed.body, {
      status: finalStatus,
      headers: outHeaders,
    });
  }

  const rawText = await baseResponse.text();
  if (!/<head\b/i.test(rawText)) {
    const fallbackHtml = buildStandaloneFallbackHtml({ meta, bodyHtml: edgeBodyHtml });
    return new Response(fallbackHtml, {
      status: finalStatus,
      headers: outHeaders,
    });
  }

  let html = stripManagedHeadTags(rawText);
  const headTags = renderHeadTagsHtml(meta);
  html = html.replace(/<\/head>/i, `    ${headTags}\n  </head>`);

  if (edgeBodyHtml || dataJson) {
    const scriptTag = dataJson
      ? `\n    <script id="__MEDICSYS_DATA__" type="application/json">${dataJson}</script>`
      : '';
    html = html.replace(
      /<div\b[^>]*id=["']root["'][^>]*>[\s\S]*?<\/div>/i,
      () => `<div id="root" data-edge-seo="true">${edgeBodyHtml || ''}</div>${scriptTag}`
    );
  }

  return new Response(html, {
    status: finalStatus,
    headers: outHeaders,
  });
}
