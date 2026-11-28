import { frontendEnv } from '../config/env';

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'API_ERROR', details, cause } = {}) {
    super(message, { cause });
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let accessToken = null;
let refreshPromise = null;
let unauthorizedHandler = null;

export function setAccessToken(token) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

export function clearAccessToken() {
  accessToken = null;
}

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) unauthorizedHandler = null;
  };
}

async function executeRequest(path, options = {}, token = accessToken) {
  const { body, headers, ...requestOptions } = options;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  let response;
  try {
    response = await fetch(`${frontendEnv.apiUrl}${normalizedPath}`, {
      credentials: 'include',
      ...requestOptions,
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('The backend could not be reached.', {
      code: 'BACKEND_UNREACHABLE',
      cause: error,
    });
  }

  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    throw new ApiError(payload?.error?.message || 'The request failed.', {
      status: response.status,
      code: payload?.error?.code || 'REQUEST_FAILED',
      details: payload?.error?.details,
    });
  }

  return payload;
}

export function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = executeRequest('/auth/refresh', { method: 'POST' }, null)
      .then((payload) => {
        accessToken = payload.accessToken;
        return payload;
      })
      .catch((error) => {
        accessToken = null;
        if (error.status === 401) unauthorizedHandler?.();
        throw error;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function apiRequest(path, options = {}) {
  const { skipAuthRefresh = false, ...requestOptions } = options;

  try {
    return await executeRequest(path, requestOptions);
  } catch (error) {
    if (error.status !== 401 || skipAuthRefresh || requestOptions.signal?.aborted) throw error;

    try {
      await refreshSession();
      return await executeRequest(path, requestOptions);
    } catch (refreshError) {
      throw refreshError.status === 401 ? refreshError : error;
    }
  }
}

export function getLiveHealth(options) {
  return apiRequest('/health/live', { ...options, skipAuthRefresh: true });
}

// Raw variant for multipart uploads and binary downloads: the body is sent
// as-is (FormData/Blob) and the untouched Response is returned.
async function executeRawRequest(path, options = {}, token = accessToken) {
  const { body, headers, ...requestOptions } = options;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  let response;
  try {
    response = await fetch(`${frontendEnv.apiUrl}${normalizedPath}`, {
      credentials: 'include',
      ...requestOptions,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body } : {}),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('The backend could not be reached.', {
      code: 'BACKEND_UNREACHABLE',
      cause: error,
    });
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new ApiError(payload?.error?.message || 'The request failed.', {
      status: response.status,
      code: payload?.error?.code || 'REQUEST_FAILED',
      details: payload?.error?.details,
    });
  }

  return response;
}

export async function apiRawRequest(path, options = {}) {
  try {
    return await executeRawRequest(path, options);
  } catch (error) {
    if (error.status !== 401) throw error;

    try {
      await refreshSession();
      return await executeRawRequest(path, options);
    } catch (refreshError) {
      throw refreshError.status === 401 ? refreshError : error;
    }
  }
}
