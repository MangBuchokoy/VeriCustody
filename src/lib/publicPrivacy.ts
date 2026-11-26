import type {
  CustodyActionStatus,
  DocumentRecord,
  DocumentType,
  PnpkiSignatureMetadata,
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

export interface LockedPublicProjection {
  isLockedByPin: true;
  trackingId: string;
}

export interface UnlockedPublicProjection {
  isLockedByPin: false;
  trackingId: string;
  title: string;
  referenceNumber: string;
  documentType: DocumentType;
  issuingOffice: string;
  designatedSignatory: string;
  status: DocumentRecord['status'];
  signedPdfId?: string;
  signedPdfFileName?: string;
  pnpkiMetadata?: PnpkiSignatureMetadata;
  custodyEvents: PublicCustodyEvent[];
}

export type PublicDocumentProjection =
  | LockedPublicProjection
  | UnlockedPublicProjection;

export function formatPublicUnitLabel(unitTitle?: string): string {
  const cleaned = (unitTitle || '').trim();
  return `Logged by ${cleaned || 'Records Unit'}`;
}

export function projectDocumentForPublicView(
  record: DocumentRecord,
  isUnlocked: boolean,
  unitTitle?: string
): PublicDocumentProjection {
  if (record.privacyMode === 'PIN_PROTECTED' && !isUnlocked) {
    return {
      isLockedByPin: true,
      trackingId: record.trackingId,
    };
  }

  const loggedByOfficeLabel = formatPublicUnitLabel(unitTitle);

  return {
    isLockedByPin: false,
    trackingId: record.trackingId,
    title: record.title,
    referenceNumber: record.referenceNumber,
    documentType: record.documentType,
    issuingOffice: record.issuingOffice,
    designatedSignatory: record.designatedSignatory,
    status: record.status,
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
      loggedByOfficeLabel,
      proofImageId: entry.proofImageId,
      correctsLogId: entry.correctsLogId,
    })),
  };
}
