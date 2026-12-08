-- ============================================================================
-- 3_storage_bucket.sql — Run THIRD in Supabase SQL Editor
-- Creates the public `medicsys-catalog` Storage bucket for product & category images.
-- Public users can read/view images; only server-side SUPABASE_SECRET_KEY writes objects.
-- ============================================================================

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
