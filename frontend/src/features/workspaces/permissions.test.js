import { describe, expect, it } from 'vitest';
import {
  canAssignRole,
  canCreateProject,
  canManageMember,
  canManageProject,
  canManageTask,
  canManageWorkspace,
  canTransferOwnership,
} from './permissions';

// These mirror the backend rules; the two sides must never drift, so the
// matrix here is an executable copy of the server's expectations.
describe('workspace-level roles', () => {
  it('owners and admins manage the workspace; members and viewers do not', () => {
    expect(canManageWorkspace('owner')).toBe(true);
    expect(canManageWorkspace('admin')).toBe(true);
    expect(canManageWorkspace('member')).toBe(false);
    expect(canManageWorkspace('viewer')).toBe(false);
  });

  it('only owners transfer ownership', () => {
    expect(canTransferOwnership('owner')).toBe(true);
    expect(canTransferOwnership('admin')).toBe(false);
  });
});

describe('role assignment matrix', () => {
  it('nobody hands out the owner role directly', () => {
    expect(canAssignRole('owner', 'owner')).toBe(false);
    expect(canAssignRole('admin', 'owner')).toBe(false);
  });

  it('owners grant any non-owner role, admins only member/viewer', () => {
    expect(canAssignRole('owner', 'admin')).toBe(true);
    expect(canAssignRole('owner', 'viewer')).toBe(true);
    expect(canAssignRole('admin', 'member')).toBe(true);
    expect(canAssignRole('admin', 'viewer')).toBe(true);
    expect(canAssignRole('admin', 'admin')).toBe(false);
    expect(canAssignRole('member', 'viewer')).toBe(false);
  });
});

describe('member management guards', () => {
  const alice = { userId: 'alice', role: 'admin' };
  const owner = { userId: 'root', role: 'owner' };

  it('blocks self-management and touching owners', () => {
    expect(canManageMember('admin', 'alice', alice)).toBe(false);
    expect(canManageMember('owner', 'root', owner)).toBe(false);
  });

  it('admins cannot manage peer admins, owners can', () => {
    expect(canManageMember('admin', 'someone', alice)).toBe(false);
    expect(canManageMember('owner', 'root', alice)).toBe(true);
  });

  it('members and viewers manage nobody', () => {
    expect(canManageMember('member', 'x', { userId: 'y', role: 'viewer' })).toBe(false);
    expect(canManageMember('viewer', 'x', { userId: 'y', role: 'member' })).toBe(false);
  });
});

describe('resource-level permissions', () => {
  it('viewers are read-only everywhere, even on their own creations', () => {
    expect(canCreateProject('viewer')).toBe(false);
    expect(canManageProject('viewer', 'root', { createdById: 'root' })).toBe(false);
    expect(canManageTask('viewer', 'root', { createdById: 'root', assigneeId: 'root' })).toBe(
      false,
    );
  });

  it('members manage resources they created; owners/admins manage all', () => {
    expect(canCreateProject('member')).toBe(true);
    expect(canManageProject('member', 'me', { createdById: 'me' })).toBe(true);
    expect(canManageProject('member', 'me', { createdById: 'other' })).toBe(false);
    expect(canManageProject('admin', 'me', { createdById: 'other' })).toBe(true);
  });

  it('assignees can manage their tasks without having created them', () => {
    expect(canManageTask('member', 'me', { createdById: 'other', assigneeId: 'me' })).toBe(true);
    expect(canManageTask('member', 'me', { createdById: 'other', assigneeId: 'other' })).toBe(
      false,
    );
  });
});
