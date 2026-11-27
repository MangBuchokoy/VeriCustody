import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSignature,
  Lock,
  Globe,
  ShieldCheck,
  AlertTriangle,
  Upload,
  Plus,
  MessageSquarePlus,
  Image as ImageIcon,
  Eye,
  X,
  Clock,
  Sparkles,
  UserCog,
  Check,
  Loader2,
  FolderKanban,
  GitBranchPlus,
  Activity,
  ChevronDown,
  ChevronUp,
  Shield,
  Building2,
  UserCheck,
} from 'lucide-react';
import {
  flattenUnitTreeForDisplay,
  formatUnitDisplayName,
} from '../lib/agencyDirectory';
import {
  acknowledgeOfficialReceipt,
  canAcknowledgeReceipt,
  dispatchToAgencyUnit,
  dispatchToExternalHybrid,
} from '../lib/custodyRouting';
import { computeDwellStatus } from '../lib/dwellTime';
import { computeDivisionDwellBreakdown } from '../lib/dwellTimeCalculator';
import {
  appendCustodyLog,
  buildVerificationUrl,
  canAddCustodyLog,
  getLifecycleStages,
  lockDocumentAsVerified,
} from '../lib/lifecycle';
import { assignDocumentPersonInCharge } from '../lib/personInCharge';
import {
  buildSimulatedPnpkiMetadata,
  inspectPdfSignature,
  type PdfSignatureInspectionResult,
} from '../lib/pdfSignatureParser';
import { canIssueRevision, getRevisionAncestors } from '../lib/revisions';
import { getScansForTrackingId } from '../lib/scanTelemetry';
import { storageService } from '../services/storageService';
import type {
  AgencyUnit,
  AuthUserSession,
  CustodyActionStatus,
  DeploymentMode,
  DispatchMode,
  DocumentRecord,
  PnpkiSignatureMetadata,
  ScanLogEntry,
  StaffOfficer,
} from '../types/document';
import { QrCodePreview } from './QrCodePreview';
import { QrRoutingSticker } from './QrRoutingSticker';

interface AiAnalysisResult {
  summary: string;
  complianceCheck: string;
  nextRecommendedAction: string;
  draftRoutingNote: string;
}

interface DocumentWorkspaceProps {
  record: DocumentRecord;
  allDocuments?: DocumentRecord[];
  currentUser: AuthUserSession;
  officeName: string;
  deploymentMode?: DeploymentMode;
  agencyUnits?: AgencyUnit[];
  staffOfficers: StaffOfficer[];
  onBack: () => void;
  onRecordUpdated: (updated: DocumentRecord) => void;
  onOpenVerify: (trackingId: string) => void;
  onIssueRevision?: (record: DocumentRecord) => void;
  onSelectDocumentById?: (docId: string) => void;
}

const CUSTODY_STATUSES: CustodyActionStatus[] = [
  'Released',
  'Received by Recipient',
  'Forwarded',
  'Returned for Revision',
  'Approved / Completed',
];

function formatDateTimeLocalDefault(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 16);
}

export function DocumentWorkspace({
  record,
  allDocuments = [],
  currentUser,
  officeName,
  deploymentMode = 'SINGLE_OFFICE',
  agencyUnits = [],
  staffOfficers,
  onBack,
  onRecordUpdated,
  onOpenVerify,
  onIssueRevision,
  onSelectDocumentById,
}: DocumentWorkspaceProps) {
  const isWholeAgency = deploymentMode === 'WHOLE_AGENCY';
  const activeUnits = agencyUnits.filter((u) => u.is_active);
  const flatActiveUnits = flattenUnitTreeForDisplay(agencyUnits, false);
  const stages = getLifecycleStages(record);
  const dwell = computeDwellStatus(record);
  const divisionBreakdown = computeDivisionDwellBreakdown(record, agencyUnits);
  const showAckButton = canAcknowledgeReceipt(record, currentUser);
  const isHardcopy = record.trackingTrack === 'HARDCOPY_PHYSICAL';
  const revisionAncestors = getRevisionAncestors(record, allDocuments);
  const childRevisionDoc = record.supersededById
    ? allDocuments.find(
        (d) => d.trackingId.toUpperCase() === record.supersededById!.toUpperCase()
      )
    : undefined;

  const [scanLogs, setScanLogs] = useState<ScanLogEntry[]>(() =>
    getScansForTrackingId(storageService.listScanLogs(), record.trackingId)
  );
  const [showScanDrawer, setShowScanDrawer] = useState(false);

  // Person in Charge inline edit
  const [isEditingPic, setIsEditingPic] = useState(false);
  const [picValue, setPicValue] = useState(
    record.personInCharge || record.createdBy
  );
  const [picError, setPicError] = useState('');

  // AI Document & Custody Brief
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<AiAnalysisResult | null>(null);
  const [aiError, setAiError] = useState('');

  // Blob URLs for PDF previews
  const [stampedPdfUrl, setStampedPdfUrl] = useState<string | null>(null);
  const [signedPdfUrl, setSignedPdfUrl] = useState<string | null>(null);
  const [showStampedPreview, setShowStampedPreview] = useState(false);

  // Stage 3: PNPKI Signed PDF upload & inspection
  const [uploadedSignedFile, setUploadedSignedFile] = useState<{
    name: string;
    bytes: ArrayBuffer;
  } | null>(null);
  const [inspection, setInspection] =
    useState<PdfSignatureInspectionResult | null>(null);
  const [simulatePnpkiMode, setSimulatePnpkiMode] = useState(false);
  const [simulatedMeta, setSimulatedMeta] =
    useState<PnpkiSignatureMetadata | null>(null);
  const [stage3Error, setStage3Error] = useState('');
  const [isInspecting, setIsInspecting] = useState(false);

  // Stage 4: Append-Only Custody Form
  const [dispatchMode, setDispatchMode] = useState<DispatchMode>(
    isWholeAgency && activeUnits.length > 0 ? 'AGENCY_UNIT' : 'EXTERNAL_HYBRID'
  );
  const [targetUnitId, setTargetUnitId] = useState<string>(
    () =>
      activeUnits.find((u) => u.id !== record.current_office_id)?.id ||
      activeUnits[0]?.id ||
      ''
  );
  const [recipientOffice, setRecipientOffice] = useState('');
  const [receivingPerson, setReceivingPerson] = useState('');
  const [receivedAt, setReceivedAt] = useState(formatDateTimeLocalDefault);
  const [actionStatus, setActionStatus] = useState<CustodyActionStatus>(
    isWholeAgency ? 'Forwarded' : 'Released'
  );
  const [remarks, setRemarks] = useState('');
  const [proofFile, setProofFile] = useState<{
    name: string;
    mimeType: string;
    bytes: ArrayBuffer;
  } | null>(null);
  const [correctsLogId, setCorrectsLogId] = useState<string | undefined>(
    undefined
  );
  const [custodyError, setCustodyError] = useState('');
  const [ackFeedback, setAckFeedback] = useState('');

  // Proof thumbnail viewer modal
  const [modalImage, setModalImage] = useState<{
    url: string;
    caption: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    let currentStamped: string | null = null;
    let currentSigned: string | null = null;

    if (record.stampedPdfId) {
      storageService.getBlobObjectUrl(record.stampedPdfId).then((url) => {
        if (active) {
          currentStamped = url;
          setStampedPdfUrl(url);
        } else if (url) {
          URL.revokeObjectURL(url);
        }
      });
    }
    if (record.signedPdfId) {
      storageService.getBlobObjectUrl(record.signedPdfId).then((url) => {
        if (active) {
          currentSigned = url;
          setSignedPdfUrl(url);
        } else if (url) {
          URL.revokeObjectURL(url);
        }
      });
    }

    return () => {
      active = false;
      if (currentStamped) URL.revokeObjectURL(currentStamped);
      if (currentSigned) URL.revokeObjectURL(currentSigned);
    };
  }, [record.id, record.stampedPdfId, record.signedPdfId]);

  useEffect(() => {
    setPicValue(record.personInCharge || record.createdBy);
    setIsEditingPic(false);
    setPicError('');
    setAiResult(null);
    setAiError('');
    setAckFeedback('');
    setDispatchMode(
      isWholeAgency && activeUnits.length > 0 ? 'AGENCY_UNIT' : 'EXTERNAL_HYBRID'
    );
    setTargetUnitId(
      activeUnits.find((u) => u.id !== record.current_office_id)?.id ||
        activeUnits[0]?.id ||
        ''
    );
    setScanLogs(
      getScansForTrackingId(storageService.listScanLogs(), record.trackingId)
    );
  }, [record.id, record.trackingId, record.personInCharge, record.createdBy, isWholeAgency]);

  // Recompute simulated metadata if user toggles Test Mode
  useEffect(() => {
    let active = true;
    if (simulatePnpkiMode && uploadedSignedFile) {
      buildSimulatedPnpkiMetadata(
        uploadedSignedFile.bytes,
        record.designatedSignatory,
        record.issuingOffice
      ).then((meta) => {
        if (active) setSimulatedMeta(meta);
      });
    } else {
      setSimulatedMeta(null);
    }
    return () => {
      active = false;
    };
  }, [
    simulatePnpkiMode,
    uploadedSignedFile,
    record.designatedSignatory,
    record.issuingOffice,
  ]);

  async function handleSignedPdfSelect(file: File | null) {
    setStage3Error('');
    setInspection(null);
    setSimulatedMeta(null);
    if (!file) {
      setUploadedSignedFile(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setStage3Error('Please upload a .pdf file.');
      return;
    }
    setIsInspecting(true);
    try {
      const buf = await file.arrayBuffer();
      setUploadedSignedFile({ name: file.name, bytes: buf });
      const res = await inspectPdfSignature(buf);
      setInspection(res);
    } catch (err) {
      setStage3Error(
        err instanceof Error ? err.message : 'Unable to inspect PDF file.'
      );
    } finally {
      setIsInspecting(false);
    }
  }

  async function handleConfirmAndLock() {
    setStage3Error('');
    if (!uploadedSignedFile) {
      setStage3Error('Please upload a signed PDF first.');
      return;
    }

    const activeMeta =
      inspection?.signatureParsed && inspection.byteRangeValid && inspection.metadata
        ? inspection.metadata
        : simulatePnpkiMode
        ? simulatedMeta
        : null;

    if (!activeMeta) {
      setStage3Error(
        'Cannot lock document: No valid PKCS#7 /ByteRange signature was detected. Upload a PNPKI-signed PDF or toggle Test Mode to simulate a valid certificate.'
      );
      return;
    }

    const signedBlobId = `${record.id}-signed`;
    await storageService.saveBlob(
      signedBlobId,
      uploadedSignedFile.bytes,
      'application/pdf',
      uploadedSignedFile.name
    );

    const updated = lockDocumentAsVerified(
      record,
      signedBlobId,
      uploadedSignedFile.name,
      activeMeta
    );
    storageService.saveDocument(updated);
    storageService.appendAuditLog({
      actorEmail: currentUser.email,
      actorRole: currentUser.role,
      actionType: 'SIGNED_PDF_UPLOADED',
      trackingId: record.trackingId,
      targetSummary: uploadedSignedFile.name,
      details: `${activeMeta.isSimulated ? 'Simulated' : 'Verified'} PKCS#7 signature by ${activeMeta.signatoryCommonName} and locked document.`,
    });
    onRecordUpdated(updated);
    setUploadedSignedFile(null);
    setInspection(null);
    setSimulatePnpkiMode(false);
  }

  async function handleDownloadBlob(blobId: string | undefined, fallbackName: string) {
    if (!blobId) return;
    const stored = await storageService.getBlob(blobId);
    if (!stored) return;
    const blob = new Blob([stored.data], { type: stored.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = stored.fileName || fallbackName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleProofFileSelect(file: File | null) {
    if (!file) {
      setProofFile(null);
      return;
    }
    const bytes = await file.arrayBuffer();
    setProofFile({
      name: file.name,
      mimeType: file.type || 'image/png',
      bytes,
    });
  }

  async function handleAcknowledgeOfficialReceipt() {
    setCustodyError('');
    setAckFeedback('');
    try {
      const updated = acknowledgeOfficialReceipt(record, currentUser);
      storageService.saveDocument(updated);
      storageService.appendAuditLog({
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        actionType: 'RECEIPT_ACKNOWLEDGED',
        trackingId: record.trackingId,
        targetSummary: `${currentUser.office_code} — ${currentUser.office_name}`,
        details: `Official digital receipt acknowledged by ${currentUser.name} (${currentUser.office_code}).`,
      });
      onRecordUpdated(updated);
      setAckFeedback(
        `Digital receipt acknowledged for ${currentUser.office_code} — ${currentUser.office_name}.`
      );
    } catch (err) {
      setCustodyError(
        err instanceof Error ? err.message : 'Unable to acknowledge receipt.'
      );
    }
  }

  async function handleAddCustodySubmit(e: FormEvent) {
    e.preventDefault();
    setCustodyError('');
    const useAgencyUnit =
      isWholeAgency &&
      dispatchMode === 'AGENCY_UNIT' &&
      !correctsLogId &&
      activeUnits.length > 0;

    const chosenTargetUnit = useAgencyUnit
      ? activeUnits.find((u) => u.id === targetUnitId)
      : undefined;

    if (useAgencyUnit && !chosenTargetUnit) {
      setCustodyError('Please select an active destination agency division.');
      return;
    }

    if (!useAgencyUnit && (!recipientOffice.trim() || !receivingPerson.trim())) {
      setCustodyError(
        'Recipient Office / Division and Name of Receiving Person are required.'
      );
      return;
    }

    try {
      let proofImageId: string | undefined;
      let proofImageName: string | undefined;
      if (proofFile) {
        proofImageId = `${record.id}-proof-${Date.now().toString(36)}`;
        await storageService.saveBlob(
          proofImageId,
          proofFile.bytes,
          proofFile.mimeType,
          proofFile.name
        );
        proofImageName = proofFile.name;
      }

      const isoTimestamp = receivedAt
        ? new Date(receivedAt).toISOString()
        : new Date().toISOString();

      const fromUnit =
        agencyUnits.find((u) => u.id === currentUser.office_id) ?? null;

      let updated: DocumentRecord;
      let summaryOffice = recipientOffice.trim();
      let summaryPerson = receivingPerson.trim();

      if (useAgencyUnit && chosenTargetUnit) {
        summaryOffice = `${chosenTargetUnit.code} — ${chosenTargetUnit.name}`;
        summaryPerson =
          receivingPerson.trim() ||
          chosenTargetUnit.head_name ||
          `${chosenTargetUnit.code} Receiving Desk`;
        updated = dispatchToAgencyUnit(
          record,
          chosenTargetUnit,
          {
            receivingPerson: summaryPerson,
            receivedAt: isoTimestamp,
            actionStatus,
            remarks: remarks.trim(),
            encodedBy: currentUser.name,
            loggedByEmail: currentUser.email,
            loggedByRole: currentUser.role,
            proofImageId,
            proofImageName,
          },
          fromUnit
        );
      } else if (isWholeAgency) {
        updated = dispatchToExternalHybrid(
          record,
          {
            recipientOffice: recipientOffice.trim(),
            receivingPerson: receivingPerson.trim(),
            receivedAt: isoTimestamp,
            actionStatus,
            remarks: remarks.trim(),
            encodedBy: currentUser.name,
            loggedByEmail: currentUser.email,
            loggedByRole: currentUser.role,
            proofImageId,
            proofImageName,
            correctsLogId,
          },
          fromUnit
        );
      } else {
        updated = appendCustodyLog(record, {
          recipientOffice: recipientOffice.trim(),
          receivingPerson: receivingPerson.trim(),
          receivedAt: isoTimestamp,
          actionStatus,
          remarks: remarks.trim(),
          encodedBy: currentUser.name,
          loggedByEmail: currentUser.email,
          loggedByRole: currentUser.role,
          proofImageId,
          proofImageName,
          correctsLogId,
        });
      }

      storageService.saveDocument(updated);
      storageService.appendAuditLog({
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        actionType: correctsLogId ? 'CUSTODY_CORRECTION' : 'CUSTODY_LOGGED',
        trackingId: record.trackingId,
        targetSummary: summaryOffice,
        details: correctsLogId
          ? `Appended correction note referencing ${correctsLogId}: ${
              remarks.trim() || actionStatus
            }`
          : useAgencyUnit
          ? `Routed to ${summaryOffice} (${actionStatus}${
              updated.pending_acknowledgment ? ' · Pending Digital Ack' : ''
            }).`
          : `Recorded ${actionStatus} by ${summaryPerson}.`,
      });
      onRecordUpdated(updated);

      // Reset form
      setRecipientOffice('');
      setReceivingPerson('');
      setReceivedAt(formatDateTimeLocalDefault());
      setActionStatus(isWholeAgency ? 'Forwarded' : 'Received by Recipient');
      setRemarks('');
      setProofFile(null);
      setCorrectsLogId(undefined);
    } catch (err) {
      setCustodyError(
        err instanceof Error ? err.message : 'Failed to append custody log.'
      );
    }
  }

  async function handleViewProofImage(blobId: string, caption: string) {
    const url = await storageService.getBlobObjectUrl(blobId);
    if (url) {
      setModalImage({ url, caption });
    }
  }

  function closeModalImage() {
    if (modalImage?.url) {
      URL.revokeObjectURL(modalImage.url);
    }
    setModalImage(null);
  }

  function handleSavePersonInCharge(e: FormEvent) {
    e.preventDefault();
    setPicError('');
    try {
      const updated = assignDocumentPersonInCharge(record, picValue);
      storageService.saveDocument(updated);
      onRecordUpdated(updated);
      setIsEditingPic(false);
    } catch (err) {
      setPicError(
        err instanceof Error ? err.message : 'Unable to update person in charge.'
      );
    }
  }

  async function handleRunAiBrief(e?: FormEvent) {
    if (e) e.preventDefault();
    setAiLoading(true);
    setAiError('');
    try {
      const res = await fetch('/api/ai/analyze-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackingId: record.trackingId,
          title: record.title,
          referenceNumber: record.referenceNumber,
          documentType: record.documentType,
          designatedSignatory: record.designatedSignatory,
          issuingOffice: record.issuingOffice,
          privacyMode: record.privacyMode,
          personInCharge: record.personInCharge || record.createdBy,
          status: record.status,
          custodyLogs: record.custodyLogs,
          question: aiQuestion.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'AI service returned an error.');
      }
      setAiResult(data as AiAnalysisResult);
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Failed to connect to AI service.'
      );
    } finally {
      setAiLoading(false);
    }
  }

  const verifyUrl = buildVerificationUrl(
    record.trackingId,
    typeof window !== 'undefined'
      ? window.location.origin + window.location.pathname
      : ''
  );

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Title Header */}
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
        <div className="space-y-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Document Registry</span>
          </button>

          <h1 className="text-2xl font-bold text-slate-900 tracking-tight text-balance">
            {record.title}
          </h1>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {record.trackingId}
            </span>
            <span aria-hidden="true">·</span>
            <span>{record.documentType}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{record.referenceNumber}</span>
            <span aria-hidden="true">·</span>
            <span>Signatory: {record.designatedSignatory}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
              <span>Person in Charge: {record.personInCharge || record.createdBy}</span>
              {!isEditingPic && (
                <button
                  type="button"
                  onClick={() => setIsEditingPic(true)}
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-950 underline underline-offset-2 cursor-pointer"
                >
                  <UserCog className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Modify</span>
                </button>
              )}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-600">
              Created by{' '}
              <span className="font-mono text-slate-800">
                {record.createdByEmail || record.createdBy}
              </span>
              {record.createdByRole ? ` (${record.createdByRole})` : ''}
            </span>
            <span aria-hidden="true">·</span>
            {record.privacyMode === 'PIN_PROTECTED' ? (
              <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>PIN Protected (PIN: <span className="font-mono tabular-nums">{record.pinCode}</span>)</span>
              </span>
            ) : record.privacyMode === 'AGENCY_INTERNAL' ? (
              <span className="inline-flex items-center gap-1 font-semibold text-indigo-800">
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Agency Internal</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-medium text-emerald-800">
                <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Public Access</span>
              </span>
            )}
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setShowScanDrawer((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold transition-colors cursor-pointer"
            >
              <Activity className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              <span>
                {scanLogs.length} External {scanLogs.length === 1 ? 'Scan' : 'Scans'}
              </span>
              {showScanDrawer ? (
                <ChevronUp className="w-3 h-3" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3 h-3" aria-hidden="true" />
              )}
            </button>
          </div>

          {showScanDrawer && (
            <div className="mt-2 p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5 max-w-2xl">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">
                  Scan Activity — External QR Verification Telemetry
                </span>
                <span className="text-[11px] text-slate-500">
                  Excludes internal logged-in staff scans
                </span>
              </div>
              {scanLogs.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No external public QR scans recorded for {record.trackingId} yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-44 overflow-y-auto text-xs">
                  {scanLogs.map((scan) => (
                    <li
                      key={scan.id}
                      className="py-1.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-800">
                          {scan.device_type}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            scan.pin_verified
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {scan.pin_verified ? 'Verified View' : 'PIN Unverified'}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {new Date(scan.scanned_at).toLocaleString('en-PH')}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {isEditingPic && (
            <form
              onSubmit={handleSavePersonInCharge}
              className="mt-2 p-3 rounded-lg bg-white border border-slate-200 flex flex-wrap items-center gap-2.5 max-w-2xl"
            >
              <label
                htmlFor="workspace-pic-input"
                className="text-xs font-semibold text-slate-700 whitespace-nowrap"
              >
                Assign Person in Charge:
              </label>
              <input
                id="workspace-pic-input"
                type="text"
                list="staff-directory-options"
                value={picValue}
                onChange={(e) => setPicValue(e.target.value)}
                className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <datalist id="staff-directory-options">
                {staffOfficers.map((officer) => (
                  <option key={officer.id} value={officer.name}>
                    {officer.role} · {officer.office}
                  </option>
                ))}
              </datalist>
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsEditingPic(false);
                  setPicValue(record.personInCharge || record.createdBy);
                  setPicError('');
                }}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
              {picError && (
                <div role="alert" className="w-full text-xs text-rose-700">
                  {picError}
                </div>
              )}
            </form>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {canIssueRevision(record) && onIssueRevision && (
            <button
              type="button"
              onClick={() => onIssueRevision(record)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 hover:bg-amber-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <GitBranchPlus className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
              <span>Issue Revised Version</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenVerify(record.trackingId)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open Public Scan View</span>
          </button>
        </div>
      </div>

      {/* Superseded / Revision Lineage Banner */}
      {record.status === 'SUPERSEDED' && record.supersededById && (
        <section
          role="alert"
          className="rounded-xl px-4 py-3.5 border border-amber-300 bg-amber-50 text-amber-950 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
            <div>
              <strong>SUPERSEDED RECORD:</strong> This document was superseded by{' '}
              <span className="font-mono font-bold">{record.supersededById}</span>
              {record.supersededAt
                ? ` on ${new Date(record.supersededAt).toLocaleString('en-PH')}`
                : ''}
              . No further custody logs may be appended here.
            </div>
          </div>
          {childRevisionDoc && onSelectDocumentById && (
            <button
              type="button"
              onClick={() => onSelectDocumentById(childRevisionDoc.id)}
              className="px-3 py-1.5 font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg whitespace-nowrap cursor-pointer"
            >
              Open Active Revision ({childRevisionDoc.trackingId})
            </button>
          )}
        </section>
      )}

      {revisionAncestors.length > 0 && (
        <div className="rounded-lg px-4 py-2.5 bg-slate-100 border border-slate-200 text-xs text-slate-700 flex flex-wrap items-center gap-2">
          <GitBranchPlus className="w-3.5 h-3.5 text-slate-600 shrink-0" aria-hidden="true" />
          <span className="font-semibold">Revision History:</span>
          {revisionAncestors.map((anc) => (
            <button
              key={anc.id}
              type="button"
              onClick={() => onSelectDocumentById?.(anc.id)}
              className="font-mono font-semibold text-slate-900 underline underline-offset-2 hover:text-emerald-700 cursor-pointer"
            >
              {anc.trackingId} (Superseded)
            </button>
          ))}
        </div>
      )}

      {/* Dwell-Time Aging & R.A. 11032 SLA Banner */}
      <section
        aria-label="Current Location and Turnaround Status"
        className={`rounded-xl px-4 py-3 border flex flex-wrap items-center justify-between gap-3 text-xs ${
          dwell.isOverdue
            ? 'bg-rose-50 border-rose-200 text-rose-950'
            : dwell.isWarning
            ? 'bg-amber-50 border-amber-200 text-amber-950'
            : dwell.isCompleted
            ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
            : 'bg-slate-100 border-slate-200 text-slate-800'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {dwell.isOverdue ? (
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" aria-hidden="true" />
          ) : dwell.isCompleted ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          ) : (
            <Clock className="w-4 h-4 text-slate-600 shrink-0" aria-hidden="true" />
          )}
          <div>
            <span className="font-bold">
              {record.status === 'SUPERSEDED'
                ? 'SUPERSEDED ARCHIVE: '
                : dwell.isOverdue
                ? 'OVERDUE BOTTLENECK (R.A. 11032): '
                : dwell.isWarning
                ? 'APPROACHING SLA THRESHOLD: '
                : dwell.isCompleted
                ? 'ROUTING COMPLETED: '
                : 'CURRENT LOCATION: '}
            </span>
            <span className="font-semibold">{dwell.summaryLabel}</span>
            {record.payee && (
              <span className="text-slate-700 ml-2">
                · Payee: <strong>{record.payee}</strong>
                {record.amount ? ` (${record.amount})` : ''}
              </span>
            )}
          </div>
        </div>
        <span className="font-mono text-[11px] font-semibold whitespace-nowrap">
          SLA Target: {dwell.slaHours}h ({Math.round(dwell.slaHours / 24)}d)
        </span>
      </section>

      {/* Two-Way Digital Receipt Acknowledgment Banner */}
      {(showAckButton || ackFeedback) && (
        <section
          role="region"
          aria-label="Digital Receipt Acknowledgment"
          className="rounded-xl px-4 py-3.5 border border-amber-300 bg-amber-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
        >
          {ackFeedback ? (
            <div className="flex items-center gap-2 font-semibold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>{ackFeedback}</span>
            </div>
          ) : (
            <>
              <div className="flex items-start gap-2.5 text-amber-950">
                <UserCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <strong>Awaiting Official Receipt Acknowledgment ({currentUser.office_code}):</strong>{' '}
                  This document was routed to <strong>{record.pending_target_office_name || currentUser.office_name}</strong>. Stamp official receipt to attribute custody to your unit.
                </div>
              </div>
              <button
                type="button"
                onClick={handleAcknowledgeOfficialReceipt}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Acknowledge Official Receipt</span>
              </button>
            </>
          )}
        </section>
      )}

      {/* Division Turnaround / Dwell Time Summary Strip */}
      {divisionBreakdown.length > 0 && (
        <section
          aria-label="Division Turnaround and Dwell Time"
          className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-900 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
              <span>Division Turnaround / Dwell Time</span>
            </span>
            <span className="text-[11px] text-slate-500">
              Highlights division holds exceeding 48h
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {divisionBreakdown.map((seg, idx) => (
              <div key={`${seg.unitCode}-${idx}`} className="flex items-center gap-2">
                {idx > 0 && (
                  <span className="text-slate-300 font-mono text-xs" aria-hidden="true">
                    →
                  </span>
                )}
                <div
                  className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 ${
                    seg.isOver48h
                      ? 'bg-rose-50 border-rose-200 text-rose-900'
                      : seg.isPendingAck
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : seg.isCurrentHold
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                >
                  <span className="font-mono font-bold">{seg.unitCode}</span>
                  <span className="opacity-75 truncate max-w-[160px]">
                    {seg.displayName}
                  </span>
                  <span className="font-mono font-bold tabular-nums">
                    {seg.formattedDuration}
                  </span>
                  {seg.isPendingAck && (
                    <span className="text-[10px] font-bold uppercase tracking-wide">
                      (Pending Ack)
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5-Stage Lifecycle Stepper */}
      <section
        aria-label="5-Stage Document Lifecycle"
        className="bg-white border border-slate-200 rounded-xl p-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {stages.map((st) => (
            <div
              key={st.stage}
              className={`flex items-start gap-3 p-3 rounded-lg border ${
                st.state === 'completed'
                  ? 'border-emerald-200 bg-emerald-50/40'
                  : st.state === 'current'
                  ? 'border-slate-900 bg-slate-50'
                  : 'border-slate-200 bg-white opacity-70'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 tabular-nums ${
                  st.state === 'completed'
                    ? 'bg-emerald-700 text-white'
                    : st.state === 'current'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {st.stage}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900">
                  {st.label}
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                  {st.description}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Main Two-Column Operational Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Stage 2 (QR Stamp or Sticker) + Stage 3 (PNPKI or Hardcopy Track) */}
        <div className="lg:col-span-5 space-y-6">
          {isHardcopy ? (
            <>
              <QrRoutingSticker
                record={record}
                officeName={officeName}
                onOpenVerify={onOpenVerify}
              />

              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <FolderKanban className="w-4 h-4 text-indigo-700" aria-hidden="true" />
                    <span>Stage 3: Hardcopy Track Active</span>
                  </h2>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-800">
                    <CheckCircle2 className="w-4 h-4 text-indigo-700" aria-hidden="true" />
                    <span>.p12 Skipped</span>
                  </span>
                </div>

                <div className="p-3.5 rounded-lg bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-950 leading-relaxed">
                  Physical voucher tracking is enabled. Mandatory PNPKI <span className="font-mono">.p12</span> signature verification is bypassed so units can immediately record physical folder handoffs in Stage 4.
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                  <div>
                    <dt className="text-slate-500">Payee / Claimant</dt>
                    <dd className="font-semibold text-slate-900 mt-0.5">
                      {record.payee || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Amount</dt>
                    <dd className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
                      {record.amount || '—'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500">Certifying Officer / Signatory</dt>
                    <dd className="font-medium text-slate-800 mt-0.5">
                      {record.designatedSignatory}
                    </dd>
                  </div>
                </dl>
              </section>
            </>
          ) : (
            <>
              {/* Stage 2: QR Footer Stamped PDF */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900">
                    Stage 2: QR-Stamped Draft PDF
                  </h2>
                  <span className="text-xs font-medium text-emerald-800">
                    Stamped Ready
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-start gap-4">
                  <QrCodePreview
                    trackingId={record.trackingId}
                    size={120}
                    onOpenVerify={onOpenVerify}
                    showCaption={false}
                  />
                  <div className="space-y-2 text-xs text-slate-600 min-w-0 flex-1">
                    <div>
                      <span className="text-slate-500 block">Tracking ID</span>
                      <button
                        type="button"
                        onClick={() => onOpenVerify(record.trackingId)}
                        className="font-mono font-bold text-sm text-slate-900 hover:underline cursor-pointer tabular-nums"
                      >
                        {record.trackingId}
                      </button>
                    </div>
                    {record.privacyMode === 'PIN_PROTECTED' && record.pinCode && (
                      <div>
                        <span className="text-slate-500 block">Verification PIN</span>
                        <span className="font-mono font-bold text-sm text-amber-800 tabular-nums">
                          {record.pinCode}
                        </span>
                      </div>
                    )}
                    <div>
                      <span className="text-slate-500 block">Stamp Placement</span>
                      <span className="text-slate-800 font-medium capitalize">
                        {record.stampPosition.replace('-', ' ')} ·{' '}
                        {record.stampScope === 'page-1' ? 'Page 1 only' : 'All pages'}
                      </span>
                    </div>
                    <div className="truncate text-[11px] font-mono text-slate-500" title={verifyUrl}>
                      {verifyUrl}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadBlob(
                        record.stampedPdfId,
                        `${record.trackingId}-QR-Stamped.pdf`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Download QR-Stamped PDF</span>
                  </button>
                  {stampedPdfUrl && (
                    <button
                      type="button"
                      onClick={() => setShowStampedPreview((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{showStampedPreview ? 'Hide Preview' : 'Preview Stamped PDF'}</span>
                    </button>
                  )}
                </div>

                {showStampedPreview && stampedPdfUrl && (
                  <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-100 h-80">
                    <iframe
                      title={`Stamped PDF preview for ${record.trackingId}`}
                      src={stampedPdfUrl}
                      className="w-full h-full"
                    />
                  </div>
                )}
              </section>

              {/* Stage 3: PNPKI Signed PDF Upload & Cryptographic Inspection */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900">
                    Stage 3: PNPKI Signature & Lock
                  </h2>
                  {record.status === 'VERIFIED_ACTIVE' ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800">
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                      <span>Verified & Locked</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Awaiting Signed PDF</span>
                    </span>
                  )}
                </div>

            {record.status === 'VERIFIED_ACTIVE' && record.pnpkiMetadata ? (
              <div className="space-y-4">
                <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>PNPKI Digital Signature Verified (Read-Only)</span>
                  </div>
                  <p className="text-xs text-emerald-800 leading-relaxed">
                    Signed PDF is cryptographically locked under R.A. 8792. External recipients can inspect the native signature offline.
                  </p>
                </div>

                <dl className="grid grid-cols-1 gap-3 text-xs">
                  <div>
                    <dt className="text-slate-500">Signatory Common Name</dt>
                    <dd className="font-semibold text-slate-900 mt-0.5">
                      {record.pnpkiMetadata.signatoryCommonName}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Certificate Issuer / GovCA</dt>
                    <dd className="font-medium text-slate-800 mt-0.5">
                      {record.pnpkiMetadata.issuer}
                    </dd>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <dt className="text-slate-500">Serial Number</dt>
                      <dd className="font-mono text-slate-900 mt-0.5 tabular-nums">
                        {record.pnpkiMetadata.serialNumber}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Signing Timestamp</dt>
                      <dd className="font-mono text-slate-900 mt-0.5 tabular-nums">
                        {new Date(record.pnpkiMetadata.signingTimestamp).toLocaleString('en-PH')}
                      </dd>
                    </div>
                  </div>
                  <div>
                    <dt className="text-slate-500">SHA-256 File Integrity Hash</dt>
                    <dd className="font-mono text-[11px] text-slate-800 break-all mt-0.5 bg-slate-50 p-2 rounded border border-slate-200">
                      {record.pnpkiMetadata.sha256Hash}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadBlob(
                        record.signedPdfId,
                        record.signedPdfFileName || `${record.trackingId}-Signed.pdf`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-900 bg-emerald-100 hover:bg-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Download Signed PDF</span>
                  </button>
                  {signedPdfUrl && (
                    <a
                      href={signedPdfUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Open Signed Blob</span>
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Download the QR-stamped draft above, apply your DICT PNPKI <span className="font-mono">.p12</span> signature in Adobe Acrobat Reader or Foxit, then upload the signed PDF here for <span className="font-mono">/ByteRange</span> & PKCS#7 inspection.
                </p>

                {stage3Error && (
                  <div
                    role="alert"
                    className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
                  >
                    {stage3Error}
                  </div>
                )}

                <label
                  htmlFor="signed-pdf-upload"
                  className="flex items-center justify-between gap-3 px-4 py-3.5 border border-dashed border-slate-300 hover:border-slate-500 rounded-lg bg-slate-50 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Upload className="w-5 h-5 text-slate-500 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {uploadedSignedFile
                          ? uploadedSignedFile.name
                          : 'Upload PNPKI-Signed PDF'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {isInspecting
                          ? 'Inspecting /ByteRange and PKCS#7 certificate...'
                          : 'Inspects X.509 certificate & SHA-256 digest locally'}
                      </div>
                    </div>
                  </div>
                  <span className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md whitespace-nowrap shrink-0">
                    Select PDF
                  </span>
                  <input
                    id="signed-pdf-upload"
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    onChange={(e) =>
                      handleSignedPdfSelect(e.target.files?.[0] ?? null)
                    }
                  />
                </label>

                {/* Inspection Output */}
                {inspection && (
                  <div className="space-y-3">
                    {inspection.signatureParsed && inspection.byteRangeValid && inspection.metadata ? (
                      <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 space-y-2 text-xs">
                        <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                          <span>Valid PKCS#7 Signature Detected</span>
                        </div>
                        <div className="text-emerald-900">
                          Signatory: <strong>{inspection.metadata.signatoryCommonName}</strong>
                        </div>
                        <div className="text-emerald-800">
                          Issuer: {inspection.metadata.issuer}
                        </div>
                        <div className="font-mono text-[11px] text-emerald-800 break-all">
                          SHA-256: {inspection.sha256Hash}
                        </div>
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 space-y-2 text-xs text-amber-900">
                        <div className="font-bold flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                          <span>No Cryptographic Signature Detected</span>
                        </div>
                        <p className="leading-relaxed">
                          {inspection.warning}
                        </p>
                        <div className="font-mono text-[11px] text-amber-800 break-all">
                          SHA-256: {inspection.sha256Hash}
                        </div>
                      </div>
                    )}

                    {/* Test Mode Toggle */}
                    {(!inspection.signatureParsed || !inspection.byteRangeValid) && (
                      <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={simulatePnpkiMode}
                          onChange={(e) => setSimulatePnpkiMode(e.target.checked)}
                          className="mt-0.5 w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                        />
                        <div className="text-xs">
                          <div className="font-semibold text-slate-900">
                            Test Mode: Simulate Valid PNPKI Certificate
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            For UI demonstration when testing without an external DICT .p12 token. Uses the real SHA-256 hash of your uploaded PDF.
                          </div>
                        </div>
                      </label>
                    )}

                    {simulatePnpkiMode && simulatedMeta && (
                      <div className="p-3 rounded-lg bg-slate-900 text-slate-100 text-xs space-y-1">
                        <div className="font-semibold text-emerald-400">
                          Simulated GovCA Certificate Ready
                        </div>
                        <div>CN: {simulatedMeta.signatoryCommonName}</div>
                        <div className="font-mono text-[11px] text-slate-300">
                          Serial: {simulatedMeta.serialNumber}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleConfirmAndLock}
                      disabled={
                        !(
                          (inspection.signatureParsed &&
                            inspection.byteRangeValid) ||
                          simulatePnpkiMode
                        )
                      }
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer"
                    >
                      <FileSignature className="w-4 h-4" aria-hidden="true" />
                      <span>Verify & Lock as Active Document</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
            </>
          )}
        </div>

        {/* Right Column: AI Assistant & Stage 4 Append-Only Chain-of-Custody */}
        <div className="lg:col-span-7 space-y-6">
          {/* AI Document & Custody Brief */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-slate-700" aria-hidden="true" />
                  <span>AI Document & Custody Brief</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  R.A. 8792 & R.A. 10173 compliance review, routing guidance, and custody note drafting
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleRunAiBrief()}
                disabled={aiLoading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {aiLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{aiLoading ? 'Analyzing...' : 'Generate AI Brief'}</span>
              </button>
            </div>

            <form onSubmit={handleRunAiBrief} className="flex flex-col sm:flex-row gap-2">
              <label htmlFor="ai-question-input" className="sr-only">
                Ask AI about this document or custody trail
              </label>
              <input
                id="ai-question-input"
                type="text"
                value={aiQuestion}
                onChange={(e) => setAiQuestion(e.target.value)}
                placeholder="Ask a question or request a transmittal note (e.g., Draft DBM forwarding remark)..."
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <button
                type="submit"
                disabled={aiLoading}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Ask AI
              </button>
            </form>

            {aiError && (
              <div
                role="alert"
                className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
              >
                {aiError}
              </div>
            )}

            {aiResult && (
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-900">Executive Summary</div>
                  <p className="text-slate-700 mt-0.5 leading-relaxed">{aiResult.summary}</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                  <div>
                    <div className="font-semibold text-slate-900">Compliance Check</div>
                    <p className="text-slate-700 mt-0.5 leading-relaxed">{aiResult.complianceCheck}</p>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900">Recommended Next Action</div>
                    <p className="text-slate-700 mt-0.5 leading-relaxed">{aiResult.nextRecommendedAction}</p>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">Draft Routing / Custody Remark</div>
                    <p className="text-slate-700 mt-0.5 italic">“{aiResult.draftRoutingNote}”</p>
                  </div>
                  {canAddCustodyLog(record) && (
                    <button
                      type="button"
                      onClick={() => {
                        setRemarks(aiResult.draftRoutingNote);
                        document.getElementById('custody-remarks')?.focus();
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Use as Remarks
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Custody Encoding Form */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Stage 4: Encode Chain-of-Custody Handoff
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Append-only ledger · Past custody logs are immutable and cannot be edited or deleted
                </p>
              </div>
              {correctsLogId && (
                <button
                  type="button"
                  onClick={() => setCorrectsLogId(undefined)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-md cursor-pointer"
                >
                  <span>Correcting {correctsLogId}</span>
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {!canAddCustodyLog(record) ? (
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                Complete Stage 3 (Verify & Lock Signed PDF) before encoding physical or email receiving logs.
              </div>
            ) : (
              <form onSubmit={handleAddCustodySubmit} className="space-y-4">
                {custodyError && (
                  <div
                    role="alert"
                    className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
                  >
                    {custodyError}
                  </div>
                )}

                {isWholeAgency && !correctsLogId && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                    <span className="block text-xs font-semibold text-slate-800">
                      Target Unit Routing Mode
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setDispatchMode('AGENCY_UNIT')}
                        className={`p-2.5 rounded-lg border text-left text-xs cursor-pointer transition-colors ${
                          dispatchMode === 'AGENCY_UNIT'
                            ? 'border-slate-900 bg-white font-semibold text-slate-900 shadow-2xs'
                            : 'border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <div>Registered Agency Division</div>
                        <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                          Requires two-way digital receipt acknowledgment
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDispatchMode('EXTERNAL_HYBRID')}
                        className={`p-2.5 rounded-lg border text-left text-xs cursor-pointer transition-colors ${
                          dispatchMode === 'EXTERNAL_HYBRID'
                            ? 'border-slate-900 bg-white font-semibold text-slate-900 shadow-2xs'
                            : 'border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <div>External / Un-onboarded Office (Hybrid)</div>
                        <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                          Free-text recipient + logbook photo proof
                        </div>
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {isWholeAgency &&
                  dispatchMode === 'AGENCY_UNIT' &&
                  !correctsLogId &&
                  flatActiveUnits.length > 0 ? (
                    <div>
                      <label
                        htmlFor="custody-target-unit"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Destination Agency Division <span className="text-rose-600">*</span>
                      </label>
                      <select
                        id="custody-target-unit"
                        value={targetUnitId}
                        onChange={(e) => setTargetUnitId(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                      >
                        {flatActiveUnits.map(({ unit, depth }) => (
                          <option key={unit.id} value={unit.id}>
                            {'\u00A0\u00A0'.repeat(depth * 2)}
                            {unit.code} — {unit.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor="custody-office"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Recipient Office / Division <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="custody-office"
                        type="text"
                        value={recipientOffice}
                        onChange={(e) => setRecipientOffice(e.target.value)}
                        placeholder="e.g., DBM Regional Office III / External"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                      />
                    </div>
                  )}
                  <div>
                    <label
                      htmlFor="custody-person"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Name of Receiving Person{' '}
                      {!(
                        isWholeAgency &&
                        dispatchMode === 'AGENCY_UNIT' &&
                        !correctsLogId
                      ) && <span className="text-rose-600">*</span>}
                    </label>
                    <input
                      id="custody-person"
                      type="text"
                      value={receivingPerson}
                      onChange={(e) => setReceivingPerson(e.target.value)}
                      placeholder={
                        isWholeAgency &&
                        dispatchMode === 'AGENCY_UNIT' &&
                        !correctsLogId
                          ? 'Optional (defaults to Division Head / Desk)'
                          : 'e.g., Juan M. Dela Cruz'
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="custody-datetime"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Date &amp; Time Received
                    </label>
                    <input
                      id="custody-datetime"
                      type="datetime-local"
                      value={receivedAt}
                      onChange={(e) => setReceivedAt(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="custody-status"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Action Status
                    </label>
                    <select
                      id="custody-status"
                      value={actionStatus}
                      onChange={(e) =>
                        setActionStatus(e.target.value as CustodyActionStatus)
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                    >
                      {CUSTODY_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="custody-remarks"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Remarks
                  </label>
                  <textarea
                    id="custody-remarks"
                    rows={2}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder={
                      correctsLogId
                        ? `Clarification / correction referencing ${correctsLogId}...`
                        : 'e.g., Received stamped hardcopy via courier transmittal'
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <label
                    htmlFor="custody-proof-upload"
                    className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer transition-colors"
                  >
                    <ImageIcon className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                    <span className={proofFile ? 'truncate max-w-[220px]' : 'whitespace-nowrap'}>
                      {proofFile
                        ? `Proof: ${proofFile.name}`
                        : 'Attach Logbook / Receiving Stamp Photo'}
                    </span>
                    <input
                      id="custody-proof-upload"
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) =>
                        handleProofFileSelect(e.target.files?.[0] ?? null)
                      }
                    />
                  </label>

                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {correctsLogId ? 'Append Correction Note' : 'Append Custody Entry'}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Immutable Timeline */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Immutable Custody Ledger ({record.custodyLogs.length})
              </h2>
              <span className="text-xs text-slate-500">
                Chronological Append-Only Record
              </span>
            </div>

            {record.custodyLogs.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
                No custody handoff entries recorded yet.
              </div>
            ) : (
              <ol className="space-y-4">
                {record.custodyLogs.map((entry, idx) => (
                  <li
                    key={entry.id}
                    className="relative pl-6 pb-4 border-b border-slate-100 last:border-b-0 last:pb-0"
                  >
                    <span
                      className="absolute left-0 top-1.5 w-2.5 h-2.5 rounded-full bg-slate-900"
                      aria-hidden="true"
                    />
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-slate-900">
                            {entry.actionStatus}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            #{idx + 1} · {entry.id}
                          </span>
                          {entry.correctsLogId && (
                            <>
                              <span className="text-slate-400">·</span>
                              <span className="font-medium text-amber-800">
                                Correction note referencing {entry.correctsLogId}
                              </span>
                            </>
                          )}
                        </div>
                        <div className="text-sm font-semibold text-slate-900 mt-1">
                          {formatUnitDisplayName(
                            entry.recipientOffice,
                            entry.target_office_id,
                            agencyUnits
                          )}
                          {entry.target_office_code && (
                            <span className="ml-1.5 font-mono text-[11px] font-bold text-slate-500">
                              [{entry.target_office_code}]
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          Received by <strong>{entry.receivingPerson}</strong> ·{' '}
                          <span className="font-mono tabular-nums">
                            {new Date(entry.receivedAt).toLocaleString('en-PH')}
                          </span>
                        </div>
                        {entry.remarks && (
                          <p className="text-xs text-slate-700 mt-2 leading-relaxed">
                            {entry.remarks}
                          </p>
                        )}
                        <div className="text-[11px] text-slate-500 mt-1.5">
                          Logged by{' '}
                          <span className="font-mono text-slate-700">
                            {entry.loggedByEmail || entry.encodedBy}
                          </span>
                          {entry.loggedByRole ? ` (${entry.loggedByRole})` : ''} on{' '}
                          {new Date(entry.encodedAt).toLocaleString('en-PH')}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {entry.proofImageId && (
                          <button
                            type="button"
                            onClick={() =>
                              handleViewProofImage(
                                entry.proofImageId!,
                                `${entry.recipientOffice} — ${entry.receivingPerson}`
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>View Proof</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setCorrectsLogId(entry.id);
                            setDispatchMode('EXTERNAL_HYBRID');
                            setRecipientOffice(entry.recipientOffice);
                            setReceivingPerson(entry.receivingPerson);
                            setActionStatus(entry.actionStatus);
                            document
                              .getElementById('custody-remarks')
                              ?.focus();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-950 border border-slate-200 hover:border-slate-300 rounded-md transition-colors cursor-pointer"
                        >
                          <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Add Correction Note</span>
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>

      {/* Logbook Proof Image Modal */}
      {modalImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Logbook Proof Image"
        >
          <div className="bg-white rounded-xl max-w-2xl w-full overflow-hidden border border-slate-200 shadow-xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <span className="text-sm font-semibold text-slate-900">
                Receiving Logbook Proof — {modalImage.caption}
              </span>
              <button
                type="button"
                onClick={closeModalImage}
                aria-label="Close proof modal"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 flex justify-center">
              <img
                src={modalImage.url}
                alt={`Receiving proof for ${modalImage.caption}`}
                className="max-h-[70vh] object-contain rounded border border-slate-200 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
