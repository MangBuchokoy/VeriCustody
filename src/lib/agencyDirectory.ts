import type {
  AccessRegistryEntry,
  AgencyUnit,
  DocumentRecord,
  UnitType,
} from '../types/document';

export const DEFAULT_AGENCY_UNITS: AgencyUnit[] = [
  {
    id: 'unit-od',
    code: 'OD',
    name: 'Office of the Director',
    unit_type: 'OFFICE',
    parent_office_id: null,
    head_name: 'Dir. Maria Elena R. Santos, CESO III',
    head_email: 'admin@office.gov.ph',
    is_active: true,
    updated_at: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'unit-fbd',
    code: 'FBD',
    name: 'Finance & Budget Division',
    unit_type: 'DIVISION',
    parent_office_id: 'unit-od',
    head_name: 'Grace T. Villalobos, CPA',
    head_email: 'head.fbd@office.gov.ph',
    is_active: true,
    updated_at: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'unit-rcu',
    code: 'RCU',
    name: 'Records & Communications Unit',
    unit_type: 'UNIT',
    parent_office_id: 'unit-od',
    head_name: 'Clarissa M. Bautista',
    head_email: 'records@office.gov.ph',
    is_active: true,
    updated_at: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'unit-lco',
    code: 'LCO',
    name: 'Legal & Compliance Office',
    unit_type: 'OFFICE',
    parent_office_id: null,
    head_name: 'Atty. Paolo G. Reyes',
    head_email: '',
    is_active: true,
    updated_at: '2026-11-01T08:00:00.000Z',
  },
];

export interface AgencyUnitTreeNode {
  unit: AgencyUnit;
  depth: number;
  children: AgencyUnitTreeNode[];
}

export interface UpsertAgencyUnitInput {
  id?: string;
  code: string;
  name: string;
  unit_type: UnitType;
  parent_office_id: string | null;
  head_name?: string;
  head_email?: string;
  is_active?: boolean;
}

export function createUnitId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `unit-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

export function normalizeUnitCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

export function getDescendantUnitIds(
  units: AgencyUnit[],
  rootUnitId: string
): Set<string> {
  const result = new Set<string>();
  const queue = [rootUnitId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const u of units) {
      if (u.parent_office_id === current && !result.has(u.id)) {
        result.add(u.id);
        queue.push(u.id);
      }
    }
  }
  return result;
}

export function buildUnitTree(
  units: AgencyUnit[],
  includeInactive = true
): AgencyUnitTreeNode[] {
  const visible = includeInactive ? units : units.filter((u) => u.is_active);
  const byId = new Map(visible.map((u) => [u.id, u]));

  const sortUnits = (a: AgencyUnit, b: AgencyUnit) => {
    if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
    if (a.unit_type !== b.unit_type) {
      const order: Record<UnitType, number> = {
        OFFICE: 0,
        DIVISION: 1,
        UNIT: 2,
        SECTION: 3,
      };
      return order[a.unit_type] - order[b.unit_type];
    }
    return a.code.localeCompare(b.code);
  };

  function buildChildren(
    parentId: string | null,
    depth: number,
    visited: Set<string>
  ): AgencyUnitTreeNode[] {
    const children = visible
      .filter((u) => {
        if (parentId === null) {
          return !u.parent_office_id || !byId.has(u.parent_office_id);
        }
        return u.parent_office_id === parentId;
      })
      .sort(sortUnits);

    return children.map((unit) => {
      if (visited.has(unit.id)) {
        return { unit, depth, children: [] };
      }
      const nextVisited = new Set(visited);
      nextVisited.add(unit.id);
      return {
        unit,
        depth,
        children: buildChildren(unit.id, depth + 1, nextVisited),
      };
    });
  }

  return buildChildren(null, 0, new Set());
}

export function flattenUnitTreeForDisplay(
  units: AgencyUnit[],
  includeInactive = true
): Array<{ unit: AgencyUnit; depth: number }> {
  const tree = buildUnitTree(units, includeInactive);
  const rows: Array<{ unit: AgencyUnit; depth: number }> = [];
  function walk(nodes: AgencyUnitTreeNode[]) {
    for (const node of nodes) {
      rows.push({ unit: node.unit, depth: node.depth });
      walk(node.children);
    }
  }
  walk(tree);
  return rows;
}

export function upsertAgencyUnit(
  units: AgencyUnit[],
  input: UpsertAgencyUnitInput,
  nowIso: string = new Date().toISOString()
): {
  updatedUnits: AgencyUnit[];
  savedUnit: AgencyUnit;
  previousUnit?: AgencyUnit;
} {
  const code = normalizeUnitCode(input.code);
  const name = input.name.trim();

  if (!code || code.length < 2) {
    throw new Error('Unit code must be at least 2 uppercase alphanumeric characters.');
  }
  if (!name) {
    throw new Error('Official unit name is required.');
  }

  const duplicate = units.find(
    (u) => u.code.toUpperCase() === code && u.id !== input.id
  );
  if (duplicate) {
    throw new Error(`Unit code "${code}" is already assigned to ${duplicate.name}.`);
  }

  if (input.id && input.parent_office_id) {
    if (input.parent_office_id === input.id) {
      throw new Error('A unit cannot be assigned as its own parent.');
    }
    const descendants = getDescendantUnitIds(units, input.id);
    if (descendants.has(input.parent_office_id)) {
      throw new Error('Invalid hierarchy: parent unit cannot be a sub-unit of this node.');
    }
  }

  const existingIdx = input.id
    ? units.findIndex((u) => u.id === input.id)
    : -1;

  if (existingIdx >= 0) {
    const previousUnit = units[existingIdx];
    const savedUnit: AgencyUnit = {
      ...previousUnit,
      code,
      name,
      unit_type: input.unit_type,
      parent_office_id: input.parent_office_id || null,
      head_name: input.head_name?.trim() || undefined,
      head_email: input.head_email?.trim().toLowerCase() || undefined,
      is_active: input.is_active ?? previousUnit.is_active,
      updated_at: nowIso,
    };
    const updatedUnits = units.map((u, idx) =>
      idx === existingIdx ? savedUnit : u
    );
    return { updatedUnits, savedUnit, previousUnit };
  }

  const savedUnit: AgencyUnit = {
    id: input.id || createUnitId(),
    code,
    name,
    unit_type: input.unit_type,
    parent_office_id: input.parent_office_id || null,
    head_name: input.head_name?.trim() || undefined,
    head_email: input.head_email?.trim().toLowerCase() || undefined,
    is_active: input.is_active ?? true,
    updated_at: nowIso,
  };

  return {
    updatedUnits: [...units, savedUnit],
    savedUnit,
  };
}

export function isUnitReferencedInHistory(
  unit: AgencyUnit,
  documents: DocumentRecord[]
): boolean {
  const targetName = unit.name.trim().toLowerCase();
  const targetCode = unit.code.trim().toUpperCase();

  return documents.some((doc) => {
    if (
      doc.originating_office_id === unit.id ||
      doc.current_office_id === unit.id ||
      doc.pending_target_office_id === unit.id ||
      doc.originating_office_code?.toUpperCase() === targetCode ||
      doc.issuingOffice.trim().toLowerCase() === targetName
    ) {
      return true;
    }
    return doc.custodyLogs.some(
      (log) =>
        log.target_office_id === unit.id ||
        log.from_office_id === unit.id ||
        log.target_office_code?.toUpperCase() === targetCode ||
        log.recipientOffice.trim().toLowerCase() === targetName
    );
  });
}

export function getUsersAssignedToUnit(
  registry: AccessRegistryEntry[],
  unitId: string
): AccessRegistryEntry[] {
  return registry.filter((user) => user.office_id === unitId);
}

export function deactivateAgencyUnit(
  units: AgencyUnit[],
  unitId: string,
  documents: DocumentRecord[],
  registry: AccessRegistryEntry[],
  nowIso: string = new Date().toISOString()
): {
  updatedUnits: AgencyUnit[];
  deactivatedUnit: AgencyUnit;
  referencedInHistory: boolean;
} {
  const target = units.find((u) => u.id === unitId);
  if (!target) {
    throw new Error('Selected agency unit was not found.');
  }

  const activeUnits = units.filter((u) => u.is_active && u.id !== unitId);
  if (activeUnits.length === 0) {
    throw new Error('At least one active agency unit must remain operational.');
  }

  const assignedUsers = getUsersAssignedToUnit(registry, unitId);
  if (assignedUsers.length > 0) {
    throw new Error(
      `Reassign ${assignedUsers.length} assigned staff account(s) before deactivating ${target.code}.`
    );
  }

  const referencedInHistory = isUnitReferencedInHistory(target, documents);
  const deactivatedUnit: AgencyUnit = {
    ...target,
    is_active: false,
    updated_at: nowIso,
  };

  return {
    updatedUnits: units.map((u) => (u.id === unitId ? deactivatedUnit : u)),
    deactivatedUnit,
    referencedInHistory,
  };
}

export function reactivateAgencyUnit(
  units: AgencyUnit[],
  unitId: string,
  nowIso: string = new Date().toISOString()
): { updatedUnits: AgencyUnit[]; reactivatedUnit: AgencyUnit } {
  const target = units.find((u) => u.id === unitId);
  if (!target) {
    throw new Error('Selected agency unit was not found.');
  }
  const reactivatedUnit: AgencyUnit = {
    ...target,
    is_active: true,
    updated_at: nowIso,
  };
  return {
    updatedUnits: units.map((u) => (u.id === unitId ? reactivatedUnit : u)),
    reactivatedUnit,
  };
}

export function syncUnitMetadataToRegistry(
  registry: AccessRegistryEntry[],
  updatedUnit: AgencyUnit
): AccessRegistryEntry[] {
  return registry.map((entry) =>
    entry.office_id === updatedUnit.id
      ? {
          ...entry,
          office: updatedUnit.name,
          office_name: updatedUnit.name,
          office_code: updatedUnit.code,
        }
      : entry
  );
}

export function bulkReassignUsersToUnit(
  registry: AccessRegistryEntry[],
  fromUnitId: string,
  targetUnit: AgencyUnit
): { updatedRegistry: AccessRegistryEntry[]; movedCount: number } {
  if (!targetUnit.is_active) {
    throw new Error('Target unit for staff reassignment must be active.');
  }
  let movedCount = 0;
  const updatedRegistry = registry.map((entry) => {
    if (entry.office_id === fromUnitId) {
      movedCount += 1;
      return {
        ...entry,
        office: targetUnit.name,
        office_id: targetUnit.id,
        office_code: targetUnit.code,
        office_name: targetUnit.name,
      };
    }
    return entry;
  });
  return { updatedRegistry, movedCount };
}

export function resolveUnitByIdOrName(
  units: AgencyUnit[],
  unitId?: string | null,
  unitName?: string
): AgencyUnit | undefined {
  if (unitId) {
    const byId = units.find((u) => u.id === unitId);
    if (byId) return byId;
  }
  if (unitName) {
    const normalized = unitName.trim().toLowerCase();
    return units.find(
      (u) =>
        u.name.trim().toLowerCase() === normalized ||
        u.code.trim().toLowerCase() === normalized
    );
  }
  return undefined;
}

export function formatUnitDisplayName(
  rawName: string,
  unitId: string | null | undefined,
  units: AgencyUnit[]
): string {
  const unit = resolveUnitByIdOrName(units, unitId, rawName);
  const baseName = unit ? unit.name : rawName;
  if (unit && !unit.is_active) {
    return `${baseName} (Inactive)`;
  }
  return baseName;
}
