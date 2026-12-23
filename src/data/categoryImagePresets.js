/**
 * Static artwork presets selectable in the Admin Console category editor.
 * NOTE: These are reusable icon assets only — live storefront categories and products
 * always come strictly from the database.
 */

export const DEFAULT_CATEGORY_ICON_PRESETS = [
  { label: 'Tablets & Capsules Icon', url: '/images/products/tablets-capsules.svg' },
  { label: 'Syrups & Suspensions Icon', url: '/images/products/syrups-suspensions.svg' },
  { label: 'Health Supplements Icon', url: '/images/products/health-supplements.svg' },
  { label: 'Personal Care Icon', url: '/images/products/personal-care.svg' },
  { label: 'Healthcare Essentials Icon', url: '/images/products/healthcare-essentials.svg' },
  { label: 'Medical Devices Icon', url: '/images/products/medical-devices.svg' },
];

export const GENERATED_CATEGORY_IMAGE_PRESETS = [
  {
    slug: 'branded-salta',
    label: 'All medicine — Branded Substitute (branded-salta)',
    url: '/images/categories/branded-salta.webp',
  },
  {
    slug: 'skin-cleanser',
    label: 'Skin Cleanser (skin-cleanser)',
    url: '/images/categories/skin-cleanser.webp',
  },
  {
    slug: 'anti-infective',
    label: 'Anti-Infective (anti-infective)',
    url: '/images/categories/anti-infective.webp',
  },
  {
    slug: 'all-medicine',
    label: 'All medicine — Medicine Store (all-medicine)',
    url: '/images/categories/all-medicine.webp',
  },
  {
    slug: 'nutritional-suppliments',
    label: 'Nutritional & suppliments (nutritional-suppliments)',
    url: '/images/categories/nutritional-suppliments.webp',
  },
  {
    slug: 'babycare-product',
    label: 'Babycare product (babycare-product)',
    url: '/images/categories/babycare-product.webp',
  },
  {
    slug: 'surgical-products',
    label: 'Surgical products (surgical-products)',
    url: '/images/categories/surgical-products.webp',
  },
  {
    slug: 'hemopatic-medicine',
    label: 'Hemopatic medicine (hemopatic-medicine)',
    url: '/images/categories/hemopatic-medicine.webp',
  },
  {
    slug: 'gelocory-products',
    label: 'Gelocory products — Grocery (gelocory-products)',
    url: '/images/categories/gelocory-products.webp',
  },
  {
    slug: 'vaccine',
    label: 'VACCINE (vaccine)',
    url: '/images/categories/vaccine.webp',
  },
  {
    slug: 'anti-diabetic',
    label: 'ANTI DIABETIC (anti-diabetic)',
    url: '/images/categories/anti-diabetic.webp',
  },
  {
    slug: 'vitamins-supplement',
    label: 'Vitamins&supplement (vitamins-supplement)',
    url: '/images/categories/vitamins-supplement.webp',
  },
  {
    slug: 'healthcare-device',
    label: 'Healthcare device (healthcare-device)',
    url: '/images/categories/healthcare-device.webp',
  },
];

export const ALL_CATEGORY_PRESET_URLS = new Set([
  ...DEFAULT_CATEGORY_ICON_PRESETS.map((item) => item.url),
  ...GENERATED_CATEGORY_IMAGE_PRESETS.map((item) => item.url),
]);
