import { env, usesSecureCookies } from '../config/env.js';
import { parseDurationMs } from './duration.js';

export const refreshCookieName = 'eshflow_refresh';

function cookieOptions() {
  return {
    httpOnly: true,
    secure: usesSecureCookies,
    sameSite: usesSecureCookies ? 'none' : 'lax',
    path: '/api/v1/auth',
  };
}

export function setRefreshCookie(response, token) {
  response.cookie(refreshCookieName, token, {
    ...cookieOptions(),
    maxAge: parseDurationMs(env.JWT_REFRESH_EXPIRES_IN),
  });
}

export function clearRefreshCookie(response) {
  response.clearCookie(refreshCookieName, cookieOptions());
}
