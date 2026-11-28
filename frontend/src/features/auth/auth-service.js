import { apiRequest } from '../../lib/api-client';

const publicRequest = { skipAuthRefresh: true };

export function register(data) {
  return apiRequest('/auth/register', { ...publicRequest, method: 'POST', body: data });
}

export function login(data) {
  return apiRequest('/auth/login', { ...publicRequest, method: 'POST', body: data });
}

export function logout() {
  return apiRequest('/auth/logout', { ...publicRequest, method: 'POST' });
}

export function verifyEmail(token) {
  return apiRequest('/auth/verify-email', { ...publicRequest, method: 'POST', body: { token } });
}

export function resendVerification(email) {
  return apiRequest('/auth/resend-verification', {
    ...publicRequest,
    method: 'POST',
    body: { email },
  });
}

export function forgotPassword(email) {
  return apiRequest('/auth/forgot-password', { ...publicRequest, method: 'POST', body: { email } });
}

export function resetPassword(data) {
  return apiRequest('/auth/reset-password', { ...publicRequest, method: 'POST', body: data });
}

export function getProfile() {
  return apiRequest('/users/me');
}

export function updateProfile(data) {
  return apiRequest('/users/me', { method: 'PATCH', body: data });
}

export function changePassword(data) {
  return apiRequest('/users/me/password', { method: 'POST', body: data });
}
