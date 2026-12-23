-- ============================================================================
-- 2_products.sql — Run SECOND in Supabase SQL Editor (after 1_categories.sql)
-- Creates the Medicsys Pharmacy `products` table linked to `categories`.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  sku text NOT NULL UNIQUE,
  brand text NOT NULL DEFAULT 'Medicsys Care',
  dosage_form text NOT NULL DEFAULT 'Tablet',
  pack_size text NOT NULL DEFAULT '',
  price numeric(10, 2) NOT NULL CHECK (price > 0),
  mrp numeric(10, 2) NOT NULL CHECK (mrp >= price),
  stock_count integer NOT NULL DEFAULT 0 CHECK (stock_count >= 0),
  requires_prescription boolean NOT NULL DEFAULT false,
  image_url text NOT NULL DEFAULT '/images/products/tablets-capsules.svg',
  image_path text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_products_category_active
  ON public.products (category_id, is_active, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_products_active_created
  ON public.products (is_active, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_products_created_at
  ON public.products (created_at DESC);

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active products" ON public.products;
CREATE POLICY "Public read active products"
  ON public.products
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON TABLE public.products TO anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.products TO service_role;
