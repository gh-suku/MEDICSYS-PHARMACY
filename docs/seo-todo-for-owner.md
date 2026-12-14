# Medicsys Pharmacy — Owner Action Items & SEO Placeholders (`docs/seo-todo-for-owner.md`)

This document tracks every manual placeholder left for you to fill in across the codebase, plus one-time external tasks (Google Business Profile, local directories, Search Console, Cloudflare settings, and legal review).

---

## 1. Confirmed NAP Values (Already Wired Into Site & Schema)

| Field | Current Value | Where It Appears |
| :--- | :--- | :--- |
| Business Name | `Medicsys Pharmacy` | Header, Footer, `/contact`, `/about`, JSON-LD |
| Street Address | `Satanpur - Salempur Rd, Ward 01, Satanpur, Samastipur, Bihar 848132` | Footer, `/contact`, `/about`, Checkout/Policies, JSON-LD |
| Phone & WhatsApp | `+91 7254063005` (`7254063005`) | `tel:` & `wa.me` links in Footer, `/contact`, `/about`, JSON-LD |
| Store Hours | `Everyday 8:00 AM to 10:00 PM` | Footer, `/contact`, `/about`, JSON-LD (`08:00`–`22:00`) |
| Coordinates | `25.75212200900229, 85.7757575746452` | `/contact` Google Maps embed & `GeoCoordinates` JSON-LD |
| Emails | `support@medicsyspharmacy.in` / `account@medicsyspharmacy.in` | Footer, `/contact`, Policies, Emails |
| Grievance Officer | `Raju Kumar` (`raju@medicsyspharmacy.in`) | Footer, `/contact`, `/about`, Policies |

---

## 2. Placeholders You Must Replace in Code

Search for `TODO(owner)` across `src/` (primarily centralized in [siteData.js](file:///c:/MEDICSYS-PHARMACY/src/data/siteData.js)):

- **`[DRUG LICENCE NO.]`** — Your Bihar State Pharmacy / Retail Drug Licence number (Form 20 / 21 or 20B / 21B). Update `companyInfo.regulatory.drugLicenceNumber` in `src/data/siteData.js`.
- **`[GSTIN]`** — Your Goods and Services Tax Identification Number. Update `companyInfo.regulatory.gstin` in `src/data/siteData.js`.
- **`[PHARMACIST NAME + REGISTRATION NO.]`** — Registered Pharmacist name and State Pharmacy Council registration number (critical for E-E-A-T and YMYL trust). Update `companyInfo.regulatory.pharmacistNameAndReg` in `src/data/siteData.js`.
- **`[GOOGLE BUSINESS PROFILE URL]`** — Share/short URL of your verified Google Business Profile listing (`https://g.page/...` or canonical Maps place link). Update `companyInfo.regulatory.googleBusinessProfileUrl` in `src/data/siteData.js`.
- **`[SOCIAL PROFILES]`** — Replace placeholder strings inside `companyInfo.socialProfiles` (`facebook`, `youtube`, `instagram`, `linkedin`) in `src/data/siteData.js` with your real `https://...` URLs. Once replaced with live `https://` URLs, footer social buttons automatically link out externally and Phase 4 schema `sameAs` will include them.

*(Note: GA4 Measurement ID and IndexNow setup details will be added here as well when Phase 6 measurement is wired.)*

---

## 3. External Local SEO & Citation Checklist

### Claim & Verify Local Directories (Use Exact Identical NAP)
Always paste the **exact** string below on every directory so Google connects all local citations cleanly:
- **Name:** `Medicsys Pharmacy`
- **Address:** `Satanpur - Salempur Rd, Ward 01, Satanpur, Samastipur, Bihar 848132`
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

## 5. Optional Visual Contrast Note

- Your brand signature button colors (`#078A3D` primary green and `#F3272F` accent red) are preserved as requested. Technically, white `#FFFFFF` text on `#F3272F` has a contrast ratio of **4.08:1** and on `#078A3D` is **4.46:1** (both just shy of WCAG AA's **4.50:1** threshold for standard body button text). If automated Lighthouse/Accessibility audits flag button contrast later and you wish to hit 100 Accessibility without changing your visual look noticeably, darkening solid button fills slightly (`#BE1E25` / `#067534`) satisfies `4.5:1`.
