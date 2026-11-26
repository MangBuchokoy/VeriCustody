import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessRoute,
  DEFAULT_ACCESS_REGISTRY,
  findRecognizedUser,
  normalizeEmail,
  parseAppRoute,
  removeAccessEntry,
  upsertAccessEntry,
} from './authRules';
import type { AuthUserSession } from '../types/document';

const adminSession: AuthUserSession = {
  email: 'admin@agency.example.gov.ph',
  name: 'Office Administrator',
  role: 'ADMIN',
  office: 'Government Office — Document Control',
  loggedInAt: '2026-11-25T20:00:00.000Z',
};

const staffSession: AuthUserSession = {
  email: 'encoder@agency.example.gov.ph',
  name: 'Records Encoder',
  role: 'STAFF',
  office: 'Government Office — Document Control',
  loggedInAt: '2026-11-25T20:00:00.000Z',
};

test('normalizeEmail and findRecognizedUser match case-insensitively', () => {
  assert.equal(
    normalizeEmail('  Admin@Agency.Example.Gov.Ph '),
    'admin@agency.example.gov.ph'
  );
  const admin = findRecognizedUser(
    DEFAULT_ACCESS_REGISTRY,
    'Admin@Agency.Example.Gov.Ph'
  );
  assert.equal(admin?.role, 'ADMIN');

  const staff = findRecognizedUser(
    DEFAULT_ACCESS_REGISTRY,
    'ENCODER@AGENCY.EXAMPLE.GOV.PH'
  );
  assert.equal(staff?.role, 'STAFF');

  const unknown = findRecognizedUser(
    DEFAULT_ACCESS_REGISTRY,
    'outsider@example.com'
  );
  assert.equal(unknown, null);
});

test('canAccessRoute keeps #/verify public and protects internal & admin routes', () => {
  const verifyRoute = parseAppRoute('#/verify/DOC-2026-8F92A');
  assert.equal(canAccessRoute(null, verifyRoute).allowed, true);
  assert.equal(canAccessRoute(staffSession, verifyRoute).allowed, true);

  const dashRoute = parseAppRoute('#/dashboard');
  assert.equal(canAccessRoute(null, dashRoute).allowed, false);
  assert.equal(canAccessRoute(null, dashRoute).redirectTo, '#/login');
  assert.equal(canAccessRoute(staffSession, dashRoute).allowed, true);

  const adminRoute = parseAppRoute('#/dashboard/admin');
  assert.equal(canAccessRoute(null, adminRoute).allowed, false);
  assert.equal(canAccessRoute(staffSession, adminRoute).allowed, false);
  assert.equal(canAccessRoute(staffSession, adminRoute).redirectTo, '#/dashboard');
  assert.equal(canAccessRoute(adminSession, adminRoute).allowed, true);
});

test('upsertAccessEntry and removeAccessEntry enforce at least one ADMIN', () => {
  const added = upsertAccessEntry(
    DEFAULT_ACCESS_REGISTRY,
    {
      email: 'New.Clerk@agency.example.gov.ph',
      name: 'New Clerk',
      role: 'STAFF',
      office: 'Government Office — Document Control',
    },
    'admin@agency.example.gov.ph'
  );
  assert.equal(added.length, 3);
  assert.equal(added[2].email, 'new.clerk@agency.example.gov.ph');

  // Removing staff succeeds
  const afterRemoveStaff = removeAccessEntry(
    added,
    'new.clerk@agency.example.gov.ph'
  );
  assert.equal(afterRemoveStaff.length, 2);

  // Removing or demoting the last remaining ADMIN throws
  assert.throws(() =>
    removeAccessEntry(afterRemoveStaff, 'admin@agency.example.gov.ph')
  );
  assert.throws(() =>
    upsertAccessEntry(
      afterRemoveStaff,
      {
        email: 'admin@agency.example.gov.ph',
        name: 'Office Administrator',
        role: 'STAFF',
        office: 'Government Office — Document Control',
      },
      'admin@agency.example.gov.ph'
    )
  );
});
