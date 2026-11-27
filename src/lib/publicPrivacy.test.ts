import test from 'node:test';
import assert from 'node:assert/strict';
import { projectDocumentForPublicView } from './publicPrivacy';
import type { DocumentRecord } from '../types/document';

const sampleConfidentialDoc: DocumentRecord = {
  id: 'doc-secret',
  trackingId: 'DOC-2026-3K71P',
  title: 'Confidential Budget Realignment Memo',
  referenceNumber: 'FIN-IND-2026-089',
  documentType: 'Endorsement',
  designatedSignatory: 'Usec. Ramon C. Villanueva, CPA',
  issuingOffice: 'Finance & Budget Division',
  privacyMode: 'PIN_PROTECTED',
  pinCode: '482910',
  status: 'VERIFIED_ACTIVE',
  stampPosition: 'bottom-center',
  stampScope: 'page-1',
  signedPdfId: 'seed-fin-signed',
  signedPdfFileName: 'FIN-IND-2026-089-PNPKI-Signed.pdf',
  pnpkiMetadata: {
    signatoryCommonName: 'Ramon C. Villanueva',
    issuer: 'DICT PNPKI GovCA G2',
    serialNumber: '4A:91:C0:22:7F:18:9B:04',
    signingTimestamp: '2026-11-25T09:15:00.000Z',
    sha256Hash: 'a'.repeat(64),
    byteRangeValid: true,
  },
  createdAt: '2026-11-25T09:00:00.000Z',
  createdBy: 'Grace T. Villalobos, CPA',
  createdByEmail: 'head.fbd@office.gov.ph',
  createdByRole: 'ADMIN',
  personInCharge: 'Rafael D. Mendoza',
  custodyLogs: [
    {
      id: 'LOG-1',
      documentId: 'doc-secret',
      recipientOffice: 'DBM Liaison',
      receivingPerson: 'Lester Navarro',
      receivedAt: '2026-11-25T14:10:00.000Z',
      actionStatus: 'Received by Recipient',
      remarks: 'Received sealed packet.',
      encodedBy: 'Clarissa M. Bautista',
      loggedByEmail: 'records@office.gov.ph',
      loggedByRole: 'STAFF',
      encodedAt: '2026-11-25T14:22:00.000Z',
    },
  ],
};

test('projectDocumentForPublicView hides sensitive metadata behind PIN gate when locked', () => {
  const locked = projectDocumentForPublicView(
    sampleConfidentialDoc,
    false,
    'Records Unit',
    false
  );
  assert.equal(locked.isLockedByPin, true);
  assert.equal(locked.trackingId, 'DOC-2026-3K71P');
  assert.equal('title' in locked, false);
  assert.equal('pnpkiMetadata' in locked, false);
  assert.equal('custodyEvents' in locked, false);
  assert.equal(JSON.stringify(locked).includes('Ramon C. Villanueva'), false);
  assert.equal(JSON.stringify(locked).includes('4A:91:C0:22'), false);
});

test('projectDocumentForPublicView strips internal staff emails and shows only office unit on public timeline when unlocked', () => {
  const unlocked = projectDocumentForPublicView(
    sampleConfidentialDoc,
    true,
    'Records Unit',
    false
  );
  assert.equal(unlocked.isLockedByPin, false);
  assert.equal(unlocked.isLockedByAgencyAuth, false);
  if (!unlocked.isLockedByPin && !unlocked.isLockedByAgencyAuth) {
    assert.equal(
      unlocked.pnpkiMetadata?.signatoryCommonName,
      'Ramon C. Villanueva'
    );
    assert.equal(unlocked.custodyEvents.length, 1);
    assert.equal(
      unlocked.custodyEvents[0].loggedByOfficeLabel,
      'Logged by Records Unit'
    );
  }

  const serialized = JSON.stringify(unlocked);
  assert.equal(serialized.includes('head.fbd@office.gov.ph'), false);
  assert.equal(serialized.includes('records@office.gov.ph'), false);
  assert.equal(serialized.includes('Clarissa M. Bautista'), false);
  assert.equal(serialized.includes('482910'), false);
});

test('projectDocumentForPublicView enforces AGENCY_INTERNAL gate for public visitors and unlocks for authenticated agency staff', () => {
  const internalDoc: DocumentRecord = {
    ...sampleConfidentialDoc,
    trackingId: 'DOC-2026-9M44K',
    privacyMode: 'AGENCY_INTERNAL',
    pinCode: undefined,
  };

  const publicBlocked = projectDocumentForPublicView(
    internalDoc,
    false,
    'Legal & Compliance Office',
    false
  );
  assert.equal(publicBlocked.isLockedByPin, false);
  assert.equal(publicBlocked.isLockedByAgencyAuth, true);
  assert.equal('title' in publicBlocked, false);
  assert.equal(JSON.stringify(publicBlocked).includes('Ramon C. Villanueva'), false);

  const staffAllowed = projectDocumentForPublicView(
    internalDoc,
    false,
    'Legal & Compliance Office',
    true
  );
  assert.equal(staffAllowed.isLockedByPin, false);
  assert.equal(staffAllowed.isLockedByAgencyAuth, false);
  if (!staffAllowed.isLockedByPin && !staffAllowed.isLockedByAgencyAuth) {
    assert.equal(staffAllowed.title, 'Confidential Budget Realignment Memo');
  }
});

test('projectDocumentForPublicView hides hardcopy voucher payee and amount before PIN unlock', () => {
  const lockedVoucher = projectDocumentForPublicView(
    {
      ...sampleConfidentialDoc,
      trackingTrack: 'HARDCOPY_PHYSICAL',
      status: 'HARDCOPY_ACTIVE',
      documentType: 'Obligation Voucher (ObR/ORS)',
      payee: 'Secret Vendor Corp',
      amount: 'PHP 950,000.00',
    },
    false,
    'Budget Unit',
    false
  );
  assert.equal(lockedVoucher.isLockedByPin, true);
  assert.equal(
    JSON.stringify(lockedVoucher).includes('Secret Vendor Corp'),
    false
  );
  assert.equal(JSON.stringify(lockedVoucher).includes('950,000'), false);
});
