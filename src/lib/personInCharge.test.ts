import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignDocumentPersonInCharge,
  filterDocumentsByQuery,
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
    createdAt: '2026-11-24T08:00:00Z',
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
    createdAt: '2026-11-25T09:00:00Z',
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

test('filterDocumentsByQuery matches title, tracking ID, signatory, and person in charge', () => {
  assert.equal(filterDocumentsByQuery(sampleDocs, '8F92A').length, 1);
  assert.equal(filterDocumentsByQuery(sampleDocs, 'Supplemental').length, 1);
  assert.equal(filterDocumentsByQuery(sampleDocs, 'Ramon C. Villanueva').length, 1);
  assert.equal(filterDocumentsByQuery(sampleDocs, 'Paolo G. Reyes').length, 1);
  assert.equal(filterDocumentsByQuery(sampleDocs, '', 'DRAFT_STAMPED').length, 1);
  assert.equal(filterDocumentsByQuery(sampleDocs, 'nonexistent').length, 0);
});
