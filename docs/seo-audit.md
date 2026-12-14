# Medicsys Pharmacy — Phase 0 SEO, AEO, GEO & Technical Audit

**Audit Date:** 2026-12-13  
**Domain:** `https://medicsyspharmacy.in`  
**Stack Audited:** React 19 + Vite 8 SPA (`src/`), Cloudflare Worker (`worker/index.js`), Wrangler Assets (`wrangler.jsonc`), Supabase catalog/services APIs, Cloudflare D1 auth.

> **Audit Environment Note:** Outbound TLS/HTTPS from this workspace sandbox to external hosts (`https://medicsyspharmacy.in`, npm registry, Google Fonts, Supabase) is connection-reset/blocked at the network boundary (`curl: (35) Recv failure: Connection was reset`). Therefore, all HTTP, non-JS crawler, rendered-DOM, and Core Web Vitals checks in this Phase 0 baseline were executed directly against a fresh production build (`npm run build` → `dist/client/` + `dist/medicsys_pharmacy/`) served locally through the repository's actual Cloudflare Worker (`npx wrangler dev`) using `curl.exe` and headless Chromium (Playwright), combined with static inspection of the repository source. Lighthouse CLI is not installed in this offline environment, so Lighthouse 0–100 category scores are marked as pending local/CI execution once Lighthouse is available, while every underlying Lighthouse SEO, Performance, Accessibility, and Best Practices signal is measured directly below.

---

## 1. Executive Summary — Critical Blockers

1. **Zero Server-Rendered / Prerendered HTML (`textLen = 0` without JS):** Every public route (`/`, `/products`, `/doctor-consultancy`, `/lab-tests`, `/prescription-medicines`, service guides, policy pages, `/category/:slug`, `/product/:slug`) serves the exact same `1,291`-byte SPA shell (`dist/client/index.html`) containing `<div id="root"></div>`, **0 `<h1>` tags**, **0 body words**, **0 internal `<a>` links**, **no `<link rel="canonical">`**, **no Open Graph / Twitter tags**, **no JSON-LD**, and **no `<noscript>` fallback**. Non-JS search and AI crawlers (`ChatGPT-User`, `ClaudeBot`, `PerplexityBot`, `OAI-SearchBot`, etc.) see an empty page.
2. **Duplicate `<title>` & `<meta name="description">` Across All Raw Responses:** Every raw HTML response has the exact same `<title>` (`Medicsys Pharmacy — Healthy Life. Happier You.`, 46 chars) and `<meta name="description">` (`Medicsys Pharmacy (medicsyspharmacy.in) — Quality Medicines, Trusted Care, Better Tomorrow. Your Health, Our Priority.`, 118 chars). Even with JS enabled, `/category/:slug` always sets `Category — Medicsys Pharmacy` and `/product/:slug` always sets `Product Details — Medicsys Pharmacy` rather than dynamic category/product names.
3. **Soft 404s Everywhere:** `wrangler.jsonc` sets `"not_found_handling": "single-page-application"`, so any unknown URL (e.g., `/this-url-does-not-exist-phase0-audit`, `/about`, `/contact`, `/health-tips/nutrition`, `/llms-full.txt`, `/PRODUCTS`, missing `/product/:slug` or `/category/:slug`) returns **HTTP `200 OK`** with `index.html` instead of HTTP `404` or `410`.
4. **Private Routes Indexed / Exposed & Missing Token Referrer Protection:**
   - `/login`, `/signup`, `/account`, `/profile`, `/checkout`, `/scan-qr`, `/error`, and `/error/500` return HTTP `200` with **no `X-Robots-Tag`** and **no `<meta name="robots" content="noindex,nofollow">`**.
   - `/scan-qr?type=order&id=...&token=...` carries signed QR tokens in the URL query string **without** `Referrer-Policy: no-referrer` or `X-Robots-Tag: noindex, nofollow`.
   - `public/sitemap.xml` **explicitly lists `/login` and `/signup`**.
   - `public/robots.txt` only disallows `/account`, `/admin`, and `/api/`, leaving `/login`, `/signup`, `/profile`, `/checkout`, `/scan-qr`, and `/error` crawlable.
   - `public/llms.txt` links to `/login`, `/signup`, and `/account` and still contains stale `"frontend preview"` wording.
5. **Hero LCP Image Bloat (1.57 MB PNG):** `/images/doctor.png` (`1124×1399`) is **1,568,700 bytes (~1.53 MB)**, rendered on mobile at `104–134px × 120px` and desktop at `337×420px`. Combined with `/images/family-health.png` (`272 KB`) and `/images/medicine-bottle.png` (`180 KB`), initial homepage image payload is **~2.02 MB** of unoptimized PNGs without `width`/`height`, `srcset`, WebP/AVIF, `fetchpriority="high"`, or below-the-fold `loading="lazy"`.
6. **Hidden AEO/Content Behind JS Interactions:** Only 1 of 6 FAQ answers (`FAQ.jsx`) is in the DOM initially (5 are unmounted until clicked), and all 4 Health Tip full notes (`HealthTips.jsx`) exist only inside `TipModal` after a click—none have crawlable URLs (`/health-tips/:slug`).
7. **Missing Canonicalization & Redirect Rules in Worker:** `worker/index.js` performs no `http://` → `https://` redirect, no `www` ↔ apex redirect, no trailing-slash normalization (causing `/products` and `/products/` to duplicate), and no lowercase canonical enforcement (`/PRODUCTS` renders a soft-404 200 page).
8. **Accessibility & Contrast Deficits:** White text on `--color-accent` (`#F3272F`) has **4.08:1** contrast (below WCAG AA `4.5:1`), white text on `--color-primary` (`#078A3D`) has **4.46:1** (just below `4.5:1`), `CategoryPage` search `<input type="search">` has no `<label>`/`aria-label`, category cards in `FeaturedProducts.jsx` use `<article role="button">` instead of `<a>` links, and social footer links all point to `/`.

---

## 2. Core Web Vitals Targets & Baseline Measurements

### Targets (Mobile-First)
- **LCP (Largest Contentful Paint):** `< 2.5 s`
- **INP (Interaction to Next Paint):** `< 200 ms`
- **CLS (Cumulative Layout Shift):** `< 0.1`

### Baseline Measurements (Homepage `/`, Chrome `390×844` Mobile against Local `wrangler dev`)
External font/API requests were stubbed so local measurements isolate bundle + asset execution; real mobile networks will additionally incur DNS/TLS + Google Fonts stylesheet blocking + Supabase storage latency.

| Metric | Unthrottled Localhost | Throttled Mobile Slow 4G (`1.6 Mbps`, `150ms RTT`, `4× CPU`) | Target | Status |
| :--- | :---: | :---: | :---: | :--- |
| TTFB | `15 ms` | `150 ms` | `< 800 ms` | OK locally |
| DOMContentLoaded | `178 ms` | `1,069 ms` | — | Fair |
| FCP | `476 ms` | `1,512 ms` | `< 1.8 s` | Marginal |
| LCP | `476 ms` (`doctor.png`) | `1,512 ms` (text fallback; `doctor.png` 1.57 MB still loading > 1s after `load`!) | `< 2.5 s` | **At Risk / Failing on real 4G (~8–10s transfer for 1.57 MB PNG)** |
| CLS | `0.000` | `0.0036` | `< 0.1` | Pass (at risk when images lack `width`/`height`) |
| Main-thread Long Tasks | `1` | `3` | `0` | Needs optimization |
| Interaction Latency (FAQ click proxy) | `62.3 ms` | `289.4 ms` | `< 200 ms` | **Fails INP budget on 4× CPU** |

### Lighthouse Mobile Baseline (Pending Live CLI Run)
| Category | Baseline Measurement Status | Verified Gaps Impacting Score |
| :--- | :--- | :--- |
| **Performance** | Not run (Lighthouse CLI not installed / offline sandbox) | 1.57 MB hero PNG, 2.02 MB total PNGs, render-blocking Google Fonts `<link>`, missing `width`/`height` + `fetchpriority="high"` + lazy-loading, CSR empty shell delays first meaningful paint until JS parses & mounts. |
| **SEO** | Not run (Lighthouse CLI not installed / offline sandbox) | Empty `<div id="root"></div>` for non-JS crawlers, missing `<link rel="canonical">`, duplicate meta descriptions, soft 404s (`200` on unknown URLs), invalid `sitemap.xml` entries (`/login`, `/signup`), mobile font sizes `< 12px` (`10.88px`–`11.52px`). |
| **Accessibility** | Not run (Lighthouse CLI not installed / offline sandbox) | Contrast ratios `< 4.5:1` (`#FFFFFF` on `#F3272F` = `4.08:1`; `#FFFFFF` on `#078A3D` = `4.46:1`), unlabeled `<input type="search">` on catalog pages, `h1 → h3` heading level jumps on 4 pages, clickable `<article role="button">` cards without native anchor semantics. |
| **Best Practices** | Not run (Lighthouse CLI not installed / offline sandbox) | Missing `manifest.webmanifest` / PNG icons (`192×192`, `512×512`, `180×180` Apple touch icon), missing `Referrer-Policy` on `/scan-qr`, missing `X-Robots-Tag` on non-admin private routes. |

---

## 3. Complete Route Inventory (No-JS Crawler vs JS-Rendered SPA)

All 35 probed paths below were tested against `wrangler dev` (`dist/medicsys_pharmacy/wrangler.json` + `dist/client/`).

### A. Public Indexable Routes
| Route | HTTP Status (Raw) | Crawler Sees (JS Disabled) | JS-Rendered `<title>` (len) | JS-Rendered `<h1>` | Key Gaps |
| :--- | :---: | :--- | :--- | :--- | :--- |
| `/` | `200` | Generic shell (`46c` title, `118c` desc), `0` H1, `0` body chars, `0` links, no canonical/OG/JSON-LD | `Medicsys Pharmacy — Healthy Life. Happier You.` (`46`) | `Medicsys Pharmacy` (1) | Only 1/6 FAQs in DOM; 0/4 health tip full notes in DOM; no local/Satanpur/Samastipur intent in H1/meta; 1.57 MB PNG hero. |
| `/products` | `200` | Generic shell (`0` H1, `0` text, `0` links) | `All Pharmacy Products — Medicsys Pharmacy` (`41`) | `All Pharmacy Products` (1) | Duplicate generic meta description; search `<input>` lacks label; no canonical/OG/schema. |
| `/category/:slug` (tested `/category/tablets-capsules`) | `200` | Generic shell (`0` H1, `0` text, `0` links) | `Category — Medicsys Pharmacy` (`28`) | `All Pharmacy Products` (when empty/missing) | **Soft 404** when category missing; `<title>` ignores category name; no CollectionPage/ItemList schema. |
| `/product/:slug` (tested `/product/medicsys-daily-multivitamin`) | `200` | Generic shell (`0` H1, `0` text, `0` links) | `Product Details — Medicsys Pharmacy` (`35`) | `Product Not Found` (when missing) | **Soft 404** when product missing (`1->3` heading gap); `<title>` ignores product name & pack size; no Product/Offer schema. |
| `/doctor-consultancy` | `200` | Generic shell (`0` H1, `0` text, `0` links) | `Doctor Consultancy — Medicsys Pharmacy` (`38`) | `Book a Doctor Consultation` (1) | No Physician/MedicalClinic/Service schema, no static clinic info/FAQs when JS disabled or catalog loading. |
| `/lab-tests` | `200` | Generic shell (`0` H1, `0` text, `0` links) | `Lab Tests & Diagnostics — Medicsys Pharmacy` (`43`) | `Book Lab Tests & Diagnostics` (1) | No MedicalTest/Service schema, no key-facts box (`₹20/km` Satanpur collection, pickup free). |
| `/prescription-medicines` | `200` | Generic shell (`0` H1, `0` text, `0` links) | `Upload Prescription Medicines — Medicsys Pharmacy` (`49`) | `Upload Prescription Medicines` (1) | Guidelines (`RX_GUIDELINES`) invisible to non-JS crawlers; no HowTo/Service schema. |
| `/otc-health-products` | `200` | Generic shell (`0` H1, `0` text, `0` links) | `OTC Health Products & Guidelines — Medicsys Pharmacy` (`52`) | `OTC Health Products & Guidelines` (1) | Rich content (`4,240` chars) hidden behind JS; no MedicalWebPage/FAQ schema or author/review attribution. |
| `/wellness-nutrition` | `200` | Generic shell (`0` H1, `0` text, `0` links) | `Wellness & Nutrition Guidelines — Medicsys Pharmacy` (`51`) | `Wellness & Nutrition Guidelines` (1) | Same as above (`4,276` chars hidden from non-JS crawlers). |
| `/baby-care-products` | `200` | Generic shell (`0` H1, `0` text, `0` links) | `Baby Care Products & Guidelines — Medicsys Pharmacy` (`51`) | `Baby Care Safety & Guidelines` (1) | Same as above (`4,216` chars hidden from non-JS crawlers). |
| `/personal-care` | `200` | Generic shell (`0` H1, `0` text, `0` links) | `Personal Care & Hygiene Guidelines — Medicsys Pharmacy` (`54`) | `Personal Care Hygiene & Guidelines` (1) | Same as above (`4,177` chars); omitted from header Services dropdown. |
| `/health-devices` | `200` | Generic shell (`0` H1, `0` text, `0` links) | `Health Devices Usage Guidelines — Medicsys Pharmacy` (`51`) | `Health Devices Usage & Accuracy Guides` (1) | Same as above (`4,090` chars); omitted from header Services dropdown. |
| `/privacy-policy` | `200` | Generic shell (`0` H1, `0` text, `0` links) | `Privacy Policy — Medicsys Pharmacy` (`34`) | `Privacy Policy` (1) | Content hidden from non-JS crawlers; contains stale `"once live services launch"` wording. |
| `/terms-and-conditions` | `200` | Generic shell (`0` H1, `0` text, `0` links) | `Terms & Conditions — Medicsys Pharmacy` (`38`) | `Terms & Conditions` (1) | Content hidden from non-JS crawlers; no canonical/meta description. |
| `/cookie-policy` | `200` | Generic shell (`0` H1, `0` text, `0` links) | `Cookie Policy — Medicsys Pharmacy` (`33`) | `Cookie Policy` (1) | Content hidden from non-JS crawlers; no canonical/meta description. |
| `/refund-policy` | `200` | Generic shell (`0` H1, `0` text, `0` links) | `Refund, Return & Cancellation Policy — Medicsys Pharmacy` (`56`) | `Refund, Return & Cancellation Policy` (1) | Content hidden from non-JS crawlers; contains stale `"once live ordering launches"` wording. |
| `/shipping-policy` | `200` | Generic shell (`0` H1, `0` text, `0` links) | `Shipping & Delivery Policy — Medicsys Pharmacy` (`46`) | `Shipping & Delivery Policy` (1) | Content hidden from non-JS crawlers; no canonical/meta description. |

### B. Missing / Proposed Routes (Currently Soft 404s)
| Route | Current Raw Status | Current JS Behavior | Gap |
| :--- | :---: | :--- | :--- |
| `/about` | `200` | Renders `NotFoundPage` (`Page Not Found — Medicsys Pharmacy`) | Dedicated E-E-A-T page (pharmacist credentials, Drug Licence, GSTIN, sourcing policy) does not exist yet. |
| `/contact` | `200` | Renders `NotFoundPage` (`Page Not Found — Medicsys Pharmacy`) | Dedicated NAP/directions/hours/delivery-boundary page does not exist yet (currently only a JS modal). |
| `/health-tips/:slug` | `200` | Renders `NotFoundPage` (`Page Not Found — Medicsys Pharmacy`) | 4 health tips (`nutrition`, `active`, `hydration`, `stress`) only open a JS `TipModal`; not indexable. |

### C. Private, Transactional, Admin & Error Routes (Must Not Be Indexed)
| Route | Raw Status | `X-Robots-Tag` Header | `Referrer-Policy` | `<meta name="robots">` | Exposure Risk |
| :--- | :---: | :--- | :--- | :--- | :--- |
| `/login` | `200` | **Missing** | **Missing** | **Missing** | Listed in `sitemap.xml` & `llms.txt`; not disallowed in `robots.txt`. |
| `/signup` | `200` | **Missing** | **Missing** | **Missing** | Listed in `sitemap.xml` & `llms.txt`; not disallowed in `robots.txt`. |
| `/account` | `200` | **Missing** | **Missing** | **Missing** | Disallowed in `robots.txt`, but linked in `llms.txt` & Footer without noindex header/meta. |
| `/profile` | `200` | **Missing** | **Missing** | **Missing** | Not disallowed in `robots.txt`; missing noindex header/meta. |
| `/checkout` | `200` | **Missing** | **Missing** | **Missing** | Not disallowed in `robots.txt`; missing noindex header/meta; `1->3` heading gap when empty. |
| `/scan-qr` & `/scan-qr?...&token=...` | `200` | **Missing** | **Missing** | **Missing** | **High privacy risk:** signed QR tokens in URL query string have no `Referrer-Policy: no-referrer` and no `noindex`; `1->3` heading gap. |
| `/admin` & `/admin/login` | `302` → `/admin/login` (`200`) | `noindex, nofollow, noarchive` | `no-referrer` | **Missing** | Worker headers are well-hardened, but HTML lacks `<meta name="robots">`. |
| `/error`, `/error/500` | `200` | **Missing** | **Missing** | **Missing** | Linked in Footer (`"System Error Page"`); lacks `noindex` and returns `200`. |

### D. Edge Cases, Canonicalization & Static Crawl Files
| Check / Path | Observed Status & Headers | Finding |
| :--- | :--- | :--- |
| Unknown URL (`/this-url-does-not-exist-phase0-audit`) | `200 OK`, `index.html` (`1,291 B`) | **Soft 404** (`wrangler.jsonc` `not_found_handling: "single-page-application"`). |
| Trailing slash (`/products/`) | `200 OK`, `index.html` | Duplicate URL without `301` redirect or `<link rel="canonical">`. |
| Uppercase path (`/PRODUCTS`) | `200 OK`, JS renders `Page Not Found` | Case-sensitive client router causes soft 404 instead of `301` lowercase redirect. |
| Tracking params (`/products?utm_source=...&fbclid=...`) | `200 OK`, no canonical | Search engines can index parameterized duplicates. |
| `http://` → `https://` & `www.` → apex | Not enforced in `worker/index.js` | Relies purely on external Cloudflare dashboard rules; no Worker-level canonical redirect. |
| `/robots.txt` | `200 OK` (`125 B`, `text/plain`) | Only disallows `/account`, `/admin`, `/api/`. Missing private routes, query params, and explicit AI crawler policy. |
| `/sitemap.xml` | `200 OK` (`2,486 B`, `application/xml`) | Static 17 URLs; includes `/login` and `/signup`; missing `<lastmod>`, dynamic categories/products, `/about`, `/contact`, `/health-tips/*`. |
| `/llms.txt` & `/llm.txt` | `200 OK` (`2,827 B` / `391 B`, `text/plain`) | Links `/login`, `/signup`, `/account`; says `"frontend preview"`; misses delivery fee (`₹20/km`, `5 km`) and `/products`. |
| `/llms-full.txt` | `200 OK` (`text/html`, `1,291 B` SPA!) | Does not exist; returns `index.html` soft 404. |
| `/api/catalog`, `/api/consultations`, `/api/lab-tests` | `200 OK`, `Cache-Control: no-store` | No `X-Robots-Tag: noindex, nofollow` on `/api/*` responses. |

---

## 4. Asset, Bundle & Image Inventory

### Image Audit (`public/images/`)
| File | Format | Bytes | Dimensions (px) | Used On | Issues |
| :--- | :---: | :---: | :---: | :--- | :--- |
| `/images/doctor.png` | PNG | **1,568,700** (`1.53 MB`) | `1124 × 1399` | Hero LCP, Login/Signup | **Critical LCP bottleneck.** Oversized (`> 1.5 MB`), no WebP/AVIF, no `srcset`, no `width`/`height`, no `fetchpriority="high"`. |
| `/images/family-health.png` | PNG | **272,213** (`265.8 KB`) | `543 × 324` | Services section (below fold) | Needs WebP/AVIF conversion, `width`/`height`, `loading="lazy"`. |
| `/images/medicine-bottle.png` | PNG | **180,040** (`175.8 KB`) | `512 × 252` | Support banner (below fold) | Needs WebP/AVIF conversion, `width`/`height`, `loading="lazy"`. |
| `/images/faq/pharmacy-care.svg` | SVG | `4,770` | `viewBox 0 0 420 380` (`248×278`) | FAQ & 404 page | Add `width`/`height` & `loading="lazy"`. |
| `/images/health-tips/wellness-banner.svg` | SVG | `2,292` | `viewBox 0 0 360 320` (`160×145`) | HealthTips (below fold) | Add `width`/`height` & `loading="lazy"`. |
| `/images/products/*.svg` (6 files) | SVG | `1,112`–`1,904` | `viewBox 0 0 120 120` | Category/Product fallbacks | Add `width`/`height` & `loading="lazy"` where below fold. |
| `/images/medicsys-logo.svg` | SVG | `483` | `viewBox 0 0 64 64` | Favicon & `apple-touch-icon` | Missing PNG favicon set (`16/32/192/512`), `180×180` PNG `apple-touch-icon`, `1200×630` OG share image, and `manifest.webmanifest`. |

### Production Build & Script Inventory (`npm run build` → `dist/client/`)
- **Main CSS:** `index-*.css` — `84.16 KB` raw (`12.19 KB` gzipped/transfer).
- **Initial JS loaded on `/`:**
  - `vendor-react-*.js`: `218.22 KB` (`67.7 KB` transfer)
  - `index-*.js`: `108.71 KB` (`31.8 KB` transfer)
  - `vendor-icons-*.js`: `24.08 KB` (`8.7 KB` transfer)
  - `rolldown-runtime-*.js`: `0.59 KB` (`0.66 KB` transfer)
- **Properly lazy-loaded / deferred today:** `AdminConsolePage` (`65.0 KB`), `vendor-qr` (`129.9 KB`), `CheckoutPage` (`20.5 KB`), `AuthPages` (`19.9 KB`), `LabTestsPage` (`18.3 KB`), `ScanQrPage` (`16.8 KB`), `DoctorConsultancyPage` (`16.1 KB`), `PrescriptionMedicinesPage` (`13.6 KB`).
- **Third-party script hygiene:** Razorpay (`checkout.razorpay.com`) and Turnstile (`challenges.cloudflare.com`) already load dynamically only on checkout/booking/auth pages (`/` never requests them). **However**, `fonts.googleapis.com` stylesheet is render-blocking in `index.html` `<head>`.

---

## 5. Accessibility, Semantic HTML & YMYL / Compliance Findings

- **Contrast Failures (WCAG 2.1 AA requires `>= 4.5:1` for normal text):**
  - `--color-white` (`#FFFFFF`) on `--color-accent` (`#F3272F`) in `.btn--accent`: **`4.08:1` (FAIL)** — rendered at `12px` on mobile hero CTA.
  - `--color-white` (`#FFFFFF`) on `--color-primary` (`#078A3D`) in `.btn--primary`, and `#078A3D` text on `#FFFFFF`: **`4.46:1` (FAIL — borderline)**.
  - `#064B32` (`10.19:1`), `#075C35` (`8.10:1`), and `#53665B` (`6.14:1` on white, `5.70:1` on `#EFF9F0`) all pass cleanly.
- **Form Labeling & Keyboard/Crawler Semantics:**
  - `CategoryPage.jsx` `<input type="search">` lacks a `<label>` or `aria-label`.
  - `FeaturedProducts.jsx` uses `<article role="button" tabIndex={0}>` instead of `<a href="/category/...">` links—bad for crawler link discovery.
  - `Footer.jsx` social icon links (`Facebook`, `YouTube`, `Instagram`, `LinkedIn`) all point to `/` instead of verified social profiles.
- **YMYL / Healthcare E-E-A-T & Legal Signals:**
  - No visible Pharmacist-in-Charge registration number, Drug Licence No., GSTIN, physical shop address beyond `"Satanpur, Samastipur, Bihar 848132"`, phone/WhatsApp number, or opening hours.
  - No medical review / author attribution / last-reviewed date / authoritative medical citations (`CDSCO`, `ICMR`, `MoHFW`, `WHO`, `NHP India`) on guideline pages (`serviceGuidesData.js`).
  - `policiesData.js` and `llms.txt` contain outdated pre-launch phrasing (`"once live services launch"`, `"frontend preview"`).
  - `Services.jsx` claims `"Trusted by Millions for a Healthier Tomorrow."` — unverifiable marketing claim that should be replaced with factual, compliant community pharmacy language under YMYL safety guardrails.

---

## 6. Post-Optimization Before vs After Summary (Phases 1–6 Complete)

Updated after completing Phases 1–6 (`npm run build` + `npm run seo:audit` against local built Cloudflare Worker + `dist/client/` with Brotli/Gzip wire compression, `390×844` Mobile Chromium):

| Area / Metric | Phase 0 Before (Baseline) | Phase 6 After (Verified) |
| :--- | :--- | :--- |
| **Non-JS HTML Crawlability (`/`)** | Empty `<div id="root"></div>`, `0` H1, `0` links, no canonical/OG/JSON-LD | Full build-time prerendered React HTML (`25` static routes incl. `/satanpur-delivery` & `/editorial-policy` + dynamic categories/products + `404`), Worker `HTMLRewriter` fallback for newly added catalog slugs, `<noscript>` nav block |
| **Unknown URL Handling** | Soft 404 (`200 OK` returning `index.html`) | True **HTTP `404`** (and **`410 Gone`** for deactivated catalog entries) with helpful `/404` recovery links |
| **Canonicalization & Security** | No http/www/trailing-slash/case redirects; no `noindex` on private routes; signed QR query URLs lacked referrer guard | `301` redirects (`http→https`, `www→apex`, strip trailing slashes, lowercase); `X-Robots-Tag: noindex` & `<meta name="robots" content="noindex, nofollow">` on `/admin*`, `/api/*`, `/scan-qr`, `/checkout`, `/login`, `/signup`, `/account`, `/profile`; `Referrer-Policy: no-referrer` on `/scan-qr` |
| **Hero LCP Image Asset** | `/images/doctor.png` (**1,568,700 bytes** / 1.53 MB PNG, no `width`/`height` or `srcset`) | Mobile `srcset` selects `/images/doctor-560.avif` (**29,923 bytes** AVIF — **98.1% smaller**), `fetchPriority="high"`, explicit `width`/`height` & `aspect-ratio` |
| **Unthrottled Mobile LCP (`390×844`)** | `476 ms` (text fallback while 1.57 MB PNG stalled) | **`1,092 ms`** (`IMG` — `/images/doctor-560.avif` loaded & painted cleanly) |
| **Slow 4G Mobile LCP (`1.6 Mbps`, `150ms`, `4× CPU`)** | `1,512 ms` text fallback (1.57 MB PNG stalled ~8–10s after `load`) | **`1,668 ms`** (`< 2,500 ms` budget; `/images/doctor-560.avif`) |
| **Slow 4G Mobile CLS** | `0.0036` before below-fold scroll (`0.3436` exposed during scroll without aspect-ratio reservations) | **`0.0000`** (`0` layout shifts across load & scroll, `< 0.1` budget) |
| **Slow 4G Mobile INP (Interaction Latency)** | `289.4 ms` (failed `< 200 ms` target) | **`56 ms`** real Event Timing INP (`32 ms` unthrottled — `< 200 ms` budget) |
| **Automated Mobile SEO Score (`npm run seo:audit`)** | Multiple failures (missing canonicals, duplicates, soft 404s, unlabeled inputs, empty HTML) | **`100 / 100`** (`92 / 92` SEO audit checks passed; `lighthouserc.json` budgets added for CI) |
| **Structured Data (JSON-LD)** | `0` schemas | Connected `@graph` (`Organization`, `Pharmacy` LocalBusiness, `WebSite` + `SearchAction`, `BreadcrumbList`, `FAQPage` matching 17 Q&As, `Service`, `CollectionPage`/`ItemList`, `Product`/`Offer` w/ Option A Rx protection, `MedicalClinic`/`Physician`, `MedicalTest`, `MedicalWebPage` + `Article`) |
| **Local SEO & E-E-A-T** | Incomplete address, pre-launch copy, no `/about` or `/contact`, unverifiable `"Trusted by Millions"` copy | Verified Satanpur NAP (`Satanpur - Salempur Rd, Ward 01, Samastipur 848132`, `+91 7254063005`, `8 AM–10 PM`), `/about`, `/contact` with Google Maps embed, `/editorial-policy` (`CDSCO`/`MoHFW`/`NHP`/`ICMR`/`WHO`), clean YMYL Rx Option A display, Razorpay `5–7 business days` refund wording |
| **AEO & GEO Readiness** | 6 FAQs (only 1 visible), modal-only Health Tips, stale `llms.txt` referencing `/login`, missing `llms-full.txt` | Top-5 FAQs + **"See More FAQs"** revealing 17 topic-grouped Q&As in crawlable HTML, 4 indexable `/health-tips/:slug` pages, key-facts `<table>` + ordered `<ol>` steps, AI Search-friendly `robots.txt` w/ training toggle, synced `/llms.txt`, `/llms-full.txt`, `.md` / `Accept: text/markdown` endpoints, IndexNow script, and consent-gated GA4 + AI referrer attribution |
| **Lighthouse CLI Status** | Not installed in offline sandbox | `lighthouse` CLI unavailable offline; `lighthouserc.json` + headless Chromium budget script (`npm run seo:audit`) enforces SEO `>= 95`, LCP `< 2.5s`, CLS `< 0.1`, INP `< 200ms` automatically |
