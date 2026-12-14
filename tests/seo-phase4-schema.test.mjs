import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as viteBuild } from 'vite';
import react from '@vitejs/plugin-react';

import { companyInfo, expandedFaqItems } from '../src/data/siteData.js';
import {
  CANONICAL_ORIGIN,
  PRIVATE_NOINDEX_ROUTES,
  STATIC_PUBLIC_ROUTES,
  getRouteMeta,
} from '../src/seo/routeMeta.js';
import { runPrerender } from '../scripts/prerender.mjs';
import { routeToPrerenderAssetPath } from '../worker/lib/seoRewriter.js';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const MOCK_PHASE4_CATALOG = {
  source: 'phase4-schema-fixture',
  categories: [
    {
      id: 'cat-otc',
      name: 'Fever & Pain Relief',
      slug: 'fever-pain-relief',
      badge: 'OTC Care',
      subtitle: 'Trusted relief medicines.',
      description: 'Order OTC fever & pain products.',
      imageUrl: '/images/products/tablets-capsules.svg',
      displayOrder: 1,
      isActive: true,
      productCount: 2,
    },
  ],
  products: [
    {
      id: 'prod-otc',
      categoryId: 'cat-otc',
      categorySlug: 'fever-pain-relief',
      categoryName: 'Fever & Pain Relief',
      name: 'Medicsys Vitamin C 500mg',
      slug: 'medicsys-vitamin-c-500mg',
      sku: 'MED-VC-500',
      brand: 'Medicsys Care',
      dosageForm: 'Tablet',
      packSize: 'Strip of 15',
      price: 120,
      mrp: 150,
      stockCount: 25,
      requiresPrescription: false,
      imageUrl: '/images/products/tablets-capsules.svg',
      description: 'Chewable immunity supplement.',
      isActive: true,
    },
    {
      id: 'prod-rx',
      categoryId: 'cat-otc',
      categorySlug: 'fever-pain-relief',
      categoryName: 'Fever & Pain Relief',
      name: 'Amoxicillin 500mg Capsule',
      slug: 'amoxicillin-500mg-capsule',
      sku: 'MED-AMOX-500',
      brand: 'Medicsys Care',
      dosageForm: 'Capsule',
      packSize: 'Strip of 10',
      price: 95,
      mrp: 110,
      stockCount: 15,
      requiresPrescription: true,
      imageUrl: '/images/products/tablets-capsules.svg',
      description: 'Prescription antibiotic capsule dispensed against valid Rx.',
      isActive: true,
    },
  ],
  doctors: [
    {
      id: 'doc-1',
      fullName: 'Dr. Ankit Verma',
      slug: 'dr-ankit-verma',
      specialty: 'General Physician',
      qualification: 'MBBS, MD',
      experienceYears: 9,
      consultationFeeInr: 300,
      serviceScope: 'both',
      bio: 'General family physician in Satanpur.',
      imageUrl: '/images/doctor.png',
      isActive: true,
    },
  ],
  doctorSlots: [],
  labTests: [
    {
      id: 'lab-1',
      doctorId: 'doc-1',
      name: 'Complete Blood Count (CBC)',
      slug: 'complete-blood-count-cbc',
      category: 'Hematology',
      sampleType: 'Blood Sample',
      priceInr: 350,
      mrpInr: 450,
      reportTime: 'Same Day (6 hrs)',
      preparation: 'No special preparation required.',
      isActive: true,
    },
  ],
  labSlots: [],
};

function extractJsonLdFromHtml(html) {
  const m = html.match(/<script\s+id="medicsys-jsonld"\s+type="application\/ld\+json">([\s\S]*?)<\/script>/i);
  assert.ok(m && m[1], 'Expected #medicsys-jsonld script tag in HTML');
  return JSON.parse(m[1]);
}

function assertValidEntityIds(graphNodes) {
  const seenIds = new Set();
  for (const node of graphNodes) {
    assert.ok(node['@type'], 'Every JSON-LD graph node requires @type');
    if (node['@id']) {
      assert.equal(seenIds.has(node['@id']), false, `Duplicate @id in @graph: ${node['@id']}`);
      seenIds.add(node['@id']);
    }
  }
  return seenIds;
}

test('Phase 4 Private Routes: omit JSON-LD completely on transactional/auth/admin routes', () => {
  for (const p of [...PRIVATE_NOINDEX_ROUTES, '/admin', '/admin/login']) {
    const meta = getRouteMeta({ pathname: p });
    assert.equal(meta.jsonLd, null, `Expected null JSON-LD for private route ${p}`);
  }
});

test('Phase 4 Built Prerender Schema Validation: parses and validates JSON-LD @graph across all public & dynamic pages', async () => {
  const tempDist = mkdtempSync(join(tmpdir(), 'medicsys-p4-dist-'));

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
      overrideCatalog: MOCK_PHASE4_CATALOG,
    });

    const pagesToValidate = [
      ...STATIC_PUBLIC_ROUTES,
      '/category/fever-pain-relief',
      '/product/medicsys-vitamin-c-500mg',
      '/product/amoxicillin-500mg-capsule',
    ];

    for (const route of pagesToValidate) {
      const rel = routeToPrerenderAssetPath(route).replace(/^\/+/, '');
      const fullPath = join(tempDist, rel);
      assert.equal(existsSync(fullPath), true, `Missing prerendered page for ${route}`);
      const html = readFileSync(fullPath, 'utf8');
      const ld = extractJsonLdFromHtml(html);

      assert.equal(ld['@context'], 'https://schema.org');
      assert.ok(Array.isArray(ld['@graph']) && ld['@graph'].length >= 3);
      const ids = assertValidEntityIds(ld['@graph']);

      // Verify Organization, Pharmacy, WebSite connection
      const org = ld['@graph'].find((n) => n['@type'] === 'Organization');
      const pharmacy = ld['@graph'].find((n) => n['@type'] === 'Pharmacy');
      const website = ld['@graph'].find((n) => n['@type'] === 'WebSite');
      assert.ok(org && pharmacy && website, `Missing core entities on ${route}`);
      assert.equal(pharmacy.parentOrganization['@id'], `${CANONICAL_ORIGIN}/#organization`);
      assert.equal(website.publisher['@id'], `${CANONICAL_ORIGIN}/#organization`);
      assert.equal(pharmacy.telephone, companyInfo.phone);
      assert.equal(pharmacy.address.streetAddress, companyInfo.streetAddress);
      assert.deepEqual(pharmacy.availableLanguage, ['Hindi', 'English']);
      assert.equal(pharmacy.hasMap, companyInfo.googleMapsUrl);
      assert.equal(website.potentialAction['@type'], 'SearchAction');
      assert.match(website.potentialAction.target.urlTemplate, /\/products\?q=\{search_term_string\}/);

      // No unreplaced placeholder URLs leaked into sameAs
      for (const sUrl of [...(org.sameAs || []), ...(pharmacy.sameAs || [])]) {
        assert.match(sUrl, /^https:\/\//);
        assert.equal(/\[/.test(sUrl), false, `Placeholder leaked into schema sameAs: ${sUrl}`);
      }

      // No fake AggregateRating or Review nodes anywhere
      const rawLdStr = JSON.stringify(ld);
      assert.equal(/AggregateRating|reviewCount|ratingValue/.test(rawLdStr), false, `Fake rating schema found on ${route}`);

      // Inner pages must carry BreadcrumbList matching sequential positions
      if (route !== '/') {
        const bc = ld['@graph'].find((n) => n['@type'] === 'BreadcrumbList');
        assert.ok(bc, `Missing BreadcrumbList on ${route}`);
        assert.ok(Array.isArray(bc.itemListElement) && bc.itemListElement.length >= 2);
        bc.itemListElement.forEach((item, idx) => {
          assert.equal(item.position, idx + 1);
          assert.ok(item.name);
        });
      }

      // Route-specific assertions
      if (route === '/') {
        const faqNode = ld['@graph'].find((n) => n['@type'] === 'FAQPage');
        assert.ok(faqNode);
        assert.equal(faqNode.mainEntity.length, expandedFaqItems.length);
        const decodedHtml = html
          .replace(/&amp;/g, '&')
          .replace(/&#x27;/g, "'")
          .replace(/&quot;/g, '"');
        for (const q of expandedFaqItems) {
          assert.ok(decodedHtml.includes(q.question), `Home HTML missing FAQ question "${q.question}"`);
          assert.ok(
            faqNode.mainEntity.some((n) => n.name === q.question && n.acceptedAnswer.text === q.answer),
            `FAQPage JSON-LD must match visible FAQ "${q.question}"`
          );
        }
        const services = ld['@graph'].filter((n) => n['@type'] === 'Service');
        assert.ok(services.length >= 4, 'Expected at least 4 Service nodes on homepage');
        assert.ok(ids.has(`${CANONICAL_ORIGIN}/#pharmacy`));
      }

      if (route === '/products' || route === '/category/fever-pain-relief') {
        const col = ld['@graph'].find((n) => n['@type'] === 'CollectionPage');
        const list = ld['@graph'].find((n) => n['@type'] === 'ItemList');
        assert.ok(col && list, `Expected CollectionPage + ItemList on ${route}`);
        assert.ok(list.itemListElement.length >= 1);
      }

      if (route === '/product/medicsys-vitamin-c-500mg') {
        const prod = ld['@graph'].find((n) => n['@type'] === 'Product');
        assert.ok(prod && prod.offers);
        assert.equal(prod.offers.priceCurrency, 'INR');
        assert.equal(prod.offers.price, '120.00');
        assert.equal(prod.offers.availability, 'https://schema.org/InStock');
        assert.equal(prod.offers.priceSpecification[0].priceType, 'https://schema.org/ListPrice');
        assert.equal(prod.offers.priceSpecification[0].price, '150.00');
        assert.equal(prod.sku, 'MED-VC-500');
      }

      if (route === '/product/amoxicillin-500mg-capsule') {
        const rxProd = ld['@graph'].find((n) => n['@type'] === 'Product');
        assert.ok(rxProd);
        assert.equal(rxProd.offers, undefined, 'Rx medicine omits promotional Offer');
        assert.ok(Array.isArray(rxProd.additionalProperty));
        assert.match(rxProd.additionalProperty[0].value, /prescription required/i);
      }

      if (route === '/doctor-consultancy') {
        const clinic = ld['@graph'].find((n) => n['@type'] === 'MedicalClinic');
        const phys = ld['@graph'].find((n) => n['@type'] === 'Physician');
        assert.ok(clinic && phys);
        assert.equal(phys.name, 'Dr. Ankit Verma');
        assert.equal(phys.medicalSpecialty, 'General Physician');
        assert.equal(phys.worksFor['@id'], `${CANONICAL_ORIGIN}/#clinic`);
      }

      if (route === '/lab-tests') {
        const svc = ld['@graph'].find((n) => n['@type'] === 'Service');
        const medTest = ld['@graph'].find((n) => n['@type'] === 'MedicalTest');
        assert.ok(svc && medTest);
        assert.equal(medTest.name, 'Complete Blood Count (CBC)');
        assert.equal(svc.hasOfferCatalog.itemListElement[0].price, '350.00');
        assert.equal(svc.hasOfferCatalog.itemListElement[0].priceCurrency, 'INR');
      }

      if (route === '/otc-health-products') {
        const mwp = ld['@graph'].find((n) => n['@type'] === 'MedicalWebPage');
        assert.ok(mwp);
        assert.ok(mwp.datePublished && mwp.dateModified);
        assert.equal(mwp.author['@id'], `${CANONICAL_ORIGIN}/#organization`);
        assert.equal(mwp.reviewedBy, undefined, 'Must not emit fake reviewedBy');
      }
    }
  } finally {
    rmSync(tempDist, { recursive: true, force: true });
  }
});
