-- ============================================================================
-- 9_clear_seeded_catalog.sql — Optional cleanup script
-- Removes previously seeded starter products & categories (from 5_seed_categories_and_products.sql)
-- so ONLY categories and products added via Admin remain.
-- ============================================================================

DELETE FROM public.products
WHERE sku IN (
  'MED-TAB-001', 'MED-TAB-002', 'MED-SYR-001', 'MED-SUP-001',
  'MED-PER-001', 'MED-ESS-001', 'MED-DEV-001', 'MED-DEV-002',
  'MED-DIA-001', 'MED-CAR-001', 'MED-BAB-001', 'MED-AYU-001',
  'MED-PAI-001', 'MED-DIG-001', 'MED-CLD-001', 'MED-SKN-001',
  'MED-EYE-001', 'MED-WOM-001'
);

DELETE FROM public.categories c
WHERE c.slug IN (
  'tablets-capsules', 'syrups-suspensions', 'health-supplements', 'personal-care',
  'healthcare-essentials', 'medical-devices', 'diabetes-care', 'cardiac-bp-care',
  'baby-mother-care', 'ayurvedic-herbal', 'pain-fever-relief', 'digestive-gut-care',
  'cold-cough-allergy', 'skin-derma-care', 'eye-ear-oral-care', 'womens-wellness'
)
AND NOT EXISTS (
  SELECT 1 FROM public.products p WHERE p.category_id = c.id
);
