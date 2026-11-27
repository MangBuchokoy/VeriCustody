import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_AGENCY_UNITS } from './agencyDirectory';
import {
  acknowledgeOfficialReceipt,
  canAcknowledgeReceipt,
  dispatchToAgencyUnit,
  dispatchToExternalHybrid,
  partitionWholeAgencyQueues,
} from './custodyRouting';
import type { AuthUserSession, DocumentRecord } from '../types/document';

const rcuUser: AuthUserSession = {
  email: 'records@office.gov.ph',
  name: 'Clarissa M. Bautista',
  role: 'STAFF',
  office: 'Records & Communications Unit',
  office_id: 'unit-rcu',
  office_code: 'RCU',
  office_name: 'Records & Communications Unit',
  loggedInAt: '2026-11-25T08:00:00.000Z',
};

const fbdUser: AuthUserSession = {
  email: 'head.fbd@office.gov.ph',
  name: 'Grace T. Villalobos',
  role: 'ADMIN',
  office: 'Finance & Budget Division',
  office_id: 'unit-fbd',
  office_code: 'FBD',
  office_name: 'Finance & Budget Division',
  loggedInAt: '2026-11-25T08:00:00.000Z',
};

const baseDoc: DocumentRecord = {
  id: 'doc-route-1',
  trackingId: 'DOC-2026-ROUTE1',
  title: 'Budget Allotment Release Endorsement',
  referenceNumber: 'REF-100',
  documentType: 'Endorsement',
  designatedSignatory: 'Dir. Santos',
  issuingOffice: 'Records & Communications Unit',
  originating_office_id: 'unit-rcu',
  originating_office_code: 'RCU',
  current_office_id: 'unit-rcu',
  current_office_name: 'Records & Communications Unit',
  privacyMode: 'PUBLIC',
  status: 'VERIFIED_ACTIVE',
  stampPosition: 'bottom-right',
  stampScope: 'page-1',
  createdAt: '2026-11-25T08:00:00.000Z',
  createdBy: 'Clarissa M. Bautista',
  custodyLogs: [],
};

test('dispatchToAgencyUnit sets PENDING_ACKNOWLEDGMENT and one-tap acknowledgeOfficialReceipt clears it', () => {
  const fbd = DEFAULT_AGENCY_UNITS.find((u) => u.id === 'unit-fbd')!;
  const rcu = DEFAULT_AGENCY_UNITS.find((u) => u.id === 'unit-rcu')!;

  const routed = dispatchToAgencyUnit(
    baseDoc,
    fbd,
    {
      receivingPerson: 'Grace T. Villalobos',
      receivedAt: '2026-11-25T09:00:00.000Z',
      remarks: 'Forwarded for budget review',
      encodedBy: rcuUser.name,
      loggedByEmail: rcuUser.email,
      loggedByRole: rcuUser.role,
    },
    rcu,
    '2026-11-25T09:00:00.000Z'
  );

  assert.equal(routed.pending_acknowledgment, true);
  assert.equal(routed.pending_target_office_id, 'unit-fbd');
  assert.equal(canAcknowledgeReceipt(routed, rcuUser), false);
  assert.equal(canAcknowledgeReceipt(routed, fbdUser), true);

  const fbdQueues = partitionWholeAgencyQueues(
    [routed],
    fbdUser,
    DEFAULT_AGENCY_UNITS
  );
  assert.equal(fbdQueues.incoming.length, 1);
  assert.equal(fbdQueues.unacknowledgedCount, 1);

  const acked = acknowledgeOfficialReceipt(
    routed,
    fbdUser,
    'Received hardcopy and verified attachments.',
    '2026-11-25T10:00:00.000Z'
  );

  assert.equal(acked.pending_acknowledgment, false);
  assert.equal(acked.current_office_id, 'unit-fbd');
  assert.equal(
    acked.custodyLogs[acked.custodyLogs.length - 1].actionStatus,
    'Received & Acknowledged'
  );

  const fbdQueuesAfter = partitionWholeAgencyQueues(
    [acked],
    fbdUser,
    DEFAULT_AGENCY_UNITS
  );
  assert.equal(fbdQueuesAfter.incoming.length, 1);
  assert.equal(fbdQueuesAfter.unacknowledgedCount, 0);
});

test('dispatchToExternalHybrid handles un-onboarded external offices cleanly', () => {
  const rcu = DEFAULT_AGENCY_UNITS.find((u) => u.id === 'unit-rcu')!;
  const hybrid = dispatchToExternalHybrid(
    baseDoc,
    {
      recipientOffice: 'Commission on Audit — Regional Desk',
      receivingPerson: 'Auditor L. Mercado',
      receivedAt: '2026-11-25T11:00:00.000Z',
      actionStatus: 'Received by Recipient',
      remarks: 'Signed wet-ink logbook',
      encodedBy: rcuUser.name,
      loggedByEmail: rcuUser.email,
      loggedByRole: rcuUser.role,
    },
    rcu,
    '2026-11-25T11:00:00.000Z'
  );

  assert.equal(hybrid.pending_acknowledgment, false);
  assert.equal(hybrid.current_office_id, null);
  assert.equal(hybrid.current_office_name, 'Commission on Audit — Regional Desk');
});
