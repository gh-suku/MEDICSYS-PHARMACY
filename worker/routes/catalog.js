/**
 * Public Storefront Catalog, Razorpay Payment & Checkout Order API routes
 * (`/api/catalog`, `/api/payments/razorpay/order`, `/api/orders`).
 * Reads ONLY Admin-created active categories & products from Supabase
 * (no hardcoded starter catalog fallback), enforces Store Pickup vs Satanpur-only
 * Home Delivery (first 5 km free, ₹20/km beyond 5 km, max 15 km), sends themed payment invoice emails with PDF
 * attachments from `account@medicsyspharmacy.in`, and generates Delivery QR tokens.
 */

import { calculateDeliveryFeeInr, DELIVERY_CONFIG } from '../../src/data/catalogDefaults.js';
import {
  checkRateLimit,
  claimRedeemedPayment,
  recordSecurityAuditLog,
  releaseRedeemedPayment,
  resolveDatabase,
} from '../lib/db.js';
import {
  errorResponse,
  getClientIp,
  jsonResponse,
  parseJsonBody,
  readRawRequestBody,
  verifySameOriginMutation,
} from '../lib/http.js';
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
  getRazorpayUnconfiguredMessage,
  resolveRazorpayConfig,
  resolveRazorpayWebhookSecret,
  verifyCheckoutIntegrityToken,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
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
          `Please enter your distance from our Satanpur pharmacy (greater than 0 km and up to ${DELIVERY_CONFIG.maxDistanceKm} km).`,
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
    deliveryFeeInr = calculateDeliveryFeeInr(validatedDistanceKm);
  }

  // Verify authoritative product prices from Admin-added Supabase products
  const cfg = resolveSupabaseConfig(env);
  const uniqueUuidIds = [
    ...new Set(
      items
        .map((item) =>
          typeof item?.id === 'string' && UUID_REGEX.test(item.id.trim()) ? item.id.trim() : null
        )
        .filter(Boolean)
    ),
  ];

  const liveProductsById = new Map();
  let catalogHasProducts = false;

  if (cfg.hasReadAccess) {
    if (uniqueUuidIds.length > 0) {
      try {
        const rows = await supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.readKey,
          path: `products?select=id,name,price,is_active&id=in.(${uniqueUuidIds.join(',')})`,
        });
        if (Array.isArray(rows)) {
          for (const row of rows) {
            if (row.is_active !== false) {
              liveProductsById.set(row.id, row);
            }
          }
        }
        if (liveProductsById.size > 0) {
          catalogHasProducts = true;
        }
      } catch (err) {
        if (cfg.hasWriteAccess && !isMissingRelationError(err)) {
          return {
            ok: false,
            response: errorResponse(
              'Unable to verify product pricing right now. Please try again.',
              502
            ),
          };
        }
      }
    }

    // When any item lacked an active UUID match, probe whether the live catalog has products
    // so attackers cannot bypass server-side pricing using fake slugs or unknown UUIDs.
    if (liveProductsById.size < uniqueUuidIds.length || uniqueUuidIds.length < items.length) {
      try {
        const activeProbe = await supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.readKey,
          path: 'products?select=id&is_active=eq.true&limit=1',
        });
        if (Array.isArray(activeProbe) && activeProbe.length > 0) {
          catalogHasProducts = true;
        }
      } catch (err) {
        if (cfg.hasWriteAccess && !isMissingRelationError(err)) {
          return {
            ok: false,
            response: errorResponse(
              'Unable to verify product pricing right now. Please try again.',
              502
            ),
          };
        }
      }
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

    if (cfg.hasReadAccess && catalogHasProducts && !liveMatch) {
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
    return errorResponse(getRazorpayUnconfiguredMessage(rzp, 'Offline Payment'), 503);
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

  let preVerifiedRazorpay = null;
  if (paymentMethod === 'razorpay') {
    const rzp = resolveRazorpayConfig(env);
    if (!rzp.configured) {
      return errorResponse(getRazorpayUnconfiguredMessage(rzp, 'Offline Payment'), 503);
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

    preVerifiedRazorpay = { rzp, cleanOrderId, cleanPaymentId };
  }

  const preparedResult = await validateAndPrepareOrderData(parsed.data, env);
  if (!preparedResult.ok) return preparedResult.response;
  const prepared = preparedResult.data;

  let orderNumber = generateOrderNumber();
  let paymentStatus = 'pending';
  let paymentReference = 'OFFLINE-PAY';
  let verifiedRazorpayOrderId = '';

  if (preVerifiedRazorpay) {
    const { rzp, cleanOrderId, cleanPaymentId } = preVerifiedRazorpay;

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

  const dbCheck = resolveDatabase(env);
  let redeemedClaimed = false;
  if (paymentMethod === 'razorpay' && dbCheck.ok) {
    const claim = await claimRedeemedPayment(dbCheck.db, {
      paymentId: paymentReference,
      razorpayOrderId: verifiedRazorpayOrderId,
      entityType: 'order',
      referenceNumber: orderNumber,
      amountPaise: prepared.amountPaise,
    });
    if (!claim.ok) {
      return errorResponse(claim.error, 409);
    }
    redeemedClaimed = true;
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
      if (redeemedClaimed && dbCheck.ok) {
        await releaseRedeemedPayment(dbCheck.db, paymentReference);
      }
      const errMsg = String(err?.message || '').toLowerCase();
      if (String(err?.code || '') === '23505' || err?.status === 409 || errMsg.includes('duplicate')) {
        return errorResponse('This payment transaction has already been applied to an order.', 409);
      }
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
 * Handle server-to-server Razorpay Webhook callbacks (`POST /api/payments/razorpay/webhook`)
 * with fail-closed HMAC-SHA256 verification over raw bytes and idempotent replay prevention.
 */
async function handleRazorpayWebhook(request, env) {
  const webhookSecret = resolveRazorpayWebhookSecret(env);
  if (!webhookSecret) {
    return errorResponse('Webhook verification is not configured on this server.', 503);
  }

  const signature = request.headers.get('X-Razorpay-Signature') || '';
  if (!signature) {
    return errorResponse('Missing webhook signature header.', 401);
  }

  const rawBodyCheck = await readRawRequestBody(request, 128 * 1024);
  if (!rawBodyCheck.ok) {
    return errorResponse(rawBodyCheck.error, rawBodyCheck.status);
  }

  const sigValid = await verifyRazorpayWebhookSignature({
    rawBody: rawBodyCheck.rawText,
    signature,
    webhookSecret,
  });
  if (!sigValid) {
    return errorResponse('Invalid webhook signature.', 401);
  }

  let event;
  try {
    event = JSON.parse(rawBodyCheck.rawText);
  } catch {
    return errorResponse('Invalid webhook JSON payload.', 400);
  }

  const eventType = String(event?.event || '').trim();
  const paymentEntity = event?.payload?.payment?.entity || null;
  const orderEntity = event?.payload?.order?.entity || null;
  const razorpayPaymentId = String(paymentEntity?.id || '').trim();
  const razorpayOrderId = String(orderEntity?.id || paymentEntity?.order_id || '').trim();
  const paidAmountPaise = Number(paymentEntity?.amount ?? orderEntity?.amount_paid ?? orderEntity?.amount ?? 0);
  const currency = String(paymentEntity?.currency || orderEntity?.currency || 'INR').toUpperCase();
  const eventId =
    String(request.headers.get('X-Razorpay-Event-Id') || '').trim() ||
    (razorpayPaymentId ? `webhook:${eventType}:${razorpayPaymentId}` : '');

  if (currency !== 'INR') {
    return errorResponse('Unsupported webhook payment currency.', 400);
  }

  const dbCheck = resolveDatabase(env);
  if (dbCheck.ok && eventId) {
    const claim = await claimRedeemedPayment(dbCheck.db, {
      paymentId: eventId,
      razorpayOrderId: '',
      entityType: 'webhook',
      referenceNumber: razorpayOrderId || eventType,
      amountPaise: paidAmountPaise,
    });
    if (!claim.ok) {
      return jsonResponse({ ok: true, idempotent: true, event: eventType });
    }
  }

  if (eventType !== 'payment.captured' && eventType !== 'order.paid') {
    return jsonResponse({ ok: true, ignored: true, event: eventType });
  }

  const cfg = resolveSupabaseConfig(env);
  if (!cfg.hasWriteAccess || !razorpayOrderId) {
    return jsonResponse({ ok: true, verified: true, event: eventType });
  }

  const targets = [
    { table: 'orders', totalField: 'total_inr', multiplier: 100 },
    { table: 'doctor_bookings', totalField: 'consultation_fee', multiplier: 1 },
    { table: 'lab_test_bookings', totalField: 'total_inr', multiplier: 100 },
    { table: 'physiotherapy_bookings', totalField: 'total_inr', multiplier: 100 },
    { table: 'vaccination_bookings', totalField: 'total_inr', multiplier: 100 },
  ];

  let updatedCount = 0;
  for (const target of targets) {
    const rows = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `${target.table}?razorpay_order_id=eq.${encodeURIComponent(razorpayOrderId)}&limit=1`,
    }).catch(() => []);
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) continue;

    const expectedPaise = Math.round(Number(row[target.totalField] || 0) * target.multiplier);
    if (!Number.isFinite(paidAmountPaise) || paidAmountPaise < expectedPaise || expectedPaise <= 0) {
      return errorResponse('Webhook payment amount mismatch.', 400);
    }

    if (row.payment_status !== 'paid') {
      await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `${target.table}?id=eq.${encodeURIComponent(row.id)}`,
        method: 'PATCH',
        prefer: 'return=minimal',
        body: {
          payment_status: 'paid',
          ...(razorpayPaymentId ? { payment_reference: razorpayPaymentId } : {}),
        },
      }).catch(() => null);
      updatedCount += 1;
    }
    break;
  }

  if (dbCheck.ok) {
    await recordSecurityAuditLog(dbCheck.db, {
      actorType: 'webhook',
      action: 'razorpay_webhook_verified',
      targetType: 'razorpay_order',
      targetId: razorpayOrderId,
      ipAddress: getClientIp(request),
      metadata: { eventType, paidAmountPaise, updatedCount },
    });
  }

  return jsonResponse({ ok: true, verified: true, event: eventType, updatedCount });
}

/**
 * Dispatch public catalog, Razorpay order creation, and order checkout requests
 * (`/api/catalog`, `/api/payments/razorpay/order`, `/api/payments/razorpay/webhook`, `/api/orders`).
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

  if (pathname === '/api/payments/razorpay/webhook' && method === 'POST') {
    return handleRazorpayWebhook(request, env);
  }

  if (
    (pathname === '/api/payments/razorpay/order' || pathname === '/api/orders') &&
    method === 'POST'
  ) {
    const originCheck = verifySameOriginMutation(request);
    if (!originCheck.ok) {
      return errorResponse(originCheck.error, 403);
    }

    const dbCheck = resolveDatabase(env);
    if (dbCheck.ok) {
      const clientIp = getClientIp(request) || 'unknown';
      const rate = await checkRateLimit(dbCheck.db, {
        key: `ip:checkout:${clientIp}`,
        limit: 60,
        windowSeconds: 60,
        blockSeconds: 180,
      });
      if (!rate.allowed) {
        return errorResponse(
          'Too many checkout attempts. Please wait a moment and try again.',
          429,
          {},
          { 'Retry-After': String(rate.retryAfterSeconds) }
        );
      }
    }
  }

  if (pathname === '/api/payments/razorpay/order' && method === 'POST') {
    return handleCreateRazorpayOrder(request, env);
  }

  if (pathname === '/api/orders' && method === 'POST') {
    return handleCreateOrder(request, env);
  }

  return null;
}
