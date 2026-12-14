/**
 * Client-side browser cache for Shopping Cart and Placed Orders (`localStorage`).
 * Keeps cart items and recent placed order receipts across browser refreshes
 * without pushing cart or cache data to D1 or Supabase.
 */

export const CART_CACHE_KEY = 'medicsys_cart_items_v1';
export const PLACED_ORDERS_CACHE_KEY = 'medicsys_placed_orders_v1';
const MAX_CACHED_ORDERS = 30;

function getSafeStorage() {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage || null;
  } catch {
    return null;
  }
}

export function sanitizeCartItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' || typeof raw.id === 'number' ? String(raw.id).trim() : '';
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!id || !name) return null;

  const price = Number(raw.price ?? 0);
  if (!Number.isFinite(price) || price < 0) return null;

  const rawMrp = Number(raw.mrp ?? price);
  const mrp = Number.isFinite(rawMrp) && rawMrp >= price ? rawMrp : price;
  const qtyParsed = Number.parseInt(String(raw.quantity ?? 1), 10);
  const quantity = Number.isInteger(qtyParsed) ? Math.max(1, Math.min(99, qtyParsed)) : 1;

  return {
    id,
    name,
    category: typeof raw.category === 'string' ? raw.category : typeof raw.categoryName === 'string' ? raw.categoryName : '',
    price,
    mrp,
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : '',
    quantity,
  };
}

export function loadCachedCart() {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const rawText = storage.getItem(CART_CACHE_KEY);
    if (!rawText) return [];
    const parsed = JSON.parse(rawText);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizeCartItem).filter(Boolean);
  } catch {
    return [];
  }
}

export function saveCachedCart(items) {
  const storage = getSafeStorage();
  if (!storage) return [];
  const normalized = (Array.isArray(items) ? items : []).map(sanitizeCartItem).filter(Boolean);
  try {
    storage.setItem(CART_CACHE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota or private-mode failures
  }
  return normalized;
}

export function clearCachedCart() {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(CART_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function sanitizePlacedOrder(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const orderNumber = typeof raw.orderNumber === 'string' ? raw.orderNumber.trim() : '';
  if (!orderNumber) return null;

  const items = Array.isArray(raw.items)
    ? raw.items
        .map((it) => {
          if (!it || typeof it !== 'object') return null;
          const itemName = String(it.name || it.productName || '').trim();
          if (!itemName) return null;
          const qty = Math.max(1, Number.parseInt(String(it.quantity ?? 1), 10) || 1);
          const unitPriceInr = Number(it.unitPriceInr ?? it.price ?? 0);
          const lineTotalInr = Number(it.lineTotalInr ?? unitPriceInr * qty);
          return {
            productId: it.productId || it.id || null,
            name: itemName,
            productName: itemName,
            categoryName: String(it.categoryName || it.category || ''),
            imageUrl: typeof it.imageUrl === 'string' ? it.imageUrl : '',
            unitPriceInr: Number.isFinite(unitPriceInr) ? unitPriceInr : 0,
            quantity: qty,
            lineTotalInr: Number.isFinite(lineTotalInr) ? lineTotalInr : 0,
          };
        })
        .filter(Boolean)
    : [];

  return {
    id: typeof raw.id === 'string' ? raw.id : '',
    orderNumber,
    customerName: String(raw.customerName || ''),
    customerPhone: String(raw.customerPhone || ''),
    customerEmail: String(raw.customerEmail || ''),
    fulfillmentType: raw.fulfillmentType === 'delivery' ? 'delivery' : 'pickup',
    paymentMethod: String(raw.paymentMethod || 'offline'),
    paymentStatus: String(raw.paymentStatus || 'pending'),
    paymentReference: String(raw.paymentReference || ''),
    razorpayOrderId: String(raw.razorpayOrderId || ''),
    qrToken: String(raw.qrToken || ''),
    qrVerifyUrl: String(raw.qrVerifyUrl || ''),
    villageName: String(raw.villageName || 'Satanpur'),
    addressLine: String(raw.addressLine || ''),
    landmark: String(raw.landmark || ''),
    distanceKm: Number(raw.distanceKm ?? 0),
    subtotalInr: Number(raw.subtotalInr ?? 0),
    deliveryFeeInr: Number(raw.deliveryFeeInr ?? 0),
    totalInr: Number(raw.totalInr ?? 0),
    orderStatus: String(raw.orderStatus || 'placed'),
    items,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

export function loadCachedPlacedOrders() {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const rawText = storage.getItem(PLACED_ORDERS_CACHE_KEY);
    if (!rawText) return [];
    const parsed = JSON.parse(rawText);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizePlacedOrder).filter(Boolean);
  } catch {
    return [];
  }
}

export function saveCachedPlacedOrder(order) {
  const clean = sanitizePlacedOrder(order);
  const existing = loadCachedPlacedOrders();
  if (!clean) return existing;

  const deduped = existing.filter((item) => item.orderNumber !== clean.orderNumber);
  const next = [clean, ...deduped].slice(0, MAX_CACHED_ORDERS);
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(PLACED_ORDERS_CACHE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota or private-mode failures
    }
  }
  return next;
}

export function clearCachedPlacedOrders() {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(PLACED_ORDERS_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}
