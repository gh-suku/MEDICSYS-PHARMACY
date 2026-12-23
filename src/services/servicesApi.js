/**
 * Client-side API helpers for Doctor Consultancy, Lab Tests, and QR Verification.
 */

async function serviceRequest(path, { method = 'GET', body } = {}) {
  const options = {
    method,
    credentials: 'include',
    headers: {},
  };

  if (body instanceof FormData) {
    options.body = body;
  } else if (body !== undefined) {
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

function buildOptionalQuery(basePath, paramsObj) {
  if (!paramsObj || typeof paramsObj !== 'object') return basePath;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(paramsObj)) {
    if (v === undefined || v === null || v === '') continue;
    params.set(k, String(v));
  }
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export function fetchConsultationsCatalog(params) {
  return serviceRequest(buildOptionalQuery('/api/consultations', params));
}

export function createConsultationRazorpayOrder(payload) {
  return serviceRequest('/api/consultations/razorpay/order', {
    method: 'POST',
    body: payload,
  });
}

export function submitConsultationBooking(payload) {
  return serviceRequest('/api/consultations/book', {
    method: 'POST',
    body: payload,
  });
}

export function fetchLabTestsCatalog(params) {
  return serviceRequest(buildOptionalQuery('/api/lab-tests', params));
}

export function createLabTestRazorpayOrder(payload) {
  return serviceRequest('/api/lab-tests/razorpay/order', {
    method: 'POST',
    body: payload,
  });
}

export function submitLabTestBooking(payload) {
  return serviceRequest('/api/lab-tests/book', {
    method: 'POST',
    body: payload,
  });
}

export function fetchPhysiotherapyCatalog(params) {
  return serviceRequest(buildOptionalQuery('/api/physiotherapy', params));
}

export function createPhysiotherapyRazorpayOrder(payload) {
  return serviceRequest('/api/physiotherapy/razorpay/order', {
    method: 'POST',
    body: payload,
  });
}

export function submitPhysiotherapyBooking(payload) {
  return serviceRequest('/api/physiotherapy/book', {
    method: 'POST',
    body: payload,
  });
}

export function fetchVaccinationCatalog(params) {
  return serviceRequest(buildOptionalQuery('/api/vaccination', params));
}

export function createVaccinationRazorpayOrder(payload) {
  return serviceRequest('/api/vaccination/razorpay/order', {
    method: 'POST',
    body: payload,
  });
}

export function submitVaccinationBooking(payload) {
  return serviceRequest('/api/vaccination/book', {
    method: 'POST',
    body: payload,
  });
}

export function fetchQrDeliveries(params) {
  return serviceRequest(buildOptionalQuery('/api/qr/deliveries', params));
}

export function fetchSystemFeatureHealth() {
  return serviceRequest('/api/health/features');
}

export function lookupQrVerification(payload) {
  return serviceRequest('/api/qr/lookup', {
    method: 'POST',
    body: payload,
  });
}

export function completeQrVerification(payload) {
  return serviceRequest('/api/qr/complete', {
    method: 'POST',
    body: payload,
  });
}

export function submitPrescriptionRequest(formData) {
  return serviceRequest('/api/prescriptions', {
    method: 'POST',
    body: formData,
  });
}

export function fetchMyPrescriptions(params) {
  return serviceRequest(buildOptionalQuery('/api/prescriptions/my', params));
}

export function submitContactEnquiry(payload) {
  return serviceRequest('/api/contact', {
    method: 'POST',
    body: payload,
  });
}
