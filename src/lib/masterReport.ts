import type {
  AgencyUnit,
  DeploymentMode,
  DocumentRecord,
  ScanLogEntry,
} from '../types/document';
import { formatDurationShort } from './dwellTime';
import { computeAgencyBottleneckAnalytics } from './dwellTimeCalculator';
import { getRevisionNumber } from './revisions';
import { countScansByTrackingId } from './scanTelemetry';

export interface MasterReportSummary {
  totalDocuments: number;
  pnpkiVerifiedCount: number;
  hardcopyCount: number;
  supersededCount: number;
  averageTurnaroundMs: number;
  averageTurnaroundLabel: string;
  primaryBottleneckUnitLabel?: string;
  clearanceRate48hPercent?: number;
}

export interface DocumentTurnaroundInfo {
  elapsedMs: number;
  formatted: string;
  hoursLabel: string;
}

export function computeDocumentTurnaround(
  doc: DocumentRecord,
  nowMs: number = Date.now()
): DocumentTurnaroundInfo {
  const startMs = Date.parse(doc.createdAt);
  if (!Number.isFinite(startMs)) {
    return { elapsedMs: 0, formatted: '0m', hoursLabel: '0.0h' };
  }

  const latestLog =
    doc.custodyLogs.length > 0
      ? doc.custodyLogs[doc.custodyLogs.length - 1]
      : undefined;

  let endMs = nowMs;
  if (latestLog?.receivedAt) {
    const parsedLatest = Date.parse(latestLog.receivedAt);
    if (Number.isFinite(parsedLatest)) {
      endMs = parsedLatest;
    }
  } else if (doc.supersededAt) {
    const parsedSup = Date.parse(doc.supersededAt);
    if (Number.isFinite(parsedSup)) {
      endMs = parsedSup;
    }
  } else if (doc.lockedAt) {
    const parsedLocked = Date.parse(doc.lockedAt);
    if (Number.isFinite(parsedLocked)) {
      endMs = parsedLocked;
    }
  }

  const elapsedMs = Math.max(0, endMs - startMs);
  const hours = elapsedMs / 3_600_000;
  return {
    elapsedMs,
    formatted: formatDurationShort(elapsedMs),
    hoursLabel: `${hours.toFixed(1)}h`,
  };
}

export function formatRevisionStatusLabel(doc: DocumentRecord): string {
  const rev = getRevisionNumber(doc.trackingId);
  if (doc.status === 'SUPERSEDED') {
    return doc.supersededById
      ? `Superseded by ${doc.supersededById}`
      : 'Superseded';
  }
  if (rev > 0) {
    return doc.supersedesId
      ? `Revision ${rev} (Supersedes ${doc.supersedesId})`
      : `Revision ${rev}`;
  }
  return 'Original';
}

export function formatSignatureStatusLabel(doc: DocumentRecord): string {
  if (doc.status === 'SUPERSEDED') {
    return doc.pnpkiMetadata
      ? 'Superseded (Prior PNPKI Verified)'
      : 'Superseded';
  }
  if (doc.trackingTrack === 'HARDCOPY_PHYSICAL' || doc.status === 'HARDCOPY_ACTIVE') {
    return 'Hardcopy Wet-Ink Track';
  }
  if (doc.status === 'VERIFIED_ACTIVE') {
    return doc.pnpkiMetadata?.isSimulated
      ? 'PNPKI Simulated Test Verified'
      : 'PKCS#7 Verified (GovCA)';
  }
  return 'Pending PNPKI Signature';
}

export function flattenCustodyHistory(doc: DocumentRecord): string {
  if (!doc.custodyLogs || doc.custodyLogs.length === 0) {
    return 'No custody events logged';
  }
  return doc.custodyLogs
    .map((entry, idx) => {
      const ts = entry.receivedAt ? entry.receivedAt.slice(0, 16).replace('T', ' ') : '';
      const correction = entry.correctsLogId ? ` [Correction for ${entry.correctsLogId}]` : '';
      const remark = entry.remarks ? ` — ${entry.remarks}` : '';
      return `[${idx + 1}] ${ts} | ${entry.actionStatus} | ${entry.recipientOffice} (${entry.receivingPerson})${correction}${remark}`;
    })
    .join(' || ');
}

export function computeMasterReportSummary(
  documents: DocumentRecord[],
  scanLogs: ScanLogEntry[] = [],
  nowMs: number = Date.now(),
  options?: {
    deploymentMode?: DeploymentMode;
    agencyUnits?: AgencyUnit[];
  }
): MasterReportSummary & { scanCounts: Map<string, number> } {
  const totalDocuments = documents.length;
  const pnpkiVerifiedCount = documents.filter(
    (d) => d.status === 'VERIFIED_ACTIVE'
  ).length;
  const hardcopyCount = documents.filter(
    (d) => d.status === 'HARDCOPY_ACTIVE'
  ).length;
  const supersededCount = documents.filter(
    (d) => d.status === 'SUPERSEDED'
  ).length;

  let totalMs = 0;
  for (const doc of documents) {
    totalMs += computeDocumentTurnaround(doc, nowMs).elapsedMs;
  }
  const averageTurnaroundMs =
    totalDocuments > 0 ? Math.round(totalMs / totalDocuments) : 0;

  let primaryBottleneckUnitLabel: string | undefined;
  let clearanceRate48hPercent: number | undefined;

  if (options?.deploymentMode === 'WHOLE_AGENCY' && options.agencyUnits?.length) {
    const analytics = computeAgencyBottleneckAnalytics(
      documents,
      options.agencyUnits,
      nowMs
    );
    primaryBottleneckUnitLabel = analytics.primaryBottleneckUnit
      ? `${analytics.primaryBottleneckUnit.unitCode} — ${analytics.primaryBottleneckUnit.unitName} (${analytics.primaryBottleneckUnit.avgDwellLabel} avg)`
      : 'None';
    clearanceRate48hPercent = analytics.clearanceRate48hPercent;
  }

  return {
    totalDocuments,
    pnpkiVerifiedCount,
    hardcopyCount,
    supersededCount,
    averageTurnaroundMs,
    averageTurnaroundLabel:
      totalDocuments > 0 ? formatDurationShort(averageTurnaroundMs) : '0m',
    primaryBottleneckUnitLabel,
    clearanceRate48hPercent,
    scanCounts: countScansByTrackingId(scanLogs),
  };
}
