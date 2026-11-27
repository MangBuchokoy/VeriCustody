import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeDwellStatus, formatDurationShort } from './dwellTime.ts';

describe('dwellTime & R.A. 11032 bottleneck alerts', () => {
  it('formats minutes, hours, and days cleanly', () => {
    assert.equal(formatDurationShort(25_000), '<1m');
    assert.equal(formatDurationShort(42 * 60_000), '42m');
    assert.equal(formatDurationShort((5 * 60 + 15) * 60_000), '5h 15m');
    assert.equal(formatDurationShort((52 * 60) * 60_000), '2d 4h');
  });

  it('flags overdue documents exceeding R.A. 11032 SLA threshold', () => {
    const now = Date.parse('2026-11-26T12:00:00.000Z');
    const fourDaysAgo = new Date(now - 98 * 3_600_000).toISOString();

    const status = computeDwellStatus(
      {
        issuingOffice: 'Accounting Unit',
        createdAt: '2026-11-20T08:00:00.000Z',
        slaHours: 72,
        custodyLogs: [
          {
            id: 'LOG-1',
            documentId: 'doc-1',
            recipientOffice: 'Budget & Obligation Unit',
            receivingPerson: 'M. Cruz',
            receivedAt: fourDaysAgo,
            actionStatus: 'Received by Recipient',
            remarks: '',
            encodedBy: 'Encoder',
            encodedAt: fourDaysAgo,
          },
        ],
      },
      now
    );

    assert.equal(status.currentOffice, 'Budget & Obligation Unit');
    assert.equal(status.formattedDuration, '4d 2h');
    assert.equal(status.isOverdue, true);
    assert.equal(status.severity, 'overdue');
    assert.equal(status.summaryLabel, '4d 2h at Budget & Obligation Unit');
  });

  it('marks Approved / Completed documents as completed and never overdue', () => {
    const now = Date.parse('2026-11-26T12:00:00.000Z');
    const tenDaysAgo = new Date(now - 240 * 3_600_000).toISOString();

    const status = computeDwellStatus(
      {
        issuingOffice: 'Accounting Unit',
        createdAt: tenDaysAgo,
        slaHours: 72,
        custodyLogs: [
          {
            id: 'LOG-2',
            documentId: 'doc-2',
            recipientOffice: 'Cashier Division',
            receivingPerson: 'E. Santos',
            receivedAt: tenDaysAgo,
            actionStatus: 'Approved / Completed',
            remarks: 'Check released',
            encodedBy: 'Encoder',
            encodedAt: tenDaysAgo,
          },
        ],
      },
      now
    );

    assert.equal(status.isCompleted, true);
    assert.equal(status.isOverdue, false);
    assert.equal(status.severity, 'completed');
    assert.equal(status.summaryLabel, 'Completed at Cashier Division');
  });

  it('marks warning severity between 75% and 100% of SLA threshold', () => {
    const now = Date.parse('2026-11-26T12:00:00.000Z');
    const sixtyHoursAgo = new Date(now - 60 * 3_600_000).toISOString();

    const status = computeDwellStatus(
      {
        issuingOffice: 'Procurement Unit',
        createdAt: sixtyHoursAgo,
        slaHours: 72,
        custodyLogs: [],
      },
      now
    );

    assert.equal(status.currentOffice, 'Procurement Unit');
    assert.equal(status.isWarning, true);
    assert.equal(status.isOverdue, false);
    assert.equal(status.severity, 'warning');
  });
});
