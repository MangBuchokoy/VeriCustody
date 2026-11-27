import type {
  CustodyEntryInput,
  CustodyLogEntry,
  DocumentRecord,
  PnpkiSignatureMetadata,
} from '../types/document';

const TRACKING_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateTrackingId(
  existingIds: string[] = [],
  year: number = new Date().getFullYear()
): string {
  const existingSet = new Set(existingIds.map((id) => id.toUpperCase()));
  for (let attempt = 0; attempt < 50; attempt += 1) {
    let suffix = '';
    for (let i = 0; i < 5; i += 1) {
      const idx = Math.floor(Math.random() * TRACKING_ALPHABET.length);
      suffix += TRACKING_ALPHABET[idx];
    }
    const candidate = `DOC-${year}-${suffix}`;
    if (!existingSet.has(candidate)) {
      return candidate;
    }
  }
  return `DOC-${year}-${Date.now().toString(36).slice(-5).toUpperCase()}`;
}

export function generateSixDigitPin(): string {
  const num = 100000 + Math.floor(Math.random() * 900000);
  return String(num);
}

export function validatePinFormat(pin: string): boolean {
  return /^\d{6}$/.test(pin.trim());
}

export function verifyDocumentPin(
  record: Pick<DocumentRecord, 'privacyMode' | 'pinCode'>,
  inputPin: string
): boolean {
  if (record.privacyMode === 'PUBLIC') {
    return true;
  }
  if (!record.pinCode) {
    return false;
  }
  return record.pinCode === inputPin.trim();
}

export function buildVerificationUrl(trackingId: string, origin = ''): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}#/verify/${encodeURIComponent(trackingId)}`;
}

export function canTransitionToVerified(record: DocumentRecord): boolean {
  return record.status === 'DRAFT_STAMPED';
}

export function lockDocumentAsVerified(
  record: DocumentRecord,
  signedPdfId: string,
  signedPdfFileName: string,
  pnpkiMetadata: PnpkiSignatureMetadata,
  lockedAt: string = new Date().toISOString()
): DocumentRecord {
  if (!canTransitionToVerified(record)) {
    throw new Error('Document is already verified and locked as read-only.');
  }
  return {
    ...record,
    status: 'VERIFIED_ACTIVE',
    signedPdfId,
    signedPdfFileName,
    pnpkiMetadata,
    lockedAt,
  };
}

export function canAddCustodyLog(record: DocumentRecord): boolean {
  return (
    record.status === 'VERIFIED_ACTIVE' || record.status === 'HARDCOPY_ACTIVE'
  );
}

export function appendCustodyLog(
  record: DocumentRecord,
  input: CustodyEntryInput,
  nowIso: string = new Date().toISOString()
): DocumentRecord {
  if (!canAddCustodyLog(record)) {
    throw new Error('Custody logs can only be added once the signed PDF is verified or hardcopy tracking is active.');
  }
  if (!input.recipientOffice.trim() || !input.receivingPerson.trim()) {
    throw new Error('Recipient office and receiving person are required.');
  }
  if (input.correctsLogId) {
    const exists = record.custodyLogs.some((entry) => entry.id === input.correctsLogId);
    if (!exists) {
      throw new Error('Referenced custody log entry for correction was not found.');
    }
  }

  const newEntry: CustodyLogEntry = {
    id: `LOG-${Date.now().toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .slice(2, 6)
      .toUpperCase()}`,
    documentId: record.id,
    recipientOffice: input.recipientOffice.trim(),
    receivingPerson: input.receivingPerson.trim(),
    receivedAt: input.receivedAt || nowIso,
    actionStatus: input.actionStatus,
    remarks: input.remarks.trim(),
    encodedBy: input.encodedBy.trim(),
    loggedByEmail: input.loggedByEmail,
    loggedByRole: input.loggedByRole,
    encodedAt: nowIso,
    proofImageId: input.proofImageId,
    proofImageName: input.proofImageName,
    correctsLogId: input.correctsLogId,
    dispatch_mode: input.dispatch_mode,
    target_office_id: input.target_office_id,
    target_office_code: input.target_office_code,
    from_office_id: input.from_office_id,
    from_office_name: input.from_office_name,
  };

  return {
    ...record,
    custodyLogs: [...record.custodyLogs, newEntry],
  };
}

export interface LifecycleStageItem {
  stage: 1 | 2 | 3 | 4 | 5;
  label: string;
  description: string;
  state: 'completed' | 'current' | 'upcoming';
}

export function getLifecycleStages(record: DocumentRecord): LifecycleStageItem[] {
  const isHardcopy = record.trackingTrack === 'HARDCOPY_PHYSICAL';
  const isSuperseded = record.status === 'SUPERSEDED';
  const isVerified = record.status === 'VERIFIED_ACTIVE' || (isSuperseded && Boolean(record.pnpkiMetadata));
  const isActive = isVerified || record.status === 'HARDCOPY_ACTIVE' || isSuperseded;
  const hasCustodyLogs = record.custodyLogs.length > 0;

  if (isHardcopy) {
    return [
      {
        stage: 1,
        label: 'Hardcopy Registered',
        description: 'Physical voucher & particulars logged',
        state: 'completed',
      },
      {
        stage: 2,
        label: 'QR Routing Sticker',
        description: 'Printable folder sticker & slip ready',
        state: 'completed',
      },
      {
        stage: 3,
        label: 'PNPKI Upload Skipped',
        description: 'Wet-ink physical signature track',
        state: 'completed',
      },
      {
        stage: 4,
        label: 'Chain-of-Custody',
        description: hasCustodyLogs
          ? `${record.custodyLogs.length} immutable ${
              record.custodyLogs.length === 1 ? 'entry' : 'entries'
            }`
          : 'Ready for office receiving logs',
        state: hasCustodyLogs ? 'completed' : 'current',
      },
      {
        stage: 5,
        label: 'Public QR Verification',
        description: 'Live at public scan URL',
        state: 'completed',
      },
    ];
  }

  return [
    {
      stage: 1,
      label: 'Draft Registration',
      description: 'Metadata & unsigned PDF registered',
      state: 'completed',
    },
    {
      stage: 2,
      label: 'QR Footer Stamped',
      description: 'Tracking QR & PIN embedded in PDF',
      state: record.stampedPdfId ? 'completed' : 'current',
    },
    {
      stage: 3,
      label: 'PNPKI Signature Inspection',
      description: isVerified ? 'PKCS#7 verified & locked' : 'Awaiting signed PDF upload',
      state: isVerified ? 'completed' : 'current',
    },
    {
      stage: 4,
      label: 'Chain-of-Custody',
      description: hasCustodyLogs
        ? `${record.custodyLogs.length} immutable ${
            record.custodyLogs.length === 1 ? 'entry' : 'entries'
          }`
        : 'Ready for office receiving logs',
      state: isActive ? (hasCustodyLogs ? 'completed' : 'current') : 'upcoming',
    },
    {
      stage: 5,
      label: 'Public QR Verification',
      description: isActive ? 'Live at public scan URL' : 'Unlocks after signing',
      state: isActive ? 'completed' : 'upcoming',
    },
  ];
}
