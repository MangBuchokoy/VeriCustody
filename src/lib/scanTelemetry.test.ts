import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countScansByTrackingId,
  createScanLogEntry,
  detectScanDeviceType,
  getScansForTrackingId,
} from './scanTelemetry';

test('detectScanDeviceType classifies iOS, Android, and Desktop browsers', () => {
  assert.equal(
    detectScanDeviceType('Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X)'),
    'Mobile iOS'
  );
  assert.equal(
    detectScanDeviceType('Mozilla/5.0 (Linux; Android 14; Pixel 8)'),
    'Mobile Android'
  );
  assert.equal(
    detectScanDeviceType('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/128.0'),
    'Desktop Browser'
  );
});

test('createScanLogEntry, getScansForTrackingId, and countScansByTrackingId aggregate scans cleanly', () => {
  const s1 = createScanLogEntry(
    'doc-2026-8f92a',
    'iPhone',
    true,
    '2026-11-26T08:00:00.000Z'
  );
  const s2 = createScanLogEntry(
    'DOC-2026-8F92A',
    'Android',
    false,
    '2026-11-26T09:30:00.000Z'
  );
  const s3 = createScanLogEntry(
    'DOC-2026-3K71P',
    'Macintosh',
    true,
    '2026-11-26T10:00:00.000Z'
  );

  const logs = [s1, s2, s3];
  const filtered = getScansForTrackingId(logs, 'DOC-2026-8F92A');
  assert.equal(filtered.length, 2);
  assert.equal(filtered[0].device_type, 'Mobile Android'); // latest first

  const counts = countScansByTrackingId(logs);
  assert.equal(counts.get('DOC-2026-8F92A'), 2);
  assert.equal(counts.get('DOC-2026-3K71P'), 1);
});
