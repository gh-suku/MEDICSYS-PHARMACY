import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as viteBuild } from 'vite';
import react from '@vitejs/plugin-react';

import { DELIVERY_CONFIG } from '../src/data/catalogDefaults.js';

const MOCK_ADMIN_CATEGORIES = Array.from({ length: 16 }, (_, idx) => ({
  id: `00000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
  name: idx === 0 ? 'Tablets & Capsules' : `Admin Category ${idx + 1}`,
  slug: idx === 0 ? 'tablets-capsules' : `admin-category-${idx + 1}`,
  badge: 'Essential Care',
  subtitle: 'Admin-managed pharmacy care',
  description: 'Added via Admin Console',
  imageUrl: '/images/products/tablets-capsules.svg',
  displayOrder: idx + 1,
  isActive: true,
}));

const MOCK_ADMIN_PRODUCTS = Array.from({ length: 8 }, (_, idx) => ({
  id: `10000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
  categoryId: MOCK_ADMIN_CATEGORIES[0].id,
  categorySlug: MOCK_ADMIN_CATEGORIES[0].slug,
  categoryName: MOCK_ADMIN_CATEGORIES[0].name,
  name: idx === 0 ? 'Medicsys Daily Multivitamin' : `Admin Product ${idx + 1}`,
  slug: idx === 0 ? 'medicsys-daily-multivitamin' : `admin-product-${idx + 1}`,
  sku: `MED-ADM-${idx + 1}`,
  brand: 'Medicsys Care',
  dosageForm: 'Tablet',
  packSize: 'Strip of 15',
  price: 185 + idx * 10,
  mrp: 220 + idx * 10,
  stockCount: 50,
  requiresPrescription: false,
  imageUrl: '/images/products/tablets-capsules.svg',
  description: 'Admin-added pharmacy formulation.',
}));

const MOCK_DOCTORS = [
  {
    id: '20000000-0000-4000-8000-000000000001',
    fullName: 'Dr. Ankit Verma',
    slug: 'dr-ankit-verma',
    specialty: 'General Physician',
    qualification: 'MBBS, MD',
    experienceYears: 8,
    consultationFeeInr: 300,
    serviceScope: 'both',
    bio: 'General & family consultation in Satanpur.',
    imageUrl: '/images/doctor.png',
    isActive: true,
  },
];

const MOCK_DOCTOR_SLOTS = [
  {
    id: '30000000-0000-4000-8000-000000000001',
    doctorId: MOCK_DOCTORS[0].id,
    slotDate: '2026-12-10',
    slotTime: '10:00 AM - 10:30 AM',
    isBooked: false,
  },
  {
    id: '30000000-0000-4000-8000-000000000002',
    doctorId: MOCK_DOCTORS[0].id,
    slotDate: '2026-12-10',
    slotTime: '10:30 AM - 11:00 AM',
    isBooked: true,
  },
];

const MOCK_LAB_TESTS = [
  {
    id: '40000000-0000-4000-8000-000000000001',
    doctorId: MOCK_DOCTORS[0].id,
    doctorName: MOCK_DOCTORS[0].fullName,
    name: 'Complete Blood Count (CBC)',
    slug: 'cbc-test',
    category: 'Blood Test',
    sampleType: 'Blood Sample',
    priceInr: 350,
    mrpInr: 450,
    reportTime: 'Same Day (6 hrs)',
    preparation: 'No special preparation required',
    imageUrl: '/images/products/medical-devices.svg',
    isActive: true,
  },
];

const MOCK_LAB_SLOTS = [
  {
    id: '50000000-0000-4000-8000-000000000001',
    labTestId: MOCK_LAB_TESTS[0].id,
    doctorId: MOCK_DOCTORS[0].id,
    slotDate: '2026-12-10',
    slotTime: '08:00 AM - 08:30 AM',
    isBooked: false,
  },
];

const MOCK_PHYSIO_SERVICES = [
  {
    id: '60000000-0000-4000-8000-000000000001',
    doctorId: MOCK_DOCTORS[0].id,
    doctorName: MOCK_DOCTORS[0].fullName,
    name: 'Orthopedic Knee & Back Rehab',
    slug: 'orthopedic-knee-back-rehab',
    category: 'Orthopedic Rehab',
    therapistName: 'Dr. Anjali Kumari (BPT)',
    sessionDuration: '45 mins',
    priceInr: 450,
    mrpInr: 600,
    preparation: 'Wear comfortable clothing',
    description: 'Joint mobilization & pain relief therapy.',
    imageUrl: '/images/products/medical-devices.svg',
    isActive: true,
  },
];

const MOCK_PHYSIO_SLOTS = [
  {
    id: '70000000-0000-4000-8000-000000000001',
    physiotherapyServiceId: MOCK_PHYSIO_SERVICES[0].id,
    doctorId: MOCK_DOCTORS[0].id,
    slotDate: '2026-12-10',
    slotTime: '09:00 AM - 09:45 AM',
    isBooked: false,
  },
];

const MOCK_VAC_SERVICES = [
  {
    id: '80000000-0000-4000-8000-000000000001',
    doctorId: MOCK_DOCTORS[0].id,
    doctorName: MOCK_DOCTORS[0].fullName,
    name: 'Influenza (Flu) Vaccine',
    slug: 'influenza-flu-vaccine',
    category: 'Adult Vaccination',
    ageGroup: 'Adults & Seniors (18+)',
    doseInfo: 'Single Annual Dose',
    priceInr: 850,
    mrpInr: 1000,
    preparation: 'Carry previous immunization card if available',
    description: 'Seasonal quadrivalent flu vaccine stored under cold-chain care.',
    imageUrl: '/images/products/medical-devices.svg',
    isActive: true,
  },
];

const MOCK_VAC_SLOTS = [
  {
    id: '90000000-0000-4000-8000-000000000001',
    vaccinationServiceId: MOCK_VAC_SERVICES[0].id,
    doctorId: MOCK_DOCTORS[0].id,
    slotDate: '2026-12-10',
    slotTime: '10:00 AM - 10:30 AM',
    isBooked: false,
  },
];

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function assertBalancedBraces(cssText, label) {
  let depth = 0;
  for (let i = 0; i < cssText.length; i += 1) {
    const ch = cssText[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      assert.ok(depth >= 0, `Unexpected closing brace in ${label} at char ${i}`);
    }
  }
  assert.equal(depth, 0, `Unclosed CSS brace block in ${label}`);
}

function startStaticAndMockApiServer(clientRootDir) {
  return new Promise((resolveServer) => {
    const server = http.createServer(async (req, res) => {
      const reqUrl = new URL(req.url, 'http://127.0.0.1');
      const { pathname } = reqUrl;
      const cookies = req.headers.cookie || '';

      const sendJson = (obj, status = 200) => {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(obj));
      };

      if (pathname === '/api/catalog' || pathname === '/api/catalog/home') {
        const offset = 0;
        const limit = 3;
        return sendJson({
          ok: true,
          source: 'supabase',
          supabaseConfigured: true,
          supabaseTablesReady: true,
          deliveryConfig: DELIVERY_CONFIG,
          paymentConfig: { razorpayConfigured: true, razorpayMode: 'test' },
          categories: MOCK_ADMIN_CATEGORIES.slice(offset, offset + limit),
          categoriesTotal: MOCK_ADMIN_CATEGORIES.length,
          categoriesHasMore: MOCK_ADMIN_CATEGORIES.length > limit,
          products: MOCK_ADMIN_PRODUCTS.slice(offset, offset + limit),
          productsTotal: MOCK_ADMIN_PRODUCTS.length,
          productsHasMore: MOCK_ADMIN_PRODUCTS.length > limit,
        });
      }

      if (pathname === '/api/catalog/categories') {
        const reqUrl = new URL(req.url, 'http://127.0.0.1');
        const offset = Number(reqUrl.searchParams.get('offset') || 0);
        const limit = Number(reqUrl.searchParams.get('limit') || 3);
        const slice = MOCK_ADMIN_CATEGORIES.slice(offset, offset + limit);
        return sendJson({
          ok: true,
          source: 'supabase',
          supabaseConfigured: true,
          supabaseTablesReady: true,
          items: slice,
          categories: slice,
          total: MOCK_ADMIN_CATEGORIES.length,
          offset,
          limit,
          hasMore: offset + slice.length < MOCK_ADMIN_CATEGORIES.length,
        });
      }

      if (pathname === '/api/catalog/products') {
        const reqUrl = new URL(req.url, 'http://127.0.0.1');
        const offset = Number(reqUrl.searchParams.get('offset') || 0);
        const limit = Number(reqUrl.searchParams.get('limit') || 3);
        const cat = reqUrl.searchParams.get('category') || '';
        const list = cat
          ? MOCK_ADMIN_PRODUCTS.filter((p) => p.categorySlug === cat || p.categoryId === cat)
          : MOCK_ADMIN_PRODUCTS;
        const slice = list.slice(offset, offset + limit);
        return sendJson({
          ok: true,
          source: 'supabase',
          supabaseConfigured: true,
          supabaseTablesReady: true,
          items: slice,
          products: slice,
          total: list.length,
          offset,
          limit,
          hasMore: offset + slice.length < list.length,
        });
      }

      if (pathname.startsWith('/api/catalog/product/')) {
        const slug = decodeURIComponent(pathname.slice('/api/catalog/product/'.length));
        const prod = MOCK_ADMIN_PRODUCTS.find((p) => p.slug === slug || p.id === slug);
        if (!prod) return sendJson({ ok: false, error: 'Product not found' }, 404);
        const cat = MOCK_ADMIN_CATEGORIES.find((c) => c.id === prod.categoryId || c.slug === prod.categorySlug) || null;
        return sendJson({ ok: true, product: prod, category: cat, relatedProducts: MOCK_ADMIN_PRODUCTS.filter((p) => p.id !== prod.id).slice(0, 3) });
      }

      if (pathname === '/api/catalog/search') {
        const reqUrl = new URL(req.url, 'http://127.0.0.1');
        const q = String(reqUrl.searchParams.get('q') || '').trim().toLowerCase();
        const cats = MOCK_ADMIN_CATEGORIES.filter((c) => !q || c.name.toLowerCase().includes(q)).slice(0, 3);
        const prods = MOCK_ADMIN_PRODUCTS.filter((p) => !q || p.name.toLowerCase().includes(q)).slice(0, 3);
        return sendJson({ ok: true, query: q, categories: cats, products: prods, categoriesTotal: cats.length, productsTotal: prods.length });
      }

      if (pathname === '/api/consultations') {
        return sendJson({
          ok: true,
          tablesReady: true,
          paymentConfig: { razorpayConfigured: true, razorpayMode: 'test' },
          doctors: MOCK_DOCTORS,
          slots: MOCK_DOCTOR_SLOTS,
        });
      }

      if (pathname === '/api/lab-tests') {
        return sendJson({
          ok: true,
          tablesReady: true,
          deliveryConfig: DELIVERY_CONFIG,
          paymentConfig: { razorpayConfigured: true, razorpayMode: 'test' },
          labTests: MOCK_LAB_TESTS,
          slots: MOCK_LAB_SLOTS,
          doctors: MOCK_DOCTORS,
        });
      }

      if (pathname === '/api/physiotherapy') {
        return sendJson({
          ok: true,
          tablesReady: true,
          deliveryConfig: DELIVERY_CONFIG,
          paymentConfig: { razorpayConfigured: true, razorpayMode: 'test' },
          physiotherapyServices: MOCK_PHYSIO_SERVICES,
          slots: MOCK_PHYSIO_SLOTS,
          doctors: MOCK_DOCTORS,
        });
      }

      if (pathname === '/api/vaccination') {
        return sendJson({
          ok: true,
          tablesReady: true,
          deliveryConfig: DELIVERY_CONFIG,
          paymentConfig: { razorpayConfigured: true, razorpayMode: 'test' },
          vaccinationServices: MOCK_VAC_SERVICES,
          slots: MOCK_VAC_SLOTS,
          doctors: MOCK_DOCTORS,
        });
      }

      if (pathname === '/api/auth/config' || pathname === '/api/admin/config') {
        return sendJson({ ok: true, turnstileSiteKey: '1x00000000000000000000AA' });
      }

      if (pathname === '/api/contact' && req.method === 'POST') {
        return sendJson(
          {
            ok: true,
            referenceNumber: 'ENQ-20261216-E2E001',
            recipient: 'raju@medicsyspharmacy.in',
            message: 'Thank you! Your enquiry (ENQ-20261216-E2E001) has been sent to our pharmacy desk.',
          },
          201
        );
      }

      if (pathname === '/api/auth/login' && req.method === 'POST') {
        return sendJson({
          ok: true,
          user: {
            id: 'cust-1',
            fullName: 'Ramesh Kumar',
            email: 'ramesh@example.com',
            phone: '+919876543210',
            emailVerified: true,
            canScanQr: false,
          },
        });
      }

      if (pathname === '/api/auth/me') {
        if (cookies.includes('mock_staff=1')) {
          return sendJson({
            ok: true,
            authenticated: true,
            user: {
              id: 'staff-user-1',
              fullName: 'Raju Rider',
              email: 'rider@example.com',
              phone: '+919876500001',
              canScanQr: true,
              deliveryRole: 'delivery_partner',
            },
          });
        }
        return sendJson({ ok: true, authenticated: false, user: null });
      }

      if (pathname === '/api/qr/deliveries') {
        if (cookies.includes('mock_admin=1') || cookies.includes('mock_staff=1')) {
          return sendJson({
            ok: true,
            actor: { type: 'delivery_staff', fullName: 'Raju Rider', email: 'rider@example.com' },
            deliveries: [
              {
                id: 'ord-1',
                orderNumber: 'MED-20261208-ABC123',
                customerName: 'Ramesh Kumar',
                customerPhone: '+919876543210',
                paymentMethod: 'razorpay',
                paymentStatus: 'paid',
                addressLine: 'Ward 4, Satanpur',
                distanceKm: 3,
                totalInr: 245,
                orderStatus: 'placed',
                assignedToMe: true,
              },
            ],
          });
        }
        return sendJson({ ok: false, error: 'Unauthorized' }, 401);
      }

      if (pathname === '/api/prescriptions' && req.method === 'POST') {
        return sendJson(
          {
            ok: true,
            prescription: {
              id: 'rx-mock-1',
              referenceNumber: 'RX-20261211-E2E001',
              patientName: 'Ramesh Kumar',
              patientPhone: '+919876543210',
              fulfillmentType: 'pickup',
              status: 'submitted',
            },
          },
          201
        );
      }

      if (pathname.startsWith('/api/admin/prescriptions/') && pathname.endsWith('/image')) {
        const tinyPng = Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
          'base64'
        );
        res.writeHead(200, { 'Content-Type': 'image/png' });
        return res.end(tinyPng);
      }

      if (pathname.startsWith('/api/admin/list/')) {
        const resource = pathname.slice('/api/admin/list/'.length);
        const reqUrl = new URL(req.url, 'http://127.0.0.1');
        const offset = Number(reqUrl.searchParams.get('offset') || 0);
        const limit = Number(reqUrl.searchParams.get('limit') || 3);
        const mockMap = {
          categories: MOCK_ADMIN_CATEGORIES,
          products: MOCK_ADMIN_PRODUCTS,
          doctors: MOCK_DOCTORS,
          'doctor-slots': MOCK_DOCTOR_SLOTS,
          'doctor-bookings': [],
          'lab-tests': MOCK_LAB_TESTS,
          'lab-slots': MOCK_LAB_SLOTS,
          'lab-bookings': [],
          physiotherapy: MOCK_PHYSIO_SERVICES,
          'physiotherapy-slots': MOCK_PHYSIO_SLOTS,
          'physiotherapy-bookings': [],
          vaccination: MOCK_VAC_SERVICES,
          'vaccination-slots': MOCK_VAC_SLOTS,
          'vaccination-bookings': [],
          prescriptions: [{ id: 'rx-1', referenceNumber: 'RX-20261211-0001', patientName: 'Sita Devi', patientPhone: '+919876543211', patientEmail: 'sita@example.com', fulfillmentType: 'delivery', addressLine: 'Ward 2, Satanpur', distanceKm: 2, notes: 'Morning strip', status: 'submitted', quotedTotalInr: null, adminNotes: '' }],
          'delivery-staff': [{ id: 'staff-1', userId: 'staff-user-1', email: 'rider@example.com', fullName: 'Raju Rider', phone: '+919876500001', role: 'delivery_partner', canScanQr: true, isActive: true, notes: 'Morning route' }],
          users: [{ id: 'staff-user-1', fullName: 'Raju Rider', email: 'rider@example.com', phone: '+919876500001', emailVerified: true }],
          orders: [{ id: 'ord-1', order_number: 'MED-20261208-ABC123', customer_name: 'Ramesh Kumar', customer_phone: '+919876543210', fulfillment_type: 'delivery', distance_km: 3, payment_method: 'razorpay', payment_status: 'paid', payment_reference: 'pay_mock_987654', total_inr: 245, delivery_fee_inr: 60, address_line: 'Ward 4, Satanpur', order_status: 'placed' }],
        };
        const full = mockMap[resource] || [];
        const slice = full.slice(offset, offset + limit);
        return sendJson({ ok: true, resource, items: slice, total: full.length, offset, limit, hasMore: offset + slice.length < full.length, tablesReady: true });
      }

      if (pathname.startsWith('/api/admin/options/')) {
        const resource = pathname.slice('/api/admin/options/'.length);
        const optMap = {
          categories: MOCK_ADMIN_CATEGORIES.map((c) => ({ id: c.id, name: c.name, slug: c.slug })),
          doctors: MOCK_DOCTORS.map((d) => ({ id: d.id, fullName: d.fullName, name: d.fullName, specialty: d.specialty })),
          'lab-tests': MOCK_LAB_TESTS.map((t) => ({ id: t.id, name: t.name, category: t.category })),
          physiotherapy: MOCK_PHYSIO_SERVICES.map((s) => ({ id: s.id, name: s.name, category: s.category })),
          vaccination: MOCK_VAC_SERVICES.map((s) => ({ id: s.id, name: s.name, category: s.category })),
          users: [{ id: 'staff-user-1', fullName: 'Raju Rider', email: 'rider@example.com', phone: '+919876500001' }],
        };
        return sendJson({ ok: true, resource, options: optMap[resource] || [] });
      }

      if (pathname === '/api/admin/me') {
        if (cookies.includes('mock_admin=1')) {
          return sendJson({
            ok: true,
            authenticated: true,
            admin: { id: 'admin-1', fullName: 'Raju Kumar', email: 'admin@medicsyspharmacy.in', role: 'admin' },
          });
        }
        return sendJson({ ok: true, authenticated: false, admin: null });
      }

      if (pathname === '/api/admin/overview') {
        return sendJson({
          ok: true,
          countsOnly: true,
          admin: { id: 'admin-1', fullName: 'Raju Kumar', email: 'admin@medicsyspharmacy.in', role: 'admin' },
          supabase: {
            urlConfigured: true,
            hasReadAccess: true,
            hasWriteAccess: true,
            tablesReady: true,
            servicesTablesReady: true,
            physiotherapyTablesReady: true,
            vaccinationTablesReady: true,
            prescriptionsTablesReady: true,
            deliveryStaffTablesReady: true,
            bucketName: 'medicsys-catalog',
          },
          counts: {
            categories: MOCK_ADMIN_CATEGORIES.length,
            products: MOCK_ADMIN_PRODUCTS.length,
            orders: 1,
            doctors: MOCK_DOCTORS.length,
            doctorSlots: MOCK_DOCTOR_SLOTS.length,
            doctorBookings: 0,
            labTests: MOCK_LAB_TESTS.length,
            labSlots: MOCK_LAB_SLOTS.length,
            labBookings: 0,
            physiotherapyServices: MOCK_PHYSIO_SERVICES.length,
            physiotherapySlots: MOCK_PHYSIO_SLOTS.length,
            physiotherapyBookings: 0,
            vaccinationServices: MOCK_VAC_SERVICES.length,
            vaccinationSlots: MOCK_VAC_SLOTS.length,
            vaccinationBookings: 0,
            prescriptions: 1,
            prescriptionsNew: 1,
            deliveryStaff: 1,
            deliveryStaffActive: 1,
            registeredUsers: 1,
          },
          categories: MOCK_ADMIN_CATEGORIES,
          products: MOCK_ADMIN_PRODUCTS,
          doctors: MOCK_DOCTORS,
          doctorSlots: MOCK_DOCTOR_SLOTS,
          doctorBookings: [],
          labTests: MOCK_LAB_TESTS,
          labSlots: MOCK_LAB_SLOTS,
          labBookings: [],
          physiotherapyServices: MOCK_PHYSIO_SERVICES,
          physiotherapySlots: MOCK_PHYSIO_SLOTS,
          physiotherapyBookings: [],
          vaccinationServices: MOCK_VAC_SERVICES,
          vaccinationSlots: MOCK_VAC_SLOTS,
          vaccinationBookings: [],
          prescriptions: [
            {
              id: 'rx-1',
              referenceNumber: 'RX-20261211-0001',
              patientName: 'Sita Devi',
              patientPhone: '+919876543211',
              patientEmail: 'sita@example.com',
              fulfillmentType: 'delivery',
              addressLine: 'Ward 2, Satanpur',
              distanceKm: 2,
              notes: 'Morning strip',
              status: 'submitted',
              quotedTotalInr: null,
              adminNotes: '',
            },
          ],
          deliveryStaff: [
            {
              id: 'staff-1',
              userId: 'staff-user-1',
              email: 'rider@example.com',
              fullName: 'Raju Rider',
              phone: '+919876500001',
              role: 'delivery_partner',
              canScanQr: true,
              isActive: true,
              notes: 'Morning route',
            },
          ],
          registeredUsers: [
            {
              id: 'staff-user-1',
              fullName: 'Raju Rider',
              email: 'rider@example.com',
              phone: '+919876500001',
              emailVerified: true,
            },
          ],
          orders: [
            {
              id: 'ord-1',
              order_number: 'MED-20261208-ABC123',
              customer_name: 'Ramesh Kumar',
              customer_phone: '+919876543210',
              fulfillment_type: 'delivery',
              distance_km: 3,
              payment_method: 'razorpay',
              payment_status: 'paid',
              payment_reference: 'pay_mock_987654',
              total_inr: 245,
              delivery_fee_inr: 60,
              address_line: 'Ward 4, Satanpur',
              order_status: 'placed',
            },
          ],
        });
      }

      if (pathname === '/api/payments/razorpay/order' && req.method === 'POST') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        const subtotal = (body.items || []).reduce((sum, i) => sum + Number(i.price || 0) * Number(i.quantity || 1), 0);
        const deliveryFee = body.fulfillmentType === 'delivery' ? Number(body.distanceKm || 0) * 20 : 0;
        const total = subtotal + deliveryFee;
        return sendJson(
          {
            ok: true,
            keyId: 'rzp_test_responsive_e2e',
            mode: 'test',
            razorpayOrderId: 'order_ResponsiveE2E01',
            amount: Math.round(total * 100),
            currency: 'INR',
            orderNumber: 'MED-20261209-E2E001',
            checkoutToken: 'MED-20261209-E2E001.9999999999999.' + 'a'.repeat(64),
          },
          201
        );
      }

      if (pathname === '/api/orders' && req.method === 'POST') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        const subtotal = (body.items || []).reduce((sum, i) => sum + Number(i.price || 0) * Number(i.quantity || 1), 0);
        const deliveryFee = body.fulfillmentType === 'delivery' ? Number(body.distanceKm || 0) * 20 : 0;
        const isRazorpay = body.paymentMethod === 'razorpay';
        return sendJson(
          {
            ok: true,
            persistedToSupabase: true,
            order: {
              id: 'order-mock-1',
              orderNumber: 'MED-20261209-E2E001',
              customerName: body.customerName || 'Customer',
              customerPhone: body.customerPhone || '9876543210',
              fulfillmentType: body.fulfillmentType || 'pickup',
              paymentMethod: body.paymentMethod || 'offline',
              paymentStatus: isRazorpay ? 'paid' : 'pending',
              paymentReference: body.razorpayPaymentId || 'OFFLINE-PAY',
              razorpayOrderId: body.razorpayOrderId || '',
              addressLine: body.addressLine || `Store Counter Pickup — ${DELIVERY_CONFIG.storeAddress}`,
              landmark: body.landmark || '',
              distanceKm: body.distanceKm || 0,
              subtotalInr: subtotal,
              deliveryFeeInr: deliveryFee,
              totalInr: subtotal + deliveryFee,
              items: body.items || [],
            },
          },
          201
        );
      }

      // Serve static build files with SPA fallback to index.html
      const safePath = normalize(pathname).replace(/^(\.\.[/\\])+/, '');
      let targetFile = join(clientRootDir, safePath === '/' ? 'index.html' : safePath);
      if (!existsSync(targetFile) || !extname(targetFile)) {
        targetFile = join(clientRootDir, 'index.html');
      }
      const ext = extname(targetFile).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      res.end(readFileSync(targetFile));
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolveServer({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

function hasPythonPlaywright() {
  try {
    execFileSync('python', ['-c', 'import playwright'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function runPythonScript(scriptPath, args, { cwd, timeoutMs = 120_000 } = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn('python', [scriptPath, ...args], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    const timer = setTimeout(() => {
      child.kill();
      rejectPromise(new Error(`Timed out after ${timeoutMs}ms\n${stdout}\n${stderr}`));
    }, timeoutMs);

    child.on('error', (err) => {
      clearTimeout(timer);
      rejectPromise(err);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      resolvePromise({ code, stdout, stderr });
    });
  });
}

// ============================================================================
// Static CSS & Breakpoint Responsiveness Audit
// ============================================================================

test('Responsiveness: HTML viewport meta, balanced CSS braces, overflow protection, and fluid images', () => {
  const indexHtml = readFileSync(join(PROJECT_ROOT, 'index.html'), 'utf8');
  assert.match(indexHtml, /<meta\s+name=["']viewport["']\s+content=["'][^"']*width=device-width[^"']*initial-scale=1\.0/i);

  const globalCss = readFileSync(join(PROJECT_ROOT, 'src/styles/global.css'), 'utf8');
  const componentsCss = readFileSync(join(PROJECT_ROOT, 'src/styles/components.css'), 'utf8');
  const tokensCss = readFileSync(join(PROJECT_ROOT, 'src/theme/tokens.css'), 'utf8');

  assertBalancedBraces(globalCss, 'global.css');
  assertBalancedBraces(componentsCss, 'components.css');
  assertBalancedBraces(tokensCss, 'tokens.css');

  assert.match(globalCss, /box-sizing:\s*border-box/);
  assert.match(globalCss, /overflow-x:\s*hidden/);
  assert.match(globalCss, /overflow-x:\s*clip/);
  assert.match(globalCss, /max-width:\s*100%/);
  assert.match(globalCss, /@media\s*\(\s*max-width:\s*640px\s*\)/);

  // Verify breakpoint cascade in components.css
  for (const mq of [
    /@media\s*\(\s*max-width:\s*1180px\s*\)/,
    /@media\s*\(\s*min-width:\s*961px\s*\)\s*and\s*\(\s*max-width:\s*1180px\s*\)/,
    /@media\s*\(\s*max-width:\s*960px\s*\)/,
    /@media\s*\(\s*max-width:\s*640px\s*\)/,
    /@media\s*\(\s*max-width:\s*380px\s*\)/,
  ]) {
    assert.match(componentsCss, mq, `Missing responsive media query: ${mq}`);
  }

  // Verify every major responsive component grid & overlay adapts on smaller viewports
  const expectedSelectors = [
    '.header-bar',
    '.mobile-toggle',
    '.mobile-drawer',
    '.hero-grid',
    '.benefits-grid',
    '.services-layout',
    '.services-top-row',
    '.services-cta-group',
    '.services-grid',
    '.products-grid',
    '.sku-grid',
    '.tips-layout',
    '.trust-strip',
    '.faq-layout',
    '.footer-grid',
    '.modal-panel',
    '.drawer-panel',
    '.auth-layout',
    '.auth-two-col',
    '.account-layout',
    '.policy-grid',
    '.error-state-card',
    '.cookie-banner',
    '.admin-kpi-grid',
    '.admin-three-col',
    '.checkout-layout',
    '.checkout-option-grid',
    '.product-detail-grid',
    '.catalog-toolbar',
  ];
  for (const sel of expectedSelectors) {
    assert.ok(componentsCss.includes(sel), `Expected responsive selector "${sel}" in components.css`);
  }

  // Verify JS catalog components paginate strictly by CATALOG_PAGE_SIZE (3)
  const featuredJsx = readFileSync(join(PROJECT_ROOT, 'src/components/FeaturedProducts.jsx'), 'utf8');
  const popularJsx = readFileSync(join(PROJECT_ROOT, 'src/components/PopularProducts.jsx'), 'utf8');
  assert.match(featuredJsx, /CATALOG_PAGE_SIZE/);
  assert.match(popularJsx, /CATALOG_PAGE_SIZE/);
});

// ============================================================================
// Real Headless Chromium Multi-Viewport E2E Responsiveness Test
// ============================================================================

test('Responsiveness E2E: headless Chrome renders all routes & interactive flows across 320px..1440px without overflow', async (t) => {
  if (!hasPythonPlaywright()) {
    t.skip('Python Playwright is not installed in this environment');
    return;
  }

  const tempDist = mkdtempSync(join(tmpdir(), 'medicsys-resp-dist-'));
  let server = null;

  try {
    await viteBuild({
      root: PROJECT_ROOT,
      configFile: false,
      plugins: [react()],
      logLevel: 'silent',
      build: {
        outDir: tempDist,
        emptyOutDir: true,
      },
    });

    server = await startStaticAndMockApiServer(tempDist);
    const scriptPath = join(PROJECT_ROOT, 'tests/responsive_browser.py');

    const result = await runPythonScript(scriptPath, [server.url], {
      cwd: PROJECT_ROOT,
      timeoutMs: 360_000, // 6 minutes for multi-viewport testing under load
    });

    if (result.code !== 0) {
      if (result.stdout.includes('NO_BROWSER_BINARY')) {
        t.skip('No Chrome/Edge binary found for real-browser responsiveness check');
        return;
      }
      const details = [result.stdout, result.stderr].filter(Boolean).join('\n');
      assert.fail(`Browser responsiveness test failed (exit ${result.code}):\n${details}`);
    }

    const parsed = JSON.parse(result.stdout.trim());
    assert.equal(parsed.ok, true);
    assert.equal(parsed.viewports_tested, 6);
    assert.ok(parsed.routes_tested >= 60);
  } finally {
    if (server) await server.close();
    rmSync(tempDist, { recursive: true, force: true });
  }
});
