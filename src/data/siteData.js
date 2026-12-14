export const companyInfo = {
  brandName: 'Medicsys Pharmacy',
  domain: 'medicsyspharmacy.in',
  siteUrl: 'https://medicsyspharmacy.in',
  tagline: 'Healthy Life. Happier You.',
  secondaryTagline: 'Your Health, Our Priority.',
  supportEmail: 'support@medicsyspharmacy.in',
  accountEmail: 'account@medicsyspharmacy.in',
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
    href: '/products',
    dropdown: [
      { label: 'All Pharmacy Products', href: '/products', routeTo: '/products' },
    ],
  },
  {
    id: 'services',
    label: 'Services',
    href: '/#services',
    dropdown: [
      { label: 'Upload Prescription (Rx)', href: '/prescription-medicines', routeTo: '/prescription-medicines' },
      { label: 'Doctor Consultancy', href: '/doctor-consultancy', routeTo: '/doctor-consultancy' },
      { label: 'Lab Tests', href: '/lab-tests', routeTo: '/lab-tests' },
      { label: 'OTC Health Guidelines', href: '/otc-health-products', routeTo: '/otc-health-products' },
      { label: 'Wellness & Nutrition', href: '/wellness-nutrition', routeTo: '/wellness-nutrition' },
      { label: 'Baby Care Guidelines', href: '/baby-care-products', routeTo: '/baby-care-products' },
      { label: 'All Pharmacy Services', href: '/#services' },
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
    description: 'Upload your doctor prescription image for pharmacist review and fulfillment.',
    icon: 'pill',
    href: '/prescription-medicines',
    ctaLabel: 'Upload Prescription',
  },
  {
    id: 'otc-health-products',
    tag: 'Daily Relief',
    title: 'OTC Health Products',
    description: 'Safe over-the-counter usage guidelines and common symptom remedies.',
    icon: 'package',
    href: '/otc-health-products',
    ctaLabel: 'View Guidelines',
  },
  {
    id: 'wellness-nutrition',
    tag: 'Vitamins',
    title: 'Wellness & Nutrition',
    description: 'Daily vitamin guidance, absorption tips, and balanced nutrition support.',
    icon: 'leaf',
    href: '/wellness-nutrition',
    ctaLabel: 'View Guidelines',
  },
  {
    id: 'baby-care-products',
    tag: 'Gentle Care',
    title: 'Baby Care Products',
    description: 'Pediatric safety guidelines and gentle everyday care for infants and toddlers.',
    icon: 'baby',
    href: '/baby-care-products',
    ctaLabel: 'View Guidelines',
  },
  {
    id: 'personal-care',
    tag: 'Self-Care',
    title: 'Personal Care',
    description: 'Skin, scalp, oral, and daily hygiene guidelines curated by pharmacists.',
    icon: 'sparkles',
    href: '/personal-care',
    ctaLabel: 'View Guidelines',
  },
  {
    id: 'health-devices',
    tag: 'Monitoring',
    title: 'Health Devices',
    description: 'Home BP, glucose, oximeter, and thermometer usage & accuracy guides.',
    icon: 'activity',
    href: '/health-devices',
    ctaLabel: 'View Guidelines',
  },
];

export const productCategories = [];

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
      'Medicsys Pharmacy sources medicines and healthcare essentials strictly from verified, authorized distributors with batch and expiry checks before dispensing.',
  },
  {
    id: 'order',
    question: 'How can I place an order?',
    answer:
      'Browse categories or search for products, add items to your cart, and choose either Store Pickup (₹0) or Satanpur Home Delivery at checkout.',
  },
  {
    id: 'delivery',
    question: 'Do you offer home delivery?',
    answer:
      'Yes. Home delivery is available in Satanpur village within 5 km of our pharmacy at ₹20 per km, or you can collect your order free of charge from the store counter.',
  },
  {
    id: 'support',
    question: 'How can I contact customer support?',
    answer:
      'Our support desk is reachable 24 x 7 at support@medicsyspharmacy.in. For escalated grievances, contact Grievance Officer Raju Kumar at raju@medicsyspharmacy.in.',
  },
  {
    id: 'prescription',
    question: 'Do some medicines require a prescription?',
    answer:
      'Yes. Regulated medicines marked Rx require a valid prescription verified by a licensed pharmacist before dispensing.',
  },
  {
    id: 'payment',
    question: 'What payment methods are supported?',
    answer:
      'You can pay online securely via Razorpay (UPI, cards, netbanking, and wallets) or choose Offline Payment to pay by cash or UPI at the store counter or upon delivery.',
  },
];

export const footerColumns = [
  {
    title: 'Shop & Bookings',
    links: [
      { label: 'Medicines & Categories', href: '/products' },
      { label: 'Upload Prescription (Rx)', href: '/prescription-medicines' },
      { label: 'Doctor Consultancy', href: '/doctor-consultancy' },
      { label: 'Lab Tests', href: '/lab-tests' },
      { label: 'OTC Health Guidelines', href: '/otc-health-products' },
      { label: 'Wellness & Nutrition', href: '/wellness-nutrition' },
      { label: 'Baby Care Guidelines', href: '/baby-care-products' },
      { label: 'Personal Care & Skin Hygiene', href: '/personal-care' },
      { label: 'Home Health Devices', href: '/health-devices' },
      { label: 'Login', href: '/login', rel: 'nofollow' },
      { label: 'Sign Up', href: '/signup', rel: 'nofollow' },
      { label: 'Profile & Account Settings', href: '/account', rel: 'nofollow' },
    ],
  },
  {
    title: 'Company & Help',
    links: [
      { label: 'About Us', href: '/#why-choose-us' },
      { label: 'Our Services', href: '/#services' },
      { label: 'Health Tips', href: '/#health-tips' },
      { label: 'FAQs', href: '/#faq' },
      { label: 'System Error Page', href: '/error', rel: 'nofollow' },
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
