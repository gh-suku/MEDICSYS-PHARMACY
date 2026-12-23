/**
 * Shared pharmacy storefront configuration and Satanpur delivery rules.
 * Storefront categories and products are strictly loaded from Admin-managed catalog records.
 */

export const DELIVERY_CONFIG = {
  allowedVillage: 'Satanpur',
  storeAddress:
    'Satanpur Ward Number 01, Chok NH28, Mahadev Asthan, Post Satanpur, Dist. Samastipur, Bihar 848132',
  ratePerKmInr: 20,
  freeDistanceKm: 5,
  maxDistanceKm: 15,
};

/**
 * Compute Satanpur local delivery / home sample collection fee:
 * first 5 km are free (₹0), then ₹20/km beyond 5 km up to 15 km max.
 */
export function calculateDeliveryFeeInr(distanceKm) {
  const num = Number(distanceKm);
  if (!Number.isFinite(num) || num <= 0 || num > DELIVERY_CONFIG.maxDistanceKm) {
    return 0;
  }
  const chargeableKm = Math.max(0, num - DELIVERY_CONFIG.freeDistanceKm);
  return Math.round(chargeableKm * DELIVERY_CONFIG.ratePerKmInr * 100) / 100;
}

export const CATALOG_PAGE_SIZE = 3;
export const MAX_CATALOG_PAGE_SIZE = 50;
export const DESKTOP_INITIAL_CATEGORY_COUNT = 3;
export const MOBILE_INITIAL_CATEGORY_COUNT = 3;

export const STARTER_CATEGORIES = [];

export const STARTER_PRODUCTS = [];
