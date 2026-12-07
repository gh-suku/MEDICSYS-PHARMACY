/**
 * Client-side API helpers for Medicsys Pharmacy authentication and account endpoints.
 */

async function apiRequest(path, { method = 'GET', body } = {}) {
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
    throw new Error('Unable to reach the Medicsys server. Check your connection and try again.');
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

export function fetchAuthConfig() {
  return apiRequest('/api/auth/config');
}

export function fetchCurrentUser() {
  return apiRequest('/api/auth/me');
}

export function logoutUser() {
  return apiRequest('/api/auth/logout', { method: 'POST' });
}

export function requestSignupOtp(payload) {
  return apiRequest('/api/auth/signup/request-otp', {
    method: 'POST',
    body: payload,
  });
}

export function verifySignupOtp(payload) {
  return apiRequest('/api/auth/signup/verify-otp', {
    method: 'POST',
    body: payload,
  });
}

export function loginWithPassword(payload) {
  return apiRequest('/api/auth/login/password', {
    method: 'POST',
    body: payload,
  });
}

export function requestLoginOtp(payload) {
  return apiRequest('/api/auth/login/request-otp', {
    method: 'POST',
    body: payload,
  });
}

export function verifyLoginOtp(payload) {
  return apiRequest('/api/auth/login/verify-otp', {
    method: 'POST',
    body: payload,
  });
}

export function requestPasswordResetOtp(payload) {
  return apiRequest('/api/auth/password-reset/request-otp', {
    method: 'POST',
    body: payload,
  });
}

export function confirmPasswordReset(payload) {
  return apiRequest('/api/auth/password-reset/confirm', {
    method: 'POST',
    body: payload,
  });
}

export function updateAccountProfile(payload) {
  return apiRequest('/api/account/profile', {
    method: 'PUT',
    body: payload,
  });
}
