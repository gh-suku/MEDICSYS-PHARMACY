import { DELIVERY_CONFIG } from '../data/catalogDefaults.js';
import { companyInfo } from '../data/siteData.js';
import { POLICY_PAGES } from '../data/policiesData.js';
import { SERVICE_GUIDES } from '../data/serviceGuidesData.js';

export const CANONICAL_ORIGIN = 'https://medicsyspharmacy.in';
export const DEFAULT_OG_IMAGE_PATH = '/images/medicsys-logo.svg';

export const STATIC_PUBLIC_ROUTES = [
  '/',
  '/products',
  '/doctor-consultancy',
  '/lab-tests',
  '/prescription-medicines',
  '/otc-health-products',
  '/wellness-nutrition',
  '/baby-care-products',
  '/personal-care',
  '/health-devices',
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
  if (clean.endsWith(suffix) && maxLen > suffix.length + 8) {
    const head = clean.slice(0, maxLen - suffix.length).trim().replace(/[\s\-–|:,]+$/, '');
    return `${head}${suffix}`;
  }
  return `${clean.slice(0, maxLen - 1).trim()}…`;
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
      'Order genuine medicines, upload prescriptions, book doctor consultations & lab tests in Satanpur, Samastipur. Free store pickup or Rs 20/km delivery within 5 km.',
    ogType: 'website',
  },
  '/products': {
    title: 'All Pharmacy Products in Samastipur | Medicsys Pharmacy',
    description:
      'Browse genuine medicines, OTC healthcare, nutrition & baby care products at Medicsys Pharmacy, Satanpur. Free counter pickup or home delivery up to 5 km.',
    ogType: 'website',
  },
  '/doctor-consultancy': {
    title: 'Doctor Consultancy in Satanpur | Medicsys Pharmacy',
    description:
      'Book clinic or online phone/video consultations with qualified doctors at Medicsys Pharmacy, Satanpur, Samastipur. Instant slot lock & online or clinic pay.',
    ogType: 'website',
  },
  '/lab-tests': {
    title: 'Diagnostic Lab Tests in Satanpur | Medicsys Pharmacy',
    description:
      'Book CBC, blood & wellness diagnostic lab tests in Satanpur, Samastipur. Walk-in lab visit free or home sample collection within 5 km at Rs 20/km.',
    ogType: 'website',
  },
  '/prescription-medicines': {
    title: 'Upload Prescription (Rx) Online | Medicsys Pharmacy',
    description:
      'Upload your doctor prescription photo for licensed pharmacist verification at Medicsys Pharmacy, Satanpur. Choose free store pickup or 5 km home delivery.',
    ogType: 'website',
  },
  '/otc-health-products': {
    title: 'OTC Health Products & Safety Guide | Medicsys Pharmacy',
    description:
      'Pharmacist-reviewed safety guidelines for OTC fever, pain, cold, and acidity medicines in Satanpur, Samastipur. Dosing checks and red-flag symptoms.',
    ogType: 'article',
  },
  '/wellness-nutrition': {
    title: 'Wellness & Nutrition Guidelines | Medicsys Pharmacy',
    description:
      'Evidence-aligned guide on daily vitamins, Vitamin D3, B12, iron timing, and lab testing before supplements from Medicsys Pharmacy, Samastipur.',
    ogType: 'article',
  },
  '/baby-care-products': {
    title: 'Baby Care Products & Safety Guide | Medicsys Pharmacy',
    description:
      'Infant & toddler skin hygiene, bottle sterilization, ORS readiness, and pediatric dosing safety rules curated by Medicsys Pharmacy, Satanpur.',
    ogType: 'article',
  },
  '/personal-care': {
    title: 'Personal Care & Skin Hygiene Guide | Medicsys Pharmacy',
    description:
      'Skin barrier protection, patch testing, and avoiding unprescribed steroid creams—curated hygiene guidelines from Medicsys Pharmacy, Samastipur.',
    ogType: 'article',
  },
  '/health-devices': {
    title: 'Home Health Devices Usage Guide | Medicsys Pharmacy',
    description:
      'Step-by-step accuracy tips for BP monitors, glucometers, pulse oximeters, thermometers, and nebulizers by Medicsys Pharmacy, Satanpur.',
    ogType: 'article',
  },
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
      'Medicsys Pharmacy delivery rules: free Store Pickup at Satanpur or Home Delivery within 5 km of Satanpur at Rs 20/km, everyday 8 AM to 10 PM.',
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

function buildBasePharmacyJsonLd(origin = CANONICAL_ORIGIN) {
  return {
    '@type': 'Pharmacy',
    '@id': `${origin}/#pharmacy`,
    name: companyInfo.brandName,
    url: `${origin}/`,
    logo: `${origin}/images/medicsys-logo.svg`,
    image: `${origin}/images/medicsys-logo.svg`,
    telephone: '+91-7254063005',
    email: companyInfo.supportEmail,
    priceRange: '₹',
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Satanpur - Salempur Rd, Ward 01',
      addressLocality: 'Satanpur, Samastipur',
      addressRegion: 'Bihar',
      postalCode: '848132',
      addressCountry: 'IN',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: 25.75212200900229,
      longitude: 85.7757575746452,
    },
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: [
          'Monday',
          'Tuesday',
          'Wednesday',
          'Thursday',
          'Friday',
          'Saturday',
          'Sunday',
        ],
        opens: '08:00',
        closes: '22:00',
      },
    ],
    areaServed: {
      '@type': 'AdministrativeArea',
      name: `${DELIVERY_CONFIG.allowedVillage}, Samastipur, Bihar`,
    },
  };
}

function buildBreadcrumbJsonLd(items, origin = CANONICAL_ORIGIN) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.path ? buildCanonicalUrl(item.path, origin) : undefined,
    })),
  };
}

export function getRouteMeta({
  pathname = '/',
  category = null,
  product = null,
  statusCode = 200,
  origin = CANONICAL_ORIGIN,
} = {}) {
  const normPath = normalizePathname(pathname);
  const canonicalOrigin = CANONICAL_ORIGIN;
  const pharmacyEntity = buildBasePharmacyJsonLd(canonicalOrigin);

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
    const slug = decodeURIComponent(normPath.slice('/category/'.length));
    const catName = category?.name || category?.title || slug.replace(/-/g, ' ');
    const title = fitTitle(`${catName} Online in Samastipur | Medicsys Pharmacy`);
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
          pharmacyEntity,
          {
            '@type': 'CollectionPage',
            '@id': `${canonical}#collection`,
            url: canonical,
            name: title,
            description,
            isPartOf: { '@id': `${canonicalOrigin}/#website` },
          },
          buildBreadcrumbJsonLd(
            [
              { name: 'Home', path: '/' },
              { name: 'Products', path: '/products' },
              { name: catName, path: `/category/${encodeURIComponent(category?.slug || slug)}` },
            ],
            canonicalOrigin
          ),
        ],
      },
    };
  }

  if (normPath.startsWith('/product/')) {
    const slug = decodeURIComponent(normPath.slice('/product/'.length));
    const prodName = product?.name || slug.replace(/-/g, ' ');
    const packPart = product?.packSize ? ` ${product.packSize}` : '';
    const title = fitTitle(`${prodName}${packPart} – Price & Uses | Medicsys Pharmacy`);
    const priceSnippet =
      product?.price && !product?.requiresPrescription
        ? ` Rs ${Number(product.price).toFixed(0)}.`
        : '';
    const rxSnippet = product?.requiresPrescription
      ? ' Valid prescription required before dispensing.'
      : '';
    const description = fitDescription(
      product?.description ||
        `${prodName}${packPart ? ` (${product.packSize})` : ''} at Medicsys Pharmacy, Satanpur, Samastipur.${priceSnippet}${rxSnippet} Pickup free or Rs 20/km delivery.`
    );
    const canonical = buildCanonicalUrl(`/product/${encodeURIComponent(product?.slug || slug)}`, canonicalOrigin);
    const image = toAbsoluteUrl(product?.imageUrl || DEFAULT_OG_IMAGE_PATH, canonicalOrigin);

    const productSchema = product
      ? {
          '@type': 'Product',
          '@id': `${canonical}#product`,
          name: prodName,
          description,
          image,
          sku: product.sku || product.id,
          brand: {
            '@type': 'Brand',
            name: product.brand || companyInfo.brandName,
          },
          ...(!product.requiresPrescription
            ? {
                offers: {
                  '@type': 'Offer',
                  url: canonical,
                  priceCurrency: 'INR',
                  price: Number(product.price || 0).toFixed(2),
                  availability:
                    Number(product.stockCount ?? 0) > 0
                      ? 'https://schema.org/InStock'
                      : 'https://schema.org/OutOfStock',
                  itemCondition: 'https://schema.org/NewCondition',
                  seller: { '@id': `${canonicalOrigin}/#pharmacy` },
                },
              }
            : {}),
        }
      : null;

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
      ogLocale: 'en_IN',
      twitterCard: 'summary_large_image',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          pharmacyEntity,
          ...(productSchema ? [productSchema] : []),
          buildBreadcrumbJsonLd(breadcrumbs, canonicalOrigin),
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

    const breadcrumbItems =
      normPath === '/'
        ? null
        : [
            { name: 'Home', path: '/' },
            {
              name:
                guide
                  ? `${guide.titleLead} ${guide.titleAccent}`
                  : policy
                    ? `${policy.titleLead} ${policy.titleAccent}`
                    : staticEntry.title.split('|')[0].split('—')[0].trim(),
              path: normPath,
            },
          ];

    const graph = isPrivate
      ? null
      : {
          '@context': 'https://schema.org',
          '@graph': [
            pharmacyEntity,
            {
              '@type': 'WebSite',
              '@id': `${canonicalOrigin}/#website`,
              url: `${canonicalOrigin}/`,
              name: companyInfo.brandName,
              publisher: { '@id': `${canonicalOrigin}/#pharmacy` },
            },
            {
              '@type': guide ? 'MedicalWebPage' : 'WebPage',
              '@id': `${canonical}#webpage`,
              url: canonical,
              name: staticEntry.title,
              description: staticEntry.description,
              isPartOf: { '@id': `${canonicalOrigin}/#website` },
            },
            ...(breadcrumbItems ? [buildBreadcrumbJsonLd(breadcrumbItems, canonicalOrigin)] : []),
          ],
        };

    return {
      title: fitTitle(staticEntry.title, 60),
      description: fitDescription(staticEntry.description, 155),
      canonical,
      robots: staticEntry.robots || 'index, follow',
      ogType: staticEntry.ogType || 'website',
      ogImage: toAbsoluteUrl(DEFAULT_OG_IMAGE_PATH, canonicalOrigin),
      ogLocale: 'en_IN',
      twitterCard: 'summary_large_image',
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
