import {
  loginUser,
  refreshSession,
  registerUser,
  requestPasswordReset,
  resendVerification,
  resetPassword,
  revokeAllSessions,
  verifyEmail,
} from '../services/auth.service.js';
import { revokeSessionByToken } from '../services/token.service.js';
import { clearRefreshCookie, refreshCookieName, setRefreshCookie } from '../lib/cookies.js';
import { toPublicUser } from '../lib/user-serializer.js';
import { AppError } from '../errors/app-error.js';

function sessionResponse(response, result) {
  setRefreshCookie(response, result.refreshToken);
  response.json({
    user: result.user,
    accessToken: result.accessToken,
    accessTokenExpiresAt: result.accessTokenExpiresAt,
  });
}

export async function register(request, response) {
  const result = await registerUser(request.body);
  response.status(202).json(result);
}

export async function login(request, response) {
  const result = await loginUser(request.body, request.get('user-agent'));
  sessionResponse(response, result);
}

export async function refresh(request, response) {
  const token = request.cookies?.[refreshCookieName];
  if (!token) throw new AppError(401, 'REFRESH_TOKEN_MISSING', 'No active session was found.');
  const result = await refreshSession(token, request.get('user-agent'));
  sessionResponse(response, result);
}

export async function logout(request, response) {
  await revokeSessionByToken(request.cookies?.[refreshCookieName]);
  clearRefreshCookie(response);
  response.status(204).send();
}

export async function logoutAll(request, response) {
  await revokeAllSessions(request.auth.userId);
  clearRefreshCookie(response);
  response.status(204).send();
}

export async function currentUser(request, response) {
  response.json({ user: toPublicUser(request.user) });
}

export async function verify(request, response) {
  response.json(await verifyEmail(request.body.token));
}

export async function resend(request, response) {
  response.status(202).json(await resendVerification(request.body.email));
}

export async function forgotPassword(request, response) {
  response.status(202).json(await requestPasswordReset(request.body.email));
}

export async function reset(request, response) {
  const result = await resetPassword(request.body.token, request.body.password);
  clearRefreshCookie(response);
  response.json(result);
}
