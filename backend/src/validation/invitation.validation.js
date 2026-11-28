import { z } from 'zod';

const email = z.string().trim().toLowerCase().email().max(255);
const actionToken = z.string().min(32).max(200);
// Owner is intentionally excluded: ownership moves only via transfer.
const invitationRole = z.enum(['admin', 'member', 'viewer']);

export const createInvitationSchema = z.object({
  email,
  role: invitationRole.default('member'),
});

export const invitationTokenSchema = z.object({ token: actionToken });
