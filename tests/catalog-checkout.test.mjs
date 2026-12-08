import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

function createCatalogEnv({ withSupabase = false } = {}) {
  return {
    ...(withSupabase
      ? {
          supabase_url: 'https://demo-project.supabase.co',
          supabase_api: 'sb_publishable_demo_public_key',
          SUPABASE_SECRET_KEY: 'sb_secret_demo_secret_key',
        }
      : {}),
  };
}

async function callWorker(env, path, { method = 'GET', body } = {}) {
  const headers = new Headers();
  if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  const request = new Request(`https://medicsyspharmacy.in${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const response = await worker.fetch(request, env);
  const data = await response.json();
  return { response, data };
}

test('Catalog returns 16 starter categories fallback and Satanpur checkout enforces pickup vs <=5km ₹20/km delivery', async () => {
  const originalFetch = globalThis.fetch;
  const savedOrders = [];
  const savedOrderItems = [];

  globalThis.fetch = async (url, init = {}) => {
    const target = String(url);
    const method = String(init.method || 'GET').toUpperCase();

    if (target.startsWith('https://demo-project.supabase.co/rest/v1/categories')) {
      return new Response(
        JSON.stringify([
          {
            id: '11111111-1111-4111-8111-111111111111',
            name: 'Tablets & Capsules',
            slug: 'tablets-capsules',
            badge: 'Essential Care',
            subtitle: 'Oral care',
            description: 'Tablets',
            image_url: '/images/products/tablets-capsules.svg',
            image_path: '',
            display_order: 1,
            is_active: true,
            created_at: new Date().toISOString(),
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (target.startsWith('https://demo-project.supabase.co/rest/v1/products')) {
      return new Response(
        JSON.stringify([
          {
            id: '22222222-2222-4222-8222-222222222222',
            category_id: '11111111-1111-4111-8111-111111111111',
            name: 'Authoritative Price Tablet',
            slug: 'authoritative-price-tablet',
            sku: 'MED-AUTH-01',
            brand: 'Medicsys',
            dosage_form: 'Tablet',
            pack_size: '10 Tablets',
            price: 150,
            mrp: 180,
            stock_count: 20,
            requires_prescription: false,
            image_url: '/images/products/tablets-capsules.svg',
            image_path: '',
            description: '',
            is_active: true,
            created_at: new Date().toISOString(),
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (target.startsWith('https://demo-project.supabase.co/rest/v1/orders') && method === 'POST') {
      const body = JSON.parse(init.body);
      const created = { id: '33333333-3333-4333-8333-333333333333', ...body };
      savedOrders.push(created);
      return new Response(JSON.stringify([created]), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (target.startsWith('https://demo-project.supabase.co/rest/v1/order_items') && method === 'POST') {
      const rows = JSON.parse(init.body);
      savedOrderItems.push(...rows);
      return new Response(null, { status: 201 });
    }

    throw new Error(`Unexpected fetch: ${target}`);
  };

  try {
    // 1. Starter fallback exposes 16 pharmacy categories + diagnostic flags
    const fallbackCatalog = await callWorker(createCatalogEnv({ withSupabase: false }), '/api/catalog');
    assert.equal(fallbackCatalog.response.status, 200);
    assert.equal(fallbackCatalog.data.source, 'starter-fallback');
    assert.equal(fallbackCatalog.data.urlConfigured, false);
    assert.equal(fallbackCatalog.data.readKeyConfigured, false);
    assert.equal(fallbackCatalog.data.categories.length, 16);
    assert.equal(fallbackCatalog.data.deliveryConfig.allowedVillage, 'Satanpur');
    assert.equal(fallbackCatalog.data.deliveryConfig.ratePerKmInr, 20);
    assert.equal(fallbackCatalog.data.deliveryConfig.maxDistanceKm, 5);

    // 2. Reject delivery outside Satanpur village
    const env = createCatalogEnv({ withSupabase: true });
    const nonSatanpur = await callWorker(env, '/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Ramesh Kumar',
        customerPhone: '9876543210',
        fulfillmentType: 'delivery',
        paymentMethod: 'offline',
        villageName: 'Samastipur',
        addressLine: 'Station Road, Samastipur',
        distanceKm: 2,
        items: [{ id: '22222222-2222-4222-8222-222222222222', quantity: 1, price: 1 }],
      },
    });
    assert.equal(nonSatanpur.response.status, 400);
    assert.match(nonSatanpur.data.error, /Satanpur/i);

    // 3. Reject delivery > 5 km
    const tooFar = await callWorker(env, '/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Ramesh Kumar',
        customerPhone: '9876543210',
        fulfillmentType: 'delivery',
        paymentMethod: 'offline',
        villageName: 'Satanpur',
        addressLine: 'Outer Ward, Satanpur',
        distanceKm: 5.5,
        items: [{ id: '22222222-2222-4222-8222-222222222222', quantity: 1, price: 150 }],
      },
    });
    assert.equal(tooFar.response.status, 400);
    assert.match(tooFar.data.error, /5 km/);

    // 4. Reject unconfirmed mock UPI payment
    const unconfirmedUpi = await callWorker(env, '/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Ramesh Kumar',
        customerPhone: '9876543210',
        fulfillmentType: 'pickup',
        paymentMethod: 'upi_razorpay_mock',
        mockPaymentConfirmed: false,
        items: [{ id: '22222222-2222-4222-8222-222222222222', quantity: 1, price: 150 }],
      },
    });
    assert.equal(unconfirmedUpi.response.status, 400);

    // 5. Valid Satanpur home delivery (3.5 km -> ₹70) with tampered client price overridden by DB price (₹150 * 2 = ₹300)
    const validDelivery = await callWorker(env, '/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Ramesh Kumar',
        customerPhone: '9876543210',
        fulfillmentType: 'delivery',
        paymentMethod: 'upi_razorpay_mock',
        mockPaymentConfirmed: true,
        villageName: 'satanpur',
        addressLine: 'Ward 4, Near Shiv Mandir, Satanpur',
        distanceKm: 3.5,
        items: [{ id: '22222222-2222-4222-8222-222222222222', quantity: 2, price: 1 }],
      },
    });
    assert.equal(validDelivery.response.status, 201);
    assert.equal(validDelivery.data.persistedToSupabase, true);
    assert.equal(validDelivery.data.order.subtotalInr, 300);
    assert.equal(validDelivery.data.order.deliveryFeeInr, 70);
    assert.equal(validDelivery.data.order.totalInr, 370);
    assert.equal(validDelivery.data.order.paymentStatus, 'mock_paid');
    assert.equal(savedOrders.length, 1);
    assert.equal(savedOrderItems.length, 1);

    // 6. Valid Store Pickup with Offline payment (₹0 delivery)
    const validPickup = await callWorker(env, '/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Sita Devi',
        customerPhone: '9123456789',
        fulfillmentType: 'pickup',
        paymentMethod: 'offline',
        items: [{ id: '22222222-2222-4222-8222-222222222222', quantity: 1, price: 150 }],
      },
    });
    assert.equal(validPickup.response.status, 201);
    assert.equal(validPickup.data.order.deliveryFeeInr, 0);
    assert.equal(validPickup.data.order.totalInr, 150);
    assert.equal(validPickup.data.order.paymentStatus, 'pending');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
