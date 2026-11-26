export type DocumentType =
  | 'Memorandum'
  | 'Endorsement'
  | 'Certification'
  | 'Advisory'
  | 'Letter';

export type PrivacyMode = 'PUBLIC' | 'PIN_PROTECTED';

export type LifecycleStatus = 'DRAFT_STAMPED' | 'VERIFIED_ACTIVE';

export type StampPosition = 'bottom-left' | 'bottom-center' | 'bottom-right';

export type StampScope = 'page-1' | 'all-pages';

export type CustodyActionStatus =
  | 'Released'
  | 'Received by Recipient'
  | 'Forwarded'
  | 'Returned for Revision'
  | 'Approved / Completed';

export type UserRole = 'ADMIN' | 'STAFF';

export interface AccessRegistryEntry {
  email: string;
  name: string;
  role: UserRole;
  office: string;
  addedAt: string;
  addedBy: string;
}

export interface AuthUserSession {
  email: string;
  name: string;
  role: UserRole;
  office: string;
  loggedInAt: string;
}

export interface OfficeSettings {
  officeName: string;
  unitTitle: string;
  qrFooterMicroLabel: string;
}

export type AuditActionType =
  | 'USER_LOGIN'
  | 'DOCUMENT_CREATED'
  | 'SIGNED_PDF_UPLOADED'
  | 'CUSTODY_LOGGED'
  | 'CUSTODY_CORRECTION'
  | 'ACCESS_LIST_UPDATED'
  | 'OFFICE_SETTINGS_UPDATED';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorEmail: string;
  actorRole: UserRole;
  actionType: AuditActionType;
  trackingId?: string;
  targetSummary: string;
  details: string;
}

export interface PnpkiSignatureMetadata {
  signatoryCommonName: string;
  issuer: string;
  serialNumber: string;
  signingTimestamp: string;
  sha256Hash: string;
  byteRangeValid: boolean;
  byteRange?: [number, number, number, number];
  isSimulated?: boolean;
}

export interface CustodyLogEntry {
  id: string;
  documentId: string;
  recipientOffice: string;
  receivingPerson: string;
  receivedAt: string;
  actionStatus: CustodyActionStatus;
  remarks: string;
  encodedBy: string;
  loggedByEmail?: string;
  loggedByRole?: UserRole;
  encodedAt: string;
  proofImageId?: string;
  proofImageName?: string;
  correctsLogId?: string;
}

export interface DocumentRecord {
  id: string;
  trackingId: string;
  title: string;
  referenceNumber: string;
  documentType: DocumentType;
  designatedSignatory: string;
  issuingOffice: string;
  privacyMode: PrivacyMode;
  pinCode?: string;
  status: LifecycleStatus;
  stampPosition: StampPosition;
  stampScope: StampScope;
  draftPdfId?: string;
  stampedPdfId?: string;
  signedPdfId?: string;
  signedPdfFileName?: string;
  pnpkiMetadata?: PnpkiSignatureMetadata;
  createdAt: string;
  createdBy: string;
  createdByEmail?: string;
  createdByRole?: UserRole;
  personInCharge?: string;
  lockedAt?: string;
  custodyLogs: CustodyLogEntry[];
}

export interface StaffOfficer {
  id: string;
  name: string;
  role: string;
  office: string;
}

export interface DraftRegistrationInput {
  title: string;
  referenceNumber: string;
  documentType: DocumentType;
  designatedSignatory: string;
  issuingOffice: string;
  personInCharge?: string;
  privacyMode: PrivacyMode;
  stampPosition: StampPosition;
  stampScope: StampScope;
  createdBy: string;
  createdByEmail?: string;
  createdByRole?: UserRole;
}

export interface CustodyEntryInput {
  recipientOffice: string;
  receivingPerson: string;
  receivedAt: string;
  actionStatus: CustodyActionStatus;
  remarks: string;
  encodedBy: string;
  loggedByEmail?: string;
  loggedByRole?: UserRole;
  proofImageId?: string;
  proofImageName?: string;
  correctsLogId?: string;
}
