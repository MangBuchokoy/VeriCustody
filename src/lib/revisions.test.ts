import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canIssueRevision,
  getBaseTrackingId,
  getNextRevisionTrackingId,
  getRevisionAncestors,
  getRevisionNumber,
  markRecordAsSuperseded,
  resolveLatestActiveRevision,
} from './revisions';
import type { DocumentRecord } from '../types/document';

function makeDoc(overrides: Partial<DocumentRecord> = {}): DocumentRecord {
  return {
    id: 'doc-1',
    trackingId: 'DOC-2026-8F92A',
    title: 'Sample Memorandum',
    referenceNumber: 'OM-2026-114',
    documentType: 'Memorandum',
    designatedSignatory: 'Dir. Maria Santos',
    issuingOffice: 'Document Control',
    privacyMode: 'PUBLIC',
    status: 'VERIFIED_ACTIVE',
    stampPosition: 'bottom-right',
    stampScope: 'page-1',
    createdAt: '2026-11-24T08:00:00.000Z',
    createdBy: 'Encoder',
    custodyLogs: [],
    ...overrides,
  };
}

test('getNextRevisionTrackingId increments -R1, -R2, -R3 safely', () => {
  assert.equal(getBaseTrackingId('DOC-2026-8F92A-R2'), 'DOC-2026-8F92A');
  assert.equal(getRevisionNumber('DOC-2026-8F92A'), 0);
  assert.equal(getRevisionNumber('DOC-2026-8F92A-R3'), 3);

  assert.equal(
    getNextRevisionTrackingId('DOC-2026-8F92A', ['DOC-2026-8F92A']),
    'DOC-2026-8F92A-R1'
  );
  assert.equal(
    getNextRevisionTrackingId('DOC-2026-8F92A-R1', [
      'DOC-2026-8F92A',
      'DOC-2026-8F92A-R1',
      'DOC-2026-8F92A-R2',
    ]),
    'DOC-2026-8F92A-R3'
  );
});

test('markRecordAsSuperseded transitions active doc to SUPERSEDED and links ancestors', () => {
  const original = makeDoc();
  assert.equal(canIssueRevision(original), true);
  assert.equal(canIssueRevision(makeDoc({ status: 'DRAFT_STAMPED' })), false);

  const supersededOriginal = markRecordAsSuperseded(
    original,
    'DOC-2026-8F92A-R1',
    '2026-11-26T10:00:00.000Z'
  );
  assert.equal(supersededOriginal.status, 'SUPERSEDED');
  assert.equal(supersededOriginal.supersededById, 'DOC-2026-8F92A-R1');
  assert.equal(canIssueRevision(supersededOriginal), false);

  const rev1 = makeDoc({
    id: 'doc-r1',
    trackingId: 'DOC-2026-8F92A-R1',
    supersedesId: 'DOC-2026-8F92A',
    status: 'SUPERSEDED',
    supersededById: 'DOC-2026-8F92A-R2',
  });
  const rev2 = makeDoc({
    id: 'doc-r2',
    trackingId: 'DOC-2026-8F92A-R2',
    supersedesId: 'DOC-2026-8F92A-R1',
    status: 'VERIFIED_ACTIVE',
  });

  const all = [supersededOriginal, rev1, rev2];
  const ancestors = getRevisionAncestors(rev2, all);
  assert.deepEqual(
    ancestors.map((a) => a.trackingId),
    ['DOC-2026-8F92A-R1', 'DOC-2026-8F92A']
  );

  const latest = resolveLatestActiveRevision(supersededOriginal, all);
  assert.equal(latest.trackingId, 'DOC-2026-8F92A-R2');
});
