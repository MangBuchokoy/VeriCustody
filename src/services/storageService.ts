import {
  createOfficialSamplePdf,
  stampQrFooterOnPdf,
} from '../lib/pdfQrStamper';
import {
  computeSha256Hex,
  createPkcs7SignedPdfForTesting,
  inspectPdfSignature,
} from '../lib/pdfSignatureParser';
import { DEFAULT_AGENCY_UNITS } from '../lib/agencyDirectory';
import { buildVerificationUrl } from '../lib/lifecycle';
import { createScanLogEntry } from '../lib/scanTelemetry';
import type {
  AgencyUnit,
  AuditLogEntry,
  DeploymentMode,
  DocumentRecord,
  OfficeSettings,
  PinAttemptEntry,
  ScanLogEntry,
  StaffOfficer,
} from '../types/document';
import { authService } from './authService';

const RECORDS_STORAGE_KEY = 'vericustody_documents_v1';
const STAFF_SESSION_KEY = 'vericustody_staff_session_v1';
const STAFF_DIRECTORY_KEY = 'vericustody_staff_officers_v1';
const OFFICE_SETTINGS_KEY = 'vericustody_office_settings_v1';
const AUDIT_LOGS_KEY = 'vericustody_audit_logs_v1';
const SCAN_LOGS_KEY = 'vericustody_scan_logs_v1';
const PIN_ATTEMPTS_KEY = 'vericustody_pin_attempts_v1';
const DEPLOYMENT_MODE_KEY = 'vericustody_deployment_mode_v1';
const AGENCY_UNITS_KEY = 'vericustody_agency_units_v1';
const SEEDED_FLAG_KEY = 'vericustody_seeded_v2';

export const DEFAULT_OFFICE_SETTINGS: OfficeSettings = {
  officeName: 'Office of the Director',
  unitTitle: 'Records & Communications Unit',
  qrFooterMicroLabel: 'Scan to verify PNPKI signature & custody trail',
  agencyTransparencyEnabled: true,
};

const IDB_NAME = 'VeriCustodyBlobStore';
const IDB_VERSION = 1;
const IDB_STORE = 'blobs';

export const DEFAULT_STAFF_OFFICERS: StaffOfficer[] = [
  {
    id: 'staff-1',
    name: 'Clarissa M. Bautista',
    role: 'Records Officer III',
    office: 'Records & Communications Unit',
    office_id: 'unit-rcu',
    office_code: 'RCU',
  },
  {
    id: 'staff-2',
    name: 'Rafael D. Mendoza',
    role: 'Administrative Officer IV',
    office: 'Office of the Director',
    office_id: 'unit-od',
    office_code: 'OD',
  },
  {
    id: 'staff-3',
    name: 'Grace T. Villalobos, CPA',
    role: 'Division Chief — Finance & Budget',
    office: 'Finance & Budget Division',
    office_id: 'unit-fbd',
    office_code: 'FBD',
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
  saveBlob(
    id: string,
    data: ArrayBuffer | Uint8Array,
    mimeType: string,
    fileName: string
  ): Promise<string>;
  getBlob(id: string): Promise<StoredBlob | null>;
  getBlobObjectUrl(id: string): Promise<string | null>;
  getActiveStaff(): StaffOfficer;
  setActiveStaff(officer: StaffOfficer): void;
  listStaffOfficers(): StaffOfficer[];
  saveStaffOfficers(officers: StaffOfficer[]): void;
  getOfficeSettings(): OfficeSettings;
  saveOfficeSettings(settings: OfficeSettings): void;
  getDeploymentMode(): DeploymentMode;
  setDeploymentMode(mode: DeploymentMode): void;
  listAgencyUnits(): AgencyUnit[];
  saveAgencyUnits(units: AgencyUnit[]): void;
  listAuditLogs(): AuditLogEntry[];
  appendAuditLog(
    entry: Omit<AuditLogEntry, 'id' | 'timestamp'> & {
      id?: string;
      timestamp?: string;
    }
  ): AuditLogEntry[];
  listScanLogs(trackingId?: string): ScanLogEntry[];
  recordExternalScan(
    trackingId: string,
    userAgent: string,
    pinVerified: boolean
  ): ScanLogEntry;
  markScanPinVerified(scanId: string): void;
  getPinAttempt(trackingId: string): PinAttemptEntry | undefined;
  setPinAttempt(trackingId: string, entry: PinAttemptEntry | null): void;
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
    req.onerror = () =>
      reject(req.error ?? new Error('Failed to open IndexedDB'));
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

  ctx.fillStyle = '#FAF8F2';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  for (let y = 84; y < 420; y += 34) {
    ctx.beginPath();
    ctx.moveTo(32, y);
    ctx.lineTo(688, y);
    ctx.stroke();
  }

  ctx.strokeStyle = '#94A3B8';
  [160, 360, 530].forEach((x) => {
    ctx.beginPath();
    ctx.moveTo(x, 60);
    ctx.lineTo(x, 420);
    ctx.stroke();
  });

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('OUTGOING / RECEIVING DOCUMENT LOGBOOK — RECORDS UNIT', 32, 42);

  ctx.font = 'bold 11px sans-serif';
  ctx.fillStyle = '#475569';
  ctx.fillText('DATE & TIME', 40, 74);
  ctx.fillText('CONTROL NO. / SUBJECT', 172, 74);
  ctx.fillText('RECEIVING OFFICE', 372, 74);
  ctx.fillText('RECEIVED BY / SIG.', 542, 74);

  ctx.fillStyle = '#1E293B';
  ctx.font = '12px monospace';
  ctx.fillText('2026-11-24 09:42', 40, 108);
  ctx.font = '12px sans-serif';
  ctx.fillText('OM-2026-114 (Hybrid Work)', 172, 108);
  ctx.fillText('Finance & Budget Div.', 372, 108);
  ctx.fillText('G. Villalobos', 542, 108);

  ctx.save();
  ctx.translate(480, 290);
  ctx.rotate(-0.08);
  ctx.strokeStyle = '#1D4ED8';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(0, 0, 180, 76);
  ctx.fillStyle = '#1D4ED8';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('RECEIVED — FBD', 30, 26);
  ctx.font = '11px monospace';
  ctx.fillText('NOV 24 2026 · 09:42 AM', 16, 46);
  ctx.font = '10px sans-serif';
  ctx.fillText('By: G. Villalobos', 40, 63);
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
      req.onsuccess = () =>
        resolve((req.result as StoredBlob | undefined) ?? null);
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
          return {
            officeName: parsed.officeName,
            unitTitle: parsed.unitTitle ?? '',
            qrFooterMicroLabel: parsed.qrFooterMicroLabel,
            agencyTransparencyEnabled: parsed.agencyTransparencyEnabled ?? true,
          };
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

  getDeploymentMode(): DeploymentMode {
    try {
      const raw = localStorage.getItem(DEPLOYMENT_MODE_KEY);
      if (raw === 'WHOLE_AGENCY' || raw === 'SINGLE_OFFICE') {
        return raw;
      }
    } catch {
      // ignore
    }
    return 'SINGLE_OFFICE';
  }

  setDeploymentMode(mode: DeploymentMode): void {
    localStorage.setItem(DEPLOYMENT_MODE_KEY, mode);
  }

  listAgencyUnits(): AgencyUnit[] {
    try {
      const raw = localStorage.getItem(AGENCY_UNITS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed as AgencyUnit[];
        }
      }
    } catch {
      // fall through
    }
    localStorage.setItem(
      AGENCY_UNITS_KEY,
      JSON.stringify(DEFAULT_AGENCY_UNITS)
    );
    return DEFAULT_AGENCY_UNITS;
  }

  saveAgencyUnits(units: AgencyUnit[]): void {
    localStorage.setItem(AGENCY_UNITS_KEY, JSON.stringify(units));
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
      // Ensure agency units exist too
      this.listAgencyUnits();
      return existing;
    }
    if (this.seedingPromise) {
      return this.seedingPromise;
    }

    this.seedingPromise = this.performSeed(origin).finally(() => {
      this.seedingPromise = null;
    });
    return this.seedingPromise;
  }

  listScanLogs(trackingId?: string): ScanLogEntry[] {
    try {
      const raw = localStorage.getItem(SCAN_LOGS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      const all = Array.isArray(parsed) ? (parsed as ScanLogEntry[]) : [];
      if (!trackingId) return all;
      const normalized = trackingId.trim().toUpperCase();
      return all.filter((s) => s.tracking_id.toUpperCase() === normalized);
    } catch {
      return [];
    }
  }

  recordExternalScan(
    trackingId: string,
    userAgent: string,
    pinVerified: boolean
  ): ScanLogEntry {
    const existing = this.listScanLogs();
    const entry = createScanLogEntry(trackingId, userAgent, pinVerified);
    const updated = [entry, ...existing];
    localStorage.setItem(SCAN_LOGS_KEY, JSON.stringify(updated));
    return entry;
  }

  markScanPinVerified(scanId: string): void {
    const existing = this.listScanLogs();
    let changed = false;
    const updated = existing.map((entry) => {
      if (entry.id === scanId && !entry.pin_verified) {
        changed = true;
        return { ...entry, pin_verified: true };
      }
      return entry;
    });
    if (changed) {
      localStorage.setItem(SCAN_LOGS_KEY, JSON.stringify(updated));
    }
  }

  private getPinAttemptsMap(): Record<string, PinAttemptEntry> {
    try {
      const raw = localStorage.getItem(PIN_ATTEMPTS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object'
        ? (parsed as Record<string, PinAttemptEntry>)
        : {};
    } catch {
      return {};
    }
  }

  getPinAttempt(trackingId: string): PinAttemptEntry | undefined {
    const map = this.getPinAttemptsMap();
    return map[trackingId.trim().toUpperCase()];
  }

  setPinAttempt(trackingId: string, entry: PinAttemptEntry | null): void {
    const map = this.getPinAttemptsMap();
    const key = trackingId.trim().toUpperCase();
    if (!entry) {
      delete map[key];
    } else {
      map[key] = entry;
    }
    localStorage.setItem(PIN_ATTEMPTS_KEY, JSON.stringify(map));
  }

  async resetDemoData(origin = ''): Promise<DocumentRecord[]> {
    localStorage.removeItem(SEEDED_FLAG_KEY);
    localStorage.removeItem(RECORDS_STORAGE_KEY);
    localStorage.removeItem(AUDIT_LOGS_KEY);
    localStorage.removeItem(SCAN_LOGS_KEY);
    localStorage.removeItem(PIN_ATTEMPTS_KEY);
    localStorage.setItem(DEPLOYMENT_MODE_KEY, 'SINGLE_OFFICE');
    localStorage.setItem(
      AGENCY_UNITS_KEY,
      JSON.stringify(DEFAULT_AGENCY_UNITS)
    );
    authService.resetAccessRegistry();
    return this.ensureSeeded(origin);
  }

  private async performSeed(origin: string): Promise<DocumentRecord[]> {
    localStorage.setItem(
      AGENCY_UNITS_KEY,
      JSON.stringify(DEFAULT_AGENCY_UNITS)
    );
    if (!localStorage.getItem(DEPLOYMENT_MODE_KEY)) {
      localStorage.setItem(DEPLOYMENT_MODE_KEY, 'SINGLE_OFFICE');
    }

    const nowMs = Date.now();
    const hoursAgo = (h: number) => new Date(nowMs - h * 3_600_000).toISOString();

    const proofPng = await generateLogbookProofPngBuffer();
    let proofBlobId: string | undefined;
    if (proofPng.byteLength > 0) {
      proofBlobId = await this.saveBlob(
        'seed-memo-proof-1',
        proofPng,
        'image/png',
        'logbook-fbd-receiving.png'
      );
    }

    // 1. Seeded SUPERSEDED Office Memorandum (DOC-2026-8F92A -> DOC-2026-8F92A-R1)
    const memoTrackingId = 'DOC-2026-8F92A';
    const memoRaw = await createOfficialSamplePdf({
      title:
        'Guidelines on Hybrid Work Arrangement and Digital Document Routing (Initial Issue)',
      referenceNumber: 'OM-2026-114',
      documentType: 'Memorandum',
      designatedSignatory: 'Dir. Maria Elena R. Santos, CESO III',
      issuingOffice: 'Records & Communications Unit',
      bodyParagraphs: [
        '1. Initial draft guidelines establishing hybrid work schedules and digital routing protocols across agency divisions.',
        '2. NOTE: Superseded by Revision 1 (DOC-2026-8F92A-R1) incorporating updated Finance & Budget concurrence clauses.',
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
    const memoHash =
      memoInspect.sha256Hash || (await computeSha256Hex(memoSignedBuffer));

    await this.saveBlob('seed-memo-draft', memoRaw, 'application/pdf', 'OM-2026-114-draft.pdf');
    await this.saveBlob('seed-memo-stamped', memoStamped, 'application/pdf', 'OM-2026-114-stamped.pdf');
    await this.saveBlob('seed-memo-signed', memoSignedBuffer, 'application/pdf', 'OM-2026-114-signed.pdf');

    const memoSupersededAt = hoursAgo(36);
    const memoRecord: DocumentRecord = {
      id: 'seed-doc-memo-orig',
      trackingId: memoTrackingId,
      title:
        'Guidelines on Hybrid Work Arrangement and Digital Document Routing (Initial Issue)',
      referenceNumber: 'OM-2026-114',
      documentType: 'Memorandum',
      designatedSignatory: 'Dir. Maria Elena R. Santos, CESO III',
      issuingOffice: 'Records & Communications Unit',
      originating_office_id: 'unit-rcu',
      originating_office_code: 'RCU',
      current_office_id: 'unit-od',
      current_office_name: 'Office of the Director',
      privacyMode: 'PUBLIC',
      status: 'SUPERSEDED',
      supersededById: 'DOC-2026-8F92A-R1',
      supersededAt: memoSupersededAt,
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
        signingTimestamp: hoursAgo(70),
        sha256Hash: memoHash,
        byteRangeValid: true,
        isSimulated: false,
      },
      createdAt: hoursAgo(72),
      createdBy: 'Clarissa M. Bautista',
      createdByEmail: 'records@office.gov.ph',
      createdByRole: 'STAFF',
      personInCharge: 'Clarissa M. Bautista',
      lockedAt: hoursAgo(70),
      custodyLogs: [
        {
          id: 'LOG-SEED-001',
          documentId: 'seed-doc-memo-orig',
          recipientOffice: 'Office of the Director',
          receivingPerson: 'Rafael D. Mendoza',
          receivedAt: hoursAgo(62),
          actionStatus: 'Received & Acknowledged',
          remarks:
            'Reviewed by OD; returned for minor fiscal addendum prior to re-issuance.',
          encodedBy: 'Rafael D. Mendoza',
          loggedByEmail: 'clerk.od@office.gov.ph',
          loggedByRole: 'STAFF',
          encodedAt: hoursAgo(62),
          dispatch_mode: 'AGENCY_UNIT',
          target_office_id: 'unit-od',
          target_office_code: 'OD',
          from_office_id: 'unit-rcu',
          from_office_name: 'Records & Communications Unit',
        },
      ],
    };

    // 2. Seeded Active Revision -R1 (PUBLIC, completed lifecycle across RCU -> OD -> LCO)
    const memoRevTrackingId = 'DOC-2026-8F92A-R1';
    const memoRevRaw = await createOfficialSamplePdf({
      title:
        'Guidelines on Hybrid Work Arrangement and Digital Document Routing for Q4 2026 (Rev. 1)',
      referenceNumber: 'OM-2026-114-R1',
      documentType: 'Memorandum',
      designatedSignatory: 'Dir. Maria Elena R. Santos, CESO III',
      issuingOffice: 'Records & Communications Unit',
      bodyParagraphs: [
        '1. In accordance with Civil Service Commission Memorandum Circular No. 06, s. 2022 and Republic Act No. 8792, all agency divisions shall transition inter-office memorandums to PNPKI-signed electronic issuances bearing a VeriCustody QR footer.',
        '2. This Revision 1 incorporates Finance & Budget Division concurrence and supersedes DOC-2026-8F92A in full.',
        '3. Division Chiefs shall enforce timely digital receipt acknowledgment and audit-ready custody logging.',
      ],
    });
    const memoRevStamped = await stampQrFooterOnPdf(memoRevRaw, {
      trackingId: memoRevTrackingId,
      verificationUrl: buildVerificationUrl(memoRevTrackingId, origin),
      privacyMode: 'PUBLIC',
      position: 'bottom-right',
      scope: 'page-1',
    });
    const memoRevSigned = createPkcs7SignedPdfForTesting(
      memoRevStamped,
      'Maria Elena R. Santos',
      'DICT PNPKI GovCA G2'
    );
    const memoRevInspect = await inspectPdfSignature(memoRevSigned);
    const memoRevHash =
      memoRevInspect.sha256Hash || (await computeSha256Hex(memoRevSigned));

    await this.saveBlob('seed-memo-r1-draft', memoRevRaw, 'application/pdf', 'OM-2026-114-R1-draft.pdf');
    await this.saveBlob('seed-memo-r1-stamped', memoRevStamped, 'application/pdf', 'OM-2026-114-R1-stamped.pdf');
    await this.saveBlob('seed-memo-r1-signed', memoRevSigned, 'application/pdf', 'OM-2026-114-R1-signed.pdf');

    const memoRevRecord: DocumentRecord = {
      id: 'seed-doc-memo-r1',
      trackingId: memoRevTrackingId,
      title:
        'Guidelines on Hybrid Work Arrangement and Digital Document Routing for Q4 2026 (Rev. 1)',
      referenceNumber: 'OM-2026-114-R1',
      documentType: 'Memorandum',
      designatedSignatory: 'Dir. Maria Elena R. Santos, CESO III',
      issuingOffice: 'Records & Communications Unit',
      originating_office_id: 'unit-rcu',
      originating_office_code: 'RCU',
      current_office_id: 'unit-lco',
      current_office_name: 'Legal & Compliance Office',
      pending_acknowledgment: false,
      privacyMode: 'PUBLIC',
      status: 'VERIFIED_ACTIVE',
      supersedesId: memoTrackingId,
      stampPosition: 'bottom-right',
      stampScope: 'page-1',
      draftPdfId: 'seed-memo-r1-draft',
      stampedPdfId: 'seed-memo-r1-stamped',
      signedPdfId: 'seed-memo-r1-signed',
      signedPdfFileName: 'OM-2026-114-R1-PNPKI-Signed.pdf',
      pnpkiMetadata: memoRevInspect.metadata ?? {
        signatoryCommonName: 'Maria Elena R. Santos',
        issuer: 'DICT PNPKI GovCA G2 (DICT Philippine National PKI)',
        serialNumber: '4A:91:C0:22:7F:18:9B:04',
        signingTimestamp: hoursAgo(35),
        sha256Hash: memoRevHash,
        byteRangeValid: true,
        isSimulated: false,
      },
      createdAt: hoursAgo(36),
      createdBy: 'Clarissa M. Bautista',
      createdByEmail: 'records@office.gov.ph',
      createdByRole: 'STAFF',
      personInCharge: 'Clarissa M. Bautista',
      lockedAt: hoursAgo(35),
      custodyLogs: [
        {
          id: 'LOG-SEED-R1-01',
          documentId: 'seed-doc-memo-r1',
          recipientOffice: 'Office of the Director',
          receivingPerson: 'Rafael D. Mendoza',
          receivedAt: hoursAgo(30),
          actionStatus: 'Received & Acknowledged',
          remarks:
            'Official digital receipt acknowledged by OD; signed copy filed in executive circular binder.',
          encodedBy: 'Rafael D. Mendoza',
          loggedByEmail: 'clerk.od@office.gov.ph',
          loggedByRole: 'STAFF',
          encodedAt: hoursAgo(30),
          proofImageId: proofBlobId,
          proofImageName: proofBlobId ? 'logbook-fbd-receiving.png' : undefined,
          dispatch_mode: 'AGENCY_UNIT',
          target_office_id: 'unit-od',
          target_office_code: 'OD',
          from_office_id: 'unit-rcu',
          from_office_name: 'Records & Communications Unit',
        },
        {
          id: 'LOG-SEED-R1-02',
          documentId: 'seed-doc-memo-r1',
          recipientOffice: 'Legal & Compliance Office',
          receivingPerson: 'Atty. Paolo G. Reyes',
          receivedAt: hoursAgo(20),
          actionStatus: 'Approved / Completed',
          remarks:
            'Legal review cleared and disseminated agency-wide for immediate compliance.',
          encodedBy: 'Dir. Maria Elena R. Santos',
          loggedByEmail: 'admin@office.gov.ph',
          loggedByRole: 'SUPER_ADMIN',
          encodedAt: hoursAgo(20),
          dispatch_mode: 'AGENCY_UNIT',
          target_office_id: 'unit-lco',
          target_office_code: 'LCO',
          from_office_id: 'unit-od',
          from_office_name: 'Office of the Director',
        },
      ],
    };

    // 3. Seeded PIN_PROTECTED Financial Endorsement (PIN: 482910)
    const finTrackingId = 'DOC-2026-3K71P';
    const finPin = '482910';
    const finRaw = await createOfficialSamplePdf({
      title:
        '1st Indorsement: FY 2026 Supplemental MOOE Realignment for Cyber Resilience Hub',
      referenceNumber: 'FIN-IND-2026-089',
      documentType: 'Endorsement',
      designatedSignatory: 'Grace T. Villalobos, CPA',
      issuingOffice: 'Finance & Budget Division',
      bodyParagraphs: [
        '1. Respectfully forwarded for fiscal review is the FY 2026 Supplemental MOOE Realignment Request amounting to PHP 4,850,000.00 for endpoint security licensing.',
        '2. Pursuant to R.A. 10173 and fiscal confidentiality controls, external verification requires the 6-digit Verification PIN printed beside the QR footer.',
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
      'Grace T. Villalobos',
      'DICT PNPKI GovCA G2'
    );
    const finInspect = await inspectPdfSignature(finSignedBuffer);
    const finHash =
      finInspect.sha256Hash || (await computeSha256Hex(finSignedBuffer));

    await this.saveBlob('seed-fin-draft', finRaw, 'application/pdf', 'FIN-IND-2026-089-draft.pdf');
    await this.saveBlob('seed-fin-stamped', finStamped, 'application/pdf', 'FIN-IND-2026-089-stamped.pdf');
    await this.saveBlob('seed-fin-signed', finSignedBuffer, 'application/pdf', 'FIN-IND-2026-089-signed.pdf');

    const finRecord: DocumentRecord = {
      id: 'seed-doc-endorsement',
      trackingId: finTrackingId,
      title:
        '1st Indorsement: FY 2026 Supplemental MOOE Realignment for Cyber Resilience Hub',
      referenceNumber: 'FIN-IND-2026-089',
      documentType: 'Endorsement',
      designatedSignatory: 'Grace T. Villalobos, CPA',
      issuingOffice: 'Finance & Budget Division',
      originating_office_id: 'unit-fbd',
      originating_office_code: 'FBD',
      current_office_id: 'unit-fbd',
      current_office_name: 'Finance & Budget Division',
      pending_acknowledgment: false,
      slaHours: 72,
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
        signatoryCommonName: 'Grace T. Villalobos',
        issuer: 'DICT PNPKI GovCA G2 (DICT Philippine National PKI)',
        serialNumber: '4A:91:C0:22:7F:18:9B:04',
        signingTimestamp: hoursAgo(28),
        sha256Hash: finHash,
        byteRangeValid: true,
        isSimulated: false,
      },
      createdAt: hoursAgo(28),
      createdBy: 'Grace T. Villalobos, CPA',
      createdByEmail: 'head.fbd@office.gov.ph',
      createdByRole: 'ADMIN',
      personInCharge: 'Grace T. Villalobos, CPA',
      lockedAt: hoursAgo(27),
      custodyLogs: [
        {
          id: 'LOG-SEED-101',
          documentId: 'seed-doc-endorsement',
          recipientOffice: 'Finance & Budget Division',
          receivingPerson: 'Grace T. Villalobos, CPA',
          receivedAt: hoursAgo(18),
          actionStatus: 'Received by Recipient',
          remarks:
            'CAF No. 2026-11-402 attached; awaiting final external DBM liaison dispatch.',
          encodedBy: 'Grace T. Villalobos, CPA',
          loggedByEmail: 'head.fbd@office.gov.ph',
          loggedByRole: 'ADMIN',
          encodedAt: hoursAgo(18),
          dispatch_mode: 'AGENCY_UNIT',
          target_office_id: 'unit-fbd',
          target_office_code: 'FBD',
          from_office_id: 'unit-fbd',
          from_office_name: 'Finance & Budget Division',
        },
      ],
    };

    // 4. Seeded Hardcopy Obligation Voucher sitting >52h in FBD (54h dwell time -> Bottleneck!)
    const voucherRecord: DocumentRecord = {
      id: 'seed-doc-voucher',
      trackingId: 'DOC-2026-V742H',
      trackingTrack: 'HARDCOPY_PHYSICAL',
      title:
        'Obligation Request & Status: Q4 Network Infrastructure & Firewall Maintenance',
      referenceNumber: 'OBR-2026-11-409',
      documentType: 'Obligation Voucher (ObR/ORS)',
      designatedSignatory: 'Grace T. Villalobos, CPA',
      issuingOffice: 'Records & Communications Unit',
      originating_office_id: 'unit-rcu',
      originating_office_code: 'RCU',
      current_office_id: 'unit-fbd',
      current_office_name: 'Finance & Budget Division',
      pending_acknowledgment: false,
      payee: 'Northstar Office Systems Corp.',
      amount: 'PHP 245,800.00',
      slaHours: 48,
      privacyMode: 'PUBLIC',
      status: 'HARDCOPY_ACTIVE',
      stampPosition: 'bottom-right',
      stampScope: 'page-1',
      createdAt: hoursAgo(60),
      createdBy: 'Clarissa M. Bautista',
      createdByEmail: 'records@office.gov.ph',
      createdByRole: 'STAFF',
      personInCharge: 'Clarissa M. Bautista',
      custodyLogs: [
        {
          id: 'LOG-SEED-201',
          documentId: 'seed-doc-voucher',
          recipientOffice: 'Finance & Budget Division',
          receivingPerson: 'Grace T. Villalobos, CPA',
          receivedAt: hoursAgo(54),
          actionStatus: 'Received & Acknowledged',
          remarks:
            'Hardcopy ObR bundle received at Budget Desk for fund allotment verification and ORS numbering.',
          encodedBy: 'Grace T. Villalobos, CPA',
          loggedByEmail: 'head.fbd@office.gov.ph',
          loggedByRole: 'ADMIN',
          encodedAt: hoursAgo(54),
          dispatch_mode: 'AGENCY_UNIT',
          target_office_id: 'unit-fbd',
          target_office_code: 'FBD',
          from_office_id: 'unit-rcu',
          from_office_name: 'Records & Communications Unit',
        },
      ],
    };

    // 5. Seeded AGENCY_INTERNAL Document in LCO -> OD (PENDING_ACKNOWLEDGMENT in OD)
    const internalTrackingId = 'DOC-2026-9M44K';
    const internalRaw = await createOfficialSamplePdf({
      title:
        'Internal Legal Compliance Advisory: Procurement Audit Readiness & SLA Controls',
      referenceNumber: 'LCO-ADV-2026-031',
      documentType: 'Advisory',
      designatedSignatory: 'Atty. Paolo G. Reyes',
      issuingOffice: 'Legal & Compliance Office',
      bodyParagraphs: [
        '1. RESTRICTED AGENCY INTERNAL BRIEFING: All divisions shall complete outstanding voucher obligation clearances within the 48-hour R.A. 11032 turnaround benchmark.',
        '2. Transmitted to the Office of the Director for executive endorsement and formal digital receipt acknowledgment.',
      ],
    });
    const internalStamped = await stampQrFooterOnPdf(internalRaw, {
      trackingId: internalTrackingId,
      verificationUrl: buildVerificationUrl(internalTrackingId, origin),
      privacyMode: 'AGENCY_INTERNAL',
      position: 'bottom-right',
      scope: 'page-1',
    });
    const internalSigned = createPkcs7SignedPdfForTesting(
      internalStamped,
      'Paolo G. Reyes',
      'DICT PNPKI GovCA G2'
    );
    const internalInspect = await inspectPdfSignature(internalSigned);
    const internalHash =
      internalInspect.sha256Hash || (await computeSha256Hex(internalSigned));

    await this.saveBlob('seed-int-draft', internalRaw, 'application/pdf', 'LCO-ADV-2026-031-draft.pdf');
    await this.saveBlob('seed-int-stamped', internalStamped, 'application/pdf', 'LCO-ADV-2026-031-stamped.pdf');
    await this.saveBlob('seed-int-signed', internalSigned, 'application/pdf', 'LCO-ADV-2026-031-signed.pdf');

    const internalRecord: DocumentRecord = {
      id: 'seed-doc-internal',
      trackingId: internalTrackingId,
      title:
        'Internal Legal Compliance Advisory: Procurement Audit Readiness & SLA Controls',
      referenceNumber: 'LCO-ADV-2026-031',
      documentType: 'Advisory',
      designatedSignatory: 'Atty. Paolo G. Reyes',
      issuingOffice: 'Legal & Compliance Office',
      originating_office_id: 'unit-lco',
      originating_office_code: 'LCO',
      current_office_id: 'unit-od',
      current_office_name: 'Office of the Director',
      pending_acknowledgment: true,
      pending_target_office_id: 'unit-od',
      pending_target_office_code: 'OD',
      pending_target_office_name: 'Office of the Director',
      slaHours: 48,
      privacyMode: 'AGENCY_INTERNAL',
      status: 'VERIFIED_ACTIVE',
      stampPosition: 'bottom-right',
      stampScope: 'page-1',
      draftPdfId: 'seed-int-draft',
      stampedPdfId: 'seed-int-stamped',
      signedPdfId: 'seed-int-signed',
      signedPdfFileName: 'LCO-ADV-2026-031-PNPKI-Signed.pdf',
      pnpkiMetadata: internalInspect.metadata ?? {
        signatoryCommonName: 'Paolo G. Reyes',
        issuer: 'DICT PNPKI GovCA G2 (DICT Philippine National PKI)',
        serialNumber: '4A:91:C0:22:7F:18:9B:04',
        signingTimestamp: hoursAgo(20),
        sha256Hash: internalHash,
        byteRangeValid: true,
        isSimulated: false,
      },
      createdAt: hoursAgo(20),
      createdBy: 'Atty. Paolo G. Reyes',
      createdByEmail: 'admin@office.gov.ph',
      createdByRole: 'SUPER_ADMIN',
      personInCharge: 'Rafael D. Mendoza',
      lockedAt: hoursAgo(19),
      custodyLogs: [
        {
          id: 'LOG-SEED-301',
          documentId: 'seed-doc-internal',
          recipientOffice: 'Office of the Director',
          receivingPerson: 'Dir. Maria Elena R. Santos / OD Desk',
          receivedAt: hoursAgo(16),
          actionStatus: 'Forwarded',
          remarks:
            'Dispatched to Office of the Director for executive review and digital receipt acknowledgment.',
          encodedBy: 'Dir. Maria Elena R. Santos',
          loggedByEmail: 'admin@office.gov.ph',
          loggedByRole: 'SUPER_ADMIN',
          encodedAt: hoursAgo(16),
          dispatch_mode: 'AGENCY_UNIT',
          target_office_id: 'unit-od',
          target_office_code: 'OD',
          from_office_id: 'unit-lco',
          from_office_name: 'Legal & Compliance Office',
        },
      ],
    };

    const seededDocs = [
      internalRecord,
      voucherRecord,
      finRecord,
      memoRevRecord,
      memoRecord,
    ];
    localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(seededDocs));

    const seededScanLogs: ScanLogEntry[] = [
      {
        id: 'SCAN-SEED-01',
        tracking_id: memoRevTrackingId,
        scanned_at: hoursAgo(10),
        device_type: 'Mobile iOS',
        pin_verified: true,
      },
      {
        id: 'SCAN-SEED-02',
        tracking_id: finTrackingId,
        scanned_at: hoursAgo(6),
        device_type: 'Desktop Browser',
        pin_verified: true,
      },
    ];
    localStorage.setItem(SCAN_LOGS_KEY, JSON.stringify(seededScanLogs));

    const seededAuditLogs: AuditLogEntry[] = [
      {
        id: 'AUD-SEED-005',
        timestamp: hoursAgo(16),
        actorEmail: 'admin@office.gov.ph',
        actorRole: 'SUPER_ADMIN',
        actionType: 'CUSTODY_LOGGED',
        trackingId: internalTrackingId,
        targetSummary: 'OD — Office of the Director',
        details:
          'Forwarded AGENCY_INTERNAL advisory from LCO to OD (awaiting receipt acknowledgment).',
      },
      {
        id: 'AUD-SEED-004',
        timestamp: hoursAgo(20),
        actorEmail: 'admin@office.gov.ph',
        actorRole: 'SUPER_ADMIN',
        actionType: 'CUSTODY_LOGGED',
        trackingId: memoRevTrackingId,
        targetSummary: 'LCO — Legal & Compliance Office',
        details:
          'Marked Approved / Completed following OD digital receipt acknowledgment.',
      },
      {
        id: 'AUD-SEED-003',
        timestamp: hoursAgo(36),
        actorEmail: 'records@office.gov.ph',
        actorRole: 'STAFF',
        actionType: 'DOCUMENT_SUPERSEDED',
        trackingId: memoTrackingId,
        targetSummary: memoRevTrackingId,
        details: `Superseded ${memoTrackingId} with Revision 1 (${memoRevTrackingId}).`,
      },
      {
        id: 'AUD-SEED-002',
        timestamp: hoursAgo(54),
        actorEmail: 'head.fbd@office.gov.ph',
        actorRole: 'ADMIN',
        actionType: 'RECEIPT_ACKNOWLEDGED',
        trackingId: voucherRecord.trackingId,
        targetSummary: 'FBD — Finance & Budget Division',
        details:
          'Hardcopy Obligation Voucher acknowledged by Grace T. Villalobos (FBD).',
      },
      {
        id: 'AUD-SEED-001',
        timestamp: hoursAgo(27),
        actorEmail: 'head.fbd@office.gov.ph',
        actorRole: 'ADMIN',
        actionType: 'SIGNED_PDF_UPLOADED',
        trackingId: finTrackingId,
        targetSummary: 'FIN-IND-2026-089-PNPKI-Signed.pdf',
        details:
          'Verified PKCS#7 signature by Grace T. Villalobos and locked PIN-protected document.',
      },
    ];
    localStorage.setItem(AUDIT_LOGS_KEY, JSON.stringify(seededAuditLogs));
    localStorage.setItem(SEEDED_FLAG_KEY, '1');
    return seededDocs;
  }
}

export const storageService: StorageService = new BrowserStorageService();
