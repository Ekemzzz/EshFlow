export function invitationStatus(invitation, now = new Date()) {
  if (invitation.acceptedAt) return 'accepted';
  if (invitation.cancelledAt) return 'cancelled';
  return invitation.expiresAt > now ? 'pending' : 'expired';
}

export function toPublicInvitation(invitation, now = new Date()) {
  return {
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    invitedByName: invitation.invitedBy?.fullName ?? null,
    expiresAt: invitation.expiresAt,
    createdAt: invitation.createdAt,
    status: invitationStatus(invitation, now),
  };
}
