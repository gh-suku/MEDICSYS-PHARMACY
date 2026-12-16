# Medicsys Pharmacy — Owner Action Items & SEO Placeholders (`docs/seo-todo-for-owner.md`)

This document tracks every manual placeholder left for you to fill in across the codebase, plus one-time external tasks (Google Business Profile, local directories, Search Console, Cloudflare settings, and legal review).

---

## 1. Confirmed NAP Values (Already Wired Into Site & Schema)

| Field | Current Value | Where It Appears |
| :--- | :--- | :--- |
| Business Name | `Medicsys Pharmacy` | Header, Footer, `/contact`, `/about`, JSON-LD |
| Street Address | `Satanpur Ward Number 01, Chok NH28, Mahadev Asthan, Post Satanpur, Dist. Samastipur, Bihar 848132` | Footer, `/contact`, `/about`, Checkout/Policies, JSON-LD |
| Phone & WhatsApp | `+91 7254063005` (`7254063005`) | `tel:` & `wa.me` links in Footer, `/contact`, `/about`, JSON-LD |
| Store Hours | `Everyday 8:00 AM to 10:00 PM` | Footer, `/contact`, `/about`, JSON-LD (`08:00`–`22:00`) |
| Coordinates | `25.75212200900229, 85.7757575746452` | `/contact` Google Maps embed & `GeoCoordinates` JSON-LD |
| Emails | `support@medicsyspharmacy.in` / `account@medicsyspharmacy.in` | Footer, `/contact`, Policies, Emails |
| Pharmacist | `Raju Kumar (Reg. No. 42866)` | Footer, `/contact`, `/about`, `/editorial-policy`, `/prescription-medicines` |
| Grievance Officer | `Raju Kumar` (`raju@medicsyspharmacy.in`) | Footer, `/contact`, `/about`, Policies |
| Developer | `Sudhanshu Kumar` (`https://sudhanshu.pixir.in`, `sudhanshu@pixir.in`) | Footer, `/about`, `/contact`, JSON-LD |

---

## 2. Placeholders You Must Replace in Code

Search for `TODO(owner)` across `src/` (primarily centralized in [siteData.js](file:///c:/MEDICSYS-PHARMACY/src/data/siteData.js)):

- **`[DRUG LICENCE NO.]`** — Your Bihar State Pharmacy / Retail Drug Licence number (Form 20 / 21 or 20B / 21B). Update `companyInfo.regulatory.drugLicenceNumber` in `src/data/siteData.js`.
- **`[GSTIN]`** — Your Goods and Services Tax Identification Number. Update `companyInfo.regulatory.gstin` in `src/data/siteData.js`.
- **`Raju Kumar (Reg. No. 42866)`** — Confirmed in `companyInfo.regulatory.pharmacistNameAndReg` in `src/data/siteData.js`.
- **`[GOOGLE BUSINESS PROFILE URL]`** — Share/short URL of your verified Google Business Profile listing (`https://g.page/...` or canonical Maps place link). Update `companyInfo.regulatory.googleBusinessProfileUrl` in `src/data/siteData.js`.
- **`[SOCIAL PROFILES]`** — Instagram (`https://www.instagram.com/medicsys7254063005/`) is already active; replace the remaining placeholder strings inside `companyInfo.socialProfiles` (`facebook`, `youtube`, `linkedin`) in `src/data/siteData.js` with your real `https://...` URLs when ready. Once replaced with live `https://` URLs, footer social buttons automatically link out externally and Phase 4 schema `sameAs` will include them.
- **`[GA4_MEASUREMENT_ID]`** — Replace `companyInfo.analytics.ga4MeasurementId` in `src/data/siteData.js` with your live Google Analytics 4 Measurement ID (`G-XXXXXXXXXX`). Analytics remains strictly consent-gated behind Cookie Consent (`analytics === true`) and tracks `view_item`, `add_to_cart`, `begin_checkout`, `purchase`, `book_consultation`, `book_lab_test`, `upload_prescription`, `click_call`, `click_whatsapp`, `get_directions`, and `ai_referral` (`chatgpt.com`, `perplexity.ai`, `claude.ai`, `gemini.google.com`, `copilot.microsoft.com`).

---

## 3. External Local SEO & Citation Checklist

### Claim & Verify Local Directories (Use Exact Identical NAP)
Always paste the **exact** string below on every directory so Google connects all local citations cleanly:
- **Name:** `Medicsys Pharmacy`
- **Address:** `Satanpur Ward Number 01, Chok NH28, Mahadev Asthan, Post Satanpur, Dist. Samastipur, Bihar 848132`
- **Phone:** `+91 7254063005`
- **Website:** `https://medicsyspharmacy.in`

Recommended Indian local & healthcare directories to claim:
1. **Google Business Profile** (see [google-business-profile-guide.md](file:///c:/MEDICSYS-PHARMACY/docs/google-business-profile-guide.md))
2. **Bing Places for Business** (import directly from GBP or enter manually — feeds Bing + Copilot search)
3. **Justdial** (Pharmacy & Diagnostic Centre categories in Samastipur, Bihar)
4. **Sulekha** (Medical Stores / Diagnostic Centres in Samastipur)
5. **IndiaMART / TradeIndia** (if applicable for local wholesale/OTC storefront visibility)
6. **Practo / Lybrate** (for visiting/consulting clinic doctors listed on `/doctor-consultancy`)
7. **Apple Business Connect** (feeds Apple Maps & Siri citations)

---

## 4. Regulatory / Legal Review Items (India — Drugs and Cosmetics Act & E-Pharmacy Norms)

- **Schedule H / H1 / X Products (`requiresPrescription = true`):** Currently configured under **Option A** — indexed as factual medicine price & pack information with explicit **Prescription Required** labels and without promotional `% OFF` banners or schema `Offer` markup. Have your legal/compliance advisor periodically confirm current CDSCO / State Drug Controller guidelines for online pharmacy product pages.
- **No Unverified Medical Claims:** Ensure Admin-entered product descriptions avoid "guaranteed cure" claims and keep dosages factual.

---

## 5. Cloudflare AI Crawler Setting, Search Console, Bing & IndexNow Setup

### A. Cloudflare AI Crawl Control & Managed `robots.txt` Check
Cloudflare can optionally inject a managed `robots.txt` blocking AI bots at the edge before your Worker responds. To keep your custom `public/robots.txt` (which explicitly allows `OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `Claude-SearchBot`, etc., while blocking private routes):
1. Log into **Cloudflare Dashboard** → select `medicsyspharmacy.in`.
2. Go to **Security → Bots** and **AI Crawl Control / Scrapers** (wording varies by plan).
3. Ensure **Managed `robots.txt`** and **"Block AI Bots" / AI Scrapers & Crawlers** are set to **Do not block / Off** for search & retrieval bots (or allow-listed), so `https://medicsyspharmacy.in/robots.txt` is served verbatim.
4. Confirm by running `curl -s https://medicsyspharmacy.in/robots.txt` — you must see `OAI-SearchBot` and `Sitemap: https://medicsyspharmacy.in/sitemap.xml`, not Cloudflare's auto-generated `Disallow: /` block.
5. If you later want to block **model training** while keeping **AI search**, toggle `Allow: /` → `Disallow: /` only under `GPTBot`, `ClaudeBot`, `Google-Extended`, and `Applebot-Extended` in [public/robots.txt](file:///c:/MEDICSYS-PHARMACY/public/robots.txt).

### B. Google Search Console Verification & Monitoring
1. Verify **Domain Property** (`sc-domain:medicsyspharmacy.in`) via Cloudflare DNS TXT record in Google Search Console.
2. Submit **`https://medicsyspharmacy.in/sitemap.xml`** under **Indexing → Sitemaps** (this index automatically feeds `sitemap-pages.xml`, `sitemap-categories.xml`, and `sitemap-products.xml`).
3. Verify weekly:
   - **Indexing → Pages (Coverage):** Public pages (`200`), private routes (`/admin`, `/checkout`, `/account`, `/scan-qr`, `/login`, `/signup`) excluded with `noindex` (zero errors), unknown URLs returning `404`.
   - **Enhancements / Rich Results:** Check `Pharmacy` (`LocalBusiness`), `Product`, `FAQPage`, `BreadcrumbList`, and `Article` status under Shopping & Enhancements.
   - **Experience → Core Web Vitals:** Confirm Mobile status stays in **Good** (`LCP < 2.5s`, `INP < 200ms`, `CLS < 0.1`).

### C. Bing Webmaster Tools & IndexNow Instant Notification
1. Import your verified Search Console property directly into **Bing Webmaster Tools** (`https://www.bing.com/webmasters`).
2. Confirm **`https://medicsyspharmacy.in/8f3c2e19a47b4d0591e6b83f20c417d9.txt`** returns HTTP `200` (static IndexNow ownership file under [public/8f3c2e19a47b4d0591e6b83f20c417d9.txt](file:///c:/MEDICSYS-PHARMACY/public/8f3c2e19a47b4d0591e6b83f20c417d9.txt)).
3. After each production deploy or major catalog update, run:
   - `npm run seo:indexnow -- --dry-run` (inspect JSON payload locally)
   - `npm run seo:indexnow` (pushes canonical URLs to `https://api.indexnow.org/indexnow` for Bing, Copilot, Yandex, and Seznam).

---

## 6. Optional Visual Contrast Note

- Your brand signature button colors (`#078A3D` primary green and `#F3272F` accent red) are preserved as requested. Technically, white `#FFFFFF` text on `#F3272F` has a contrast ratio of **4.08:1** and on `#078A3D` is **4.46:1** (both just shy of WCAG AA's **4.50:1** threshold for standard body button text). If automated Lighthouse/Accessibility audits flag button contrast later and you wish to hit 100 Accessibility without changing your visual look noticeably, darkening solid button fills slightly (`#BE1E25` / `#067534`) satisfies `4.5:1`.
