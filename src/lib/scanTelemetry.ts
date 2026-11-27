import type { ScanDeviceType, ScanLogEntry } from '../types/document';

export function detectScanDeviceType(userAgent: string = ''): ScanDeviceType {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) {
    return 'Mobile iOS';
  }
  if (/android/.test(ua)) {
    return 'Mobile Android';
  }
  return 'Desktop Browser';
}

export function createScanLogEntry(
  trackingId: string,
  userAgent: string = '',
  pinVerified: boolean = true,
  nowIso: string = new Date().toISOString()
): ScanLogEntry {
  return {
    id: `SCN-${Date.now().toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .slice(2, 6)
      .toUpperCase()}`,
    tracking_id: trackingId.trim().toUpperCase(),
    scanned_at: nowIso,
    device_type: detectScanDeviceType(userAgent),
    pin_verified: pinVerified,
  };
}

export function getScansForTrackingId(
  scanLogs: ScanLogEntry[],
  trackingId: string
): ScanLogEntry[] {
  const target = trackingId.trim().toUpperCase();
  return scanLogs
    .filter((entry) => entry.tracking_id.toUpperCase() === target)
    .sort((a, b) => Date.parse(b.scanned_at) - Date.parse(a.scanned_at));
}

export function countScansByTrackingId(scanLogs: ScanLogEntry[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const entry of scanLogs) {
    const key = entry.tracking_id.toUpperCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
