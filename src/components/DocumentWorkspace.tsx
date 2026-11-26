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
} from 'lucide-react';
import {
  appendCustodyLog,
  buildVerificationUrl,
  getLifecycleStages,
  lockDocumentAsVerified,
} from '../lib/lifecycle';
import { assignDocumentPersonInCharge } from '../lib/personInCharge';
import {
  buildSimulatedPnpkiMetadata,
  inspectPdfSignature,
  type PdfSignatureInspectionResult,
} from '../lib/pdfSignatureParser';
import { storageService } from '../services/storageService';
import type {
  AuthUserSession,
  CustodyActionStatus,
  DocumentRecord,
  PnpkiSignatureMetadata,
  StaffOfficer,
} from '../types/document';
import { QrCodePreview } from './QrCodePreview';

interface AiAnalysisResult {
  summary: string;
  complianceCheck: string;
  nextRecommendedAction: string;
  draftRoutingNote: string;
}

interface DocumentWorkspaceProps {
  record: DocumentRecord;
  currentUser: AuthUserSession;
  staffOfficers: StaffOfficer[];
  onBack: () => void;
  onRecordUpdated: (updated: DocumentRecord) => void;
  onOpenVerify: (trackingId: string) => void;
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
  currentUser,
  staffOfficers,
  onBack,
  onRecordUpdated,
  onOpenVerify,
}: DocumentWorkspaceProps) {
  const stages = getLifecycleStages(record);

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
  const [recipientOffice, setRecipientOffice] = useState('');
  const [receivingPerson, setReceivingPerson] = useState('');
  const [receivedAt, setReceivedAt] = useState(formatDateTimeLocalDefault);
  const [actionStatus, setActionStatus] =
    useState<CustodyActionStatus>('Released');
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
  }, [record.id, record.personInCharge, record.createdBy]);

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

  async function handleAddCustodySubmit(e: FormEvent) {
    e.preventDefault();
    setCustodyError('');
    if (!recipientOffice.trim() || !receivingPerson.trim()) {
      setCustodyError('Recipient Office / Division and Name of Receiving Person are required.');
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

      const updated = appendCustodyLog(record, {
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

      storageService.saveDocument(updated);
      storageService.appendAuditLog({
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        actionType: correctsLogId ? 'CUSTODY_CORRECTION' : 'CUSTODY_LOGGED',
        trackingId: record.trackingId,
        targetSummary: recipientOffice.trim(),
        details: correctsLogId
          ? `Appended correction note referencing ${correctsLogId}: ${remarks.trim() || actionStatus}`
          : `Recorded ${actionStatus} by ${receivingPerson.trim()}.`,
      });
      onRecordUpdated(updated);

      // Reset form
      setRecipientOffice('');
      setReceivingPerson('');
      setReceivedAt(formatDateTimeLocalDefault());
      setActionStatus('Received by Recipient');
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
            ) : (
              <span className="inline-flex items-center gap-1 font-medium text-emerald-800">
                <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Public Access</span>
              </span>
            )}
          </div>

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

        <div className="flex items-center gap-2.5 shrink-0">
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
        {/* Left Column: Stage 2 (QR Stamp) + Stage 3 (PNPKI Signature Inspection) */}
        <div className="lg:col-span-5 space-y-6">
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
                  {record.status === 'VERIFIED_ACTIVE' && (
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

            {record.status !== 'VERIFIED_ACTIVE' ? (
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                      placeholder="e.g., Budget & Management Division"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="custody-person"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Name of Receiving Person <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="custody-person"
                      type="text"
                      value={receivingPerson}
                      onChange={(e) => setReceivingPerson(e.target.value)}
                      placeholder="e.g., Juan M. Dela Cruz"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="custody-datetime"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Date & Time Received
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
                          {entry.recipientOffice}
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
