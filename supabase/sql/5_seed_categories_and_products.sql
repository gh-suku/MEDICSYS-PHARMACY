-- ============================================================================
-- 5_seed_categories_and_products.sql — Run FIFTH in Supabase SQL Editor
-- Seeds 16 Medicsys Pharmacy categories + starter products idempotently.
-- ============================================================================

INSERT INTO public.categories (name, slug, badge, subtitle, description, image_url, display_order, is_active)
VALUES
  ('Tablets & Capsules', 'tablets-capsules', 'Essential Care', 'Everyday oral formulations', 'Authentic tablets and capsules sourced from verified pharmaceutical distributors.', '/images/products/tablets-capsules.svg', 1, true),
  ('Syrups & Suspensions', 'syrups-suspensions', 'Family Care', 'Liquid care for all ages', 'Soothing syrups, pediatric oral suspensions, and daily digestive liquids.', '/images/products/syrups-suspensions.svg', 2, true),
  ('Health Supplements', 'health-supplements', 'Daily Wellness', 'Vitamins, minerals & immunity', 'Daily multivitamins, calcium, Vitamin D3, and immunity formulations.', '/images/products/health-supplements.svg', 3, true),
  ('Personal Care', 'personal-care', 'Daily Hygiene', 'Gentle hygiene & skin protection', 'Everyday antiseptic soaps, cleansing washes, and skin barrier lotions.', '/images/products/personal-care.svg', 4, true),
  ('Healthcare Essentials', 'healthcare-essentials', 'Home Ready', 'First-aid & home care kits', 'Sterile bandages, cotton rolls, first-aid boxes, and antiseptic solutions.', '/images/products/healthcare-essentials.svg', 5, true),
  ('Medical Devices', 'medical-devices', 'Smart Check', 'Home health monitoring tools', 'Digital thermometers, blood pressure monitors, glucometers, and oximeters.', '/images/products/medical-devices.svg', 6, true),
  ('Diabetes Care', 'diabetes-care', 'Sugar Care', 'Glucometer strips & nutrition', 'Blood sugar monitoring strips, lancets, and diabetic nutrition formulas.', '/images/products/medical-devices.svg', 7, true),
  ('Cardiac & BP Care', 'cardiac-bp-care', 'Heart Health', 'Blood pressure & daily support', 'BP cuffs, heart wellness supplements, and pharmacist-guided cardiac support.', '/images/products/tablets-capsules.svg', 8, true),
  ('Baby & Mother Care', 'baby-mother-care', 'Gentle Care', 'Infant care & maternity needs', 'Gentle baby washes, diapers, rash creams, and maternal nutritional support.', '/images/products/personal-care.svg', 9, true),
  ('Ayurvedic & Herbal', 'ayurvedic-herbal', 'Natural Care', 'Herbal immunity & tonics', 'Classical herbal tonics, chyawanprash, and plant-based daily remedies.', '/images/products/health-supplements.svg', 10, true),
  ('Pain & Fever Relief', 'pain-fever-relief', 'Fast Relief', 'Balms, sprays & relief packs', 'Topical pain-relief gels, sprays, hot/cold packs, and fever comfort essentials.', '/images/products/healthcare-essentials.svg', 11, true),
  ('Digestive & Gut Care', 'digestive-gut-care', 'Stomach Care', 'Antacids, ORS & probiotics', 'Oral rehydration salts, antacid suspensions, fiber powders, and probiotics.', '/images/products/syrups-suspensions.svg', 12, true),
  ('Cold, Cough & Allergy', 'cold-cough-allergy', 'Seasonal Care', 'Lozenges, inhalers & syrups', 'Steam vaporizers, nasal sprays, throat lozenges, and soothing cough syrups.', '/images/products/syrups-suspensions.svg', 13, true),
  ('Skin & Derma Care', 'skin-derma-care', 'Derma Care', 'Sunscreen, moisturizers & creams', 'Dermatologist-recommended cleansers, SPF protection, and barrier creams.', '/images/products/personal-care.svg', 14, true),
  ('Eye, Ear & Oral Care', 'eye-ear-oral-care', 'Sensory Care', 'Drops, mouthwashes & hygiene', 'Lubricating eye drops, ear hygiene care, and medicated oral rinses.', '/images/products/healthcare-essentials.svg', 15, true),
  ('Women''s Wellness', 'womens-wellness', 'Daily Care', 'Iron, calcium & hygiene care', 'Menstrual hygiene essentials, iron-folic nutrition, and bone health care.', '/images/products/health-supplements.svg', 16, true)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  badge = EXCLUDED.badge,
  subtitle = EXCLUDED.subtitle,
  description = EXCLUDED.description,
  image_url = EXCLUDED.image_url,
  display_order = EXCLUDED.display_order,
  is_active = EXCLUDED.is_active;

WITH seed_products (category_slug, name, slug, sku, brand, dosage_form, pack_size, price, mrp, stock_count, requires_prescription, image_url, description) AS (
  VALUES
    ('tablets-capsules', 'Medicsys Daily Multivitamin', 'medicsys-daily-multivitamin', 'MED-TAB-001', 'Medicsys Care', 'Capsule', 'Strip of 15 Capsules', 185.00, 220.00, 60, false, '/images/products/tablets-capsules.svg', 'Balanced daily vitamins and zinc formulation for energy and immunity.'),
    ('tablets-capsules', 'Paracare 650 Fever Relief', 'paracare-650-fever-relief', 'MED-TAB-002', 'Medicsys Care', 'Tablet', 'Strip of 15 Tablets', 34.00, 40.00, 120, false, '/images/products/tablets-capsules.svg', 'Trusted fever and mild body-ache relief tablets.'),
    ('syrups-suspensions', 'HoneyTulsi Soothing Cough Syrup', 'honeytulsi-soothing-cough-syrup', 'MED-SYR-001', 'Medicsys Herbal', 'Syrup / Suspension', '100 ml Bottle', 98.00, 115.00, 45, false, '/images/products/syrups-suspensions.svg', 'Non-drowsy herbal throat comfort syrup for dry and wet cough.'),
    ('health-supplements', 'Calcimax D3 Bone Support', 'calcimax-d3-bone-support', 'MED-SUP-001', 'Medicsys Care', 'Tablet', 'Bottle of 30 Tablets', 295.00, 340.00, 40, false, '/images/products/health-supplements.svg', 'Calcium citrate malate with Vitamin D3 for bone strength.'),
    ('personal-care', 'Medicsys Antiseptic Hand & Skin Wash', 'medicsys-antiseptic-wash', 'MED-PER-001', 'Medicsys Hygiene', 'Personal Care', '250 ml Pump', 149.00, 175.00, 50, false, '/images/products/personal-care.svg', 'Gentle pH-balanced daily antibacterial wash for home hygiene.'),
    ('healthcare-essentials', 'Medicsys Family First-Aid Kit', 'medicsys-family-first-aid-kit', 'MED-ESS-001', 'Medicsys Care', 'First Aid', '24-Piece Kit', 349.00, 420.00, 30, false, '/images/products/healthcare-essentials.svg', 'Complete sterile gauze, adhesive bandages, antiseptic wipes, and scissors.'),
    ('medical-devices', 'Digital Clinical Thermometer', 'digital-clinical-thermometer', 'MED-DEV-001', 'Medicsys Diagnostics', 'Medical Device', '1 Unit', 210.00, 260.00, 35, false, '/images/products/medical-devices.svg', 'Fast 10-second flexible tip fever thermometer with memory recall.'),
    ('medical-devices', 'Automatic Upper-Arm BP Monitor', 'automatic-upper-arm-bp-monitor', 'MED-DEV-002', 'Medicsys Diagnostics', 'Medical Device', '1 Monitor + Cuff', 1650.00, 2100.00, 18, false, '/images/products/medical-devices.svg', 'Clinically calibrated blood pressure monitor with irregular heartbeat alert.'),
    ('diabetes-care', 'GlucoCheck 50 Test Strips', 'glucocheck-50-test-strips', 'MED-DIA-001', 'Medicsys Diagnostics', 'Medical Device', 'Pack of 50 Strips', 690.00, 825.00, 28, false, '/images/products/medical-devices.svg', 'Rapid capillary blood glucose testing strips with auto-coding.'),
    ('cardiac-bp-care', 'Omega-3 Heart Wellness Softgels', 'omega-3-heart-wellness-softgels', 'MED-CAR-001', 'Medicsys Care', 'Capsule', 'Bottle of 60 Softgels', 495.00, 599.00, 32, false, '/images/products/tablets-capsules.svg', 'Triple-strength EPA/DHA marine omega-3 support for heart comfort.'),
    ('baby-mother-care', 'Gentle Baby Diaper Rash Cream', 'gentle-baby-diaper-rash-cream', 'MED-BAB-001', 'Medicsys Gentle', 'Topical / Gel', '75 g Tube', 195.00, 230.00, 40, false, '/images/products/personal-care.svg', 'Zinc oxide soothing barrier cream for delicate infant skin.'),
    ('ayurvedic-herbal', 'Amla & Giloy Immunity Juice', 'amla-giloy-immunity-juice', 'MED-AYU-001', 'Medicsys Herbal', 'Syrup / Suspension', '500 ml Bottle', 240.00, 290.00, 38, false, '/images/products/health-supplements.svg', 'Cold-pressed Giloy and Amla daily wellness tonic.'),
    ('pain-fever-relief', 'FastRelief Muscle & Joint Gel', 'fastrelief-muscle-joint-gel', 'MED-PAI-001', 'Medicsys Care', 'Topical / Gel', '50 g Tube', 118.00, 140.00, 65, false, '/images/products/healthcare-essentials.svg', 'Cooling topical gel for sprains, backache, and joint stiffness.'),
    ('digestive-gut-care', 'WHO Formula ORS Hydration Pack', 'who-formula-ors-hydration-pack', 'MED-DIG-001', 'Medicsys Care', 'Health Supplement', 'Pack of 10 Sachets', 160.00, 190.00, 80, false, '/images/products/syrups-suspensions.svg', 'Instant electrolyte rehydration sachets in orange flavor.'),
    ('cold-cough-allergy', 'Saline Gentle Nasal Mist', 'saline-gentle-nasal-mist', 'MED-CLD-001', 'Medicsys Care', 'Syrup / Suspension', '15 ml Spray', 89.00, 110.00, 50, false, '/images/products/syrups-suspensions.svg', 'Isotonic saline spray for blocked nose and seasonal comfort.'),
    ('skin-derma-care', 'HydraBarrier Ceramide Lotion', 'hydrabarrier-ceramide-lotion', 'MED-SKN-001', 'Medicsys Derma', 'Personal Care', '200 ml Bottle', 320.00, 380.00, 25, false, '/images/products/personal-care.svg', 'Fragrance-free daily moisturizing lotion for dry and sensitive skin.'),
    ('eye-ear-oral-care', 'LubriClear Refreshing Eye Drops', 'lubriclear-refreshing-eye-drops', 'MED-EYE-001', 'Medicsys Care', 'Topical / Gel', '10 ml Dropper', 135.00, 160.00, 42, false, '/images/products/healthcare-essentials.svg', 'Soothing lubricating eye drops for screen fatigue and dryness.'),
    ('womens-wellness', 'FerroPlus Iron & Folic Tablets', 'ferroplus-iron-folic-tablets', 'MED-WOM-001', 'Medicsys Care', 'Tablet', 'Bottle of 30 Tablets', 215.00, 260.00, 44, false, '/images/products/health-supplements.svg', 'Gentle iron with folic acid and Vitamin C for daily vitality.')
)
INSERT INTO public.products (
  category_id, name, slug, sku, brand, dosage_form, pack_size, price, mrp, stock_count, requires_prescription, image_url, description, is_active
)
SELECT
  c.id,
  sp.name,
  sp.slug,
  sp.sku,
  sp.brand,
  sp.dosage_form,
  sp.pack_size,
  sp.price,
  sp.mrp,
  sp.stock_count,
  sp.requires_prescription,
  sp.image_url,
  sp.description,
  true
FROM seed_products sp
INNER JOIN public.categories c ON c.slug = sp.category_slug
ON CONFLICT (slug) DO UPDATE SET
  category_id = EXCLUDED.category_id,
  name = EXCLUDED.name,
  brand = EXCLUDED.brand,
  dosage_form = EXCLUDED.dosage_form,
  pack_size = EXCLUDED.pack_size,
  price = EXCLUDED.price,
  mrp = EXCLUDED.mrp,
  stock_count = EXCLUDED.stock_count,
  requires_prescription = EXCLUDED.requires_prescription,
  image_url = EXCLUDED.image_url,
  description = EXCLUDED.description,
  is_active = EXCLUDED.is_active;
