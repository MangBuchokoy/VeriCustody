import { useEffect, useState, type FormEvent } from 'react';
import {
  X,
  GitBranchPlus,
  Upload,
  Sparkles,
  Lock,
  Globe,
  FolderKanban,
  FileCheck2,
  AlertTriangle,
  Shield,
} from 'lucide-react';
import { buildVerificationUrl, generateSixDigitPin } from '../lib/lifecycle';
import { createOfficialSamplePdf, stampQrFooterOnPdf } from '../lib/pdfQrStamper';
import {
  getNextRevisionTrackingId,
  getRevisionNumber,
  markRecordAsSuperseded,
} from '../lib/revisions';
import { storageService } from '../services/storageService';
import type {
  AuthUserSession,
  DocumentRecord,
  DocumentType,
  OfficeSettings,
  PrivacyMode,
  StampPosition,
  StampScope,
} from '../types/document';

interface IssueRevisionModalProps {
  parentRecord: DocumentRecord | null;
  existingTrackingIds: string[];
  currentUser: AuthUserSession;
  officeSettings: OfficeSettings;
  onClose: () => void;
  onRevisionIssued: (newRevision: DocumentRecord) => void;
}

const DOC_TYPES: DocumentType[] = [
  'Memorandum',
  'Endorsement',
  'Certification',
  'Advisory',
  'Letter',
  'Obligation Voucher (ObR/ORS)',
  'Disbursement Voucher (DV)',
  'Purchase Request / Order',
];

export function IssueRevisionModal({
  parentRecord,
  existingTrackingIds,
  currentUser,
  officeSettings,
  onClose,
  onRevisionIssued,
}: IssueRevisionModalProps) {
  const [title, setTitle] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [documentType, setDocumentType] = useState<DocumentType>('Memorandum');
  const [designatedSignatory, setDesignatedSignatory] = useState('');
  const [issuingOffice, setIssuingOffice] = useState('');
  const [payee, setPayee] = useState('');
  const [amount, setAmount] = useState('');
  const [privacyMode, setPrivacyMode] = useState<PrivacyMode>('PUBLIC');
  const [stampPosition, setStampPosition] =
    useState<StampPosition>('bottom-right');
  const [stampScope, setStampScope] = useState<StampScope>('page-1');
  const [draftFile, setDraftFile] = useState<{
    name: string;
    bytes: ArrayBuffer;
  } | null>(null);
  const [revisionNote, setRevisionNote] = useState('');
  const [error, setError] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    if (!parentRecord) return;
    setTitle(parentRecord.title);
    setReferenceNumber(parentRecord.referenceNumber);
    setDocumentType(parentRecord.documentType);
    setDesignatedSignatory(parentRecord.designatedSignatory);
    setIssuingOffice(parentRecord.issuingOffice);
    setPayee(parentRecord.payee || '');
    setAmount(parentRecord.amount || '');
    setPrivacyMode(parentRecord.privacyMode);
    setStampPosition(parentRecord.stampPosition);
    setStampScope(parentRecord.stampScope);
    setDraftFile(null);
    setRevisionNote('');
    setError('');
  }, [parentRecord?.id]);

  if (!parentRecord) return null;

  const isHardcopy = parentRecord.trackingTrack === 'HARDCOPY_PHYSICAL';
  const nextTrackingId = getNextRevisionTrackingId(
    parentRecord.trackingId,
    existingTrackingIds
  );
  const nextRevNumber = getRevisionNumber(nextTrackingId);

  async function handleFileChange(file: File | null) {
    setError('');
    if (!file) {
      setDraftFile(null);
      return;
    }
    if (
      file.type !== 'application/pdf' &&
      !file.name.toLowerCase().endsWith('.pdf')
    ) {
      setError('Please upload a valid .pdf file for the revised draft.');
      return;
    }
    const bytes = await file.arrayBuffer();
    setDraftFile({ name: file.name, bytes });
  }

  async function handleGenerateSampleRevisedPdf() {
    setError('');
    const pdfBytes = await createOfficialSamplePdf({
      title: title.trim() || parentRecord!.title,
      referenceNumber:
        referenceNumber.trim() || `${parentRecord!.referenceNumber} (Rev ${nextRevNumber})`,
      documentType,
      designatedSignatory:
        designatedSignatory.trim() || parentRecord!.designatedSignatory,
      issuingOffice: issuingOffice.trim() || parentRecord!.issuingOffice,
      bodyParagraphs: [
        `REVISION ${nextRevNumber} — SUPERSEDING ${parentRecord!.trackingId}: This revised issuance replaces the prior record in its entirety following review and corrections.`,
        revisionNote.trim()
          ? `Revision Summary: ${revisionNote.trim()}`
          : 'All receiving units are advised to disregard prior versions and process exclusively under this updated revision tracking ID.',
      ],
    });
    const copy = new Uint8Array(pdfBytes.byteLength);
    copy.set(pdfBytes);
    setDraftFile({
      name: `${nextTrackingId}-Revised-Draft.pdf`,
      bytes: copy.buffer,
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!parentRecord) return;
    setError('');

    if (!title.trim() || !referenceNumber.trim() || !designatedSignatory.trim()) {
      setError('Title, Reference No., and Signatory are required.');
      return;
    }
    if (!isHardcopy && !draftFile) {
      setError(
        'Please upload the revised draft .pdf (or generate a sample revised PDF) for fresh QR stamping.'
      );
      return;
    }

    setIsProcessing(true);
    try {
      const nowIso = new Date().toISOString();
      const pinCode =
        privacyMode === 'PIN_PROTECTED' ? generateSixDigitPin() : undefined;
      const origin =
        typeof window !== 'undefined'
          ? window.location.origin + window.location.pathname
          : '';
      const verifyUrl = buildVerificationUrl(nextTrackingId, origin);
      const docId = `doc-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;

      let draftBlobId: string | undefined;
      let stampedBlobId: string | undefined;

      if (!isHardcopy && draftFile) {
        const stampedBytes = await stampQrFooterOnPdf(draftFile.bytes, {
          trackingId: nextTrackingId,
          verificationUrl: verifyUrl,
          privacyMode,
          pinCode,
          position: stampPosition,
          scope: stampScope,
          footerMicroLabel: officeSettings.qrFooterMicroLabel,
        });

        draftBlobId = `${docId}-draft`;
        stampedBlobId = `${docId}-stamped`;

        await storageService.saveBlob(
          draftBlobId,
          draftFile.bytes,
          'application/pdf',
          draftFile.name
        );
        await storageService.saveBlob(
          stampedBlobId,
          stampedBytes,
          'application/pdf',
          `${nextTrackingId}-QR-Stamped.pdf`
        );
      }

      const updatedParent = markRecordAsSuperseded(
        parentRecord,
        nextTrackingId,
        nowIso
      );

      const childRecord: DocumentRecord = {
        id: docId,
        trackingId: nextTrackingId,
        trackingTrack: parentRecord.trackingTrack ?? 'DIGITAL_PNPKI',
        title: title.trim(),
        referenceNumber: referenceNumber.trim(),
        documentType,
        designatedSignatory: designatedSignatory.trim(),
        issuingOffice: issuingOffice.trim() || parentRecord.issuingOffice,
        originating_office_id:
          parentRecord.originating_office_id || currentUser.office_id,
        originating_office_code:
          parentRecord.originating_office_code || currentUser.office_code,
        current_office_id:
          parentRecord.originating_office_id || currentUser.office_id,
        current_office_name: issuingOffice.trim() || parentRecord.issuingOffice,
        payee: payee.trim() || undefined,
        amount: amount.trim() || undefined,
        slaHours: parentRecord.slaHours,
        privacyMode,
        pinCode,
        status: isHardcopy ? 'HARDCOPY_ACTIVE' : 'DRAFT_STAMPED',
        supersedesId: parentRecord.trackingId,
        stampPosition,
        stampScope,
        draftPdfId: draftBlobId,
        stampedPdfId: stampedBlobId,
        createdAt: nowIso,
        createdBy: currentUser.name,
        createdByEmail: currentUser.email,
        createdByRole: currentUser.role,
        personInCharge: parentRecord.personInCharge || currentUser.name,
        custodyLogs: [],
      };

      storageService.saveDocument(updatedParent);
      storageService.saveDocument(childRecord);

      storageService.appendAuditLog({
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        actionType: 'DOCUMENT_SUPERSEDED',
        trackingId: parentRecord.trackingId,
        targetSummary: `${parentRecord.trackingId} → ${nextTrackingId}`,
        details: `Marked ${parentRecord.trackingId} as SUPERSEDED and issued Revision ${nextRevNumber} (${nextTrackingId})${
          revisionNote.trim() ? `: ${revisionNote.trim()}` : '.'
        }`,
      });

      storageService.appendAuditLog({
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        actionType: 'DOCUMENT_CREATED',
        trackingId: nextTrackingId,
        targetSummary: childRecord.title,
        details: `Created Revision ${nextRevNumber} superseding ${parentRecord.trackingId} (${childRecord.privacyMode}).`,
      });

      onRevisionIssued(childRecord);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to issue revised version.'
      );
    } finally {
      setIsProcessing(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="issue-revision-title"
    >
      <div className="bg-white rounded-2xl max-w-2xl w-full border border-slate-200 shadow-2xl my-auto overflow-hidden">
        <div className="flex items-start justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2
              id="issue-revision-title"
              className="text-lg font-bold text-slate-900 flex items-center gap-2"
            >
              <GitBranchPlus className="w-5 h-5 text-amber-700" aria-hidden="true" />
              <span>Issue Revised Version ({nextTrackingId})</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Supersedes <span className="font-mono font-semibold">{parentRecord.trackingId}</span> and links Revision {nextRevNumber} cleanly
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close issue revision modal"
            className="p-1.5 text-slate-400 hover:text-slate-800 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              Issuing this revision will lock{' '}
              <span className="font-mono font-bold">{parentRecord.trackingId}</span> as{' '}
              <strong>SUPERSEDED</strong>. Anyone scanning the old paper QR code will see a prominent warning directing them to{' '}
              <span className="font-mono font-bold">{nextTrackingId}</span>.
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="rev-title"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Revised Document Title *
              </label>
              <input
                id="rev-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                required
              />
            </div>

            <div>
              <label
                htmlFor="rev-ref"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Reference / Control No. *
              </label>
              <input
                id="rev-ref"
                type="text"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                required
              />
            </div>

            <div>
              <label
                htmlFor="rev-type"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Document Type
              </label>
              <select
                id="rev-type"
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value as DocumentType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {DOC_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            {isHardcopy && (
              <>
                <div>
                  <label
                    htmlFor="rev-payee"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Payee / Claimant
                  </label>
                  <input
                    id="rev-payee"
                    type="text"
                    value={payee}
                    onChange={(e) => setPayee(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="rev-amount"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Amount (PHP)
                  </label>
                  <input
                    id="rev-amount"
                    type="text"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="rev-signatory"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Designated Signatory *
              </label>
              <input
                id="rev-signatory"
                type="text"
                value={designatedSignatory}
                onChange={(e) => setDesignatedSignatory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                required
              />
            </div>

            <div>
              <label
                htmlFor="rev-office"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Issuing Office
              </label>
              <input
                id="rev-office"
                type="text"
                value={issuingOffice}
                onChange={(e) => setIssuingOffice(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="rev-note"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Reason for Revision (Audit Note)
            </label>
            <input
              id="rev-note"
              type="text"
              value={revisionNote}
              onChange={(e) => setRevisionNote(e.target.value)}
              placeholder="e.g., Updated budget line item / corrected signatory spelling"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">
              Privacy Mode for {nextTrackingId}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setPrivacyMode('PUBLIC')}
                className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                  privacyMode === 'PUBLIC'
                    ? 'border-emerald-600 bg-emerald-50/70'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Globe className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Public Access</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Open QR verification view
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPrivacyMode('PIN_PROTECTED')}
                className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                  privacyMode === 'PIN_PROTECTED'
                    ? 'border-amber-600 bg-amber-50/70'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Lock className="w-3.5 h-3.5 text-amber-700" />
                  <span>PIN Protected</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Issues fresh 6-digit PIN
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPrivacyMode('AGENCY_INTERNAL')}
                className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                  privacyMode === 'AGENCY_INTERNAL'
                    ? 'border-indigo-600 bg-indigo-50/70'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Shield className="w-3.5 h-3.5 text-indigo-700" />
                  <span>Agency Internal</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Requires recognized staff login
                </div>
              </button>
            </div>
          </div>

          {isHardcopy ? (
            <div className="p-3.5 rounded-lg bg-indigo-50 border border-indigo-200 flex items-start gap-2.5 text-xs text-indigo-950">
              <FolderKanban className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
              <div>
                Hardcopy Track enabled: a fresh printable QR Routing Sticker for{' '}
                <span className="font-mono font-bold">{nextTrackingId}</span> will be generated immediately without requiring a PDF upload.
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  Revised Draft PDF for QR Stamping ({nextTrackingId}) *
                </label>
                <button
                  type="button"
                  onClick={handleGenerateSampleRevisedPdf}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-950 underline underline-offset-2 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Generate Sample Revised PDF</span>
                </button>
              </div>

              <label
                htmlFor="rev-draft-pdf"
                className={`flex items-center justify-between gap-3 px-4 py-3 border border-dashed rounded-lg cursor-pointer transition-colors ${
                  draftFile
                    ? 'border-emerald-400 bg-emerald-50/60'
                    : 'border-slate-300 hover:border-slate-500 bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {draftFile ? (
                    <FileCheck2 className="w-5 h-5 text-emerald-700 shrink-0" />
                  ) : (
                    <Upload className="w-5 h-5 text-slate-500 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {draftFile
                        ? draftFile.name
                        : 'Upload revised unsigned draft .pdf'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {draftFile
                        ? 'Ready for fresh QR footer stamping & PNPKI signing'
                        : 'Will be stamped with tracking ID ' + nextTrackingId}
                    </div>
                  </div>
                </div>
                <span className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md whitespace-nowrap shrink-0">
                  Choose PDF
                </span>
                <input
                  id="rev-draft-pdf"
                  type="file"
                  accept="application/pdf,.pdf"
                  className="sr-only"
                  onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isProcessing}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <GitBranchPlus className="w-4 h-4" aria-hidden="true" />
              <span>
                {isProcessing
                  ? 'Issuing Revision...'
                  : `Supersede & Issue ${nextTrackingId}`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
