import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as viteBuild } from 'vite';
import react from '@vitejs/plugin-react';

import { DELIVERY_CONFIG } from '../src/data/catalogDefaults.js';
import { companyInfo, navigationLinks, footerColumns } from '../src/data/siteData.js';
import { STATIC_PUBLIC_ROUTES, getRouteMeta } from '../src/seo/routeMeta.js';
import { buildPagesSitemapXml } from '../worker/lib/sitemap.js';
import { runPrerender } from '../scripts/prerender.mjs';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

test('Phase 3 NAP & Placeholders: single-source NAP matches verified Satanpur info and marks regulatory placeholders clearly', () => {
  assert.equal(
    companyInfo.address,
    'Satanpur Ward Number 01, Chok NH28, Mahadev Asthan, Post Satanpur, Dist. Samastipur, Bihar 848132'
  );
  assert.equal(DELIVERY_CONFIG.storeAddress, companyInfo.address);
  assert.equal(companyInfo.phone, '+91 7254063005');
  assert.equal(companyInfo.telHref, 'tel:+917254063005');
  assert.equal(companyInfo.whatsappHref, 'https://wa.me/917254063005');
  assert.equal(companyInfo.openingHours, 'Everyday 8:00 AM to 10:00 PM');
  assert.equal(companyInfo.coordinates.latitude, 25.75212200900229);
  assert.equal(companyInfo.coordinates.longitude, 85.7757575746452);
  assert.match(companyInfo.googleMapsEmbedUrl, /^https:\/\/www\.google\.com\/maps\/embed\?/);

  assert.equal(companyInfo.regulatory.drugLicenceNumber, '[DRUG LICENCE NO.]');
  assert.equal(companyInfo.regulatory.gstin, '[GSTIN]');
  assert.equal(companyInfo.regulatory.pharmacistNameAndReg, 'Raju Kumar (Reg. No. 42866)');
  assert.equal(companyInfo.regulatory.googleBusinessProfileUrl, '[GOOGLE BUSINESS PROFILE URL]');

  assert.equal(companyInfo.developer.name, 'Sudhanshu Kumar');
  assert.equal(companyInfo.developer.websiteUrl, 'https://www.sudhanshu.pixir.in');
  assert.equal(companyInfo.developer.websiteLabel, 'www.sudhanshu.pixir.in');
  assert.equal(companyInfo.developer.email, 'sudhanshu@pixir.in');

  const aboutNav = navigationLinks.find((n) => n.id === 'about');
  const contactNav = navigationLinks.find((n) => n.id === 'contact');
  assert.equal(aboutNav?.href, '/about');
  assert.equal(contactNav?.href, '/contact');

  const allFooterHrefs = footerColumns.flatMap((c) => c.links.map((l) => l.href));
  assert.ok(allFooterHrefs.includes('/about'));
  assert.ok(allFooterHrefs.includes('/contact'));
});

test('Phase 3 Routes & Sitemap: /about and /contact metadata, schema types, and sitemap presence', () => {
  assert.ok(STATIC_PUBLIC_ROUTES.includes('/about'));
  assert.ok(STATIC_PUBLIC_ROUTES.includes('/contact'));

  const aboutMeta = getRouteMeta({ pathname: '/about' });
  const contactMeta = getRouteMeta({ pathname: '/contact' });

  assert.ok(aboutMeta.title.length <= 60);
  assert.ok(contactMeta.title.length <= 60);
  assert.ok(aboutMeta.description.length <= 155);
  assert.ok(contactMeta.description.length <= 155);

  const aboutGraph = aboutMeta.jsonLd['@graph'];
  const contactGraph = contactMeta.jsonLd['@graph'];
  assert.ok(aboutGraph.some((n) => n['@type'] === 'AboutPage'));
  assert.ok(contactGraph.some((n) => n['@type'] === 'ContactPage'));

  const pharmacyNode = contactGraph.find((n) => n['@type'] === 'Pharmacy');
  assert.equal(pharmacyNode.telephone, '+91 7254063005');
  assert.equal(pharmacyNode.address.streetAddress, 'Satanpur Ward Number 01, Chok NH28, Mahadev Asthan');
  assert.equal(pharmacyNode.hasMap, companyInfo.googleMapsUrl);
  const websiteNode = contactGraph.find((n) => n['@type'] === 'WebSite');
  assert.equal(websiteNode?.creator?.name, 'Sudhanshu Kumar');
  assert.equal(websiteNode?.creator?.url, 'https://www.sudhanshu.pixir.in');

  const sitemapXml = buildPagesSitemapXml();
  assert.ok(sitemapXml.includes('<loc>https://medicsyspharmacy.in/about</loc>'));
  assert.ok(sitemapXml.includes('<loc>https://medicsyspharmacy.in/contact</loc>'));
});

test('Phase 3 Prerendered Local Pages: /about, /contact, and Footer render full NAP, map iframe, E-E-A-T, and local copy without JS', async () => {
  const tempDist = mkdtempSync(join(tmpdir(), 'medicsys-p3-dist-'));
  try {
    await viteBuild({
      root: PROJECT_ROOT,
      configFile: false,
      plugins: [react()],
      logLevel: 'silent',
      build: { outDir: tempDist, emptyOutDir: true },
    });

    await runPrerender({
      projectRoot: PROJECT_ROOT,
      distClientDir: tempDist,
      overrideCatalog: {
        source: 'offline',
        categories: [],
        products: [],
        doctors: [],
        doctorSlots: [],
        labTests: [],
        labSlots: [],
      },
    });

    const homeHtml = readFileSync(join(tempDist, '__pages/index.html'), 'utf8');
    const aboutHtml = readFileSync(join(tempDist, '__pages/about.html'), 'utf8');
    const contactHtml = readFileSync(join(tempDist, '__pages/contact.html'), 'utf8');

    // Footer NAP, Pharmacist, and Developer consistency across pages
    for (const html of [homeHtml, aboutHtml, contactHtml]) {
      assert.match(
        html,
        /Satanpur Ward Number 01, Chok NH28, Mahadev Asthan, Post Satanpur, Dist\. Samastipur, Bihar 848132/
      );
      assert.match(html, /Pharmacist:[\s\S]*Raju Kumar \(Reg\. No\. 42866\)/);
      assert.match(html, /Developed by Sudhanshu/);
      assert.match(html, /https:\/\/www\.sudhanshu\.pixir\.in/);
      assert.match(html, /tel:\+917254063005/);
      assert.match(html, /https:\/\/wa\.me\/917254063005/);
      assert.match(html, /Everyday 8:00 AM to 10:00 PM/);
    }

    // /about E-E-A-T + Pharmacist + remaining placeholders
    assert.match(aboutHtml, /<h1[^>]*>[\s\S]*About[\s\S]*Medicsys Pharmacy[\s\S]*<\/h1>/i);
    assert.match(aboutHtml, /aria-label="Breadcrumb"/i);
    assert.ok(aboutHtml.includes('[DRUG LICENCE NO.]'));
    assert.ok(aboutHtml.includes('Raju Kumar (Reg. No. 42866)'));
    assert.ok(aboutHtml.includes('Developed by Sudhanshu'));
    assert.ok(aboutHtml.includes('[GSTIN]'));
    assert.match(aboutHtml, /pharmacy in Satanpur/i);
    assert.match(aboutHtml, /medical store in Samastipur/i);

    // /contact map embed, hours, directions & delivery area
    assert.match(contactHtml, /<h1[^>]*>[\s\S]*Contact[\s\S]*Medicsys Pharmacy[\s\S]*<\/h1>/i);
    assert.match(contactHtml, /<iframe[^>]+google\.com\/maps\/embed/i);
    assert.match(contactHtml, /5 km/i);
    assert.match(contactHtml, /₹20 per km|₹20\/km/i);
  } finally {
    rmSync(tempDist, { recursive: true, force: true });
  }
});

test('Phase 3 Owner & GBP Documentation: docs/seo-todo-for-owner.md and docs/google-business-profile-guide.md exist and are complete', () => {
  const todoPath = join(PROJECT_ROOT, 'docs/seo-todo-for-owner.md');
  const gbpPath = join(PROJECT_ROOT, 'docs/google-business-profile-guide.md');

  assert.equal(existsSync(todoPath), true, 'Missing docs/seo-todo-for-owner.md');
  assert.equal(existsSync(gbpPath), true, 'Missing docs/google-business-profile-guide.md');

  const todoMd = readFileSync(todoPath, 'utf8');
  for (const ph of ['[DRUG LICENCE NO.]', '[GSTIN]', '[GOOGLE BUSINESS PROFILE URL]', '[SOCIAL PROFILES]']) {
    assert.ok(todoMd.includes(ph), `Owner TODO doc missing placeholder ${ph}`);
  }
  assert.match(todoMd, /Raju Kumar/);
  assert.match(todoMd, /Sudhanshu Kumar/);
  assert.match(todoMd, /Justdial/i);
  assert.match(todoMd, /Practo/i);

  const gbpMd = readFileSync(gbpPath, 'utf8');
  assert.match(gbpMd, /Primary Category:.*Pharmacy/i);
  assert.match(gbpMd, /Medical laboratory/i);
  assert.match(gbpMd, /7254063005/);
  assert.match(gbpMd, /Satanpur Ward Number 01, Chok NH28, Mahadev Asthan/i);
});
