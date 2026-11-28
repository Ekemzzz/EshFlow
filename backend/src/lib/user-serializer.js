export function toPublicUser(user) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    timezone: user.timezone,
    emailVerifiedAt: user.emailVerifiedAt,
    lastLoginAt: user.lastLoginAt,
    notifyOnAssignment: user.notifyOnAssignment,
    notifyOnComments: user.notifyOnComments,
    notifyOnMentions: user.notifyOnMentions,
    notifyOnDeadlines: user.notifyOnDeadlines,
    emailNotifications: user.emailNotifications,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
