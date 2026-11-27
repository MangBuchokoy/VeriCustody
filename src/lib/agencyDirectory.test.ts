import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AGENCY_UNITS,
  buildUnitTree,
  bulkReassignUsersToUnit,
  deactivateAgencyUnit,
  formatUnitDisplayName,
  isUnitReferencedInHistory,
  syncUnitMetadataToRegistry,
  upsertAgencyUnit,
} from './agencyDirectory';
import type { AccessRegistryEntry, DocumentRecord } from '../types/document';

const sampleDocs: DocumentRecord[] = [
  {
    id: 'doc-1',
    trackingId: 'DOC-2026-AAAAA',
    title: 'Sample Routing',
    referenceNumber: 'OM-1',
    documentType: 'Memorandum',
    designatedSignatory: 'Dir. Santos',
    issuingOffice: 'Finance & Budget Division',
    originating_office_id: 'unit-fbd',
    originating_office_code: 'FBD',
    current_office_id: 'unit-fbd',
    current_office_name: 'Finance & Budget Division',
    privacyMode: 'PUBLIC',
    status: 'VERIFIED_ACTIVE',
    stampPosition: 'bottom-right',
    stampScope: 'page-1',
    createdAt: '2026-11-20T08:00:00.000Z',
    createdBy: 'Grace',
    custodyLogs: [],
  },
];

const sampleRegistry: AccessRegistryEntry[] = [
  {
    email: 'head.fbd@office.gov.ph',
    name: 'Grace T. Villalobos',
    role: 'ADMIN',
    office: 'Finance & Budget Division',
    office_id: 'unit-fbd',
    office_code: 'FBD',
    office_name: 'Finance & Budget Division',
    addedAt: '2026-11-01T08:00:00.000Z',
    addedBy: 'system',
  },
];

test('buildUnitTree nests FBD and RCU under OD while keeping LCO at root', () => {
  const tree = buildUnitTree(DEFAULT_AGENCY_UNITS);
  assert.equal(tree.length, 2);
  const odNode = tree.find((n) => n.unit.code === 'OD');
  const lcoNode = tree.find((n) => n.unit.code === 'LCO');
  assert.ok(odNode);
  assert.ok(lcoNode);
  assert.equal(odNode.children.length, 2);
  assert.deepEqual(
    odNode.children.map((c) => c.unit.code).sort(),
    ['FBD', 'RCU']
  );
});

test('upsertAgencyUnit enforces unique uppercase codes and syncUnitMetadataToRegistry updates staff', () => {
  assert.throws(() =>
    upsertAgencyUnit(DEFAULT_AGENCY_UNITS, {
      code: 'fbd',
      name: 'Duplicate Code',
      unit_type: 'DIVISION',
      parent_office_id: 'unit-od',
    })
  );

  const { updatedUnits, savedUnit } = upsertAgencyUnit(DEFAULT_AGENCY_UNITS, {
    id: 'unit-fbd',
    code: 'FIN',
    name: 'Financial Management Division',
    unit_type: 'DIVISION',
    parent_office_id: 'unit-od',
  });
  assert.equal(updatedUnits.find((u) => u.id === 'unit-fbd')?.code, 'FIN');

  const synced = syncUnitMetadataToRegistry(sampleRegistry, savedUnit);
  assert.equal(synced[0].office_code, 'FIN');
  assert.equal(synced[0].office_name, 'Financial Management Division');
  assert.equal(synced[0].office, 'Financial Management Division');
});

test('deactivateAgencyUnit blocks when active staff remain and enforces soft-deactivation after bulk reassignment', () => {
  const fbd = DEFAULT_AGENCY_UNITS.find((u) => u.id === 'unit-fbd')!;
  assert.equal(isUnitReferencedInHistory(fbd, sampleDocs), true);

  // Blocked while staff assigned
  assert.throws(
    () =>
      deactivateAgencyUnit(
        DEFAULT_AGENCY_UNITS,
        'unit-fbd',
        sampleDocs,
        sampleRegistry
      ),
    /Reassign 1 assigned staff/
  );

  const od = DEFAULT_AGENCY_UNITS.find((u) => u.id === 'unit-od')!;
  const { updatedRegistry, movedCount } = bulkReassignUsersToUnit(
    sampleRegistry,
    'unit-fbd',
    od
  );
  assert.equal(movedCount, 1);
  assert.equal(updatedRegistry[0].office_id, 'unit-od');

  const { updatedUnits, deactivatedUnit, referencedInHistory } =
    deactivateAgencyUnit(
      DEFAULT_AGENCY_UNITS,
      'unit-fbd',
      sampleDocs,
      updatedRegistry
    );
  assert.equal(referencedInHistory, true);
  assert.equal(deactivatedUnit.is_active, false);
  assert.equal(
    formatUnitDisplayName(
      'Finance & Budget Division',
      'unit-fbd',
      updatedUnits
    ),
    'Finance & Budget Division (Inactive)'
  );
});
