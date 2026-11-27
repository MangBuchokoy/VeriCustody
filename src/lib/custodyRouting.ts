import type {
  AgencyUnit,
  AuthUserSession,
  CustodyActionStatus,
  CustodyEntryInput,
  DocumentRecord,
} from '../types/document';
import { appendCustodyLog, canAddCustodyLog } from './lifecycle';

export function getDocumentOriginUnitId(
  doc: DocumentRecord,
  units: AgencyUnit[]
): string | undefined {
  if (doc.originating_office_id) return doc.originating_office_id;
  const match = units.find(
    (u) =>
      u.name.trim().toLowerCase() === doc.issuingOffice.trim().toLowerCase() ||
      u.code.trim().toUpperCase() ===
        (doc.originating_office_code || '').trim().toUpperCase()
  );
  return match?.id;
}

export function getDocumentCurrentUnitId(
  doc: DocumentRecord,
  units: AgencyUnit[]
): string | null {
  if (doc.pending_acknowledgment && doc.pending_target_office_id) {
    return doc.pending_target_office_id;
  }
  if (doc.current_office_id !== undefined) {
    return doc.current_office_id;
  }
  const logs = doc.custodyLogs || [];
  if (logs.length > 0) {
    const latest = logs[logs.length - 1];
    if (latest.target_office_id !== undefined) {
      return latest.target_office_id;
    }
    const matched = units.find(
      (u) =>
        u.name.trim().toLowerCase() ===
        latest.recipientOffice.trim().toLowerCase()
    );
    return matched?.id ?? null;
  }
  return getDocumentOriginUnitId(doc, units) ?? null;
}

export function isDocumentCompleted(doc: DocumentRecord): boolean {
  if (doc.status === 'SUPERSEDED') return true;
  const logs = doc.custodyLogs || [];
  if (logs.length === 0) return false;
  return logs[logs.length - 1].actionStatus === 'Approved / Completed';
}

export function canAcknowledgeReceipt(
  doc: DocumentRecord,
  user: AuthUserSession | null | undefined
): boolean {
  if (!user || !doc.pending_acknowledgment) return false;
  if (!canAddCustodyLog(doc)) return false;
  const targetId = doc.pending_target_office_id || doc.current_office_id;
  if (targetId && user.office_id === targetId) return true;
  const targetName = (doc.pending_target_office_name || doc.current_office_name || '')
    .trim()
    .toLowerCase();
  return Boolean(targetName && user.office_name.trim().toLowerCase() === targetName);
}

export function dispatchToAgencyUnit(
  record: DocumentRecord,
  targetUnit: AgencyUnit,
  input: Omit<
    CustodyEntryInput,
    | 'recipientOffice'
    | 'actionStatus'
    | 'dispatch_mode'
    | 'target_office_id'
    | 'target_office_code'
    | 'from_office_id'
    | 'from_office_name'
  > & { actionStatus?: CustodyActionStatus },
  fromUnit?: AgencyUnit | null,
  nowIso: string = new Date().toISOString()
): DocumentRecord {
  if (!targetUnit.is_active) {
    throw new Error(`Cannot route document to inactive unit ${targetUnit.code}.`);
  }

  const statusToUse: CustodyActionStatus = input.actionStatus || 'Forwarded';
  const requiresAck =
    statusToUse === 'Forwarded' ||
    statusToUse === 'Released' ||
    statusToUse === 'Returned for Revision';

  const updated = appendCustodyLog(
    record,
    {
      ...input,
      recipientOffice: targetUnit.name,
      receivingPerson:
        input.receivingPerson.trim() ||
        targetUnit.head_name ||
        `${targetUnit.code} Receiving Desk`,
      actionStatus: statusToUse,
      dispatch_mode: 'AGENCY_UNIT',
      target_office_id: targetUnit.id,
      target_office_code: targetUnit.code,
      from_office_id: fromUnit?.id ?? record.current_office_id ?? null,
      from_office_name:
        fromUnit?.name ?? record.current_office_name ?? record.issuingOffice,
    },
    nowIso
  );

  return {
    ...updated,
    current_office_id: targetUnit.id,
    current_office_name: targetUnit.name,
    pending_acknowledgment: requiresAck,
    pending_target_office_id: requiresAck ? targetUnit.id : undefined,
    pending_target_office_code: requiresAck ? targetUnit.code : undefined,
    pending_target_office_name: requiresAck ? targetUnit.name : undefined,
  };
}

export function dispatchToExternalHybrid(
  record: DocumentRecord,
  input: CustodyEntryInput,
  fromUnit?: AgencyUnit | null,
  nowIso: string = new Date().toISOString()
): DocumentRecord {
  const updated = appendCustodyLog(
    record,
    {
      ...input,
      dispatch_mode: 'EXTERNAL_HYBRID',
      target_office_id: null,
      from_office_id: fromUnit?.id ?? record.current_office_id ?? null,
      from_office_name:
        fromUnit?.name ?? record.current_office_name ?? record.issuingOffice,
    },
    nowIso
  );

  return {
    ...updated,
    current_office_id: null,
    current_office_name: input.recipientOffice.trim(),
    pending_acknowledgment: false,
    pending_target_office_id: undefined,
    pending_target_office_code: undefined,
    pending_target_office_name: undefined,
  };
}

export function acknowledgeOfficialReceipt(
  record: DocumentRecord,
  actorUser: AuthUserSession,
  remarks = '',
  nowIso: string = new Date().toISOString()
): DocumentRecord {
  if (!canAcknowledgeReceipt(record, actorUser)) {
    throw new Error(
      'Only a signed-in clerk or admin from the target receiving division can acknowledge receipt.'
    );
  }

  const targetId =
    record.pending_target_office_id ||
    record.current_office_id ||
    actorUser.office_id;
  const targetCode =
    record.pending_target_office_code || actorUser.office_code;
  const targetName =
    record.pending_target_office_name ||
    record.current_office_name ||
    actorUser.office_name;

  const updated = appendCustodyLog(
    record,
    {
      recipientOffice: targetName,
      receivingPerson: actorUser.name,
      receivedAt: nowIso,
      actionStatus: 'Received & Acknowledged',
      remarks:
        remarks.trim() ||
        `Official digital receipt acknowledged by ${actorUser.name} (${targetCode}).`,
      encodedBy: actorUser.name,
      loggedByEmail: actorUser.email,
      loggedByRole: actorUser.role,
      dispatch_mode: 'AGENCY_UNIT',
      target_office_id: targetId,
      target_office_code: targetCode,
      from_office_id: actorUser.office_id,
      from_office_name: actorUser.office_name,
    },
    nowIso
  );

  return {
    ...updated,
    current_office_id: targetId,
    current_office_name: targetName,
    pending_acknowledgment: false,
    pending_target_office_id: undefined,
    pending_target_office_code: undefined,
    pending_target_office_name: undefined,
  };
}

export interface SplitAgencyQueues {
  incoming: DocumentRecord[];
  unacknowledgedCount: number;
  originated: DocumentRecord[];
  agencyWide: DocumentRecord[];
}

export function partitionWholeAgencyQueues(
  documents: DocumentRecord[],
  user: AuthUserSession,
  units: AgencyUnit[]
): SplitAgencyQueues {
  const incoming: DocumentRecord[] = [];
  const originated: DocumentRecord[] = [];
  let unacknowledgedCount = 0;

  for (const doc of documents) {
    const originId = getDocumentOriginUnitId(doc, units);
    const currentId = getDocumentCurrentUnitId(doc, units);
    const completed = isDocumentCompleted(doc);

    if (
      originId === user.office_id ||
      doc.issuingOffice.trim().toLowerCase() ===
        user.office_name.trim().toLowerCase()
    ) {
      originated.push(doc);
    }

    const isPendingForUser =
      Boolean(doc.pending_acknowledgment) &&
      (doc.pending_target_office_id === user.office_id ||
        currentId === user.office_id);

    const isActiveInUserUnit =
      !completed &&
      !doc.pending_acknowledgment &&
      currentId === user.office_id;

    if (isPendingForUser || isActiveInUserUnit) {
      incoming.push(doc);
      if (isPendingForUser) {
        unacknowledgedCount += 1;
      }
    }
  }

  incoming.sort((a, b) => {
    const aAck = a.pending_acknowledgment ? 0 : 1;
    const bAck = b.pending_acknowledgment ? 0 : 1;
    if (aAck !== bAck) return aAck - bAck;
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });

  return {
    incoming,
    unacknowledgedCount,
    originated,
    agencyWide: documents,
  };
}
