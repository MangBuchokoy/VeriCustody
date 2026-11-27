import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FilePlus2,
  Search,
  QrCode,
  ShieldCheck,
  Clock,
  Lock,
  Globe,
  ArrowRight,
  RotateCcw,
  Users,
  X,
  Download,
  Shield,
  AlertTriangle,
  FolderKanban,
  CheckCircle2,
  GitBranchPlus,
  Printer,
  ChevronDown,
  FileSpreadsheet,
  Inbox,
  Send,
  Layers,
  UserCheck,
  BarChart3,
  Calendar,
} from 'lucide-react';
import { formatUnitDisplayName } from '../lib/agencyDirectory';
import { isAdminOrSuperAdmin } from '../lib/authRules';
import { generateMasterLogCsv } from '../lib/csvExport';
import {
  canAcknowledgeReceipt,
  getDocumentCurrentUnitId,
  partitionWholeAgencyQueues,
} from '../lib/custodyRouting';
import { computeDwellStatus } from '../lib/dwellTime';
import {
  filterDocumentsByQuery,
  getAccessibleDocumentsForUser,
  type RegistryStatusFilter,
} from '../lib/personInCharge';
import { canIssueRevision } from '../lib/revisions';
import { storageService } from '../services/storageService';
import type {
  AgencyUnit,
  AuthUserSession,
  DeploymentMode,
  DocumentRecord,
  OfficeSettings,
} from '../types/document';
import { MasterAuditReportModal } from './MasterAuditReportModal';

type WholeAgencyQueueTab = 'incoming' | 'originated' | 'agency_wide';

interface StaffPortalProps {
  documents: DocumentRecord[];
  currentUser: AuthUserSession;
  officeSettings: OfficeSettings;
  deploymentMode?: DeploymentMode;
  agencyUnits?: AgencyUnit[];
  onOpenRegister: () => void;
  onOpenStaffManager: () => void;
  onOpenAdmin: () => void;
  onOpenAnalytics?: () => void;
  onSelectDocument: (doc: DocumentRecord) => void;
  onOpenVerify: (trackingId: string) => void;
  onIssueRevision?: (doc: DocumentRecord) => void;
  onQuickAcknowledge?: (doc: DocumentRecord) => void;
  onResetDemo: () => void;
}

function formatLocalDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function StaffPortal({
  documents,
  currentUser,
  officeSettings,
  deploymentMode = 'SINGLE_OFFICE',
  agencyUnits = [],
  onOpenRegister,
  onOpenStaffManager,
  onOpenAdmin,
  onOpenAnalytics,
  onSelectDocument,
  onOpenVerify,
  onIssueRevision,
  onQuickAcknowledge,
  onResetDemo,
}: StaffPortalProps) {
  const isWholeAgency = deploymentMode === 'WHOLE_AGENCY';
  const canViewAgencyWide =
    currentUser.role === 'SUPER_ADMIN' ||
    officeSettings.agencyTransparencyEnabled !== false;

  const [queueTab, setQueueTab] = useState<WholeAgencyQueueTab>('incoming');
  const [divisionFilterId, setDivisionFilterId] = useState<string>('ALL');
  const [showInactiveUnitsFilter, setShowInactiveUnitsFilter] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchScope, setSearchScope] = useState<'global' | 'queue'>('global');
  const [statusFilter, setStatusFilter] = useState<RegistryStatusFilter>('ALL');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [isAuditReportOpen, setIsAuditReportOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [exportMenuOpen]);

  const splitQueues = useMemo(
    () => partitionWholeAgencyQueues(documents, currentUser, agencyUnits),
    [documents, currentUser, agencyUnits]
  );

  const activeQueueDocuments = useMemo(() => {
    if (!isWholeAgency) return documents;
    if (queueTab === 'incoming') return splitQueues.incoming;
    if (queueTab === 'originated') return splitQueues.originated;
    if (canViewAgencyWide) {
      if (divisionFilterId === 'ALL') return splitQueues.agencyWide;
      return splitQueues.agencyWide.filter((doc) => {
        const currentId = getDocumentCurrentUnitId(doc, agencyUnits);
        return (
          currentId === divisionFilterId ||
          doc.originating_office_id === divisionFilterId
        );
      });
    }
    return splitQueues.incoming;
  }, [
    isWholeAgency,
    documents,
    queueTab,
    splitQueues,
    canViewAgencyWide,
    divisionFilterId,
    agencyUnits,
  ]);

  const accessibleDocuments = useMemo(
    () =>
      getAccessibleDocumentsForUser(
        documents,
        currentUser,
        deploymentMode,
        splitQueues,
        officeSettings.agencyTransparencyEnabled !== false
      ),
    [
      documents,
      currentUser,
      deploymentMode,
      splitQueues,
      officeSettings.agencyTransparencyEnabled,
    ]
  );

  const hasSearchOrDateFilter = Boolean(
    searchQuery.trim() || dateFrom || dateTo
  );
  const hasAnyFilter = Boolean(
    hasSearchOrDateFilter || statusFilter !== 'ALL'
  );
  const isGlobalSearchActive =
    isWholeAgency && hasSearchOrDateFilter && searchScope === 'global';

  const searchPoolDocuments = isGlobalSearchActive
    ? accessibleDocuments
    : activeQueueDocuments;

  const filteredDocs = useMemo(
    () =>
      filterDocumentsByQuery(
        searchPoolDocuments,
        searchQuery,
        statusFilter,
        Date.now(),
        { fromDate: dateFrom, toDate: dateTo }
      ),
    [searchPoolDocuments, searchQuery, statusFilter, dateFrom, dateTo]
  );

  function handleClearAllFilters() {
    setSearchQuery('');
    setDateFrom('');
    setDateTo('');
    setStatusFilter('ALL');
  }

  function applyDatePreset(daysBack: number | null) {
    if (daysBack === null) {
      setDateFrom('');
      setDateTo('');
      return;
    }
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - daysBack);
    setDateFrom(formatLocalDateInput(start));
    setDateTo(formatLocalDateInput(end));
  }

  function handleExportMasterCsv() {
    if (filteredDocs.length === 0) return;
    const scanLogs = storageService.listScanLogs();
    const csvContent = generateMasterLogCsv(filteredDocs, scanLogs, Date.now(), {
      deploymentMode,
      agencyUnits,
    });
    const blob = new Blob([`\uFEFF${csvContent}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `VeriCustody_Master_Log_${dateStamp}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExportMenuOpen(false);
    setExportSuccess(true);
    setTimeout(() => setExportSuccess(false), 2200);
  }

  function handleOpenAuditReport() {
    setExportMenuOpen(false);
    setIsAuditReportOpen(true);
  }

  const metrics = useMemo(() => {
    const sourceDocs = searchPoolDocuments;
    const verified = sourceDocs.filter(
      (d) => d.status === 'VERIFIED_ACTIVE'
    ).length;
    const hardcopy = sourceDocs.filter(
      (d) => d.status === 'HARDCOPY_ACTIVE'
    ).length;
    const drafts = sourceDocs.filter(
      (d) => d.status === 'DRAFT_STAMPED'
    ).length;
    const superseded = sourceDocs.filter(
      (d) => d.status === 'SUPERSEDED'
    ).length;
    const pendingAck = sourceDocs.filter(
      (d) => d.pending_acknowledgment
    ).length;
    const overdue = sourceDocs.filter(
      (d) => computeDwellStatus(d).isOverdue
    ).length;
    const totalLogs = sourceDocs.reduce((sum, d) => sum + d.custodyLogs.length, 0);
    return {
      total: sourceDocs.length,
      verified,
      hardcopy,
      drafts,
      superseded,
      pendingAck,
      overdue,
      totalLogs,
    };
  }, [searchPoolDocuments]);

  const activeDatePreset = useMemo(() => {
    if (!dateFrom || !dateTo) return null;
    const todayStr = formatLocalDateInput(new Date());
    if (dateTo !== todayStr) return null;
    if (dateFrom === todayStr) return 0;
    const d7 = new Date();
    d7.setDate(d7.getDate() - 7);
    if (dateFrom === formatLocalDateInput(d7)) return 7;
    const d30 = new Date();
    d30.setDate(d30.getDate() - 30);
    if (dateFrom === formatLocalDateInput(d30)) return 30;
    return null;
  }, [dateFrom, dateTo]);

  const filterSummaryText = useMemo(() => {
    const parts: string[] = [];
    if (isWholeAgency) {
      parts.push(
        isGlobalSearchActive
          ? 'Scope: Global Accessible Registry'
          : queueTab === 'incoming'
          ? `Queue: Incoming (${currentUser.office_code})`
          : queueTab === 'originated'
          ? `Queue: Originated (${currentUser.office_code})`
          : 'Queue: Agency-Wide Tracker'
      );
    }
    if (statusFilter !== 'ALL') {
      parts.push(`Status: ${statusFilter.replace(/_/g, ' ')}`);
    } else {
      parts.push('All Statuses');
    }
    if (dateFrom || dateTo) {
      parts.push(`Date: ${dateFrom || 'Any'} to ${dateTo || 'Present'}`);
    }
    if (searchQuery.trim()) {
      parts.push(`Query: "${searchQuery.trim()}"`);
    }
    return parts.join(' · ');
  }, [
    statusFilter,
    searchQuery,
    dateFrom,
    dateTo,
    isWholeAgency,
    isGlobalSearchActive,
    queueTab,
    currentUser.office_code,
  ]);

  const filterableUnits = useMemo(
    () =>
      showInactiveUnitsFilter
        ? agencyUnits
        : agencyUnits.filter((u) => u.is_active),
    [agencyUnits, showInactiveUnitsFilter]
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            VeriCustody Document Registry
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {officeSettings.officeName}
            {isWholeAgency
              ? ` · ${currentUser.office_code} (${currentUser.office_name})`
              : officeSettings.unitTitle.trim()
              ? ` · ${officeSettings.unitTitle.trim()}`
              : ''}{' '}
            · <span className="font-mono text-xs text-slate-800">{currentUser.email}</span>{' '}
            ({currentUser.role})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isAdminOrSuperAdmin(currentUser.role) && onOpenAnalytics && (
            <button
              type="button"
              onClick={onOpenAnalytics}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BarChart3 className="w-4 h-4 text-slate-600" aria-hidden="true" />
              <span>Analytics</span>
            </button>
          )}
          {isAdminOrSuperAdmin(currentUser.role) && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-medium text-emerald-900 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Shield className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <span>Admin &amp; Directory</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenStaffManager}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Users className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <span>Persons in Charge</span>
          </button>
          <button
            type="button"
            onClick={onOpenRegister}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" aria-hidden="true" />
            <span>Register New Draft</span>
          </button>
        </div>
      </header>

      {/* Summary Metrics Strip */}
      <section
        aria-label="Registry Summary"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden"
      >
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Registered Records</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {metrics.total}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">PNPKI Verified</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {metrics.verified}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Hardcopy Track</div>
          <div className="text-2xl font-bold text-indigo-700 mt-1 tabular-nums">
            {metrics.hardcopy}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">
            Overdue (R.A. 11032)
          </div>
          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === 'OVERDUE' ? 'ALL' : 'OVERDUE'))
            }
            className={`text-2xl font-bold mt-1 tabular-nums cursor-pointer hover:underline ${
              metrics.overdue > 0 ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {metrics.overdue}
          </button>
        </div>
        <div className="p-4 sm:p-5 col-span-2 sm:col-span-1">
          <div className="text-xs font-medium text-slate-500">Custody Handoffs</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {metrics.totalLogs}
          </div>
        </div>
      </section>

      {/* Whole-Agency Split Dashboard Queues */}
      {isWholeAgency && (
        <section
          aria-label="Whole-Agency Split Document Queues"
          className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-2"
        >
          <div
            role="tablist"
            aria-label="Division queues"
            className="flex flex-wrap items-center gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={queueTab === 'incoming'}
              onClick={() => setQueueTab('incoming')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                queueTab === 'incoming'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Inbox className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Incoming / Pending Action</span>
              <span
                className={`px-1.5 py-0.5 rounded font-mono text-[11px] tabular-nums ${
                  queueTab === 'incoming'
                    ? 'bg-slate-700 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {splitQueues.incoming.length}
              </span>
              {splitQueues.unacknowledgedCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-mono text-[10px] font-bold tabular-nums">
                  {splitQueues.unacknowledgedCount} Ack Due
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={queueTab === 'originated'}
              onClick={() => setQueueTab('originated')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                queueTab === 'originated'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Originated / Outgoing</span>
              <span
                className={`px-1.5 py-0.5 rounded font-mono text-[11px] tabular-nums ${
                  queueTab === 'originated'
                    ? 'bg-slate-700 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {splitQueues.originated.length}
              </span>
            </button>

            {canViewAgencyWide && (
              <button
                type="button"
                role="tab"
                aria-selected={queueTab === 'agency_wide'}
                onClick={() => setQueueTab('agency_wide')}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  queueTab === 'agency_wide'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Agency-Wide Tracker</span>
                <span
                  className={`px-1.5 py-0.5 rounded font-mono text-[11px] tabular-nums ${
                    queueTab === 'agency_wide'
                      ? 'bg-slate-700 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {splitQueues.agencyWide.length}
                </span>
              </button>
            )}
          </div>

          {queueTab === 'agency_wide' && canViewAgencyWide && (
            <div className="flex flex-wrap items-center gap-2.5 px-2">
              <select
                aria-label="Filter Agency-Wide Tracker by division"
                value={divisionFilterId}
                onChange={(e) => setDivisionFilterId(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 cursor-pointer"
              >
                <option value="ALL">All Agency Divisions</option>
                {filterableUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.code} — {u.name} {!u.is_active ? '(Inactive)' : ''}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showInactiveUnitsFilter}
                  onChange={(e) => setShowInactiveUnitsFilter(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300 text-slate-900"
                />
                <span>Include Inactive Units</span>
              </label>
            </div>
          )}
        </section>
      )}

      {/* Search & Filter Toolbar */}
      <section
        aria-label="Global document search and filters"
        className="bg-white border border-slate-200 rounded-xl overflow-visible"
      >
        <div className="p-4 border-b border-slate-200 space-y-3.5">
          {/* Row 1: Global Search Input + Date Range Controls */}
          <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3.5">
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="registry-search"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Global Document Search
                </label>
                {isWholeAgency && hasSearchOrDateFilter && (
                  <div
                    role="group"
                    aria-label="Search scope"
                    className="inline-flex items-center p-0.5 bg-slate-100 rounded-md text-[11px]"
                  >
                    <button
                      type="button"
                      onClick={() => setSearchScope('global')}
                      className={`px-2 py-0.5 rounded font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        searchScope === 'global'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      All Accessible ({accessibleDocuments.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSearchScope('queue')}
                      className={`px-2 py-0.5 rounded font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        searchScope === 'queue'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Current Queue ({activeQueueDocuments.length})
                    </button>
                  </div>
                )}
              </div>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="registry-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-describedby="registry-search-help"
                  placeholder="Search by Tracking ID, title, ref no., payee, signatory, or PIC..."
                  className="w-full pl-9 pr-9 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900 [&::-webkit-search-cancel-button]:appearance-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear document search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {/* Date Range Filter */}
            <div className="flex flex-wrap items-end gap-2.5 shrink-0">
              <div className="space-y-1">
                <label
                  htmlFor="registry-date-from"
                  className="flex items-center gap-1 text-xs font-semibold text-slate-700"
                >
                  <Calendar className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>From Date</span>
                </label>
                <input
                  id="registry-date-from"
                  type="date"
                  value={dateFrom}
                  max={dateTo || undefined}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-slate-50 text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="registry-date-to"
                  className="flex items-center gap-1 text-xs font-semibold text-slate-700"
                >
                  <Calendar className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>To Date</span>
                </label>
                <input
                  id="registry-date-to"
                  type="date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-slate-50 text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div
                role="group"
                aria-label="Quick date range presets"
                className="inline-flex items-center p-1 bg-slate-100 rounded-lg gap-0.5"
              >
                {[
                  { days: 0, label: 'Today' },
                  { days: 7, label: 'Last 7d' },
                  { days: 30, label: 'Last 30d' },
                ].map((preset) => (
                  <button
                    key={preset.days}
                    type="button"
                    onClick={() => applyDatePreset(preset.days)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      activeDatePreset === preset.days
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-700 hover:bg-white/70 hover:text-slate-900'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {hasAnyFilter && (
                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Clear Filters</span>
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Live Results Summary + Status Filter Tabs + Export */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-1">
            <p
              id="registry-search-help"
              aria-live="polite"
              className="text-xs text-slate-600 tabular-nums"
            >
              Showing <strong className="text-slate-900">{filteredDocs.length}</strong> of{' '}
              <strong className="text-slate-900">{searchPoolDocuments.length}</strong>{' '}
              {isGlobalSearchActive ? 'accessible documents (global search)' : 'documents'}
              {searchQuery.trim() ? ` matching “${searchQuery.trim()}”` : ''}
              {dateFrom || dateTo
                ? ` · ${dateFrom || 'Start'} → ${dateTo || 'Present'}`
                : ''}
            </p>

            <div className="flex items-center gap-2.5 flex-wrap xl:flex-nowrap shrink-0">
              <div
                role="group"
                aria-label="Filter documents by lifecycle status"
                className="inline-flex flex-wrap items-center p-1 bg-slate-100 rounded-lg gap-0.5"
              >
                {(
                  [
                    { id: 'ALL', label: 'All' },
                    { id: 'VERIFIED_ACTIVE', label: 'PNPKI Verified' },
                    { id: 'HARDCOPY_ACTIVE', label: 'Hardcopy Track' },
                    { id: 'DRAFT_STAMPED', label: 'Drafts' },
                    ...(isWholeAgency || metrics.pendingAck > 0
                      ? [
                          {
                            id: 'PENDING_ACKNOWLEDGMENT' as const,
                            label:
                              metrics.pendingAck > 0
                                ? `Pending Ack (${metrics.pendingAck})`
                                : 'Pending Ack',
                          },
                        ]
                      : []),
                    {
                      id: 'SUPERSEDED',
                      label:
                        metrics.superseded > 0
                          ? `Superseded (${metrics.superseded})`
                          : 'Superseded',
                    },
                    {
                      id: 'OVERDUE',
                      label:
                        metrics.overdue > 0
                          ? `Overdue (${metrics.overdue})`
                          : 'Overdue',
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      statusFilter === tab.id
                        ? tab.id === 'OVERDUE'
                          ? 'bg-rose-700 text-white shadow-xs'
                          : 'bg-white text-slate-900 shadow-xs'
                        : tab.id === 'OVERDUE' && metrics.overdue > 0
                        ? 'text-rose-700 hover:text-rose-900'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Export Master Log Dropdown */}
              <div className="relative" ref={exportMenuRef}>
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={exportMenuOpen}
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                  disabled={filteredDocs.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
                  <span>{exportSuccess ? 'Master Log Downloaded' : 'Export Master Log'}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                </button>

                {exportMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Export Master Log formats"
                    className="absolute right-0 mt-1.5 w-64 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-30"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleExportMasterCsv}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5 cursor-pointer"
                    >
                      <Download className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          Download CSV (Excel-Ready)
                        </div>
                        <div className="text-[11px] text-slate-500">
                          ISO 9001 QMS / COA Master Log spreadsheet
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleOpenAuditReport}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5 border-t border-slate-100 cursor-pointer"
                    >
                      <Printer className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          Printable / PDF Audit Report
                        </div>
                        <div className="text-[11px] text-slate-500">
                          A4 landscape audit preview & KPI summary
                        </div>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Registry Table */}
        {filteredDocs.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700">
              {hasAnyFilter
                ? 'No documents match your active search, date range, or status filters.'
                : 'No matching documents found in the registry.'}
            </p>
            {hasAnyFilter ? (
              <button
                type="button"
                onClick={handleClearAllFilters}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
                <span>Clear Search &amp; Filters</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenRegister}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4" />
                <span>Register First Draft</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Tracking ID</th>
                  <th className="py-3 px-4">Document & Metadata</th>
                  <th className="py-3 px-4">Location & Dwell Time</th>
                  <th className="py-3 px-4">Privacy</th>
                  <th className="py-3 px-4">Lifecycle Status</th>
                  <th className="py-3 px-4 text-right">Logs</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredDocs.map((doc) => {
                  const dwell = computeDwellStatus(doc);
                  return (
                    <tr
                      key={doc.id}
                      className={`transition-colors ${
                        doc.status === 'SUPERSEDED'
                          ? 'bg-amber-50/35 hover:bg-amber-50/60'
                          : dwell.isOverdue
                          ? 'bg-rose-50/45 hover:bg-rose-50/75'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenVerify(doc.trackingId)}
                          title="Open Public QR Verification Page"
                          className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-slate-900 hover:text-emerald-700 hover:underline tabular-nums cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                          <span>{doc.trackingId}</span>
                        </button>
                        {doc.supersedesId && (
                          <div className="text-[10px] font-mono text-slate-500 mt-1">
                            Rev. of {doc.supersedesId}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top max-w-md">
                        <button
                          type="button"
                          onClick={() => onSelectDocument(doc)}
                          className="text-left font-semibold text-slate-900 hover:underline cursor-pointer line-clamp-2"
                        >
                          {doc.title}
                        </button>
                        <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>{doc.documentType}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{doc.referenceNumber}</span>
                          <span aria-hidden="true">·</span>
                          <span>{doc.designatedSignatory}</span>
                          {doc.payee && (
                            <span className="text-slate-700">
                              · Payee: {doc.payee}
                              {doc.amount ? ` (${doc.amount})` : ''}
                            </span>
                          )}
                          <span className="text-slate-700">
                            · PIC: {doc.personInCharge || doc.createdBy}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            · By: {doc.createdByEmail || doc.createdBy}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            ·{' '}
                            {new Date(doc.createdAt).toLocaleDateString('en-PH', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top min-w-[200px]">
                        <div className="space-y-1">
                          {doc.status === 'SUPERSEDED' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-900 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded">
                              <GitBranchPlus className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>REPLACED BY {doc.supersededById}</span>
                            </span>
                          ) : dwell.isOverdue ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-800 bg-rose-100 border border-rose-200 px-2 py-0.5 rounded">
                              <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>OVERDUE · {dwell.formattedDuration}</span>
                            </span>
                          ) : dwell.isWarning ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded">
                              <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>DUE SOON · {dwell.formattedDuration}</span>
                            </span>
                          ) : dwell.isCompleted ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-100 border border-emerald-200 px-2 py-0.5 rounded">
                              <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>COMPLETED</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded font-mono tabular-nums">
                              <Clock className="w-3 h-3 shrink-0 text-slate-500" aria-hidden="true" />
                              <span>{dwell.formattedDuration}</span>
                            </span>
                          )}
                          <div className="text-xs text-slate-700 font-medium leading-snug">
                            at{' '}
                            {formatUnitDisplayName(
                              dwell.currentOffice,
                              doc.current_office_id,
                              agencyUnits
                            )}
                          </div>
                          {doc.pending_acknowledgment && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-900 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded uppercase tracking-wide">
                              Pending Acknowledgment
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        {doc.privacyMode === 'PIN_PROTECTED' ? (
                          <div className="text-xs">
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>PIN Protected</span>
                            </span>
                            <div className="font-mono text-[11px] text-slate-500 mt-0.5 tabular-nums">
                              PIN: {doc.pinCode}
                            </div>
                          </div>
                        ) : doc.privacyMode === 'AGENCY_INTERNAL' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-800">
                            <Shield className="w-3.5 h-3.5 text-indigo-700" aria-hidden="true" />
                            <span>Agency Internal</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700">
                            <Globe className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                            <span>Public</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        {doc.status === 'SUPERSEDED' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                            <GitBranchPlus className="w-4 h-4 text-amber-700" aria-hidden="true" />
                            <span>Superseded</span>
                          </span>
                        ) : doc.status === 'VERIFIED_ACTIVE' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                            <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                            <span>Verified Active</span>
                          </span>
                        ) : doc.status === 'HARDCOPY_ACTIVE' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-800">
                            <FolderKanban className="w-4 h-4 text-indigo-700" aria-hidden="true" />
                            <span>Hardcopy Active</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                            <Clock className="w-4 h-4 text-amber-600" aria-hidden="true" />
                            <span>Draft Stamped</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {doc.custodyLogs.length}
                      </td>
                      <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {canAcknowledgeReceipt(doc, currentUser) &&
                            onQuickAcknowledge && (
                              <button
                                type="button"
                                onClick={() => onQuickAcknowledge(doc)}
                                aria-label={`Acknowledge receipt for ${doc.trackingId}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors cursor-pointer"
                              >
                                <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Acknowledge Receipt</span>
                              </button>
                            )}
                          {canIssueRevision(doc) && onIssueRevision && (
                            <button
                              type="button"
                              onClick={() => onIssueRevision(doc)}
                              aria-label={`Issue revised version for ${doc.trackingId}`}
                              title="Issue Revised Version"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md transition-colors cursor-pointer"
                            >
                              <GitBranchPlus className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Revise</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenVerify(doc.trackingId)}
                            aria-label={`Preview public scan page for ${doc.trackingId}`}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-950 border border-slate-200 hover:border-slate-300 rounded-md transition-colors cursor-pointer"
                          >
                            Verify View
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectDocument(doc)}
                            aria-label={`Manage ${doc.trackingId}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                          >
                            <span>Manage</span>
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Quiet Compliance Footer */}
      <footer className="flex flex-wrap items-center justify-between gap-4 pt-2 text-xs text-slate-500">
        <div>
          Compliant with R.A. 8792 (Electronic Commerce Act · PNPKI), R.A. 10173 (Data Privacy Act), and R.A. 11032 (Ease of Doing Business).
        </div>
        <button
          type="button"
          onClick={onResetDemo}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Restore Demo Records</span>
        </button>
      </footer>

      <MasterAuditReportModal
        isOpen={isAuditReportOpen}
        onClose={() => setIsAuditReportOpen(false)}
        documents={filteredDocs}
        scanLogs={storageService.listScanLogs()}
        officeSettings={officeSettings}
        deploymentMode={deploymentMode}
        agencyUnits={agencyUnits}
        filterSummary={filterSummaryText}
      />
    </div>
  );
}
