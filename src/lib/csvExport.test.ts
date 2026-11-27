import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeCsvCell,
  generateDocumentsCsv,
  generateMasterLogCsv,
} from './csvExport';
import type { DocumentRecord, ScanLogEntry } from '../types/document';

test('escapeCsvCell quotes commas, double quotes, and neutralizes formula prefixes', () => {
  assert.equal(escapeCsvCell('Simple Text'), 'Simple Text');
  assert.equal(escapeCsvCell('Office, Division'), '"Office, Division"');
  assert.equal(escapeCsvCell('He said "Approved"'), '"He said ""Approved"""');
  assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
});

test('generateDocumentsCsv exports headers, latest custody status, and omits PIN codes', () => {
  const docs: DocumentRecord[] = [
    {
      id: 'd1',
      trackingId: 'DOC-2026-8F92A',
      title: 'Hybrid Work, Policy "Q4"',
      referenceNumber: 'OM-2026-114',
      documentType: 'Memorandum',
      designatedSignatory: 'Dir. Maria Elena R. Santos',
      issuingOffice: 'DICT Region IV-A',
      privacyMode: 'PIN_PROTECTED',
      pinCode: '482910',
      status: 'VERIFIED_ACTIVE',
      stampPosition: 'bottom-right',
      stampScope: 'page-1',
      createdAt: '2026-11-24T08:12:00.000Z',
      createdBy: 'Clarissa M. Bautista',
      personInCharge: 'Elena G. Navarro',
      custodyLogs: [
        {
          id: 'LOG-1',
          documentId: 'd1',
          recipientOffice: 'Records Unit',
          receivingPerson: 'Clarissa Bautista',
          receivedAt: '2026-11-24T08:45:00.000Z',
          actionStatus: 'Released',
          remarks: 'Released',
          encodedBy: 'Clarissa Bautista',
          encodedAt: '2026-11-24T08:46:00.000Z',
        },
        {
          id: 'LOG-2',
          documentId: 'd1',
          recipientOffice: 'HRD Division',
          receivingPerson: 'Arlene Magbanua',
          receivedAt: '2026-11-24T09:42:00.000Z',
          actionStatus: 'Received by Recipient',
          remarks: 'Stamped received',
          encodedBy: 'Clarissa Bautista',
          encodedAt: '2026-11-24T09:50:00.000Z',
        },
      ],
    },
    {
      id: 'd2',
      trackingId: 'DOC-2026-DRAFT',
      title: 'Draft Advisory',
      referenceNumber: 'ADV-2026-002',
      documentType: 'Advisory',
      designatedSignatory: 'Usec. Ramon Villanueva',
      issuingOffice: 'Finance Division',
      privacyMode: 'PUBLIC',
      status: 'DRAFT_STAMPED',
      stampPosition: 'bottom-left',
      stampScope: 'page-1',
      createdAt: '2026-11-25T10:00:00.000Z',
      createdBy: 'Rafael D. Mendoza',
      custodyLogs: [],
    },
  ];

  const csv = generateDocumentsCsv(docs, Date.parse('2026-11-24T12:00:00.000Z'));
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 3);
  assert.match(
    lines[0],
    /^Tracking ID,Tracking Track,Reference Number,Document Title/
  );
  assert.match(lines[1], /"Hybrid Work, Policy ""Q4"""/);
  assert.match(lines[1], /Elena G\. Navarro/);
  assert.match(lines[1], /HRD Division,2h 18m,ON TRACK/);
  assert.match(lines[1], /2,Received by Recipient,HRD Division,Arlene Magbanua/);
  assert.doesNotMatch(lines[1], /482910/);
  assert.match(lines[2], /0,No Custody Logs Yet/);

  const scans: ScanLogEntry[] = [
    {
      id: 'S1',
      tracking_id: 'DOC-2026-8F92A',
      scanned_at: '2026-11-24T10:00:00.000Z',
      device_type: 'Mobile iOS',
      pin_verified: true,
    },
  ];
  const masterCsv = generateMasterLogCsv(
    docs,
    scans,
    Date.parse('2026-11-24T12:00:00.000Z')
  );
  const masterLines = masterCsv.split('\r\n');
  assert.match(
    masterLines[0],
    /^Tracking ID,Revision Status,Reference No\.,Document Title,Type,Privacy Mode,PNPKI Signatory,Signature Status,Total External Scans,Created Date,Latest Custody Status,Turnaround Duration,Flattened Chain-of-Custody History$/
  );
  assert.match(masterLines[1], /,1,2026-11-24T08:12:00\.000Z,Received by Recipient,1h 30m \(1\.5h\),/);
  assert.doesNotMatch(masterLines[1], /482910/);

  const wholeAgencyCsv = generateMasterLogCsv(
    docs,
    scans,
    Date.parse('2026-11-24T12:00:00.000Z'),
    {
      deploymentMode: 'WHOLE_AGENCY',
      agencyUnits: [
        {
          id: 'u-hrd',
          code: 'HRD',
          name: 'HRD Division',
          unit_type: 'DIVISION',
          parent_office_id: null,
          is_active: true,
          updated_at: '2026-11-24T00:00:00.000Z',
        },
      ],
    }
  );
  const wholeLines = wholeAgencyCsv.split('\r\n');
  assert.match(wholeLines[0], /,Turnaround Duration,Division Dwell-Time Breakdown,Flattened Chain-of-Custody History$/);
  assert.match(wholeLines[1], /HRD: 2h 18m \[Active Hold\]/);
});
