import {
  createOfficialSamplePdf,
  stampQrFooterOnPdf,
} from '../lib/pdfQrStamper';
import {
  computeSha256Hex,
  createPkcs7SignedPdfForTesting,
  inspectPdfSignature,
} from '../lib/pdfSignatureParser';
import { buildVerificationUrl } from '../lib/lifecycle';
import type {
  AuditLogEntry,
  DocumentRecord,
  OfficeSettings,
  StaffOfficer,
} from '../types/document';

const RECORDS_STORAGE_KEY = 'vericustody_documents_v1';
const STAFF_SESSION_KEY = 'vericustody_staff_session_v1';
const STAFF_DIRECTORY_KEY = 'vericustody_staff_officers_v1';
const OFFICE_SETTINGS_KEY = 'vericustody_office_settings_v1';
const AUDIT_LOGS_KEY = 'vericustody_audit_logs_v1';
const SEEDED_FLAG_KEY = 'vericustody_seeded_v1';

export const DEFAULT_OFFICE_SETTINGS: OfficeSettings = {
  officeName: 'Government Office — Document Control',
  unitTitle: '',
  qrFooterMicroLabel: 'Scan to verify PNPKI signature & custody trail',
};

const IDB_NAME = 'VeriCustodyBlobStore';
const IDB_VERSION = 1;
const IDB_STORE = 'blobs';

export const DEFAULT_STAFF_OFFICERS: StaffOfficer[] = [
  {
    id: 'staff-1',
    name: 'Clarissa M. Bautista',
    role: 'Records Officer III',
    office: 'Government Office — Document Control',
  },
  {
    id: 'staff-2',
    name: 'Rafael D. Mendoza',
    role: 'Administrative Officer IV',
    office: 'Government Office — Document Control',
  },
  {
    id: 'staff-3',
    name: 'Atty. Paolo G. Reyes',
    role: 'Chief Legal & Compliance Officer',
    office: 'Legal & Governance Division',
  },
];

export interface StoredBlob {
  id: string;
  mimeType: string;
  fileName: string;
  data: ArrayBuffer;
  createdAt: string;
}

export interface StorageService {
  ensureSeeded(origin?: string): Promise<DocumentRecord[]>;
  listDocuments(): DocumentRecord[];
  getDocumentById(id: string): DocumentRecord | undefined;
  getDocumentByTrackingId(trackingId: string): DocumentRecord | undefined;
  saveDocument(record: DocumentRecord): void;
  saveBlob(id: string, data: ArrayBuffer | Uint8Array, mimeType: string, fileName: string): Promise<string>;
  getBlob(id: string): Promise<StoredBlob | null>;
  getBlobObjectUrl(id: string): Promise<string | null>;
  getActiveStaff(): StaffOfficer;
  setActiveStaff(officer: StaffOfficer): void;
  listStaffOfficers(): StaffOfficer[];
  saveStaffOfficers(officers: StaffOfficer[]): void;
  getOfficeSettings(): OfficeSettings;
  saveOfficeSettings(settings: OfficeSettings): void;
  listAuditLogs(): AuditLogEntry[];
  appendAuditLog(
    entry: Omit<AuditLogEntry, 'id' | 'timestamp'> & {
      id?: string;
      timestamp?: string;
    }
  ): AuditLogEntry[];
  resetDemoData(origin?: string): Promise<DocumentRecord[]>;
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function toCleanArrayBuffer(data: ArrayBuffer | Uint8Array): ArrayBuffer {
  if (data instanceof ArrayBuffer) {
    return data.slice(0);
  }
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy.buffer;
}

async function generateLogbookProofPngBuffer(): Promise<ArrayBuffer> {
  if (typeof document === 'undefined') {
    return new ArrayBuffer(0);
  }
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 460;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return new ArrayBuffer(0);
  }

  // Aged off-white logbook paper
  ctx.fillStyle = '#FAF8F2';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Horizontal ruled lines
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  for (let y = 84; y < 420; y += 34) {
    ctx.beginPath();
    ctx.moveTo(32, y);
    ctx.lineTo(688, y);
    ctx.stroke();
  }

  // Vertical column lines
  ctx.strokeStyle = '#94A3B8';
  [160, 360, 530].forEach((x) => {
    ctx.beginPath();
    ctx.moveTo(x, 60);
    ctx.lineTo(x, 420);
    ctx.stroke();
  });

  // Header
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('OUTGOING / RECEIVING DOCUMENT LOGBOOK — RECORDS UNIT', 32, 42);

  ctx.font = 'bold 11px sans-serif';
  ctx.fillStyle = '#475569';
  ctx.fillText('DATE & TIME', 40, 74);
  ctx.fillText('CONTROL NO. / SUBJECT', 172, 74);
  ctx.fillText('RECEIVING OFFICE', 372, 74);
  ctx.fillText('RECEIVED BY / SIG.', 542, 74);

  // Row 1 entry
  ctx.fillStyle = '#1E293B';
  ctx.font = '12px monospace';
  ctx.fillText('2026-11-24 09:42', 40, 108);
  ctx.font = '12px sans-serif';
  ctx.fillText('OM-2026-114 (Hybrid Work)', 172, 108);
  ctx.fillText('HRD Division', 372, 108);
  ctx.fillText('A. Magbanua', 542, 108);

  // Wet-ink blue stamp
  ctx.save();
  ctx.translate(480, 290);
  ctx.rotate(-0.08);
  ctx.strokeStyle = '#1D4ED8';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(0, 0, 180, 76);
  ctx.fillStyle = '#1D4ED8';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('RECEIVED — HRDD', 26, 26);
  ctx.font = '11px monospace';
  ctx.fillText('NOV 24 2026 · 09:42 AM', 16, 46);
  ctx.font = '10px sans-serif';
  ctx.fillText('By: A. Magbanua', 42, 63);
  ctx.restore();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png')
  );
  if (!blob) return new ArrayBuffer(0);
  return blob.arrayBuffer();
}

class BrowserStorageService implements StorageService {
  private seedingPromise: Promise<DocumentRecord[]> | null = null;

  listDocuments(): DocumentRecord[] {
    try {
      const raw = localStorage.getItem(RECORDS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as DocumentRecord[]) : [];
    } catch {
      return [];
    }
  }

  getDocumentById(id: string): DocumentRecord | undefined {
    return this.listDocuments().find((d) => d.id === id);
  }

  getDocumentByTrackingId(trackingId: string): DocumentRecord | undefined {
    const normalized = trackingId.trim().toUpperCase();
    return this.listDocuments().find(
      (d) => d.trackingId.toUpperCase() === normalized
    );
  }

  saveDocument(record: DocumentRecord): void {
    const docs = this.listDocuments();
    const index = docs.findIndex((d) => d.id === record.id);
    const updated =
      index >= 0
        ? docs.map((d, i) => (i === index ? record : d))
        : [record, ...docs];
    localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(updated));
  }

  async saveBlob(
    id: string,
    data: ArrayBuffer | Uint8Array,
    mimeType: string,
    fileName: string
  ): Promise<string> {
    const db = await openIdb();
    const buffer = toCleanArrayBuffer(data);
    const entry: StoredBlob = {
      id,
      mimeType,
      fileName,
      data: buffer,
      createdAt: new Date().toISOString(),
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to store blob'));
    });

    return id;
  }

  async getBlob(id: string): Promise<StoredBlob | null> {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => resolve((req.result as StoredBlob | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Failed to read blob'));
    });
  }

  async getBlobObjectUrl(id: string): Promise<string | null> {
    const stored = await this.getBlob(id);
    if (!stored) return null;
    const blob = new Blob([stored.data], { type: stored.mimeType });
    return URL.createObjectURL(blob);
  }

  getActiveStaff(): StaffOfficer {
    try {
      const raw = localStorage.getItem(STAFF_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as StaffOfficer;
        if (parsed?.id && parsed?.name) return parsed;
      }
    } catch {
      // fall through to default
    }
    return DEFAULT_STAFF_OFFICERS[0];
  }

  setActiveStaff(officer: StaffOfficer): void {
    localStorage.setItem(STAFF_SESSION_KEY, JSON.stringify(officer));
  }

  listStaffOfficers(): StaffOfficer[] {
    try {
      const raw = localStorage.getItem(STAFF_DIRECTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed as StaffOfficer[];
        }
      }
    } catch {
      // fall through to defaults
    }
    return DEFAULT_STAFF_OFFICERS;
  }

  saveStaffOfficers(officers: StaffOfficer[]): void {
    localStorage.setItem(STAFF_DIRECTORY_KEY, JSON.stringify(officers));
  }

  getOfficeSettings(): OfficeSettings {
    try {
      const raw = localStorage.getItem(OFFICE_SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<OfficeSettings>;
        if (parsed.officeName && parsed.qrFooterMicroLabel) {
          const migratedName =
            parsed.officeName === 'DICT Regional Office IV-A (CALABARZON)'
              ? DEFAULT_OFFICE_SETTINGS.officeName
              : parsed.officeName;
          const rawUnit = parsed.unitTitle ?? '';
          const migratedUnit =
            rawUnit === 'Records & Document Control Unit' ? '' : rawUnit;
          const result: OfficeSettings = {
            officeName: migratedName,
            unitTitle: migratedUnit,
            qrFooterMicroLabel: parsed.qrFooterMicroLabel,
          };
          if (migratedName !== parsed.officeName || migratedUnit !== rawUnit) {
            localStorage.setItem(OFFICE_SETTINGS_KEY, JSON.stringify(result));
          }
          return result;
        }
      }
    } catch {
      // fall through
    }
    return DEFAULT_OFFICE_SETTINGS;
  }

  saveOfficeSettings(settings: OfficeSettings): void {
    localStorage.setItem(OFFICE_SETTINGS_KEY, JSON.stringify(settings));
  }

  listAuditLogs(): AuditLogEntry[] {
    try {
      const raw = localStorage.getItem(AUDIT_LOGS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as AuditLogEntry[]) : [];
    } catch {
      return [];
    }
  }

  appendAuditLog(
    entry: Omit<AuditLogEntry, 'id' | 'timestamp'> & {
      id?: string;
      timestamp?: string;
    }
  ): AuditLogEntry[] {
    const logs = this.listAuditLogs();
    const record: AuditLogEntry = {
      ...entry,
      id:
        entry.id ||
        `AUD-${Date.now().toString(36).toUpperCase()}-${Math.random()
          .toString(36)
          .slice(2, 5)
          .toUpperCase()}`,
      timestamp: entry.timestamp || new Date().toISOString(),
    };
    const updated = [record, ...logs];
    localStorage.setItem(AUDIT_LOGS_KEY, JSON.stringify(updated));
    return updated;
  }

  async ensureSeeded(origin = ''): Promise<DocumentRecord[]> {
    const existing = this.listDocuments();
    if (localStorage.getItem(SEEDED_FLAG_KEY) === '1' && existing.length > 0) {
      let changed = false;
      const migrated = existing.map((doc) => {
        if (doc.issuingOffice === 'DICT Regional Office IV-A (CALABARZON)') {
          changed = true;
          return {
            ...doc,
            issuingOffice: DEFAULT_OFFICE_SETTINGS.officeName,
          };
        }
        return doc;
      });
      if (changed) {
        localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(migrated));
      }
      return migrated;
    }
    if (this.seedingPromise) {
      return this.seedingPromise;
    }

    this.seedingPromise = this.performSeed(origin).finally(() => {
      this.seedingPromise = null;
    });
    return this.seedingPromise;
  }

  async resetDemoData(origin = ''): Promise<DocumentRecord[]> {
    localStorage.removeItem(SEEDED_FLAG_KEY);
    localStorage.removeItem(RECORDS_STORAGE_KEY);
    localStorage.removeItem(AUDIT_LOGS_KEY);
    return this.ensureSeeded(origin);
  }

  private async performSeed(origin: string): Promise<DocumentRecord[]> {
    // 1. Seeded PUBLIC Office Memorandum
    const memoTrackingId = 'DOC-2026-8F92A';
    const memoRaw = await createOfficialSamplePdf({
      title: 'Guidelines on Hybrid Work Arrangement and Digital Document Routing for Q4 2026',
      referenceNumber: 'OM-2026-114',
      documentType: 'Memorandum',
      designatedSignatory: 'Dir. Maria Elena R. Santos, CESO III',
      issuingOffice: 'Government Office — Document Control',
      bodyParagraphs: [
        '1. In accordance with Civil Service Commission Memorandum Circular No. 06, s. 2022 and Republic Act No. 8792 (Electronic Commerce Act), all office units shall transition inter-office memorandums to PNPKI-signed electronic issuances bearing a VeriCustody verification footer.',
        '2. Personnel scheduled under the flexible hybrid work arrangement shall utilize official institutional mail and digital signatures issued by the Philippine National Public Key Infrastructure (PNPKI) for all actionable endorsements and administrative clearances.',
        '3. Division Chiefs shall ensure that physical receiving logbooks are encoded promptly into the Records Unit custody ledger to maintain an auditable end-to-end trail.',
      ],
    });

    const memoStamped = await stampQrFooterOnPdf(memoRaw, {
      trackingId: memoTrackingId,
      verificationUrl: buildVerificationUrl(memoTrackingId, origin),
      privacyMode: 'PUBLIC',
      position: 'bottom-right',
      scope: 'page-1',
    });

    const memoSignedBuffer = createPkcs7SignedPdfForTesting(
      memoStamped,
      'Maria Elena R. Santos',
      'DICT PNPKI GovCA G2'
    );
    const memoInspect = await inspectPdfSignature(memoSignedBuffer);
    const memoHash = memoInspect.sha256Hash || (await computeSha256Hex(memoSignedBuffer));

    await this.saveBlob('seed-memo-draft', memoRaw, 'application/pdf', 'OM-2026-114-draft.pdf');
    await this.saveBlob('seed-memo-stamped', memoStamped, 'application/pdf', 'OM-2026-114-stamped.pdf');
    await this.saveBlob('seed-memo-signed', memoSignedBuffer, 'application/pdf', 'OM-2026-114-signed.pdf');

    const proofPng = await generateLogbookProofPngBuffer();
    let proofBlobId: string | undefined;
    if (proofPng.byteLength > 0) {
      proofBlobId = await this.saveBlob(
        'seed-memo-proof-1',
        proofPng,
        'image/png',
        'logbook-hrd-receiving.png'
      );
    }

    const memoRecord: DocumentRecord = {
      id: 'seed-doc-memo',
      trackingId: memoTrackingId,
      title: 'Guidelines on Hybrid Work Arrangement and Digital Document Routing for Q4 2026',
      referenceNumber: 'OM-2026-114',
      documentType: 'Memorandum',
      designatedSignatory: 'Dir. Maria Elena R. Santos, CESO III',
      issuingOffice: 'Government Office — Document Control',
      privacyMode: 'PUBLIC',
      status: 'VERIFIED_ACTIVE',
      stampPosition: 'bottom-right',
      stampScope: 'page-1',
      draftPdfId: 'seed-memo-draft',
      stampedPdfId: 'seed-memo-stamped',
      signedPdfId: 'seed-memo-signed',
      signedPdfFileName: 'OM-2026-114-PNPKI-Signed.pdf',
      pnpkiMetadata: memoInspect.metadata ?? {
        signatoryCommonName: 'Maria Elena R. Santos',
        issuer: 'DICT PNPKI GovCA G2 (DICT Philippine National PKI)',
        serialNumber: '4A:91:C0:22:7F:18:9B:04',
        signingTimestamp: '2026-11-24T08:30:00.000Z',
        sha256Hash: memoHash,
        byteRangeValid: true,
        isSimulated: false,
      },
      createdAt: '2026-11-24T08:12:00.000Z',
      createdBy: 'Records Encoder',
      createdByEmail: 'encoder@agency.example.gov.ph',
      createdByRole: 'STAFF',
      personInCharge: 'Clarissa M. Bautista',
      lockedAt: '2026-11-24T08:40:00.000Z',
      custodyLogs: [
        {
          id: 'LOG-SEED-001',
          documentId: 'seed-doc-memo',
          recipientOffice: 'Government Office — Document Control',
          receivingPerson: 'Clarissa M. Bautista',
          receivedAt: '2026-11-24T08:45:00.000Z',
          actionStatus: 'Released',
          remarks: 'PNPKI-signed memorandum released for regional circularization via official email and printed routing copy.',
          encodedBy: 'Records Encoder',
          loggedByEmail: 'encoder@agency.example.gov.ph',
          loggedByRole: 'STAFF',
          encodedAt: '2026-11-24T08:46:00.000Z',
        },
        {
          id: 'LOG-SEED-002',
          documentId: 'seed-doc-memo',
          recipientOffice: 'Human Resource Development Division',
          receivingPerson: 'Arlene Magbanua, AO III',
          receivedAt: '2026-11-24T09:42:00.000Z',
          actionStatus: 'Received by Recipient',
          remarks: 'Stamped received on HRDD physical logbook; softcopy archived in HR policy folder.',
          encodedBy: 'Records Encoder',
          loggedByEmail: 'encoder@agency.example.gov.ph',
          loggedByRole: 'STAFF',
          encodedAt: '2026-11-24T09:55:00.000Z',
          proofImageId: proofBlobId,
          proofImageName: proofBlobId ? 'logbook-hrd-receiving.png' : undefined,
        },
        {
          id: 'LOG-SEED-003',
          documentId: 'seed-doc-memo',
          recipientOffice: 'Provincial Field Offices (Cavite, Laguna, Batangas, Rizal, Quezon)',
          receivingPerson: 'Engr. Marco Evangelista',
          receivedAt: '2026-11-24T13:20:00.000Z',
          actionStatus: 'Forwarded',
          remarks: 'Disseminated to all five provincial cluster heads for personnel compliance.',
          encodedBy: 'Office Administrator',
          loggedByEmail: 'admin@agency.example.gov.ph',
          loggedByRole: 'ADMIN',
          encodedAt: '2026-11-24T13:25:00.000Z',
        },
      ],
    };

    // 2. Seeded PIN_PROTECTED Financial Endorsement (PIN: 482910)
    const finTrackingId = 'DOC-2026-3K71P';
    const finPin = '482910';
    const finRaw = await createOfficialSamplePdf({
      title: '1st Indorsement: FY 2026 Supplemental MOOE Realignment for Regional Cyber Resilience Hub',
      referenceNumber: 'FIN-IND-2026-089',
      documentType: 'Endorsement',
      designatedSignatory: 'Usec. Ramon C. Villanueva, CPA',
      issuingOffice: 'Finance and Administrative Division',
      bodyParagraphs: [
        '1. Respectfully forwarded to the Budget and Management Bureau (BMB) is the FY 2026 Supplemental MOOE Realignment Request amounting to PHP 4,850,000.00 for the Regional Cyber Resilience Hub operations and zero-trust endpoint licensing.',
        '2. In compliance with Republic Act No. 10173 (Data Privacy Act of 2012) and internal fiscal controls, access to the full electronic copy and custody log of this endorsement requires the 6-digit Verification PIN printed beside the QR seal.',
        '3. Supporting Certificate of Availability of Funds (CAF No. 2026-11-402) and Work and Financial Plan Annexes are attached herewith.',
      ],
    });

    const finStamped = await stampQrFooterOnPdf(finRaw, {
      trackingId: finTrackingId,
      verificationUrl: buildVerificationUrl(finTrackingId, origin),
      privacyMode: 'PIN_PROTECTED',
      pinCode: finPin,
      position: 'bottom-center',
      scope: 'page-1',
    });

    const finSignedBuffer = createPkcs7SignedPdfForTesting(
      finStamped,
      'Ramon C. Villanueva',
      'DICT PNPKI GovCA G2'
    );
    const finInspect = await inspectPdfSignature(finSignedBuffer);
    const finHash = finInspect.sha256Hash || (await computeSha256Hex(finSignedBuffer));

    await this.saveBlob('seed-fin-draft', finRaw, 'application/pdf', 'FIN-IND-2026-089-draft.pdf');
    await this.saveBlob('seed-fin-stamped', finStamped, 'application/pdf', 'FIN-IND-2026-089-stamped.pdf');
    await this.saveBlob('seed-fin-signed', finSignedBuffer, 'application/pdf', 'FIN-IND-2026-089-signed.pdf');

    const finRecord: DocumentRecord = {
      id: 'seed-doc-endorsement',
      trackingId: finTrackingId,
      title: '1st Indorsement: FY 2026 Supplemental MOOE Realignment for Regional Cyber Resilience Hub',
      referenceNumber: 'FIN-IND-2026-089',
      documentType: 'Endorsement',
      designatedSignatory: 'Usec. Ramon C. Villanueva, CPA',
      issuingOffice: 'Finance and Administrative Division',
      privacyMode: 'PIN_PROTECTED',
      pinCode: finPin,
      status: 'VERIFIED_ACTIVE',
      stampPosition: 'bottom-center',
      stampScope: 'page-1',
      draftPdfId: 'seed-fin-draft',
      stampedPdfId: 'seed-fin-stamped',
      signedPdfId: 'seed-fin-signed',
      signedPdfFileName: 'FIN-IND-2026-089-PNPKI-Signed.pdf',
      pnpkiMetadata: finInspect.metadata ?? {
        signatoryCommonName: 'Ramon C. Villanueva',
        issuer: 'DICT PNPKI GovCA G2 (DICT Philippine National PKI)',
        serialNumber: '4A:91:C0:22:7F:18:9B:04',
        signingTimestamp: '2026-11-25T09:15:00.000Z',
        sha256Hash: finHash,
        byteRangeValid: true,
        isSimulated: false,
      },
      createdAt: '2026-11-25T09:00:00.000Z',
      createdBy: 'Office Administrator',
      createdByEmail: 'admin@agency.example.gov.ph',
      createdByRole: 'ADMIN',
      personInCharge: 'Rafael D. Mendoza',
      lockedAt: '2026-11-25T09:20:00.000Z',
      custodyLogs: [
        {
          id: 'LOG-SEED-101',
          documentId: 'seed-doc-endorsement',
          recipientOffice: 'Finance and Administrative Division — Budget Section',
          receivingPerson: 'Grace T. Villalobos, Budget Officer II',
          receivedAt: '2026-11-25T09:30:00.000Z',
          actionStatus: 'Released',
          remarks: 'Sealed confidential endorsement transmitted to DBM Liaison Desk with Verification PIN.',
          encodedBy: 'Office Administrator',
          loggedByEmail: 'admin@agency.example.gov.ph',
          loggedByRole: 'ADMIN',
          encodedAt: '2026-11-25T09:35:00.000Z',
        },
        {
          id: 'LOG-SEED-102',
          documentId: 'seed-doc-endorsement',
          recipientOffice: 'Department of Budget and Management — BMB-F Liaison',
          receivingPerson: 'Lester P. Navarro',
          receivedAt: '2026-11-25T14:10:00.000Z',
          actionStatus: 'Received by Recipient',
          remarks: 'Acknowledged via courier transmittal receipt #TX-90412; verified PIN access on scan.',
          encodedBy: 'Records Encoder',
          loggedByEmail: 'encoder@agency.example.gov.ph',
          loggedByRole: 'STAFF',
          encodedAt: '2026-11-25T14:22:00.000Z',
        },
      ],
    };

    const seededDocs = [finRecord, memoRecord];
    localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(seededDocs));

    const seededAuditLogs: AuditLogEntry[] = [
      {
        id: 'AUD-SEED-004',
        timestamp: '2026-11-25T14:22:00.000Z',
        actorEmail: 'encoder@agency.example.gov.ph',
        actorRole: 'STAFF',
        actionType: 'CUSTODY_LOGGED',
        trackingId: finTrackingId,
        targetSummary: 'Department of Budget and Management — BMB-F Liaison',
        details: 'Recorded Received by Recipient by Lester P. Navarro (TX-90412).',
      },
      {
        id: 'AUD-SEED-003',
        timestamp: '2026-11-25T09:20:00.000Z',
        actorEmail: 'admin@agency.example.gov.ph',
        actorRole: 'ADMIN',
        actionType: 'SIGNED_PDF_UPLOADED',
        trackingId: finTrackingId,
        targetSummary: 'FIN-IND-2026-089-PNPKI-Signed.pdf',
        details: 'Verified PKCS#7 signature by Ramon C. Villanueva and locked document.',
      },
      {
        id: 'AUD-SEED-002',
        timestamp: '2026-11-24T13:25:00.000Z',
        actorEmail: 'admin@agency.example.gov.ph',
        actorRole: 'ADMIN',
        actionType: 'CUSTODY_LOGGED',
        trackingId: memoTrackingId,
        targetSummary: 'Office Units & Divisions',
        details: 'Forwarded memorandum to all office divisions.',
      },
      {
        id: 'AUD-SEED-001',
        timestamp: '2026-11-24T08:40:00.000Z',
        actorEmail: 'encoder@agency.example.gov.ph',
        actorRole: 'STAFF',
        actionType: 'SIGNED_PDF_UPLOADED',
        trackingId: memoTrackingId,
        targetSummary: 'OM-2026-114-PNPKI-Signed.pdf',
        details: 'Verified PKCS#7 signature by Maria Elena R. Santos and locked document.',
      },
    ];
    localStorage.setItem(AUDIT_LOGS_KEY, JSON.stringify(seededAuditLogs));
    localStorage.setItem(SEEDED_FLAG_KEY, '1');
    return seededDocs;
  }
}

export const storageService: StorageService = new BrowserStorageService();
