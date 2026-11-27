import { useEffect, useRef, useState, type FormEvent } from 'react';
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
  FolderKanban,
  AlertTriangle,
  Camera,
  Send,
  UserCheck,
  GitBranchPlus,
  ShieldAlert,
  Shield,
  CheckCircle2,
  LogIn,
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
import {
  appendCustodyLog,
  canAddCustodyLog,
  verifyDocumentPin,
} from '../lib/lifecycle';
import {
  formatLockoutCountdown,
  getPinLockState,
  MAX_PIN_ATTEMPTS,
  recordFailedPinAttempt,
} from '../lib/pinSecurity';
import { projectDocumentForPublicView } from '../lib/publicPrivacy';
import {
  getRevisionAncestors,
  getRevisionNumber,
  resolveLatestActiveRevision,
} from '../lib/revisions';
import {
  DEFAULT_OFFICE_SETTINGS,
  storageService,
} from '../services/storageService';
import type {
  AgencyUnit,
  AuthUserSession,
  CustodyActionStatus,
  DeploymentMode,
  DispatchMode,
  DocumentRecord,
  OfficeSettings,
} from '../types/document';

interface PublicVerifyPageProps {
  trackingId: string;
  record: DocumentRecord | undefined;
  allDocuments?: DocumentRecord[];
  officeSettings?: OfficeSettings;
  deploymentMode?: DeploymentMode;
  agencyUnits?: AgencyUnit[];
  activeStaffUser?: AuthUserSession | null;
  onOpenVerify?: (trackingId: string) => void;
  onRecordUpdated?: (updated: DocumentRecord) => void;
  onReturnToPortal?: () => void;
  onRequestStaffLogin?: (trackingId: string) => void;
}

const QUICK_LOG_STATUSES: CustodyActionStatus[] = [
  'Released',
  'Received by Recipient',
  'Forwarded',
  'Returned for Revision',
  'Approved / Completed',
];

export function PublicVerifyPage({
  trackingId,
  record,
  allDocuments = [],
  officeSettings = DEFAULT_OFFICE_SETTINGS,
  deploymentMode = 'SINGLE_OFFICE',
  agencyUnits = [],
  activeStaffUser = null,
  onOpenVerify,
  onRecordUpdated,
  onReturnToPortal,
  onRequestStaffLogin,
}: PublicVerifyPageProps) {
  const isWholeAgency = deploymentMode === 'WHOLE_AGENCY';
  const activeUnits = agencyUnits.filter((u) => u.is_active);
  const flatActiveUnits = flattenUnitTreeForDisplay(agencyUnits, false);
  const showQuickAck = canAcknowledgeReceipt(record as DocumentRecord, activeStaffUser);

  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [pinTick, setPinTick] = useState(() => Date.now());
  const [showCryptoDetails, setShowCryptoDetails] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [forceIframe, setForceIframe] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);
  const [modalImage, setModalImage] = useState<{
    url: string;
    caption: string;
  } | null>(null);

  // Staff Quick-Log Drawer State
  const [isQuickLogOpen, setIsQuickLogOpen] = useState(true);
  const [qlDispatchMode, setQlDispatchMode] = useState<DispatchMode>(
    isWholeAgency && activeUnits.length > 0 ? 'AGENCY_UNIT' : 'EXTERNAL_HYBRID'
  );
  const [qlTargetUnitId, setQlTargetUnitId] = useState<string>(
    activeUnits[0]?.id || ''
  );
  const [qlOffice, setQlOffice] = useState('');
  const [qlPerson, setQlPerson] = useState('');
  const [qlStatus, setQlStatus] = useState<CustodyActionStatus>(
    'Received by Recipient'
  );
  const [qlRemarks, setQlRemarks] = useState('');
  const [qlPhoto, setQlPhoto] = useState<{
    name: string;
    mimeType: string;
    bytes: ArrayBuffer;
  } | null>(null);
  const [qlError, setQlError] = useState('');
  const [qlSuccess, setQlSuccess] = useState('');
  const [qlSubmitting, setQlSubmitting] = useState(false);

  // Track external scan telemetry once per external view session
  const recordedScanKeyRef = useRef<string>('');
  const activeScanIdRef = useRef<string | null>(null);

  // Reset PIN gate and collapsible technical drawer whenever trackingId or staff perspective changes
  useEffect(() => {
    setPinInput('');
    setPinError('');
    setShowCryptoDetails(false);
    setCopiedHash(false);
    setQlError('');
    setQlSuccess('');
    setPinTick(Date.now());
    setQlDispatchMode(
      isWholeAgency && activeUnits.length > 0 ? 'AGENCY_UNIT' : 'EXTERNAL_HYBRID'
    );
    if (activeUnits.length > 0) {
      setQlTargetUnitId(
        activeUnits.find((u) => u.id !== record?.current_office_id)?.id ||
          activeUnits[0].id
      );
    }
    if (
      !record ||
      record.privacyMode === 'PUBLIC' ||
      (record.privacyMode === 'AGENCY_INTERNAL' && Boolean(activeStaffUser))
    ) {
      setIsUnlocked(true);
    } else {
      setIsUnlocked(false);
    }
  }, [trackingId, record?.id, record?.privacyMode, isWholeAgency, Boolean(activeStaffUser)]);

  // Pre-fill receiving person with logged-in staff name when convenient
  useEffect(() => {
    if (activeStaffUser) {
      setQlPerson((prev) => prev || activeStaffUser.name);
      setQlOffice((prev) => prev || activeStaffUser.office);
    }
  }, [activeStaffUser?.email]);

  // Anonymized External Scan Telemetry (ONLY when unauthenticated / external scanner view)
  useEffect(() => {
    if (!record) return;
    if (activeStaffUser) {
      recordedScanKeyRef.current = '';
      activeScanIdRef.current = null;
      return;
    }
    const viewKey = `${record.trackingId.toUpperCase()}::external`;
    if (recordedScanKeyRef.current === viewKey) return;
    recordedScanKeyRef.current = viewKey;
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const entry = storageService.recordExternalScan(
      record.trackingId,
      ua,
      record.privacyMode === 'PUBLIC'
    );
    activeScanIdRef.current = entry.id;
  }, [record?.id, record?.trackingId, record?.privacyMode, activeStaffUser]);

  // PIN brute-force lockout timer tick
  const currentPinAttempt = record
    ? storageService.getPinAttempt(record.trackingId)
    : undefined;
  const pinLockState = getPinLockState(currentPinAttempt, pinTick);

  useEffect(() => {
    if (!pinLockState.locked) return;
    const interval = window.setInterval(() => {
      setPinTick(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [pinLockState.locked]);

  // Load PDF Blob URL only once unlocked and verified/superseded with signed PDF
  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    setPdfPreviewUrl(null);

    if (
      record &&
      isUnlocked &&
      (record.status === 'VERIFIED_ACTIVE' || record.status === 'SUPERSEDED') &&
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

    const nowMs = Date.now();
    setPinTick(nowMs);
    const liveLock = getPinLockState(
      storageService.getPinAttempt(record.trackingId),
      nowMs
    );
    if (liveLock.locked) {
      setPinError(
        `Too many failed attempts. Verification locked for ${formatLockoutCountdown(
          liveLock.remainingMs
        )}.`
      );
      return;
    }

    if (!/^\d{6}$/.test(pinInput.trim())) {
      setPinError('Please enter the 6-digit numeric Verification PIN.');
      return;
    }

    if (!verifyDocumentPin(record, pinInput)) {
      const existing = storageService.getPinAttempt(record.trackingId);
      const outcome = recordFailedPinAttempt(existing, nowMs);
      storageService.setPinAttempt(record.trackingId, outcome.nextEntry);

      if (outcome.newlyLocked) {
        storageService.appendAuditLog({
          actorEmail: 'public-qr-scanner',
          actorRole: 'STAFF',
          actionType: 'PIN_LOCKOUT_TRIGGERED',
          trackingId: record.trackingId,
          targetSummary: `PIN Brute-Force Lockout (${record.trackingId})`,
          details: `${MAX_PIN_ATTEMPTS} consecutive failed PIN verification attempts triggered a 15-minute cooldown on ${record.trackingId}.`,
        });
        setPinError(
          `Too many failed attempts. Verification locked for ${formatLockoutCountdown(
            outcome.lockState.remainingMs
          )}.`
        );
      } else {
        setPinError(
          `Incorrect Verification PIN (${outcome.lockState.attemptsRemaining} ${
            outcome.lockState.attemptsRemaining === 1 ? 'attempt' : 'attempts'
          } remaining before 15-minute lockout).`
        );
      }
      return;
    }

    // Valid PIN: reset brute-force counter & mark scan as pin_verified
    storageService.setPinAttempt(record.trackingId, null);
    if (activeScanIdRef.current) {
      storageService.markScanPinVerified(activeScanIdRef.current);
    }
    setIsUnlocked(true);
  }

  async function handleQuickLogPhotoChange(file: File | null) {
    if (!file) {
      setQlPhoto(null);
      return;
    }
    const bytes = await file.arrayBuffer();
    setQlPhoto({
      name: file.name,
      mimeType: file.type || 'image/jpeg',
      bytes,
    });
  }

  async function handleQuickAcknowledge() {
    if (!record || !activeStaffUser) return;
    setQlError('');
    setQlSuccess('');
    setQlSubmitting(true);
    try {
      const updated = acknowledgeOfficialReceipt(record, activeStaffUser);
      storageService.saveDocument(updated);
      storageService.appendAuditLog({
        actorEmail: activeStaffUser.email,
        actorRole: activeStaffUser.role,
        actionType: 'RECEIPT_ACKNOWLEDGED',
        trackingId: record.trackingId,
        targetSummary: `${activeStaffUser.office_code} — ${activeStaffUser.office_name}`,
        details: `Mobile QR Quick-Ack stamped by ${activeStaffUser.name} (${activeStaffUser.office_code}).`,
      });
      onRecordUpdated?.(updated);
      setQlSuccess(
        `Official receipt acknowledged for ${activeStaffUser.office_code}.`
      );
      setTimeout(() => setQlSuccess(''), 3500);
    } catch (err) {
      setQlError(
        err instanceof Error ? err.message : 'Unable to acknowledge receipt.'
      );
    } finally {
      setQlSubmitting(false);
    }
  }

  async function handleQuickLogSubmit(e: FormEvent) {
    e.preventDefault();
    if (!record || !activeStaffUser) return;
    setQlError('');
    setQlSuccess('');

    const useAgencyUnit =
      isWholeAgency && qlDispatchMode === 'AGENCY_UNIT' && activeUnits.length > 0;
    const chosenTargetUnit = useAgencyUnit
      ? activeUnits.find((u) => u.id === qlTargetUnitId)
      : undefined;

    if (useAgencyUnit && !chosenTargetUnit) {
      setQlError('Please select a destination agency division.');
      return;
    }

    if (!useAgencyUnit && (!qlOffice.trim() || !qlPerson.trim())) {
      setQlError(
        'Recipient Office / Division and Name of Receiving Person are required.'
      );
      return;
    }

    setQlSubmitting(true);
    try {
      let proofImageId: string | undefined;
      let proofImageName: string | undefined;
      if (qlPhoto) {
        proofImageId = `${record.id}-qproof-${Date.now().toString(36)}`;
        await storageService.saveBlob(
          proofImageId,
          qlPhoto.bytes,
          qlPhoto.mimeType,
          qlPhoto.name
        );
        proofImageName = qlPhoto.name;
      }

      const nowIso = new Date().toISOString();
      const fromUnit =
        agencyUnits.find((u) => u.id === activeStaffUser.office_id) ?? null;

      let updated: DocumentRecord;
      let targetSummaryLabel = qlOffice.trim();

      if (useAgencyUnit && chosenTargetUnit) {
        targetSummaryLabel = `${chosenTargetUnit.code} — ${chosenTargetUnit.name}`;
        updated = dispatchToAgencyUnit(
          record,
          chosenTargetUnit,
          {
            receivingPerson:
              qlPerson.trim() ||
              chosenTargetUnit.head_name ||
              `${chosenTargetUnit.code} Receiving Desk`,
            receivedAt: nowIso,
            actionStatus: qlStatus,
            remarks: qlRemarks.trim(),
            encodedBy: activeStaffUser.name,
            loggedByEmail: activeStaffUser.email,
            loggedByRole: activeStaffUser.role,
            proofImageId,
            proofImageName,
          },
          fromUnit,
          nowIso
        );
      } else if (isWholeAgency) {
        updated = dispatchToExternalHybrid(
          record,
          {
            recipientOffice: qlOffice.trim(),
            receivingPerson: qlPerson.trim(),
            receivedAt: nowIso,
            actionStatus: qlStatus,
            remarks: qlRemarks.trim(),
            encodedBy: activeStaffUser.name,
            loggedByEmail: activeStaffUser.email,
            loggedByRole: activeStaffUser.role,
            proofImageId,
            proofImageName,
          },
          fromUnit,
          nowIso
        );
      } else {
        updated = appendCustodyLog(
          record,
          {
            recipientOffice: qlOffice.trim(),
            receivingPerson: qlPerson.trim(),
            receivedAt: nowIso,
            actionStatus: qlStatus,
            remarks: qlRemarks.trim(),
            encodedBy: activeStaffUser.name,
            loggedByEmail: activeStaffUser.email,
            loggedByRole: activeStaffUser.role,
            proofImageId,
            proofImageName,
          },
          nowIso
        );
      }

      storageService.saveDocument(updated);
      storageService.appendAuditLog({
        actorEmail: activeStaffUser.email,
        actorRole: activeStaffUser.role,
        actionType: 'CUSTODY_LOGGED',
        trackingId: record.trackingId,
        targetSummary: targetSummaryLabel,
        details: `Staff Quick-Log via QR scan: ${qlStatus} (${targetSummaryLabel}).`,
      });
      onRecordUpdated?.(updated);

      setQlRemarks('');
      setQlPhoto(null);
      setQlSuccess(`Recorded "${qlStatus}" at ${targetSummaryLabel}.`);
      setTimeout(() => setQlSuccess(''), 3500);
    } catch (err) {
      setQlError(
        err instanceof Error ? err.message : 'Unable to append custody handoff.'
      );
    } finally {
      setQlSubmitting(false);
    }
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

  const latestActiveDoc =
    record.status === 'SUPERSEDED'
      ? resolveLatestActiveRevision(record, allDocuments)
      : record;
  const supersededTargetId =
    record.supersededById && latestActiveDoc.trackingId !== record.trackingId
      ? latestActiveDoc.trackingId
      : record.supersededById;
  const supersededTargetRev = supersededTargetId
    ? getRevisionNumber(supersededTargetId)
    : 0;
  const revisionAncestors = getRevisionAncestors(record, allDocuments);

  const outdatedPaperBanner =
    record.status === 'SUPERSEDED' && supersededTargetId ? (
      <section
        role="alert"
        aria-label="Outdated Document Revision Warning"
        className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs"
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
              Outdated Paper / Superseded Version
            </div>
            <p className="text-sm font-bold text-amber-950 mt-0.5 leading-snug">
              Superseded by Revision {supersededTargetRev || 1} on{' '}
              {record.supersededAt
                ? new Date(record.supersededAt).toLocaleDateString('en-PH', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })
                : 'record update'}{' '}
              — Tap here to view the active version
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onOpenVerify?.(supersededTargetId)}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-xl transition-colors cursor-pointer"
        >
          <GitBranchPlus className="w-4 h-4" aria-hidden="true" />
          <span>View Active Revision ({supersededTargetId})</span>
        </button>
      </section>
    ) : null;

  const staffQuickLogDrawer = activeStaffUser ? (
    <section
      aria-label="Staff Quick-Log Handoff Drawer"
      className="bg-slate-900 text-white rounded-2xl border border-slate-800 overflow-hidden shadow-md"
    >
      <button
        type="button"
        aria-expanded={isQuickLogOpen}
        onClick={() => setIsQuickLogOpen((prev) => !prev)}
        className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/70 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0">
            <UserCheck className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-white leading-tight">
              Staff Quick-Log: Record Handoff / Receiving
            </div>
            <div className="text-[11px] text-slate-300 break-words mt-0.5">
              Signed in as {activeStaffUser.email} ({activeStaffUser.office_code} · {activeStaffUser.role})
            </div>
          </div>
        </div>
        {isQuickLogOpen ? (
          <ChevronUp className="w-5 h-5 text-slate-300 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-5 h-5 text-slate-300 shrink-0" aria-hidden="true" />
        )}
      </button>

      {isQuickLogOpen && (
        <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-slate-800 bg-white text-slate-900">
          {!canAddCustodyLog(record) ? (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
              {record.status === 'SUPERSEDED'
                ? `This version is SUPERSEDED by ${record.supersededById}. Switch to the active revision to log new handoffs.`
                : 'Complete Stage 3 PNPKI signature verification in the Staff Portal before recording handoffs.'}
            </div>
          ) : (
            <form onSubmit={handleQuickLogSubmit} className="space-y-3 pt-2">
              {showQuickAck && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-2">
                  <div className="text-xs font-semibold text-amber-950">
                    Pending Receipt Acknowledgment for{' '}
                    <strong>{activeStaffUser.office_code} — {activeStaffUser.office_name}</strong>
                  </div>
                  <button
                    type="button"
                    disabled={qlSubmitting}
                    onClick={handleQuickAcknowledge}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>Acknowledge Official Receipt</span>
                  </button>
                </div>
              )}

              {qlError && (
                <div
                  role="alert"
                  className="p-2.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
                >
                  {qlError}
                </div>
              )}
              {qlSuccess && (
                <div
                  role="status"
                  className="p-2.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2"
                >
                  <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{qlSuccess}</span>
                </div>
              )}

              {isWholeAgency && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setQlDispatchMode('AGENCY_UNIT')}
                    className={`px-3 py-2 text-xs rounded-lg border text-center cursor-pointer ${
                      qlDispatchMode === 'AGENCY_UNIT'
                        ? 'border-slate-900 bg-slate-900 text-white font-semibold'
                        : 'border-slate-300 bg-slate-50 text-slate-700'
                    }`}
                  >
                    Agency Division
                  </button>
                  <button
                    type="button"
                    onClick={() => setQlDispatchMode('EXTERNAL_HYBRID')}
                    className={`px-3 py-2 text-xs rounded-lg border text-center cursor-pointer ${
                      qlDispatchMode === 'EXTERNAL_HYBRID'
                        ? 'border-slate-900 bg-slate-900 text-white font-semibold'
                        : 'border-slate-300 bg-slate-50 text-slate-700'
                    }`}
                  >
                    External / Hybrid
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {isWholeAgency &&
                qlDispatchMode === 'AGENCY_UNIT' &&
                flatActiveUnits.length > 0 ? (
                  <div>
                    <label
                      htmlFor="ql-target-unit"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Destination Agency Division *
                    </label>
                    <select
                      id="ql-target-unit"
                      value={qlTargetUnitId}
                      onChange={(e) => setQlTargetUnitId(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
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
                      htmlFor="ql-office"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Recipient Office / Division *
                    </label>
                    <input
                      id="ql-office"
                      type="text"
                      value={qlOffice}
                      onChange={(e) => setQlOffice(e.target.value)}
                      placeholder="e.g., External / DBM Regional Office"
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
                      required
                    />
                  </div>
                )}
                <div>
                  <label
                    htmlFor="ql-person"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Name of Receiving Person{' '}
                    {!(isWholeAgency && qlDispatchMode === 'AGENCY_UNIT') && '*'}
                  </label>
                  <input
                    id="ql-person"
                    type="text"
                    value={qlPerson}
                    onChange={(e) => setQlPerson(e.target.value)}
                    placeholder={
                      isWholeAgency && qlDispatchMode === 'AGENCY_UNIT'
                        ? 'Optional (defaults to Unit Head)'
                        : 'e.g., Clarissa M. Bautista'
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
                    required={!(isWholeAgency && qlDispatchMode === 'AGENCY_UNIT')}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="ql-status"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Action Status
                  </label>
                  <select
                    id="ql-status"
                    value={qlStatus}
                    onChange={(e) =>
                      setQlStatus(e.target.value as CustodyActionStatus)
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    {QUICK_LOG_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ql-photo"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Wet-Ink Logbook Photo
                  </label>
                  <label
                    htmlFor="ql-photo"
                    className="w-full min-h-[44px] px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-xl flex items-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {qlPhoto ? qlPhoto.name : 'Capture / Attach Photo'}
                    </span>
                    <input
                      id="ql-photo"
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="sr-only"
                      onChange={(e) =>
                        handleQuickLogPhotoChange(e.target.files?.[0] ?? null)
                      }
                    />
                  </label>
                </div>
              </div>

              <div>
                <label
                  htmlFor="ql-remarks"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Remarks
                </label>
                <input
                  id="ql-remarks"
                  type="text"
                  value={qlRemarks}
                  onChange={(e) => setQlRemarks(e.target.value)}
                  placeholder="Optional routing or receiving note..."
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <button
                type="submit"
                disabled={qlSubmitting}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>
                  {qlSubmitting
                    ? 'Saving Handoff...'
                    : 'Log Custody Handoff Now'}
                </span>
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  ) : null;

  const projection = projectDocumentForPublicView(
    record,
    isUnlocked,
    officeSettings.unitTitle.trim() || officeSettings.officeName,
    Boolean(activeStaffUser)
  );

  // Case 2a: Agency Internal Gate (unauthenticated visitor)
  if (projection.isLockedByAgencyAuth) {
    return (
      <div className="space-y-5 pb-10">
        {outdatedPaperBanner}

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
            Agency Internal Document
          </h1>
          <p className="text-xs text-slate-300">
            Tracking ID{' '}
            <span className="font-mono font-semibold text-white tabular-nums">
              {projection.trackingId}
            </span>{' '}
            · Restricted to recognized agency staff
          </p>
        </header>

        <section
          aria-label="Agency Internal Access Gate"
          className="bg-white border border-indigo-200 rounded-2xl p-6 sm:p-8 space-y-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Agency Internal Document — Sign in with a recognized agency email to view.
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                This record is restricted to authenticated agency personnel. Document metadata, PDF attachments, and custody timeline are hidden from public QR scanners.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onRequestStaffLogin?.(record.trackingId)}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4" aria-hidden="true" />
            <span>Sign In with Agency Email</span>
          </button>
        </section>
      </div>
    );
  }

  // Case 2b: Locked Confidential Document (PIN_PROTECTED prior to PIN entry)
  if (projection.isLockedByPin) {
    return (
      <div className="space-y-5 pb-10">
        {staffQuickLogDrawer}
        {outdatedPaperBanner}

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
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                pinLockState.locked
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-amber-50 border-amber-200 text-amber-700'
              }`}
            >
              {pinLockState.locked ? (
                <ShieldAlert className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Lock className="w-5 h-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {pinLockState.locked
                  ? 'PIN Verification Temporarily Locked'
                  : 'Enter Verification PIN to View Document'}
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                {pinLockState.locked
                  ? 'Multiple consecutive incorrect PIN attempts were detected. Verification is temporarily disabled for security.'
                  : 'This confidential record is locked. Enter the 6-digit Verification PIN printed next to the QR code on the document to view signatory details and its custody timeline.'}
              </p>
            </div>
          </div>

          {pinLockState.locked && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 flex items-center gap-3 text-xs font-semibold"
            >
              <ShieldAlert className="w-5 h-5 text-rose-700 shrink-0" aria-hidden="true" />
              <span>
                Too many failed attempts. Verification locked for{' '}
                <span className="font-mono font-bold tabular-nums">
                  {formatLockoutCountdown(pinLockState.remainingMs)}
                </span>
              </span>
            </div>
          )}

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
                disabled={pinLockState.locked}
                autoComplete="one-time-code"
                value={pinInput}
                onChange={(e) =>
                  setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                placeholder="• • • • • •"
                className="w-full px-4 py-3 text-center text-xl font-mono font-bold tracking-[0.4em] border border-slate-300 rounded-xl bg-slate-50 focus:bg-white disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-slate-900 tabular-nums"
              />
            </div>

            {pinError && !pinLockState.locked && (
              <div
                role="alert"
                className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
              >
                {pinError}
              </div>
            )}

            <button
              type="submit"
              disabled={pinLockState.locked}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
            >
              <KeyRound className="w-4 h-4" aria-hidden="true" />
              <span>
                {pinLockState.locked
                  ? `Locked (${formatLockoutCountdown(pinLockState.remainingMs)})`
                  : 'Unlock Verified Document'}
              </span>
            </button>
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-10">
      {staffQuickLogDrawer}
      {outdatedPaperBanner}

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

      {/* Subtle Revision History Note on Active Revisions */}
      {revisionAncestors.length > 0 && (
        <section
          aria-label="Revision History"
          className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-700 flex flex-wrap items-center gap-2"
        >
          <GitBranchPlus className="w-4 h-4 text-slate-600 shrink-0" aria-hidden="true" />
          <span className="font-semibold text-slate-900">Revision History:</span>
          <span>Supersedes prior version(s):</span>
          {revisionAncestors.map((anc) => (
            <button
              key={anc.id}
              type="button"
              onClick={() => onOpenVerify?.(anc.trackingId)}
              className="font-mono font-semibold text-slate-900 underline underline-offset-2 hover:text-emerald-700 cursor-pointer"
            >
              {anc.trackingId}
            </button>
          ))}
        </section>
      )}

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
        <>
          {projection.trackingTrack === 'HARDCOPY_PHYSICAL' ? (
            /* Case 3b: Hardcopy Physical Document / Voucher Tracking */
            (() => {
              const dwell = computeDwellStatus(record);
              return (
                <section
                  aria-label="Hardcopy Document Tracking Status"
                  className="bg-indigo-50/80 border border-indigo-200 rounded-2xl p-5 sm:p-6 space-y-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-indigo-700 text-white flex items-center justify-center shrink-0">
                      <FolderKanban className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="text-base sm:text-lg font-bold text-indigo-950">
                        Hardcopy Document Track Verified
                      </h2>
                      <p className="text-xs text-indigo-900/90 mt-0.5 leading-relaxed">
                        Physical routing sticker registered by the issuing office. Custody handoffs are tracked via QR check-in without requiring a digital .p12 PDF.
                      </p>
                    </div>
                  </div>

                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3 border-t border-indigo-200/80 text-xs">
                    <div>
                      <dt className="text-indigo-800/80 font-medium">
                        Tracking Status
                      </dt>
                      <dd className="font-bold text-indigo-950 text-sm mt-0.5">
                        {projection.status === 'SUPERSEDED'
                          ? 'Superseded Archive'
                          : dwell.isCompleted
                          ? 'Completed / Released'
                          : 'Active Physical Routing'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-indigo-800/80 font-medium">
                        Certifying Officer / Signatory
                      </dt>
                      <dd className="font-bold text-indigo-950 text-sm mt-0.5">
                        {projection.designatedSignatory}
                      </dd>
                    </div>
                    {projection.payee && (
                      <div>
                        <dt className="text-indigo-800/80 font-medium">
                          Payee / Claimant
                        </dt>
                        <dd className="font-semibold text-indigo-950 mt-0.5">
                          {projection.payee}
                        </dd>
                      </div>
                    )}
                    {projection.amount && (
                      <div>
                        <dt className="text-indigo-800/80 font-medium">Amount</dt>
                        <dd className="font-mono font-bold text-indigo-950 mt-0.5 tabular-nums">
                          {projection.amount}
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt className="text-indigo-800/80 font-medium">
                        Issuing Office
                      </dt>
                      <dd className="font-semibold text-indigo-950 mt-0.5">
                        {projection.issuingOffice}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-indigo-800/80 font-medium">
                        Current Location & Dwell Time
                      </dt>
                      <dd className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        {dwell.isOverdue ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[11px]">
                            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                            <span>{dwell.summaryLabel}</span>
                          </span>
                        ) : (
                          <span className="font-semibold text-indigo-950">
                            {dwell.summaryLabel}
                          </span>
                        )}
                      </dd>
                    </div>
                  </dl>
                </section>
              );
            })()
          ) : (
            /* Case 4: Unlocked PNPKI Verified View */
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

                  {/* Clean Up-Front Summary */}
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3 border-t border-emerald-200/80 text-xs">
                    <div>
                      <dt className="text-emerald-800/80 font-medium">
                        Verified Status
                      </dt>
                      <dd className="font-bold text-emerald-950 text-sm mt-0.5">
                        {projection.status === 'SUPERSEDED'
                          ? 'Superseded (Archived Revision)'
                          : 'Verified & Active'}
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
                                handleCopyHash(
                                  projection.pnpkiMetadata!.sha256Hash
                                )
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
              {projection.signedPdfId && (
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
              )}
            </>
          )}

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
                        {formatUnitDisplayName(
                          entry.recipientOffice,
                          undefined,
                          agencyUnits
                        )}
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
