import type {
  AccessRegistryEntry,
  AuthUserSession,
  UserRole,
} from '../types/document';

export const ACCESS_DENIED_MESSAGE =
  "Access Denied: Your email is not registered in this office's access list. Contact your Office Administrator.";

export const DEFAULT_ACCESS_REGISTRY: AccessRegistryEntry[] = [
  {
    email: 'admin@agency.example.gov.ph',
    name: 'Office Administrator',
    role: 'ADMIN',
    office: 'Government Office — Document Control',
    addedAt: '2026-11-01T08:00:00.000Z',
    addedBy: 'system',
  },
  {
    email: 'encoder@agency.example.gov.ph',
    name: 'Records Encoder',
    role: 'STAFF',
    office: 'Government Office — Document Control',
    addedAt: '2026-11-01T08:00:00.000Z',
    addedBy: 'admin@agency.example.gov.ph',
  },
];

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailSyntax(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));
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
  if (route.name === 'dashboard-admin' && session.role !== 'ADMIN') {
    return {
      allowed: false,
      redirectTo: '#/dashboard',
      reason: 'Administrator role required for Admin Access & Settings.',
    };
  }
  return { allowed: true };
}

export function upsertAccessEntry(
  registry: AccessRegistryEntry[],
  input: {
    email: string;
    name: string;
    role: UserRole;
    office: string;
  },
  actorEmail: string,
  nowIso: string = new Date().toISOString()
): AccessRegistryEntry[] {
  const normalized = normalizeEmail(input.email);
  if (!isValidEmailSyntax(normalized)) {
    throw new Error('Please enter a valid email address.');
  }
  const name = input.name.trim() || normalized.split('@')[0];
  const office =
    input.office.trim() || 'Government Office — Document Control';

  const existingIndex = registry.findIndex(
    (item) => normalizeEmail(item.email) === normalized
  );

  if (existingIndex >= 0) {
    const existing = registry[existingIndex];
    if (existing.role === 'ADMIN' && input.role !== 'ADMIN') {
      const adminCount = registry.filter((r) => r.role === 'ADMIN').length;
      if (adminCount <= 1) {
        throw new Error(
          'Cannot demote the last remaining Office Administrator.'
        );
      }
    }
    return registry.map((item, idx) =>
      idx === existingIndex
        ? {
            ...item,
            email: normalized,
            name,
            role: input.role,
            office,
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
      office,
      addedAt: nowIso,
      addedBy: normalizeEmail(actorEmail),
    },
  ];
}

export function removeAccessEntry(
  registry: AccessRegistryEntry[],
  targetEmail: string
): AccessRegistryEntry[] {
  const normalized = normalizeEmail(targetEmail);
  const target = registry.find((r) => normalizeEmail(r.email) === normalized);
  if (!target) {
    return registry;
  }
  if (target.role === 'ADMIN') {
    const adminCount = registry.filter((r) => r.role === 'ADMIN').length;
    if (adminCount <= 1) {
      throw new Error('Cannot remove the last remaining Office Administrator.');
    }
  }
  return registry.filter((r) => normalizeEmail(r.email) !== normalized);
}
