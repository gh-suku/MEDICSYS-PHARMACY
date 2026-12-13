/**
 * Public Storefront Catalog, Razorpay Payment & Checkout Order API routes
 * (`/api/catalog`, `/api/payments/razorpay/order`, `/api/orders`).
 * Reads ONLY Admin-created active categories & products from Supabase
 * (no hardcoded starter catalog fallback), enforces Store Pickup vs Satanpur-only
 * Home Delivery (₹20/km, max 5 km), sends themed payment invoice emails with PDF
 * attachments from `account@medicsyspharmacy.in`, and generates Delivery QR tokens.
 */

import { DELIVERY_CONFIG } from '../../src/data/catalogDefaults.js';
import { errorResponse, jsonResponse, parseJsonBody } from '../lib/http.js';
import { sendPaymentInvoiceEmail } from '../lib/mailjet.js';
import {
  buildQrScanUrl,
  createQrVerificationToken,
  resolvePublicOrigin,
} from '../lib/qr.js';
import {
  createCheckoutIntegrityToken,
  createRazorpayOrder,
  fetchRazorpayOrder,
  resolveRazorpayConfig,
  verifyCheckoutIntegrityToken,
  verifyRazorpayPaymentSignature,
} from '../lib/razorpay.js';
import {
  isMissingColumnError,
  isMissingRelationError,
  resolveSupabaseConfig,
  serializeCategoryRow,
  serializeProductRow,
  supabaseRestRequest,
} from '../lib/supabase.js';
import { isValidEmail, normalizeEmail, normalizeFullName, normalizePhone } from '../lib/validation.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function enrichCategoriesWithCounts(categories, products) {
  const countMap = new Map();
  for (const prod of products) {
    const key = prod.categoryId || prod.categorySlug;
    countMap.set(key, (countMap.get(key) || 0) + 1);
  }
  return categories.map((cat) => ({
    ...cat,
    productCount: countMap.get(cat.id) ?? countMap.get(cat.slug) ?? 0,
  }));
}

function generateOrderNumber() {
  return `MED-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto
    .randomUUID()
    .slice(0, 6)
    .toUpperCase()}`;
}

function isLegacyPaymentMethodConstraintError(err) {
  const code = String(err?.code || '');
  const message = `${err?.message || ''} ${err?.details || ''}`.toLowerCase();
  return (
    code === '23514' &&
    (message.includes('orders_payment_method_check') || message.includes('payment_method'))
  );
}

async function fetchLiveCatalog(env) {
  const cfg = resolveSupabaseConfig(env);
  if (!cfg.hasReadAccess) {
    return {
      source: 'unconfigured',
      supabaseConfigured: false,
      urlConfigured: Boolean(cfg.url),
      readKeyConfigured: Boolean(cfg.readKey),
      categories: [],
      products: [],
    };
  }

  try {
    const [catRows, prodRows] = await Promise.all([
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.readKey,
        path: 'categories?select=id,name,slug,badge,subtitle,description,image_url,image_path,display_order,is_active,created_at&is_active=eq.true&order=display_order.asc,created_at.asc',
      }),
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.readKey,
        path: 'products?select=id,category_id,name,slug,sku,brand,dosage_form,pack_size,price,mrp,stock_count,requires_prescription,image_url,image_path,description,is_active,created_at&is_active=eq.true&order=created_at.desc',
      }),
    ]);

    const categories = (Array.isArray(catRows) ? catRows : []).map(serializeCategoryRow);
    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    const products = (Array.isArray(prodRows) ? prodRows : []).map((row) =>
      serializeProductRow(row, categoryMap)
    );

    return {
      source: 'supabase',
      supabaseConfigured: true,
      supabaseTablesReady: true,
      categories: enrichCategoriesWithCounts(categories, products),
      products,
    };
  } catch (err) {
    if (isMissingRelationError(err)) {
      return {
        source: 'supabase',
        supabaseConfigured: true,
        supabaseTablesReady: false,
        categories: [],
        products: [],
      };
    }

    return {
      source: 'supabase',
      supabaseConfigured: true,
      supabaseTablesReady: false,
      catalogUnavailable: true,
      warning: 'Storefront catalog is temporarily unavailable.',
      categories: [],
      products: [],
    };
  }
}

async function validateAndPrepareOrderData(payload, env) {
  const {
    customerName,
    customerPhone,
    customerEmail = '',
    fulfillmentType,
    villageName = '',
    addressLine = '',
    landmark = '',
    distanceKm = 0,
    notes = '',
    items,
  } = payload;

  const cleanName = normalizeFullName(customerName);
  const cleanPhone = normalizePhone(customerPhone);
  const cleanEmail = customerEmail ? normalizeEmail(customerEmail) : '';

  if (cleanName.length < 2 || cleanName.length > 100) {
    return { ok: false, response: errorResponse('Please enter your full name (2 to 100 characters).', 400) };
  }
  if (!cleanPhone) {
    return { ok: false, response: errorResponse('Please enter a valid 10-digit Indian mobile number.', 400) };
  }
  if (cleanEmail && !isValidEmail(cleanEmail)) {
    return {
      ok: false,
      response: errorResponse('Please enter a valid email address or leave it blank.', 400),
    };
  }

  if (fulfillmentType !== 'pickup' && fulfillmentType !== 'delivery') {
    return {
      ok: false,
      response: errorResponse('Please select either Pickup from Store or Delivery at Home.', 400),
    };
  }

  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return {
      ok: false,
      response: errorResponse('Your cart must contain at least 1 item to place an order.', 400),
    };
  }

  let validatedVillage = DELIVERY_CONFIG.allowedVillage;
  let validatedAddress = `Store Counter Pickup — ${DELIVERY_CONFIG.storeAddress}`;
  let validatedLandmark = '';
  let validatedDistanceKm = 0;
  let deliveryFeeInr = 0;

  if (fulfillmentType === 'delivery') {
    const cleanVillage = normalizeFullName(villageName);
    if (cleanVillage.toLowerCase() !== DELIVERY_CONFIG.allowedVillage.toLowerCase()) {
      return {
        ok: false,
        response: errorResponse(
          `Home delivery is currently available exclusively for ${DELIVERY_CONFIG.allowedVillage} village. Please choose Pickup from Store for other locations.`,
          400
        ),
      };
    }

    const cleanAddress = typeof addressLine === 'string' ? addressLine.trim().slice(0, 220) : '';
    if (cleanAddress.length < 5) {
      return {
        ok: false,
        response: errorResponse('Please enter your complete house / street address in Satanpur.', 400),
      };
    }

    const numericDistance = Number(distanceKm);
    if (!Number.isFinite(numericDistance) || numericDistance <= 0) {
      return {
        ok: false,
        response: errorResponse(
          'Please enter your distance from our Satanpur pharmacy (greater than 0 km and up to 5 km).',
          400
        ),
      };
    }

    if (numericDistance > DELIVERY_CONFIG.maxDistanceKm) {
      return {
        ok: false,
        response: errorResponse(
          `Delivery is not available beyond ${DELIVERY_CONFIG.maxDistanceKm} km from our ${DELIVERY_CONFIG.allowedVillage} store. Please select Pickup from Store.`,
          400
        ),
      };
    }

    validatedVillage = DELIVERY_CONFIG.allowedVillage;
    validatedAddress = cleanAddress;
    validatedLandmark = typeof landmark === 'string' ? landmark.trim().slice(0, 120) : '';
    validatedDistanceKm = Math.round(numericDistance * 100) / 100;
    deliveryFeeInr = Math.round(validatedDistanceKm * DELIVERY_CONFIG.ratePerKmInr * 100) / 100;
  }

  // Verify authoritative product prices from Admin-added Supabase products
  const cfg = resolveSupabaseConfig(env);
  const uuidIds = items
    .map((item) => (typeof item?.id === 'string' && UUID_REGEX.test(item.id) ? item.id : null))
    .filter(Boolean);

  const liveProductsById = new Map();
  if (cfg.hasReadAccess && uuidIds.length > 0) {
    try {
      const rows = await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.readKey,
        path: `products?select=id,name,price,is_active&id=in.(${uuidIds.join(',')})`,
      });
      if (Array.isArray(rows)) {
        for (const row of rows) {
          if (row.is_active !== false) {
            liveProductsById.set(row.id, row);
          }
        }
      }
    } catch {
      // Handled below
    }
  }

  const normalizedItems = [];
  let subtotalInr = 0;

  for (const rawItem of items) {
    const qty = Number.parseInt(String(rawItem?.quantity ?? 0), 10);
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
      return {
        ok: false,
        response: errorResponse('Each cart item quantity must be between 1 and 99.', 400),
      };
    }

    const itemId = typeof rawItem?.id === 'string' ? rawItem.id.trim() : '';
    const liveMatch = liveProductsById.get(itemId);

    if (cfg.hasReadAccess && liveProductsById.size > 0 && !liveMatch) {
      return {
        ok: false,
        response: errorResponse('One or more selected products are unavailable in our active catalog.', 400),
      };
    }

    const authoritativePrice = liveMatch ? Number(liveMatch.price) : Number(rawItem?.price);

    if (!Number.isFinite(authoritativePrice) || authoritativePrice <= 0) {
      return {
        ok: false,
        response: errorResponse('One or more cart items are missing a valid price.', 400),
      };
    }

    const itemName =
      liveMatch?.name ||
      (typeof rawItem?.name === 'string' ? rawItem.name.trim().slice(0, 120) : '');
    if (!itemName) {
      return {
        ok: false,
        response: errorResponse('Each cart item must include a product name.', 400),
      };
    }

    const lineTotal = Math.round(authoritativePrice * qty * 100) / 100;
    subtotalInr = Math.round((subtotalInr + lineTotal) * 100) / 100;

    normalizedItems.push({
      productId: liveMatch ? liveMatch.id : null,
      productName: itemName,
      categoryName:
        typeof rawItem?.category === 'string' ? rawItem.category.trim().slice(0, 80) : '',
      unitPriceInr: authoritativePrice,
      quantity: qty,
      lineTotalInr: lineTotal,
    });
  }

  const totalInr = Math.round((subtotalInr + deliveryFeeInr) * 100) / 100;
  const amountPaise = Math.round(totalInr * 100);

  return {
    ok: true,
    data: {
      cfg,
      cleanName,
      cleanPhone,
      cleanEmail,
      fulfillmentType,
      validatedVillage,
      validatedAddress,
      validatedLandmark,
      validatedDistanceKm,
      subtotalInr,
      deliveryFeeInr,
      totalInr,
      amountPaise,
      normalizedItems,
      cleanNotes: typeof notes === 'string' ? notes.trim().slice(0, 300) : '',
    },
  };
}

async function handleCreateRazorpayOrder(request, env) {
  const parsed = await parseJsonBody(request, 64 * 1024);
  if (!parsed.ok) return errorResponse(parsed.error, parsed.status);

  const rzp = resolveRazorpayConfig(env);
  if (!rzp.configured) {
    return errorResponse(
      'Online Razorpay payments are not configured on the server yet. Please choose Offline Payment or try again later.',
      503
    );
  }

  const preparedResult = await validateAndPrepareOrderData(parsed.data, env);
  if (!preparedResult.ok) return preparedResult.response;
  const prepared = preparedResult.data;

  const orderNumber = generateOrderNumber();

  let rzpOrder;
  try {
    rzpOrder = await createRazorpayOrder({
      keyId: rzp.keyId,
      keySecret: rzp.keySecret,
      amountPaise: prepared.amountPaise,
      currency: 'INR',
      receipt: orderNumber,
      notes: {
        store: 'Medicsys Pharmacy (Satanpur)',
        fulfillment_type: prepared.fulfillmentType,
        customer_phone: prepared.cleanPhone,
      },
      request,
      env,
    });
  } catch (err) {
    return errorResponse(err.message || 'Unable to initiate Razorpay payment.', err.status || 502);
  }

  const tokenSecret = String(env?.AUTH_SESSION_SECRET || '').trim() || rzp.keySecret;
  const checkoutToken = await createCheckoutIntegrityToken({
    razorpayOrderId: rzpOrder.id,
    amountPaise: prepared.amountPaise,
    orderNumber,
    secret: tokenSecret,
  });

  return jsonResponse(
    {
      ok: true,
      keyId: rzp.keyId,
      mode: rzp.mode,
      razorpayOrderId: rzpOrder.id,
      amount: Number(rzpOrder.amount ?? prepared.amountPaise),
      currency: rzpOrder.currency || 'INR',
      orderNumber,
      checkoutToken,
      pricing: {
        subtotalInr: prepared.subtotalInr,
        deliveryFeeInr: prepared.deliveryFeeInr,
        totalInr: prepared.totalInr,
      },
    },
    201
  );
}

async function handleCreateOrder(request, env) {
  const parsed = await parseJsonBody(request, 64 * 1024);
  if (!parsed.ok) return errorResponse(parsed.error, parsed.status);

  const {
    paymentMethod,
    razorpayOrderId = '',
    razorpayPaymentId = '',
    razorpaySignature = '',
    checkoutToken = '',
  } = parsed.data;

  if (paymentMethod !== 'razorpay' && paymentMethod !== 'offline') {
    return errorResponse('Please select either Razorpay Online Payment or Offline payment.', 400);
  }

  const preparedResult = await validateAndPrepareOrderData(parsed.data, env);
  if (!preparedResult.ok) return preparedResult.response;
  const prepared = preparedResult.data;

  let orderNumber = generateOrderNumber();
  let paymentStatus = 'pending';
  let paymentReference = 'OFFLINE-PAY';
  let verifiedRazorpayOrderId = '';

  if (paymentMethod === 'razorpay') {
    const rzp = resolveRazorpayConfig(env);
    if (!rzp.configured) {
      return errorResponse(
        'Online Razorpay payments are not configured on the server yet.',
        503
      );
    }

    const cleanOrderId = typeof razorpayOrderId === 'string' ? razorpayOrderId.trim() : '';
    const cleanPaymentId = typeof razorpayPaymentId === 'string' ? razorpayPaymentId.trim() : '';
    const cleanSignature = typeof razorpaySignature === 'string' ? razorpaySignature.trim() : '';

    if (!cleanOrderId || !cleanPaymentId || !cleanSignature) {
      return errorResponse(
        'Please complete the Razorpay payment before placing your order.',
        400
      );
    }

    const sigValid = await verifyRazorpayPaymentSignature({
      orderId: cleanOrderId,
      paymentId: cleanPaymentId,
      signature: cleanSignature,
      keySecret: rzp.keySecret,
    });
    if (!sigValid) {
      return errorResponse(
        'Razorpay payment signature verification failed. Order was not confirmed.',
        400
      );
    }

    if (typeof checkoutToken === 'string' && checkoutToken.trim()) {
      const tokenSecret = String(env?.AUTH_SESSION_SECRET || '').trim() || rzp.keySecret;
      const tokenCheck = await verifyCheckoutIntegrityToken({
        token: checkoutToken,
        razorpayOrderId: cleanOrderId,
        amountPaise: prepared.amountPaise,
        secret: tokenSecret,
      });
      if (!tokenCheck.ok) {
        return errorResponse(tokenCheck.error, 400);
      }
      orderNumber = tokenCheck.orderNumber;
    } else {
      let rzpOrder;
      try {
        rzpOrder = await fetchRazorpayOrder({
          keyId: rzp.keyId,
          keySecret: rzp.keySecret,
          razorpayOrderId: cleanOrderId,
          request,
          env,
        });
      } catch (err) {
        return errorResponse(
          err.message || 'Unable to verify Razorpay order amount.',
          err.status || 502
        );
      }

      if (
        Number(rzpOrder.amount) !== prepared.amountPaise ||
        String(rzpOrder.currency || '').toUpperCase() !== 'INR'
      ) {
        return errorResponse(
          'Razorpay order amount does not match the current cart total.',
          400
        );
      }
      if (rzpOrder.receipt && /^[A-Za-z0-9-]+$/.test(String(rzpOrder.receipt))) {
        orderNumber = String(rzpOrder.receipt);
      }
    }

    paymentStatus = 'paid';
    paymentReference = cleanPaymentId;
    verifiedRazorpayOrderId = cleanOrderId;
  }

  const origin = resolvePublicOrigin(request);
  const qrToken =
    prepared.fulfillmentType === 'delivery'
      ? await createQrVerificationToken({
          kind: 'order',
          refNumber: orderNumber,
          customerName: prepared.cleanName,
          env,
        })
      : '';
  const qrVerifyUrl =
    prepared.fulfillmentType === 'delivery'
      ? buildQrScanUrl({
          origin,
          kind: 'order',
          refNumber: orderNumber,
          customerName: prepared.cleanName,
          token: qrToken,
        })
      : '';

  const createdAt = new Date().toISOString();

  const orderSummary = {
    orderNumber,
    customerName: prepared.cleanName,
    customerPhone: prepared.cleanPhone,
    customerEmail: prepared.cleanEmail,
    fulfillmentType: prepared.fulfillmentType,
    paymentMethod,
    paymentStatus,
    paymentReference,
    ...(verifiedRazorpayOrderId ? { razorpayOrderId: verifiedRazorpayOrderId } : {}),
    ...(qrToken ? { qrToken, qrVerifyUrl } : {}),
    villageName: prepared.validatedVillage,
    addressLine: prepared.validatedAddress,
    landmark: prepared.validatedLandmark,
    distanceKm: prepared.validatedDistanceKm,
    subtotalInr: prepared.subtotalInr,
    deliveryFeeInr: prepared.deliveryFeeInr,
    totalInr: prepared.totalInr,
    orderStatus: 'placed',
    items: prepared.normalizedItems,
    createdAt,
  };

  let emailNotification = { attempted: false, sent: false };
  const maybeSendInvoice = async () => {
    if (paymentMethod !== 'razorpay') return;
    if (!prepared.cleanEmail) {
      emailNotification = {
        attempted: false,
        sent: false,
        reason: 'No email address was provided at checkout.',
      };
      return;
    }
    const mailRes = await sendPaymentInvoiceEmail({
      toEmail: prepared.cleanEmail,
      toName: prepared.cleanName,
      customerPhone: prepared.cleanPhone,
      invoiceType: 'Pharmacy Order',
      referenceNumber: orderNumber,
      razorpayPaymentId: paymentReference,
      razorpayOrderId: verifiedRazorpayOrderId,
      items: prepared.normalizedItems,
      subtotalInr: prepared.subtotalInr,
      extraFeeLabel:
        prepared.fulfillmentType === 'delivery'
          ? `Satanpur Home Delivery (${prepared.validatedDistanceKm} km)`
          : 'Store Pickup',
      extraFeeInr: prepared.deliveryFeeInr,
      totalInr: prepared.totalInr,
      fulfillmentSummary:
        prepared.fulfillmentType === 'delivery'
          ? `Home Delivery — ${prepared.validatedAddress} (${prepared.validatedDistanceKm} km)`
          : `Store Pickup — ${DELIVERY_CONFIG.storeAddress}`,
      qrVerifyUrl,
      qrToken,
      createdAt,
      env,
    });
    emailNotification = mailRes.ok
      ? {
          attempted: true,
          sent: true,
          fromEmail: mailRes.fromEmail,
          filename: mailRes.filename,
        }
      : {
          attempted: true,
          sent: false,
          error: mailRes.error,
        };
  };

  if (prepared.cfg.hasWriteAccess) {
    const buildOrderRow = (dbPaymentMethod, includeQrCols = true) => ({
      order_number: orderNumber,
      customer_name: prepared.cleanName,
      customer_phone: prepared.cleanPhone,
      customer_email: prepared.cleanEmail,
      fulfillment_type: prepared.fulfillmentType,
      payment_method: dbPaymentMethod,
      payment_status: paymentStatus,
      payment_reference: paymentReference,
      ...(includeQrCols
        ? {
            razorpay_order_id: verifiedRazorpayOrderId,
            qr_token: qrToken,
          }
        : {}),
      village_name: prepared.validatedVillage,
      address_line: prepared.validatedAddress,
      landmark: prepared.validatedLandmark,
      distance_km: prepared.validatedDistanceKm,
      subtotal_inr: prepared.subtotalInr,
      delivery_fee_inr: prepared.deliveryFeeInr,
      total_inr: prepared.totalInr,
      order_status: 'placed',
      notes: prepared.cleanNotes,
    });

    const insertOrderWithFallbacks = async () => {
      try {
        return await supabaseRestRequest({
          url: prepared.cfg.url,
          apiKey: prepared.cfg.secretKey,
          path: 'orders',
          method: 'POST',
          prefer: 'return=representation',
          body: buildOrderRow(paymentMethod, true),
        });
      } catch (insertErr) {
        const legacyPay =
          paymentMethod === 'razorpay' && isLegacyPaymentMethodConstraintError(insertErr);
        const missingQrCol = isMissingColumnError(insertErr);
        if (!legacyPay && !missingQrCol) throw insertErr;

        try {
          return await supabaseRestRequest({
            url: prepared.cfg.url,
            apiKey: prepared.cfg.secretKey,
            path: 'orders',
            method: 'POST',
            prefer: 'return=representation',
            body: buildOrderRow(legacyPay ? 'upi_razorpay_mock' : paymentMethod, !missingQrCol),
          });
        } catch (secondErr) {
          if (isMissingColumnError(secondErr)) {
            return await supabaseRestRequest({
              url: prepared.cfg.url,
              apiKey: prepared.cfg.secretKey,
              path: 'orders',
              method: 'POST',
              prefer: 'return=representation',
              body: buildOrderRow(legacyPay ? 'upi_razorpay_mock' : paymentMethod, false),
            });
          }
          throw secondErr;
        }
      }
    };

    try {
      const insertedOrders = await insertOrderWithFallbacks();
      const createdOrder = Array.isArray(insertedOrders) ? insertedOrders[0] : insertedOrders;
      if (createdOrder?.id) {
        await supabaseRestRequest({
          url: prepared.cfg.url,
          apiKey: prepared.cfg.secretKey,
          path: 'order_items',
          method: 'POST',
          prefer: 'return=minimal',
          body: prepared.normalizedItems.map((item) => ({
            order_id: createdOrder.id,
            product_id: item.productId,
            product_name: item.productName,
            category_name: item.categoryName,
            unit_price_inr: item.unitPriceInr,
            quantity: item.quantity,
            line_total_inr: item.lineTotalInr,
          })),
        });

        await maybeSendInvoice();

        return jsonResponse(
          {
            ok: true,
            persistedToSupabase: true,
            emailNotification,
            order: {
              id: createdOrder.id,
              ...orderSummary,
            },
          },
          201
        );
      }
    } catch (err) {
      if (!isMissingRelationError(err)) {
        return errorResponse('Unable to save your order right now. Please try again.', 502);
      }
    }
  }

  await maybeSendInvoice();

  return jsonResponse(
    {
      ok: true,
      persistedToSupabase: false,
      emailNotification,
      notice:
        'Order confirmed in preview mode. Online order history will be saved once store setup is finalized.',
      order: orderSummary,
    },
    201
  );
}

/**
 * Dispatch public catalog, Razorpay order creation, and order checkout requests
 * (`/api/catalog`, `/api/payments/razorpay/order`, `/api/orders`).
 */
export async function handleCatalogAndOrderApi(request, env) {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method.toUpperCase();

  if (pathname === '/api/catalog' && method === 'GET') {
    const catalog = await fetchLiveCatalog(env);
    const rzp = resolveRazorpayConfig(env);
    return jsonResponse({
      ok: true,
      deliveryConfig: DELIVERY_CONFIG,
      paymentConfig: {
        razorpayConfigured: rzp.configured,
        razorpayMode: rzp.mode,
      },
      ...catalog,
    });
  }

  if (pathname === '/api/payments/razorpay/order' && method === 'POST') {
    return handleCreateRazorpayOrder(request, env);
  }

  if (pathname === '/api/orders' && method === 'POST') {
    return handleCreateOrder(request, env);
  }

  return null;
}
