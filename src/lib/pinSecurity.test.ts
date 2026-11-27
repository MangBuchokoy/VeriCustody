import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatLockoutCountdown,
  getPinLockState,
  MAX_PIN_ATTEMPTS,
  PIN_LOCKOUT_MS,
  recordFailedPinAttempt,
} from './pinSecurity';

test('PIN brute-force lockout triggers after 5 failed attempts for 15 minutes and formats MM:SS', () => {
  const start = 1_700_000_000_000;
  let entry = undefined;

  for (let i = 1; i < MAX_PIN_ATTEMPTS; i += 1) {
    const res = recordFailedPinAttempt(entry, start + i * 1000);
    entry = res.nextEntry;
    assert.equal(res.newlyLocked, false);
    assert.equal(res.lockState.locked, false);
    assert.equal(res.lockState.attemptsRemaining, MAX_PIN_ATTEMPTS - i);
  }

  const fifth = recordFailedPinAttempt(entry, start + 5000);
  assert.equal(fifth.newlyLocked, true);
  assert.equal(fifth.lockState.locked, true);
  assert.equal(fifth.lockState.remainingMs, PIN_LOCKOUT_MS);
  assert.equal(formatLockoutCountdown(PIN_LOCKOUT_MS - 1000), '14:59');

  // Still locked 5 minutes later
  const midLock = getPinLockState(fifth.nextEntry, start + 5000 + 5 * 60_000);
  assert.equal(midLock.locked, true);
  assert.equal(formatLockoutCountdown(midLock.remainingMs), '10:00');

  // Unlocks automatically after 15 minutes
  const expired = getPinLockState(fifth.nextEntry, start + 5000 + PIN_LOCKOUT_MS + 1);
  assert.equal(expired.locked, false);
  assert.equal(expired.attemptsRemaining, MAX_PIN_ATTEMPTS);
});
