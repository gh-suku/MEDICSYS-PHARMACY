# Medicsys Pharmacy — Supabase SQL Editor Setup

Execute the numbered `.sql` files inside `supabase/sql/` **in exact order** inside your Supabase Dashboard (**SQL Editor → New Query**):

1. `1_categories.sql` — Creates `public.categories` table, `set_updated_at()` trigger, and public read RLS policy.
2. `2_products.sql` — Creates `public.products` table linked to `categories`, price/stock constraints, and public read RLS policy.
3. `3_storage_bucket.sql` — Creates the public `medicsys-catalog` Storage bucket (5 MB image limit for JPEG, PNG, WebP, SVG) and public read policy.
4. `4_orders.sql` — Creates `public.orders` and `public.order_items` tables with Satanpur-only `<= 5 km` delivery constraints.
5. `6_doctors_and_consultations.sql` — Creates `public.doctors`, `public.doctor_slots`, and `public.doctor_bookings` for Doctor Consultancy scheduling and single-booking slot blocking.
6. `7_lab_tests.sql` — Creates `public.lab_tests`, `public.lab_test_slots`, and `public.lab_test_bookings` for Lab Test scheduling and bookings.
7. `8_orders_qr_verification.sql` — Upgrades existing `public.orders` tables with delivery QR verification columns.
8. `9_clear_seeded_catalog.sql` — *(Optional)* Removes previously seeded starter categories/products so only Admin-added catalog entries remain.
   *(Note: `5_seed_categories_and_products.sql` is kept for reference only; the live storefront strictly displays Admin-added categories and products.)*
9. `10_prescriptions_and_delivery_staff.sql` — Creates the private `medicsys-prescriptions` bucket, `public.prescriptions`, `public.delivery_staff` (Admin-assigned QR/delivery permissions), and delivery assignment/verification columns on `orders`, `doctor_bookings`, and `lab_test_bookings`.

## Environment Keys Required for Full Admin & Order Persistence

Your `.env` already includes `supabase_url` and `supabase_api` (publishable key for read queries).  
Because Row Level Security (RLS) restricts catalog writes, Storage uploads, and order creation to the server, also add your Supabase **Secret key** (`sb_secret_...` or `service_role` key from **Supabase Dashboard → Project Settings → API Keys**) to `.env` (and Cloudflare Worker secrets for production):

```env
SUPABASE_SECRET_KEY="sb_secret_your_secret_key_here"
```

For Cloudflare Workers production deployment:
```cmd
npx wrangler secret put SUPABASE_SECRET_KEY
```
(And set `supabase_url` / `supabase_api` via `wrangler secret put` or `wrangler.jsonc` vars if not already deployed.)
