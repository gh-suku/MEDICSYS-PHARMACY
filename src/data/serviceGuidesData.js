/**
 * Clinical & Consumer Safety Guidelines for Medicsys Pharmacy Service Pages.
 * Powers dedicated separate pages for OTC Health Products, Wellness & Nutrition,
 * Baby Care Products, Personal Care, and Health Devices.
 */

export const SERVICE_GUIDES = {
  '/otc-health-products': {
    id: 'otc-health-products',
    route: '/otc-health-products',
    badge: 'Daily Relief & Safe Self-Care',
    titleLead: 'OTC Health',
    titleAccent: 'Products & Guidelines',
    subtitle:
      'Over-the-counter remedies help manage everyday fever, acidity, mild pain, and allergies when used responsibly with proper dosing and pharmacist guidance.',
    icon: 'package',
    keywords: ['otc', 'tablet', 'syrup', 'pain', 'fever', 'cold', 'antacid', 'relief', 'first aid'],
    guidelines: [
      {
        title: '1. Check Active Ingredients to Avoid Double-Dosing',
        body: 'Many multi-symptom cold, fever, and pain formulations share paracetamol or NSAIDs. Always read the composition label so two products do not stack the same active molecule.',
      },
      {
        title: '2. Follow Age, Weight & Interval Limits',
        body: 'Respect minimum hours between doses and maximum 24-hour limits. Children require pediatric drops or syrups measured with a dosing cup/syringe rather than household spoons.',
      },
      {
        title: '3. Watch Drug & Condition Interactions',
        body: 'If you have stomach ulcers, kidney or liver disease, high blood pressure, or take blood thinners, consult a pharmacist or doctor before choosing NSAIDs or decongestants.',
      },
      {
        title: '4. Inspect Seal, Batch & Storage Conditions',
        body: 'Never use discolored tablets, swollen strips, or expired syrups. Store OTC medicines in a cool, dry place below 25–30°C away from direct sunlight and children.',
      },
    ],
    dosList: [
      'Read active salt names, strength (mg/ml), and expiry date before every dose.',
      'Use calibrated measuring caps or oral syringes for liquid syrups and suspensions.',
      'Drink plenty of clean water and rest alongside symptomatic relief.',
      'Ask our pharmacy team if you are pregnant, breastfeeding, or taking chronic medicines.',
    ],
    dontsList: [
      'Do not take antibiotics or Schedule H/H1 medicines without a valid doctor prescription.',
      'Do not exceed recommended daily doses if symptoms feel slow to settle.',
      'Do not mix multiple cold, cough, and pain combinations without checking ingredients.',
      'Do not continue OTC painkillers or antacids beyond 3–5 days without evaluation.',
    ],
    redFlagsTitle: 'When to Consult a Doctor Immediately',
    redFlags: [
      'High fever persisting longer than 48–72 hours or accompanied by chills/rash',
      'Difficulty breathing, chest pain, severe dizziness, or persistent vomiting',
      'Symptoms in infants under 2 years, elderly patients with chronic illness, or during pregnancy',
      'Any allergic reaction such as swelling of lips/eyes, hives, or sudden itching',
    ],
    checklistItems: [
      'I checked the active salt name so there is no duplicate medicine.',
      'I verified the expiry date and intact packaging seal.',
      'I confirmed the correct adult or pediatric dose interval.',
      'I checked for chronic condition or pregnancy cautions.',
    ],
    primaryAction: { label: 'Book Doctor Consultancy', to: '/doctor-consultancy' },
    secondaryAction: { label: 'Upload Rx Prescription', to: '/prescription-medicines' },
  },

  '/wellness-nutrition': {
    id: 'wellness-nutrition',
    route: '/wellness-nutrition',
    badge: 'Vitamins & Preventive Wellness',
    titleLead: 'Wellness &',
    titleAccent: 'Nutrition Guidelines',
    subtitle:
      'Evidence-aligned guidance on daily vitamins, minerals, protein, and hydration so supplements complement balanced meals safely without over-supplementation.',
    icon: 'leaf',
    keywords: ['vitamin', 'nutrition', 'supplement', 'calcium', 'zinc', 'iron', 'protein', 'wellness', 'immunity'],
    guidelines: [
      {
        title: '1. Food First, Targeted Supplements Second',
        body: 'Whole grains, fresh vegetables, fruits, pulses, dairy, and clean water form the base of nutrition. Use supplements to bridge confirmed gaps or seasonal needs.',
      },
      {
        title: '2. Pair Timing & Absorption Correctly',
        body: 'Fat-soluble vitamins (A, D, E, K) absorb best after a main meal containing healthy fats. Iron absorbs better away from tea, coffee, or calcium-rich meals.',
      },
      {
        title: '3. Avoid Unnecessary Megadoses',
        body: 'More is not always better. Excess fat-soluble vitamins, iron, or high-dose zinc taken continuously without testing can cause stomach upset or nutrient imbalances.',
      },
      {
        title: '4. Verify Lab Values for Fatigue or Weakness',
        body: 'Before starting high-strength Vitamin D3, Vitamin B12, or Iron therapy, confirm your actual levels with a quick blood profile so dosing matches your real requirement.',
      },
    ],
    dosList: [
      'Take daily multivitamins and Vitamin D3 after breakfast or lunch for better comfort.',
      'Separate iron supplements and calcium tablets by at least 2 hours.',
      'Check FSSAI / batch numbers and recommended daily allowance (% RDA) on labels.',
      'Maintain steady hydration (2–3 litres daily for most healthy adults unless fluid-restricted).',
    ],
    dontsList: [
      'Do not replace prescribed chronic medications with herbal or vitamin supplements.',
      'Do not take multiple overlapping multivitamin + hair/skin/immunity blends together.',
      'Do not take high-dose Vitamin D3 60,000 IU weekly indefinitely without doctor follow-up.',
      'Do not ignore persistent fatigue, hair loss, or numbness without getting tested.',
    ],
    redFlagsTitle: 'Consider Diagnostic Blood Testing Before High-Dose Therapy',
    redFlags: [
      'Ongoing tiredness, dizziness, or pale skin (check CBC / Hemoglobin / Iron)',
      'Bone pain, muscle cramps, or low sun exposure (check Vitamin D3 & Calcium)',
      'Tingling in hands/feet or strict vegetarian diet fatigue (check Vitamin B12)',
      'Existing kidney stones, thyroid medication, or blood thinners (consult doctor before dosing)',
    ],
    checklistItems: [
      'I checked whether my daily diet already covers this nutrient.',
      'I reviewed timing instructions (with meal vs separate from tea/calcium).',
      'I checked for overlapping vitamins across products I already take.',
      'I will consult a doctor if I need therapeutic high-dose correction.',
    ],
    primaryAction: { label: 'Book Blood & Vitamin Lab Tests', to: '/lab-tests' },
    secondaryAction: { label: 'Consult a Doctor', to: '/doctor-consultancy' },
  },

  '/baby-care-products': {
    id: 'baby-care-products',
    route: '/baby-care-products',
    badge: 'Infant & Toddler Gentle Care',
    titleLead: 'Baby Care',
    titleAccent: 'Safety & Guidelines',
    subtitle:
      'Carefully curated pharmacy standards for infant skin hygiene, feeding safety, diaper care, and knowing when pediatric medical evaluation is essential.',
    icon: 'baby',
    keywords: ['baby', 'infant', 'pediatric', 'diaper', 'rash', 'gentle', 'child', 'ors', 'drops'],
    guidelines: [
      {
        title: '1. Choose Age-Verified, Mild Formulations',
        body: 'Newborn and toddler skin is thin and sensitive. Prefer fragrance-free, alcohol-free, dye-free, and tear-free dermatologically tested washes, lotions, and diaper barrier creams.',
      },
      {
        title: '2. Strict Pediatric Medicine & Oral Hygiene Rule',
        body: 'Never give adult OTC pain, cough, or cold medicines to babies or young children. Even pediatric drops require exact weight-based dosing confirmed by a doctor.',
      },
      {
        title: '3. Sterilize Feeding Gear & Keep Surfaces Clean',
        body: 'Wash and sterilize feeding bottles, nipples, pacifiers, and teething toys after use. Always wash hands thoroughly with soap before preparing baby formula or applying ointments.',
      },
      {
        title: '4. Diaper Area & Moisture Protection',
        body: 'Change wet or soiled diapers promptly, gently pat skin dry instead of rubbing, allow brief diaper-free air time, and apply a zinc-oxide barrier cream to prevent rashes.',
      },
    ],
    dosList: [
      'Patch-test any new baby lotion or oil on a small patch of arm/leg skin first.',
      'Keep oral rehydration sachets (ORS) and a digital thermometer handy at home.',
      'Store all medicines, drops, and lotions locked high out of toddlers’ reach.',
      'Check manufacturing and expiry dates on infant nutrition and skin products.',
    ],
    dontsList: [
      'Never give aspirin, honey (under 1 year), or unprescribed cough syrups to infants.',
      'Do not apply adult steroid skin creams to a baby’s diaper rash or face.',
      'Do not use talcum powder near a baby’s face where dust can be inhaled.',
      'Do not reuse leftover prepared formula milk past safe room-temperature limits.',
    ],
    redFlagsTitle: 'Seek Pediatric Medical Care Without Delay',
    redFlags: [
      'Fever in a baby under 3 months (38°C / 100.4°F or higher) needs urgent medical review',
      'Fewer wet diapers, sunken eyes, crying without tears, or refusal to feed',
      'Fast or labored breathing, unusual drowsiness, or persistent vomiting/diarrhea',
      'Spreading skin blisters, oozing rash, or swelling after a new food or product',
    ],
    checklistItems: [
      'Product label specifies suitability for my baby’s age group.',
      'Skin formula is mild, fragrance-free, and seal-intact.',
      'Feeding tools are sanitized before use.',
      'All pediatric drops or syrups are dosed only per doctor guidance.',
    ],
    primaryAction: { label: 'Book Pediatric Consultation', to: '/doctor-consultancy' },
    secondaryAction: { label: 'Upload Pediatric Prescription', to: '/prescription-medicines' },
  },

  '/personal-care': {
    id: 'personal-care',
    route: '/personal-care',
    badge: 'Skin, Hygiene & Daily Self-Care',
    titleLead: 'Personal Care',
    titleAccent: 'Hygiene & Guidelines',
    subtitle:
      'Dermatologist-aligned skin, scalp, oral, and wound hygiene practices to protect your skin barrier and avoid irritation from harsh or unverified topical products.',
    icon: 'sparkles',
    keywords: ['skin', 'personal', 'care', 'cleanser', 'sunscreen', 'hygiene', 'antiseptic', 'hair', 'oral'],
    guidelines: [
      {
        title: '1. Protect Your Natural Skin Barrier',
        body: 'Use gentle, pH-balanced cleansers instead of harsh alkaline soaps. Apply moisturizer on slightly damp skin and broad-spectrum SPF 30+ sunscreen during daytime outdoor exposure.',
      },
      {
        title: '2. Patch-Test New Skin or Hair Actives',
        body: 'Before applying exfoliating acids, retinoids, or strong anti-dandruff treatments across large areas, test behind the ear or inner forearm for 24–48 hours.',
      },
      {
        title: '3. Avoid Unprescribed Steroid Fairness or Antifungal Creams',
        body: 'Over-the-counter steroid-combination creams thin the skin, worsen fungal ringworm infections, and trigger rebound redness. Use targeted medicated creams only on Rx guidance.',
      },
      {
        title: '4. Clean Minor Cuts & Maintain Oral Hygiene',
        body: 'Rinse minor scrapes with clean running water before applying antiseptic care and sterile dressing. Brush twice daily with fluoride toothpaste and replace toothbrushes every 3 months.',
      },
    ],
    dosList: [
      'Introduce one new skincare product at a time so sensitivity is easy to trace.',
      'Keep towels, razors, and combs personal to prevent fungal or bacterial spread.',
      'Check expiry dates especially on sunscreens, eye drops, and medicated ointments.',
      'Clean wound dressings daily or whenever damp.',
    ],
    dontsList: [
      'Do not apply steroid-mixed creams on acne, facial melasma, or fungal rashes without Rx.',
      'Do not layer multiple strong exfoliating acids or peels together.',
      'Do not share eye makeup, razors, or medicated scalp brushes.',
      'Do not ignore deep wounds, pus, spreading redness, or fever.',
    ],
    redFlagsTitle: 'When to Visit a Doctor or Pharmacist',
    redFlags: [
      'Ring-shaped itchy rashes spreading after applying OTC mixed creams',
      'Deep cuts, animal bites, or wounds showing warmth, pus, or red streaks',
      'Sudden hives, facial swelling, or severe burning after a topical product',
      'Persistent hair shedding or scalp sores lasting more than a few weeks',
    ],
    checklistItems: [
      'I confirmed the product suits my skin type and avoids harsh steroids.',
      'I planned a 24–48 hour patch test for any new active skincare item.',
      'I checked the expiry and storage instructions.',
      'For persistent rashes or infections, I will consult a doctor first.',
    ],
    primaryAction: { label: 'Book Skin / General Consult', to: '/doctor-consultancy' },
    secondaryAction: { label: 'Browse Store Products', to: '/products' },
  },

  '/health-devices': {
    id: 'health-devices',
    route: '/health-devices',
    badge: 'Home Monitoring & Calibration Care',
    titleLead: 'Health Devices',
    titleAccent: 'Usage & Accuracy Guides',
    subtitle:
      'Step-by-step measurement habits for Blood Pressure monitors, Glucometers, Pulse Oximeters, Thermometers, and Nebulizers so home readings stay reliable.',
    icon: 'activity',
    keywords: ['device', 'bp', 'monitor', 'glucometer', 'oximeter', 'thermometer', 'nebulizer', 'test'],
    guidelines: [
      {
        title: '1. Blood Pressure Monitor Technique',
        body: 'Rest quietly for 5 minutes before checking. Sit with back supported, feet flat on the floor (uncrossed), and rest the cuffed bare upper arm at heart level. Take 2 readings 1 minute apart.',
      },
      {
        title: '2. Glucometer Blood Sugar Accuracy',
        body: 'Wash and thoroughly dry hands before pricking the side of a fingertip. Store test strips tightly capped away from humidity and never use expired strips.',
      },
      {
        title: '3. Pulse Oximeter & Digital Thermometer Care',
        body: 'Keep fingers warm, still, and free of dark nail polish for SpO₂ checks (wait 20–30 seconds for a steady waveform). Clean thermometer probes with alcohol wipes before and after use.',
      },
      {
        title: '4. Nebulizer Hygiene & Device Maintenance',
        body: 'Rinse and air-dry nebulizer masks, mouthpieces, and medicine cups after every session using clean water, and replace air filters and batteries per manufacturer guidance.',
      },
    ],
    dosList: [
      'Log BP and blood sugar readings with date, time, and meal status (fasting vs post-meal).',
      'Use the right BP cuff size—too tight or too loose skews readings noticeably.',
      'Replace low batteries promptly so readings do not drift.',
      'Cross-verify unusual home values with a certified clinic or lab test.',
    ],
    dontsList: [
      'Do not check BP immediately after tea, coffee, exercise, or a full bladder.',
      'Do not squeeze your fingertip hard when testing blood glucose (dilutes sample).',
      'Do not share lancets or nebulizer masks between family members.',
      'Do not alter prescribed BP or diabetes doses based on one isolated home reading.',
    ],
    redFlagsTitle: 'Alert Values — Seek Prompt Medical Evaluation',
    redFlags: [
      'Blood pressure repeatedly >= 180/120 mmHg or accompanied by chest pain/headache/vision changes',
      'Blood sugar < 70 mg/dL (hypoglycemia) or persistently > 300 mg/dL',
      'Resting oxygen saturation (SpO₂) dropping below 94% on warm still fingers',
      'Repeatedly conflicting readings — schedule a lab test or doctor checkup',
    ],
    checklistItems: [
      'I rested 5 minutes before taking BP or oxygen readings.',
      'Test strips / probes are within expiry and stored clean and dry.',
      'I recorded readings with time and fasting/meal context.',
      'I will consult a doctor before changing any prescribed dosage.',
    ],
    primaryAction: { label: 'Book Lab Verification Test', to: '/lab-tests' },
    secondaryAction: { label: 'Book Doctor Consultation', to: '/doctor-consultancy' },
  },
};
