export const companyInfo = {
  brandName: 'Medicsys Pharmacy',
  domain: 'medicsyspharmacy.in',
  siteUrl: 'https://medicsyspharmacy.in',
  tagline: 'Healthy Life. Happier You.',
  secondaryTagline: 'Your Health, Our Priority.',
  phone: '+91 7254063005',
  phoneRaw: '7254063005',
  telHref: 'tel:+917254063005',
  whatsappNumber: '+91 7254063005',
  whatsappHref: 'https://wa.me/917254063005',
  supportEmail: 'support@medicsyspharmacy.in',
  accountEmail: 'account@medicsyspharmacy.in',
  openingHours: 'Everyday 8:00 AM to 10:00 PM',
  supportHours: '24 x 7',
  streetAddress: 'Satanpur Ward Number 01, Chok NH28, Mahadev Asthan',
  locality: 'Post Satanpur, Dist. Samastipur',
  region: 'Bihar',
  postalCode: '848132',
  address:
    'Satanpur Ward Number 01, Chok NH28, Mahadev Asthan, Post Satanpur, Dist. Samastipur, Bihar 848132',
  coordinates: {
    latitude: 25.75212200900229,
    longitude: 85.7757575746452,
  },
  googleMapsUrl:
    'https://www.google.com/maps/search/?api=1&query=25.75212200900229,85.7757575746452',
  googleMapsEmbedUrl:
    'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3593.558137175641!2d85.7757575746452!3d25.75212200900229!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x39ed8f180062b711%3A0xc0358009ba264929!2sMedicsys%20pharmacy!5e0!3m2!1sen!2sin!4v1797222369870!5m2!1sen!2sin',
  // TODO(owner): Replace regulatory, GBP, and social placeholders listed in docs/seo-todo-for-owner.md
  regulatory: {
    drugLicenceNumber: '[DRUG LICENCE NO.]',
    gstin: '[GSTIN]',
    pharmacistNameAndReg: 'Raju Kumar (Reg. No. 42866)',
    googleBusinessProfileUrl: '[GOOGLE BUSINESS PROFILE URL]',
  },
  socialProfiles: {
    // TODO(owner): Replace remaining social profile URLs before Phase 4 sameAs publishing
    facebook: '[SOCIAL PROFILES: Facebook URL]',
    youtube: '[SOCIAL PROFILES: YouTube URL]',
    instagram: 'https://www.instagram.com/medicsys7254063005/',
    linkedin: '[SOCIAL PROFILES: LinkedIn URL]',
  },
  grievanceOfficer: {
    name: 'Raju Kumar',
    title: 'Grievance Officer',
    email: 'raju@medicsyspharmacy.in',
    address:
      'Satanpur Ward Number 01, Chok NH28, Mahadev Asthan, Post Satanpur, Dist. Samastipur, Bihar 848132',
    availability: '24 x 7 Support Desk',
  },
  developer: {
    name: 'Sudhanshu Kumar',
    role: 'Software & Web Developer',
    projectNote:
      'Founder of Pixir — building privacy-first, AI tools and modern web applications.',
    location: 'Chennai, India',
    websiteUrl: 'https://sudhanshu.pixir.in',
    websiteLabel: 'sudhanshu.pixir.in',
    email: 'sudhanshu@pixir.in',
  },
  // TODO(owner): Replace with live Google Analytics 4 Measurement ID (e.g. G-XXXXXXXXXX)
  analytics: {
    ga4MeasurementId: '[GA4_MEASUREMENT_ID]',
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
      { label: 'Physiotherapy', href: '/physiotherapy', routeTo: '/physiotherapy' },
      { label: 'Vaccination', href: '/vaccination', routeTo: '/vaccination' },
      { label: 'Satanpur Delivery & Ordering', href: '/satanpur-delivery', routeTo: '/satanpur-delivery' },
      { label: 'All Pharmacy Services', href: '/#services', routeTo: '/#services' },
    ],
  },
  {
    id: 'health-tips',
    label: 'Health Tips',
    href: '/#health-tips',
    dropdown: [
      {
        label: 'Eat Nutritious Food',
        href: '/health-tips/eat-nutritious-food',
        routeTo: '/health-tips/eat-nutritious-food',
        tipId: 'nutrition',
      },
      {
        label: 'Stay Active',
        href: '/health-tips/stay-active',
        routeTo: '/health-tips/stay-active',
        tipId: 'active',
      },
      {
        label: 'Drink Enough Water',
        href: '/health-tips/drink-enough-water',
        routeTo: '/health-tips/drink-enough-water',
        tipId: 'hydration',
      },
      {
        label: 'Manage Stress',
        href: '/health-tips/manage-stress',
        routeTo: '/health-tips/manage-stress',
        tipId: 'stress',
      },
    ],
  },
  { id: 'about', label: 'About Us', href: '/about' },
  { id: 'contact', label: 'Contact', href: '/contact' },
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
    slug: 'eat-nutritious-food',
    href: '/health-tips/eat-nutritious-food',
    tag: 'Nutrition',
    title: 'Eat Nutritious Food',
    headlineQuestion: 'What daily foods support energy and balanced Indian family nutrition?',
    metaDescription:
      'Practical Indian nutrition guide from Medicsys Pharmacy Satanpur: fruits, vegetables, dal protein & whole grains to avoid nutrient gaps.',
    description: 'Include fresh fruits, leafy vegetables, and whole grains in your daily meals.',
    directAnswer:
      'Eating a balanced Indian thali with seasonal greens, whole grains, dal or legumes, clean protein, and whole fruits helps maintain steady energy, iron intake, and gut health. Limiting excess sugar, deep-fried snacks, and packaged salt supports healthy blood sugar and blood pressure.',
    fullNote:
      'Balanced meals rich in fiber, vitamins, and whole foods help sustain energy levels and support everyday wellness. Pair colorful produce with adequate protein and clean preparation habits.',
    icon: 'heart',
    lastUpdated: '2026-12-14',
    keyFacts: [
      { label: 'Produce Goal', value: 'At least 400 g of vegetables and fruits daily (ICMR-NIN / WHO)' },
      { label: 'Plate Balance', value: 'Half non-starchy vegetables, quarter grains, quarter protein' },
      { label: 'Salt Limit', value: 'Keep added salt below 5 g (1 teaspoon) per day' },
      { label: 'Safe Storage', value: 'Wash raw vegetables cleanly and avoid reheating food repeatedly' },
    ],
    steps: [
      {
        title: 'Fill Half Your Plate with Seasonal Vegetables',
        detail: 'Include cooked greens, bhindi, lauki, carrots, or raw clean salads with lunch and dinner for natural fiber and micronutrients.',
      },
      {
        title: 'Choose Whole Grains Over Refined Flour',
        detail: 'Use whole wheat atta, unpolished rice, or millets (ragi, jowar, bajra) to prevent sharp afternoon blood-sugar dips.',
      },
      {
        title: 'Add Everyday Protein to Every Meal',
        detail: 'Pair roti or rice with moong/masoor dal, chana, curd, paneer, eggs, or soy so tissue repair and satiety stay consistent.',
      },
      {
        title: 'Check Deficiencies Before Taking Supplements',
        detail: 'If fatigue persists, schedule a CBC, Vitamin D, or B12 blood test before starting self-selected multivitamins.',
      },
    ],
    whenToSeeDoctor:
      'Consult a registered doctor if you have unexplained weight loss, persistent weakness, diabetes, kidney disease, or pregnancy before making major dietary changes.',
    references: [
      {
        label: 'ICMR-NIN Dietary Guidelines for Indians',
        url: 'https://www.nin.res.in/',
      },
      {
        label: 'WHO Healthy Diet Fact Sheet',
        url: 'https://www.who.int/news-room/fact-sheets/detail/healthy-diet',
      },
    ],
    disclaimer:
      'Educational nutrition guidance only. Not a substitute for an in-person clinical evaluation by a registered doctor or clinical dietitian.',
  },
  {
    id: 'active',
    slug: 'stay-active',
    href: '/health-tips/stay-active',
    tag: 'Movement',
    title: 'Stay Active',
    headlineQuestion: 'How much daily movement keeps heart and joints healthy?',
    metaDescription:
      'Daily walking and safe movement targets (150–300 mins/week) curated by Medicsys Pharmacy, Satanpur for heart, metabolic, and joint care.',
    description: 'Incorporate light daily movement, stretching, or walking into your routine.',
    directAnswer:
      'Adults benefit from 150 to 300 minutes of moderate activity weekly, such as brisk morning or evening walking for 30 minutes most days. Short movement breaks every hour counteract prolonged sitting, support healthy blood pressure and glucose metabolism, and improve joint mobility across all ages.',
    fullNote:
      'Consistent moderate physical activity supports cardiovascular comfort, mobility, and restful sleep. Even short daily walks make a meaningful long-term difference.',
    icon: 'activity',
    lastUpdated: '2026-12-14',
    keyFacts: [
      { label: 'Weekly Target', value: '150–300 minutes moderate aerobic movement (WHO Adults Guide)' },
      { label: 'Daily Habit', value: '20–30 minutes brisk walking on calm morning or evening roads' },
      { label: 'Strength & Balance', value: 'Simple bodyweight or stair stretches 2 days per week' },
      { label: 'Sitting Breaks', value: 'Stand and stretch for 2–3 minutes every hour at work' },
    ],
    steps: [
      {
        title: 'Start with Comfortable 15-Minute Walks',
        detail: 'Walk at a pace where you can still speak comfortably without gasping, and increase duration gradually by 5 minutes each week.',
      },
      {
        title: 'Pair Movement with Everyday Routines',
        detail: 'Walk 10 minutes after dinner to aid digestion and post-meal glucose stability rather than lying down right after eating.',
      },
      {
        title: 'Wear Supportive Footwear & Stay Hydrated',
        detail: 'Especially in humid Bihar summers, exercise in early morning or dusk and sip clean water or ORS if sweating heavily.',
      },
      {
        title: 'Stop Immediately on Warning Symptoms',
        detail: 'Pause activity right away if you feel chest tightness, dizziness, sudden breathlessness, or sharp joint swelling.',
      },
    ],
    whenToSeeDoctor:
      'Seek doctor clearance first if you have heart disease, uncontrolled hypertension, recent surgery, chest pain, or joint injury.',
    references: [
      {
        label: 'WHO Physical Activity Guidelines',
        url: 'https://www.who.int/news-room/fact-sheets/detail/physical-activity',
      },
      {
        label: 'National Health Portal of India',
        url: 'https://www.nhp.gov.in/',
      },
    ],
    disclaimer:
      'Educational fitness information only. Not a substitute for medical assessment before beginning an exercise regimen.',
  },
  {
    id: 'hydration',
    slug: 'drink-enough-water',
    href: '/health-tips/drink-enough-water',
    tag: 'Hydration',
    title: 'Drink Enough Water',
    headlineQuestion: 'How can families stay safely hydrated in hot Samastipur weather?',
    metaDescription:
      'Hydration and safe WHO ORS mixing steps for families in Satanpur, Samastipur, with fluid-balance caution checks from Medicsys Pharmacy.',
    description: 'Keep yourself hydrated consistently from morning through evening.',
    directAnswer:
      'Consistent water intake throughout the day supports digestion, kidney filtration, temperature regulation, and alertness during warm Bihar months. Most healthy adults need steady sips across waking hours, using pale-yellow urine as a simple hydration check and clean WHO-recommended ORS during dehydration or summer sweat loss.',
    fullNote:
      'Regular water intake aids digestion, nutrient transport, and focus throughout the day. Keeping a clean reusable bottle nearby helps build an effortless hydration habit.',
    icon: 'droplet',
    lastUpdated: '2026-12-14',
    keyFacts: [
      { label: 'Daily Rhythm', value: 'Sip small amounts hourly instead of waiting for intense thirst' },
      { label: 'Heat & Loose Motion', value: 'Use WHO-formula ORS mixed in exact clean water proportions' },
      { label: 'Fluid Check', value: 'Pale straw-colored urine usually signals adequate hydration' },
      { label: 'Limit Sugar Drinks', value: 'Prefer plain safe water, chaas, or nimbu pani without excess sugar' },
    ],
    steps: [
      {
        title: 'Keep Boiled or Filtered Water Accessible',
        detail: 'Carry a clean water bottle at home, school, or work so hydration stays consistent without relying on unverified street ice.',
      },
      {
        title: 'Include Hydrating Foods in Meals',
        detail: 'Curd (dahi), buttermilk, cucumber, watermelon, and clear dal soups contribute natural fluids and electrolytes.',
      },
      {
        title: 'Prepare ORS Correctly When Needed',
        detail: 'Dissolve a full WHO-standard ORS packet strictly in the specified volume of clean drinking water—never boil ORS after mixing.',
      },
      {
        title: 'Adjust Gently for Medical Conditions',
        detail: 'Patients with kidney disease, heart failure, or fluid-restriction advice must follow their doctor’s exact daily fluid limit.',
      },
    ],
    whenToSeeDoctor:
      'Get urgent medical care if a child or adult shows dry sunken eyes, no urine for 6+ hours, confusion, persistent vomiting, or blood in stool.',
    references: [
      {
        label: 'MoHFW Oral Rehydration & Heat Guidance',
        url: 'https://www.mohfw.gov.in/',
      },
      {
        label: 'WHO Diarrhoeal Disease & ORS Facts',
        url: 'https://www.who.int/news-room/fact-sheets/detail/diarrhoeal-disease',
      },
    ],
    disclaimer:
      'Educational hydration guidance only. Not a substitute for physician advice, especially in renal, cardiac, or pediatric illness.',
  },
  {
    id: 'stress',
    slug: 'manage-stress',
    href: '/health-tips/manage-stress',
    tag: 'Mindfulness',
    title: 'Manage Stress',
    headlineQuestion: 'What practical habits help lower daily stress and improve sleep quality?',
    metaDescription:
      'Healthy sleep habits, calm breathing routines, and screen breaks to manage stress safely — educational guide from Medicsys Pharmacy.',
    description: 'Practice mindful breathing, rest well, and take healthy screen breaks.',
    directAnswer:
      'Protecting 7–8 hours of regular sleep, practicing slow diaphragmatic breathing for 5 minutes twice daily, and switching off bright mobile screens 45 minutes before bed help calm the nervous system. Simple daytime outdoor sunlight and trusted family conversation also lower chronic stress strain.',
    fullNote:
      'Prioritizing quality rest, calm breathing exercises, and balanced work-life boundaries supports both mental clarity and overall physical resilience.',
    icon: 'smile',
    lastUpdated: '2026-12-14',
    keyFacts: [
      { label: 'Sleep Window', value: 'Aim for 7–8 consistent hours daily for adults' },
      { label: 'Screen Cut-Off', value: 'Pause bright phones and stimulation 45 minutes before sleep' },
      { label: 'Breathing Reset', value: 'Slow 4-second inhale, 6-second exhale lowers acute tension' },
      { label: 'Safety First', value: 'Never take sleeping pills without a registered doctor’s Rx' },
    ],
    steps: [
      {
        title: 'Fix a Consistent Sleep & Wake Time',
        detail: 'Going to bed and waking at steady hours stabilizes circadian cortisol and melatonin cycles.',
      },
      {
        title: 'Use Brief Slow Breathing Breaks',
        detail: 'Take 5 minutes of slow nasal breathing in the afternoon instead of extra late-evening tea or coffee.',
      },
      {
        title: 'Protect Quiet Evening Wind-Down',
        detail: 'Dim bedroom lighting, keep phones away from the pillow, and keep the sleeping space cool and calm.',
      },
      {
        title: 'Reach Out Early for Clinical Support',
        detail: 'Persistent low mood, panic, or multi-week insomnia deserves non-judgmental conversation with a doctor or counselor.',
      },
    ],
    whenToSeeDoctor:
      'Consult a healthcare professional promptly if sleeplessness, chest palpitations, anxiety, or sadness lasts longer than two weeks or impairs daily life.',
    references: [
      {
        label: 'WHO Mental Health & Stress Resources',
        url: 'https://www.who.int/health-topics/mental-health',
      },
      {
        label: 'National Tele-MANAS / MoHFW Mental Health Portal',
        url: 'https://www.mohfw.gov.in/',
      },
    ],
    disclaimer:
      'Educational wellness information only; not a substitute for professional medical advice. Seek clinical care for persistent anxiety, depression, or sleep disorders.',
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
      'Yes. Home delivery is available in Satanpur village within 15 km of our pharmacy (first 5 km FREE, then ₹20 per km), or you can collect your order free of charge from the store counter.',
  },
  {
    id: 'support',
    question: 'How can I contact customer support?',
    answer:
      'Our support desk is reachable 24 x 7 at support@medicsyspharmacy.in or +91 7254063005. For escalated grievances, contact Grievance Officer Raju Kumar at raju@medicsyspharmacy.in.',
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

export const faqTopics = [
  {
    id: 'delivery',
    title: 'Ordering & Satanpur Home Delivery',
    items: [
      {
        id: 'delivery-satanpur',
        question: 'Does Medicsys Pharmacy deliver medicines in Satanpur (home delivery)?',
        answer:
          'Yes. Medicsys Pharmacy delivers medicines and wellness orders strictly in Satanpur (Samastipur, Bihar 848132) within 15 km of our Satanpur Ward Number 01, Chok NH28, Mahadev Asthan store: the first 5 km is FREE, and distances beyond 5 km are ₹20 per km. Counter pickup at the store is always ₹0.',
      },
      {
        id: 'order-steps',
        question: 'How do I order medicines online from Medicsys Pharmacy?',
        answer:
          'Browse All Products or open a category, add non-prescription essentials to your cart, sign in to your account, select Free Store Pickup or Satanpur Home Delivery (up to 15 km, first 5 km free), and confirm via Razorpay or Offline counter/cash payment.',
      },
      {
        id: 'delivery-hours',
        question: 'What are Medicsys Pharmacy store and delivery hours?',
        answer:
          'Our Satanpur Ward Number 01, Chok NH28, Mahadev Asthan pharmacy counter is open Everyday from 8:00 AM to 10:00 PM for walk-in pickup, consultations, and local delivery. Online order and support assistance runs 24 x 7.',
      },
      {
        id: 'outside-satanpur',
        question: 'Can customers outside Satanpur place an online order?',
        answer:
          'Customers from nearby Samastipur blocks can order online for Free Store Pickup (₹0) and collect directly at our Satanpur counter. Doorstep home delivery and home lab sample pickup are strictly limited to Satanpur within 15 km (first 5 km free).',
      },
    ],
  },
  {
    id: 'payments-refunds',
    title: 'Payments, Cancellation & Razorpay Refunds',
    items: [
      {
        id: 'payment-options',
        question: 'What payment methods are accepted (online & cash on counter)?',
        answer:
          'You can pay online securely via Razorpay using UPI, debit/credit cards, netbanking, or supported wallets, or select Offline Payment to pay by cash or UPI at the Satanpur store counter or upon local doorstep delivery.',
      },
      {
        id: 'refund-timeline',
        question: 'How long do Razorpay refunds take for cancelled or returned orders?',
        answer:
          'Approved refunds for eligible returns or cancelled prepaid orders are processed through Razorpay back to your original payment method (UPI, card, netbanking, or wallet) within 5–7 business days per standard Razorpay banking timelines.',
      },
      {
        id: 'return-eligibility',
        question: 'Which pharmacy items can be returned or replaced?',
        answer:
          'Items delivered damaged, expired, tampered with, or mismatched from your invoice are eligible for return or replacement when reported promptly with intact original packaging. Opened medicines, cold-chain items, and hygiene consumables cannot be returned.',
      },
      {
        id: 'hinglish-order-payment',
        question: 'Kya Satanpur mein medicine order par cash ya UPI offline payment chalta hai?',
        answer:
          'Haan. Medicsys Pharmacy par aap checkout mein Offline Payment choose karke counter par ya Satanpur (15 km ke andar, pehle 5 km FREE) delivery ke samay cash ya UPI se payment kar sakte hain, ya Razorpay se turant online pay kar sakte hain.',
      },
    ],
  },
  {
    id: 'prescriptions-safety',
    title: 'Prescriptions (Rx) & Medicine Safety',
    items: [
      {
        id: 'genuine-medicines',
        question: 'Are all medicines at Medicsys Pharmacy genuine and batch-verified?',
        answer:
          'Yes. Every medicine and health product is sourced strictly from authorized distributors, stored in clean conditions at our Ward Number 01, Chok NH28 pharmacy, and checked for batch number and expiry date before packing or counter handover.',
      },
      {
        id: 'upload-rx-steps',
        question: 'How do I upload a prescription (doctor parchi kaise upload karein)?',
        answer:
          'Open Upload Prescription (/prescription-medicines), capture a flat clear photo showing doctor name, registration details, patient name, date, and medicine lines, select Store Pickup (₹0) or Satanpur Home Delivery (up to 15 km, first 5 km free), and submit for pharmacist review.',
      },
      {
        id: 'schedule-h-policy',
        question: 'Why are prescription (Rx / Schedule H) medicines not sold freely without review?',
        answer:
          'Under Indian pharmacy norms and patient safety guidelines, medicines marked Rx or Schedule H/H1/X require a valid registered doctor’s prescription reviewed by our licensed pharmacist (Raju Kumar, Reg. No. 42866) prior to dispensing or pickup.',
      },
    ],
  },
  {
    id: 'clinical-services',
    title: 'Doctor Consultancy & Diagnostic Lab Tests',
    items: [
      {
        id: 'doctor-consult-booking',
        question: 'How do I book a doctor consultation in Samastipur or online?',
        answer:
          'Visit Doctor Consultancy (/doctor-consultancy), select a listed doctor and Clinic Visit (Satanpur) or Online Video/Phone mode, pick an open date and time slot (locked to prevent double-booking), and confirm your appointment via Razorpay or Pay at Clinic.',
      },
      {
        id: 'lab-home-collection',
        question: 'How do I book a diagnostic lab test with home sample collection in Satanpur?',
        answer:
          'Open Lab Tests (/lab-tests), select your required test, choose Lab Visit (₹0) or Home Sample Collection (Satanpur within 15 km — first 5 km FREE, then ₹20/km), pick an available slot, and enter patient details to confirm your sample appointment.',
      },
      {
        id: 'lab-reports-time',
        question: 'When and how are diagnostic lab reports shared?',
        answer:
          'Expected report turnaround time is displayed alongside each listed lab test (commonly same-day or within 24 hours). Reports are shared digitally via your registered contact details and can also be collected printed from our Satanpur desk.',
      },
    ],
  },
  {
    id: 'privacy-support',
    title: 'Privacy, Verification QR & Support',
    items: [
      {
        id: 'prescription-privacy',
        question: 'Who can view my uploaded doctor prescription photo?',
        answer:
          'Uploaded prescription images are stored in private non-public storage and can only be viewed through authenticated sessions by you (the submitting account owner) and verified pharmacy staff reviewing your request.',
      },
      {
        id: 'pickup-qr-code',
        question: 'How does the order pickup and delivery verification QR work?',
        answer:
          'Confirmed orders generate a signed verification QR code linked to your invoice. Presenting your QR code at the Satanpur counter or to authorized delivery staff prevents handover errors while keeping private URLs non-indexed.',
      },
      {
        id: 'support-grievance',
        question: 'How do I reach customer support or the Grievance Officer?',
        answer:
          'Call or WhatsApp +91 7254063005 (8 AM–10 PM store desk, 24 x 7 support line) or email support@medicsyspharmacy.in. Unresolved escalations go directly to Grievance Officer Raju Kumar at raju@medicsyspharmacy.in.',
      },
    ],
  },
];

export const expandedFaqItems = faqTopics.flatMap((topic) =>
  topic.items.map((item) => ({
    ...item,
    topicId: topic.id,
    topicTitle: topic.title,
  }))
);

export const footerColumns = [
  {
    title: 'Shop & Bookings',
    links: [
      { label: 'Medicines & Categories', href: '/products' },
      { label: 'Upload Prescription (Rx)', href: '/prescription-medicines' },
      { label: 'Doctor Consultancy', href: '/doctor-consultancy' },
      { label: 'Lab Tests', href: '/lab-tests' },
      { label: 'Physiotherapy', href: '/physiotherapy' },
      { label: 'Vaccination', href: '/vaccination' },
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
      { label: 'About Medicsys Pharmacy', href: '/about' },
      { label: 'Contact & Store Directions', href: '/contact' },
      { label: 'Satanpur Delivery & Ordering', href: '/satanpur-delivery' },
      { label: 'Editorial & Medical Policy', href: '/editorial-policy' },
      { label: 'Our Services', href: '/#services' },
      { label: 'Health Tips & Guides', href: '/health-tips' },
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
      { label: 'Full AI Reference (llms-full.txt)', href: '/llms-full.txt', external: true },
      { label: 'Robots Directive (robots.txt)', href: '/robots.txt', external: true },
      { label: 'XML Sitemap (sitemap.xml)', href: '/sitemap.xml', external: true },
    ],
  },
];
