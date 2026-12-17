/**
 * Build-time SEO Prerender Script for Medicsys Pharmacy (`scripts/prerender.mjs`).
 * Generates complete, non-JS crawlable HTML files under `dist/client/__pages/` for:
 *  - Every static public route (Home, Products, Services, Policies)
 *  - Active categories (`/category/:slug`) & products (`/product/:slug`) read via public read-only key
 *  - Dedicated helpful `404.html` page
 * Keeps `dist/client/index.html` cleanly intact as the fallback SPA shell for private/edge routes.
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { STATIC_PUBLIC_ROUTES } from '../src/seo/routeMeta.js';
import {
  resolveSupabaseConfig,
  serializeCategoryRow,
  serializeDoctorRow,
  serializeDoctorSlotRow,
  serializeLabSlotRow,
  serializeLabTestRow,
  serializePhysioServiceRow,
  serializePhysioSlotRow,
  serializeProductRow,
  serializeVaccinationServiceRow,
  serializeVaccinationSlotRow,
  supabaseRestRequest,
} from '../worker/lib/supabase.js';
import {
  injectPrerenderedDocument,
  routeToPrerenderAssetPath,
} from '../worker/lib/seoRewriter.js';
import { buildAllSitemapXmlMap } from '../worker/lib/sitemap.js';
import { buildLlmsFullTxt, buildLlmsTxt } from '../worker/lib/llmsGenerator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
export const PROJECT_ROOT = resolve(__dirname, '..');

function loadPublicEnvVars(rootDir) {
  const allowedKeys = new Set([
    'SUPABASE_URL',
    'supabase_url',
    'SUPABASE_ANON_KEY',
    'SUPABASE_PUBLISHABLE_KEY',
    'supabase_api',
  ]);
  const result = {};

  for (const key of allowedKeys) {
    if (process.env[key]) {
      result[key] = process.env[key];
    }
  }

  const envPath = join(rootDir, '.env');
  if (existsSync(envPath)) {
    const raw = readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      if (!allowedKeys.has(key) || result[key]) continue;
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (val) result[key] = val;
    }
  }

  return result;
}

async function withTimeout(promise, ms, label) {
  let timerId;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timerId);
  }
}

async function fetchPublicBuildCatalog(publicEnv, timeoutMs = 4500) {
  const empty = {
    source: 'offline',
    categories: [],
    products: [],
    doctors: [],
    doctorSlots: [],
    labTests: [],
    labSlots: [],
    physiotherapyServices: [],
    physiotherapySlots: [],
    vaccinationServices: [],
    vaccinationSlots: [],
  };

  if (process.env.MEDICSYS_PRERENDER_OFFLINE === '1') {
    return empty;
  }

  const cfg = resolveSupabaseConfig(publicEnv);
  if (!cfg.url || !cfg.publicKey) {
    return empty;
  }

  try {
    const today = new Date().toISOString().slice(0, 10);
    const [catRows, prodRows, doctorRows, docSlotRows, labRows, labSlotRows, physioRows, physioSlotRows, vacRows, vacSlotRows] = await withTimeout(
      Promise.all([
        supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.publicKey,
          path: 'categories?select=id,name,slug,badge,subtitle,description,image_url,image_path,display_order,is_active,created_at,updated_at&is_active=eq.true&order=display_order.asc,created_at.asc',
        }).catch(() => []),
        supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.publicKey,
          path: 'products?select=id,category_id,name,slug,sku,brand,dosage_form,pack_size,price,mrp,stock_count,requires_prescription,image_url,image_path,description,is_active,created_at,updated_at&is_active=eq.true&order=created_at.desc',
        }).catch(() => []),
        supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.publicKey,
          path: 'doctors?select=id,full_name,slug,specialty,qualification,experience_years,consultation_fee_inr,service_scope,bio,image_url,image_path,is_active,created_at&is_active=eq.true&order=created_at.asc',
        }).catch(() => []),
        supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.publicKey,
          path: `doctor_slots?select=id,doctor_id,slot_date,slot_time,is_booked,booked_at,created_at&slot_date=gte.${today}&is_booked=eq.false&order=slot_date.asc,slot_time.asc`,
        }).catch(() => []),
        supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.publicKey,
          path: 'lab_tests?select=id,doctor_id,name,slug,category,sample_type,price_inr,mrp_inr,report_time,preparation,description,image_url,image_path,is_active,created_at&is_active=eq.true&order=created_at.asc',
        }).catch(() => []),
        supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.publicKey,
          path: `lab_test_slots?select=id,lab_test_id,doctor_id,slot_date,slot_time,is_booked,booked_at,created_at&slot_date=gte.${today}&is_booked=eq.false&order=slot_date.asc,slot_time.asc`,
        }).catch(() => []),
        supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.publicKey,
          path: 'physiotherapy_services?select=id,doctor_id,name,slug,category,therapist_name,session_duration,price_inr,mrp_inr,preparation,description,image_url,image_path,is_active,created_at&is_active=eq.true&order=created_at.asc',
        }).catch(() => []),
        supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.publicKey,
          path: `physiotherapy_slots?select=id,physiotherapy_service_id,doctor_id,slot_date,slot_time,is_booked,booked_at,created_at&slot_date=gte.${today}&is_booked=eq.false&order=slot_date.asc,slot_time.asc`,
        }).catch(() => []),
        supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.publicKey,
          path: 'vaccination_services?select=id,doctor_id,name,slug,category,age_group,dose_info,price_inr,mrp_inr,preparation,description,image_url,image_path,is_active,created_at&is_active=eq.true&order=created_at.asc',
        }).catch(() => []),
        supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.publicKey,
          path: `vaccination_slots?select=id,vaccination_service_id,doctor_id,slot_date,slot_time,is_booked,booked_at,created_at&slot_date=gte.${today}&is_booked=eq.false&order=slot_date.asc,slot_time.asc`,
        }).catch(() => []),
      ]),
      timeoutMs,
      'Public catalog fetch'
    );

    const rawCatList = Array.isArray(catRows) ? catRows : [];
    const rawCategories = rawCatList.map((r) => ({
      ...serializeCategoryRow(r),
      updatedAt: r.updated_at || r.created_at,
    }));
    const categoryMap = new Map(rawCategories.map((c) => [c.id, c]));
    const rawProdList = Array.isArray(prodRows) ? prodRows : [];
    const products = rawProdList.map((r) => ({
      ...serializeProductRow(r, categoryMap),
      updatedAt: r.updated_at || r.created_at,
    }));
    const countMap = new Map();
    for (const prod of products) {
      const key = prod.categoryId || prod.categorySlug;
      countMap.set(key, (countMap.get(key) || 0) + 1);
    }
    const categories = rawCategories.map((cat) => ({
      ...cat,
      productCount: countMap.get(cat.id) ?? countMap.get(cat.slug) ?? 0,
    }));
    const doctors = (Array.isArray(doctorRows) ? doctorRows : []).map(serializeDoctorRow);
    const doctorMap = new Map(doctors.map((d) => [d.id, d]));

    return {
      source: 'public-catalog',
      categories,
      products,
      doctors,
      doctorSlots: (Array.isArray(docSlotRows) ? docSlotRows : []).map(serializeDoctorSlotRow),
      labTests: (Array.isArray(labRows) ? labRows : []).map((r) =>
        serializeLabTestRow(r, doctorMap)
      ),
      labSlots: (Array.isArray(labSlotRows) ? labSlotRows : []).map(serializeLabSlotRow),
      physiotherapyServices: (Array.isArray(physioRows) ? physioRows : []).map((r) =>
        serializePhysioServiceRow(r, doctorMap)
      ),
      physiotherapySlots: (Array.isArray(physioSlotRows) ? physioSlotRows : []).map(
        serializePhysioSlotRow
      ),
      vaccinationServices: (Array.isArray(vacRows) ? vacRows : []).map((r) =>
        serializeVaccinationServiceRow(r, doctorMap)
      ),
      vaccinationSlots: (Array.isArray(vacSlotRows) ? vacSlotRows : []).map(
        serializeVaccinationSlotRow
      ),
    };
  } catch (err) {
    console.warn(`[prerender] Skipping remote catalog snapshot (${err?.message || 'offline'}); rendering static routes.`);
    return empty;
  }
}

export async function runPrerender({
  projectRoot = PROJECT_ROOT,
  distClientDir = join(projectRoot, 'dist', 'client'),
  overrideCatalog = null,
} = {}) {
  const templatePath = join(distClientDir, 'index.html');
  if (!existsSync(templatePath)) {
    throw new Error(`Cannot prerender: missing built template at ${templatePath}`);
  }

  const templateHtml = readFileSync(templatePath, 'utf8');
  const pagesDir = join(distClientDir, '__pages');
  rmSync(pagesDir, { recursive: true, force: true });
  mkdirSync(pagesDir, { recursive: true });

  const catalog =
    overrideCatalog || (await fetchPublicBuildCatalog(loadPublicEnvVars(projectRoot)));

  const routesToRender = [
    ...STATIC_PUBLIC_ROUTES.map((path) => ({ path, statusCode: 200 })),
    ...catalog.categories
      .filter((c) => c?.slug)
      .map((c) => ({ path: `/category/${c.slug}`, statusCode: 200 })),
    ...catalog.products
      .filter((p) => p?.slug)
      .map((p) => ({ path: `/product/${p.slug}`, statusCode: 200 })),
    { path: '/404', statusCode: 404 },
  ];

  const vite = await createServer({
    root: projectRoot,
    configFile: false,
    plugins: [react()],
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });

  const written = [];
  try {
    const { renderPrerenderedPage } = await vite.ssrLoadModule('/src/entry-server.jsx');

    for (const item of routesToRender) {
      const assetPath = routeToPrerenderAssetPath(item.path);
      if (!assetPath) continue;

      const rendered = renderPrerenderedPage({
        pathname: item.path,
        initialCatalog: catalog,
        statusCode: item.statusCode,
      });

      const finalHtml = injectPrerenderedDocument(templateHtml, {
        meta: rendered.meta,
        appHtml: rendered.appHtml,
        initialData: rendered.initialData,
      });

      const relAssetPath = assetPath.replace(/^\/+/, '');
      const fullOutPath = join(distClientDir, relAssetPath);
      mkdirSync(dirname(fullOutPath), { recursive: true });
      writeFileSync(fullOutPath, finalHtml, 'utf8');
      written.push({ path: item.path, file: relAssetPath, statusCode: rendered.statusCode });
    }
  } finally {
    await vite.close();
  }

  const generatedAt = new Date().toISOString();
  const sitemaps = buildAllSitemapXmlMap({
    categories: catalog.categories,
    products: catalog.products,
    lastmod: generatedAt,
  });
  for (const [filename, xml] of Object.entries(sitemaps)) {
    writeFileSync(join(distClientDir, filename), xml, 'utf8');
  }

  writeFileSync(
    join(distClientDir, 'llms.txt'),
    buildLlmsTxt({ categories: catalog.categories, products: catalog.products }),
    'utf8'
  );
  writeFileSync(
    join(distClientDir, 'llms-full.txt'),
    buildLlmsFullTxt({
      categories: catalog.categories,
      products: catalog.products,
      doctors: catalog.doctors,
      labTests: catalog.labTests,
      physiotherapyServices: catalog.physiotherapyServices,
      vaccinationServices: catalog.vaccinationServices,
    }),
    'utf8'
  );

  const manifestPath = join(pagesDir, 'manifest.json');
  writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        generatedAt,
        catalogSource: catalog.source || 'offline',
        categoryCount: catalog.categories.length,
        productCount: catalog.products.length,
        routeCount: written.length,
        routes: written,
      },
      null,
      2
    ),
    'utf8'
  );

  console.log(
    `[prerender] Rendered ${written.length} static/catalog HTML pages (${catalog.categories.length} categories, ${catalog.products.length} products).`
  );
  return written;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(__filename)) {
  runPrerender().catch((err) => {
    console.error('[prerender] Failed:', err);
    process.exit(1);
  });
}
