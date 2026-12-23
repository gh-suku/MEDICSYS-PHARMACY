/**
 * Tab-Scoped Paginated Admin List, Count-Only Overview & Lightweight Picker APIs
 * (`worker/routes/adminPaged.js`).
 *
 * Ensures the Admin Console never pulls hundreds of categories, products, slots,
 * bookings, orders, private prescriptions, or users in one monolithic payload.
 * Default page size is strictly 3 (`limit=3`, max `50`).
 */

import { serializeAdmin } from '../lib/db.js';
import { adminErrorResponse, adminJsonResponse } from '../lib/http.js';
import { createQrVerificationToken, buildQrScanUrl, resolvePublicOrigin } from '../lib/qr.js';
import {
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  parsePaginationParams,
  sanitizePostgrestSearchTerm,
} from '../lib/queryCache.js';
import {
  isMissingColumnError,
  isMissingRelationError,
  resolveSupabaseConfig,
  serializeCategoryRow,
  serializeDeliveryStaffRow,
  serializeDoctorBookingRow,
  serializeDoctorRow,
  serializeDoctorSlotRow,
  serializeLabBookingRow,
  serializeLabSlotRow,
  serializeLabTestRow,
  serializePhysioBookingRow,
  serializePhysioServiceRow,
  serializePhysioSlotRow,
  serializePrescriptionRow,
  serializeProductRow,
  serializeVaccinationBookingRow,
  serializeVaccinationServiceRow,
  serializeVaccinationSlotRow,
  SUPABASE_CATALOG_BUCKET,
  supabaseCountRows,
  supabasePagedRestRequest,
  supabaseRestRequest,
} from '../lib/supabase.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeCount(cfg, path, useSecret = false) {
  const apiKey = useSecret ? cfg.secretKey : cfg.readKey;
  if (!cfg.url || !apiKey) return Promise.resolve(null);
  return supabaseCountRows({ url: cfg.url, apiKey, path })
    .then((n) => ({ ok: true, count: Number(n || 0) }))
    .catch(() => ({ ok: false, count: 0 }));
}

async function fetchRowMapByIds({ cfg, table, select, ids, useSecret = false, serialize }) {
  const uniqueIds = [...new Set(ids.filter((id) => typeof id === 'string' && UUID_REGEX.test(id)))];
  const map = new Map();
  if (uniqueIds.length === 0) return map;
  const apiKey = useSecret ? cfg.secretKey : cfg.readKey;
  if (!apiKey) return map;

  const rows = await supabaseRestRequest({
    url: cfg.url,
    apiKey,
    path: `${table}?select=${select}&id=in.(${uniqueIds.join(',')})&limit=${uniqueIds.length}`,
  }).catch(() => []);

  for (const row of Array.isArray(rows) ? rows : []) {
    const item = serialize ? serialize(row) : row;
    map.set(item.id, item);
  }
  return map;
}

async function attachDispatchQr(row, origin, env) {
  if (!row) return row;
  const { qr_token: _omitQrToken, ...safeRow } = row;
  if (
    safeRow.fulfillment_type !== 'delivery' ||
    !safeRow.order_number ||
    safeRow.order_status === 'completed' ||
    safeRow.order_status === 'cancelled'
  ) {
    return safeRow;
  }
  const dispatchQrToken = await createQrVerificationToken({
    kind: 'order',
    refNumber: safeRow.order_number,
    customerName: safeRow.customer_name,
    stage: 'dispatch',
    env,
  });
  return {
    ...safeRow,
    dispatch_qr_token: dispatchQrToken,
    dispatch_qr_url: buildQrScanUrl({
      origin,
      kind: 'order',
      refNumber: safeRow.order_number,
      customerName: safeRow.customer_name,
      token: dispatchQrToken,
      stage: 'dispatch',
    }),
  };
}

/**
 * Ultra-lightweight KPI overview (`GET /api/admin/overview?countsOnly=1`):
 * transfers 0 table rows and 0 images — uses exact DB counts (`limit=0`, `Prefer: count=exact`).
 */
export async function handleAdminCountsOverview(env, session, db) {
  const cfg = resolveSupabaseConfig(env);
  let registeredUsers = 0;

  if (db) {
    try {
      const row = await db.prepare('SELECT COUNT(*) AS cnt FROM users').first();
      registeredUsers = Number(row?.cnt || 0);
    } catch {
      registeredUsers = 0;
    }
  }

  let tablesReady = false;
  let servicesTablesReady = false;
  let physiotherapyTablesReady = false;
  let vaccinationTablesReady = false;
  let prescriptionsTablesReady = false;
  let deliveryStaffTablesReady = false;
  let supabaseError = '';

  const counts = {
    categories: 0,
    products: 0,
    orders: 0,
    doctors: 0,
    doctorSlots: 0,
    doctorBookings: 0,
    labTests: 0,
    labSlots: 0,
    labBookings: 0,
    physiotherapyServices: 0,
    physiotherapySlots: 0,
    physiotherapyBookings: 0,
    vaccinationServices: 0,
    vaccinationSlots: 0,
    vaccinationBookings: 0,
    prescriptions: 0,
    prescriptionsNew: 0,
    deliveryStaff: 0,
    deliveryStaffActive: 0,
    registeredUsers,
  };

  if (cfg.hasReadAccess) {
    const [
      catRes,
      prodRes,
      orderRes,
      docRes,
      docSlotRes,
      docBookRes,
      labRes,
      labSlotRes,
      labBookRes,
      physioRes,
      physioSlotRes,
      physioBookRes,
      vacRes,
      vacSlotRes,
      vacBookRes,
      rxRes,
      rxNewRes,
      staffRes,
      staffActiveRes,
    ] = await Promise.all([
      safeCount(cfg, 'categories?select=id'),
      safeCount(cfg, 'products?select=id'),
      cfg.hasWriteAccess ? safeCount(cfg, 'orders?select=id', true) : Promise.resolve(null),
      safeCount(cfg, 'doctors?select=id'),
      safeCount(cfg, 'doctor_slots?select=id'),
      cfg.hasWriteAccess ? safeCount(cfg, 'doctor_bookings?select=id', true) : Promise.resolve(null),
      safeCount(cfg, 'lab_tests?select=id'),
      safeCount(cfg, 'lab_test_slots?select=id'),
      cfg.hasWriteAccess ? safeCount(cfg, 'lab_test_bookings?select=id', true) : Promise.resolve(null),
      safeCount(cfg, 'physiotherapy_services?select=id'),
      safeCount(cfg, 'physiotherapy_slots?select=id'),
      cfg.hasWriteAccess ? safeCount(cfg, 'physiotherapy_bookings?select=id', true) : Promise.resolve(null),
      safeCount(cfg, 'vaccination_services?select=id'),
      safeCount(cfg, 'vaccination_slots?select=id'),
      cfg.hasWriteAccess ? safeCount(cfg, 'vaccination_bookings?select=id', true) : Promise.resolve(null),
      cfg.hasWriteAccess ? safeCount(cfg, 'prescriptions?select=id', true) : Promise.resolve(null),
      cfg.hasWriteAccess ? safeCount(cfg, 'prescriptions?select=id&status=eq.submitted', true) : Promise.resolve(null),
      cfg.hasWriteAccess ? safeCount(cfg, 'delivery_staff?select=id', true) : Promise.resolve(null),
      cfg.hasWriteAccess
        ? safeCount(cfg, 'delivery_staff?select=id&is_active=eq.true&can_scan_qr=eq.true', true)
        : Promise.resolve(null),
    ]);

    tablesReady = Boolean(catRes?.ok && prodRes?.ok);
    servicesTablesReady = Boolean(docRes?.ok && labRes?.ok);
    physiotherapyTablesReady = Boolean(physioRes?.ok);
    vaccinationTablesReady = Boolean(vacRes?.ok);
    prescriptionsTablesReady = Boolean(rxRes?.ok);
    deliveryStaffTablesReady = Boolean(staffRes?.ok);

    counts.categories = catRes?.count || 0;
    counts.products = prodRes?.count || 0;
    counts.orders = orderRes?.count || 0;
    counts.doctors = docRes?.count || 0;
    counts.doctorSlots = docSlotRes?.count || 0;
    counts.doctorBookings = docBookRes?.count || 0;
    counts.labTests = labRes?.count || 0;
    counts.labSlots = labSlotRes?.count || 0;
    counts.labBookings = labBookRes?.count || 0;
    counts.physiotherapyServices = physioRes?.count || 0;
    counts.physiotherapySlots = physioSlotRes?.count || 0;
    counts.physiotherapyBookings = physioBookRes?.count || 0;
    counts.vaccinationServices = vacRes?.count || 0;
    counts.vaccinationSlots = vacSlotRes?.count || 0;
    counts.vaccinationBookings = vacBookRes?.count || 0;
    counts.prescriptions = rxRes?.count || 0;
    counts.prescriptionsNew = rxNewRes?.count || 0;
    counts.deliveryStaff = staffRes?.count || 0;
    counts.deliveryStaffActive = staffActiveRes?.count || 0;
  }

  if (cfg.invalidSecretKey) {
    supabaseError =
      'SUPABASE_SECRET_KEY is set to a publishable/anon key instead of a server secret key (sb_secret_... or service_role JWT).';
  }

  return adminJsonResponse({
    ok: true,
    countsOnly: true,
    admin: serializeAdmin(session.admin),
    supabase: {
      urlConfigured: Boolean(cfg.url),
      hasReadAccess: cfg.hasReadAccess,
      hasWriteAccess: cfg.hasWriteAccess,
      tablesReady,
      servicesTablesReady,
      physiotherapyTablesReady,
      vaccinationTablesReady,
      prescriptionsTablesReady,
      deliveryStaffTablesReady,
      bucketName: SUPABASE_CATALOG_BUCKET,
      error: supabaseError,
    },
    counts,
    security: {
      turnstileProtected: Boolean(env?.TURNSTILE_SECRET_KEY),
      isolatedAdminSession: true,
      cliProvisionedOnly: true,
    },
  });
}

function buildSearchFilter(cleanQ, fields) {
  if (!cleanQ) return '';
  const encoded = encodeURIComponent(`*${cleanQ}*`);
  return `or=(${fields.map((f) => `${f}.ilike.${encoded}`).join(',')})`;
}

/**
 * Tab-scoped paginated Admin list endpoint (`GET /api/admin/list/:resource?offset=0&limit=3&q=...`).
 */
export async function handleAdminPaginatedList(resource, request, db, env) {
  const url = new URL(request.url);
  const { limit, offset } = parsePaginationParams(url.searchParams, {
    defaultLimit: DEFAULT_PAGE_LIMIT,
    maxLimit: MAX_PAGE_LIMIT,
  });
  const cleanQ = sanitizePostgrestSearchTerm(url.searchParams.get('q') || '');

  if (resource === 'users') {
    if (!db) {
      return adminJsonResponse({
        ok: true,
        resource,
        items: [],
        total: 0,
        offset,
        limit,
        hasMore: false,
        tablesReady: true,
      });
    }
    try {
      const likeTerm = cleanQ ? `%${cleanQ}%` : '';
      const countRow = cleanQ
        ? await db
            .prepare(
              'SELECT COUNT(*) AS cnt FROM users WHERE full_name LIKE ? OR email LIKE ? OR phone LIKE ?'
            )
            .bind(likeTerm, likeTerm, likeTerm)
            .first()
        : await db.prepare('SELECT COUNT(*) AS cnt FROM users').first();
      const total = Number(countRow?.cnt || 0);

      const res = cleanQ
        ? await db
            .prepare(
              `SELECT id, full_name, email, phone, email_verified, created_at
               FROM users
               WHERE full_name LIKE ? OR email LIKE ? OR phone LIKE ?
               ORDER BY created_at DESC
               LIMIT ? OFFSET ?`
            )
            .bind(likeTerm, likeTerm, likeTerm, limit, offset)
            .all()
        : await db
            .prepare(
              `SELECT id, full_name, email, phone, email_verified, created_at
               FROM users
               ORDER BY created_at DESC
               LIMIT ? OFFSET ?`
            )
            .bind(limit, offset)
            .all();

      const items = (Array.isArray(res?.results) ? res.results : []).map((u) => ({
        id: u.id,
        fullName: u.full_name,
        email: u.email,
        phone: u.phone,
        emailVerified: Boolean(u.email_verified),
        createdAt: u.created_at,
      }));
      return adminJsonResponse({
        ok: true,
        resource,
        items,
        total,
        offset,
        limit,
        hasMore: offset + items.length < total,
        tablesReady: true,
      });
    } catch {
      return adminJsonResponse({
        ok: true,
        resource,
        items: [],
        total: 0,
        offset,
        limit,
        hasMore: false,
        tablesReady: false,
      });
    }
  }

  const cfg = resolveSupabaseConfig(env);
  const needsWrite = new Set([
    'orders',
    'doctor-bookings',
    'lab-bookings',
    'physiotherapy-bookings',
    'vaccination-bookings',
    'prescriptions',
    'delivery-staff',
  ]).has(resource);

  if (needsWrite ? !cfg.hasWriteAccess : !cfg.hasReadAccess) {
    return adminJsonResponse({
      ok: true,
      resource,
      items: [],
      total: 0,
      offset,
      limit,
      hasMore: false,
      tablesReady: false,
    });
  }

  const apiKey = needsWrite ? cfg.secretKey : cfg.readKey;
  const origin = resolvePublicOrigin(request);

  const emptyResult = (tablesReady = false) =>
    adminJsonResponse({
      ok: true,
      resource,
      items: [],
      total: 0,
      offset,
      limit,
      hasMore: false,
      tablesReady,
    });

  const makePageResponse = (items, page) => {
    const total = page.hasExactCount ? page.total : offset + items.length;
    const hasMore = page.hasExactCount ? offset + items.length < total : items.length >= limit;
    return adminJsonResponse({
      ok: true,
      resource,
      items,
      total,
      offset,
      limit,
      hasMore,
      tablesReady: true,
    });
  };

  try {
    if (resource === 'categories') {
      const f = buildSearchFilter(cleanQ, ['name', 'slug', 'badge']);
      const page = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey,
        path: `categories?select=id,name,slug,badge,subtitle,description,image_url,image_path,display_order,is_active,created_at${f ? `&${f}` : ''}&order=display_order.asc,created_at.asc&limit=${limit}&offset=${offset}`,
      });
      return makePageResponse(page.rows.map(serializeCategoryRow), page);
    }

    if (resource === 'products') {
      const f = buildSearchFilter(cleanQ, ['name', 'brand', 'sku', 'slug']);
      const page = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey,
        path: `products?select=id,category_id,name,slug,sku,brand,dosage_form,pack_size,price,mrp,stock_count,requires_prescription,image_url,image_path,description,is_active,created_at${f ? `&${f}` : ''}&order=created_at.desc&limit=${limit}&offset=${offset}`,
      });
      const catMap = await fetchRowMapByIds({
        cfg,
        table: 'categories',
        select: 'id,name,slug,image_url',
        ids: page.rows.map((r) => r.category_id),
        serialize: serializeCategoryRow,
      });
      return makePageResponse(page.rows.map((r) => serializeProductRow(r, catMap)), page);
    }

    if (resource === 'orders') {
      const f = buildSearchFilter(cleanQ, ['order_number', 'customer_name', 'customer_phone']);
      let page;
      try {
        page = await supabasePagedRestRequest({
          url: cfg.url,
          apiKey,
          path: `orders?select=id,order_number,customer_name,customer_phone,fulfillment_type,payment_method,payment_status,payment_reference,village_name,address_line,distance_km,subtotal_inr,delivery_fee_inr,total_inr,order_status,assigned_delivery_email,assigned_delivery_name,delivery_verified_at,delivery_verified_by,created_at${f ? `&${f}` : ''}&order=created_at.desc&limit=${limit}&offset=${offset}`,
        });
      } catch (orderErr) {
        if (isMissingColumnError(orderErr)) {
          page = await supabasePagedRestRequest({
            url: cfg.url,
            apiKey,
            path: `orders?select=id,order_number,customer_name,customer_phone,fulfillment_type,payment_method,payment_status,payment_reference,village_name,address_line,distance_km,subtotal_inr,delivery_fee_inr,total_inr,order_status,created_at${f ? `&${f}` : ''}&order=created_at.desc&limit=${limit}&offset=${offset}`,
          });
        } else {
          throw orderErr;
        }
      }
      const items = await Promise.all(page.rows.map((row) => attachDispatchQr(row, origin, env)));
      return makePageResponse(items, page);
    }

    if (resource === 'doctors') {
      const f = buildSearchFilter(cleanQ, ['full_name', 'specialty', 'qualification']);
      const page = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey,
        path: `doctors?select=id,full_name,slug,specialty,qualification,experience_years,consultation_fee_inr,service_scope,bio,image_url,image_path,is_active,created_at${f ? `&${f}` : ''}&order=created_at.desc&limit=${limit}&offset=${offset}`,
      });
      return makePageResponse(page.rows.map(serializeDoctorRow), page);
    }

    if (resource === 'doctor-slots') {
      const page = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey,
        path: `doctor_slots?select=id,doctor_id,slot_date,slot_time,is_booked,booked_at,created_at&order=slot_date.asc,slot_time.asc&limit=${limit}&offset=${offset}`,
      });
      return makePageResponse(page.rows.map(serializeDoctorSlotRow), page);
    }

    if (resource === 'doctor-bookings') {
      const f = buildSearchFilter(cleanQ, ['booking_number', 'patient_name', 'patient_phone']);
      const page = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey,
        path: `doctor_bookings?select=id,booking_number,doctor_id,slot_id,patient_name,patient_phone,patient_email,patient_age,consultation_mode,notes,fee_inr,payment_method,payment_status,payment_reference,booking_status,verified_at,created_at${f ? `&${f}` : ''}&order=created_at.desc&limit=${limit}&offset=${offset}`,
      });
      const [docMap, slotMap] = await Promise.all([
        fetchRowMapByIds({ cfg, table: 'doctors', select: 'id,full_name,specialty', ids: page.rows.map((r) => r.doctor_id), serialize: serializeDoctorRow }),
        fetchRowMapByIds({ cfg, table: 'doctor_slots', select: 'id,doctor_id,slot_date,slot_time,is_booked', ids: page.rows.map((r) => r.slot_id), serialize: serializeDoctorSlotRow }),
      ]);
      return makePageResponse(page.rows.map((r) => serializeDoctorBookingRow(r, docMap, slotMap)), page);
    }

    if (resource === 'lab-tests') {
      const f = buildSearchFilter(cleanQ, ['name', 'category', 'sample_type']);
      const page = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey,
        path: `lab_tests?select=id,doctor_id,name,slug,category,sample_type,price_inr,mrp_inr,report_time,preparation,description,image_url,image_path,is_active,created_at${f ? `&${f}` : ''}&order=created_at.desc&limit=${limit}&offset=${offset}`,
      });
      const docMap = await fetchRowMapByIds({ cfg, table: 'doctors', select: 'id,full_name,specialty', ids: page.rows.map((r) => r.doctor_id), serialize: serializeDoctorRow });
      return makePageResponse(page.rows.map((r) => serializeLabTestRow(r, docMap)), page);
    }

    if (resource === 'lab-slots') {
      const page = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey,
        path: `lab_test_slots?select=id,lab_test_id,doctor_id,slot_date,slot_time,is_booked,booked_at,created_at&order=slot_date.asc,slot_time.asc&limit=${limit}&offset=${offset}`,
      });
      return makePageResponse(page.rows.map(serializeLabSlotRow), page);
    }

    if (resource === 'lab-bookings') {
      const f = buildSearchFilter(cleanQ, ['booking_number', 'patient_name', 'patient_phone']);
      const page = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey,
        path: `lab_test_bookings?select=id,booking_number,lab_test_id,slot_id,doctor_id,patient_name,patient_phone,patient_email,patient_age,collection_mode,address_line,distance_km,test_fee_inr,collection_fee_inr,total_inr,notes,payment_method,payment_status,payment_reference,booking_status,verified_at,created_at${f ? `&${f}` : ''}&order=created_at.desc&limit=${limit}&offset=${offset}`,
      });
      const [testMap, slotMap, docMap] = await Promise.all([
        fetchRowMapByIds({ cfg, table: 'lab_tests', select: 'id,name,sample_type', ids: page.rows.map((r) => r.lab_test_id), serialize: serializeLabTestRow }),
        fetchRowMapByIds({ cfg, table: 'lab_test_slots', select: 'id,lab_test_id,slot_date,slot_time,is_booked', ids: page.rows.map((r) => r.slot_id), serialize: serializeLabSlotRow }),
        fetchRowMapByIds({ cfg, table: 'doctors', select: 'id,full_name,specialty', ids: page.rows.map((r) => r.doctor_id), serialize: serializeDoctorRow }),
      ]);
      return makePageResponse(page.rows.map((r) => serializeLabBookingRow(r, testMap, slotMap, docMap)), page);
    }

    if (resource === 'physiotherapy') {
      const f = buildSearchFilter(cleanQ, ['name', 'category', 'therapist_name']);
      const page = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey,
        path: `physiotherapy_services?select=id,doctor_id,name,slug,category,therapist_name,session_duration,price_inr,mrp_inr,preparation,description,image_url,image_path,is_active,created_at${f ? `&${f}` : ''}&order=created_at.desc&limit=${limit}&offset=${offset}`,
      });
      const docMap = await fetchRowMapByIds({ cfg, table: 'doctors', select: 'id,full_name,specialty', ids: page.rows.map((r) => r.doctor_id), serialize: serializeDoctorRow });
      return makePageResponse(page.rows.map((r) => serializePhysioServiceRow(r, docMap)), page);
    }

    if (resource === 'physiotherapy-slots') {
      const page = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey,
        path: `physiotherapy_slots?select=id,physiotherapy_service_id,doctor_id,slot_date,slot_time,is_booked,booked_at,created_at&order=slot_date.asc,slot_time.asc&limit=${limit}&offset=${offset}`,
      });
      return makePageResponse(page.rows.map(serializePhysioSlotRow), page);
    }

    if (resource === 'physiotherapy-bookings') {
      const f = buildSearchFilter(cleanQ, ['booking_number', 'patient_name', 'patient_phone']);
      const page = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey,
        path: `physiotherapy_bookings?select=id,booking_number,physiotherapy_service_id,slot_id,doctor_id,patient_name,patient_phone,patient_email,patient_age,visit_mode,village_name,address_line,distance_km,session_fee_inr,visit_fee_inr,total_inr,notes,payment_method,payment_status,payment_reference,booking_status,verified_at,verified_by,created_at${f ? `&${f}` : ''}&order=created_at.desc&limit=${limit}&offset=${offset}`,
      });
      const [svcMap, slotMap, docMap] = await Promise.all([
        fetchRowMapByIds({ cfg, table: 'physiotherapy_services', select: 'id,name,therapist_name,session_duration', ids: page.rows.map((r) => r.physiotherapy_service_id), serialize: serializePhysioServiceRow }),
        fetchRowMapByIds({ cfg, table: 'physiotherapy_slots', select: 'id,physiotherapy_service_id,slot_date,slot_time,is_booked', ids: page.rows.map((r) => r.slot_id), serialize: serializePhysioSlotRow }),
        fetchRowMapByIds({ cfg, table: 'doctors', select: 'id,full_name,specialty', ids: page.rows.map((r) => r.doctor_id), serialize: serializeDoctorRow }),
      ]);
      return makePageResponse(page.rows.map((r) => serializePhysioBookingRow(r, svcMap, slotMap, docMap)), page);
    }

    if (resource === 'vaccination') {
      const f = buildSearchFilter(cleanQ, ['name', 'category', 'age_group']);
      const page = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey,
        path: `vaccination_services?select=id,doctor_id,name,slug,category,age_group,dose_info,price_inr,mrp_inr,preparation,description,image_url,image_path,is_active,created_at${f ? `&${f}` : ''}&order=created_at.desc&limit=${limit}&offset=${offset}`,
      });
      const docMap = await fetchRowMapByIds({ cfg, table: 'doctors', select: 'id,full_name,specialty', ids: page.rows.map((r) => r.doctor_id), serialize: serializeDoctorRow });
      return makePageResponse(page.rows.map((r) => serializeVaccinationServiceRow(r, docMap)), page);
    }

    if (resource === 'vaccination-slots') {
      const page = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey,
        path: `vaccination_slots?select=id,vaccination_service_id,doctor_id,slot_date,slot_time,is_booked,booked_at,created_at&order=slot_date.asc,slot_time.asc&limit=${limit}&offset=${offset}`,
      });
      return makePageResponse(page.rows.map(serializeVaccinationSlotRow), page);
    }

    if (resource === 'vaccination-bookings') {
      const f = buildSearchFilter(cleanQ, ['booking_number', 'patient_name', 'patient_phone']);
      const page = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey,
        path: `vaccination_bookings?select=id,booking_number,vaccination_service_id,slot_id,doctor_id,patient_name,patient_phone,patient_email,patient_age,visit_mode,village_name,address_line,distance_km,vaccine_fee_inr,visit_fee_inr,total_inr,notes,payment_method,payment_status,payment_reference,booking_status,verified_at,verified_by,created_at${f ? `&${f}` : ''}&order=created_at.desc&limit=${limit}&offset=${offset}`,
      });
      const [svcMap, slotMap, docMap] = await Promise.all([
        fetchRowMapByIds({ cfg, table: 'vaccination_services', select: 'id,name,age_group,dose_info', ids: page.rows.map((r) => r.vaccination_service_id), serialize: serializeVaccinationServiceRow }),
        fetchRowMapByIds({ cfg, table: 'vaccination_slots', select: 'id,vaccination_service_id,slot_date,slot_time,is_booked', ids: page.rows.map((r) => r.slot_id), serialize: serializeVaccinationSlotRow }),
        fetchRowMapByIds({ cfg, table: 'doctors', select: 'id,full_name,specialty', ids: page.rows.map((r) => r.doctor_id), serialize: serializeDoctorRow }),
      ]);
      return makePageResponse(page.rows.map((r) => serializeVaccinationBookingRow(r, svcMap, slotMap, docMap)), page);
    }

    if (resource === 'prescriptions') {
      const f = buildSearchFilter(cleanQ, ['reference_number', 'patient_name', 'patient_phone']);
      const page = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey,
        path: `prescriptions?select=id,reference_number,user_id,patient_name,patient_phone,patient_email,fulfillment_type,village_name,address_line,distance_km,notes,image_bucket,image_path,status,quoted_total_inr,admin_notes,reviewed_by,reviewed_at,created_at,updated_at${f ? `&${f}` : ''}&order=created_at.desc&limit=${limit}&offset=${offset}`,
      });
      return makePageResponse(page.rows.map(serializePrescriptionRow), page);
    }

    if (resource === 'delivery-staff') {
      const f = buildSearchFilter(cleanQ, ['full_name', 'email', 'phone']);
      const page = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey,
        path: `delivery_staff?select=id,user_id,email,full_name,phone,role,can_scan_qr,is_active,assigned_by,notes,created_at,updated_at${f ? `&${f}` : ''}&order=created_at.desc&limit=${limit}&offset=${offset}`,
      });
      return makePageResponse(page.rows.map(serializeDeliveryStaffRow), page);
    }

    return adminErrorResponse(`Unsupported admin list resource: ${resource}`, 404);
  } catch (err) {
    if (isMissingRelationError(err)) {
      return emptyResult(false);
    }
    return adminErrorResponse('Unable to load records right now.', 502);
  }
}

/**
 * Lightweight dropdown option picker endpoint (`GET /api/admin/options/:resource?limit=50&q=...`).
 * Returns minimal `{ id, name / fullName / email }` records with NO images or descriptions.
 */
export async function handleAdminPickerOptions(resource, request, db, env) {
  const url = new URL(request.url);
  const { limit } = parsePaginationParams(url.searchParams, {
    defaultLimit: 50,
    maxLimit: MAX_PAGE_LIMIT,
  });
  const cleanQ = sanitizePostgrestSearchTerm(url.searchParams.get('q') || '');

  if (resource === 'users') {
    if (!db) return adminJsonResponse({ ok: true, resource, options: [] });
    try {
      const likeTerm = cleanQ ? `%${cleanQ}%` : '';
      const res = cleanQ
        ? await db
            .prepare(
              'SELECT id, full_name, email, phone FROM users WHERE full_name LIKE ? OR email LIKE ? OR phone LIKE ? ORDER BY created_at DESC LIMIT ?'
            )
            .bind(likeTerm, likeTerm, likeTerm, limit)
            .all()
        : await db
            .prepare('SELECT id, full_name, email, phone FROM users ORDER BY created_at DESC LIMIT ?')
            .bind(limit)
            .all();
      const options = (Array.isArray(res?.results) ? res.results : []).map((u) => ({
        id: u.id,
        fullName: u.full_name,
        email: u.email,
        phone: u.phone,
      }));
      return adminJsonResponse({ ok: true, resource, options });
    } catch {
      return adminJsonResponse({ ok: true, resource, options: [] });
    }
  }

  const cfg = resolveSupabaseConfig(env);
  if (!cfg.hasReadAccess) return adminJsonResponse({ ok: true, resource, options: [] });

  const specByResource = {
    categories: {
      table: 'categories',
      select: 'id,name,slug',
      searchFields: ['name', 'slug'],
      order: 'display_order.asc,created_at.asc',
      map: (r) => ({ id: r.id, name: r.name, slug: r.slug }),
    },
    doctors: {
      table: 'doctors',
      select: 'id,full_name,specialty',
      searchFields: ['full_name', 'specialty'],
      order: 'created_at.desc',
      map: (r) => ({ id: r.id, fullName: r.full_name, name: r.full_name, specialty: r.specialty || '' }),
    },
    'lab-tests': {
      table: 'lab_tests',
      select: 'id,name,category',
      searchFields: ['name', 'category'],
      order: 'created_at.desc',
      map: (r) => ({ id: r.id, name: r.name, category: r.category || '' }),
    },
    physiotherapy: {
      table: 'physiotherapy_services',
      select: 'id,name,category',
      searchFields: ['name', 'category'],
      order: 'created_at.desc',
      map: (r) => ({ id: r.id, name: r.name, category: r.category || '' }),
    },
    vaccination: {
      table: 'vaccination_services',
      select: 'id,name,category',
      searchFields: ['name', 'category'],
      order: 'created_at.desc',
      map: (r) => ({ id: r.id, name: r.name, category: r.category || '' }),
    },
  };

  const spec = specByResource[resource];
  if (!spec) {
    return adminErrorResponse(`Unsupported options resource: ${resource}`, 404);
  }

  try {
    const f = buildSearchFilter(cleanQ, spec.searchFields);
    const rows = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.readKey,
      path: `${spec.table}?select=${spec.select}${f ? `&${f}` : ''}&order=${spec.order}&limit=${limit}`,
    });
    return adminJsonResponse({
      ok: true,
      resource,
      options: (Array.isArray(rows) ? rows : []).map(spec.map),
    });
  } catch {
    return adminJsonResponse({ ok: true, resource, options: [] });
  }
}
