import { useState, type FormEvent } from 'react';
import {
  FileText,
  Lock,
  Globe,
  Upload,
  X,
  FileCheck2,
  Sparkles,
  FolderKanban,
  QrCode,
  Building2,
} from 'lucide-react';
import { DEFAULT_SLA_HOURS, SLA_PRESETS } from '../lib/dwellTime';
import {
  buildVerificationUrl,
  generateSixDigitPin,
  generateTrackingId,
} from '../lib/lifecycle';
import {
  createOfficialSamplePdf,
  stampQrFooterOnPdf,
} from '../lib/pdfQrStamper';
import { storageService } from '../services/storageService';
import type {
  AgencyUnit,
  AuthUserSession,
  DocumentRecord,
  DocumentType,
  OfficeSettings,
  PrivacyMode,
  StaffOfficer,
  StampPosition,
  StampScope,
  TrackingTrack,
} from '../types/document';

interface RegisterDraftModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingTrackingIds: string[];
  currentUser: AuthUserSession;
  officeSettings: OfficeSettings;
  agencyUnits: AgencyUnit[];
  staffOfficers: StaffOfficer[];
  onRegistered: (newRecord: DocumentRecord) => void;
}

const DOCUMENT_TYPES: DocumentType[] = [
  'Memorandum',
  'Endorsement',
  'Certification',
  'Advisory',
  'Letter',
  'Obligation Voucher (ObR/ORS)',
  'Disbursement Voucher (DV)',
  'Purchase Request / Order',
];

export function RegisterDraftModal({
  isOpen,
  onClose,
  existingTrackingIds,
  currentUser,
  officeSettings,
  agencyUnits,
  staffOfficers,
  onRegistered,
}: RegisterDraftModalProps) {
  const activeUnits = agencyUnits.filter((u) => u.is_active);
  const defaultUnit =
    activeUnits.find((u) => u.id === currentUser.office_id) ??
    activeUnits[0];

  const [trackingTrack, setTrackingTrack] =
    useState<TrackingTrack>('DIGITAL_PNPKI');
  const [title, setTitle] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [documentType, setDocumentType] = useState<DocumentType>('Memorandum');
  const [designatedSignatory, setDesignatedSignatory] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState<string>(
    defaultUnit?.id || ''
  );
  const [issuingOffice, setIssuingOffice] = useState(
    defaultUnit?.name || currentUser.office_name || officeSettings.officeName
  );
  const [payee, setPayee] = useState('');
  const [amount, setAmount] = useState('');
  const [slaHours, setSlaHours] = useState<number>(DEFAULT_SLA_HOURS);
  const [personInCharge, setPersonInCharge] = useState(
    staffOfficers[0]?.name || currentUser.name
  );
  const [privacyMode, setPrivacyMode] = useState<PrivacyMode>('PUBLIC');
  const [stampPosition, setStampPosition] =
    useState<StampPosition>('bottom-right');
  const [stampScope, setStampScope] = useState<StampScope>('page-1');
  const [draftFile, setDraftFile] = useState<{
    name: string;
    bytes: ArrayBuffer;
  } | null>(null);
  const [error, setError] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);

  if (!isOpen) return null;

  function handleSelectTrack(nextTrack: TrackingTrack) {
    setError('');
    setTrackingTrack(nextTrack);
    if (nextTrack === 'HARDCOPY_PHYSICAL' && documentType === 'Memorandum') {
      setDocumentType('Obligation Voucher (ObR/ORS)');
    } else if (
      nextTrack === 'DIGITAL_PNPKI' &&
      documentType === 'Obligation Voucher (ObR/ORS)'
    ) {
      setDocumentType('Memorandum');
    }
  }

  function handleUnitChange(unitId: string) {
    setSelectedUnitId(unitId);
    const matched = activeUnits.find((u) => u.id === unitId);
    if (matched) {
      setIssuingOffice(matched.name);
    }
  }

  async function handleFileChange(file: File | null) {
    setError('');
    if (!file) {
      setDraftFile(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setError('Please upload a valid .pdf draft document.');
      return;
    }
    const buf = await file.arrayBuffer();
    const header = new TextDecoder('latin1').decode(new Uint8Array(buf.slice(0, 5)));
    if (header !== '%PDF-') {
      setError('The selected file does not start with a valid %PDF- signature.');
      return;
    }
    setDraftFile({ name: file.name, bytes: buf });
  }

  async function handleGenerateSampleDraft() {
    setError('');
    const sampleBytes = await createOfficialSamplePdf({
      title:
        title.trim() ||
        'Regional Directive on Electronic Document Authentication',
      referenceNumber: referenceNumber.trim() || 'OM-2026-205',
      documentType,
      designatedSignatory:
        designatedSignatory.trim() || 'Dir. Maria Elena R. Santos, CESO III',
      issuingOffice: issuingOffice.trim() || officeSettings.officeName,
    });
    const copy = new Uint8Array(sampleBytes.byteLength);
    copy.set(sampleBytes);
    setDraftFile({
      name: `${(referenceNumber.trim() || 'draft-document').replace(/\s+/g, '-')}.pdf`,
      bytes: copy.buffer,
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (!title.trim()) {
      setError('Document Title is required.');
      return;
    }
    if (!referenceNumber.trim()) {
      setError('Reference / Control Number is required.');
      return;
    }
    if (!designatedSignatory.trim()) {
      setError('Designated Signatory is required.');
      return;
    }
    if (trackingTrack === 'DIGITAL_PNPKI' && !draftFile) {
      setError('Please upload an unsigned draft .pdf file (or generate a sample draft PDF).');
      return;
    }

    setIsProcessing(true);
    try {
      const trackingId = generateTrackingId(existingTrackingIds);
      const pinCode =
        privacyMode === 'PIN_PROTECTED' ? generateSixDigitPin() : undefined;
      const origin =
        typeof window !== 'undefined'
          ? window.location.origin + window.location.pathname
          : '';
      const verifyUrl = buildVerificationUrl(trackingId, origin);

      const docId = `doc-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;

      let draftBlobId: string | undefined;
      let stampedBlobId: string | undefined;

      if (trackingTrack === 'DIGITAL_PNPKI' && draftFile) {
        const stampedBytes = await stampQrFooterOnPdf(draftFile.bytes, {
          trackingId,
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
          `${trackingId}-QR-Stamped.pdf`
        );
      }

      const originUnit = activeUnits.find((u) => u.id === selectedUnitId);
      const nowIso = new Date().toISOString();
      const newRecord: DocumentRecord = {
        id: docId,
        trackingId,
        trackingTrack,
        title: title.trim(),
        referenceNumber: referenceNumber.trim(),
        documentType,
        designatedSignatory: designatedSignatory.trim(),
        issuingOffice:
          originUnit?.name || issuingOffice.trim() || officeSettings.officeName,
        originating_office_id: originUnit?.id || currentUser.office_id,
        originating_office_code: originUnit?.code || currentUser.office_code,
        current_office_id: originUnit?.id || currentUser.office_id,
        current_office_name:
          originUnit?.name || issuingOffice.trim() || currentUser.office_name,
        pending_acknowledgment: false,
        payee: payee.trim() || undefined,
        amount: amount.trim() || undefined,
        slaHours,
        privacyMode,
        pinCode,
        status:
          trackingTrack === 'HARDCOPY_PHYSICAL'
            ? 'HARDCOPY_ACTIVE'
            : 'DRAFT_STAMPED',
        stampPosition,
        stampScope,
        draftPdfId: draftBlobId,
        stampedPdfId: stampedBlobId,
        createdAt: nowIso,
        createdBy: currentUser.name,
        createdByEmail: currentUser.email,
        createdByRole: currentUser.role,
        personInCharge: personInCharge.trim() || currentUser.name,
        custodyLogs: [],
      };

      storageService.saveDocument(newRecord);
      storageService.appendAuditLog({
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        actionType: 'DOCUMENT_CREATED',
        trackingId,
        targetSummary: newRecord.title,
        details: `Registered ${
          trackingTrack === 'HARDCOPY_PHYSICAL' ? 'Hardcopy Track' : 'Digital PDF'
        } ${newRecord.documentType} (${newRecord.referenceNumber}) from ${
          originUnit?.code || newRecord.issuingOffice
        } with ${newRecord.privacyMode} mode.`,
      });
      onRegistered(newRecord);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Failed to stamp PDF: ${err.message}`
          : 'Failed to process draft PDF.'
      );
    } finally {
      setIsProcessing(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="register-draft-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2
              id="register-draft-title"
              className="text-lg font-bold text-slate-900"
            >
              {trackingTrack === 'HARDCOPY_PHYSICAL'
                ? 'Register Hardcopy Voucher & Generate QR Sticker'
                : 'Register Draft & Stamp QR Footer'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {trackingTrack === 'HARDCOPY_PHYSICAL'
                ? 'Hardcopy Track · Skips .p12 PDF verification and generates a printable QR routing sticker'
                : 'Stages 1–2 · Embeds tracking QR & optional R.A. 10173 PIN directly onto the PDF margin'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close registration modal"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {error && (
            <div
              role="alert"
              className="px-4 py-3 text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
            >
              {error}
            </div>
          )}

          {/* Tracking Mode Selector */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-slate-700">
              Document Tracking Mode
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleSelectTrack('DIGITAL_PNPKI')}
                aria-pressed={trackingTrack === 'DIGITAL_PNPKI'}
                className={`flex items-start gap-3 p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                  trackingTrack === 'DIGITAL_PNPKI'
                    ? 'border-slate-900 bg-slate-50'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <FileText
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    trackingTrack === 'DIGITAL_PNPKI'
                      ? 'text-slate-900'
                      : 'text-slate-400'
                  }`}
                />
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    Digital PDF + PNPKI
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Stamps QR on PDF draft for external .p12 digital signing.
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTrack('HARDCOPY_PHYSICAL')}
                aria-pressed={trackingTrack === 'HARDCOPY_PHYSICAL'}
                className={`flex items-start gap-3 p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                  trackingTrack === 'HARDCOPY_PHYSICAL'
                    ? 'border-indigo-700 bg-indigo-50/60'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <FolderKanban
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    trackingTrack === 'HARDCOPY_PHYSICAL'
                      ? 'text-indigo-700'
                      : 'text-slate-400'
                  }`}
                />
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    Hardcopy Track (Physical Voucher)
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Skips .p12 upload; prints QR sticker for physical folders.
                  </div>
                </div>
              </button>
            </div>
          </fieldset>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="doc-title"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Document Title / Particulars <span className="text-rose-600">*</span>
              </label>
              <input
                id="doc-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  trackingTrack === 'HARDCOPY_PHYSICAL'
                    ? 'e.g., Q4 Office Equipment Preventive Maintenance Obligation'
                    : 'e.g., Guidelines on FY 2026 Regional IT Procurement'
                }
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="doc-ref"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {trackingTrack === 'HARDCOPY_PHYSICAL'
                  ? 'Voucher / ObR / Control No.'
                  : 'Reference / Control Number'}{' '}
                <span className="text-rose-600">*</span>
              </label>
              <input
                id="doc-ref"
                type="text"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder={
                  trackingTrack === 'HARDCOPY_PHYSICAL'
                    ? 'e.g., OBR-2026-11-409'
                    : 'e.g., OM-2026-205'
                }
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="doc-type"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Document Type
              </label>
              <select
                id="doc-type"
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value as DocumentType)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {DOCUMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            {trackingTrack === 'HARDCOPY_PHYSICAL' && (
              <>
                <div>
                  <label
                    htmlFor="doc-payee"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Payee / Claimant
                  </label>
                  <input
                    id="doc-payee"
                    type="text"
                    value={payee}
                    onChange={(e) => setPayee(e.target.value)}
                    placeholder="e.g., Northstar Office Systems Corp."
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="doc-amount"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Amount (PHP)
                  </label>
                  <input
                    id="doc-amount"
                    type="text"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="e.g., PHP 245,800.00"
                    className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="doc-signatory"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {trackingTrack === 'HARDCOPY_PHYSICAL'
                  ? 'Certifying Officer / Signatory'
                  : 'Designated Signatory'}{' '}
                <span className="text-rose-600">*</span>
              </label>
              <input
                id="doc-signatory"
                type="text"
                value={designatedSignatory}
                onChange={(e) => setDesignatedSignatory(e.target.value)}
                placeholder="e.g., Dir. Maria Elena Santos, CESO III"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="doc-office"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Issuing / Originating Unit
              </label>
              {activeUnits.length > 0 ? (
                <select
                  id="doc-office"
                  value={selectedUnitId}
                  onChange={(e) => handleUnitChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                >
                  {activeUnits.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.code} — {unit.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="doc-office"
                  type="text"
                  value={issuingOffice}
                  onChange={(e) => setIssuingOffice(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              )}
            </div>

            <div>
              <label
                htmlFor="doc-pic"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Assigned Person in Charge
              </label>
              <select
                id="doc-pic"
                value={personInCharge}
                onChange={(e) => setPersonInCharge(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {staffOfficers.map((officer) => (
                  <option key={officer.id} value={officer.name}>
                    {officer.name} — {officer.role} ({officer.office})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="doc-sla"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Turnaround Alert Threshold (R.A. 11032)
              </label>
              <select
                id="doc-sla"
                value={slaHours}
                onChange={(e) => setSlaHours(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {SLA_PRESETS.map((preset) => (
                  <option key={preset.hours} value={preset.hours}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Privacy Mode (R.A. 10173) */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-slate-700">
              Privacy Mode (R.A. 10173 Data Privacy Act)
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setPrivacyMode('PUBLIC')}
                aria-pressed={privacyMode === 'PUBLIC'}
                className={`flex items-start gap-2.5 p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  privacyMode === 'PUBLIC'
                    ? 'border-emerald-600 bg-emerald-50/70'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <Globe
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    privacyMode === 'PUBLIC' ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                />
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    Public Access
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    Anyone scanning QR sees signature &amp; custody trail.
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPrivacyMode('PIN_PROTECTED')}
                aria-pressed={privacyMode === 'PIN_PROTECTED'}
                className={`flex items-start gap-2.5 p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  privacyMode === 'PIN_PROTECTED'
                    ? 'border-amber-600 bg-amber-50/70'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <Lock
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    privacyMode === 'PIN_PROTECTED'
                      ? 'text-amber-700'
                      : 'text-slate-400'
                  }`}
                />
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    PIN Protected
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    Requires 6-digit PIN beside QR to unlock.
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPrivacyMode('AGENCY_INTERNAL')}
                aria-pressed={privacyMode === 'AGENCY_INTERNAL'}
                className={`flex items-start gap-2.5 p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  privacyMode === 'AGENCY_INTERNAL'
                    ? 'border-indigo-700 bg-indigo-50/70'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <Building2
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    privacyMode === 'AGENCY_INTERNAL'
                      ? 'text-indigo-700'
                      : 'text-slate-400'
                  }`}
                />
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    Agency Internal
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    Signed-in agency personnel only; gated from public.
                  </div>
                </div>
              </button>
            </div>
          </fieldset>

          {trackingTrack === 'DIGITAL_PNPKI' ? (
            <>
              {/* Stamp Placement Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="stamp-position"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    QR Footer Position
                  </label>
                  <select
                    id="stamp-position"
                    value={stampPosition}
                    onChange={(e) => setStampPosition(e.target.value as StampPosition)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    <option value="bottom-left">Bottom-Left Margin</option>
                    <option value="bottom-center">Bottom-Center Margin</option>
                    <option value="bottom-right">Bottom-Right Margin</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="stamp-scope"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Page Application
                  </label>
                  <select
                    id="stamp-scope"
                    value={stampScope}
                    onChange={(e) => setStampScope(e.target.value as StampScope)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    <option value="page-1">Page 1 Only</option>
                    <option value="all-pages">All Pages</option>
                  </select>
                </div>
              </div>

              {/* Draft PDF Upload */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="draft-pdf-upload"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Unsigned Draft PDF <span className="text-rose-600">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleGenerateSampleDraft}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-950 underline underline-offset-2 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Generate Official Sample Draft PDF</span>
                  </button>
                </div>
                <label
                  htmlFor="draft-pdf-upload"
                  className={`flex items-center justify-between gap-4 px-4 py-3.5 border border-dashed rounded-lg cursor-pointer transition-colors ${
                    draftFile
                      ? 'border-emerald-500 bg-emerald-50/50'
                      : 'border-slate-300 hover:border-slate-400 bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {draftFile ? (
                      <FileCheck2 className="w-5 h-5 text-emerald-700 shrink-0" />
                    ) : (
                      <Upload className="w-5 h-5 text-slate-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {draftFile ? draftFile.name : 'Choose an unsigned .pdf file'}
                      </div>
                      <div className="text-xs text-slate-500">
                        {draftFile
                          ? `${(draftFile.bytes.byteLength / 1024).toFixed(1)} KB ready for QR footer stamping`
                          : 'Processed locally in your browser using pdf-lib'}
                      </div>
                    </div>
                  </div>
                  <span className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md whitespace-nowrap shrink-0">
                    Browse PDF
                  </span>
                  <input
                    id="draft-pdf-upload"
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
            </>
          ) : (
            <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 flex items-start gap-3">
              <QrCode className="w-5 h-5 text-indigo-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="text-xs text-indigo-950 space-y-1">
                <div className="font-bold">
                  Hardcopy Printable QR Sticker Enabled
                </div>
                <p className="text-indigo-900/90 leading-relaxed">
                  No PDF file or PNPKI <span className="font-mono">.p12</span> signature is required. After registering, print or download the dashed QR Routing Sticker to attach to your physical voucher folder and start logging office handoffs immediately.
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isProcessing}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {trackingTrack === 'HARDCOPY_PHYSICAL' ? (
                <QrCode className="w-4 h-4" aria-hidden="true" />
              ) : (
                <FileText className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {isProcessing
                  ? 'Processing...'
                  : trackingTrack === 'HARDCOPY_PHYSICAL'
                  ? 'Register & Generate QR Sticker'
                  : 'Register & Stamp QR Footer'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
