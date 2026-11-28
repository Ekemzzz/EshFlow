import assert from 'node:assert/strict';
import test from 'node:test';
import { invitationStatus } from '../src/lib/invitation-serializer.js';
import { canAssignRole, canManageMember, canManageTeam } from '../src/lib/team-permissions.js';
import {
  createInvitationSchema,
  invitationTokenSchema,
} from '../src/validation/invitation.validation.js';
import { changeMemberRoleSchema } from '../src/validation/workspace.validation.js';

test('team management is limited to owners and admins', () => {
  assert.equal(canManageTeam('owner'), true);
  assert.equal(canManageTeam('admin'), true);
  assert.equal(canManageTeam('member'), false);
  assert.equal(canManageTeam('viewer'), false);
});

test('role grants never include owner and respect the admin boundary', () => {
  for (const role of ['admin', 'member', 'viewer']) {
    assert.equal(canAssignRole('owner', role), true);
  }
  assert.equal(canAssignRole('owner', 'owner'), false);
  assert.equal(canAssignRole('admin', 'admin'), false);
  assert.equal(canAssignRole('admin', 'member'), true);
  assert.equal(canAssignRole('admin', 'viewer'), true);
  assert.equal(canAssignRole('member', 'viewer'), false);
  assert.equal(canAssignRole('viewer', 'viewer'), false);
});

test('member management protects self, the owner, and peer admins', () => {
  const self = { userId: 'u1', role: 'admin' };
  const owner = { userId: 'u2', role: 'owner' };
  const peerAdmin = { userId: 'u3', role: 'admin' };
  const member = { userId: 'u4', role: 'member' };
  const viewer = { userId: 'u5', role: 'viewer' };

  assert.equal(canManageMember('owner', 'u1', self), false);
  assert.equal(canManageMember('owner', 'u1', owner), false);
  assert.equal(canManageMember('admin', 'u1', owner), false);
  assert.equal(canManageMember('admin', 'u1', peerAdmin), false);
  assert.equal(canManageMember('admin', 'u1', member), true);
  assert.equal(canManageMember('admin', 'u1', viewer), true);
  assert.equal(canManageMember('owner', 'u1', peerAdmin), true);
  assert.equal(canManageMember('member', 'u1', member), false);
  assert.equal(canManageMember('viewer', 'u1', viewer), false);
});

test('invitation validation normalizes email and restricts roles', () => {
  const parsed = createInvitationSchema.safeParse({ email: '  New.User@Example.com ' });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.email, 'new.user@example.com');
  assert.equal(parsed.data.role, 'member');
  assert.equal(createInvitationSchema.safeParse({ email: 'a@b.co', role: 'owner' }).success, false);
  assert.equal(createInvitationSchema.safeParse({ email: 'a@b.co', role: 'admin' }).success, true);
  assert.equal(createInvitationSchema.safeParse({ email: 'not-an-email' }).success, false);
  assert.equal(invitationTokenSchema.safeParse({ token: 'short' }).success, false);
  assert.equal(invitationTokenSchema.safeParse({ token: 'x'.repeat(43) }).success, true);
});

test('role changes can never grant owner', () => {
  assert.equal(changeMemberRoleSchema.safeParse({ role: 'owner' }).success, false);
  assert.equal(changeMemberRoleSchema.safeParse({ role: 'admin' }).success, true);
  assert.equal(changeMemberRoleSchema.safeParse({ role: 'member' }).success, true);
  assert.equal(changeMemberRoleSchema.safeParse({ role: 'viewer' }).success, true);
});

test('invitation status reflects the acceptance state machine', () => {
  const now = new Date('2026-11-19T12:00:00Z');
  const future = new Date('2026-11-20T12:00:00Z');
  const past = new Date('2026-11-18T12:00:00Z');
  assert.equal(invitationStatus({ expiresAt: future }, now), 'pending');
  assert.equal(invitationStatus({ expiresAt: past }, now), 'expired');
  assert.equal(invitationStatus({ expiresAt: future, acceptedAt: past }, now), 'accepted');
  assert.equal(invitationStatus({ expiresAt: future, cancelledAt: past }, now), 'cancelled');
  // Accepted wins over expiry: a used invitation never reports as expired.
  assert.equal(invitationStatus({ expiresAt: past, acceptedAt: past }, now), 'accepted');
});
