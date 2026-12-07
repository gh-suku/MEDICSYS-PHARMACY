# Medicsys Pharmacy — Application & Design System Guide

## 1. What This Application Is
**Medicsys Pharmacy** (`medicsyspharmacy.in`) is a frontend-only React + Vite web application for an Indian online pharmacy and healthcare storefront.

- **Tagline:** Healthy Life. Happier You.
- **Secondary Tagline:** Your Health, Our Priority.
- **Support Email:** `support@medicsyspharmacy.in` (`24 × 7` support desk)
- **Grievance Officer:** Raju Kumar (`raju@medicsyspharmacy.in`)
- **Registered Location:** Satanpur, Samastipur, Bihar 848132
- **Scope:** Frontend UI, interactive state, client-side routing, policy pages, and reusable design-system components. Backend APIs, authentication persistence, database storage, and payment gateways are intentionally deferred.

---

## 2. Single Source of Truth (Do Not Bypass)
1. **Theme Tokens:** `src/theme/theme.js` is the single source of truth for colors, typography, spacing, border radiuses, shadows, transitions, layout dimensions, and breakpoints.
2. **Runtime Injection:** `src/theme/ThemeProvider.jsx` injects all CSS custom properties onto `:root` automatically and computes derived tints, gradients, and shadows from `colors.primary` and `colors.accent`.
3. **Asset Registry:** `src/assets/images.js` is the single source of truth for all image paths inside `public/images/`.

---

## 3. 60–30–10 Color Rule & Exact CSS Variables for New Pages / Features
Always use semantic CSS variables in stylesheets and components. **Never hardcode hex colors, px radiuses, or shadows inside component files.**

| Visual Role | Proportion | CSS Variable(s) to Use | Default Value |
| :--- | :--- | :--- | :--- |
| **Page & Soft Surfaces** | 60% | `--color-background`, `--color-background-soft`, `--color-secondary`, `--color-surface`, `--gradient-card-subtle` | `#FFFFFF` / `#F8FCF8` / `#EFF9F0` |
| **Brand Healthcare Green** | 30% | `--color-primary`, `--color-primary-dark`, `--color-primary-soft`, `--color-primary-tint`, `--color-text-primary` | `#078A3D` / `#075C35` / `#064B32` |
| **Selective Call-to-Action Red** | 10% | `--color-accent`, `--color-accent-dark`, `--color-accent-hover` | `#F3272F` / `#DE2028` |
| **Body Copy & Borders** | — | `--color-text-secondary`, `--color-border`, `--color-border-strong` | `#53665B` / `#DCECE0` |

### Required Tokens for Building Any New Page or Feature
- **Page Wrapper & Section Rhythm:**
  - Wrap page sections with `.section` (or `.section .section--soft`) and `.container` (`max-width: var(--container-width)`).
  - Hero / page headers should use `--gradient-hero` and `.eyebrow-badge` + `.section-title` with selective `<span className="text-accent">...</span>`.
- **Cards & Containers:**
  - Standard cards: `border-radius: var(--radius-lg)` (`24px`), `background: var(--gradient-card-subtle)`, `border: 1px solid var(--color-border)`, `box-shadow: var(--shadow-card)`.
  - Large banners / auth panels / featured split containers: `border-radius: var(--radius-xl)` (`36px`), `background: var(--gradient-banner)`.
  - Pill buttons, tags, and badges: `border-radius: var(--radius-pill)` (`999px`).
- **Interactive Controls & Inputs:**
  - Primary conversion CTA: `.btn .btn--accent` (`--color-accent`) — use sparingly (at most 1–2 per view).
  - Brand actions: `.btn .btn--primary` (`--color-primary`) and `.btn .btn--secondary` (outlined green).
  - Form inputs: `.form-input` (`border-radius: var(--radius-md)`, focus ring `--focus-ring`).
  - Icons: Always import from `lucide-react` or `src/components/IconGlyph.jsx` inside `.icon-circle` (`--color-primary-tint` + `--color-primary`).
- **Spacing & Typography:**
  - Headings: `var(--text-h1)`, `var(--text-h2)`, `var(--text-h3)`, `var(--font-weight-heading)`, `var(--color-text-primary)`.
  - Body text: `var(--text-body)`, `var(--text-small)`, `var(--text-xs)`, `var(--color-text-secondary)`.
  - Spacing scale: `--space-xs` (`4px`), `--space-sm` (`8px`), `--space-md` (`16px`), `--space-lg` (`24px`), `--space-xl` (`32px`), `--space-2xl` (`48px`), `--space-3xl` (`64px`).

---

## 4. Checklist When Adding a New Route or Feature
1. Add route definitions in `src/router/routes.js` (or `src/App.jsx`) and link them cleanly using `<AppLink to="...">`.
2. Reuse `.card`, `.btn`, `.eyebrow-badge`, `.form-input`, `.demo-notice`, and `.icon-circle` from `src/styles/components.css`.
3. Register any new illustrations or photos in `src/assets/images.js`.
4. Update `public/sitemap.xml` and `public/llms.txt` when adding permanent public pages.
5. Verify both desktop (`1440px`) and mobile (`390px`) layouts and run `npm run build`.
