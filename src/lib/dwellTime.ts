import type { DocumentRecord } from '../types/document';

export const DEFAULT_SLA_HOURS = 72; // R.A. 11032 3-Day Simple Transaction Standard

export const SLA_PRESETS: Array<{ label: string; hours: number }> = [
  { label: '24 Hours (Urgent Voucher)', hours: 24 },
  { label: '3 Days (72h · R.A. 11032 Simple)', hours: 72 },
  { label: '7 Days (168h · R.A. 11032 Complex)', hours: 168 },
  { label: '20 Days (480h · Highly Technical)', hours: 480 },
];

export type DwellSeverity = 'normal' | 'warning' | 'overdue' | 'completed';

export interface DwellStatus {
  currentOffice: string;
  sinceIso: string;
  elapsedMs: number;
  elapsedHours: number;
  formattedDuration: string;
  slaHours: number;
  isWarning: boolean;
  isOverdue: boolean;
  isCompleted: boolean;
  severity: DwellSeverity;
  summaryLabel: string;
}

export function formatDurationShort(elapsedMs: number): string {
  const safeMs = Math.max(0, elapsedMs);
  const totalMinutes = Math.floor(safeMs / 60_000);
  if (totalMinutes < 1) {
    return '<1m';
  }
  const totalHours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;
  if (totalHours < 1) {
    return `${totalMinutes}m`;
  }
  if (totalHours < 24) {
    return remainingMinutes > 0
      ? `${totalHours}h ${remainingMinutes}m`
      : `${totalHours}h`;
  }
  const days = Math.floor(totalHours / 24);
  const remainingHours = totalHours % 24;
  return remainingHours > 0 ? `${days}d ${remainingHours}h` : `${days}d`;
}

export function computeDwellStatus(
  record: Pick<
    DocumentRecord,
    'issuingOffice' | 'createdAt' | 'lockedAt' | 'custodyLogs' | 'slaHours' | 'supersededAt'
  > & { status?: DocumentRecord['status'] },
  nowMs: number = Date.now()
): DwellStatus {
  const logs = Array.isArray(record.custodyLogs) ? record.custodyLogs : [];
  const latestLog = logs.length > 0 ? logs[logs.length - 1] : undefined;

  const isSuperseded = record.status === 'SUPERSEDED';
  const isCompleted = isSuperseded || latestLog?.actionStatus === 'Approved / Completed';
  const currentOffice = latestLog?.recipientOffice?.trim() || record.issuingOffice;
  const sinceIso =
    latestLog?.receivedAt || record.lockedAt || record.createdAt;

  const parsedSince = Date.parse(sinceIso);
  const elapsedMs = Number.isFinite(parsedSince)
    ? Math.max(0, nowMs - parsedSince)
    : 0;
  const elapsedHours = elapsedMs / 3_600_000;
  const formattedDuration = formatDurationShort(elapsedMs);
  const slaHours =
    record.slaHours && record.slaHours > 0
      ? record.slaHours
      : DEFAULT_SLA_HOURS;

  const isOverdue = !isCompleted && elapsedHours >= slaHours;
  const isWarning = !isCompleted && !isOverdue && elapsedHours >= slaHours * 0.75;

  const severity: DwellSeverity = isCompleted
    ? 'completed'
    : isOverdue
    ? 'overdue'
    : isWarning
    ? 'warning'
    : 'normal';

  const summaryLabel = isCompleted
    ? `Completed at ${currentOffice}`
    : `${formattedDuration} at ${currentOffice}`;

  return {
    currentOffice,
    sinceIso,
    elapsedMs,
    elapsedHours,
    formattedDuration,
    slaHours,
    isWarning,
    isOverdue,
    isCompleted,
    severity,
    summaryLabel,
  };
}
