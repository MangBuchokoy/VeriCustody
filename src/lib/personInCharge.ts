import type { DocumentRecord, StaffOfficer } from '../types/document';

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

export function filterDocumentsByQuery(
  documents: DocumentRecord[],
  query: string,
  statusFilter: 'ALL' | 'VERIFIED_ACTIVE' | 'DRAFT_STAMPED' = 'ALL'
): DocumentRecord[] {
  const q = query.trim().toLowerCase();
  return documents.filter((doc) => {
    if (statusFilter !== 'ALL' && doc.status !== statusFilter) {
      return false;
    }
    if (!q) return true;
    const pic = (doc.personInCharge || doc.createdBy || '').toLowerCase();
    return (
      doc.trackingId.toLowerCase().includes(q) ||
      doc.title.toLowerCase().includes(q) ||
      doc.referenceNumber.toLowerCase().includes(q) ||
      doc.designatedSignatory.toLowerCase().includes(q) ||
      pic.includes(q)
    );
  });
}
