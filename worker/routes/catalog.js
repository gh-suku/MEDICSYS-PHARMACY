/**
 * Public Storefront Catalog & Checkout Order API routes (`/api/catalog`, `/api/orders`).
 * Reads active categories & products from Supabase (with automatic starter catalog fallback)
 * and enforces Store Pickup vs Satanpur-only Home Delivery (₹20/km, max 5 km).
 */

import {
  DELIVERY_CONFIG,
  STARTER_CATEGORIES,
  STARTER_PRODUCTS,
} from '../../src/data/catalogDefaults.js';
import { errorResponse, jsonResponse, parseJsonBody } from '../lib/http.js';
import {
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

async function fetchLiveCatalog(env) {
  const cfg = resolveSupabaseConfig(env);
  if (!cfg.hasReadAccess) {
    return {
      source: 'starter-fallback',
      supabaseConfigured: false,
      urlConfigured: Boolean(cfg.url),
      readKeyConfigured: Boolean(cfg.readKey),
      categories: enrichCategoriesWithCounts(STARTER_CATEGORIES, STARTER_PRODUCTS),
      products: STARTER_PRODUCTS,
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

    if (!Array.isArray(catRows) || catRows.length === 0) {
      return {
        source: 'starter-fallback',
        supabaseConfigured: true,
        supabaseTablesReady: true,
        categories: enrichCategoriesWithCounts(STARTER_CATEGORIES, STARTER_PRODUCTS),
        products: STARTER_PRODUCTS,
      };
    }

    const categories = catRows.map(serializeCategoryRow);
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
        source: 'starter-fallback',
        supabaseConfigured: true,
        supabaseTablesReady: false,
        categories: enrichCategoriesWithCounts(STARTER_CATEGORIES, STARTER_PRODUCTS),
        products: STARTER_PRODUCTS,
      };
    }

    return {
      source: 'starter-fallback',
      supabaseConfigured: true,
      supabaseTablesReady: false,
      warning: err.message,
      categories: enrichCategoriesWithCounts(STARTER_CATEGORIES, STARTER_PRODUCTS),
      products: STARTER_PRODUCTS,
    };
  }
}

async function handleCreateOrder(request, env) {
  const parsed = await parseJsonBody(request, 64 * 1024);
  if (!parsed.ok) return errorResponse(parsed.error, parsed.status);

  const {
    customerName,
    customerPhone,
    customerEmail = '',
    fulfillmentType,
    paymentMethod,
    villageName = '',
    addressLine = '',
    landmark = '',
    distanceKm = 0,
    notes = '',
    mockPaymentConfirmed = false,
    items,
  } = parsed.data;

  const cleanName = normalizeFullName(customerName);
  const cleanPhone = normalizePhone(customerPhone);
  const cleanEmail = customerEmail ? normalizeEmail(customerEmail) : '';

  if (cleanName.length < 2 || cleanName.length > 100) {
    return errorResponse('Please enter your full name (2 to 100 characters).', 400);
  }
  if (!cleanPhone) {
    return errorResponse('Please enter a valid 10-digit Indian mobile number.', 400);
  }
  if (cleanEmail && !isValidEmail(cleanEmail)) {
    return errorResponse('Please enter a valid email address or leave it blank.', 400);
  }

  if (fulfillmentType !== 'pickup' && fulfillmentType !== 'delivery') {
    return errorResponse('Please select either Pickup from Store or Delivery at Home.', 400);
  }

  if (paymentMethod !== 'upi_razorpay_mock' && paymentMethod !== 'offline') {
    return errorResponse('Please select either UPI / Razorpay or Offline payment.', 400);
  }

  if (paymentMethod === 'upi_razorpay_mock' && !mockPaymentConfirmed) {
    return errorResponse(
      'Please complete the Razorpay UPI mock payment prompt before placing the order.',
      400
    );
  }

  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return errorResponse('Your cart must contain at least 1 item to place an order.', 400);
  }

  let validatedVillage = DELIVERY_CONFIG.allowedVillage;
  let validatedAddress = `Store Counter Pickup — ${DELIVERY_CONFIG.storeAddress}`;
  let validatedLandmark = '';
  let validatedDistanceKm = 0;
  let deliveryFeeInr = 0;

  if (fulfillmentType === 'delivery') {
    const cleanVillage = normalizeFullName(villageName);
    if (cleanVillage.toLowerCase() !== DELIVERY_CONFIG.allowedVillage.toLowerCase()) {
      return errorResponse(
        `Home delivery is currently available exclusively for ${DELIVERY_CONFIG.allowedVillage} village. Please choose Pickup from Store for other locations.`,
        400
      );
    }

    const cleanAddress = typeof addressLine === 'string' ? addressLine.trim().slice(0, 220) : '';
    if (cleanAddress.length < 5) {
      return errorResponse('Please enter your complete house / street address in Satanpur.', 400);
    }

    const numericDistance = Number(distanceKm);
    if (!Number.isFinite(numericDistance) || numericDistance <= 0) {
      return errorResponse(
        'Please enter your distance from our Satanpur pharmacy (greater than 0 km and up to 5 km).',
        400
      );
    }

    if (numericDistance > DELIVERY_CONFIG.maxDistanceKm) {
      return errorResponse(
        `Delivery is not available beyond ${DELIVERY_CONFIG.maxDistanceKm} km from our ${DELIVERY_CONFIG.allowedVillage} store. Please select Pickup from Store.`,
        400
      );
    }

    validatedVillage = DELIVERY_CONFIG.allowedVillage;
    validatedAddress = cleanAddress;
    validatedLandmark = typeof landmark === 'string' ? landmark.trim().slice(0, 120) : '';
    validatedDistanceKm = Math.round(numericDistance * 100) / 100;
    deliveryFeeInr = Math.round(validatedDistanceKm * DELIVERY_CONFIG.ratePerKmInr * 100) / 100;
  }

  // Verify authoritative product prices from Supabase (or starter catalog fallback)
  const cfg = resolveSupabaseConfig(env);
  const starterById = new Map(STARTER_PRODUCTS.map((p) => [p.id, p]));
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
      // Handled below via starter fallback if Supabase isn't initialized yet
    }
  }

  const normalizedItems = [];
  let subtotalInr = 0;

  for (const rawItem of items) {
    const qty = Number.parseInt(String(rawItem?.quantity ?? 0), 10);
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
      return errorResponse('Each cart item quantity must be between 1 and 99.', 400);
    }

    const itemId = typeof rawItem?.id === 'string' ? rawItem.id.trim() : '';
    const liveMatch = liveProductsById.get(itemId);
    const starterMatch = starterById.get(itemId);

    const authoritativePrice = liveMatch
      ? Number(liveMatch.price)
      : starterMatch
        ? Number(starterMatch.price)
        : Number(rawItem?.price);

    if (!Number.isFinite(authoritativePrice) || authoritativePrice <= 0) {
      return errorResponse('One or more cart items are missing a valid price.', 400);
    }

    const itemName =
      liveMatch?.name ||
      starterMatch?.name ||
      (typeof rawItem?.name === 'string' ? rawItem.name.trim().slice(0, 120) : '');
    if (!itemName) {
      return errorResponse('Each cart item must include a product name.', 400);
    }

    const lineTotal = Math.round(authoritativePrice * qty * 100) / 100;
    subtotalInr = Math.round((subtotalInr + lineTotal) * 100) / 100;

    normalizedItems.push({
      productId: liveMatch ? liveMatch.id : null,
      productName: itemName,
      categoryName:
        typeof rawItem?.category === 'string'
          ? rawItem.category.trim().slice(0, 80)
          : starterMatch?.categoryName || '',
      unitPriceInr: authoritativePrice,
      quantity: qty,
      lineTotalInr: lineTotal,
    });
  }

  const totalInr = Math.round((subtotalInr + deliveryFeeInr) * 100) / 100;
  const orderNumber = `MED-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto
    .randomUUID()
    .slice(0, 6)
    .toUpperCase()}`;
  const paymentStatus = paymentMethod === 'upi_razorpay_mock' ? 'mock_paid' : 'pending';
  const paymentReference =
    paymentMethod === 'upi_razorpay_mock'
      ? `pay_mock_${crypto.randomUUID().slice(0, 10)}`
      : 'OFFLINE-PAY';

  const orderSummary = {
    orderNumber,
    customerName: cleanName,
    customerPhone: cleanPhone,
    customerEmail: cleanEmail,
    fulfillmentType,
    paymentMethod,
    paymentStatus,
    paymentReference,
    villageName: validatedVillage,
    addressLine: validatedAddress,
    landmark: validatedLandmark,
    distanceKm: validatedDistanceKm,
    subtotalInr,
    deliveryFeeInr,
    totalInr,
    orderStatus: 'placed',
    items: normalizedItems,
    createdAt: new Date().toISOString(),
  };

  if (cfg.hasWriteAccess) {
    try {
      const insertedOrders = await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: 'orders',
        method: 'POST',
        prefer: 'return=representation',
        body: {
          order_number: orderNumber,
          customer_name: cleanName,
          customer_phone: cleanPhone,
          customer_email: cleanEmail,
          fulfillment_type: fulfillmentType,
          payment_method: paymentMethod,
          payment_status: paymentStatus,
          payment_reference: paymentReference,
          village_name: validatedVillage,
          address_line: validatedAddress,
          landmark: validatedLandmark,
          distance_km: validatedDistanceKm,
          subtotal_inr: subtotalInr,
          delivery_fee_inr: deliveryFeeInr,
          total_inr: totalInr,
          order_status: 'placed',
          notes: typeof notes === 'string' ? notes.trim().slice(0, 300) : '',
        },
      });

      const createdOrder = Array.isArray(insertedOrders) ? insertedOrders[0] : insertedOrders;
      if (createdOrder?.id) {
        await supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.secretKey,
          path: 'order_items',
          method: 'POST',
          prefer: 'return=minimal',
          body: normalizedItems.map((item) => ({
            order_id: createdOrder.id,
            product_id: item.productId,
            product_name: item.productName,
            category_name: item.categoryName,
            unit_price_inr: item.unitPriceInr,
            quantity: item.quantity,
            line_total_inr: item.lineTotalInr,
          })),
        });

        return jsonResponse(
          {
            ok: true,
            persistedToSupabase: true,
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
        return errorResponse(err.message || 'Unable to save order in Supabase.', 502);
      }
    }
  }

  return jsonResponse(
    {
      ok: true,
      persistedToSupabase: false,
      notice:
        'Order validated in preview mode. Run supabase/sql/4_orders.sql and set SUPABASE_SECRET_KEY to persist orders in Supabase.',
      order: orderSummary,
    },
    201
  );
}

/**
 * Dispatch public catalog and order checkout requests (`/api/catalog`, `/api/orders`).
 */
export async function handleCatalogAndOrderApi(request, env) {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method.toUpperCase();

  if (pathname === '/api/catalog' && method === 'GET') {
    const catalog = await fetchLiveCatalog(env);
    return jsonResponse({
      ok: true,
      deliveryConfig: DELIVERY_CONFIG,
      ...catalog,
    });
  }

  if (pathname === '/api/orders' && method === 'POST') {
    return handleCreateOrder(request, env);
  }

  return null;
}
