import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendCustodyLog,
  buildVerificationUrl,
  canAddCustodyLog,
  canTransitionToVerified,
  generateSixDigitPin,
  generateTrackingId,
  getLifecycleStages,
  lockDocumentAsVerified,
  validatePinFormat,
  verifyDocumentPin,
} from './lifecycle';
import type { DocumentRecord } from '../types/document';

function makeDraftRecord(overrides: Partial<DocumentRecord> = {}): DocumentRecord {
  return {
    id: 'doc-1',
    trackingId: 'DOC-2026-8F92A',
    title: 'Sample Memorandum',
    referenceNumber: 'OM-2026-001',
    documentType: 'Memorandum',
    designatedSignatory: 'Dir. Maria Santos',
    issuingOffice: 'Office of the Director',
    privacyMode: 'PUBLIC',
    status: 'DRAFT_STAMPED',
    stampPosition: 'bottom-right',
    stampScope: 'page-1',
    stampedPdfId: 'blob-stamped-1',
    createdAt: '2026-11-25T08:00:00Z',
    createdBy: 'Records Officer A',
    custodyLogs: [],
    ...overrides,
  };
}

test('generateTrackingId formats DOC-YYYY-XXXXX and avoids collisions', () => {
  const existing = ['DOC-2026-8F92A'];
  const id = generateTrackingId(existing, 2026);
  assert.match(id, /^DOC-2026-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{5}$/);
  assert.notEqual(id, 'DOC-2026-8F92A');
});

test('generateSixDigitPin produces valid 6-digit numeric strings', () => {
  for (let i = 0; i < 20; i += 1) {
    const pin = generateSixDigitPin();
    assert.equal(validatePinFormat(pin), true);
  }
  assert.equal(validatePinFormat('12345'), false);
  assert.equal(validatePinFormat('12345A'), false);
});

test('verifyDocumentPin enforces PIN on PIN_PROTECTED and allows PUBLIC', () => {
  assert.equal(verifyDocumentPin({ privacyMode: 'PUBLIC' }, ''), true);
  assert.equal(
    verifyDocumentPin({ privacyMode: 'PIN_PROTECTED', pinCode: '482910' }, '482910'),
    true
  );
  assert.equal(
    verifyDocumentPin({ privacyMode: 'PIN_PROTECTED', pinCode: '482910' }, '000000'),
    false
  );
});

test('buildVerificationUrl generates hash route with tracking id', () => {
  assert.equal(buildVerificationUrl('DOC-2026-8F92A'), '#/verify/DOC-2026-8F92A');
  assert.equal(
    buildVerificationUrl('DOC-2026-8F92A', 'https://portal.gov.ph/'),
    'https://portal.gov.ph#/verify/DOC-2026-8F92A'
  );
});

test('lifecycle locks signed PDF and blocks re-verification', () => {
  const draft = makeDraftRecord();
  assert.equal(canTransitionToVerified(draft), true);
  assert.equal(canAddCustodyLog(draft), false);

  const verified = lockDocumentAsVerified(
    draft,
    'blob-signed-1',
    'memo-signed.pdf',
    {
      signatoryCommonName: 'Maria Elena R. Santos',
      issuer: 'DICT PNPKI GovCA',
      serialNumber: '4A:91:C0:22',
      signingTimestamp: '2026-11-25T10:00:00Z',
      sha256Hash: 'abc123',
      byteRangeValid: true,
    }
  );

  assert.equal(verified.status, 'VERIFIED_ACTIVE');
  assert.equal(canTransitionToVerified(verified), false);
  assert.equal(canAddCustodyLog(verified), true);
  assert.throws(() =>
    lockDocumentAsVerified(verified, 'x', 'x.pdf', verified.pnpkiMetadata!)
  );
});

test('appendCustodyLog is append-only and supports correction notes', () => {
  const draft = makeDraftRecord();
  assert.throws(() =>
    appendCustodyLog(draft, {
      recipientOffice: 'Budget Division',
      receivingPerson: 'Juan Dela Cruz',
      receivedAt: '2026-11-25T10:30:00Z',
      actionStatus: 'Released',
      remarks: 'Initial handoff',
      encodedBy: 'Clerk 1',
    })
  );

  const verified = lockDocumentAsVerified(draft, 'blob-signed-1', 'signed.pdf', {
    signatoryCommonName: 'Maria Santos',
    issuer: 'DICT GovCA',
    serialNumber: '11:22',
    signingTimestamp: '2026-11-25T10:00:00Z',
    sha256Hash: 'deadbeef',
    byteRangeValid: true,
  });

  const withFirstLog = appendCustodyLog(verified, {
    recipientOffice: 'Budget Division',
    receivingPerson: 'Juan Dela Cruz',
    receivedAt: '2026-11-25T10:30:00Z',
    actionStatus: 'Received by Recipient',
    remarks: 'Received hardcopy & email copy',
    encodedBy: 'Clerk 1',
  });
  assert.equal(withFirstLog.custodyLogs.length, 1);

  const firstId = withFirstLog.custodyLogs[0].id;
  const withCorrection = appendCustodyLog(withFirstLog, {
    recipientOffice: 'Budget Division - Unit B',
    receivingPerson: 'Juan M. Dela Cruz',
    receivedAt: '2026-11-25T10:35:00Z',
    actionStatus: 'Received by Recipient',
    remarks: 'Correction: Middle initial and specific unit clarified',
    encodedBy: 'Clerk 1',
    correctsLogId: firstId,
  });

  assert.equal(withCorrection.custodyLogs.length, 2);
  assert.equal(withCorrection.custodyLogs[1].correctsLogId, firstId);
  assert.equal(withCorrection.custodyLogs[0].recipientOffice, 'Budget Division');
});

test('getLifecycleStages returns 5 stages reflecting current status', () => {
  const draft = makeDraftRecord();
  const draftStages = getLifecycleStages(draft);
  assert.equal(draftStages.length, 5);
  assert.equal(draftStages[2].state, 'current');
  assert.equal(draftStages[4].state, 'upcoming');

  const verified = lockDocumentAsVerified(draft, 'blob-signed-1', 'signed.pdf', {
    signatoryCommonName: 'Maria Santos',
    issuer: 'DICT GovCA',
    serialNumber: '11:22',
    signingTimestamp: '2026-11-25T10:00:00Z',
    sha256Hash: 'deadbeef',
    byteRangeValid: true,
  });
  const verifiedStages = getLifecycleStages(verified);
  assert.equal(verifiedStages[2].state, 'completed');
  assert.equal(verifiedStages[3].state, 'current');
  assert.equal(verifiedStages[4].state, 'completed');
});
