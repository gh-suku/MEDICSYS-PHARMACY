-- ============================================================================
-- fix_permissions.sql — Run ONCE in Supabase SQL Editor -> New Query
-- Fixes `permission denied for table ...` and ensures RLS & Storage policies
-- are properly configured for categories, products, orders, and images.
-- ============================================================================

-- 1. Schema & Table Grants (required before RLS is evaluated)
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT ON TABLE public.categories, public.products TO anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.categories, public.products, public.orders, public.order_items TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES TO service_role;

-- 2. Row Level Security (RLS) on Catalog & Order Tables
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active categories" ON public.categories;
CREATE POLICY "Public read active categories"
  ON public.categories
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "Public read active products" ON public.products;
CREATE POLICY "Public read active products"
  ON public.products
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

-- 3. Public Storage Bucket & Read Policy (`medicsys-catalog`)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'medicsys-catalog',
  'medicsys-catalog',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public read medicsys catalog images" ON storage.objects;
CREATE POLICY "Public read medicsys catalog images"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'medicsys-catalog');

-- 4. Allow 'razorpay' payment_method on existing public.orders tables
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'orders'
  ) THEN
    ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_payment_method_check
      CHECK (payment_method IN ('razorpay', 'upi_razorpay_mock', 'offline'));
  END IF;
END $$;
