import { companyInfo, healthTipsList } from '../data/siteData.js';
import { POLICY_PAGES } from '../data/policiesData.js';
import { SERVICE_GUIDES } from '../data/serviceGuidesData.js';
import {
  buildBreadcrumbNode,
  buildCollectionSchemaNodes,
  buildDoctorClinicSchemaNodes,
  buildFaqPageNode,
  buildHealthTipSchemaNodes,
  buildLabTestsSchemaNodes,
  buildMedicalWebPageNode,
  buildOrganizationNode,
  buildPharmacyNode,
  buildPhysiotherapySchemaNodes,
  buildProductSchemaNode,
  buildServiceNodes,
  buildVaccinationSchemaNodes,
  buildWebSiteNode,
} from './structuredData.js';

export const CANONICAL_ORIGIN = 'https://medicsyspharmacy.in';

function safeDecodeSlug(raw) {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
export const DEFAULT_OG_IMAGE_PATH = '/images/og-medicsys.png';
export const DEFAULT_OG_IMAGE_WIDTH = 1200;
export const DEFAULT_OG_IMAGE_HEIGHT = 630;

export const HEALTH_TIP_ROUTES = healthTipsList.map((tip) => tip.href);

export const STATIC_PUBLIC_ROUTES = [
  '/',
  '/products',
  '/doctor-consultancy',
  '/lab-tests',
  '/physiotherapy',
  '/vaccination',
  '/prescription-medicines',
  '/satanpur-delivery',
  '/otc-health-products',
  '/wellness-nutrition',
  '/baby-care-products',
  '/personal-care',
  '/health-devices',
  '/health-tips',
  ...HEALTH_TIP_ROUTES,
  '/about',
  '/contact',
  '/editorial-policy',
  '/privacy-policy',
  '/terms-and-conditions',
  '/cookie-policy',
  '/refund-policy',
  '/shipping-policy',
];

export const PRIVATE_NOINDEX_ROUTES = new Set([
  '/login',
  '/signup',
  '/account',
  '/profile',
  '/checkout',
  '/scan-qr',
  '/status',
  '/error',
  '/error/500',
]);

export const TRACKING_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'ref',
  'igshid',
]);

export function normalizePathname(rawPath) {
  const clean = String(rawPath || '/').split(/[?#]/)[0] || '/';
  const collapsed = clean.replace(/\/{2,}/g, '/');
  const lowered = collapsed.toLowerCase();
  if (lowered.length > 1 && lowered.endsWith('/')) {
    return lowered.slice(0, -1);
  }
  return lowered || '/';
}

export function isAdminPathname(pathname) {
  const norm = normalizePathname(pathname);
  return norm === '/admin' || norm.startsWith('/admin/');
}

export function isPrivatePathname(pathname) {
  const norm = normalizePathname(pathname);
  return PRIVATE_NOINDEX_ROUTES.has(norm) || isAdminPathname(norm);
}

export function isStaticPublicPathname(pathname) {
  return STATIC_PUBLIC_ROUTES.includes(normalizePathname(pathname));
}

export function stripTrackingParams(searchString) {
  const raw = String(searchString || '').replace(/^\?/, '');
  if (!raw) return '';
  const params = new URLSearchParams(raw);
  for (const key of [...params.keys()]) {
    if (TRACKING_QUERY_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith('utm_')) {
      params.delete(key);
    }
  }
  const out = params.toString();
  return out ? `?${out}` : '';
}

export function buildCanonicalUrl(pathname, origin = CANONICAL_ORIGIN) {
  const base = String(origin || CANONICAL_ORIGIN).replace(/\/+$/, '');
  const norm = normalizePathname(pathname);
  return norm === '/' ? `${base}/` : `${base}${norm}`;
}

export function fitTitle(text, maxLen = 60) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const suffix = ' | Medicsys Pharmacy';
  if (clean.endsWith(suffix) && maxLen > suffix.length + 6) {
    const budget = maxLen - suffix.length;
    let head = clean.slice(0, budget).trim();
    if (clean[budget] && !/\s/.test(clean[budget])) {
      head = head.replace(/\s+\S+$/, '').trim();
    }
    head = head.replace(/[\s\-–|:,&]+$/, '').trim();
    return head ? `${head}${suffix}` : clean.slice(0, maxLen).trim();
  }
  const sliced = clean.slice(0, maxLen - 1).replace(/\s+\S+$/, '').replace(/[\s\-–|:,&]+$/, '').trim();
  return `${sliced || clean.slice(0, maxLen - 1).trim()}…`;
}

export function fitDescription(text, maxLen = 155) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trim().replace(/[\s,;:-]+$/, '')}…`;
}

function toAbsoluteUrl(urlOrPath, origin = CANONICAL_ORIGIN) {
  if (!urlOrPath) return `${origin}${DEFAULT_OG_IMAGE_PATH}`;
  if (/^https?:\/\//i.test(urlOrPath)) return urlOrPath;
  return `${origin}${urlOrPath.startsWith('/') ? urlOrPath : `/${urlOrPath}`}`;
}

const STATIC_ROUTE_META = {
  '/': {
    title: 'Medicsys Pharmacy Satanpur | Medicines, Labs & Doctors',
    description:
      'Order genuine medicines, upload prescriptions & book doctors or lab tests in Satanpur, Samastipur. Free pickup or delivery up to 15 km (5 km free).',
    ogType: 'website',
  },
  '/products': {
    title: 'All Pharmacy Products in Samastipur | Medicsys Pharmacy',
    description:
      'Browse verified medicines, OTC items & baby care at Medicsys Pharmacy, Satanpur. Free counter pickup or home delivery within 15 km (first 5 km free).',
    ogType: 'website',
  },
  '/doctor-consultancy': {
    title: 'Doctor Consultancy in Satanpur | Medicsys Pharmacy',
    description:
      'Book clinic or online phone/video doctor consultations at Medicsys Pharmacy, Satanpur, Samastipur. Single-booking slot lock & clinic or online payment.',
    ogType: 'website',
  },
  '/lab-tests': {
    title: 'Diagnostic Lab Tests in Satanpur | Medicsys Pharmacy',
    description:
      'Schedule blood & wellness lab tests at Medicsys Pharmacy in Satanpur, Samastipur. Free lab visit or home pickup up to 15 km (first 5 km free).',
    ogType: 'website',
  },
  '/physiotherapy': {
    title: 'Physiotherapy & Rehab in Satanpur | Medicsys Pharmacy',
    description:
      'Book in-clinic or home physiotherapy sessions at Medicsys Pharmacy in Satanpur, Samastipur. Free clinic visit or home care up to 15 km.',
    ogType: 'website',
  },
  '/vaccination': {
    title: 'Vaccination Services in Satanpur | Medicsys Pharmacy',
    description:
      'Book adult, flu & child vaccination appointments at Medicsys Pharmacy in Satanpur, Samastipur. Free clinic visit or home care up to 15 km.',
    ogType: 'website',
  },
  '/prescription-medicines': {
    title: 'Upload Prescription (Rx) Online | Medicsys Pharmacy',
    description:
      'Upload your doctor prescription for licensed pharmacist review at Medicsys Pharmacy, Satanpur. Free pickup or 15 km delivery (first 5 km free).',
    ogType: 'website',
  },
  '/satanpur-delivery': {
    title: 'Satanpur Delivery & Ordering Summary | Medicsys Pharmacy',
    description:
      'Medicine home delivery within 15 km of Satanpur (first 5 km FREE, then Rs 20/km), free counter pickup everyday 8 AM–10 PM & ordering guide.',
    ogType: 'website',
  },
  '/otc-health-products': {
    title: 'OTC Health Products & Safety Guide | Medicsys Pharmacy',
    description:
      'Pharmacist-reviewed dosing & safety guidelines for OTC fever, pain, cold, and acidity medicines in Satanpur, Samastipur.',
    ogType: 'article',
  },
  '/wellness-nutrition': {
    title: 'Wellness & Nutrition Guidelines | Medicsys Pharmacy',
    description:
      'Evidence-aligned guide on daily vitamins, Vitamin D3, B12, iron timing, and lab checks before supplements from Medicsys Pharmacy.',
    ogType: 'article',
  },
  '/baby-care-products': {
    title: 'Baby Care Products & Safety Guide | Medicsys Pharmacy',
    description:
      'Infant skin hygiene, bottle sterilization, ORS readiness, and pediatric dosing safety curated by Medicsys Pharmacy, Satanpur.',
    ogType: 'article',
  },
  '/personal-care': {
    title: 'Personal Care & Skin Hygiene Guide | Medicsys Pharmacy',
    description:
      'Skin barrier protection, patch testing, and safe topical care tips curated by Medicsys Pharmacy in Satanpur, Samastipur.',
    ogType: 'article',
  },
  '/health-devices': {
    title: 'Home Health Devices Usage Guide | Medicsys Pharmacy',
    description:
      'Accuracy checklists for BP monitors, glucometers, pulse oximeters, thermometers, and nebulizers from Medicsys Pharmacy, Satanpur.',
    ogType: 'article',
  },
  '/health-tips': {
    title: 'Daily Health Tips & Wellness Guides | Medicsys Pharmacy',
    description:
      'Practical nutrition, daily movement, hydration, and stress management health guides curated by Medicsys Pharmacy in Satanpur, Samastipur.',
    ogType: 'website',
  },
  ...Object.fromEntries(
    healthTipsList.map((tip) => [
      tip.href,
      {
        title: `${tip.title} — Health Guide | Medicsys Pharmacy`,
        description: tip.metaDescription || tip.description,
        ogType: 'article',
      },
    ])
  ),
  '/privacy-policy': {
    title: 'Privacy Policy | Medicsys Pharmacy',
    description:
      'Learn how Medicsys Pharmacy protects customer contact, order, and prescription records under strict privacy and security safeguards.',
    ogType: 'website',
  },
  '/terms-and-conditions': {
    title: 'Terms & Conditions | Medicsys Pharmacy',
    description:
      'Review Medicsys Pharmacy terms governing website usage, prescription verification, local Satanpur delivery, and medical disclaimers.',
    ogType: 'website',
  },
  '/cookie-policy': {
    title: 'Cookie Policy & Preferences | Medicsys Pharmacy',
    description:
      'Details on essential browser storage and optional analytics preferences used by Medicsys Pharmacy (medicsyspharmacy.in).',
    ogType: 'website',
  },
  '/refund-policy': {
    title: 'Refund, Return & Cancellation Policy | Medicsys Pharmacy',
    description:
      'Read Medicsys Pharmacy cancellation, damaged/expired item return rules, and Razorpay refund timelines for Satanpur orders and bookings.',
    ogType: 'website',
  },
  '/shipping-policy': {
    title: 'Shipping & Delivery Policy (Satanpur) | Medicsys Pharmacy',
    description:
      'Medicsys Pharmacy delivery rules: free Store Pickup or Satanpur Home Delivery within 15 km (first 5 km free, Rs 20/km after), everyday 8 AM to 10 PM.',
    ogType: 'website',
  },
  '/about': {
    title: 'About Medicsys Pharmacy | Satanpur, Samastipur',
    description:
      'Learn about Medicsys Pharmacy in Satanpur, Samastipur: verified medicines, pharmacist care, doctor clinics & diagnostic lab services 8 AM to 10 PM.',
    ogType: 'website',
  },
  '/contact': {
    title: 'Contact & Directions — Medicsys Pharmacy Satanpur',
    description:
      'Call +91 7254063005 or visit Medicsys Pharmacy at Satanpur Ward No. 01, Chok NH28, Mahadev Asthan, Samastipur 848132. Open daily 8 AM–10 PM.',
    ogType: 'website',
  },
  '/editorial-policy': {
    title: 'Editorial & Medical Review Policy | Medicsys Pharmacy',
    description:
      'Learn how Medicsys Pharmacy researches, updates, cites CDSCO/MoHFW/ICMR/WHO health guides, and enforces safe Schedule H prescription standards.',
    ogType: 'website',
  },
  '/login': {
    title: 'Sign In — Medicsys Pharmacy',
    description: 'Sign in to your Medicsys Pharmacy customer account.',
    robots: 'noindex, nofollow',
  },
  '/signup': {
    title: 'Create Account — Medicsys Pharmacy',
    description: 'Create your Medicsys Pharmacy customer account.',
    robots: 'noindex, nofollow',
  },
  '/account': {
    title: 'Account Settings — Medicsys Pharmacy',
    description: 'Manage your Medicsys Pharmacy profile, saved Satanpur address, and prescriptions.',
    robots: 'noindex, nofollow',
  },
  '/profile': {
    title: 'Account Settings — Medicsys Pharmacy',
    description: 'Manage your Medicsys Pharmacy profile, saved Satanpur address, and prescriptions.',
    robots: 'noindex, nofollow',
  },
  '/checkout': {
    title: 'Checkout — Medicsys Pharmacy',
    description: 'Complete your Medicsys Pharmacy order for Store Pickup or Satanpur Home Delivery.',
    robots: 'noindex, nofollow',
  },
  '/scan-qr': {
    title: 'Delivery & QR Verification Desk — Medicsys Pharmacy',
    description: 'Authorized staff QR verification desk for Medicsys Pharmacy.',
    robots: 'noindex, nofollow, noarchive',
  },
  '/status': {
    title: 'Platform Status & Feature Health — Medicsys Pharmacy',
    description: 'Live non-destructive system status and feature health diagnostics for Medicsys Pharmacy.',
    robots: 'noindex, nofollow, noarchive',
  },
  '/error': {
    title: 'System Notice — Medicsys Pharmacy',
    description: 'System status notice for Medicsys Pharmacy.',
    robots: 'noindex, nofollow',
  },
  '/error/500': {
    title: 'System Notice — Medicsys Pharmacy',
    description: 'System status notice for Medicsys Pharmacy.',
    robots: 'noindex, nofollow',
  },
};

export function getRouteMeta({
  pathname = '/',
  category = null,
  product = null,
  categories = [],
  products = [],
  doctors = [],
  labTests = [],
  physiotherapyServices = [],
  vaccinationServices = [],
  statusCode = 200,
  origin = CANONICAL_ORIGIN,
} = {}) {
  const normPath = normalizePathname(pathname);
  const canonicalOrigin = CANONICAL_ORIGIN;
  const organizationEntity = buildOrganizationNode(canonicalOrigin);
  const pharmacyEntity = buildPharmacyNode(canonicalOrigin);
  const websiteEntity = buildWebSiteNode(canonicalOrigin);
  const buildUrl = (p) => buildCanonicalUrl(p, canonicalOrigin);

  if (statusCode === 404 || statusCode === 410) {
    const isGone = statusCode === 410;
    return {
      title: isGone
        ? 'Item Discontinued | Medicsys Pharmacy'
        : 'Page Not Found (404) | Medicsys Pharmacy',
      description: isGone
        ? 'This medicine or healthcare category is no longer active at Medicsys Pharmacy. Browse active pharmacy categories and services.'
        : 'The requested page could not be found on Medicsys Pharmacy. Browse medicines, lab tests, doctor consultations, and guides.',
      canonical: buildCanonicalUrl(normPath, canonicalOrigin),
      robots: 'noindex, nofollow',
      ogType: 'website',
      ogImage: toAbsoluteUrl(DEFAULT_OG_IMAGE_PATH, canonicalOrigin),
      ogLocale: 'en_IN',
      twitterCard: 'summary_large_image',
      jsonLd: null,
    };
  }

  if (isAdminPathname(normPath)) {
    return {
      title: normPath === '/admin/login' ? 'Admin Sign In — Medicsys Pharmacy' : 'Admin Console — Medicsys Pharmacy',
      description: 'Restricted Medicsys Pharmacy administration portal.',
      canonical: buildCanonicalUrl(normPath, canonicalOrigin),
      robots: 'noindex, nofollow, noarchive',
      ogType: 'website',
      ogImage: toAbsoluteUrl(DEFAULT_OG_IMAGE_PATH, canonicalOrigin),
      ogLocale: 'en_IN',
      twitterCard: 'summary',
      jsonLd: null,
    };
  }

  if (normPath.startsWith('/category/')) {
    const slug = safeDecodeSlug(normPath.slice('/category/'.length));
    const catName = category?.name || category?.title || slug.replace(/-/g, ' ');
    const catCandidates = [
      `${catName} Online in Samastipur | Medicsys Pharmacy`,
      `${catName} | Medicsys Pharmacy`,
    ];
    const title = fitTitle(
      catCandidates.find((c) => c.length <= 60) || catCandidates[catCandidates.length - 1]
    );
    const description = fitDescription(
      category?.description ||
        category?.subtitle ||
        `Order ${catName} from Medicsys Pharmacy in Satanpur, Samastipur. Free store pickup or home delivery within 5 km at Rs 20/km.`
    );
    const canonical = buildCanonicalUrl(`/category/${encodeURIComponent(category?.slug || slug)}`, canonicalOrigin);
    const image = toAbsoluteUrl(category?.imageUrl || DEFAULT_OG_IMAGE_PATH, canonicalOrigin);

    return {
      title,
      description,
      canonical,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: image,
      ogLocale: 'en_IN',
      twitterCard: 'summary_large_image',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          organizationEntity,
          pharmacyEntity,
          websiteEntity,
          ...buildCollectionSchemaNodes({
            origin: canonicalOrigin,
            canonical,
            title,
            description,
            products,
            activeCategory: category || { slug },
          }),
          buildBreadcrumbNode(
            [
              { name: 'Home', path: '/' },
              { name: 'Products', path: '/products' },
              { name: catName, path: `/category/${encodeURIComponent(category?.slug || slug)}` },
            ],
            canonical,
            buildUrl
          ),
        ],
      },
    };
  }

  if (normPath.startsWith('/product/')) {
    const slug = safeDecodeSlug(normPath.slice('/product/'.length));
    const prodName = product?.name || slug.replace(/-/g, ' ');
    const packPart = product?.packSize ? ` ${product.packSize}` : '';
    const isRx = Boolean(product?.requiresPrescription);
    const subLabel = isRx ? 'Price & Info' : 'Price & Uses';
    const prodCandidates = [
      `${prodName}${packPart} – ${subLabel} | Medicsys Pharmacy`,
      `${prodName} – ${subLabel} | Medicsys Pharmacy`,
      `${prodName}${packPart} | Medicsys Pharmacy`,
      `${prodName} | Medicsys Pharmacy`,
    ];
    const title = fitTitle(
      prodCandidates.find((c) => c.length <= 60) || prodCandidates[prodCandidates.length - 1]
    );
    const priceSnippet = product?.price ? ` ₹${Number(product.price).toFixed(0)}.` : '';
    const rxSnippet = isRx
      ? ' Valid prescription required before dispensing.'
      : '';
    const description = fitDescription(
      product?.description ||
        `${prodName}${packPart ? ` (${product.packSize})` : ''} at Medicsys Pharmacy, Satanpur, Samastipur.${priceSnippet}${rxSnippet} Pickup free or ₹20/km delivery.`
    );
    const canonical = buildCanonicalUrl(`/product/${encodeURIComponent(product?.slug || slug)}`, canonicalOrigin);
    const image = toAbsoluteUrl(product?.imageUrl || DEFAULT_OG_IMAGE_PATH, canonicalOrigin);
    const isDefaultOg = !product?.imageUrl;

    const productSchema = buildProductSchemaNode({
      origin: canonicalOrigin,
      canonical,
      product: product ? { ...product, name: prodName } : null,
      description,
      image,
    });

    const breadcrumbs = [
      { name: 'Home', path: '/' },
      ...(product?.categorySlug
        ? [
            {
              name: product.categoryName || 'Category',
              path: `/category/${encodeURIComponent(product.categorySlug)}`,
            },
          ]
        : [{ name: 'Products', path: '/products' }]),
      { name: prodName, path: `/product/${encodeURIComponent(product?.slug || slug)}` },
    ];

    return {
      title,
      description,
      canonical,
      robots: 'index, follow',
      ogType: 'product',
      ogImage: image,
      ogImageAlt: title,
      ...(isDefaultOg
        ? { ogImageWidth: DEFAULT_OG_IMAGE_WIDTH, ogImageHeight: DEFAULT_OG_IMAGE_HEIGHT }
        : {}),
      ogLocale: 'en_IN',
      twitterCard: 'summary_large_image',
      preloadHero: false,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          organizationEntity,
          pharmacyEntity,
          websiteEntity,
          ...(productSchema ? [productSchema] : []),
          buildBreadcrumbNode(breadcrumbs, canonical, buildUrl),
        ],
      },
    };
  }

  const staticEntry = STATIC_ROUTE_META[normPath];
  if (staticEntry) {
    const canonical = buildCanonicalUrl(normPath, canonicalOrigin);
    const isPrivate = isPrivatePathname(normPath);
    const guide = SERVICE_GUIDES[normPath];
    const policy = POLICY_PAGES[normPath];
    const healthTip = healthTipsList.find((tip) => tip.href === normPath) || null;

    const breadcrumbItems =
      normPath === '/'
        ? null
        : healthTip
          ? [
              { name: 'Home', path: '/' },
              { name: 'Health Tips', path: '/health-tips' },
              { name: healthTip.title, path: normPath },
            ]
          : [
              { name: 'Home', path: '/' },
              {
                name:
                  guide
                    ? `${guide.titleLead} ${guide.titleAccent}`
                    : policy
                      ? `${policy.titleLead} ${policy.titleAccent}`
                      : normPath === '/health-tips'
                        ? 'Health Tips'
                        : staticEntry.title.split('|')[0].split('—')[0].trim(),
                path: normPath,
              },
            ];

    let graph = null;
    if (!isPrivate) {
      const nodes = [organizationEntity, pharmacyEntity, websiteEntity];
      const serviceNodes = buildServiceNodes(canonicalOrigin);

      if (normPath === '/') {
        nodes.push(
          {
            '@type': 'WebPage',
            '@id': `${canonical}#webpage`,
            url: canonical,
            name: staticEntry.title,
            description: staticEntry.description,
            inLanguage: 'en-IN',
            mainEntity: { '@id': `${canonicalOrigin}/#pharmacy` },
            isPartOf: { '@id': `${canonicalOrigin}/#website` },
          },
          buildFaqPageNode(canonical),
          ...serviceNodes
        );
      } else if (normPath === '/products') {
        nodes.push(
          ...buildCollectionSchemaNodes({
            origin: canonicalOrigin,
            canonical,
            title: staticEntry.title,
            description: staticEntry.description,
            categories,
            products,
          })
        );
      } else if (normPath === '/doctor-consultancy') {
        nodes.push(
          buildMedicalWebPageNode({
            origin: canonicalOrigin,
            canonical,
            title: staticEntry.title,
            description: staticEntry.description,
            isMedicalArticle: false,
          }),
          ...buildDoctorClinicSchemaNodes({
            origin: canonicalOrigin,
            canonical,
            doctors,
          }),
          serviceNodes[2]
        );
      } else if (normPath === '/lab-tests') {
        nodes.push(
          buildMedicalWebPageNode({
            origin: canonicalOrigin,
            canonical,
            title: staticEntry.title,
            description: staticEntry.description,
            isMedicalArticle: false,
          }),
          ...buildLabTestsSchemaNodes({
            origin: canonicalOrigin,
            canonical,
            labTests,
          })
        );
      } else if (normPath === '/physiotherapy') {
        nodes.push(
          buildMedicalWebPageNode({
            origin: canonicalOrigin,
            canonical,
            title: staticEntry.title,
            description: staticEntry.description,
            isMedicalArticle: false,
          }),
          ...buildPhysiotherapySchemaNodes({
            origin: canonicalOrigin,
            canonical,
            physiotherapyServices,
          })
        );
      } else if (normPath === '/vaccination') {
        nodes.push(
          buildMedicalWebPageNode({
            origin: canonicalOrigin,
            canonical,
            title: staticEntry.title,
            description: staticEntry.description,
            isMedicalArticle: false,
          }),
          ...buildVaccinationSchemaNodes({
            origin: canonicalOrigin,
            canonical,
            vaccinationServices,
          })
        );
      } else if (normPath === '/prescription-medicines') {
        nodes.push(
          buildMedicalWebPageNode({
            origin: canonicalOrigin,
            canonical,
            title: staticEntry.title,
            description: staticEntry.description,
            isMedicalArticle: false,
          }),
          serviceNodes[1]
        );
      } else if (normPath === '/satanpur-delivery') {
        nodes.push(
          buildMedicalWebPageNode({
            origin: canonicalOrigin,
            canonical,
            title: staticEntry.title,
            description: staticEntry.description,
            isMedicalArticle: false,
          }),
          serviceNodes[0]
        );
      } else if (healthTip) {
        nodes.push(
          ...buildHealthTipSchemaNodes({
            origin: canonicalOrigin,
            canonical,
            title: staticEntry.title,
            description: staticEntry.description,
            tip: healthTip,
          })
        );
      } else if (normPath === '/health-tips') {
        const listItems = healthTipsList.map((t, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: t.title,
          url: `${canonicalOrigin}${t.href}`,
        }));
        nodes.push(
          {
            '@type': 'CollectionPage',
            '@id': `${canonical}#collection`,
            url: canonical,
            name: staticEntry.title,
            description: staticEntry.description,
            inLanguage: 'en-IN',
            isPartOf: { '@id': `${canonicalOrigin}/#website` },
            mainEntity: { '@id': `${canonical}#itemlist` },
          },
          {
            '@type': 'ItemList',
            '@id': `${canonical}#itemlist`,
            numberOfItems: listItems.length,
            itemListElement: listItems,
          }
        );
      } else if (guide) {
        nodes.push(
          buildMedicalWebPageNode({
            origin: canonicalOrigin,
            canonical,
            title: staticEntry.title,
            description: staticEntry.description,
            isMedicalArticle: true,
          })
        );
      } else if (normPath === '/about' || normPath === '/contact') {
        nodes.push({
          '@type': normPath === '/about' ? 'AboutPage' : 'ContactPage',
          '@id': `${canonical}#webpage`,
          url: canonical,
          name: staticEntry.title,
          description: staticEntry.description,
          inLanguage: 'en-IN',
          mainEntity: { '@id': `${canonicalOrigin}/#pharmacy` },
          isPartOf: { '@id': `${canonicalOrigin}/#website` },
        });
      } else if (normPath === '/editorial-policy') {
        nodes.push(
          buildMedicalWebPageNode({
            origin: canonicalOrigin,
            canonical,
            title: staticEntry.title,
            description: staticEntry.description,
            isMedicalArticle: false,
            citations: [
              { '@type': 'CreativeWork', name: 'CDSCO India', url: 'https://cdsco.gov.in/' },
              { '@type': 'CreativeWork', name: 'MoHFW India', url: 'https://www.mohfw.gov.in/' },
              { '@type': 'CreativeWork', name: 'ICMR India', url: 'https://www.icmr.gov.in/' },
              { '@type': 'CreativeWork', name: 'World Health Organization', url: 'https://www.who.int/' },
            ],
          })
        );
      } else {
        nodes.push({
          '@type': 'WebPage',
          '@id': `${canonical}#webpage`,
          url: canonical,
          name: staticEntry.title,
          description: staticEntry.description,
          inLanguage: 'en-IN',
          isPartOf: { '@id': `${canonicalOrigin}/#website` },
        });
      }

      if (breadcrumbItems) {
        nodes.push(buildBreadcrumbNode(breadcrumbItems, canonical, buildUrl));
      }

      graph = {
        '@context': 'https://schema.org',
        '@graph': nodes,
      };
    }

    return {
      title: fitTitle(staticEntry.title, 60),
      description: fitDescription(staticEntry.description, 155),
      canonical,
      robots: staticEntry.robots || 'index, follow',
      ogType: staticEntry.ogType || 'website',
      ogImage: toAbsoluteUrl(DEFAULT_OG_IMAGE_PATH, canonicalOrigin),
      ogImageWidth: DEFAULT_OG_IMAGE_WIDTH,
      ogImageHeight: DEFAULT_OG_IMAGE_HEIGHT,
      ogImageAlt: fitTitle(staticEntry.title, 60),
      ogLocale: 'en_IN',
      twitterCard: 'summary_large_image',
      preloadHero: normPath === '/',
      jsonLd: graph,
    };
  }

  return {
    title: 'Page Not Found (404) | Medicsys Pharmacy',
    description:
      'The requested page could not be found on Medicsys Pharmacy. Explore medicines, lab tests, doctor consultations, and pharmacy services.',
    canonical: buildCanonicalUrl(normPath, canonicalOrigin),
    robots: 'noindex, nofollow',
    ogType: 'website',
    ogImage: toAbsoluteUrl(DEFAULT_OG_IMAGE_PATH, canonicalOrigin),
    ogLocale: 'en_IN',
    twitterCard: 'summary_large_image',
    jsonLd: null,
  };
}
