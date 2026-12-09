-- ============================================================================
-- 8_orders_qr_verification.sql — Run EIGHTH in Supabase SQL Editor
-- Adds Razorpay order ID, delivery QR verification token, and verification timestamp
-- columns to existing `public.orders` rows without data loss.
-- ============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS razorpay_order_id text NOT NULL DEFAULT '';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS qr_token text NOT NULL DEFAULT '';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivery_verified_at timestamptz;
