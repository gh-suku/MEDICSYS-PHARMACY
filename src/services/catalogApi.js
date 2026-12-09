/**
 * Storefront Catalog & Checkout Order API client.
 */

async function catalogRequest(path, { method = 'GET', body } = {}) {
  const options = {
    method,
    credentials: 'include',
    headers: {},
  };

  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error('Unable to reach Medicsys Pharmacy server. Please check your connection.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const err = new Error(data?.error || `Request failed with status ${response.status}.`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data || { ok: true };
}

export function fetchStorefrontCatalog() {
  return catalogRequest('/api/catalog');
}

export function createRazorpayCheckoutOrder(payload) {
  return catalogRequest('/api/payments/razorpay/order', {
    method: 'POST',
    body: payload,
  });
}

export function submitCheckoutOrder(payload) {
  return catalogRequest('/api/orders', {
    method: 'POST',
    body: payload,
  });
}
