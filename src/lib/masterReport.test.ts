import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDocumentTurnaround,
  computeMasterReportSummary,
  flattenCustodyHistory,
  formatRevisionStatusLabel,
  formatSignatureStatusLabel,
} from './masterReport';
import type { DocumentRecord, ScanLogEntry } from '../types/document';

test('masterReport computes turnaround, flattened custody history, and QMS summary counts', () => {
  const docs: DocumentRecord[] = [
    {
      id: 'd1',
      trackingId: 'DOC-2026-8F92A',
      title: 'Memo 1',
      referenceNumber: 'OM-1',
      documentType: 'Memorandum',
      designatedSignatory: 'Dir. Santos',
      issuingOffice: 'Records',
      privacyMode: 'PUBLIC',
      status: 'SUPERSEDED',
      supersededById: 'DOC-2026-8F92A-R1',
      supersededAt: '2026-11-24T12:00:00.000Z',
      stampPosition: 'bottom-right',
      stampScope: 'page-1',
      createdAt: '2026-11-24T08:00:00.000Z',
      createdBy: 'Staff',
      custodyLogs: [
        {
          id: 'L1',
          documentId: 'd1',
          recipientOffice: 'HRDD',
          receivingPerson: 'A. Cruz',
          receivedAt: '2026-11-24T10:30:00.000Z',
          actionStatus: 'Received by Recipient',
          remarks: 'Logged',
          encodedBy: 'Staff',
          encodedAt: '2026-11-24T10:31:00.000Z',
        },
      ],
    },
    {
      id: 'd2',
      trackingId: 'DOC-2026-8F92A-R1',
      title: 'Memo 1 Revised',
      referenceNumber: 'OM-1',
      documentType: 'Memorandum',
      designatedSignatory: 'Dir. Santos',
      issuingOffice: 'Records',
      privacyMode: 'PUBLIC',
      status: 'VERIFIED_ACTIVE',
      supersedesId: 'DOC-2026-8F92A',
      stampPosition: 'bottom-right',
      stampScope: 'page-1',
      createdAt: '2026-11-24T12:00:00.000Z',
      createdBy: 'Staff',
      custodyLogs: [],
      pnpkiMetadata: {
        signatoryCommonName: 'Dir. Santos',
        issuer: 'DICT PNPKI GovCA G2',
        serialNumber: 'AA:BB',
        signingTimestamp: '2026-11-24T12:30:00.000Z',
        sha256Hash: 'a'.repeat(64),
        byteRangeValid: true,
      },
    },
  ];

  const scans: ScanLogEntry[] = [
    {
      id: 'SCN-1',
      tracking_id: 'DOC-2026-8F92A-R1',
      scanned_at: '2026-11-24T14:00:00.000Z',
      device_type: 'Mobile iOS',
      pin_verified: true,
    },
  ];

  const nowMs = Date.parse('2026-11-24T18:00:00.000Z');
  const t1 = computeDocumentTurnaround(docs[0], nowMs);
  assert.equal(t1.formatted, '2h 30m');
  assert.equal(formatRevisionStatusLabel(docs[0]), 'Superseded by DOC-2026-8F92A-R1');
  assert.equal(formatRevisionStatusLabel(docs[1]), 'Revision 1 (Supersedes DOC-2026-8F92A)');
  assert.equal(formatSignatureStatusLabel(docs[1]), 'PKCS#7 Verified (GovCA)');
  assert.match(flattenCustodyHistory(docs[0]), /\[1\].*HRDD \(A\. Cruz\)/);

  const summary = computeMasterReportSummary(docs, scans, nowMs);
  assert.equal(summary.totalDocuments, 2);
  assert.equal(summary.pnpkiVerifiedCount, 1);
  assert.equal(summary.supersededCount, 1);
  assert.equal(summary.scanCounts.get('DOC-2026-8F92A-R1'), 1);
});
