/**
 * Single-Source GEO Markdown & LLM Context Generators (`/llms.txt`, `/llms-full.txt`, and `*.md`).
 * Built from `siteData.js`, `catalogDefaults.js`, `serviceGuidesData.js`, and `policiesData.js`
 * so HTML pages, JSON-LD schema, and LLM Markdown never drift.
 */

import { DELIVERY_CONFIG } from '../../src/data/catalogDefaults.js';
import { POLICY_PAGES } from '../../src/data/policiesData.js';
import { SERVICE_GUIDES } from '../../src/data/serviceGuidesData.js';
import {
  companyInfo,
  expandedFaqItems,
  faqTopics,
  healthTipsList,
  pharmacyServices,
} from '../../src/data/siteData.js';
import { CANONICAL_ORIGIN, normalizePathname } from '../../src/seo/routeMeta.js';
import { EDITORIAL_LAST_UPDATED } from '../../src/seo/structuredData.js';

function cleanBase(origin = CANONICAL_ORIGIN) {
  return String(origin || CANONICAL_ORIGIN).replace(/\/+$/, '');
}

/**
 * Generates concise `/llms.txt` following the llmstxt.org convention.
 */
export function buildLlmsTxt({ categories = [], products = [], origin = CANONICAL_ORIGIN } = {}) {
  const base = cleanBase(origin);
  const activeCats = (Array.isArray(categories) ? categories : []).filter(
    (c) => c && c.slug && c.isActive !== false && c.is_active !== false
  );
  const activeProds = (Array.isArray(products) ? products : []).filter(
    (p) => p && p.slug && p.isActive !== false && p.is_active !== false
  );

  const lines = [
    `# ${companyInfo.brandName}`,
    '',
    `> Community pharmacy and diagnostic healthcare center at ${companyInfo.address}. Offers genuine medicines, licensed pharmacist prescription (Rx) verification, in-clinic & online doctor consultations, and diagnostic lab tests with free counter pickup or Satanpur home delivery within ${DELIVERY_CONFIG.maxDistanceKm} km (first ${DELIVERY_CONFIG.freeDistanceKm} km FREE, then INR ${DELIVERY_CONFIG.ratePerKmInr}/km).`,
    '',
    `Last updated: ${EDITORIAL_LAST_UPDATED}`,
    `- Phone & WhatsApp: ${companyInfo.phone}`,
    `- Store Hours: ${companyInfo.openingHours} (Support Desk: ${companyInfo.supportHours})`,
    `- Canonical Site: ${base}/`,
    `- Full Context Document: [llms-full.txt](${base}/llms-full.txt)`,
    '',
    '## Core Pharmacy & Clinical Services',
    `- [Medicines & Categories](${base}/products): Browse active pharmacy medicines and health categories.`,
    `- [Upload Prescription (Rx)](${base}/prescription-medicines): Submit doctor prescriptions for pharmacist review.`,
    `- [Satanpur Delivery & Ordering Guide](${base}/satanpur-delivery): ${DELIVERY_CONFIG.maxDistanceKm} km distance slabs (first ${DELIVERY_CONFIG.freeDistanceKm} km FREE, then INR ${DELIVERY_CONFIG.ratePerKmInr}/km), free pickup (INR 0), and ordering steps.`,
    `- [Doctor Consultancy](${base}/doctor-consultancy): Book in-clinic (Satanpur) or online doctor consultations.`,
    `- [Diagnostic Lab Tests](${base}/lab-tests): Schedule walk-in tests (free) or Satanpur home sample pickup (<= ${DELIVERY_CONFIG.maxDistanceKm} km, first ${DELIVERY_CONFIG.freeDistanceKm} km FREE, then INR ${DELIVERY_CONFIG.ratePerKmInr}/km).`,
    `- [Physiotherapy & Rehab](${base}/physiotherapy): Book in-clinic physiotherapy sessions (free clinic visit) or Satanpur home therapy visits (<= ${DELIVERY_CONFIG.maxDistanceKm} km, first ${DELIVERY_CONFIG.freeDistanceKm} km FREE, then INR ${DELIVERY_CONFIG.ratePerKmInr}/km).`,
    `- [Vaccination & Immunization](${base}/vaccination): Book in-clinic vaccination appointments (free clinic visit) or Satanpur home immunization visits (<= ${DELIVERY_CONFIG.maxDistanceKm} km, first ${DELIVERY_CONFIG.freeDistanceKm} km FREE, then INR ${DELIVERY_CONFIG.ratePerKmInr}/km).`,
    '',
    '## Consumer Healthcare & Safety Guides',
    ...Object.values(SERVICE_GUIDES).map(
      (g) => `- [${g.titleLead} ${g.titleAccent}](${base}${g.route}): ${g.subtitle}`
    ),
    ...healthTipsList.map(
      (t) => `- [${t.title}](${base}${t.href}): ${t.metaDescription || t.description}`
    ),
    '',
    '## Store Info, Editorial Standards & Policies',
    `- [About Medicsys Pharmacy](${base}/about): Licensing, quality sourcing policy, and Satanpur pharmacy profile.`,
    `- [Contact & Directions](${base}/contact): Address, phone, WhatsApp, store hours, and map coordinates.`,
    `- [Editorial & Medical Policy](${base}/editorial-policy): E-E-A-T authoring, CDSCO/MoHFW/ICMR/WHO references, and Rx compliance.`,
    `- [Privacy Policy](${base}/privacy-policy): Customer record & private prescription protection.`,
    `- [Refund & Return Policy](${base}/refund-policy): Cancellations, damaged/expired returns, and Razorpay 5-7 business day refund rules.`,
    `- [Shipping & Delivery Policy](${base}/shipping-policy): Free store pickup & Satanpur ${DELIVERY_CONFIG.maxDistanceKm} km delivery rules.`,
    `- [Terms & Conditions](${base}/terms-and-conditions): Platform usage & dispensing terms.`,
    `- [Cookie Policy](${base}/cookie-policy): Essential session storage and consent-gated analytics.`,
  ];

  if (activeCats.length > 0) {
    lines.push('', '## Active Medicine Categories');
    for (const c of activeCats.slice(0, 20)) {
      lines.push(`- [${c.name}](${base}/category/${encodeURIComponent(c.slug)})`);
    }
  }

  if (activeProds.length > 0) {
    lines.push('', '## Sample Active Products');
    for (const p of activeProds.slice(0, 20)) {
      const rxTag = p.requiresPrescription ? ' [Prescription Required]' : '';
      lines.push(`- [${p.name}](${base}/product/${encodeURIComponent(p.slug)})${rxTag}`);
    }
  }

  lines.push(
    '',
    '## Clean Markdown Endpoints',
    `Any public page is also available in Markdown format by appending \`.md\` (for example, ${base}/about.md or ${base}/doctor-consultancy.md) or sending \`Accept: text/markdown\`.`,
    ''
  );

  return lines.join('\n');
}

/**
 * Generates complete, self-contained `/llms-full.txt` flattened knowledge document for LLM retrieval.
 */
export function buildLlmsFullTxt({
  categories = [],
  products = [],
  doctors = [],
  labTests = [],
  physiotherapyServices = [],
  vaccinationServices = [],
  origin = CANONICAL_ORIGIN,
} = {}) {
  const base = cleanBase(origin);
  const activeCats = (Array.isArray(categories) ? categories : []).filter(
    (c) => c && c.slug && c.isActive !== false && c.is_active !== false
  );
  const activeProds = (Array.isArray(products) ? products : []).filter(
    (p) => p && p.slug && p.isActive !== false && p.is_active !== false
  );
  const activeDocs = (Array.isArray(doctors) ? doctors : []).filter((d) => d && d.isActive !== false);
  const activeTests = (Array.isArray(labTests) ? labTests : []).filter((t) => t && t.isActive !== false);
  const activePhysio = (Array.isArray(physiotherapyServices) ? physiotherapyServices : []).filter(
    (s) => s && s.isActive !== false
  );
  const activeVaccines = (Array.isArray(vaccinationServices) ? vaccinationServices : []).filter(
    (s) => s && s.isActive !== false
  );

  const lines = [
    `# ${companyInfo.brandName} — Complete Factual Knowledge Reference`,
    '',
    `Last updated: ${EDITORIAL_LAST_UPDATED}`,
    `Canonical URL: ${base}/`,
    '',
    '## 1. Business Identity, Location & Contact (NAP)',
    `- Legal / Brand Name: ${companyInfo.brandName}`,
    `- Street Address: ${companyInfo.address}`,
    `- District & State: Samastipur, Bihar, India (${companyInfo.postalCode})`,
    `- Geo Coordinates: ${companyInfo.coordinates.latitude}, ${companyInfo.coordinates.longitude}`,
    `- Phone & WhatsApp: ${companyInfo.phone}`,
    `- Support Email: ${companyInfo.supportEmail}`,
    `- Store Counter Hours: ${companyInfo.openingHours}`,
    `- Customer Support Availability: ${companyInfo.supportHours}`,
    `- Pharmacist: ${companyInfo.regulatory.pharmacistNameAndReg}`,
    `- Grievance Officer: ${companyInfo.grievanceOfficer.name} (${companyInfo.grievanceOfficer.email})`,
    `- Website Developer: ${companyInfo.developer.name} (${companyInfo.developer.websiteUrl}, ${companyInfo.developer.email})`,
    '',
    '## 2. Delivery Area, Fees & Fulfillment Rules',
    `- Store Counter Pickup: INR 0 (Free) at ${companyInfo.streetAddress}, ${companyInfo.locality}.`,
    `- Home Delivery Coverage: Strictly limited to ${DELIVERY_CONFIG.allowedVillage} village within ${DELIVERY_CONFIG.maxDistanceKm} km radius.`,
    `- Home Delivery Fee: First ${DELIVERY_CONFIG.freeDistanceKm} km FREE (INR 0), then INR ${DELIVERY_CONFIG.ratePerKmInr} per km beyond 5 km (minimum address length 5 characters).`,
    `- Prescription (Rx / Schedule H / H1 / X) Medicines: Marked clearly as requiring a valid registered doctor prescription and licensed pharmacist verification prior to dispensing. No promotional advertising of Schedule H drugs.`,
    '- Prescription Privacy: Uploaded prescription files are stored privately and never indexed or publicly exposed.',
    '',
    '## 3. Payments, Cancellations & Razorpay Refunds',
    '- Online Payment Methods: Razorpay supporting UPI, credit/debit cards, netbanking, and wallets.',
    '- Offline Payment Methods: Cash or UPI at the Satanpur store counter or upon local delivery.',
    '- Refund Timeline: Approved refunds for eligible returns or cancelled prepaid orders are processed through Razorpay back to the original payment source within 5–7 business days per banking timelines.',
    '- Return Eligibility: Damaged, expired, tampered, or mismatched items qualify for return/replacement with intact original packaging. Opened medicines, temperature-sensitive items, and personal hygiene consumables are non-returnable unless defective.',
    '',
    '## 4. Healthcare & Clinical Services',
    ...pharmacyServices.map(
      (s) => `- **${s.title}** (${base}${s.href}): ${s.description}`
    ),
    '',
    '## 5. Consumer Safety Guides',
  ];

  for (const guide of Object.values(SERVICE_GUIDES)) {
    lines.push(`### ${guide.titleLead} ${guide.titleAccent} (${base}${guide.route})`);
    lines.push(guide.subtitle);
    for (const item of guide.guidelines) {
      lines.push(`- **${item.title}**: ${item.body}`);
    }
    lines.push('');
  }

  lines.push('## 6. Daily Health & Wellness Articles');
  for (const tip of healthTipsList) {
    lines.push(`### ${tip.title} (${base}${tip.href})`);
    lines.push(`**${tip.headlineQuestion}**`);
    lines.push(tip.directAnswer);
    lines.push(`When to see a doctor: ${tip.whenToSeeDoctor}`);
    lines.push(`References: ${tip.references.map((r) => `${r.label} (${r.url})`).join('; ')}`);
    lines.push(`Disclaimer: ${tip.disclaimer}`);
    lines.push('');
  }

  if (activeDocs.length > 0) {
    lines.push('## 7. Available Clinic & Online Doctors');
    for (const doc of activeDocs) {
      lines.push(
        `- ${doc.fullName} (${doc.specialty || 'Medical Practitioner'}) — INR ${doc.consultationFeeInr ?? doc.feeInr ?? 0}`
      );
    }
    lines.push('');
  }

  if (activeTests.length > 0) {
    lines.push('## 8. Available Diagnostic Lab Tests');
    for (const t of activeTests) {
      lines.push(
        `- ${t.name} (${t.sampleType || 'Diagnostic Sample'}, report ${t.reportTime || 'timely'}) — INR ${t.priceInr ?? t.price ?? 0}`
      );
    }
    lines.push('');
  }

  if (activePhysio.length > 0) {
    lines.push('## 8b. Available Physiotherapy & Rehab Sessions');
    for (const p of activePhysio) {
      lines.push(
        `- ${p.name} (${p.therapistName || 'Physiotherapist'}, ${p.sessionDuration || '45 mins'}) — INR ${p.priceInr ?? p.price ?? 0}`
      );
    }
    lines.push('');
  }

  if (activeVaccines.length > 0) {
    lines.push('## 8c. Available Vaccination Services');
    for (const v of activeVaccines) {
      lines.push(
        `- ${v.name} (${v.ageGroup || 'All Ages'}, ${v.doseInfo || 'Single Dose'}) — INR ${v.priceInr ?? v.price ?? 0}`
      );
    }
    lines.push('');
  }

  if (activeCats.length > 0) {
    lines.push('## 9. Active Product Categories');
    for (const c of activeCats) {
      lines.push(`- ${c.name} (${base}/category/${encodeURIComponent(c.slug)})`);
    }
    lines.push('');
  }

  if (activeProds.length > 0) {
    lines.push('## 10. Active Listed Products');
    for (const p of activeProds.slice(0, 60)) {
      const rxInfo = p.requiresPrescription ? 'Prescription Required (Rx)' : `INR ${Number(p.price || 0).toFixed(2)}`;
      lines.push(`- ${p.name} — ${rxInfo} (${base}/product/${encodeURIComponent(p.slug)})`);
    }
    lines.push('');
  }

  lines.push('## Frequently Asked Questions (Topic-Grouped)');
  for (const topic of faqTopics) {
    lines.push(`### ${topic.title}`);
    for (const q of topic.items) {
      lines.push(`**Q: ${q.question}**`);
      lines.push(`A: ${q.answer}`);
      lines.push('');
    }
  }

  lines.push(
    '## Editorial Accountability & Medical Disclaimer',
    `- Editorial Policy URL: ${base}/editorial-policy`,
    '- Educational information on medicsyspharmacy.in is curated against CDSCO, MoHFW, NHP India, ICMR-NIN, and WHO guidance and is not a substitute for an in-person clinical diagnosis or emergency hospital care.',
    ''
  );

  return lines.join('\n');
}

/**
 * Generates clean Markdown for individual public pages (served for `*.md` or `Accept: text/markdown`).
 * Returns null for non-public / private / unknown paths so crawlers receive proper 404.
 */
export function buildPageMarkdown({
  pathname = '/',
  categories = [],
  products = [],
  doctors = [],
  labTests = [],
  physiotherapyServices = [],
  vaccinationServices = [],
  category = null,
  product = null,
  origin = CANONICAL_ORIGIN,
} = {}) {
  const base = cleanBase(origin);
  const norm = normalizePathname(pathname);

  if (norm === '/') {
    return buildLlmsFullTxt({
      categories,
      products,
      doctors,
      labTests,
      physiotherapyServices,
      vaccinationServices,
      origin: base,
    });
  }

  if (norm === '/about') {
    return [
      `# About ${companyInfo.brandName} — Satanpur, Samastipur`,
      '',
      `Canonical URL: ${base}/about`,
      `Last updated: ${EDITORIAL_LAST_UPDATED}`,
      '',
      `${companyInfo.brandName} is a community pharmacy at ${companyInfo.address}.`,
      `- Phone & WhatsApp: ${companyInfo.phone}`,
      `- Store Hours: ${companyInfo.openingHours} (24 x 7 Support Desk)`,
      `- Local Delivery: Strictly Satanpur within ${DELIVERY_CONFIG.maxDistanceKm} km (first ${DELIVERY_CONFIG.freeDistanceKm} km free, then INR ${DELIVERY_CONFIG.ratePerKmInr}/km); Store Pickup INR 0.`,
      `- Supervising Pharmacist: ${companyInfo.regulatory.pharmacistNameAndReg}`,
      `- Retail Drug Licence: ${companyInfo.regulatory.drugLicenceNumber}`,
      `- Grievance Officer: ${companyInfo.grievanceOfficer.name} (${companyInfo.grievanceOfficer.email})`,
      `- Website Developer: ${companyInfo.developer.name} (${companyInfo.developer.websiteUrl}, ${companyInfo.developer.email})`,
      '',
      `## Related Links`,
      `- [Contact & Directions](${base}/contact)`,
      `- [Editorial Policy](${base}/editorial-policy)`,
      `- [Full LLM Context](${base}/llms-full.txt)`,
      '',
    ].join('\n');
  }

  if (norm === '/contact') {
    return [
      `# Contact & Store Directions — ${companyInfo.brandName}`,
      '',
      `Canonical URL: ${base}/contact`,
      `- Address: ${companyInfo.address}`,
      `- Phone & WhatsApp: ${companyInfo.phone}`,
      `- Support Email: ${companyInfo.supportEmail}`,
      `- Store Hours: ${companyInfo.openingHours}`,
      `- Coordinates: ${companyInfo.coordinates.latitude}, ${companyInfo.coordinates.longitude}`,
      `- Google Maps: ${companyInfo.googleMapsUrl}`,
      `- Home Delivery Area: ${DELIVERY_CONFIG.allowedVillage} strictly within ${DELIVERY_CONFIG.maxDistanceKm} km (first ${DELIVERY_CONFIG.freeDistanceKm} km FREE, then INR ${DELIVERY_CONFIG.ratePerKmInr}/km; Store Pickup INR 0).`,
      '',
    ].join('\n');
  }

  if (norm === '/editorial-policy') {
    return [
      `# Editorial & Medical Information Policy — ${companyInfo.brandName}`,
      '',
      `Canonical URL: ${base}/editorial-policy`,
      `Last updated: ${EDITORIAL_LAST_UPDATED}`,
      '',
      'Content on medicsyspharmacy.in is reviewed against primary Indian and international public health guidelines (CDSCO, MoHFW, NHP India, ICMR-NIN, WHO). Prescription medicines (Schedule H/H1/X) are never promoted with discount ads and require valid registered physician prescriptions checked by a licensed pharmacist.',
      '',
      `- Report corrections: ${companyInfo.supportEmail}`,
      `- Grievance Officer: ${companyInfo.grievanceOfficer.name} (${companyInfo.grievanceOfficer.email})`,
      '',
    ].join('\n');
  }

  if (norm === '/doctor-consultancy') {
    const activeDocs = (Array.isArray(doctors) ? doctors : []).filter((d) => d && d.isActive !== false);
    return [
      `# Doctor Consultancy — ${companyInfo.brandName}`,
      '',
      `Canonical URL: ${base}/doctor-consultancy`,
      `Book in-clinic consultations at ${companyInfo.streetAddress}, or online video/phone consultations with atomic single-patient slot locks. Pay via Razorpay online or Cash/UPI at clinic.`,
      '',
      ...(activeDocs.length > 0
        ? [
            '## Active Doctors',
            ...activeDocs.map(
              (d) => `- ${d.fullName} (${d.specialty || 'Physician'}) — INR ${d.consultationFeeInr ?? 0}`
            ),
          ]
        : ['Doctor schedules are managed dynamically by the pharmacy desk.']),
      '',
    ].join('\n');
  }

  if (norm === '/lab-tests') {
    const activeTests = (Array.isArray(labTests) ? labTests : []).filter((t) => t && t.isActive !== false);
    return [
      `# Diagnostic Lab Tests — ${companyInfo.brandName}`,
      '',
      `Canonical URL: ${base}/lab-tests`,
      `Free walk-in lab collection at ${companyInfo.streetAddress}, or home sample pickup strictly within ${DELIVERY_CONFIG.maxDistanceKm} km of Satanpur (first ${DELIVERY_CONFIG.freeDistanceKm} km FREE, then INR ${DELIVERY_CONFIG.ratePerKmInr}/km).`,
      '',
      ...(activeTests.length > 0
        ? [
            '## Listed Lab Tests',
            ...activeTests.map(
              (t) => `- ${t.name} (${t.sampleType || 'Specimen'}) — INR ${t.priceInr ?? 0}`
            ),
          ]
        : ['Diagnostic test menus are updated dynamically by the pharmacy desk.']),
      '',
    ].join('\n');
  }

  if (norm === '/physiotherapy') {
    const activePhysio = (Array.isArray(physiotherapyServices) ? physiotherapyServices : []).filter(
      (s) => s && s.isActive !== false
    );
    return [
      `# Physiotherapy & Rehab Sessions — ${companyInfo.brandName}`,
      '',
      `Canonical URL: ${base}/physiotherapy`,
      `Free in-clinic physiotherapy sessions at ${companyInfo.streetAddress}, or home therapy visits strictly within ${DELIVERY_CONFIG.maxDistanceKm} km of Satanpur (first ${DELIVERY_CONFIG.freeDistanceKm} km FREE, then INR ${DELIVERY_CONFIG.ratePerKmInr}/km).`,
      '',
      ...(activePhysio.length > 0
        ? [
            '## Listed Physiotherapy Programs',
            ...activePhysio.map(
              (s) => `- ${s.name} (${s.therapistName || 'Physiotherapist'}, ${s.sessionDuration || '45 mins'}) — INR ${s.priceInr ?? 0}`
            ),
          ]
        : ['Physiotherapy sessions are updated dynamically by the clinic desk.']),
      '',
    ].join('\n');
  }

  if (norm === '/vaccination') {
    const activeVaccines = (Array.isArray(vaccinationServices) ? vaccinationServices : []).filter(
      (s) => s && s.isActive !== false
    );
    return [
      `# Vaccination & Immunization — ${companyInfo.brandName}`,
      '',
      `Canonical URL: ${base}/vaccination`,
      `Free in-clinic vaccination appointments at ${companyInfo.streetAddress}, or home immunization visits strictly within ${DELIVERY_CONFIG.maxDistanceKm} km of Satanpur (first ${DELIVERY_CONFIG.freeDistanceKm} km FREE, then INR ${DELIVERY_CONFIG.ratePerKmInr}/km).`,
      '',
      ...(activeVaccines.length > 0
        ? [
            '## Listed Vaccination Services',
            ...activeVaccines.map(
              (s) => `- ${s.name} (${s.ageGroup || 'All Ages'}, ${s.doseInfo || 'Single Dose'}) — INR ${s.priceInr ?? 0}`
            ),
          ]
        : ['Vaccination schedules are updated dynamically by the clinic desk.']),
      '',
    ].join('\n');
  }

  if (norm === '/prescription-medicines') {
    return [
      `# Upload Prescription (Rx) — ${companyInfo.brandName}`,
      '',
      `Canonical URL: ${base}/prescription-medicines`,
      `Upload a clear doctor prescription photo for licensed pharmacist verification at ${companyInfo.address}. Prescriptions are stored in private non-public storage accessible only to the account owner and verified pharmacy personnel. Pickup is INR 0; Satanpur delivery within ${DELIVERY_CONFIG.maxDistanceKm} km has first ${DELIVERY_CONFIG.freeDistanceKm} km FREE, then INR ${DELIVERY_CONFIG.ratePerKmInr}/km.`,
      '',
    ].join('\n');
  }

  if (norm === '/satanpur-delivery') {
    return [
      `# Satanpur Delivery & Ordering Summary — ${companyInfo.brandName}`,
      '',
      `Canonical URL: ${base}/satanpur-delivery`,
      `Last updated: ${EDITORIAL_LAST_UPDATED}`,
      '',
      `Home delivery is available strictly within ${DELIVERY_CONFIG.allowedVillage} (up to ${DELIVERY_CONFIG.maxDistanceKm} km from ${companyInfo.streetAddress}): first ${DELIVERY_CONFIG.freeDistanceKm} km FREE (INR 0), then INR ${DELIVERY_CONFIG.ratePerKmInr}/km. Store counter pickup is always INR 0 everyday ${companyInfo.openingHours}.`,
      '',
    ].join('\n');
  }

  if (norm === '/products') {
    const activeProds = (Array.isArray(products) ? products : []).filter((p) => p && p.isActive !== false);
    return [
      `# Pharmacy Products Catalog — ${companyInfo.brandName}`,
      '',
      `Canonical URL: ${base}/products`,
      `Browse medicines, OTC health items, wellness nutrition, and baby care from our Satanpur, Samastipur pharmacy.`,
      '',
      ...activeProds.slice(0, 50).map((p) => {
        const label = p.requiresPrescription ? '[Prescription Required]' : `INR ${Number(p.price || 0).toFixed(2)}`;
        return `- [${p.name}](${base}/product/${encodeURIComponent(p.slug)}) (${label})`;
      }),
      '',
    ].join('\n');
  }

  if (norm === '/health-tips') {
    return [
      `# Everyday Health Tips & Wellness Guides — ${companyInfo.brandName}`,
      '',
      `Canonical URL: ${base}/health-tips`,
      `Last updated: ${EDITORIAL_LAST_UPDATED}`,
      '',
      ...healthTipsList.map(
        (t) => `## [${t.title}](${base}${t.href})\n${t.headlineQuestion}\n\n${t.directAnswer}\n`
      ),
    ].join('\n');
  }

  const tip = healthTipsList.find((t) => t.href === norm);
  if (tip) {
    return [
      `# ${tip.title} — ${companyInfo.brandName}`,
      '',
      `Canonical URL: ${base}${tip.href}`,
      `Last updated: ${tip.lastUpdated}`,
      '',
      `## ${tip.headlineQuestion}`,
      tip.directAnswer,
      '',
      '## Key Facts',
      ...tip.keyFacts.map((f) => `- **${f.label}**: ${f.value}`),
      '',
      '## Step-by-Step Habit Guide',
      ...tip.steps.map((s, idx) => `${idx + 1}. **${s.title}**: ${s.detail}`),
      '',
      '## When to Consult a Doctor',
      tip.whenToSeeDoctor,
      '',
      '## References',
      ...tip.references.map((r) => `- [${r.label}](${r.url})`),
      '',
      `> ${tip.disclaimer}`,
      '',
    ].join('\n');
  }

  const guide = SERVICE_GUIDES[norm];
  if (guide) {
    return [
      `# ${guide.titleLead} ${guide.titleAccent} — ${companyInfo.brandName}`,
      '',
      `Canonical URL: ${base}${guide.route}`,
      '',
      guide.subtitle,
      '',
      ...guide.guidelines.map((g) => `## ${g.title}\n${g.body}\n`),
      '## Recommended Do’s',
      ...guide.dosList.map((d) => `- ${d}`),
      '',
      '## Things to Avoid',
      ...guide.dontsList.map((d) => `- ${d}`),
      '',
      `## ${guide.redFlagsTitle}`,
      ...guide.redFlags.map((r) => `- ${r}`),
      '',
    ].join('\n');
  }

  const policy = POLICY_PAGES[norm];
  if (policy) {
    return [
      `# ${policy.titleLead} ${policy.titleAccent} — ${companyInfo.brandName}`,
      '',
      `Canonical URL: ${base}${norm}`,
      '',
      policy.subtitle,
      '',
      ...policy.sections.map((s) => `## ${s.heading}\n${s.body}\n`),
    ].join('\n');
  }

  if (norm.startsWith('/category/') && category) {
    const prods = (Array.isArray(products) ? products : []).filter(
      (p) => p && (p.categoryId === category.id || p.categorySlug === category.slug)
    );
    return [
      `# ${category.name} — ${companyInfo.brandName}`,
      '',
      `Canonical URL: ${base}/category/${encodeURIComponent(category.slug)}`,
      '',
      category.description || category.subtitle || '',
      '',
      ...prods.map((p) => {
        const priceTxt = p.requiresPrescription ? '[Prescription Required]' : `INR ${Number(p.price || 0).toFixed(2)}`;
        return `- [${p.name}](${base}/product/${encodeURIComponent(p.slug)}) (${priceTxt})`;
      }),
      '',
    ].join('\n');
  }

  if (norm.startsWith('/product/') && product) {
    const isRx = Boolean(product.requiresPrescription);
    return [
      `# ${product.name} — ${companyInfo.brandName}`,
      '',
      `Canonical URL: ${base}/product/${encodeURIComponent(product.slug)}`,
      `- Pack Size: ${product.packSize || 'Standard Pack'}`,
      `- Brand: ${product.brand || companyInfo.brandName}`,
      ...(isRx
        ? ['- Status: **Prescription Required (Rx)** — dispensed only after valid doctor prescription verification by our licensed pharmacist.']
        : [`- Price: INR ${Number(product.price || 0).toFixed(2)}`]),
      `- Availability: ${Number(product.stockCount ?? 0) > 0 ? 'In Stock' : 'Out of Stock'}`,
      `- Fulfillment: Free Store Pickup at Satanpur or Home Delivery within ${DELIVERY_CONFIG.maxDistanceKm} km (first ${DELIVERY_CONFIG.freeDistanceKm} km FREE, then INR ${DELIVERY_CONFIG.ratePerKmInr}/km).`,
      '',
      product.description || '',
      '',
    ].join('\n');
  }

  return null;
}

export { expandedFaqItems };
