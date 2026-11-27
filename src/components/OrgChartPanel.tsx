import { useMemo, useState, type FormEvent } from 'react';
import {
  Building2,
  ChevronRight,
  Edit3,
  FolderTree,
  List,
  Minus,
  Plus,
  Search,
  ShieldAlert,
  UserCheck,
  Users,
  X,
  FileText,
  Archive,
  RotateCcw,
} from 'lucide-react';
import {
  buildUnitTree,
  deactivateAgencyUnit,
  flattenUnitTreeForDisplay,
  getUsersAssignedToUnit,
  isUnitReferencedInHistory,
  reactivateAgencyUnit,
  upsertAgencyUnit,
  type AgencyUnitTreeNode,
} from '../lib/agencyDirectory';
import { computeAgencyBottleneckAnalytics } from '../lib/dwellTimeCalculator';
import type {
  AccessRegistryEntry,
  AgencyUnit,
  AuthUserSession,
  DocumentRecord,
  UnitType,
} from '../types/document';

interface OrgChartPanelProps {
  currentUser: AuthUserSession;
  units: AgencyUnit[];
  registry: AccessRegistryEntry[];
  documents: DocumentRecord[];
  onSaveUnits: (
    updatedUnits: AgencyUnit[],
    audit?: {
      actionType:
        | 'AGENCY_UNIT_CREATED'
        | 'AGENCY_UNIT_UPDATED'
        | 'AGENCY_UNIT_DEACTIVATED'
        | 'STAFF_REASSIGNED';
      targetSummary: string;
      details: string;
    },
    syncedUnit?: AgencyUnit
  ) => void;
  onBulkReassignAndDeactivate: (
    fromUnitId: string,
    targetUnit: AgencyUnit,
    updatedUnits: AgencyUnit[],
    deactivatedUnit: AgencyUnit,
    movedCount: number
  ) => void;
  onSelectDocument: (docId: string) => void;
}

const UNIT_TYPE_BADGES: Record<UnitType, string> = {
  OFFICE: 'bg-slate-900 text-white',
  DIVISION: 'bg-indigo-50 text-indigo-800 border border-indigo-200',
  UNIT: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
  SECTION: 'bg-slate-100 text-slate-700 border border-slate-200',
};

export function OrgChartPanel({
  currentUser,
  units,
  registry,
  documents,
  onSaveUnits,
  onBulkReassignAndDeactivate,
  onSelectDocument,
}: OrgChartPanelProps) {
  const isSuperAdmin = currentUser.role === 'SUPER_ADMIN';

  const [viewMode, setViewMode] = useState<'list' | 'org'>('org');
  const [searchQuery, setSearchQuery] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});

  // Inspector Drawer state
  const [inspectedUnitId, setInspectedUnitId] = useState<string | null>(null);

  // Create / Edit Unit Modal state
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [editingUnitId, setEditingUnitId] = useState<string | undefined>(undefined);
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState<UnitType>('DIVISION');
  const [formParentId, setFormParentId] = useState<string>('');
  const [formHeadName, setFormHeadName] = useState('');
  const [formHeadEmail, setFormHeadEmail] = useState('');
  const [formError, setFormError] = useState('');

  // Deactivation & Bulk Reassignment Modal state
  const [deactivateTarget, setDeactivateTarget] = useState<AgencyUnit | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState<string>('');
  const [deactivateError, setDeactivateError] = useState('');

  const analytics = useMemo(
    () => computeAgencyBottleneckAnalytics(documents, units),
    [documents, units]
  );

  const metricsByUnitId = useMemo(() => {
    const map = new Map(
      analytics.divisionMetrics.map((m) => [m.unitId, m])
    );
    return map;
  }, [analytics]);

  const staffByUnitId = useMemo(() => {
    const map = new Map<string, AccessRegistryEntry[]>();
    for (const user of registry) {
      const list = map.get(user.office_id) ?? [];
      list.push(user);
      map.set(user.office_id, list);
    }
    return map;
  }, [registry]);

  const unitTree = useMemo(
    () => buildUnitTree(units, showInactive),
    [units, showInactive]
  );

  const flatRows = useMemo(() => {
    const rows = flattenUnitTreeForDisplay(units, showInactive);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      ({ unit }) =>
        unit.code.toLowerCase().includes(q) ||
        unit.name.toLowerCase().includes(q) ||
        (unit.head_name || '').toLowerCase().includes(q)
    );
  }, [units, showInactive, searchQuery]);

  const inspectedUnit = inspectedUnitId
    ? units.find((u) => u.id === inspectedUnitId) ?? null
    : null;
  const inspectedMetric = inspectedUnit
    ? metricsByUnitId.get(inspectedUnit.id)
    : undefined;
  const inspectedStaff = inspectedUnit
    ? staffByUnitId.get(inspectedUnit.id) ?? []
    : [];

  function toggleCollapse(unitId: string) {
    setCollapsedIds((prev) => ({ ...prev, [unitId]: !prev[unitId] }));
  }

  function openCreateModal(defaultParentId: string | null = null) {
    setEditingUnitId(undefined);
    setFormCode('');
    setFormName('');
    setFormType(defaultParentId ? 'UNIT' : 'DIVISION');
    setFormParentId(defaultParentId || '');
    setFormHeadName('');
    setFormHeadEmail('');
    setFormError('');
    setUnitModalOpen(true);
  }

  function openEditModal(unit: AgencyUnit) {
    setEditingUnitId(unit.id);
    setFormCode(unit.code);
    setFormName(unit.name);
    setFormType(unit.unit_type);
    setFormParentId(unit.parent_office_id || '');
    setFormHeadName(unit.head_name || '');
    setFormHeadEmail(unit.head_email || '');
    setFormError('');
    setUnitModalOpen(true);
  }

  function handleSaveUnitSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    try {
      const { updatedUnits, savedUnit, previousUnit } = upsertAgencyUnit(units, {
        id: editingUnitId,
        code: formCode,
        name: formName,
        unit_type: formType,
        parent_office_id: formParentId || null,
        head_name: formHeadName,
        head_email: formHeadEmail,
      });

      const isEdit = Boolean(previousUnit);
      onSaveUnits(
        updatedUnits,
        {
          actionType: isEdit ? 'AGENCY_UNIT_UPDATED' : 'AGENCY_UNIT_CREATED',
          targetSummary: `${savedUnit.code} — ${savedUnit.name}`,
          details: isEdit
            ? `Updated unit metadata (${savedUnit.code}: ${savedUnit.name}) and synced assigned staff records.`
            : `Created new ${savedUnit.unit_type} unit ${savedUnit.code} — ${savedUnit.name}.`,
        },
        isEdit ? savedUnit : undefined
      );
      setUnitModalOpen(false);
      setInspectedUnitId(savedUnit.id);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to save agency unit.'
      );
    }
  }

  function openDeactivateFlow(unit: AgencyUnit) {
    setDeactivateError('');
    const activeAlternatives = units.filter(
      (u) => u.is_active && u.id !== unit.id
    );
    setReassignTargetId(activeAlternatives[0]?.id || '');
    setDeactivateTarget(unit);
  }

  function handleConfirmDeactivate() {
    if (!deactivateTarget) return;
    setDeactivateError('');
    const assigned = getUsersAssignedToUnit(registry, deactivateTarget.id);

    try {
      if (assigned.length > 0) {
        const targetUnit = units.find(
          (u) => u.id === reassignTargetId && u.is_active
        );
        if (!targetUnit) {
          setDeactivateError(
            'Select an active destination division to reassign assigned staff first.'
          );
          return;
        }
        const tempRegistryCleared = registry.filter(
          (r) => r.office_id !== deactivateTarget.id
        );
        const { updatedUnits, deactivatedUnit } = deactivateAgencyUnit(
          units,
          deactivateTarget.id,
          documents,
          tempRegistryCleared
        );
        onBulkReassignAndDeactivate(
          deactivateTarget.id,
          targetUnit,
          updatedUnits,
          deactivatedUnit,
          assigned.length
        );
      } else {
        const { updatedUnits, deactivatedUnit, referencedInHistory } =
          deactivateAgencyUnit(units, deactivateTarget.id, documents, registry);
        onSaveUnits(updatedUnits, {
          actionType: 'AGENCY_UNIT_DEACTIVATED',
          targetSummary: `${deactivatedUnit.code} — ${deactivatedUnit.name}`,
          details: referencedInHistory
            ? `Soft-deactivated ${deactivatedUnit.code} (preserved historical document/custody references with Inactive tag).`
            : `Soft-deactivated unit ${deactivatedUnit.code}.`,
        });
      }
      setDeactivateTarget(null);
    } catch (err) {
      setDeactivateError(
        err instanceof Error ? err.message : 'Unable to deactivate unit.'
      );
    }
  }

  function handleReactivateUnit(unit: AgencyUnit) {
    try {
      const { updatedUnits, reactivatedUnit } = reactivateAgencyUnit(
        units,
        unit.id
      );
      onSaveUnits(updatedUnits, {
        actionType: 'AGENCY_UNIT_UPDATED',
        targetSummary: `${reactivatedUnit.code} — ${reactivatedUnit.name}`,
        details: `Reactivated agency unit ${reactivatedUnit.code} for active routing.`,
      });
    } catch {
      // ignore
    }
  }

  function renderOrgNode(node: AgencyUnitTreeNode) {
    const { unit, children } = node;
    const metric = metricsByUnitId.get(unit.id);
    const staffCount = (staffByUnitId.get(unit.id) ?? []).length;
    const pendingCount = metric?.totalHeldCount ?? 0;
    const healthTone = metric?.healthTone ?? 'emerald';
    const isCollapsed = Boolean(collapsedIds[unit.id]);
    const isSelected = inspectedUnitId === unit.id;

    const q = searchQuery.trim().toLowerCase();
    const matchesSelf =
      !q ||
      unit.code.toLowerCase().includes(q) ||
      unit.name.toLowerCase().includes(q) ||
      (unit.head_name || '').toLowerCase().includes(q);

    const dotClass = !unit.is_active
      ? 'bg-slate-400'
      : healthTone === 'rose'
      ? 'bg-rose-500'
      : healthTone === 'amber'
      ? 'bg-amber-500'
      : 'bg-emerald-500';

    const healthTitle = !unit.is_active
      ? 'Inactive Unit'
      : healthTone === 'rose'
      ? 'Bottleneck (>48h dwell)'
      : healthTone === 'amber'
      ? 'Watch (24h-48h avg dwell)'
      : 'Optimal (<24h avg dwell)';

    return (
      <div key={unit.id} className="relative">
        <div
          className={`group rounded-xl border p-3.5 transition-all bg-white ${
            !unit.is_active
              ? 'border-slate-200 bg-slate-50/80 opacity-75'
              : isSelected
              ? 'border-slate-900 ring-2 ring-slate-900/10 shadow-sm'
              : 'border-slate-200 hover:border-slate-400 shadow-2xs'
          } ${!matchesSelf ? 'opacity-45' : ''}`}
        >
          <div className="flex items-start justify-between gap-2.5">
            <button
              type="button"
              onClick={() => setInspectedUnitId(unit.id)}
              className="flex-1 text-left min-w-0 cursor-pointer"
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  title={healthTitle}
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotClass}`}
                  aria-label={healthTitle}
                />
                <span className="font-mono text-xs font-bold text-slate-900">
                  {unit.code}
                </span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wide ${
                    UNIT_TYPE_BADGES[unit.unit_type]
                  }`}
                >
                  {unit.unit_type}
                </span>
                {!unit.is_active && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                    INACTIVE
                  </span>
                )}
              </div>

              <div className="text-sm font-bold text-slate-900 mt-1 leading-snug">
                {unit.name}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                {unit.head_name ? `Head: ${unit.head_name}` : 'No assigned head'}
              </div>

              <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Users className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <strong className="text-slate-800">{staffCount}</strong> Staff
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <FileText className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <strong
                    className={
                      pendingCount > 0 ? 'text-slate-900' : 'text-slate-600'
                    }
                  >
                    {pendingCount}
                  </strong>{' '}
                  Pending Docs
                </span>
                {metric && metric.avgDwellMs > 0 && (
                  <span className="font-mono text-slate-500 tabular-nums">
                    Avg: {metric.avgDwellLabel}
                  </span>
                )}
              </div>
            </button>

            <div className="flex flex-col items-end gap-1.5 shrink-0">
              {children.length > 0 && (
                <button
                  type="button"
                  onClick={() => toggleCollapse(unit.id)}
                  aria-label={
                    isCollapsed
                      ? `Expand sub-units under ${unit.code}`
                      : `Collapse sub-units under ${unit.code}`
                  }
                  className="w-7 h-7 inline-flex items-center justify-center rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  {isCollapsed ? (
                    <Plus className="w-3.5 h-3.5" />
                  ) : (
                    <Minus className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setInspectedUnitId(unit.id)}
                className="text-[11px] font-semibold text-slate-600 hover:text-slate-950 inline-flex items-center gap-0.5 cursor-pointer"
              >
                <span>Inspect</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {children.length > 0 && !isCollapsed && (
          <div className="mt-3 pl-5 sm:pl-7 ml-3 sm:ml-4 border-l-2 border-slate-200 space-y-3 relative">
            {children.map((child) => (
              <div key={child.unit.id} className="relative">
                <span
                  aria-hidden="true"
                  className="absolute -left-5 sm:-left-7 top-6 w-4 sm:w-6 h-0.5 bg-slate-200"
                />
                {renderOrgNode(child)}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <section
      aria-label="Agency Directory and Organizational Chart"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
    >
      {/* Top Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <FolderTree className="w-4 h-4 text-slate-700" aria-hidden="true" />
            <span>Agency Directory & Organizational Chart</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isSuperAdmin
              ? 'Relational offices, divisions, and units with live metadata sync & soft-deactivation guardrails.'
              : 'Read-only agency organizational structure (Super Admin manages unit definitions).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Directory view mode"
            className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" aria-hidden="true" />
              <span>List View</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'org'}
              onClick={() => setViewMode('org')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                viewMode === 'org'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FolderTree className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Org Chart View</span>
            </button>
          </div>

          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => openCreateModal(null)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Agency Unit</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search agency units"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by unit code, name, or division head..."
            className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="inline-flex items-center gap-2 text-slate-700 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
            />
            <span>Show Inactive Units</span>
          </label>
          <span className="text-[11px] text-slate-500 flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" /> &lt;24h
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-500" /> 24–48h
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-500" /> &gt;48h
            </span>
          </span>
        </div>
      </div>

      {/* View Content */}
      {viewMode === 'org' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
          {unitTree.length === 0 ? (
            <div className="lg:col-span-2 p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
              No active agency units match your filter.
            </div>
          ) : (
            unitTree.map((rootNode) => renderOrgNode(rootNode))
          )}
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3.5">Code & Hierarchy</th>
                <th className="py-2.5 px-3.5">Unit Type</th>
                <th className="py-2.5 px-3.5">Division Head</th>
                <th className="py-2.5 px-3.5 text-right">Staff</th>
                <th className="py-2.5 px-3.5">Status</th>
                <th className="py-2.5 px-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {flatRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 text-center text-slate-500"
                  >
                    No units match your search criteria.
                  </td>
                </tr>
              ) : (
                flatRows.map(({ unit, depth }) => {
                  const staffCount = (staffByUnitId.get(unit.id) ?? []).length;
                  return (
                    <tr
                      key={unit.id}
                      className={`hover:bg-slate-50/80 ${
                        !unit.is_active ? 'opacity-70 bg-slate-50/40' : ''
                      }`}
                    >
                      <td className="py-3 px-3.5">
                        <div
                          className="flex items-center gap-2"
                          style={{ paddingLeft: `${depth * 20}px` }}
                        >
                          {depth > 0 && (
                            <span className="text-slate-300 font-mono">└─</span>
                          )}
                          <span className="font-mono font-bold text-slate-900">
                            {unit.code}
                          </span>
                          <span className="font-semibold text-slate-800">
                            {unit.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                            UNIT_TYPE_BADGES[unit.unit_type]
                          }`}
                        >
                          {unit.unit_type}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 text-slate-700">
                        {unit.head_name || '—'}
                      </td>
                      <td className="py-3 px-3.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {staffCount}
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        {unit.is_active ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                            <span className="w-2 h-2 rounded-full bg-slate-400" />
                            Inactive
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setInspectedUnitId(unit.id)}
                          className="px-2.5 py-1 text-xs font-semibold text-slate-700 hover:text-slate-950 border border-slate-200 hover:border-slate-300 rounded-md cursor-pointer"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Division Inspector Slide-Over Drawer */}
      {inspectedUnit && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/45"
          role="dialog"
          aria-modal="true"
          aria-label={`Division Inspector: ${inspectedUnit.name}`}
        >
          <div className="bg-white w-full max-w-md h-full shadow-2xl border-l border-slate-200 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
                    {inspectedUnit.code}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${
                      UNIT_TYPE_BADGES[inspectedUnit.unit_type]
                    }`}
                  >
                    {inspectedUnit.unit_type}
                  </span>
                  {!inspectedUnit.is_active && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                      INACTIVE
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-bold text-slate-900 mt-1.5 leading-snug">
                  {inspectedUnit.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Head: {inspectedUnit.head_name || 'Unassigned'}
                  {inspectedUnit.head_email ? ` (${inspectedUnit.head_email})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedUnitId(null)}
                aria-label="Close division inspector"
                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {/* Unit KPIs */}
              <div className="grid grid-cols-3 border border-slate-200 rounded-xl divide-x divide-slate-200 bg-slate-50">
                <div className="p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Assigned Staff
                  </div>
                  <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                    {inspectedStaff.length}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Pending Docs
                  </div>
                  <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                    {inspectedMetric?.totalHeldCount ?? 0}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Avg Dwell
                  </div>
                  <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                    {inspectedMetric?.avgDwellLabel ?? '0m'}
                  </div>
                </div>
              </div>

              {/* Super Admin Actions */}
              {isSuperAdmin && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Super Admin Unit Controls
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(inspectedUnit)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Edit Unit Details</span>
                    </button>
                    {inspectedUnit.is_active && (
                      <button
                        type="button"
                        onClick={() => openCreateModal(inspectedUnit.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Add Sub-Division Under This Unit</span>
                      </button>
                    )}
                    {inspectedUnit.is_active ? (
                      <button
                        type="button"
                        onClick={() => openDeactivateFlow(inspectedUnit)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg cursor-pointer"
                      >
                        <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Deactivate Unit</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleReactivateUnit(inspectedUnit)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Reactivate Unit</span>
                      </button>
                    )}
                  </div>
                  {isUnitReferencedInHistory(inspectedUnit, documents) && (
                    <p className="text-[11px] text-slate-500 leading-snug">
                      Historical audit guardrail active: unit is referenced by documents/custody logs and uses soft-deactivation instead of deletion.
                    </p>
                  )}
                </div>
              )}

              {/* Assigned Staff List */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Assigned Staff ({inspectedStaff.length})</span>
                </h4>
                {inspectedStaff.length === 0 ? (
                  <p className="text-slate-500 p-3 rounded-lg border border-dashed border-slate-200">
                    No staff emails currently assigned to {inspectedUnit.code}.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {inspectedStaff.map((member) => (
                      <li key={member.email} className="p-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">
                            {member.name}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 truncate">
                            {member.email}
                          </div>
                        </div>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">
                          {member.role}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Currently Held Documents */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    Currently Held Documents ({inspectedMetric?.heldDocuments.length ?? 0})
                  </span>
                </h4>
                {!inspectedMetric || inspectedMetric.heldDocuments.length === 0 ? (
                  <p className="text-slate-500 p-3 rounded-lg border border-dashed border-slate-200">
                    No pending or active documents currently held in this unit.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {inspectedMetric.heldDocuments.map((doc) => (
                      <li
                        key={doc.id}
                        className="p-3 rounded-lg border border-slate-200 hover:border-slate-400 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-slate-900">
                            {doc.trackingId}
                          </span>
                          {doc.pending_acknowledgment ? (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                              Awaiting Ack
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                              Inside Unit
                            </span>
                          )}
                        </div>
                        <div className="font-semibold text-slate-800 mt-1 line-clamp-2">
                          {doc.title}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setInspectedUnitId(null);
                            onSelectDocument(doc.id);
                          }}
                          className="mt-2 text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                        >
                          Open Document Workspace →
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Super Admin Create / Edit Unit Modal */}
      {unitModalOpen && isSuperAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unit-modal-title"
        >
          <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3
                id="unit-modal-title"
                className="text-base font-bold text-slate-900 flex items-center gap-2"
              >
                <Building2 className="w-4 h-4 text-slate-700" aria-hidden="true" />
                <span>
                  {editingUnitId ? 'Edit Agency Unit Details' : 'Add New Agency Unit'}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setUnitModalOpen(false)}
                aria-label="Close unit modal"
                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUnitSubmit} className="p-5 space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
                >
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="unit-code-input"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Unique Short Code *
                  </label>
                  <input
                    id="unit-code-input"
                    type="text"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value.toUpperCase())}
                    placeholder="e.g., HRD"
                    maxLength={12}
                    className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="unit-type-select"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Unit Type *
                  </label>
                  <select
                    id="unit-type-select"
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as UnitType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    <option value="OFFICE">OFFICE (Top-Level)</option>
                    <option value="DIVISION">DIVISION</option>
                    <option value="UNIT">UNIT</option>
                    <option value="SECTION">SECTION</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="unit-name-input"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Official Name *
                </label>
                <input
                  id="unit-name-input"
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g., Human Resource Management Division"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="unit-parent-select"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Parent Office / Division (Optional)
                </label>
                <select
                  id="unit-parent-select"
                  value={formParentId}
                  onChange={(e) => setFormParentId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                >
                  <option value="">None (Top-Level Office)</option>
                  {units
                    .filter((u) => u.id !== editingUnitId)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.code} — {u.name} {!u.is_active ? '(Inactive)' : ''}
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="unit-head-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Division / Unit Head Name
                  </label>
                  <input
                    id="unit-head-name"
                    type="text"
                    value={formHeadName}
                    onChange={(e) => setFormHeadName(e.target.value)}
                    placeholder="e.g., Atty. Lorna Cruz"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="unit-head-email"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Head Official Email
                  </label>
                  <input
                    id="unit-head-email"
                    type="email"
                    value={formHeadEmail}
                    onChange={(e) => setFormHeadEmail(e.target.value)}
                    placeholder="head@office.gov.ph"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </div>

              {editingUnitId && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900">
                  Live Metadata Sync: Updating this unit&apos;s code or official name automatically propagates to all assigned staff accounts.
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setUnitModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  {editingUnitId ? 'Save & Sync Metadata' : 'Create Agency Unit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Soft-Deactivation & Bulk Staff Reassignment Modal */}
      {deactivateTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="deactivate-unit-title"
        >
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h3
                  id="deactivate-unit-title"
                  className="text-base font-bold text-slate-900"
                >
                  Soft-Deactivate {deactivateTarget.code}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Deactivating <strong>{deactivateTarget.name}</strong> removes it from active dispatch dropdowns while preserving historical custody timelines with an <span className="font-mono">(Inactive)</span> tag.
                </p>
              </div>
            </div>

            {deactivateError && (
              <div
                role="alert"
                className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
              >
                {deactivateError}
              </div>
            )}

            {getUsersAssignedToUnit(registry, deactivateTarget.id).length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5 text-xs">
                <div className="font-bold text-amber-950">
                  Bulk Staff Reassignment Required (
                  {getUsersAssignedToUnit(registry, deactivateTarget.id).length}{' '}
                  active user(s))
                </div>
                <p className="text-amber-900/90 leading-snug">
                  Select an active unit to transfer all staff assigned to{' '}
                  <span className="font-mono font-bold">
                    {deactivateTarget.code}
                  </span>{' '}
                  before deactivation:
                </p>
                <label htmlFor="reassign-target-unit" className="sr-only">
                  Destination unit for staff reassignment
                </label>
                <select
                  id="reassign-target-unit"
                  value={reassignTargetId}
                  onChange={(e) => setReassignTargetId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-amber-300 rounded-lg bg-white text-slate-900"
                >
                  {units
                    .filter(
                      (u) => u.is_active && u.id !== deactivateTarget.id
                    )
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.code} — {u.name}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setDeactivateTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeactivate}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
              >
                {getUsersAssignedToUnit(registry, deactivateTarget.id).length >
                0
                  ? 'Reassign Staff & Deactivate'
                  : 'Confirm Soft-Deactivate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
