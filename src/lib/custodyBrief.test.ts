import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildDocumentBrief } from './custodyBrief.ts';

describe('buildDocumentBrief', () => {
  it('summarizes a verified PIN-protected document with custody logs', () => {
    const result = buildDocumentBrief({
      trackingId: 'DOC-2026-3K71P',
      title: 'Confidential Legal Opinion',
      referenceNumber: 'LO-2026-014',
      documentType: 'Legal Opinion',
      designatedSignatory: 'Atty. Maria Santos',
      issuingOffice: 'Legal Division',
      privacyMode: 'PIN_PROTECTED',
      personInCharge: 'Clarissa M. Bautista',
      status: 'VERIFIED_ACTIVE',
      custodyLogs: [
        {
          actionStatus: 'RECEIVED',
          recipientOffice: 'Office of the Director',
          receivingPerson: 'J. Cruz',
          receivedAt: '2026-11-20T09:00:00Z',
        },
      ],
    });

    assert.match(result.summary, /DOC-2026-3K71P/);
    assert.match(result.complianceCheck, /R\.A\. 8792 satisfied/);
    assert.match(result.complianceCheck, /6-digit PIN/);
    assert.match(result.nextRecommendedAction, /Office of the Director/);
    assert.match(result.draftRoutingNote, /DOC-2026-3K71P/);
  });

  it('guides draft documents toward Stage 3 PNPKI upload and answers custom questions', () => {
    const result = buildDocumentBrief({
      trackingId: 'DOC-2026-9A11B',
      title: 'Draft Memorandum',
      designatedSignatory: 'Dir. Elena Reyes',
      status: 'DRAFT_STAMPED',
      privacyMode: 'PUBLIC',
      question: 'Where is the document status right now?',
    });

    assert.match(result.summary, /DRAFT_STAMPED/);
    assert.match(result.complianceCheck, /R\.A\. 8792 pending/);
    assert.match(result.nextRecommendedAction, /Stage 3/);
  });
});
