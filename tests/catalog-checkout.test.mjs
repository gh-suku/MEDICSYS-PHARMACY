import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import { computeRazorpaySignature } from '../worker/lib/razorpay.js';

function createCatalogEnv({ withSupabase = false, withRazorpay = true } = {}) {
  return {
    ...(withSupabase
      ? {
          supabase_url: 'https://demo-project.supabase.co',
          supabase_api: 'sb_publishable_demo_public_key',
          SUPABASE_SECRET_KEY: 'sb_secret_demo_secret_key',
        }
      : {}),
    ...(withRazorpay
      ? {
          razorpay_test_api: 'rzp_test_demo_catalog_key',
          razorpay_test_secret: 'demo_razorpay_test_secret_1234',
          AUTH_SESSION_SECRET: 'unit-checkout-hmac-secret-012345',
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

test('Catalog returns empty admin-only catalog when unconfigured and Satanpur checkout enforces Razorpay verification + invoice email + QR', async () => {
  const originalFetch = globalThis.fetch;
  const savedOrders = [];
  const savedOrderItems = [];
  const createdRazorpayOrders = [];
  const sentEmails = [];
  let simulateLegacyConstraint = false;

  globalThis.fetch = async (url, init = {}) => {
    const target = String(url);
    const method = String(init.method || 'GET').toUpperCase();

    if (target === 'https://api.razorpay.com/v1/orders' && method === 'POST') {
      const body = JSON.parse(init.body);
      const rzpOrder = {
        id: `order_Test${createdRazorpayOrders.length + 1}ABC`,
        entity: 'order',
        amount: body.amount,
        currency: body.currency,
        receipt: body.receipt,
        status: 'created',
      };
      createdRazorpayOrders.push({ auth: init.headers?.Authorization, body, rzpOrder });
      return new Response(JSON.stringify(rzpOrder), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (target.startsWith('https://api.razorpay.com/v1/orders/') && method === 'GET') {
      const orderId = target.split('/v1/orders/')[1];
      const found = createdRazorpayOrders.find((entry) => entry.rzpOrder.id === orderId);
      if (!found) {
        return new Response(JSON.stringify({ error: { description: 'Order not found' } }), { status: 404 });
      }
      return new Response(JSON.stringify(found.rzpOrder), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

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
      if (simulateLegacyConstraint && body.payment_method === 'razorpay') {
        return new Response(
          JSON.stringify({
            code: '23514',
            message: 'new row for relation "orders" violates check constraint "orders_payment_method_check"',
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }
      const created = { id: `33333333-3333-4333-8333-${String(savedOrders.length + 1).padStart(12, '0')}`, ...body };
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

    if (target === 'https://api.mailjet.com/v3.1/send' && method === 'POST') {
      const body = JSON.parse(init.body);
      sentEmails.push(body);
      return new Response(
        JSON.stringify({ Messages: [{ Status: 'success', To: [{ MessageID: 555 }] }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    throw new Error(`Unexpected fetch: ${target}`);
  };

  try {
    // 1. Unconfigured catalog exposes empty admin-only arrays + diagnostic flags
    const fallbackCatalog = await callWorker(createCatalogEnv({ withSupabase: false, withRazorpay: true }), '/api/catalog');
    assert.equal(fallbackCatalog.response.status, 200);
    assert.equal(fallbackCatalog.data.source, 'unconfigured');
    assert.equal(fallbackCatalog.data.urlConfigured, false);
    assert.equal(fallbackCatalog.data.readKeyConfigured, false);
    assert.equal(fallbackCatalog.data.paymentConfig.razorpayConfigured, true);
    assert.equal(fallbackCatalog.data.paymentConfig.razorpayMode, 'test');
    assert.equal(fallbackCatalog.data.categories.length, 0);
    assert.equal(fallbackCatalog.data.products.length, 0);
    assert.equal(fallbackCatalog.data.deliveryConfig.allowedVillage, 'Satanpur');
    assert.equal(fallbackCatalog.data.deliveryConfig.ratePerKmInr, 20);
    assert.equal(fallbackCatalog.data.deliveryConfig.freeDistanceKm, 5);
    assert.equal(fallbackCatalog.data.deliveryConfig.maxDistanceKm, 15);

    // 2. Reject delivery outside Satanpur village
    const env = createCatalogEnv({ withSupabase: true, withRazorpay: true });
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

    // 3. Reject delivery > 15 km
    const tooFar = await callWorker(env, '/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Ramesh Kumar',
        customerPhone: '9876543210',
        fulfillmentType: 'delivery',
        paymentMethod: 'offline',
        villageName: 'Satanpur',
        addressLine: 'Outer Ward, Satanpur',
        distanceKm: 15.5,
        items: [{ id: '22222222-2222-4222-8222-222222222222', quantity: 1, price: 150 }],
      },
    });
    assert.equal(tooFar.response.status, 400);
    assert.match(tooFar.data.error, /15 km/);

    // 4. Reject legacy mock payment method and missing/invalid Razorpay signature
    const legacyMockRejected = await callWorker(env, '/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Ramesh Kumar',
        customerPhone: '9876543210',
        fulfillmentType: 'pickup',
        paymentMethod: 'upi_razorpay_mock',
        mockPaymentConfirmed: true,
        items: [{ id: '22222222-2222-4222-8222-222222222222', quantity: 1, price: 150 }],
      },
    });
    assert.equal(legacyMockRejected.response.status, 400);

    const missingRzpFields = await callWorker(env, '/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Ramesh Kumar',
        customerPhone: '9876543210',
        fulfillmentType: 'pickup',
        paymentMethod: 'razorpay',
        items: [{ id: '22222222-2222-4222-8222-222222222222', quantity: 1, price: 150 }],
      },
    });
    assert.equal(missingRzpFields.response.status, 400);

    const forgedSig = await callWorker(env, '/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Ramesh Kumar',
        customerPhone: '9876543210',
        fulfillmentType: 'pickup',
        paymentMethod: 'razorpay',
        razorpayOrderId: 'order_Fake123',
        razorpayPaymentId: 'pay_Fake123',
        razorpaySignature: '0'.repeat(64),
        items: [{ id: '22222222-2222-4222-8222-222222222222', quantity: 1, price: 150 }],
      },
    });
    assert.equal(forgedSig.response.status, 400);
    assert.match(forgedSig.data.error, /signature verification failed/i);

    // 5. Full Razorpay flow: create order (tampered price=1 overridden to ₹150*2 + (8.5-5)*₹20 = ₹370 = 37000 paise)
    const envWithMail = {
      ...env,
      MAILJET_API_KEY: 'test-mj-key',
      MAILJET_SECRET_KEY: 'test-mj-sec',
    };
    const deliveryOrderPayload = {
      customerName: 'Ramesh Kumar',
      customerPhone: '9876543210',
      customerEmail: 'ramesh@example.com',
      fulfillmentType: 'delivery',
      villageName: 'satanpur',
      addressLine: 'Ward 4, Near Shiv Mandir, Satanpur',
      distanceKm: 8.5,
      items: [{ id: '22222222-2222-4222-8222-222222222222', quantity: 2, price: 1 }],
    };

    const rzpInit = await callWorker(env, '/api/payments/razorpay/order', {
      method: 'POST',
      body: deliveryOrderPayload,
    });
    assert.equal(rzpInit.response.status, 201);
    assert.equal(rzpInit.data.keyId, 'rzp_test_demo_catalog_key');
    assert.equal(rzpInit.data.mode, 'test');
    assert.equal(rzpInit.data.amount, 37000);
    assert.equal(rzpInit.data.currency, 'INR');
    assert.equal(rzpInit.data.pricing.subtotalInr, 300);
    assert.equal(rzpInit.data.pricing.deliveryFeeInr, 70);
    assert.equal(rzpInit.data.pricing.totalInr, 370);
    assert.ok(rzpInit.data.checkoutToken);

    const paymentId = 'pay_LiveTestConfirm01';
    const validSignature = await computeRazorpaySignature({
      orderId: rzpInit.data.razorpayOrderId,
      paymentId,
      keySecret: 'demo_razorpay_test_secret_1234',
    });

    // Reject cart tampering after Razorpay order creation (trying to add qty=3 for a ₹370 payment)
    const tamperedCartAfterPay = await callWorker(env, '/api/orders', {
      method: 'POST',
      body: {
        ...deliveryOrderPayload,
        items: [{ id: '22222222-2222-4222-8222-222222222222', quantity: 3, price: 150 }],
        paymentMethod: 'razorpay',
        razorpayOrderId: rzpInit.data.razorpayOrderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSignature,
        checkoutToken: rzpInit.data.checkoutToken,
      },
    });
    assert.equal(tamperedCartAfterPay.response.status, 400);

    // Valid verified Razorpay payment confirmation persists order with 'paid', QR pass, and sends invoice email from account@medicsyspharmacy.in
    const validDelivery = await callWorker(envWithMail, '/api/orders', {
      method: 'POST',
      body: {
        ...deliveryOrderPayload,
        paymentMethod: 'razorpay',
        razorpayOrderId: rzpInit.data.razorpayOrderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSignature,
        checkoutToken: rzpInit.data.checkoutToken,
      },
    });
    assert.equal(validDelivery.response.status, 201);
    assert.equal(validDelivery.data.persistedToSupabase, true);
    assert.equal(validDelivery.data.order.orderNumber, rzpInit.data.orderNumber);
    assert.equal(validDelivery.data.order.subtotalInr, 300);
    assert.equal(validDelivery.data.order.deliveryFeeInr, 70);
    assert.equal(validDelivery.data.order.totalInr, 370);
    assert.equal(validDelivery.data.order.paymentMethod, 'razorpay');
    assert.equal(validDelivery.data.order.paymentStatus, 'paid');
    assert.equal(validDelivery.data.order.paymentReference, paymentId);
    assert.equal(validDelivery.data.order.razorpayOrderId, rzpInit.data.razorpayOrderId);
    assert.ok(validDelivery.data.order.qrToken.startsWith('MQR-'));
    assert.match(validDelivery.data.order.qrVerifyUrl, /\/scan-qr\?type=order/);
    assert.equal(validDelivery.data.emailNotification.sent, true);
    assert.equal(validDelivery.data.emailNotification.fromEmail, 'account@medicsyspharmacy.in');
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].Messages[0].From.Email, 'account@medicsyspharmacy.in');
    assert.equal(sentEmails[0].Messages[0].Attachments[0].ContentType, 'application/pdf');
    assert.match(sentEmails[0].Messages[0].Attachments[0].Filename, /^Medicsys-Invoice-MED-/);
    assert.equal(sentEmails[0].Messages[0].InlinedAttachments[0].ContentType, 'image/png');
    assert.equal(sentEmails[0].Messages[0].InlinedAttachments[0].ContentID, 'medicsys-qr-pass');
    assert.equal(savedOrders.length, 1);
    assert.equal(savedOrderItems.length, 1);

    // 5b. Fallback when existing Supabase table still enforces legacy orders_payment_method_check
    simulateLegacyConstraint = true;
    const legacyFallbackOrder = await callWorker(env, '/api/orders', {
      method: 'POST',
      body: {
        ...deliveryOrderPayload,
        paymentMethod: 'razorpay',
        razorpayOrderId: rzpInit.data.razorpayOrderId,
        razorpayPaymentId: 'pay_FallbackCheck02',
        razorpaySignature: await computeRazorpaySignature({
          orderId: rzpInit.data.razorpayOrderId,
          paymentId: 'pay_FallbackCheck02',
          keySecret: 'demo_razorpay_test_secret_1234',
        }),
      },
    });
    assert.equal(legacyFallbackOrder.response.status, 201);
    assert.equal(legacyFallbackOrder.data.order.paymentStatus, 'paid');
    assert.equal(savedOrders[1].payment_method, 'upi_razorpay_mock');
    assert.equal(savedOrders[1].payment_status, 'paid');
    simulateLegacyConstraint = false;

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
