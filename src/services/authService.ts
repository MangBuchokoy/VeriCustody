import {
  ACCESS_DENIED_MESSAGE,
  DEFAULT_ACCESS_REGISTRY,
  findRecognizedUser,
  generateSixDigitOtp,
  normalizeEmail,
  removeAccessEntry,
  upsertAccessEntry,
} from '../lib/authRules';
import type {
  AccessRegistryEntry,
  AuthUserSession,
  UserRole,
} from '../types/document';

const ACCESS_REGISTRY_KEY = 'vericustody_access_registry_v1';
const AUTH_SESSION_KEY = 'vericustody_auth_session_v1';

interface PendingOtpChallenge {
  email: string;
  otpCode: string;
  expiresAt: number;
  entry: AccessRegistryEntry;
}

class AuthService {
  private memorySession: AuthUserSession | null = null;
  private pendingChallenge: PendingOtpChallenge | null = null;

  getAccessRegistry(): AccessRegistryEntry[] {
    try {
      const raw = localStorage.getItem(ACCESS_REGISTRY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed as AccessRegistryEntry[];
        }
      }
    } catch {
      // fall through to seeded default
    }
    localStorage.setItem(
      ACCESS_REGISTRY_KEY,
      JSON.stringify(DEFAULT_ACCESS_REGISTRY)
    );
    return DEFAULT_ACCESS_REGISTRY;
  }

  saveAccessRegistry(registry: AccessRegistryEntry[]): void {
    localStorage.setItem(ACCESS_REGISTRY_KEY, JSON.stringify(registry));
  }

  getCurrentSession(): AuthUserSession | null {
    if (this.memorySession) {
      return this.memorySession;
    }
    try {
      const raw = sessionStorage.getItem(AUTH_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AuthUserSession;
        if (parsed?.email && parsed?.role) {
          // Re-verify against current access registry
          const recognized = findRecognizedUser(
            this.getAccessRegistry(),
            parsed.email
          );
          if (recognized) {
            const refreshed: AuthUserSession = {
              email: recognized.email,
              name: recognized.name,
              role: recognized.role,
              office: recognized.office,
              loggedInAt: parsed.loggedInAt,
            };
            this.memorySession = refreshed;
            return refreshed;
          }
          sessionStorage.removeItem(AUTH_SESSION_KEY);
        }
      }
    } catch {
      // ignore storage errors
    }
    return null;
  }

  private setSession(entry: AccessRegistryEntry): AuthUserSession {
    const session: AuthUserSession = {
      email: entry.email,
      name: entry.name,
      role: entry.role,
      office: entry.office,
      loggedInAt: new Date().toISOString(),
    };
    this.memorySession = session;
    try {
      sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    } catch {
      // ignore storage errors
    }
    return session;
  }

  initiateLogin(
    emailInput: string,
    passwordInput: string
  ): {
    email: string;
    role: UserRole;
    simulatedOtp: string;
  } {
    const email = normalizeEmail(emailInput);
    if (!email) {
      throw new Error('Please enter your official email address.');
    }
    if (!passwordInput || passwordInput.trim().length < 4) {
      throw new Error('Please enter your account password (minimum 4 characters).');
    }

    const registry = this.getAccessRegistry();
    const recognized = findRecognizedUser(registry, email);
    if (!recognized) {
      this.pendingChallenge = null;
      throw new Error(ACCESS_DENIED_MESSAGE);
    }

    const otpCode = generateSixDigitOtp();
    this.pendingChallenge = {
      email: recognized.email,
      otpCode,
      expiresAt: Date.now() + 5 * 60 * 1000,
      entry: recognized,
    };

    return {
      email: recognized.email,
      role: recognized.role,
      simulatedOtp: otpCode,
    };
  }

  verifyOtpAndCompleteLogin(
    emailInput: string,
    otpInput: string
  ): AuthUserSession {
    const email = normalizeEmail(emailInput);
    if (
      !this.pendingChallenge ||
      this.pendingChallenge.email !== email ||
      Date.now() > this.pendingChallenge.expiresAt
    ) {
      throw new Error('OTP session expired. Please sign in again.');
    }
    if (otpInput.trim() !== this.pendingChallenge.otpCode) {
      throw new Error('Invalid 6-digit OTP code. Please check your simulated GovMail code.');
    }

    const entry = this.pendingChallenge.entry;
    this.pendingChallenge = null;
    return this.setSession(entry);
  }

  demoLogin(targetRole: UserRole): AuthUserSession {
    const registry = this.getAccessRegistry();
    const preferredEmail =
      targetRole === 'ADMIN'
        ? 'admin@agency.example.gov.ph'
        : 'encoder@agency.example.gov.ph';
    const match =
      findRecognizedUser(registry, preferredEmail) ||
      registry.find((r) => r.role === targetRole);

    if (!match) {
      throw new Error(ACCESS_DENIED_MESSAGE);
    }
    this.pendingChallenge = null;
    return this.setSession(match);
  }

  logout(): void {
    this.memorySession = null;
    this.pendingChallenge = null;
    try {
      sessionStorage.removeItem(AUTH_SESSION_KEY);
    } catch {
      // ignore
    }
  }

  addOrUpdateAllowedUser(
    input: { email: string; name: string; role: UserRole; office: string },
    actorSession: AuthUserSession
  ): AccessRegistryEntry[] {
    if (actorSession.role !== 'ADMIN') {
      throw new Error('Administrator permission required to modify the access list.');
    }
    const updated = upsertAccessEntry(
      this.getAccessRegistry(),
      input,
      actorSession.email
    );
    this.saveAccessRegistry(updated);
    return updated;
  }

  removeAllowedUser(
    targetEmail: string,
    actorSession: AuthUserSession
  ): AccessRegistryEntry[] {
    if (actorSession.role !== 'ADMIN') {
      throw new Error('Administrator permission required to remove users from the access list.');
    }
    const updated = removeAccessEntry(this.getAccessRegistry(), targetEmail);
    this.saveAccessRegistry(updated);
    return updated;
  }
}

export const authService = new AuthService();
