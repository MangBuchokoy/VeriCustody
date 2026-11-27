import type { PinAttemptEntry } from '../types/document';

export const MAX_PIN_ATTEMPTS = 5;
export const PIN_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

export interface PinLockState {
  locked: boolean;
  remainingMs: number;
  failedCount: number;
  attemptsRemaining: number;
}

export function getPinLockState(
  entry: PinAttemptEntry | undefined,
  nowMs: number = Date.now()
): PinLockState {
  if (!entry) {
    return {
      locked: false,
      remainingMs: 0,
      failedCount: 0,
      attemptsRemaining: MAX_PIN_ATTEMPTS,
    };
  }

  if (entry.locked_until && entry.locked_until > nowMs) {
    return {
      locked: true,
      remainingMs: entry.locked_until - nowMs,
      failedCount: entry.count,
      attemptsRemaining: 0,
    };
  }

  // If a prior lockout expired, treat failedCount as 0 for fresh attempts
  if (entry.locked_until && entry.locked_until <= nowMs) {
    return {
      locked: false,
      remainingMs: 0,
      failedCount: 0,
      attemptsRemaining: MAX_PIN_ATTEMPTS,
    };
  }

  return {
    locked: false,
    remainingMs: 0,
    failedCount: entry.count,
    attemptsRemaining: Math.max(0, MAX_PIN_ATTEMPTS - entry.count),
  };
}

export function recordFailedPinAttempt(
  entry: PinAttemptEntry | undefined,
  nowMs: number = Date.now()
): { nextEntry: PinAttemptEntry; newlyLocked: boolean; lockState: PinLockState } {
  const current = getPinLockState(entry, nowMs);
  if (current.locked && entry) {
    return {
      nextEntry: entry,
      newlyLocked: false,
      lockState: current,
    };
  }

  const nextCount = current.failedCount + 1;
  if (nextCount >= MAX_PIN_ATTEMPTS) {
    const lockedUntil = nowMs + PIN_LOCKOUT_MS;
    const nextEntry: PinAttemptEntry = {
      count: nextCount,
      locked_until: lockedUntil,
    };
    return {
      nextEntry,
      newlyLocked: true,
      lockState: {
        locked: true,
        remainingMs: PIN_LOCKOUT_MS,
        failedCount: nextCount,
        attemptsRemaining: 0,
      },
    };
  }

  const nextEntry: PinAttemptEntry = {
    count: nextCount,
    locked_until: null,
  };
  return {
    nextEntry,
    newlyLocked: false,
    lockState: {
      locked: false,
      remainingMs: 0,
      failedCount: nextCount,
      attemptsRemaining: MAX_PIN_ATTEMPTS - nextCount,
    },
  };
}

export function formatLockoutCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
