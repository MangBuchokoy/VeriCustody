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

const superAdminSession: AuthUserSession = {
  email: 'admin@office.gov.ph',
  name: 'Dir. Maria Elena R. Santos',
  role: 'SUPER_ADMIN',
  office: 'Office of the Director',
  office_id: 'unit-od',
  office_code: 'OD',
  office_name: 'Office of the Director',
  loggedInAt: '2026-11-25T20:00:00.000Z',
};

const unitAdminSession: AuthUserSession = {
  email: 'head.fbd@office.gov.ph',
  name: 'Grace T. Villalobos, CPA',
  role: 'ADMIN',
  office: 'Finance & Budget Division',
  office_id: 'unit-fbd',
  office_code: 'FBD',
  office_name: 'Finance & Budget Division',
  loggedInAt: '2026-11-25T20:00:00.000Z',
};

const staffSession: AuthUserSession = {
  email: 'records@office.gov.ph',
  name: 'Clarissa M. Bautista',
  role: 'STAFF',
  office: 'Records & Communications Unit',
  office_id: 'unit-rcu',
  office_code: 'RCU',
  office_name: 'Records & Communications Unit',
  loggedInAt: '2026-11-25T20:00:00.000Z',
};

test('normalizeEmail and findRecognizedUser match 3-tier accounts case-insensitively', () => {
  assert.equal(normalizeEmail('  Admin@Office.Gov.Ph '), 'admin@office.gov.ph');

  const superAdmin = findRecognizedUser(
    DEFAULT_ACCESS_REGISTRY,
    'Admin@Office.Gov.Ph'
  );
  assert.equal(superAdmin?.role, 'SUPER_ADMIN');
  assert.equal(superAdmin?.office_code, 'OD');

  const unitAdmin = findRecognizedUser(
    DEFAULT_ACCESS_REGISTRY,
    'HEAD.FBD@OFFICE.GOV.PH'
  );
  assert.equal(unitAdmin?.role, 'ADMIN');
  assert.equal(unitAdmin?.office_code, 'FBD');

  const staff = findRecognizedUser(
    DEFAULT_ACCESS_REGISTRY,
    'RECORDS@OFFICE.GOV.PH'
  );
  assert.equal(staff?.role, 'STAFF');
  assert.equal(staff?.office_code, 'RCU');

  const unknown = findRecognizedUser(
    DEFAULT_ACCESS_REGISTRY,
    'outsider@example.com'
  );
  assert.equal(unknown, null);
});

test('canAccessRoute protects internal, admin, and analytics routes across 3 roles', () => {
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
  assert.equal(canAccessRoute(unitAdminSession, adminRoute).allowed, true);
  assert.equal(canAccessRoute(superAdminSession, adminRoute).allowed, true);

  const analyticsRoute = parseAppRoute('#/dashboard/analytics');
  assert.equal(canAccessRoute(staffSession, analyticsRoute).allowed, false);
  assert.equal(canAccessRoute(unitAdminSession, analyticsRoute).allowed, true);
  assert.equal(canAccessRoute(superAdminSession, analyticsRoute).allowed, true);
});

test('upsertAccessEntry and removeAccessEntry enforce SUPER_ADMIN persistence and Unit Admin scoping', () => {
  // Unit Admin in FBD can add a STAFF user in FBD
  const addedByUnitAdmin = upsertAccessEntry(
    DEFAULT_ACCESS_REGISTRY,
    {
      email: 'new.fbd@office.gov.ph',
      name: 'New FBD Clerk',
      role: 'STAFF',
      office_id: 'unit-fbd',
    },
    'head.fbd@office.gov.ph',
    '2026-11-26T00:00:00.000Z',
    'ADMIN',
    'unit-fbd'
  );
  assert.equal(addedByUnitAdmin.length, 5);
  assert.equal(addedByUnitAdmin[4].office_code, 'FBD');

  // Unit Admin in FBD cannot add staff into RCU or create a SUPER_ADMIN
  assert.throws(() =>
    upsertAccessEntry(
      addedByUnitAdmin,
      {
        email: 'cross.rcu@office.gov.ph',
        name: 'Cross Unit',
        role: 'STAFF',
        office_id: 'unit-rcu',
      },
      'head.fbd@office.gov.ph',
      '2026-11-26T00:00:00.000Z',
      'ADMIN',
      'unit-fbd'
    )
  );
  assert.throws(() =>
    upsertAccessEntry(
      addedByUnitAdmin,
      {
        email: 'escalate@office.gov.ph',
        name: 'Escalate',
        role: 'SUPER_ADMIN',
        office_id: 'unit-fbd',
      },
      'head.fbd@office.gov.ph',
      '2026-11-26T00:00:00.000Z',
      'ADMIN',
      'unit-fbd'
    )
  );

  // Removing or demoting the last SUPER_ADMIN throws
  assert.throws(() => removeAccessEntry(addedByUnitAdmin, 'admin@office.gov.ph'));
  assert.throws(() =>
    upsertAccessEntry(
      addedByUnitAdmin,
      {
        email: 'admin@office.gov.ph',
        name: 'Dir. Santos',
        role: 'ADMIN',
        office_id: 'unit-od',
      },
      'admin@office.gov.ph'
    )
  );
});
