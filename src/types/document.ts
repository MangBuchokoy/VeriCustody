export type DocumentType =
  | 'Memorandum'
  | 'Endorsement'
  | 'Certification'
  | 'Advisory'
  | 'Letter'
  | 'Obligation Voucher (ObR/ORS)'
  | 'Disbursement Voucher (DV)'
  | 'Purchase Request / Order';

export type TrackingTrack = 'DIGITAL_PNPKI' | 'HARDCOPY_PHYSICAL';

export type PrivacyMode = 'PUBLIC' | 'PIN_PROTECTED' | 'AGENCY_INTERNAL';

export type LifecycleStatus =
  | 'DRAFT_STAMPED'
  | 'VERIFIED_ACTIVE'
  | 'HARDCOPY_ACTIVE'
  | 'SUPERSEDED';

export type StampPosition = 'bottom-left' | 'bottom-center' | 'bottom-right';

export type StampScope = 'page-1' | 'all-pages';

export type CustodyActionStatus =
  | 'Released'
  | 'Received by Recipient'
  | 'Received & Acknowledged'
  | 'Forwarded'
  | 'Returned for Revision'
  | 'Approved / Completed';

export type DeploymentMode = 'SINGLE_OFFICE' | 'WHOLE_AGENCY';

export type UnitType = 'OFFICE' | 'DIVISION' | 'UNIT' | 'SECTION';

export interface AgencyUnit {
  id: string;
  code: string;
  name: string;
  unit_type: UnitType;
  parent_office_id: string | null;
  head_name?: string;
  head_email?: string;
  is_active: boolean;
  updated_at: string;
}

export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'STAFF';

export interface AccessRegistryEntry {
  email: string;
  name: string;
  role: UserRole;
  office: string;
  office_id: string;
  office_code: string;
  office_name: string;
  addedAt: string;
  addedBy: string;
}

export interface AuthUserSession {
  email: string;
  name: string;
  role: UserRole;
  office: string;
  office_id: string;
  office_code: string;
  office_name: string;
  loggedInAt: string;
}

export interface OfficeSettings {
  officeName: string;
  unitTitle: string;
  qrFooterMicroLabel: string;
  agencyTransparencyEnabled?: boolean;
}

export type AuditActionType =
  | 'USER_LOGIN'
  | 'DOCUMENT_CREATED'
  | 'SIGNED_PDF_UPLOADED'
  | 'CUSTODY_LOGGED'
  | 'CUSTODY_CORRECTION'
  | 'RECEIPT_ACKNOWLEDGED'
  | 'DOCUMENT_SUPERSEDED'
  | 'PIN_LOCKOUT_TRIGGERED'
  | 'ACCESS_LIST_UPDATED'
  | 'OFFICE_SETTINGS_UPDATED'
  | 'DEPLOYMENT_MODE_CHANGED'
  | 'AGENCY_UNIT_CREATED'
  | 'AGENCY_UNIT_UPDATED'
  | 'AGENCY_UNIT_DEACTIVATED'
  | 'STAFF_REASSIGNED';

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

export type ScanDeviceType = 'Mobile iOS' | 'Mobile Android' | 'Desktop Browser';

export interface ScanLogEntry {
  id: string;
  tracking_id: string;
  scanned_at: string;
  device_type: ScanDeviceType;
  pin_verified: boolean;
}

export interface PinAttemptEntry {
  count: number;
  locked_until: number | null;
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

export type DispatchMode = 'AGENCY_UNIT' | 'EXTERNAL_HYBRID';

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
  dispatch_mode?: DispatchMode;
  target_office_id?: string | null;
  target_office_code?: string;
  from_office_id?: string | null;
  from_office_name?: string;
}

export interface DocumentRecord {
  id: string;
  trackingId: string;
  trackingTrack?: TrackingTrack;
  title: string;
  referenceNumber: string;
  documentType: DocumentType;
  designatedSignatory: string;
  issuingOffice: string;
  originating_office_id?: string;
  originating_office_code?: string;
  current_office_id?: string | null;
  current_office_name?: string;
  pending_acknowledgment?: boolean;
  pending_target_office_id?: string;
  pending_target_office_code?: string;
  pending_target_office_name?: string;
  payee?: string;
  amount?: string;
  slaHours?: number;
  privacyMode: PrivacyMode;
  pinCode?: string;
  status: LifecycleStatus;
  supersededById?: string;
  supersedesId?: string;
  supersededAt?: string;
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
  office_id?: string;
  office_code?: string;
}

export interface DraftRegistrationInput {
  trackingTrack?: TrackingTrack;
  title: string;
  referenceNumber: string;
  documentType: DocumentType;
  designatedSignatory: string;
  issuingOffice: string;
  originating_office_id?: string;
  originating_office_code?: string;
  payee?: string;
  amount?: string;
  slaHours?: number;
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
  dispatch_mode?: DispatchMode;
  target_office_id?: string | null;
  target_office_code?: string;
  from_office_id?: string | null;
  from_office_name?: string;
}
