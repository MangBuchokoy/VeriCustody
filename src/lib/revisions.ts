import type { DocumentRecord } from '../types/document';

export function getBaseTrackingId(trackingId: string): string {
  return trackingId.trim().replace(/-R\d+$/i, '');
}

export function getRevisionNumber(trackingId: string): number {
  const match = trackingId.trim().match(/-R(\d+)$/i);
  if (!match) return 0;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function getNextRevisionTrackingId(
  currentTrackingId: string,
  existingTrackingIds: string[] = []
): string {
  const base = getBaseTrackingId(currentTrackingId);
  const existingUpper = new Set(existingTrackingIds.map((id) => id.trim().toUpperCase()));
  let maxRev = getRevisionNumber(currentTrackingId);

  const escapedBase = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const revRegex = new RegExp(`^${escapedBase}-R(\\d+)$`, 'i');

  for (const id of existingTrackingIds) {
    const m = id.trim().match(revRegex);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxRev) {
        maxRev = n;
      }
    }
  }

  let candidateRev = maxRev + 1;
  while (existingUpper.has(`${base}-R${candidateRev}`.toUpperCase())) {
    candidateRev += 1;
  }
  return `${base}-R${candidateRev}`;
}

export function canIssueRevision(record: DocumentRecord): boolean {
  return (
    record.status === 'VERIFIED_ACTIVE' ||
    record.status === 'HARDCOPY_ACTIVE'
  );
}

export function getRevisionAncestors<T extends { trackingId: string; supersedesId?: string }>(
  record: Pick<T, 'trackingId' | 'supersedesId'>,
  allDocs: T[]
): T[] {
  const byTracking = new Map<string, T>();
  for (const doc of allDocs) {
    byTracking.set(doc.trackingId.toUpperCase(), doc);
  }
  const ancestors: T[] = [];
  const visited = new Set<string>([record.trackingId.toUpperCase()]);
  let cursor = record.supersedesId;

  while (cursor) {
    const key = cursor.toUpperCase();
    if (visited.has(key)) break;
    visited.add(key);
    const parent = byTracking.get(key);
    if (!parent) break;
    ancestors.push(parent);
    cursor = parent.supersedesId;
  }

  return ancestors;
}

export function resolveLatestActiveRevision<
  T extends { trackingId: string; supersededById?: string }
>(record: T, allDocs: T[]): T {
  const byTracking = new Map<string, T>();
  for (const doc of allDocs) {
    byTracking.set(doc.trackingId.toUpperCase(), doc);
  }
  const visited = new Set<string>([record.trackingId.toUpperCase()]);
  let current = record;
  while (current.supersededById) {
    const key = current.supersededById.toUpperCase();
    if (visited.has(key)) break;
    visited.add(key);
    const next = byTracking.get(key);
    if (!next) break;
    current = next;
  }
  return current;
}

export function markRecordAsSuperseded(
  parent: DocumentRecord,
  childTrackingId: string,
  supersededAt: string = new Date().toISOString()
): DocumentRecord {
  if (!canIssueRevision(parent)) {
    throw new Error('Only active documents can be superseded by a new revision.');
  }
  return {
    ...parent,
    status: 'SUPERSEDED',
    supersededById: childTrackingId,
    supersededAt,
  };
}
