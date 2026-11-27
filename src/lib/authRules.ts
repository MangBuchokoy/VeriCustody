import type {
  AccessRegistryEntry,
  AgencyUnit,
  AuthUserSession,
  UserRole,
} from '../types/document';
import { DEFAULT_AGENCY_UNITS } from './agencyDirectory';

export const ACCESS_DENIED_MESSAGE =
  "Access Denied: Your email is not registered in this office's access list. Contact your Office Administrator.";

export const DEFAULT_ACCESS_REGISTRY: AccessRegistryEntry[] = [
  {
    email: 'admin@office.gov.ph',
    name: 'Dir. Maria Elena R. Santos',
    role: 'SUPER_ADMIN',
    office: 'Office of the Director',
    office_id: 'unit-od',
    office_code: 'OD',
    office_name: 'Office of the Director',
    addedAt: '2026-11-01T08:00:00.000Z',
    addedBy: 'system',
  },
  {
    email: 'head.fbd@office.gov.ph',
    name: 'Grace T. Villalobos, CPA',
    role: 'ADMIN',
    office: 'Finance & Budget Division',
    office_id: 'unit-fbd',
    office_code: 'FBD',
    office_name: 'Finance & Budget Division',
    addedAt: '2026-11-01T08:00:00.000Z',
    addedBy: 'admin@office.gov.ph',
  },
  {
    email: 'records@office.gov.ph',
    name: 'Clarissa M. Bautista',
    role: 'STAFF',
    office: 'Records & Communications Unit',
    office_id: 'unit-rcu',
    office_code: 'RCU',
    office_name: 'Records & Communications Unit',
    addedAt: '2026-11-01T08:00:00.000Z',
    addedBy: 'admin@office.gov.ph',
  },
  {
    email: 'clerk.od@office.gov.ph',
    name: 'Rafael D. Mendoza',
    role: 'STAFF',
    office: 'Office of the Director',
    office_id: 'unit-od',
    office_code: 'OD',
    office_name: 'Office of the Director',
    addedAt: '2026-11-01T08:00:00.000Z',
    addedBy: 'admin@office.gov.ph',
  },
];

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailSyntax(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));
}

export function isAdminOrSuperAdmin(role?: UserRole | null): boolean {
  return role === 'SUPER_ADMIN' || role === 'ADMIN';
}

export function findRecognizedUser(
  registry: AccessRegistryEntry[],
  email: string
): AccessRegistryEntry | null {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  return (
    registry.find((entry) => normalizeEmail(entry.email) === normalized) ?? null
  );
}

export function generateSixDigitOtp(): string {
  const num = 100000 + Math.floor(Math.random() * 900000);
  return String(num);
}

export type AppRoute =
  | { name: 'verify'; trackingId: string }
  | { name: 'login' }
  | { name: 'dashboard' }
  | { name: 'dashboard-new' }
  | { name: 'dashboard-doc'; docId: string }
  | { name: 'dashboard-analytics' }
  | { name: 'dashboard-admin' };

export function parseAppRoute(hash: string): AppRoute {
  const clean = hash.replace(/^#/, '');
  const verifyMatch = clean.match(/^\/verify\/([^/?#]+)/i);
  if (verifyMatch) {
    return { name: 'verify', trackingId: decodeURIComponent(verifyMatch[1]) };
  }
  if (/^\/login\/?$/i.test(clean)) {
    return { name: 'login' };
  }
  if (/^\/dashboard\/new\/?$/i.test(clean)) {
    return { name: 'dashboard-new' };
  }
  if (/^\/dashboard\/analytics\/?$/i.test(clean)) {
    return { name: 'dashboard-analytics' };
  }
  if (/^\/dashboard\/admin\/?$/i.test(clean)) {
    return { name: 'dashboard-admin' };
  }
  const docMatch = clean.match(/^\/dashboard\/documents\/([^/?#]+)/i);
  if (docMatch) {
    return { name: 'dashboard-doc', docId: decodeURIComponent(docMatch[1]) };
  }
  if (/^\/dashboard\/?$/i.test(clean)) {
    return { name: 'dashboard' };
  }
  return { name: 'dashboard' };
}

export function canAccessRoute(
  session: AuthUserSession | null,
  route: AppRoute
): { allowed: boolean; redirectTo?: string; reason?: string } {
  if (route.name === 'verify') {
    return { allowed: true };
  }
  if (route.name === 'login') {
    if (session) {
      return { allowed: false, redirectTo: '#/dashboard' };
    }
    return { allowed: true };
  }
  if (!session) {
    return {
      allowed: false,
      redirectTo: '#/login',
      reason: 'Authentication required for internal office routes.',
    };
  }
  if (
    (route.name === 'dashboard-admin' || route.name === 'dashboard-analytics') &&
    !isAdminOrSuperAdmin(session.role)
  ) {
    return {
      allowed: false,
      redirectTo: '#/dashboard',
      reason: 'Unit Administrator or Super Admin role required for this view.',
    };
  }
  return { allowed: true };
}

export function resolveUnitForAccessInput(
  input: {
    office_id?: string;
    office_code?: string;
    office_name?: string;
    office?: string;
  },
  units: AgencyUnit[] = DEFAULT_AGENCY_UNITS
): { office_id: string; office_code: string; office_name: string; office: string } {
  if (input.office_id) {
    const byId = units.find((u) => u.id === input.office_id);
    if (byId) {
      return {
        office_id: byId.id,
        office_code: byId.code,
        office_name: byId.name,
        office: byId.name,
      };
    }
  }
  const nameOrCode = (input.office_name || input.office || input.office_code || '')
    .trim()
    .toLowerCase();
  if (nameOrCode) {
    const matched = units.find(
      (u) =>
        u.name.trim().toLowerCase() === nameOrCode ||
        u.code.trim().toLowerCase() === nameOrCode
    );
    if (matched) {
      return {
        office_id: matched.id,
        office_code: matched.code,
        office_name: matched.name,
        office: matched.name,
      };
    }
  }
  const fallback = units.find((u) => u.is_active) ?? units[0] ?? DEFAULT_AGENCY_UNITS[0];
  return {
    office_id: input.office_id || fallback.id,
    office_code: input.office_code || fallback.code,
    office_name: input.office_name || input.office || fallback.name,
    office: input.office || input.office_name || fallback.name,
  };
}

export function upsertAccessEntry(
  registry: AccessRegistryEntry[],
  input: {
    email: string;
    name: string;
    role: UserRole;
    office?: string;
    office_id?: string;
    office_code?: string;
    office_name?: string;
  },
  actorEmail: string,
  nowIso: string = new Date().toISOString(),
  actorRole: UserRole = 'SUPER_ADMIN',
  actorOfficeId?: string,
  units: AgencyUnit[] = DEFAULT_AGENCY_UNITS
): AccessRegistryEntry[] {
  const normalized = normalizeEmail(input.email);
  if (!isValidEmailSyntax(normalized)) {
    throw new Error('Please enter a valid email address.');
  }
  const name = input.name.trim() || normalized.split('@')[0];
  const resolvedUnit = resolveUnitForAccessInput(input, units);

  if (actorRole === 'ADMIN') {
    if (input.role === 'SUPER_ADMIN') {
      throw new Error('Only a Super Admin can grant the SUPER_ADMIN role.');
    }
    if (actorOfficeId && resolvedUnit.office_id !== actorOfficeId) {
      throw new Error('Unit Admins can only manage staff within their own assigned unit.');
    }
  }

  const existingIndex = registry.findIndex(
    (item) => normalizeEmail(item.email) === normalized
  );

  if (existingIndex >= 0) {
    const existing = registry[existingIndex];
    if (actorRole === 'ADMIN') {
      if (existing.role === 'SUPER_ADMIN') {
        throw new Error('Unit Admins cannot modify a Super Admin account.');
      }
      if (actorOfficeId && existing.office_id !== actorOfficeId) {
        throw new Error('Unit Admins cannot modify staff outside their assigned unit.');
      }
    }
    if (existing.role === 'SUPER_ADMIN' && input.role !== 'SUPER_ADMIN') {
      const superAdminCount = registry.filter((r) => r.role === 'SUPER_ADMIN').length;
      if (superAdminCount <= 1) {
        throw new Error('Cannot demote the last remaining Super Administrator.');
      }
    }
    return registry.map((item, idx) =>
      idx === existingIndex
        ? {
            ...item,
            email: normalized,
            name,
            role: input.role,
            office: resolvedUnit.office,
            office_id: resolvedUnit.office_id,
            office_code: resolvedUnit.office_code,
            office_name: resolvedUnit.office_name,
          }
        : item
    );
  }

  return [
    ...registry,
    {
      email: normalized,
      name,
      role: input.role,
      office: resolvedUnit.office,
      office_id: resolvedUnit.office_id,
      office_code: resolvedUnit.office_code,
      office_name: resolvedUnit.office_name,
      addedAt: nowIso,
      addedBy: normalizeEmail(actorEmail),
    },
  ];
}

export function removeAccessEntry(
  registry: AccessRegistryEntry[],
  targetEmail: string,
  actorRole: UserRole = 'SUPER_ADMIN',
  actorOfficeId?: string
): AccessRegistryEntry[] {
  const normalized = normalizeEmail(targetEmail);
  const target = registry.find((r) => normalizeEmail(r.email) === normalized);
  if (!target) {
    return registry;
  }
  if (actorRole === 'ADMIN') {
    if (target.role === 'SUPER_ADMIN') {
      throw new Error('Unit Admins cannot remove a Super Admin account.');
    }
    if (actorOfficeId && target.office_id !== actorOfficeId) {
      throw new Error('Unit Admins can only remove staff within their assigned unit.');
    }
  }
  if (target.role === 'SUPER_ADMIN') {
    const superAdminCount = registry.filter((r) => r.role === 'SUPER_ADMIN').length;
    if (superAdminCount <= 1) {
      throw new Error('Cannot remove the last remaining Super Administrator.');
    }
  }
  return registry.filter((r) => normalizeEmail(r.email) !== normalized);
}
