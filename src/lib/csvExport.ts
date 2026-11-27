import type {
  AgencyUnit,
  DeploymentMode,
  DocumentRecord,
  ScanLogEntry,
} from '../types/document';
import { computeDwellStatus } from './dwellTime';
import { formatDivisionDwellBreakdown } from './dwellTimeCalculator';
import {
  computeDocumentTurnaround,
  flattenCustodyHistory,
  formatRevisionStatusLabel,
  formatSignatureStatusLabel,
} from './masterReport';
import { countScansByTrackingId } from './scanTelemetry';

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function generateMasterLogCsv(
  documents: DocumentRecord[],
  scanLogs: ScanLogEntry[] = [],
  nowMs: number = Date.now(),
  options?: {
    deploymentMode?: DeploymentMode;
    agencyUnits?: AgencyUnit[];
  }
): string {
  const scanCounts = countScansByTrackingId(scanLogs);
  const isWholeAgency = options?.deploymentMode === 'WHOLE_AGENCY';
  const units = options?.agencyUnits ?? [];

  const headers = [
    'Tracking ID',
    'Revision Status',
    'Reference No.',
    'Document Title',
    'Type',
    'Privacy Mode',
    'PNPKI Signatory',
    'Signature Status',
    'Total External Scans',
    'Created Date',
    'Latest Custody Status',
    'Turnaround Duration',
    ...(isWholeAgency ? ['Division Dwell-Time Breakdown'] : []),
    'Flattened Chain-of-Custody History',
  ];

  const rows = documents.map((doc) => {
    const latestLog =
      doc.custodyLogs.length > 0
        ? doc.custodyLogs[doc.custodyLogs.length - 1]
        : undefined;
    const turnaround = computeDocumentTurnaround(doc, nowMs);
    const totalScans = scanCounts.get(doc.trackingId.toUpperCase()) ?? 0;

    return [
      doc.trackingId,
      formatRevisionStatusLabel(doc),
      doc.referenceNumber,
      doc.title,
      doc.documentType,
      doc.privacyMode,
      doc.pnpkiMetadata?.signatoryCommonName || doc.designatedSignatory,
      formatSignatureStatusLabel(doc),
      totalScans,
      doc.createdAt,
      latestLog ? latestLog.actionStatus : 'No Custody Logs Yet',
      `${turnaround.formatted} (${turnaround.hoursLabel})`,
      ...(isWholeAgency ? [formatDivisionDwellBreakdown(doc, units, nowMs)] : []),
      flattenCustodyHistory(doc),
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function generateDocumentsCsv(
  documents: DocumentRecord[],
  nowMs: number = Date.now()
): string {
  const headers = [
    'Tracking ID',
    'Tracking Track',
    'Reference Number',
    'Document Title',
    'Document Type',
    'Issuing Office',
    'Designated Signatory',
    'Payee / Claimant',
    'Amount',
    'Person in Charge',
    'Privacy Mode',
    'Lifecycle Status',
    'Current Office',
    'Dwell Time',
    'SLA Status (R.A. 11032)',
    'Created At',
    'Custody Log Count',
    'Latest Custody Status',
    'Latest Recipient Office',
    'Latest Receiving Person',
    'Latest Custody Timestamp',
    'Latest Custody Remarks',
  ];

  const rows = documents.map((doc) => {
    const latestLog =
      doc.custodyLogs.length > 0
        ? doc.custodyLogs[doc.custodyLogs.length - 1]
        : undefined;
    const dwell = computeDwellStatus(doc, nowMs);
    const slaLabel = dwell.isCompleted
      ? 'COMPLETED'
      : dwell.isOverdue
      ? `OVERDUE (${dwell.slaHours}h SLA)`
      : dwell.isWarning
      ? `DUE SOON (${dwell.slaHours}h SLA)`
      : `ON TRACK (${dwell.slaHours}h SLA)`;

    return [
      doc.trackingId,
      doc.trackingTrack === 'HARDCOPY_PHYSICAL' ? 'HARDCOPY_PHYSICAL' : 'DIGITAL_PNPKI',
      doc.referenceNumber,
      doc.title,
      doc.documentType,
      doc.issuingOffice,
      doc.designatedSignatory,
      doc.payee || '',
      doc.amount || '',
      doc.personInCharge || doc.createdBy,
      doc.privacyMode,
      doc.status,
      dwell.currentOffice,
      dwell.formattedDuration,
      slaLabel,
      doc.createdAt,
      doc.custodyLogs.length,
      latestLog ? latestLog.actionStatus : 'No Custody Logs Yet',
      latestLog ? latestLog.recipientOffice : '',
      latestLog ? latestLog.receivingPerson : '',
      latestLog ? latestLog.receivedAt : '',
      latestLog ? latestLog.remarks : '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}
