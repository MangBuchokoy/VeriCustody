import { useEffect, useState, type FormEvent } from 'react';
import {
  ShieldCheck,
  Lock,
  Download,
  Copy,
  Check,
  FileWarning,
  Clock,
  Image as ImageIcon,
  X,
  KeyRound,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { verifyDocumentPin } from '../lib/lifecycle';
import { projectDocumentForPublicView } from '../lib/publicPrivacy';
import {
  DEFAULT_OFFICE_SETTINGS,
  storageService,
} from '../services/storageService';
import type { DocumentRecord, OfficeSettings } from '../types/document';

interface PublicVerifyPageProps {
  trackingId: string;
  record: DocumentRecord | undefined;
  officeSettings?: OfficeSettings;
  onReturnToPortal?: () => void;
}

export function PublicVerifyPage({
  trackingId,
  record,
  officeSettings = DEFAULT_OFFICE_SETTINGS,
  onReturnToPortal,
}: PublicVerifyPageProps) {
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [showCryptoDetails, setShowCryptoDetails] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [forceIframe, setForceIframe] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);
  const [modalImage, setModalImage] = useState<{
    url: string;
    caption: string;
  } | null>(null);

  // Reset PIN gate and collapsible technical drawer whenever trackingId changes
  useEffect(() => {
    setPinInput('');
    setPinError('');
    setShowCryptoDetails(false);
    setCopiedHash(false);
    if (!record || record.privacyMode === 'PUBLIC') {
      setIsUnlocked(true);
    } else {
      setIsUnlocked(false);
    }
  }, [trackingId, record?.id, record?.privacyMode]);

  // Load PDF Blob URL only once unlocked and verified
  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    setPdfPreviewUrl(null);

    if (
      record &&
      isUnlocked &&
      record.status === 'VERIFIED_ACTIVE' &&
      record.signedPdfId
    ) {
      storageService.getBlobObjectUrl(record.signedPdfId).then((url) => {
        if (active) {
          objUrl = url;
          setPdfPreviewUrl(url);
        } else if (url) {
          URL.revokeObjectURL(url);
        }
      });
    }

    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [record?.id, record?.status, record?.signedPdfId, isUnlocked]);

  function handlePinSubmit(e: FormEvent) {
    e.preventDefault();
    setPinError('');
    if (!record) return;
    if (!/^\d{6}$/.test(pinInput.trim())) {
      setPinError('Please enter the 6-digit numeric Verification PIN.');
      return;
    }
    if (!verifyDocumentPin(record, pinInput)) {
      setPinError(
        'Incorrect Verification PIN. Check the 6-digit PIN printed beside the QR code.'
      );
      return;
    }
    setIsUnlocked(true);
  }

  async function handleDownloadSignedPdf() {
    if (!record?.signedPdfId || !isUnlocked) return;
    const stored = await storageService.getBlob(record.signedPdfId);
    if (!stored) return;
    const blob = new Blob([stored.data], { type: stored.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      record.signedPdfFileName || `${record.trackingId}-PNPKI-Signed.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleCopyHash(hash: string) {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      // Clipboard API fallback ignored
    }
  }

  async function handleOpenProof(blobId: string, caption: string) {
    const url = await storageService.getBlobObjectUrl(blobId);
    if (url) setModalImage({ url, caption });
  }

  function closeModalImage() {
    if (modalImage?.url) URL.revokeObjectURL(modalImage.url);
    setModalImage(null);
  }

  // Case 1: Tracking ID not found
  if (!record) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-700 flex items-center justify-center mx-auto">
          <FileWarning className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          Document Record Not Found
        </h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          No official document matches Tracking ID{' '}
          <span className="font-mono font-semibold text-slate-900">
            {trackingId || '—'}
          </span>
          . Verify the QR code or contact the issuing Records Unit.
        </p>
        {onReturnToPortal && (
          <button
            type="button"
            onClick={onReturnToPortal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Staff Registry</span>
          </button>
        )}
      </div>
    );
  }

  const projection = projectDocumentForPublicView(
    record,
    isUnlocked,
    officeSettings.unitTitle.trim() || officeSettings.officeName
  );

  // Case 2: Locked Confidential Document (PIN_PROTECTED prior to PIN entry)
  if (projection.isLockedByPin) {
    return (
      <div className="space-y-5 pb-10">
        <header className="bg-slate-900 text-white rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex items-start justify-between gap-3 text-xs text-slate-300">
            <span className="min-w-0 leading-snug">
              Republic of the Philippines · Official Verification
            </span>
            <span className="font-mono font-semibold text-white tabular-nums whitespace-nowrap shrink-0">
              {projection.trackingId}
            </span>
          </div>
          <h1 className="text-lg sm:text-xl font-bold leading-snug">
            Confidential Document Verification
          </h1>
          <p className="text-xs text-slate-300">
            Tracking ID{' '}
            <span className="font-mono font-semibold text-white tabular-nums">
              {projection.trackingId}
            </span>{' '}
            · Protected under R.A. 10173 (Data Privacy Act)
          </p>
        </header>

        <section
          aria-label="Confidential Document PIN Gate"
          className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Enter Verification PIN to View Document
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                This confidential record is locked. Enter the 6-digit Verification PIN printed next to the QR code on the document to view signatory details and its custody timeline.
              </p>
            </div>
          </div>

          <form onSubmit={handlePinSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="public-pin-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                6-Digit Verification PIN
              </label>
              <input
                id="public-pin-input"
                type="text"
                inputMode="numeric"
                maxLength={6}
                autoComplete="one-time-code"
                value={pinInput}
                onChange={(e) =>
                  setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                placeholder="• • • • • •"
                className="w-full px-4 py-3 text-center text-xl font-mono font-bold tracking-[0.4em] border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900 tabular-nums"
              />
            </div>

            {pinError && (
              <div
                role="alert"
                className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
              >
                {pinError}
              </div>
            )}

            <button
              type="submit"
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
            >
              <KeyRound className="w-4 h-4" aria-hidden="true" />
              <span>Unlock Verified Document</span>
            </button>
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-10">
      {/* Institutional Verification Header */}
      <header className="bg-slate-900 text-white rounded-2xl p-5 sm:p-6 space-y-2">
        <div className="flex items-start justify-between gap-3 text-xs text-slate-300">
          <span className="min-w-0 leading-snug">
            Republic of the Philippines · Official Verification
          </span>
          <span className="font-mono font-semibold text-white tabular-nums whitespace-nowrap shrink-0">
            {projection.trackingId}
          </span>
        </div>
        <h1 className="text-lg sm:text-xl font-bold leading-snug text-balance">
          {projection.title}
        </h1>
        <div className="text-xs text-slate-300 flex flex-wrap items-center gap-1.5 pt-1">
          <span>{projection.issuingOffice}</span>
          <span aria-hidden="true">·</span>
          <span>{projection.documentType}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">{projection.referenceNumber}</span>
        </div>
      </header>

      {/* Case 3: Draft Stamped (Not yet PNPKI signed) */}
      {projection.status === 'DRAFT_STAMPED' ? (
        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2.5 text-amber-900 font-bold text-base">
            <Clock className="w-5 h-5 text-amber-700 shrink-0" />
            <span>Pending PNPKI Digital Signature</span>
          </div>
          <p className="text-sm text-amber-900/90 leading-relaxed">
            This document draft has been assigned Tracking ID{' '}
            <span className="font-mono font-semibold">
              {projection.trackingId}
            </span>
            , but the signed electronic copy has not yet been uploaded and locked by the issuing office.
          </p>
        </section>
      ) : (
        /* Case 4: Unlocked Verified View */
        <>
          {/* PNPKI Authenticity Card */}
          {projection.pnpkiMetadata && (
            <section
              aria-label="PNPKI Digital Signature Verification"
              className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-6 h-6" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-emerald-950">
                    PNPKI Digital Signature Verified
                  </h2>
                  <p className="text-xs text-emerald-900/90 mt-0.5 leading-relaxed">
                    Authentic electronic record under R.A. 8792 (Electronic Commerce Act). Byte-range integrity confirmed without post-signing modification.
                  </p>
                </div>
              </div>

              {/* Clean Up-Front Summary: Verified Status, Signatory Name, Office, Signing Timestamp */}
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3 border-t border-emerald-200/80 text-xs">
                <div>
                  <dt className="text-emerald-800/80 font-medium">
                    Verified Status
                  </dt>
                  <dd className="font-bold text-emerald-950 text-sm mt-0.5">
                    Verified & Active
                  </dd>
                </div>
                <div>
                  <dt className="text-emerald-800/80 font-medium">
                    Signatory Name
                  </dt>
                  <dd className="font-bold text-emerald-950 text-sm mt-0.5">
                    {projection.pnpkiMetadata.signatoryCommonName}
                  </dd>
                </div>
                <div>
                  <dt className="text-emerald-800/80 font-medium">
                    Issuing Office
                  </dt>
                  <dd className="font-semibold text-emerald-950 mt-0.5">
                    {projection.issuingOffice}
                  </dd>
                </div>
                <div>
                  <dt className="text-emerald-800/80 font-medium">
                    Signing Timestamp
                  </dt>
                  <dd className="font-mono text-emerald-950 mt-0.5 tabular-nums">
                    {new Date(
                      projection.pnpkiMetadata.signingTimestamp
                    ).toLocaleString('en-PH')}
                  </dd>
                </div>
              </dl>

              {/* Collapsible Technical Details Drawer */}
              <div className="pt-2 border-t border-emerald-200/80">
                <button
                  type="button"
                  aria-expanded={showCryptoDetails}
                  onClick={() => setShowCryptoDetails((prev) => !prev)}
                  className="w-full flex items-center justify-between gap-2 py-1.5 text-xs font-semibold text-emerald-950 hover:text-emerald-800 cursor-pointer"
                >
                  <span>Cryptographic & Audit Details</span>
                  {showCryptoDetails ? (
                    <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                </button>

                {showCryptoDetails && (
                  <dl className="mt-3 space-y-3 text-xs bg-white/85 border border-emerald-200 rounded-xl p-3.5">
                    <div>
                      <dt className="text-emerald-800/80 font-medium">
                        Certificate Issuer / GovCA
                      </dt>
                      <dd className="font-semibold text-emerald-950 mt-0.5">
                        {projection.pnpkiMetadata.issuer}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-emerald-800/80 font-medium">
                        Certificate Serial Number
                      </dt>
                      <dd className="font-mono text-emerald-950 mt-0.5 break-all tabular-nums">
                        {projection.pnpkiMetadata.serialNumber}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-emerald-800/80 font-medium flex items-center justify-between gap-2">
                        <span>SHA-256 Document Integrity Hash</span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyHash(projection.pnpkiMetadata!.sha256Hash)
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-100 hover:bg-emerald-200 text-[11px] font-semibold text-emerald-950 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {copiedHash ? (
                            <>
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </dt>
                      <dd className="font-mono text-[11px] text-emerald-950 break-all mt-1.5 bg-emerald-50/70 px-2.5 py-2 rounded-lg border border-emerald-200/80">
                        {projection.pnpkiMetadata.sha256Hash}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>
            </section>
          )}

          {/* Softcopy Viewer & Download */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Signed Electronic Softcopy
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Download to inspect the native PKCS#7 certificate offline in Adobe Reader
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadSignedPdf}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Download Original Signed PDF</span>
              </button>
            </div>

            {pdfPreviewUrl ? (
              (typeof navigator !== 'undefined' &&
                navigator.pdfViewerEnabled !== false) ||
              forceIframe ? (
                <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-100 h-[380px] sm:h-[460px]">
                  <iframe
                    title={`Signed PDF Viewer for ${projection.trackingId}`}
                    src={pdfPreviewUrl}
                    className="w-full h-full"
                  />
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl bg-slate-50 p-5 space-y-4">
                  <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 shadow-2xs">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-100 pb-2">
                      <span>{projection.issuingOffice}</span>
                      <span className="font-mono whitespace-nowrap">
                        {projection.referenceNumber}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-slate-900 leading-snug">
                      {projection.title}
                    </div>
                    <div className="text-xs text-slate-600 space-y-1">
                      <div>
                        Document Type:{' '}
                        <strong className="text-slate-800">
                          {projection.documentType}
                        </strong>
                      </div>
                      <div>
                        Signatory:{' '}
                        <strong className="text-slate-800">
                          {projection.designatedSignatory}
                        </strong>
                      </div>
                      <div>
                        File:{' '}
                        <span className="font-mono text-slate-700">
                          {projection.signedPdfFileName ||
                            `${projection.trackingId}-Signed.pdf`}
                        </span>
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>
                        Inline PDF plugin unavailable in this mobile/browser view.
                      </span>
                      <button
                        type="button"
                        onClick={() => setForceIframe(true)}
                        className="font-semibold text-slate-700 hover:text-slate-950 underline underline-offset-2 whitespace-nowrap cursor-pointer"
                      >
                        Try Inline Frame
                      </button>
                    </div>
                  </div>
                </div>
              )
            ) : (
              <div className="h-40 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center text-xs text-slate-500">
                Loading signed PDF preview...
              </div>
            )}
          </section>

          {/* Vertical Chain-of-Custody Timeline */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Chain of Custody Timeline
              </h2>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {projection.custodyEvents.length}{' '}
                {projection.custodyEvents.length === 1 ? 'Event' : 'Events'}
              </span>
            </div>

            {projection.custodyEvents.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                No custody handoff events recorded yet.
              </p>
            ) : (
              <ol className="relative space-y-5 pl-5 before:content-[''] before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
                {projection.custodyEvents.map((entry) => (
                  <li key={entry.id} className="relative">
                    <span
                      className="absolute -left-[20px] top-1.5 w-2.5 h-2.5 rounded-full bg-slate-900 ring-4 ring-white"
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-slate-900">
                          {entry.actionStatus}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-500 tabular-nums">
                          {new Date(entry.receivedAt).toLocaleString('en-PH')}
                        </span>
                      </div>

                      {entry.correctsLogId && (
                        <div className="text-[11px] font-semibold text-amber-800">
                          Correction Note referencing {entry.correctsLogId}
                        </div>
                      )}

                      <div className="text-sm font-semibold text-slate-900">
                        {entry.recipientOffice}
                      </div>
                      <div className="text-xs text-slate-600">
                        Received by {entry.receivingPerson}
                      </div>
                      {entry.remarks && (
                        <p className="text-xs text-slate-600 leading-relaxed pt-0.5">
                          {entry.remarks}
                        </p>
                      )}
                      <div className="text-[11px] text-slate-500 pt-0.5">
                        {entry.loggedByOfficeLabel}
                      </div>

                      {entry.proofImageId && (
                        <div className="pt-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenProof(
                                entry.proofImageId!,
                                `${entry.recipientOffice} — ${entry.receivingPerson}`
                              )
                            }
                            className="min-h-[40px] inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>View Receiving Logbook Proof</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}

      {/* Proof Image Modal */}
      {modalImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Receiving Logbook Proof"
        >
          <div className="bg-white rounded-2xl max-w-lg w-full overflow-hidden border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <span className="text-xs font-semibold text-slate-900 truncate pr-4">
                {modalImage.caption}
              </span>
              <button
                type="button"
                onClick={closeModalImage}
                aria-label="Close logbook proof modal"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 bg-slate-100 flex justify-center">
              <img
                src={modalImage.url}
                alt={`Receiving logbook proof for ${modalImage.caption}`}
                className="max-h-[70vh] object-contain rounded border border-slate-200 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
