import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignDocumentPersonInCharge,
  filterDocumentsByQuery,
  getAccessibleDocumentsForUser,
  matchesDocumentDateRange,
  upsertStaffOfficer,
} from './personInCharge';
import type { DocumentRecord, StaffOfficer } from '../types/document';

const sampleStaff: StaffOfficer[] = [
  {
    id: 'staff-1',
    name: 'Clarissa M. Bautista',
    role: 'Records Officer III',
    office: 'Records & Document Control Unit',
  },
];

const sampleDocs: DocumentRecord[] = [
  {
    id: 'd1',
    trackingId: 'DOC-2026-8F92A',
    title: 'Hybrid Work Guidelines',
    referenceNumber: 'OM-2026-114',
    documentType: 'Memorandum',
    designatedSignatory: 'Dir. Maria Elena R. Santos',
    issuingOffice: 'DICT Region IV-A',
    privacyMode: 'PUBLIC',
    status: 'VERIFIED_ACTIVE',
    stampPosition: 'bottom-right',
    stampScope: 'page-1',
    createdAt: '2026-11-24T12:00:00Z',
    createdBy: 'Clarissa M. Bautista',
    personInCharge: 'Clarissa M. Bautista',
    custodyLogs: [],
  },
  {
    id: 'd2',
    trackingId: 'DOC-2026-3K71P',
    title: 'Supplemental MOOE Realignment',
    referenceNumber: 'FIN-IND-2026-089',
    documentType: 'Endorsement',
    designatedSignatory: 'Usec. Ramon C. Villanueva',
    issuingOffice: 'Finance Division',
    privacyMode: 'PIN_PROTECTED',
    pinCode: '482910',
    status: 'DRAFT_STAMPED',
    stampPosition: 'bottom-center',
    stampScope: 'page-1',
    createdAt: '2026-11-25T12:00:00Z',
    createdBy: 'Rafael D. Mendoza',
    personInCharge: 'Atty. Paolo G. Reyes',
    custodyLogs: [],
  },
];

test('upsertStaffOfficer adds a new person in charge and updates existing ones', () => {
  const added = upsertStaffOfficer(sampleStaff, {
    name: 'Elena G. Navarro',
    role: 'Administrative Officer II',
    office: 'Finance Division',
  });
  assert.equal(added.updatedList.length, 2);
  assert.equal(added.savedOfficer.name, 'Elena G. Navarro');

  const edited = upsertStaffOfficer(added.updatedList, {
    id: added.savedOfficer.id,
    name: 'Elena G. Navarro-Cruz',
    role: 'Senior Administrative Officer',
    office: 'Budget Division',
  });
  assert.equal(edited.updatedList.length, 2);
  assert.equal(edited.updatedList[1].name, 'Elena G. Navarro-Cruz');
  assert.equal(edited.updatedList[1].office, 'Budget Division');

  assert.throws(() =>
    upsertStaffOfficer(sampleStaff, { name: '  ', role: 'Clerk', office: 'Records' })
  );
});

test('assignDocumentPersonInCharge updates person in charge without mutating input', () => {
  const updated = assignDocumentPersonInCharge(sampleDocs[0], 'Rafael D. Mendoza');
  assert.equal(updated.personInCharge, 'Rafael D. Mendoza');
  assert.equal(sampleDocs[0].personInCharge, 'Clarissa M. Bautista');
  assert.throws(() => assignDocumentPersonInCharge(sampleDocs[0], '   '));
});

test('filterDocumentsByQuery matches title, tracking ID, signatory, person in charge, payee, and OVERDUE/HARDCOPY filters', () => {
  const now = Date.parse('2026-11-30T09:00:00Z');
  const docsWithHardcopy: DocumentRecord[] = [
    ...sampleDocs,
    {
      id: 'd3',
      trackingId: 'DOC-2026-V742H',
      trackingTrack: 'HARDCOPY_PHYSICAL',
      title: 'Obligation Voucher — IT Maintenance',
      referenceNumber: 'OBR-2026-410',
      documentType: 'Obligation Voucher (ObR/ORS)',
      designatedSignatory: 'Budget Officer III',
      issuingOffice: 'Accounting Unit',
      payee: 'Northstar Systems Corp.',
      amount: 'PHP 120,000.00',
      slaHours: 72,
      privacyMode: 'PUBLIC',
      status: 'HARDCOPY_ACTIVE',
      stampPosition: 'bottom-right',
      stampScope: 'page-1',
      createdAt: '2026-11-26T12:00:00Z',
      createdBy: 'Records Encoder',
      custodyLogs: [],
    },
  ];
  assert.equal(filterDocumentsByQuery(docsWithHardcopy, '8F92A').length, 1);
  assert.equal(filterDocumentsByQuery(docsWithHardcopy, 'Supplemental').length, 1);
  assert.equal(filterDocumentsByQuery(docsWithHardcopy, 'DOC-2026 MOOE').length, 1);
  assert.equal(filterDocumentsByQuery(docsWithHardcopy, 'Ramon C. Villanueva').length, 1);
  assert.equal(filterDocumentsByQuery(docsWithHardcopy, 'Paolo G. Reyes').length, 1);
  assert.equal(filterDocumentsByQuery(docsWithHardcopy, 'Northstar').length, 1);
  assert.equal(filterDocumentsByQuery(docsWithHardcopy, '', 'DRAFT_STAMPED', now).length, 1);
  assert.equal(filterDocumentsByQuery(docsWithHardcopy, '', 'HARDCOPY_ACTIVE', now).length, 1);
  assert.equal(filterDocumentsByQuery(docsWithHardcopy, '', 'OVERDUE', now).length, 3);
  assert.equal(filterDocumentsByQuery(docsWithHardcopy, 'nonexistent').length, 0);
});

test('filterDocumentsByQuery supports date range filtering by fromDate and toDate', () => {
  const now = Date.parse('2026-11-30T09:00:00Z');
  const docsWithDates: DocumentRecord[] = [
    ...sampleDocs,
    {
      ...sampleDocs[0],
      id: 'd3',
      trackingId: 'DOC-2026-9M44K',
      title: 'Procurement SLA Advisory',
      createdAt: '2026-11-27T12:00:00Z',
    },
  ];

  // From Nov 25 onwards -> d2 (Nov 25) + d3 (Nov 27)
  assert.equal(
    filterDocumentsByQuery(docsWithDates, '', 'ALL', now, {
      fromDate: '2026-11-25',
    }).length,
    2
  );

  // Up to Nov 24 -> d1 (Nov 24)
  assert.equal(
    filterDocumentsByQuery(docsWithDates, '', 'ALL', now, {
      toDate: '2026-11-24',
    }).length,
    1
  );

  // Bounded range Nov 25..Nov 26 combined with Title query
  const bounded = filterDocumentsByQuery(docsWithDates, 'MOOE', 'ALL', now, {
    fromDate: '2026-11-25',
    toDate: '2026-11-26',
  });
  assert.equal(bounded.length, 1);
  assert.equal(bounded[0].trackingId, 'DOC-2026-3K71P');

  // Inverted range yields empty results
  assert.equal(
    matchesDocumentDateRange(docsWithDates[0], {
      fromDate: '2026-11-28',
      toDate: '2026-11-24',
    }),
    false
  );
});

test('getAccessibleDocumentsForUser respects Whole-Agency transparency rules', () => {
  const doc3: DocumentRecord = { ...sampleDocs[0], id: 'd3', trackingId: 'DOC-2026-9M44K' };
  const all = [sampleDocs[0], sampleDocs[1], doc3];
  const split = { incoming: [sampleDocs[0]], originated: [sampleDocs[1]] };

  // SUPER_ADMIN always sees all documents globally
  assert.equal(
    getAccessibleDocumentsForUser(all, { role: 'SUPER_ADMIN' }, 'WHOLE_AGENCY', split, false).length,
    3
  );
  // STAFF with transparency enabled sees all documents globally
  assert.equal(
    getAccessibleDocumentsForUser(all, { role: 'STAFF' }, 'WHOLE_AGENCY', split, true).length,
    3
  );
  // STAFF with transparency disabled sees only incoming + originated union
  assert.equal(
    getAccessibleDocumentsForUser(all, { role: 'STAFF' }, 'WHOLE_AGENCY', split, false).length,
    2
  );
});
