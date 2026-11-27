import type {
  AuthUserSession,
  DeploymentMode,
  DocumentRecord,
  StaffOfficer,
} from '../types/document';
import { computeDwellStatus } from './dwellTime';

export type RegistryStatusFilter =
  | 'ALL'
  | 'VERIFIED_ACTIVE'
  | 'DRAFT_STAMPED'
  | 'HARDCOPY_ACTIVE'
  | 'SUPERSEDED'
  | 'PENDING_ACKNOWLEDGMENT'
  | 'OVERDUE';

export interface DocumentDateRange {
  fromDate?: string;
  toDate?: string;
}

export interface StaffOfficerInput {
  id?: string;
  name: string;
  role: string;
  office: string;
}

export function upsertStaffOfficer(
  list: StaffOfficer[],
  input: StaffOfficerInput
): { updatedList: StaffOfficer[]; savedOfficer: StaffOfficer } {
  const name = input.name.trim();
  const role = input.role.trim();
  const office = input.office.trim();

  if (!name) {
    throw new Error('Person in charge name is required.');
  }
  if (!role) {
    throw new Error('Role or designation is required.');
  }
  if (!office) {
    throw new Error('Office or division is required.');
  }

  if (input.id) {
    const idx = list.findIndex((o) => o.id === input.id);
    if (idx >= 0) {
      const savedOfficer: StaffOfficer = {
        id: input.id,
        name,
        role,
        office,
      };
      const updatedList = list.map((o, i) => (i === idx ? savedOfficer : o));
      return { updatedList, savedOfficer };
    }
  }

  const savedOfficer: StaffOfficer = {
    id: `staff-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 5)}`,
    name,
    role,
    office,
  };

  return {
    updatedList: [...list, savedOfficer],
    savedOfficer,
  };
}

export function assignDocumentPersonInCharge(
  record: DocumentRecord,
  personInCharge: string
): DocumentRecord {
  const trimmed = personInCharge.trim();
  if (!trimmed) {
    throw new Error('Person in charge cannot be empty.');
  }
  return {
    ...record,
    personInCharge: trimmed,
  };
}

export function parseLocalDateBoundary(
  dateStr: string | undefined,
  endOfDay: boolean
): number | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = endOfDay
    ? new Date(year, month - 1, day, 23, 59, 59, 999)
    : new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    Number.isNaN(d.getTime()) ||
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  ) {
    return null;
  }
  return d.getTime();
}

export function matchesDocumentDateRange(
  record: DocumentRecord,
  dateRange?: DocumentDateRange
): boolean {
  if (!dateRange) return true;
  const fromMs = parseLocalDateBoundary(dateRange.fromDate, false);
  const toMs = parseLocalDateBoundary(dateRange.toDate, true);
  if (fromMs === null && toMs === null) return true;

  const createdMs = Date.parse(record.createdAt);
  if (Number.isNaN(createdMs)) return false;

  if (fromMs !== null && createdMs < fromMs) return false;
  if (toMs !== null && createdMs > toMs) return false;
  return true;
}

export function getAccessibleDocumentsForUser(
  allDocuments: DocumentRecord[],
  currentUser: Pick<AuthUserSession, 'role'>,
  deploymentMode: DeploymentMode,
  splitQueues: { incoming: DocumentRecord[]; originated: DocumentRecord[] },
  agencyTransparencyEnabled = true
): DocumentRecord[] {
  if (deploymentMode !== 'WHOLE_AGENCY') {
    return allDocuments;
  }
  if (currentUser.role === 'SUPER_ADMIN' || agencyTransparencyEnabled) {
    return allDocuments;
  }
  const seen = new Set<string>();
  const combined: DocumentRecord[] = [];
  for (const doc of [...splitQueues.incoming, ...splitQueues.originated]) {
    if (!seen.has(doc.id)) {
      seen.add(doc.id);
      combined.push(doc);
    }
  }
  return combined;
}

export function filterDocumentsByQuery(
  documents: DocumentRecord[],
  query: string,
  statusFilter: RegistryStatusFilter = 'ALL',
  nowMs: number = Date.now(),
  dateRange?: DocumentDateRange
): DocumentRecord[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  return documents.filter((doc) => {
    if (statusFilter === 'OVERDUE') {
      if (!computeDwellStatus(doc, nowMs).isOverdue) {
        return false;
      }
    } else if (statusFilter === 'PENDING_ACKNOWLEDGMENT') {
      if (!doc.pending_acknowledgment) {
        return false;
      }
    } else if (statusFilter !== 'ALL' && doc.status !== statusFilter) {
      return false;
    }

    if (!matchesDocumentDateRange(doc, dateRange)) {
      return false;
    }

    if (tokens.length === 0) return true;

    const haystack = [
      doc.trackingId,
      doc.title,
      doc.referenceNumber,
      doc.designatedSignatory,
      doc.personInCharge || doc.createdBy,
      doc.payee || '',
      doc.issuingOffice,
      doc.createdByEmail || '',
    ]
      .join(' ')
      .toLowerCase();

    return tokens.every((token) => haystack.includes(token));
  });
}
