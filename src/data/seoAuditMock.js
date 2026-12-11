/**
 * Frontend-only Mock Pharmacy SEO Audit Generator & URL Validator.
 * Produces deterministic, domain-seeded SEO preview metrics and a mock ₹20 full report.
 */

export const SEO_REPORT_PRICE_INR = 20;

export const MOCK_RAZORPAY_METHODS = [
  {
    id: 'upi',
    label: 'UPI (GPay / PhonePe / Paytm)',
    subtitle: 'Instant simulated UPI approval for ₹20',
  },
  {
    id: 'card',
    label: 'Debit / Credit Card',
    subtitle: 'Simulated Visa, Mastercard or RuPay test payment',
  },
  {
    id: 'netbanking',
    label: 'Netbanking',
    subtitle: 'Simulated Indian bank checkout confirmation',
  },
];

export const SEO_AUDIT_PILLARS = [
  {
    id: 'local',
    title: 'Local Pharmacy & Maps Visibility',
    description: 'City & pin-code relevance, store timings, and local search pack signals.',
  },
  {
    id: 'onpage',
    title: 'Medicine & Category On-Page SEO',
    description: 'Title tags, H1 clarity, and duplicate medicine page meta descriptions.',
  },
  {
    id: 'schema',
    title: 'Pharmacy Structured Schema',
    description: 'Pharmacy, LocalBusiness, Product, and MedicalWebPage JSON-LD readiness.',
  },
  {
    id: 'technical',
    title: 'Mobile Speed, HTTPS & Indexing',
    description: 'Core Web Vitals, canonical tags, robots.txt, and XML sitemap hygiene.',
  },
];

function hashDomain(domain) {
  let hash = 2166136261;
  for (let i = 0; i < domain.length; i += 1) {
    hash ^= domain.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function boundedScore(seed, salt, min, max) {
  const val = hashDomain(`${seed}:${salt}`);
  return min + (val % (max - min + 1));
}

export function normalizeAndValidatePharmacyUrl(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Please enter your pharmacy website URL (for example, https://yourpharmacy.in).',
    };
  }
  if (/\s/.test(trimmed)) {
    return {
      ok: false,
      error: 'Please enter a valid website URL without spaces.',
    };
  }

  const hasExplicitScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
  if (hasExplicitScheme && !/^https?:\/\//i.test(trimmed)) {
    return {
      ok: false,
      error: 'Only http:// and https:// pharmacy website URLs are supported.',
    };
  }

  const candidate = hasExplicitScheme ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname || !hostname.includes('.') || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(hostname)) {
      return {
        ok: false,
        error: 'Enter a complete domain name such as https://yourpharmacy.in.',
      };
    }

    const cleanDomain = hostname.replace(/^www\./i, '');
    const normalizedPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    return {
      ok: true,
      normalizedUrl: `${parsed.protocol}//${hostname}${normalizedPath}`,
      domain: cleanDomain,
    };
  } catch {
    return {
      ok: false,
      error: 'That does not look like a valid pharmacy URL. Try https://yourpharmacy.in.',
    };
  }
}

export function generateMockSeoAudit(normalizedUrl, domain) {
  const technical = boundedScore(domain, 'tech', 58, 86);
  const localSeo = boundedScore(domain, 'local', 44, 80);
  const onPageSchema = boundedScore(domain, 'schema', 38, 76);
  const mobileSpeed = boundedScore(domain, 'speed', 52, 88);
  const overallScore = Math.round(
    technical * 0.25 + localSeo * 0.3 + onPageSchema * 0.25 + mobileSpeed * 0.2
  );

  const scoreBand =
    overallScore >= 75
      ? 'Good Foundation'
      : overallScore >= 60
        ? 'Room to Grow'
        : 'High Visibility Opportunity';

  return {
    normalizedUrl,
    domain,
    auditedAt: new Date().toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }),
    overallScore,
    scoreBand,
    metrics: [
      { id: 'local', label: 'Local Pharmacy SEO', score: localSeo },
      { id: 'onpage', label: 'On-Page & Schema', score: onPageSchema },
      { id: 'technical', label: 'Technical & Indexing', score: technical },
      { id: 'speed', label: 'Mobile Speed & Vitals', score: mobileSpeed },
    ],
    previewFindings: [
      {
        severity: 'High Impact',
        text: `Missing Pharmacy & LocalBusiness JSON-LD schema on ${domain}, limiting Google Maps and "pharmacy near me" visibility.`,
      },
      {
        severity: 'Quick Win',
        text: `Several medicine & category pages on ${domain} share generic titles or truncated meta descriptions under 110 characters.`,
      },
    ],
    actionItems: [
      {
        priority: 'High',
        title: 'Add Pharmacy & LocalBusiness Schema Markup',
        detail: `Publish structured JSON-LD on ${domain} with store address, opening hours, emergency contact, and service radius so Google highlights your pharmacy in local packs.`,
      },
      {
        priority: 'High',
        title: 'Optimize Medicine & Category Title Tags',
        detail: `Rewrite duplicate category titles on ${domain} to include intent keywords (e.g., "Prescription Medicines & OTC Essentials | ${domain}") within 52–60 characters.`,
      },
      {
        priority: 'High',
        title: 'Strengthen Local Store & City Landing Copy',
        detail: `Add dedicated neighborhood coverage cues, landmark directions, and prescription upload CTAs so local patients find ${domain} ahead of generic aggregators.`,
      },
      {
        priority: 'Medium',
        title: 'Add Product & Pharmacist Trust Metadata',
        detail: `Include pack size, dosage form, pharmacist verification notes, and Product schema on key health essentials for rich search snippets.`,
      },
      {
        priority: 'Medium',
        title: 'Improve Mobile Core Web Vitals (LCP & CLS)',
        detail: `Preload the main hero visual, serve compressed WebP/SVG assets, and set explicit image dimensions on ${domain} for faster 4G mobile loads.`,
      },
      {
        priority: 'Quick Win',
        title: 'Clean Sitemap & Crawl Directives',
        detail: `Ensure robots.txt keeps cart, checkout, and admin URLs private while submitting an updated sitemap.xml of public medicine guides and categories.`,
      },
    ],
    keywordIdeas: [
      `medical store near me (${domain})`,
      '24x7 pharmacy home delivery',
      'upload doctor prescription online',
      'genuine OTC medicines & health devices',
    ],
  };
}

export function formatSeoAuditReportText(audit, receipt) {
  const lines = [
    '====================================================',
    'MEDICSYS PHARMACY — SEO VISIBILITY AUDIT REPORT (MOCK)',
    '====================================================',
    `Website Audited : ${audit.normalizedUrl}`,
    `Domain          : ${audit.domain}`,
    `Audited On      : ${audit.auditedAt}`,
    `Overall Score   : ${audit.overallScore} / 100 (${audit.scoreBand})`,
    `Payment Status  : Paid ₹${SEO_REPORT_PRICE_INR}.00 INR via Razorpay (Mock)`,
    `Payment Method  : ${receipt.methodLabel}`,
    `Receipt Ref     : ${receipt.paymentId}`,
    '',
    '--- PILLAR SCORES ---',
    ...audit.metrics.map((m) => `- ${m.label}: ${m.score}/100`),
    '',
    '--- PRIORITIZED SEO ACTION PLAN ---',
    ...audit.actionItems.map(
      (item, idx) => `${idx + 1}. [${item.priority}] ${item.title}\n   ${item.detail}`
    ),
    '',
    '--- RECOMMENDED PHARMACY KEYWORDS ---',
    ...audit.keywordIdeas.map((kw) => `- ${kw}`),
    '',
    'Generated by Medicsys Pharmacy SEO Visibility Tool (Demo Mode).',
  ];
  return lines.join('\n');
}
