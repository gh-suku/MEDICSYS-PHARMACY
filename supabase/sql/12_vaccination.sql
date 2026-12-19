-- ============================================================================
-- 12_vaccination.sql — Run in Supabase SQL Editor -> New Query
-- (Requires `public.doctors` from 6_doctors_and_consultations.sql or 00_complete_setup.sql)
-- Creates `public.vaccination_services`, `public.vaccination_slots`, and
-- `public.vaccination_bookings` with single-booking slot locks, clinic/home
-- visit fees (Satanpur up to 15 km), and QR verification support.
-- Safe & 100% idempotent to re-run on existing databases.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS public.vaccination_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid REFERENCES public.doctors(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  category text NOT NULL DEFAULT 'Adult Vaccination',
  age_group text NOT NULL DEFAULT 'All Ages',
  dose_info text NOT NULL DEFAULT 'Single Dose',
  price_inr numeric(10, 2) NOT NULL CHECK (price_inr > 0),
  mrp_inr numeric(10, 2) NOT NULL CHECK (mrp_inr >= price_inr),
  preparation text NOT NULL DEFAULT 'Carry previous immunization card if available',
  description text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '/images/products/medical-devices.svg',
  image_path text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vaccination_services_active
  ON public.vaccination_services (is_active, created_at DESC);

DROP TRIGGER IF EXISTS trg_vaccination_services_updated_at ON public.vaccination_services;
CREATE TRIGGER trg_vaccination_services_updated_at
  BEFORE UPDATE ON public.vaccination_services
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.vaccination_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vaccination_service_id uuid NOT NULL REFERENCES public.vaccination_services(id) ON DELETE CASCADE,
  doctor_id uuid REFERENCES public.doctors(id) ON DELETE SET NULL,
  slot_date date NOT NULL,
  slot_time text NOT NULL CHECK (char_length(trim(slot_time)) BETWEEN 3 AND 60),
  is_booked boolean NOT NULL DEFAULT false,
  booked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (vaccination_service_id, slot_date, slot_time)
);

CREATE INDEX IF NOT EXISTS idx_vaccination_slots_lookup
  ON public.vaccination_slots (vaccination_service_id, slot_date, is_booked);

CREATE TABLE IF NOT EXISTS public.vaccination_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_number text NOT NULL UNIQUE,
  vaccination_service_id uuid NOT NULL REFERENCES public.vaccination_services(id) ON DELETE RESTRICT,
  slot_id uuid NOT NULL UNIQUE REFERENCES public.vaccination_slots(id) ON DELETE RESTRICT,
  doctor_id uuid REFERENCES public.doctors(id) ON DELETE SET NULL,
  patient_name text NOT NULL CHECK (char_length(trim(patient_name)) BETWEEN 2 AND 100),
  patient_phone text NOT NULL CHECK (char_length(trim(patient_phone)) >= 8),
  patient_email text NOT NULL DEFAULT '',
  patient_age integer CHECK (patient_age IS NULL OR (patient_age >= 0 AND patient_age <= 120)),
  visit_mode text NOT NULL DEFAULT 'clinic_visit' CHECK (visit_mode IN ('clinic_visit', 'home_visit')),
  village_name text NOT NULL DEFAULT 'Satanpur',
  address_line text NOT NULL DEFAULT '',
  distance_km numeric(4, 2) NOT NULL DEFAULT 0 CHECK (distance_km >= 0 AND distance_km <= 15),
  vaccine_fee_inr numeric(10, 2) NOT NULL CHECK (vaccine_fee_inr > 0),
  visit_fee_inr numeric(10, 2) NOT NULL DEFAULT 0 CHECK (visit_fee_inr >= 0),
  total_inr numeric(10, 2) NOT NULL CHECK (total_inr > 0),
  notes text NOT NULL DEFAULT '',
  payment_method text NOT NULL CHECK (payment_method IN ('razorpay', 'offline')),
  payment_status text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'failed')),
  payment_reference text NOT NULL DEFAULT '',
  razorpay_order_id text NOT NULL DEFAULT '',
  qr_token text NOT NULL DEFAULT '',
  booking_status text NOT NULL DEFAULT 'confirmed' CHECK (booking_status IN ('confirmed', 'completed', 'cancelled')),
  verified_at timestamptz,
  verified_by text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.vaccination_bookings DROP CONSTRAINT IF EXISTS vaccination_bookings_distance_km_check;
ALTER TABLE public.vaccination_bookings
  ADD CONSTRAINT vaccination_bookings_distance_km_check
  CHECK (distance_km >= 0 AND distance_km <= 15);

CREATE INDEX IF NOT EXISTS idx_vaccination_bookings_created
  ON public.vaccination_bookings (created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_vaccination_bookings_unique_payment_ref
  ON public.vaccination_bookings (payment_reference)
  WHERE payment_reference <> '' AND payment_reference <> 'OFFLINE-PAY';

CREATE UNIQUE INDEX IF NOT EXISTS idx_vaccination_bookings_unique_rzp_order_id
  ON public.vaccination_bookings (razorpay_order_id)
  WHERE razorpay_order_id <> '';

DROP TRIGGER IF EXISTS trg_vaccination_bookings_updated_at ON public.vaccination_bookings;
CREATE TRIGGER trg_vaccination_bookings_updated_at
  BEFORE UPDATE ON public.vaccination_bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.vaccination_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vaccination_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vaccination_bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active vaccination services" ON public.vaccination_services;
CREATE POLICY "Public read active vaccination services"
  ON public.vaccination_services
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "Public read vaccination slots" ON public.vaccination_slots;
CREATE POLICY "Public read vaccination slots"
  ON public.vaccination_slots
  FOR SELECT
  TO anon, authenticated
  USING (true);

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON TABLE public.vaccination_services, public.vaccination_slots TO anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.vaccination_services, public.vaccination_slots, public.vaccination_bookings TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
