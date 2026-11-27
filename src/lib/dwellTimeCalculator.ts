import type { AgencyUnit, DocumentRecord } from '../types/document';
import { formatDurationShort } from './dwellTime';
import { formatUnitDisplayName, resolveUnitByIdOrName } from './agencyDirectory';
import {
  getDocumentCurrentUnitId,
  getDocumentOriginUnitId,
  isDocumentCompleted,
} from './custodyRouting';

export type HealthTone = 'emerald' | 'amber' | 'rose';

export type BottleneckStatusLabel = 'Optimal' | 'Watch' | 'Bottleneck';

export interface DivisionDwellSegment {
  unitId: string | null;
  unitCode: string;
  unitName: string;
  displayName: string;
  enteredAt: string;
  exitedAt: string | null;
  elapsedMs: number;
  elapsedHours: number;
  formattedDuration: string;
  isCurrentHold: boolean;
  isOver48h: boolean;
  isPendingAck: boolean;
}

export interface DivisionPerformanceMetric {
  unitId: string;
  unitCode: string;
  unitName: string;
  displayName: string;
  unitType: AgencyUnit['unit_type'];
  headName: string;
  isActive: boolean;
  pendingAckCount: number;
  activeInDivisionCount: number;
  totalHeldCount: number;
  completedTurnsCount: number;
  avgDwellMs: number;
  avgDwellHours: number;
  avgDwellLabel: string;
  oldestSittingMs: number;
  oldestSittingLabel: string;
  oldestSittingDoc?: DocumentRecord;
  overdueCount: number;
  healthTone: HealthTone;
  statusBadge: BottleneckStatusLabel;
  heldDocuments: DocumentRecord[];
}

export interface StalledDocumentWatchItem {
  doc: DocumentRecord;
  holdingUnitId: string | null;
  holdingUnitCode: string;
  holdingUnitName: string;
  delayType: 'Awaiting Receipt Acknowledgment' | 'Pending Action Inside Division';
  dwellMs: number;
  dwellHours: number;
  dwellLabel: string;
}

export interface AgencyBottleneckAnalytics {
  agencyAvgDwellMs: number;
  agencyAvgDwellLabel: string;
  totalPendingInTransitCount: number;
  primaryBottleneckUnit: DivisionPerformanceMetric | null;
  clearanceRate48hPercent: number;
  divisionMetrics: DivisionPerformanceMetric[];
  topStalledWatchlist: StalledDocumentWatchItem[];
}

export function getHealthFromDwellHours(
  avgDwellHours: number,
  overdueCount = 0
): { healthTone: HealthTone; statusBadge: BottleneckStatusLabel } {
  if (avgDwellHours > 48 || overdueCount >= 3) {
    return { healthTone: 'rose', statusBadge: 'Bottleneck' };
  }
  if (avgDwellHours >= 24) {
    return { healthTone: 'amber', statusBadge: 'Watch' };
  }
  return { healthTone: 'emerald', statusBadge: 'Optimal' };
}

export function computeDivisionDwellBreakdown(
  doc: DocumentRecord,
  units: AgencyUnit[],
  nowMs: number = Date.now()
): DivisionDwellSegment[] {
  const logs = Array.isArray(doc.custodyLogs)
    ? [...doc.custodyLogs].sort(
        (a, b) => Date.parse(a.receivedAt) - Date.parse(b.receivedAt)
      )
    : [];

  const originUnitId = getDocumentOriginUnitId(doc, units) ?? null;
  const originUnit = resolveUnitByIdOrName(units, originUnitId, doc.issuingOffice);
  const completed = isDocumentCompleted(doc);
  const docEndMs =
    doc.status === 'SUPERSEDED' && doc.supersededAt
      ? Date.parse(doc.supersededAt)
      : nowMs;

  if (logs.length === 0) {
    const startMs = Date.parse(doc.createdAt);
    const elapsedMs = Number.isFinite(startMs)
      ? Math.max(0, (completed && Number.isFinite(docEndMs) ? docEndMs : nowMs) - startMs)
      : 0;
    const elapsedHours = elapsedMs / 3_600_000;
    const unitName = originUnit?.name || doc.issuingOffice;
    return [
      {
        unitId: originUnit?.id ?? originUnitId,
        unitCode: originUnit?.code || doc.originating_office_code || 'UNIT',
        unitName,
        displayName: formatUnitDisplayName(unitName, originUnit?.id, units),
        enteredAt: doc.createdAt,
        exitedAt: completed ? new Date(docEndMs).toISOString() : null,
        elapsedMs,
        elapsedHours,
        formattedDuration: formatDurationShort(elapsedMs),
        isCurrentHold: !completed,
        isOver48h: !completed && elapsedHours > 48,
        isPendingAck: Boolean(doc.pending_acknowledgment),
      },
    ];
  }

  const segments: DivisionDwellSegment[] = [];

  // Track initial holding period at originating office until the first log to another unit
  const firstLog = logs[0];
  const createdMs = Date.parse(doc.createdAt);
  const firstLogMs = Date.parse(firstLog.receivedAt);
  const firstUnit = resolveUnitByIdOrName(
    units,
    firstLog.target_office_id,
    firstLog.recipientOffice
  );

  if (
    Number.isFinite(createdMs) &&
    Number.isFinite(firstLogMs) &&
    firstLogMs > createdMs &&
    (!originUnit || !firstUnit || originUnit.id !== firstUnit.id)
  ) {
    const elapsedMs = firstLogMs - createdMs;
    const elapsedHours = elapsedMs / 3_600_000;
    const name = originUnit?.name || doc.issuingOffice;
    segments.push({
      unitId: originUnit?.id ?? originUnitId,
      unitCode: originUnit?.code || doc.originating_office_code || 'ORIG',
      unitName: name,
      displayName: formatUnitDisplayName(name, originUnit?.id, units),
      enteredAt: doc.createdAt,
      exitedAt: firstLog.receivedAt,
      elapsedMs,
      elapsedHours,
      formattedDuration: formatDurationShort(elapsedMs),
      isCurrentHold: false,
      isOver48h: elapsedHours > 48,
      isPendingAck: false,
    });
  }

  for (let i = 0; i < logs.length; i += 1) {
    const entry = logs[i];
    const nextEntry = logs[i + 1];
    const entryUnit = resolveUnitByIdOrName(
      units,
      entry.target_office_id,
      entry.recipientOffice
    );

    const startMs = Date.parse(entry.receivedAt);
    let endMs = nowMs;
    let isCurrentHold = false;

    if (nextEntry) {
      const nextMs = Date.parse(nextEntry.receivedAt);
      if (Number.isFinite(nextMs)) {
        endMs = nextMs;
      }
    } else if (completed) {
      endMs =
        doc.status === 'SUPERSEDED' && doc.supersededAt
          ? Date.parse(doc.supersededAt)
          : startMs;
    } else {
      isCurrentHold = true;
    }

    const elapsedMs =
      Number.isFinite(startMs) && Number.isFinite(endMs)
        ? Math.max(0, endMs - startMs)
        : 0;
    const elapsedHours = elapsedMs / 3_600_000;
    const unitName = entryUnit?.name || entry.recipientOffice;
    const unitCode =
      entryUnit?.code || entry.target_office_code || 'EXT';

    // Merge consecutive log entries in the same unit when one is Receipt Acknowledgment
    const prevSeg = segments[segments.length - 1];
    const sameUnitAsPrev =
      prevSeg &&
      ((prevSeg.unitId && entryUnit?.id && prevSeg.unitId === entryUnit.id) ||
        prevSeg.unitName.toLowerCase() === unitName.toLowerCase());

    if (
      sameUnitAsPrev &&
      (entry.actionStatus === 'Received & Acknowledged' ||
        entry.actionStatus === 'Received by Recipient' ||
        entry.actionStatus === 'Approved / Completed')
    ) {
      prevSeg.elapsedMs += elapsedMs;
      prevSeg.elapsedHours = prevSeg.elapsedMs / 3_600_000;
      prevSeg.formattedDuration = formatDurationShort(prevSeg.elapsedMs);
      prevSeg.exitedAt = nextEntry ? nextEntry.receivedAt : completed ? entry.receivedAt : null;
      prevSeg.isCurrentHold = isCurrentHold;
      prevSeg.isOver48h = prevSeg.elapsedHours > 48;
      prevSeg.isPendingAck = isCurrentHold && Boolean(doc.pending_acknowledgment);
    } else {
      segments.push({
        unitId: entryUnit?.id ?? entry.target_office_id ?? null,
        unitCode,
        unitName,
        displayName: formatUnitDisplayName(unitName, entryUnit?.id, units),
        enteredAt: entry.receivedAt,
        exitedAt: nextEntry ? nextEntry.receivedAt : completed ? entry.receivedAt : null,
        elapsedMs,
        elapsedHours,
        formattedDuration: formatDurationShort(elapsedMs),
        isCurrentHold,
        isOver48h: elapsedHours > 48,
        isPendingAck: isCurrentHold && Boolean(doc.pending_acknowledgment),
      });
    }
  }

  return segments;
}

export function formatDivisionDwellBreakdown(
  doc: DocumentRecord,
  units: AgencyUnit[],
  nowMs: number = Date.now()
): string {
  const segments = computeDivisionDwellBreakdown(doc, units, nowMs);
  if (segments.length === 0) return 'N/A';
  return segments
    .map((seg) => {
      const tag = seg.isCurrentHold
        ? seg.isPendingAck
          ? ' [Pending Ack]'
          : ' [Active Hold]'
        : '';
      return `${seg.unitCode}: ${seg.formattedDuration}${tag}`;
    })
    .join(' | ');
}

export function computeAgencyBottleneckAnalytics(
  documents: DocumentRecord[],
  units: AgencyUnit[],
  nowMs: number = Date.now()
): AgencyBottleneckAnalytics {
  const allSegmentsByUnitId = new Map<string, DivisionDwellSegment[]>();
  const heldDocsByUnitId = new Map<string, DocumentRecord[]>();
  const pendingAckByUnitId = new Map<string, number>();

  let totalPendingInTransitCount = 0;
  let totalHoldDurationMs = 0;
  let totalHoldSamples = 0;
  let clearedUnder48hCount = 0;
  let evaluableDocsCount = 0;

  const stalledCandidates: StalledDocumentWatchItem[] = [];

  for (const doc of documents) {
    const segments = computeDivisionDwellBreakdown(doc, units, nowMs);
    const completed = isDocumentCompleted(doc);

    if (!completed) {
      totalPendingInTransitCount += 1;
    }

    if (doc.status !== 'SUPERSEDED') {
      evaluableDocsCount += 1;
      const maxSegmentHours = segments.reduce(
        (max, seg) => Math.max(max, seg.elapsedHours),
        0
      );
      if (maxSegmentHours <= 48) {
        clearedUnder48hCount += 1;
      }
    }

    for (const seg of segments) {
      if (seg.unitId) {
        const arr = allSegmentsByUnitId.get(seg.unitId) ?? [];
        arr.push(seg);
        allSegmentsByUnitId.set(seg.unitId, arr);
      }
      if (seg.elapsedMs > 0) {
        totalHoldDurationMs += seg.elapsedMs;
        totalHoldSamples += 1;
      }
    }

    if (!completed) {
      const currentUnitId = getDocumentCurrentUnitId(doc, units);
      const currentUnit = currentUnitId
        ? units.find((u) => u.id === currentUnitId)
        : undefined;
      const currentSeg =
        segments.find((s) => s.isCurrentHold) ?? segments[segments.length - 1];
      const dwellMs = currentSeg ? currentSeg.elapsedMs : 0;
      const dwellHours = dwellMs / 3_600_000;

      if (currentUnitId) {
        const held = heldDocsByUnitId.get(currentUnitId) ?? [];
        held.push(doc);
        heldDocsByUnitId.set(currentUnitId, held);

        if (doc.pending_acknowledgment) {
          pendingAckByUnitId.set(
            currentUnitId,
            (pendingAckByUnitId.get(currentUnitId) ?? 0) + 1
          );
        }
      }

      stalledCandidates.push({
        doc,
        holdingUnitId: currentUnitId,
        holdingUnitCode:
          currentUnit?.code ||
          doc.pending_target_office_code ||
          currentSeg?.unitCode ||
          'EXT',
        holdingUnitName:
          currentUnit?.name ||
          doc.pending_target_office_name ||
          doc.current_office_name ||
          currentSeg?.unitName ||
          doc.issuingOffice,
        delayType: doc.pending_acknowledgment
          ? 'Awaiting Receipt Acknowledgment'
          : 'Pending Action Inside Division',
        dwellMs,
        dwellHours,
        dwellLabel: formatDurationShort(dwellMs),
      });
    }
  }

  const divisionMetrics: DivisionPerformanceMetric[] = units.map((unit) => {
    const segments = allSegmentsByUnitId.get(unit.id) ?? [];
    const heldDocs = heldDocsByUnitId.get(unit.id) ?? [];
    const pendingAckCount = pendingAckByUnitId.get(unit.id) ?? 0;
    const activeInDivisionCount = Math.max(0, heldDocs.length - pendingAckCount);

    const avgDwellMs =
      segments.length > 0
        ? Math.round(
            segments.reduce((sum, s) => sum + s.elapsedMs, 0) / segments.length
          )
        : 0;
    const avgDwellHours = avgDwellMs / 3_600_000;

    let oldestSittingMs = 0;
    let oldestSittingDoc: DocumentRecord | undefined;
    let overdueCount = 0;

    for (const hDoc of heldDocs) {
      const segs = computeDivisionDwellBreakdown(hDoc, units, nowMs);
      const currentHold =
        segs.find((s) => s.isCurrentHold) ?? segs[segs.length - 1];
      const ms = currentHold ? currentHold.elapsedMs : 0;
      const sla = hDoc.slaHours && hDoc.slaHours > 0 ? hDoc.slaHours : 72;
      if (ms / 3_600_000 >= sla || ms / 3_600_000 > 48) {
        overdueCount += 1;
      }
      if (ms >= oldestSittingMs) {
        oldestSittingMs = ms;
        oldestSittingDoc = hDoc;
      }
    }

    const { healthTone, statusBadge } = getHealthFromDwellHours(
      Math.max(avgDwellHours, oldestSittingMs / 3_600_000 > 48 ? avgDwellHours : 0),
      overdueCount
    );

    // Explicitly apply user spec thresholds: Optimal <24h, Watch 24h-48h, Bottleneck >48h or 3+ overdue
    const effectiveHours = avgDwellHours;
    const finalStatus = getHealthFromDwellHours(effectiveHours, overdueCount);

    return {
      unitId: unit.id,
      unitCode: unit.code,
      unitName: unit.name,
      displayName: formatUnitDisplayName(unit.name, unit.id, units),
      unitType: unit.unit_type,
      headName: unit.head_name || 'Unassigned',
      isActive: unit.is_active,
      pendingAckCount,
      activeInDivisionCount,
      totalHeldCount: heldDocs.length,
      completedTurnsCount: segments.filter((s) => !s.isCurrentHold).length,
      avgDwellMs,
      avgDwellHours: effectiveHours,
      avgDwellLabel:
        segments.length > 0 ? formatDurationShort(avgDwellMs) : '0m',
      oldestSittingMs,
      oldestSittingLabel:
        heldDocs.length > 0 ? formatDurationShort(oldestSittingMs) : '—',
      oldestSittingDoc,
      overdueCount,
      healthTone:
        heldDocs.length > 0 && oldestSittingMs / 3_600_000 > 48
          ? 'rose'
          : finalStatus.healthTone,
      statusBadge:
        heldDocs.length > 0 && oldestSittingMs / 3_600_000 > 48
          ? 'Bottleneck'
          : finalStatus.statusBadge,
      heldDocuments: heldDocs,
    };
  });

  const activeDivisionsWithWork = divisionMetrics
    .filter((d) => d.isActive && (d.totalHeldCount > 0 || d.avgDwellMs > 0))
    .sort((a, b) => b.avgDwellMs - a.avgDwellMs);

  const primaryBottleneckUnit =
    activeDivisionsWithWork[0] ??
    divisionMetrics.find((d) => d.isActive) ??
    null;

  const agencyAvgDwellMs =
    totalHoldSamples > 0 ? Math.round(totalHoldDurationMs / totalHoldSamples) : 0;

  const clearanceRate48hPercent =
    evaluableDocsCount > 0
      ? Math.round((clearedUnder48hCount / evaluableDocsCount) * 100)
      : 100;

  const topStalledWatchlist = stalledCandidates
    .sort((a, b) => b.dwellMs - a.dwellMs)
    .slice(0, 5);

  return {
    agencyAvgDwellMs,
    agencyAvgDwellLabel: formatDurationShort(agencyAvgDwellMs),
    totalPendingInTransitCount,
    primaryBottleneckUnit,
    clearanceRate48hPercent,
    divisionMetrics,
    topStalledWatchlist,
  };
}
