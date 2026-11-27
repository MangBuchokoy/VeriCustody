import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_AGENCY_UNITS } from './agencyDirectory';
import {
  computeAgencyBottleneckAnalytics,
  computeDivisionDwellBreakdown,
  formatDivisionDwellBreakdown,
} from './dwellTimeCalculator';
import type { DocumentRecord } from '../types/document';

const NOW = Date.parse('2026-11-27T10:00:00.000Z');
const H = 3_600_000;

const docs: DocumentRecord[] = [
  {
    id: 'doc-bottleneck',
    trackingId: 'DOC-2026-V742H',
    trackingTrack: 'HARDCOPY_PHYSICAL',
    title: 'Q4 Network Obligation Voucher',
    referenceNumber: 'OBR-1',
    documentType: 'Obligation Voucher (ObR/ORS)',
    designatedSignatory: 'Atty. Reyes',
    issuingOffice: 'Records & Communications Unit',
    originating_office_id: 'unit-rcu',
    originating_office_code: 'RCU',
    current_office_id: 'unit-fbd',
    current_office_name: 'Finance & Budget Division',
    pending_acknowledgment: false,
    privacyMode: 'PUBLIC',
    status: 'HARDCOPY_ACTIVE',
    stampPosition: 'bottom-right',
    stampScope: 'page-1',
    createdAt: new Date(NOW - 60 * H).toISOString(),
    createdBy: 'Clarissa',
    custodyLogs: [
      {
        id: 'LOG-1',
        documentId: 'doc-bottleneck',
        recipientOffice: 'Finance & Budget Division',
        receivingPerson: 'Grace T. Villalobos',
        receivedAt: new Date(NOW - 54 * H).toISOString(),
        actionStatus: 'Received & Acknowledged',
        remarks: 'Received voucher',
        encodedBy: 'Grace T. Villalobos',
        encodedAt: new Date(NOW - 54 * H).toISOString(),
        target_office_id: 'unit-fbd',
        target_office_code: 'FBD',
      },
    ],
  },
  {
    id: 'doc-pending-ack',
    trackingId: 'DOC-2026-9M44K',
    title: 'Legal Compliance Internal Advisory',
    referenceNumber: 'LCO-1',
    documentType: 'Advisory',
    designatedSignatory: 'Atty. Reyes',
    issuingOffice: 'Legal & Compliance Office',
    originating_office_id: 'unit-lco',
    originating_office_code: 'LCO',
    current_office_id: 'unit-od',
    current_office_name: 'Office of the Director',
    pending_acknowledgment: true,
    pending_target_office_id: 'unit-od',
    pending_target_office_code: 'OD',
    pending_target_office_name: 'Office of the Director',
    privacyMode: 'AGENCY_INTERNAL',
    status: 'VERIFIED_ACTIVE',
    stampPosition: 'bottom-right',
    stampScope: 'page-1',
    createdAt: new Date(NOW - 20 * H).toISOString(),
    createdBy: 'Atty. Reyes',
    custodyLogs: [
      {
        id: 'LOG-2',
        documentId: 'doc-pending-ack',
        recipientOffice: 'Office of the Director',
        receivingPerson: 'OD Receiving Desk',
        receivedAt: new Date(NOW - 16 * H).toISOString(),
        actionStatus: 'Forwarded',
        remarks: 'Routed to OD for signature',
        encodedBy: 'Atty. Reyes',
        encodedAt: new Date(NOW - 16 * H).toISOString(),
        target_office_id: 'unit-od',
        target_office_code: 'OD',
      },
    ],
  },
];

test('computeDivisionDwellBreakdown computes RCU 6h and FBD 54h (>48h hold)', () => {
  const segments = computeDivisionDwellBreakdown(
    docs[0],
    DEFAULT_AGENCY_UNITS,
    NOW
  );
  assert.equal(segments.length, 2);
  assert.equal(segments[0].unitCode, 'RCU');
  assert.equal(Math.round(segments[0].elapsedHours), 6);
  assert.equal(segments[1].unitCode, 'FBD');
  assert.equal(Math.round(segments[1].elapsedHours), 54);
  assert.equal(segments[1].isOver48h, true);

  const formatted = formatDivisionDwellBreakdown(
    docs[0],
    DEFAULT_AGENCY_UNITS,
    NOW
  );
  assert.match(formatted, /RCU: 6h/);
  assert.match(formatted, /FBD: 2d 6h \[Active Hold\]/);
});

test('computeAgencyBottleneckAnalytics identifies FBD as primary bottleneck and populates watchlist', () => {
  const analytics = computeAgencyBottleneckAnalytics(
    docs,
    DEFAULT_AGENCY_UNITS,
    NOW
  );
  assert.equal(analytics.totalPendingInTransitCount, 2);
  assert.equal(analytics.primaryBottleneckUnit?.unitCode, 'FBD');
  assert.equal(analytics.primaryBottleneckUnit?.statusBadge, 'Bottleneck');
  assert.equal(analytics.primaryBottleneckUnit?.healthTone, 'rose');

  const odMetric = analytics.divisionMetrics.find((m) => m.unitCode === 'OD');
  assert.equal(odMetric?.pendingAckCount, 1);

  assert.equal(analytics.topStalledWatchlist.length, 2);
  assert.equal(analytics.topStalledWatchlist[0].doc.trackingId, 'DOC-2026-V742H');
  assert.equal(
    analytics.topStalledWatchlist[0].delayType,
    'Pending Action Inside Division'
  );
  assert.equal(
    analytics.topStalledWatchlist[1].delayType,
    'Awaiting Receipt Acknowledgment'
  );
});
