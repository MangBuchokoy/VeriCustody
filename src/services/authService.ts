import {
  ACCESS_DENIED_MESSAGE,
  DEFAULT_ACCESS_REGISTRY,
  findRecognizedUser,
  generateSixDigitOtp,
  isAdminOrSuperAdmin,
  normalizeEmail,
  removeAccessEntry,
  upsertAccessEntry,
} from '../lib/authRules';
import {
  bulkReassignUsersToUnit,
  DEFAULT_AGENCY_UNITS,
  syncUnitMetadataToRegistry,
} from '../lib/agencyDirectory';
import type {
  AccessRegistryEntry,
  AgencyUnit,
  AuthUserSession,
  UserRole,
} from '../types/document';

const ACCESS_REGISTRY_KEY = 'vericustody_access_registry_v2';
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
    if (this.memorySession) {
      const refreshed = findRecognizedUser(registry, this.memorySession.email);
      if (refreshed) {
        this.memorySession = {
          ...this.memorySession,
          name: refreshed.name,
          role: refreshed.role,
          office: refreshed.office,
          office_id: refreshed.office_id,
          office_code: refreshed.office_code,
          office_name: refreshed.office_name,
        };
        try {
          sessionStorage.setItem(
            AUTH_SESSION_KEY,
            JSON.stringify(this.memorySession)
          );
        } catch {
          // ignore
        }
      }
    }
  }

  resetAccessRegistry(): AccessRegistryEntry[] {
    localStorage.setItem(
      ACCESS_REGISTRY_KEY,
      JSON.stringify(DEFAULT_ACCESS_REGISTRY)
    );
    return DEFAULT_ACCESS_REGISTRY;
  }

  getCurrentSession(): AuthUserSession | null {
    const registry = this.getAccessRegistry();
    if (this.memorySession) {
      const recognized = findRecognizedUser(registry, this.memorySession.email);
      if (recognized) {
        this.memorySession = {
          email: recognized.email,
          name: recognized.name,
          role: recognized.role,
          office: recognized.office,
          office_id: recognized.office_id,
          office_code: recognized.office_code,
          office_name: recognized.office_name,
          loggedInAt: this.memorySession.loggedInAt,
        };
        return this.memorySession;
      }
    }
    try {
      const raw = sessionStorage.getItem(AUTH_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AuthUserSession;
        if (parsed?.email && parsed?.role) {
          const recognized = findRecognizedUser(registry, parsed.email);
          if (recognized) {
            const refreshed: AuthUserSession = {
              email: recognized.email,
              name: recognized.name,
              role: recognized.role,
              office: recognized.office,
              office_id: recognized.office_id,
              office_code: recognized.office_code,
              office_name: recognized.office_name,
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
      office_id: entry.office_id,
      office_code: entry.office_code,
      office_name: entry.office_name,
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
      throw new Error(
        'Please enter your account password (minimum 4 characters).'
      );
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
      throw new Error(
        'Invalid 6-digit OTP code. Please check your simulated GovMail code.'
      );
    }

    const entry = this.pendingChallenge.entry;
    this.pendingChallenge = null;
    return this.setSession(entry);
  }

  demoLoginByEmail(emailInput: string): AuthUserSession {
    const registry = this.getAccessRegistry();
    const match = findRecognizedUser(registry, emailInput);
    if (!match) {
      throw new Error(ACCESS_DENIED_MESSAGE);
    }
    this.pendingChallenge = null;
    return this.setSession(match);
  }

  demoLogin(targetRole: UserRole): AuthUserSession {
    const registry = this.getAccessRegistry();
    const preferredEmail =
      targetRole === 'SUPER_ADMIN'
        ? 'admin@office.gov.ph'
        : targetRole === 'ADMIN'
        ? 'head.fbd@office.gov.ph'
        : 'records@office.gov.ph';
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
    input: {
      email: string;
      name: string;
      role: UserRole;
      office?: string;
      office_id?: string;
    },
    actorSession: AuthUserSession,
    units: AgencyUnit[] = DEFAULT_AGENCY_UNITS
  ): AccessRegistryEntry[] {
    if (!isAdminOrSuperAdmin(actorSession.role)) {
      throw new Error(
        'Administrator permission required to modify the access list.'
      );
    }
    const updated = upsertAccessEntry(
      this.getAccessRegistry(),
      input,
      actorSession.email,
      new Date().toISOString(),
      actorSession.role,
      actorSession.office_id,
      units
    );
    this.saveAccessRegistry(updated);
    return updated;
  }

  removeAllowedUser(
    targetEmail: string,
    actorSession: AuthUserSession
  ): AccessRegistryEntry[] {
    if (!isAdminOrSuperAdmin(actorSession.role)) {
      throw new Error(
        'Administrator permission required to remove users from the access list.'
      );
    }
    const updated = removeAccessEntry(
      this.getAccessRegistry(),
      targetEmail,
      actorSession.role,
      actorSession.office_id
    );
    this.saveAccessRegistry(updated);
    return updated;
  }

  syncUnitMetadata(updatedUnit: AgencyUnit): AccessRegistryEntry[] {
    const updated = syncUnitMetadataToRegistry(
      this.getAccessRegistry(),
      updatedUnit
    );
    this.saveAccessRegistry(updated);
    return updated;
  }

  reassignUsersFromUnit(
    fromUnitId: string,
    targetUnit: AgencyUnit
  ): { updatedRegistry: AccessRegistryEntry[]; movedCount: number } {
    const result = bulkReassignUsersToUnit(
      this.getAccessRegistry(),
      fromUnitId,
      targetUnit
    );
    this.saveAccessRegistry(result.updatedRegistry);
    return result;
  }
}

export const authService = new AuthService();
