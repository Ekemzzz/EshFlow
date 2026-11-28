import { changePassword, updateProfile } from '../services/auth.service.js';
import { toPublicUser } from '../lib/user-serializer.js';

export async function getProfile(request, response) {
  response.json({ user: toPublicUser(request.user) });
}

export async function patchProfile(request, response) {
  const user = await updateProfile(request.auth.userId, request.body);
  response.json({ user });
}

export async function postPasswordChange(request, response) {
  await changePassword(
    request.auth.userId,
    request.auth.sessionId,
    request.body.currentPassword,
    request.body.newPassword,
  );
  response.status(204).send();
}
