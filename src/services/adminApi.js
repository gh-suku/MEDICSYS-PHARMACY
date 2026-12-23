/**
 * Client-side API helpers for Medicsys Pharmacy isolated Admin Portal endpoints.
 */

async function adminApiRequest(path, { method = 'GET', body } = {}) {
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
    throw new Error('Unable to reach the Medicsys admin server. Check your connection and try again.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const err = new Error(data?.error || `Admin request failed with status ${response.status}.`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data || { ok: true };
}

export function fetchAdminConfig() {
  return adminApiRequest('/api/admin/config');
}

export function fetchCurrentAdmin() {
  return adminApiRequest('/api/admin/me');
}

export function loginAdmin(payload) {
  return adminApiRequest('/api/admin/login', {
    method: 'POST',
    body: payload,
  });
}

export function logoutAdmin() {
  return adminApiRequest('/api/admin/logout', {
    method: 'POST',
  });
}

export function fetchAdminOverview() {
  return adminApiRequest('/api/admin/overview');
}

export function fetchAdminCountsOverview() {
  return adminApiRequest('/api/admin/overview?countsOnly=1');
}

export function fetchAdminList(resource, { offset = 0, limit = 3, q = '' } = {}) {
  const params = new URLSearchParams({
    offset: String(offset),
    limit: String(limit),
  });
  if (q && q.trim()) params.set('q', q.trim());
  return adminApiRequest(`/api/admin/list/${encodeURIComponent(resource)}?${params.toString()}`);
}

export function fetchAdminOptions(resource, { limit = 50, q = '' } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (q && q.trim()) params.set('q', q.trim());
  return adminApiRequest(`/api/admin/options/${encodeURIComponent(resource)}?${params.toString()}`);
}

export function createCategoryInSupabase(formDataOrPayload) {
  return adminApiRequest('/api/admin/categories', {
    method: 'POST',
    body: formDataOrPayload,
  });
}

export function updateCategoryInSupabase(categoryId, formDataOrPayload) {
  return adminApiRequest(`/api/admin/categories/${encodeURIComponent(categoryId)}`, {
    method: 'PATCH',
    body: formDataOrPayload,
  });
}

export function deleteCategoryImageInSupabase(categoryId) {
  return adminApiRequest(`/api/admin/categories/${encodeURIComponent(categoryId)}/image`, {
    method: 'DELETE',
  });
}

export function deleteCategoryInSupabase(categoryId) {
  return adminApiRequest(`/api/admin/categories/${encodeURIComponent(categoryId)}`, {
    method: 'DELETE',
  });
}

export function createProductInSupabase(formDataOrPayload) {
  return adminApiRequest('/api/admin/products', {
    method: 'POST',
    body: formDataOrPayload,
  });
}

export function deleteProductInSupabase(productId) {
  return adminApiRequest(`/api/admin/products/${encodeURIComponent(productId)}`, {
    method: 'DELETE',
  });
}

export function createDoctorInSupabase(formDataOrPayload) {
  return adminApiRequest('/api/admin/doctors', {
    method: 'POST',
    body: formDataOrPayload,
  });
}

export function deleteDoctorInSupabase(doctorId) {
  return adminApiRequest(`/api/admin/doctors/${encodeURIComponent(doctorId)}`, {
    method: 'DELETE',
  });
}

export function addDoctorSlotsInSupabase(payload) {
  return adminApiRequest('/api/admin/doctors/slots', {
    method: 'POST',
    body: payload,
  });
}

export function deleteDoctorSlotInSupabase(slotId) {
  return adminApiRequest(`/api/admin/doctors/slots/${encodeURIComponent(slotId)}`, {
    method: 'DELETE',
  });
}

export function createLabTestInSupabase(formDataOrPayload) {
  return adminApiRequest('/api/admin/lab-tests', {
    method: 'POST',
    body: formDataOrPayload,
  });
}

export function deleteLabTestInSupabase(testId) {
  return adminApiRequest(`/api/admin/lab-tests/${encodeURIComponent(testId)}`, {
    method: 'DELETE',
  });
}

export function addLabSlotsInSupabase(payload) {
  return adminApiRequest('/api/admin/lab-tests/slots', {
    method: 'POST',
    body: payload,
  });
}

export function deleteLabSlotInSupabase(slotId) {
  return adminApiRequest(`/api/admin/lab-tests/slots/${encodeURIComponent(slotId)}`, {
    method: 'DELETE',
  });
}

export function createPhysioServiceInSupabase(formDataOrPayload) {
  return adminApiRequest('/api/admin/physiotherapy', {
    method: 'POST',
    body: formDataOrPayload,
  });
}

export function updatePhysioServiceInSupabase(serviceId, formDataOrPayload) {
  return adminApiRequest(`/api/admin/physiotherapy/${encodeURIComponent(serviceId)}`, {
    method: 'PATCH',
    body: formDataOrPayload,
  });
}

export function deletePhysioServiceInSupabase(serviceId) {
  return adminApiRequest(`/api/admin/physiotherapy/${encodeURIComponent(serviceId)}`, {
    method: 'DELETE',
  });
}

export function addPhysioSlotsInSupabase(payload) {
  return adminApiRequest('/api/admin/physiotherapy/slots', {
    method: 'POST',
    body: payload,
  });
}

export function deletePhysioSlotInSupabase(slotId) {
  return adminApiRequest(`/api/admin/physiotherapy/slots/${encodeURIComponent(slotId)}`, {
    method: 'DELETE',
  });
}

export function updatePhysioBookingInSupabase(bookingId, payload) {
  return adminApiRequest(`/api/admin/physiotherapy/bookings/${encodeURIComponent(bookingId)}`, {
    method: 'PATCH',
    body: payload,
  });
}

export function createVaccinationServiceInSupabase(formDataOrPayload) {
  return adminApiRequest('/api/admin/vaccination', {
    method: 'POST',
    body: formDataOrPayload,
  });
}

export function updateVaccinationServiceInSupabase(serviceId, formDataOrPayload) {
  return adminApiRequest(`/api/admin/vaccination/${encodeURIComponent(serviceId)}`, {
    method: 'PATCH',
    body: formDataOrPayload,
  });
}

export function deleteVaccinationServiceInSupabase(serviceId) {
  return adminApiRequest(`/api/admin/vaccination/${encodeURIComponent(serviceId)}`, {
    method: 'DELETE',
  });
}

export function addVaccinationSlotsInSupabase(payload) {
  return adminApiRequest('/api/admin/vaccination/slots', {
    method: 'POST',
    body: payload,
  });
}

export function deleteVaccinationSlotInSupabase(slotId) {
  return adminApiRequest(`/api/admin/vaccination/slots/${encodeURIComponent(slotId)}`, {
    method: 'DELETE',
  });
}

export function updateVaccinationBookingInSupabase(bookingId, payload) {
  return adminApiRequest(`/api/admin/vaccination/bookings/${encodeURIComponent(bookingId)}`, {
    method: 'PATCH',
    body: payload,
  });
}

export function updatePrescriptionInSupabase(prescriptionId, payload) {
  return adminApiRequest(`/api/admin/prescriptions/${encodeURIComponent(prescriptionId)}`, {
    method: 'PATCH',
    body: payload,
  });
}

export function deletePrescriptionInSupabase(prescriptionId) {
  return adminApiRequest(`/api/admin/prescriptions/${encodeURIComponent(prescriptionId)}`, {
    method: 'DELETE',
  });
}

export function assignDeliveryStaffInSupabase(payload) {
  return adminApiRequest('/api/admin/delivery-staff', {
    method: 'POST',
    body: payload,
  });
}

export function updateDeliveryStaffInSupabase(staffId, payload) {
  return adminApiRequest(`/api/admin/delivery-staff/${encodeURIComponent(staffId)}`, {
    method: 'PATCH',
    body: payload,
  });
}

export function deleteDeliveryStaffInSupabase(staffId) {
  return adminApiRequest(`/api/admin/delivery-staff/${encodeURIComponent(staffId)}`, {
    method: 'DELETE',
  });
}

export function updateOrderDeliveryInSupabase(orderId, payload) {
  return adminApiRequest(`/api/admin/orders/${encodeURIComponent(orderId)}/delivery`, {
    method: 'PATCH',
    body: payload,
  });
}
