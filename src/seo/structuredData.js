/**
 * Single-Source Typed Schema.org JSON-LD `@graph` Builder for Medicsys Pharmacy.
 * Connects Organization, Pharmacy (LocalBusiness), WebSite (SearchAction),
 * BreadcrumbList, FAQPage, Service, CollectionPage/ItemList, Product/Offer,
 * MedicalClinic/Physician, MedicalTest, and MedicalWebPage entities using stable `@id`s.
 */

import { DELIVERY_CONFIG } from '../data/catalogDefaults.js';
import { companyInfo, expandedFaqItems } from '../data/siteData.js';

export const EDITORIAL_LAST_UPDATED = '2026-12-14';

function isLiveHttpsUrl(value) {
  return typeof value === 'string' && /^https:\/\/[^\s[\]]+$/i.test(value.trim());
}

export function getVerifiedSameAsUrls() {
  const candidates = [
    companyInfo.regulatory?.googleBusinessProfileUrl,
    companyInfo.socialProfiles?.facebook,
    companyInfo.socialProfiles?.youtube,
    companyInfo.socialProfiles?.instagram,
    companyInfo.socialProfiles?.linkedin,
  ];
  return [...new Set(candidates.filter(isLiveHttpsUrl))];
}

export function buildOrganizationNode(origin) {
  const sameAs = getVerifiedSameAsUrls();
  return {
    '@type': 'Organization',
    '@id': `${origin}/#organization`,
    name: companyInfo.brandName,
    url: `${origin}/`,
    logo: {
      '@type': 'ImageObject',
      url: `${origin}/images/medicsys-logo.svg`,
    },
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: companyInfo.phone,
      email: companyInfo.supportEmail,
      contactType: 'customer service',
      availableLanguage: ['Hindi', 'English'],
      areaServed: 'IN',
    },
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };
}

export function buildPharmacyNode(origin) {
  const sameAs = getVerifiedSameAsUrls();
  return {
    '@type': 'Pharmacy',
    '@id': `${origin}/#pharmacy`,
    name: companyInfo.brandName,
    url: `${origin}/`,
    logo: `${origin}/images/medicsys-logo.svg`,
    image: `${origin}/images/og-medicsys.png`,
    parentOrganization: { '@id': `${origin}/#organization` },
    telephone: companyInfo.phone,
    email: companyInfo.supportEmail,
    hasMap: companyInfo.googleMapsUrl,
    priceRange: '₹',
    availableLanguage: ['Hindi', 'English'],
    address: {
      '@type': 'PostalAddress',
      streetAddress: companyInfo.streetAddress,
      addressLocality: companyInfo.locality,
      addressRegion: companyInfo.region,
      postalCode: companyInfo.postalCode,
      addressCountry: 'IN',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: companyInfo.coordinates.latitude,
      longitude: companyInfo.coordinates.longitude,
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
      name: `${DELIVERY_CONFIG.allowedVillage}, Samastipur, Bihar ${companyInfo.postalCode}`,
    },
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };
}

export function buildWebSiteNode(origin) {
  return {
    '@type': 'WebSite',
    '@id': `${origin}/#website`,
    url: `${origin}/`,
    name: companyInfo.brandName,
    inLanguage: 'en-IN',
    publisher: { '@id': `${origin}/#organization` },
    creator: {
      '@type': 'Person',
      name: companyInfo.developer.name,
      url: companyInfo.developer.websiteUrl,
      email: `mailto:${companyInfo.developer.email}`,
    },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${origin}/products?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildBreadcrumbNode(items, canonical, buildUrl) {
  return {
    '@type': 'BreadcrumbList',
    '@id': `${canonical}#breadcrumb`,
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      ...(item.path ? { item: buildUrl(item.path) } : {}),
    })),
  };
}

export function buildServiceNodes(origin) {
  const area = {
    '@type': 'AdministrativeArea',
    name: `${DELIVERY_CONFIG.allowedVillage}, Samastipur, Bihar (up to ${DELIVERY_CONFIG.maxDistanceKm} km)`,
  };
  const provider = { '@id': `${origin}/#pharmacy` };
  return [
    {
      '@type': 'Service',
      '@id': `${origin}/#service-delivery`,
      name: 'Medicine Store Pickup & Satanpur Home Delivery',
      serviceType: 'Pharmacy Delivery Service',
      description: `Free counter pickup at ${companyInfo.streetAddress}, or home delivery strictly within ${DELIVERY_CONFIG.maxDistanceKm} km of ${DELIVERY_CONFIG.allowedVillage} (first ${DELIVERY_CONFIG.freeDistanceKm} km free, then ₹${DELIVERY_CONFIG.ratePerKmInr}/km).`,
      provider,
      areaServed: area,
      url: `${origin}/products`,
    },
    {
      '@type': 'Service',
      '@id': `${origin}/#service-prescription`,
      name: 'Prescription Upload & Pharmacist Verification',
      serviceType: 'Prescription Dispensing Service',
      description:
        'Upload your doctor prescription photo for licensed pharmacist verification and pickup or local Satanpur delivery.',
      provider,
      areaServed: area,
      url: `${origin}/prescription-medicines`,
    },
    {
      '@type': 'Service',
      '@id': `${origin}/#service-consultation`,
      name: 'Doctor Consultation (In-Clinic & Online)',
      serviceType: 'Medical Consultation Service',
      description:
        'Book single-patient reserved daily slots for in-clinic checkups in Satanpur or phone/video consultations.',
      provider,
      areaServed: area,
      url: `${origin}/doctor-consultancy`,
    },
    {
      '@type': 'Service',
      '@id': `${origin}/#service-lab-tests`,
      name: 'Diagnostic Lab Tests & Home Sample Collection',
      serviceType: 'Diagnostic Laboratory Service',
      description: `Walk-in diagnostic testing free or home sample collection within ${DELIVERY_CONFIG.maxDistanceKm} km of ${DELIVERY_CONFIG.allowedVillage} (first ${DELIVERY_CONFIG.freeDistanceKm} km free, then ₹${DELIVERY_CONFIG.ratePerKmInr}/km).`,
      provider,
      areaServed: area,
      url: `${origin}/lab-tests`,
    },
    {
      '@type': 'Service',
      '@id': `${origin}/#service-physiotherapy`,
      name: 'Physiotherapy & Home Rehab Visits',
      serviceType: 'Physical Therapy & Rehabilitation Service',
      description: `Book orthopedic rehabilitation, pain relief therapy, and daily physiotherapy sessions in Satanpur, Samastipur (free in-clinic visit or home visits within ${DELIVERY_CONFIG.maxDistanceKm} km).`,
      provider,
      areaServed: area,
      url: `${origin}/physiotherapy`,
    },
    {
      '@type': 'Service',
      '@id': `${origin}/#service-vaccination`,
      name: 'Vaccination & Home Immunization Visits',
      serviceType: 'Vaccination & Immunization Service',
      description: `Book cold-chain verified adult, seasonal flu, tetanus, and child vaccinations in Satanpur, Samastipur (free in-clinic visit or home visits within ${DELIVERY_CONFIG.maxDistanceKm} km).`,
      provider,
      areaServed: area,
      url: `${origin}/vaccination`,
    },
  ];
}

export function buildFaqPageNode(canonical, items = expandedFaqItems) {
  const list = Array.isArray(items) && items.length > 0 ? items : expandedFaqItems;
  return {
    '@type': 'FAQPage',
    '@id': `${canonical}#faq`,
    mainEntity: list.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}

export function buildCollectionSchemaNodes({
  origin,
  canonical,
  title,
  description,
  categories = [],
  products = [],
  activeCategory = null,
}) {
  const listItems = activeCategory
    ? (Array.isArray(products) ? products : [])
        .filter(
          (p) =>
            p &&
            (p.categoryId === activeCategory.id ||
              p.categorySlug === activeCategory.slug ||
              p.categoryId === activeCategory.slug)
        )
        .slice(0, 48)
        .map((p, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: p.name,
          url: `${origin}/product/${encodeURIComponent(p.slug || p.id)}`,
        }))
    : (Array.isArray(categories) && categories.length > 0
        ? categories.map((c, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: c.name || c.title,
            url: `${origin}/category/${encodeURIComponent(c.slug || c.id)}`,
          }))
        : (Array.isArray(products) ? products : []).slice(0, 48).map((p, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: p.name,
            url: `${origin}/product/${encodeURIComponent(p.slug || p.id)}`,
          })));

  const itemListId = `${canonical}#itemlist`;
  return [
    {
      '@type': 'CollectionPage',
      '@id': `${canonical}#collection`,
      url: canonical,
      name: title,
      description,
      inLanguage: 'en-IN',
      isPartOf: { '@id': `${origin}/#website` },
      about: { '@id': `${origin}/#pharmacy` },
      ...(listItems.length > 0 ? { mainEntity: { '@id': itemListId } } : {}),
    },
    ...(listItems.length > 0
      ? [
          {
            '@type': 'ItemList',
            '@id': itemListId,
            numberOfItems: listItems.length,
            itemListElement: listItems,
          },
        ]
      : []),
  ];
}

export function buildProductSchemaNode({ origin, canonical, product, description, image }) {
  if (!product) return null;
  const price = Number(product.price ?? product.priceInr ?? 0);
  const mrp = Number(product.mrp ?? price);
  const isRx = Boolean(product.requiresPrescription);

  const node = {
    '@type': 'Product',
    '@id': `${canonical}#product`,
    url: canonical,
    name: product.name,
    description,
    image,
    sku: product.sku || product.id,
    brand: {
      '@type': 'Brand',
      name: product.brand || companyInfo.brandName,
    },
    ...(product.categoryName ? { category: product.categoryName } : {}),
  };

  if (isRx) {
    node.additionalProperty = [
      {
        '@type': 'PropertyValue',
        name: 'Prescription Status',
        value: 'Valid prescription required before dispensing',
      },
    ];
    return node;
  }

  node.offers = {
    '@type': 'Offer',
    url: canonical,
    priceCurrency: 'INR',
    price: price.toFixed(2),
    availability:
      Number(product.stockCount ?? 0) > 0
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock',
    itemCondition: 'https://schema.org/NewCondition',
    seller: { '@id': `${origin}/#pharmacy` },
    ...(mrp > price
      ? {
          priceSpecification: [
            {
              '@type': 'UnitPriceSpecification',
              priceType: 'https://schema.org/ListPrice',
              price: mrp.toFixed(2),
              priceCurrency: 'INR',
            },
          ],
        }
      : {}),
  };

  return node;
}

export function buildDoctorClinicSchemaNodes({ origin, canonical, doctors = [] }) {
  const activeDoctors = (Array.isArray(doctors) ? doctors : []).filter(
    (d) => d && d.isActive !== false
  );
  const specialties = [...new Set(activeDoctors.map((d) => d.specialty).filter(Boolean))];

  const clinicNode = {
    '@type': 'MedicalClinic',
    '@id': `${origin}/#clinic`,
    name: `${companyInfo.brandName} Consultation Desk`,
    url: canonical,
    parentOrganization: { '@id': `${origin}/#pharmacy` },
    telephone: companyInfo.phone,
    address: {
      '@type': 'PostalAddress',
      streetAddress: companyInfo.streetAddress,
      addressLocality: companyInfo.locality,
      addressRegion: companyInfo.region,
      postalCode: companyInfo.postalCode,
      addressCountry: 'IN',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: companyInfo.coordinates.latitude,
      longitude: companyInfo.coordinates.longitude,
    },
    ...(specialties.length > 0 ? { medicalSpecialty: specialties } : {}),
  };

  const physicianNodes = activeDoctors.map((doc) => ({
    '@type': 'Physician',
    '@id': `${canonical}#doctor-${encodeURIComponent(doc.slug || doc.id)}`,
    name: doc.fullName,
    ...(doc.specialty ? { medicalSpecialty: doc.specialty } : {}),
    description: doc.bio || `${doc.qualification || 'Medical Practitioner'} at Medicsys Pharmacy.`,
    worksFor: { '@id': `${origin}/#clinic` },
  }));

  return [clinicNode, ...physicianNodes];
}

export function buildLabTestsSchemaNodes({ origin, canonical, labTests = [] }) {
  const activeTests = (Array.isArray(labTests) ? labTests : []).filter(
    (t) => t && t.isActive !== false
  );

  const serviceNode = {
    '@type': 'Service',
    '@id': `${canonical}#lab-service`,
    name: 'Diagnostic Lab Tests & Satanpur Home Sample Collection',
    serviceType: 'Diagnostic Testing & Home Collection',
    description: `Book blood tests and wellness checkups in Satanpur, Samastipur. Free walk-in lab collection or home pickup within ${DELIVERY_CONFIG.maxDistanceKm} km (first ${DELIVERY_CONFIG.freeDistanceKm} km free, then ₹${DELIVERY_CONFIG.ratePerKmInr}/km).`,
    provider: { '@id': `${origin}/#pharmacy` },
    areaServed: {
      '@type': 'AdministrativeArea',
      name: `${DELIVERY_CONFIG.allowedVillage}, Samastipur, Bihar`,
    },
    ...(activeTests.length > 0
      ? {
          hasOfferCatalog: {
            '@type': 'OfferCatalog',
            name: 'Diagnostic Lab Tests',
            itemListElement: activeTests.map((t) => ({
              '@type': 'Offer',
              itemOffered: {
                '@type': 'MedicalTest',
                '@id': `${canonical}#test-${encodeURIComponent(t.slug || t.id)}`,
              },
              priceCurrency: 'INR',
              price: Number(t.priceInr ?? t.price ?? 0).toFixed(2),
            })),
          },
        }
      : {}),
  };

  const medicalTestNodes = activeTests.map((t) => ({
    '@type': 'MedicalTest',
    '@id': `${canonical}#test-${encodeURIComponent(t.slug || t.id)}`,
    name: t.name,
    description:
      t.description ||
      `${t.sampleType || 'Diagnostic specimen'} test with report in ${t.reportTime || 'same day'}.`,
    ...(t.category ? { usedToDiagnose: { '@type': 'MedicalCondition', name: t.category } } : {}),
  }));

  return [serviceNode, ...medicalTestNodes];
}

export function buildPhysiotherapySchemaNodes({ origin, canonical, physiotherapyServices = [] }) {
  const activeServices = (Array.isArray(physiotherapyServices) ? physiotherapyServices : []).filter(
    (s) => s && s.isActive !== false
  );

  const serviceNode = {
    '@type': 'Service',
    '@id': `${canonical}#physio-service`,
    name: 'Physiotherapy & Home Rehab Visits in Satanpur',
    serviceType: 'Physical Therapy & Rehabilitation',
    description: `Book orthopedic, neurological rehabilitation, posture care, and pain relief physiotherapy in Satanpur, Samastipur. Free in-clinic visit or home therapy within ${DELIVERY_CONFIG.maxDistanceKm} km (first ${DELIVERY_CONFIG.freeDistanceKm} km free, then ₹${DELIVERY_CONFIG.ratePerKmInr}/km).`,
    provider: { '@id': `${origin}/#pharmacy` },
    areaServed: {
      '@type': 'AdministrativeArea',
      name: `${DELIVERY_CONFIG.allowedVillage}, Samastipur, Bihar`,
    },
    ...(activeServices.length > 0
      ? {
          hasOfferCatalog: {
            '@type': 'OfferCatalog',
            name: 'Physiotherapy Sessions',
            itemListElement: activeServices.map((s) => ({
              '@type': 'Offer',
              itemOffered: {
                '@type': 'MedicalTherapy',
                '@id': `${canonical}#physio-${encodeURIComponent(s.slug || s.id)}`,
              },
              priceCurrency: 'INR',
              price: Number(s.priceInr ?? s.price ?? 0).toFixed(2),
            })),
          },
        }
      : {}),
  };

  const therapyNodes = activeServices.map((s) => ({
    '@type': 'MedicalTherapy',
    '@id': `${canonical}#physio-${encodeURIComponent(s.slug || s.id)}`,
    name: s.name,
    description:
      s.description ||
      `${s.sessionDuration || '45 mins'} physiotherapy session with ${s.therapistName || 'certified physiotherapist'}.`,
    ...(s.category ? { relevantSpecialty: { '@type': 'MedicalSpecialty', name: s.category } } : {}),
  }));

  return [serviceNode, ...therapyNodes];
}

export function buildVaccinationSchemaNodes({ origin, canonical, vaccinationServices = [] }) {
  const activeServices = (Array.isArray(vaccinationServices) ? vaccinationServices : []).filter(
    (s) => s && s.isActive !== false
  );

  const serviceNode = {
    '@type': 'Service',
    '@id': `${canonical}#vaccination-service`,
    name: 'Vaccination & Home Immunization in Satanpur',
    serviceType: 'Vaccination & Immunization',
    description: `Book seasonal flu, tetanus, hepatitis, typhoid, and adult or pediatric vaccination in Satanpur, Samastipur. Free in-clinic visit or home visit within ${DELIVERY_CONFIG.maxDistanceKm} km (first ${DELIVERY_CONFIG.freeDistanceKm} km free, then ₹${DELIVERY_CONFIG.ratePerKmInr}/km).`,
    provider: { '@id': `${origin}/#pharmacy` },
    areaServed: {
      '@type': 'AdministrativeArea',
      name: `${DELIVERY_CONFIG.allowedVillage}, Samastipur, Bihar`,
    },
    ...(activeServices.length > 0
      ? {
          hasOfferCatalog: {
            '@type': 'OfferCatalog',
            name: 'Vaccination Services',
            itemListElement: activeServices.map((s) => ({
              '@type': 'Offer',
              itemOffered: {
                '@type': 'MedicalProcedure',
                '@id': `${canonical}#vaccine-${encodeURIComponent(s.slug || s.id)}`,
              },
              priceCurrency: 'INR',
              price: Number(s.priceInr ?? s.price ?? 0).toFixed(2),
            })),
          },
        }
      : {}),
  };

  const procedureNodes = activeServices.map((s) => ({
    '@type': 'MedicalProcedure',
    '@id': `${canonical}#vaccine-${encodeURIComponent(s.slug || s.id)}`,
    name: s.name,
    procedureType: 'https://schema.org/PercutaneousProcedure',
    description:
      s.description ||
      `${s.doseInfo || 'Single Dose'} vaccination for ${s.ageGroup || 'All Ages'}.`,
  }));

  return [serviceNode, ...procedureNodes];
}

export function buildMedicalWebPageNode({
  origin,
  canonical,
  title,
  description,
  isMedicalArticle = true,
  lastUpdated = EDITORIAL_LAST_UPDATED,
  citations = [],
}) {
  return {
    '@type': isMedicalArticle ? 'MedicalWebPage' : 'WebPage',
    '@id': `${canonical}#webpage`,
    url: canonical,
    name: title,
    headline: title,
    description,
    inLanguage: 'en-IN',
    datePublished: lastUpdated || EDITORIAL_LAST_UPDATED,
    dateModified: lastUpdated || EDITORIAL_LAST_UPDATED,
    author: { '@id': `${origin}/#organization` },
    publisher: { '@id': `${origin}/#organization` },
    mainEntityOfPage: canonical,
    isPartOf: { '@id': `${origin}/#website` },
    ...(Array.isArray(citations) && citations.length > 0 ? { citation: citations } : {}),
  };
}

export function buildHealthTipSchemaNodes({ origin, canonical, title, description, tip }) {
  if (!tip) return [];
  const citations = (tip.references || []).map((ref) => ({
    '@type': 'CreativeWork',
    name: ref.label,
    url: ref.url,
  }));

  return [
    buildMedicalWebPageNode({
      origin,
      canonical,
      title,
      description,
      isMedicalArticle: true,
      lastUpdated: tip.lastUpdated || EDITORIAL_LAST_UPDATED,
      citations,
    }),
    {
      '@type': 'Article',
      '@id': `${canonical}#article`,
      mainEntityOfPage: { '@id': `${canonical}#webpage` },
      headline: tip.headlineQuestion || tip.title,
      description: tip.directAnswer || description,
      inLanguage: 'en-IN',
      datePublished: tip.lastUpdated || EDITORIAL_LAST_UPDATED,
      dateModified: tip.lastUpdated || EDITORIAL_LAST_UPDATED,
      author: { '@id': `${origin}/#organization` },
      publisher: { '@id': `${origin}/#organization` },
      about: { '@type': 'Thing', name: tip.tag },
      ...(citations.length > 0 ? { citation: citations } : {}),
    },
  ];
}
