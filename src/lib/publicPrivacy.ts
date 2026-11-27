import type {
  CustodyActionStatus,
  DocumentRecord,
  DocumentType,
  PnpkiSignatureMetadata,
  TrackingTrack,
} from '../types/document';

export interface PublicCustodyEvent {
  id: string;
  recipientOffice: string;
  receivingPerson: string;
  receivedAt: string;
  actionStatus: CustodyActionStatus;
  remarks: string;
  loggedByOfficeLabel: string;
  proofImageId?: string;
  correctsLogId?: string;
}

export interface LockedPinProjection {
  isLockedByPin: true;
  isLockedByAgencyAuth?: false;
  trackingId: string;
  status: DocumentRecord['status'];
  supersededById?: string;
  supersededAt?: string;
}

export interface LockedAgencyInternalProjection {
  isLockedByPin: false;
  isLockedByAgencyAuth: true;
  trackingId: string;
  status: DocumentRecord['status'];
  supersededById?: string;
  supersededAt?: string;
}

export interface UnlockedPublicProjection {
  isLockedByPin: false;
  isLockedByAgencyAuth: false;
  trackingId: string;
  trackingTrack: TrackingTrack;
  title: string;
  referenceNumber: string;
  documentType: DocumentType;
  issuingOffice: string;
  designatedSignatory: string;
  payee?: string;
  amount?: string;
  slaHours?: number;
  createdAt: string;
  lockedAt?: string;
  status: DocumentRecord['status'];
  supersededById?: string;
  supersedesId?: string;
  supersededAt?: string;
  signedPdfId?: string;
  signedPdfFileName?: string;
  pnpkiMetadata?: PnpkiSignatureMetadata;
  custodyEvents: PublicCustodyEvent[];
}

export type PublicDocumentProjection =
  | LockedPinProjection
  | LockedAgencyInternalProjection
  | UnlockedPublicProjection;

export function formatPublicUnitLabel(unitTitle?: string): string {
  const cleaned = (unitTitle || '').trim();
  return `Logged by ${cleaned || 'Records Unit'}`;
}

export function projectDocumentForPublicView(
  record: DocumentRecord,
  isUnlocked: boolean,
  unitTitle?: string,
  isAgencyAuthenticated = false
): PublicDocumentProjection {
  if (record.privacyMode === 'AGENCY_INTERNAL' && !isAgencyAuthenticated) {
    return {
      isLockedByPin: false,
      isLockedByAgencyAuth: true,
      trackingId: record.trackingId,
      status: record.status,
      supersededById: record.supersededById,
      supersededAt: record.supersededAt,
    };
  }

  if (
    record.privacyMode === 'PIN_PROTECTED' &&
    !isUnlocked &&
    !isAgencyAuthenticated
  ) {
    return {
      isLockedByPin: true,
      isLockedByAgencyAuth: false,
      trackingId: record.trackingId,
      status: record.status,
      supersededById: record.supersededById,
      supersededAt: record.supersededAt,
    };
  }

  const loggedByOfficeLabel = formatPublicUnitLabel(unitTitle);

  return {
    isLockedByPin: false,
    isLockedByAgencyAuth: false,
    trackingId: record.trackingId,
    trackingTrack: record.trackingTrack ?? 'DIGITAL_PNPKI',
    title: record.title,
    referenceNumber: record.referenceNumber,
    documentType: record.documentType,
    issuingOffice: record.issuingOffice,
    designatedSignatory: record.designatedSignatory,
    payee: record.payee,
    amount: record.amount,
    slaHours: record.slaHours,
    createdAt: record.createdAt,
    lockedAt: record.lockedAt,
    status: record.status,
    supersededById: record.supersededById,
    supersedesId: record.supersedesId,
    supersededAt: record.supersededAt,
    signedPdfId: record.signedPdfId,
    signedPdfFileName: record.signedPdfFileName,
    pnpkiMetadata: record.pnpkiMetadata,
    custodyEvents: record.custodyLogs.map((entry) => ({
      id: entry.id,
      recipientOffice: entry.recipientOffice,
      receivingPerson: entry.receivingPerson,
      receivedAt: entry.receivedAt,
      actionStatus: entry.actionStatus,
      remarks: entry.remarks,
      loggedByOfficeLabel: entry.from_office_name
        ? formatPublicUnitLabel(entry.from_office_name)
        : loggedByOfficeLabel,
      proofImageId: entry.proofImageId,
      correctsLogId: entry.correctsLogId,
    })),
  };
}
