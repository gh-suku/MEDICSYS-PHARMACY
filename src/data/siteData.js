import { assets } from '../assets/images';

export const companyInfo = {
  brandName: 'Medicsys Pharmacy',
  domain: 'medicsyspharmacy.in',
  siteUrl: 'https://medicsyspharmacy.in',
  tagline: 'Healthy Life. Happier You.',
  secondaryTagline: 'Your Health, Our Priority.',
  supportEmail: 'support@medicsyspharmacy.in',
  supportHours: '24 x 7',
  address: 'Satanpur, Samastipur, Bihar 848132',
  grievanceOfficer: {
    name: 'Raju Kumar',
    title: 'Grievance Officer',
    email: 'raju@medicsyspharmacy.in',
    address: 'Satanpur, Samastipur, Bihar 848132',
    availability: '24 x 7 Support Desk',
  },
};

export const navigationLinks = [
  { id: 'home', label: 'Home', href: '/' },
  {
    id: 'products',
    label: 'Products',
    href: '/#products',
    dropdown: [
      { label: 'Tablets & Capsules', href: '/#products', categoryId: 'tablets-capsules' },
      { label: 'Syrups & Suspensions', href: '/#products', categoryId: 'syrups-suspensions' },
      { label: 'Health Supplements', href: '/#products', categoryId: 'health-supplements' },
      { label: 'Personal Care', href: '/#products', categoryId: 'personal-care' },
      { label: 'Healthcare Essentials', href: '/#products', categoryId: 'healthcare-essentials' },
      { label: 'Medical Devices', href: '/#products', categoryId: 'medical-devices' },
    ],
  },
  {
    id: 'health-tips',
    label: 'Health Tips',
    href: '/#health-tips',
    dropdown: [
      { label: 'Eat Nutritious Food', href: '/#health-tips', tipId: 'nutrition' },
      { label: 'Stay Active', href: '/#health-tips', tipId: 'active' },
      { label: 'Drink Enough Water', href: '/#health-tips', tipId: 'hydration' },
      { label: 'Manage Stress', href: '/#health-tips', tipId: 'stress' },
    ],
  },
  { id: 'about', label: 'About Us', href: '/#why-choose-us' },
  { id: 'contact', label: 'Contact', href: '/#support-banner' },
];

export const heroHighlights = [
  { id: 'genuine', label: '100% Genuine Products', icon: 'shield' },
  { id: 'delivery', label: 'Fast & Reliable Delivery', icon: 'truck' },
  { id: 'support', label: '24 x 7 Expert Support', icon: 'headset' },
];

export const whyChooseBenefits = [
  {
    id: 'genuine-products',
    tag: 'Verified Care',
    title: 'Genuine Products',
    description: '100% authentic medicines sourced with strict quality care.',
    icon: 'shield',
  },
  {
    id: 'quick-delivery',
    tag: 'Timely Dispatch',
    title: 'Quick Delivery',
    description: 'Get your orders on time with careful doorstep handling.',
    icon: 'truck',
  },
  {
    id: 'expert-care',
    tag: '24 x 7 Support',
    title: 'Expert Care',
    description: 'Professional support whenever your family needs guidance.',
    icon: 'heart',
  },
  {
    id: 'best-prices',
    tag: 'Everyday Value',
    title: 'Best Prices',
    description: 'Affordable healthcare essentials made accessible every day.',
    icon: 'tag',
  },
];

export const pharmacyServices = [
  {
    id: 'prescription-medicines',
    tag: 'Rx Care',
    title: 'Prescription Medicines',
    description: 'Guided pharmacy fulfillment for everyday prescriptions.',
    icon: 'pill',
  },
  {
    id: 'otc-health-products',
    tag: 'Daily Relief',
    title: 'OTC Health Products',
    description: 'Accessible over-the-counter remedies for common needs.',
    icon: 'package',
  },
  {
    id: 'wellness-nutrition',
    tag: 'Vitamins',
    title: 'Wellness & Nutrition',
    description: 'Daily vitamins and balanced wellness support.',
    icon: 'leaf',
  },
  {
    id: 'baby-care-products',
    tag: 'Gentle Care',
    title: 'Baby Care Products',
    description: 'Gentle everyday care curated for infants and toddlers.',
    icon: 'baby',
  },
  {
    id: 'personal-care',
    tag: 'Self-Care',
    title: 'Personal Care',
    description: 'Hygiene, skin, and daily self-care essentials.',
    icon: 'sparkles',
  },
  {
    id: 'health-devices',
    tag: 'Monitoring',
    title: 'Health Devices',
    description: 'Home monitoring tools for proactive wellness tracking.',
    icon: 'activity',
  },
];

export const productCategories = [
  {
    id: 'tablets-capsules',
    title: 'Tablets & Capsules',
    subtitle: 'Everyday oral formulations',
    badge: 'Essential Care',
    image: assets.products.tabletsCapsules,
    sampleItems: [
      'Daily Multivitamin Capsules (Placeholder)',
      'General Relief Tablets (Placeholder)',
      'Digestive Care Capsules (Placeholder)',
    ],
  },
  {
    id: 'syrups-suspensions',
    title: 'Syrups & Suspensions',
    subtitle: 'Liquid care for all ages',
    badge: 'Family Care',
    image: assets.products.syrupsSuspensions,
    sampleItems: [
      'Soothing Throat Syrup (Placeholder)',
      'Pediatric Oral Suspension (Placeholder)',
      'Herbal Wellness Tonic (Placeholder)',
    ],
  },
  {
    id: 'health-supplements',
    title: 'Health Supplements',
    subtitle: 'Vitamins, minerals & immunity',
    badge: 'Daily Wellness',
    image: assets.products.healthSupplements,
    sampleItems: [
      'Vitamin D3 Daily Supplement (Placeholder)',
      'Calcium & Bone Support (Placeholder)',
      'Immunity Care Blend (Placeholder)',
    ],
  },
  {
    id: 'personal-care',
    title: 'Personal Care',
    subtitle: 'Gentle hygiene & skin protection',
    badge: 'Daily Hygiene',
    image: assets.products.personalCare,
    sampleItems: [
      'Gentle Cleansing Wash (Placeholder)',
      'Hydrating Skin Lotion (Placeholder)',
      'Antiseptic Hand Care (Placeholder)',
    ],
  },
  {
    id: 'healthcare-essentials',
    title: 'Healthcare Essentials',
    subtitle: 'First-aid & home care kits',
    badge: 'Home Ready',
    image: assets.products.healthcareEssentials,
    sampleItems: [
      'Compact First-Aid Box (Placeholder)',
      'Sterile Dressing & Bandages (Placeholder)',
      'Antiseptic Solution Pack (Placeholder)',
    ],
  },
  {
    id: 'medical-devices',
    title: 'Medical Devices',
    subtitle: 'Home health monitoring tools',
    badge: 'Smart Check',
    image: assets.products.medicalDevices,
    sampleItems: [
      'Digital Thermometer (Placeholder)',
      'Blood Pressure Monitor (Placeholder)',
      'Fingertip Pulse Oximeter (Placeholder)',
    ],
  },
];

export const healthTipsList = [
  {
    id: 'nutrition',
    tag: 'Nutrition',
    title: 'Eat Nutritious Food',
    description: 'Include fresh fruits, leafy vegetables, and whole grains in your daily meals.',
    fullNote:
      'Balanced meals rich in fiber, vitamins, and whole foods help sustain energy levels and support everyday wellness. Pair colorful produce with adequate protein and clean preparation habits.',
    icon: 'heart',
  },
  {
    id: 'active',
    tag: 'Movement',
    title: 'Stay Active',
    description: 'Incorporate light daily movement, stretching, or walking into your routine.',
    fullNote:
      'Consistent moderate physical activity supports cardiovascular comfort, mobility, and restful sleep. Even short daily walks make a meaningful long-term difference.',
    icon: 'activity',
  },
  {
    id: 'hydration',
    tag: 'Hydration',
    title: 'Drink Enough Water',
    description: 'Keep yourself hydrated consistently from morning through evening.',
    fullNote:
      'Regular water intake aids digestion, nutrient transport, and focus throughout the day. Keeping a clean reusable bottle nearby helps build an effortless hydration habit.',
    icon: 'droplet',
  },
  {
    id: 'stress',
    tag: 'Mindfulness',
    title: 'Manage Stress',
    description: 'Practice mindful breathing, rest well, and take healthy screen breaks.',
    fullNote:
      'Prioritizing quality rest, calm breathing exercises, and balanced work-life boundaries supports both mental clarity and overall physical resilience.',
    icon: 'smile',
  },
];

export const trustPillars = [
  { id: 'genuine', label: '100% Genuine Products', shortLabel: 'Genuine', icon: 'shield' },
  { id: 'delivery', label: 'Fast & Reliable Delivery', shortLabel: 'Delivery', icon: 'truck' },
  { id: 'support', label: '24 x 7 Dedicated Support', shortLabel: 'Support', icon: 'headset' },
  { id: 'returns', label: 'Easy Returns & Refunds', shortLabel: 'Returns', icon: 'refresh' },
  { id: 'payments', label: 'Secure Payments', shortLabel: 'Secure', icon: 'lock' },
];

export const faqItems = [
  {
    id: 'genuine',
    question: 'Are all medicines genuine?',
    answer:
      'Medicsys Pharmacy is built around sourcing medicines and healthcare essentials strictly from verified, authorized channels. Detailed quality verification documentation will be available when online storefront ordering launches.',
  },
  {
    id: 'order',
    question: 'How can I place an order?',
    answer:
      'This frontend preview demonstrates browsing product categories, searching catalog topics, and organizing items in the shopping cart drawer. Live order placement and checkout APIs will be integrated in the upcoming backend phase.',
  },
  {
    id: 'delivery',
    question: 'Do you offer home delivery?',
    answer:
      'Home delivery workflows are outlined in our Shipping & Delivery Policy. Specific serviceable pin codes, dispatch timelines, and delivery charges will be confirmed upon backend launch.',
  },
  {
    id: 'support',
    question: 'How can I contact customer support?',
    answer:
      'Our support desk is reachable 24 x 7 at support@medicsyspharmacy.in. For escalated grievances, contact Grievance Officer Raju Kumar at raju@medicsyspharmacy.in.',
  },
  {
    id: 'prescription',
    question: 'Can I upload a prescription?',
    answer:
      'Prescription Support is included as a core service category in our pharmacy experience. Secure prescription upload and licensed pharmacist review will become active once backend services are connected.',
  },
  {
    id: 'payment',
    question: 'What payment methods are supported?',
    answer:
      'No real payment processing is connected in this frontend-only build. Standard digital and offline payment options will be configured securely during the payment gateway integration stage.',
  },
];

export const footerColumns = [
  {
    title: 'Shop & Account',
    links: [
      { label: 'Medicines & Categories', href: '/#products' },
      { label: 'Login', href: '/login' },
      { label: 'Sign Up', href: '/signup' },
      { label: 'Profile & Account Settings', href: '/account' },
    ],
  },
  {
    title: 'Company & Help',
    links: [
      { label: 'About Us', href: '/#why-choose-us' },
      { label: 'Our Services', href: '/#services' },
      { label: 'Health Tips', href: '/#health-tips' },
      { label: 'FAQs', href: '/#faq' },
      { label: 'System Error Page', href: '/error' },
    ],
  },
  {
    title: 'Policies & Consent',
    links: [
      { label: 'Privacy Policy', href: '/privacy-policy' },
      { label: 'Terms & Conditions', href: '/terms-and-conditions' },
      { label: 'Cookie Policy', href: '/cookie-policy' },
      { label: 'Cookie Consent Settings', href: '#cookie-consent', action: 'cookie-consent' },
      { label: 'Refund, Return & Cancellation Policy', href: '/refund-policy' },
      { label: 'Shipping & Delivery Policy', href: '/shipping-policy' },
    ],
  },
  {
    title: 'Crawl & Trust Files',
    links: [
      { label: 'Security Policy (security.txt)', href: '/.well-known/security.txt', external: true },
      { label: 'AI Summary (llms.txt)', href: '/llms.txt', external: true },
      { label: 'Robots Directive (robots.txt)', href: '/robots.txt', external: true },
      { label: 'XML Sitemap (sitemap.xml)', href: '/sitemap.xml', external: true },
    ],
  },
];
