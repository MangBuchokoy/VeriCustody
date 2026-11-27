import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  BarChart3,
  Clock,
  Info,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  computeAgencyBottleneckAnalytics,
  type DivisionPerformanceMetric,
} from '../lib/dwellTimeCalculator';
import type {
  AgencyUnit,
  AuthUserSession,
  DeploymentMode,
  DocumentRecord,
} from '../types/document';

interface BottleneckAnalyticsPageProps {
  currentUser: AuthUserSession;
  deploymentMode: DeploymentMode;
  units: AgencyUnit[];
  documents: DocumentRecord[];
  onBackToRegistry: () => void;
  onOpenAdminSettings: () => void;
  onSelectDocument: (docId: string) => void;
}

type SortKey =
  | 'unitCode'
  | 'pendingAckCount'
  | 'activeInDivisionCount'
  | 'avgDwellMs'
  | 'oldestSittingMs';

export function BottleneckAnalyticsPage({
  currentUser,
  deploymentMode,
  units,
  documents,
  onBackToRegistry,
  onOpenAdminSettings,
  onSelectDocument,
}: BottleneckAnalyticsPageProps) {
  const [sortKey, setSortKey] = useState<SortKey>('avgDwellMs');
  const [sortDesc, setSortDesc] = useState(true);
  const [selectedDivisionId, setSelectedDivisionId] = useState<string | null>(
    null
  );

  const analytics = useMemo(
    () => computeAgencyBottleneckAnalytics(documents, units),
    [documents, units]
  );

  const sortedDivisions = useMemo(() => {
    const copy = [...analytics.divisionMetrics];
    copy.sort((a, b) => {
      if (sortKey === 'unitCode') {
        return sortDesc
          ? b.unitCode.localeCompare(a.unitCode)
          : a.unitCode.localeCompare(b.unitCode);
      }
      const diff = a[sortKey] - b[sortKey];
      return sortDesc ? -diff : diff;
    });
    return copy;
  }, [analytics.divisionMetrics, sortKey, sortDesc]);

  const maxAvgDwellMs = useMemo(
    () =>
      Math.max(
        1,
        ...analytics.divisionMetrics.map((d) => d.avgDwellMs)
      ),
    [analytics.divisionMetrics]
  );

  const selectedDivision: DivisionPerformanceMetric | null = selectedDivisionId
    ? analytics.divisionMetrics.find((d) => d.unitId === selectedDivisionId) ??
      null
    : null;

  function handleToggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDesc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortDesc(key !== 'unitCode');
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBackToRegistry}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Document Registry</span>
          </button>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <BarChart3 className="w-6 h-6 text-slate-800" aria-hidden="true" />
            <span>Bottleneck Analytics & Dwell-Time Telemetry</span>
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Division-level turnaround tracking, stalled document watchlists, and R.A. 11032 SLA clearance visibility.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800 shrink-0">
          <Activity className="w-4 h-4 text-emerald-700" aria-hidden="true" />
          <span>
            {currentUser.role === 'SUPER_ADMIN'
              ? 'Agency-Wide View (Super Admin)'
              : 'Read-Only Division Analytics'}
          </span>
        </div>
      </header>

      {/* Single-Office Info Banner */}
      {deploymentMode === 'SINGLE_OFFICE' && (
        <section
          role="status"
          className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950"
        >
          <div className="flex items-start gap-2.5">
            <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <strong>Single-Office Mode Active:</strong> Multi-division digital handshakes and split queues unlock full division-level granularity when switched to <strong>Whole-Agency Mode</strong>. Historical unit metrics below reflect currently tagged records.
            </div>
          </div>
          {currentUser.role === 'SUPER_ADMIN' && (
            <button
              type="button"
              onClick={onOpenAdminSettings}
              className="px-3 py-1.5 font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              Configure in Admin Settings
            </button>
          )}
        </section>
      )}

      {/* 4 Executive KPI Cards */}
      <section
        aria-label="Bottleneck Executive KPIs"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden"
      >
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">
            Agency-Wide Avg. Dwell Time
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {analytics.agencyAvgDwellLabel}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Across all recorded division segments
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">
            Total Pending / In-Transit Docs
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {analytics.totalPendingInTransitCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Active non-superseded routing items
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">
            Primary Bottleneck Unit
          </div>
          {analytics.primaryBottleneckUnit ? (
            <>
              <div className="text-lg font-bold text-rose-700 mt-1 flex items-center gap-1.5">
                <span className="font-mono">
                  {analytics.primaryBottleneckUnit.unitCode}
                </span>
                <span>·</span>
                <span className="truncate">
                  {analytics.primaryBottleneckUnit.avgDwellLabel}
                </span>
              </div>
              <div className="text-[11px] text-slate-600 mt-1 truncate">
                {analytics.primaryBottleneckUnit.unitName}
              </div>
            </>
          ) : (
            <div className="text-lg font-bold text-slate-900 mt-1">—</div>
          )}
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">
            48-Hour Clearance Rate
          </div>
          <div
            className={`text-2xl font-bold mt-1 font-mono tabular-nums ${
              analytics.clearanceRate48hPercent >= 75
                ? 'text-emerald-700'
                : 'text-amber-700'
            }`}
          >
            {analytics.clearanceRate48hPercent}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Documents without &gt;48h unit hold
          </div>
        </div>
      </section>

      {/* Pure Tailwind Horizontal Bar Chart + Top 5 Watchlist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Bar Chart */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Average Dwell Time by Division
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any division bar to drill down into currently held documents.
            </p>
          </div>

          <div className="space-y-3">
            {sortedDivisions.map((metric) => {
              const widthPct = Math.max(
                metric.avgDwellMs > 0 ? 6 : 2,
                Math.round((metric.avgDwellMs / maxAvgDwellMs) * 100)
              );
              const barColor =
                metric.healthTone === 'rose'
                  ? 'bg-rose-600'
                  : metric.healthTone === 'amber'
                  ? 'bg-amber-500'
                  : 'bg-emerald-600';
              return (
                <button
                  key={metric.unitId}
                  type="button"
                  onClick={() => setSelectedDivisionId(metric.unitId)}
                  className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                    selectedDivisionId === metric.unitId
                      ? 'border-slate-900 bg-slate-50'
                      : 'border-slate-100 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                    <div className="font-semibold text-slate-900 truncate">
                      <span className="font-mono font-bold mr-1.5">
                        {metric.unitCode}
                      </span>
                      <span>{metric.displayName}</span>
                    </div>
                    <span className="font-mono font-bold text-slate-900 tabular-nums shrink-0">
                      {metric.avgDwellLabel}
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Top 5 Stalled Documents Watchlist */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-700" aria-hidden="true" />
              <span>Top 5 Stalled Documents Watchlist</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Distinguishes unacknowledged transit delays from active division holds.
            </p>
          </div>

          {analytics.topStalledWatchlist.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
              No pending or stalled documents across agency units.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {analytics.topStalledWatchlist.map((item) => (
                <li key={item.doc.id} className="p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectDocument(item.doc.id)}
                      className="font-mono font-bold text-slate-900 hover:text-emerald-700 hover:underline cursor-pointer"
                    >
                      {item.doc.trackingId}
                    </button>
                    <span
                      className={`font-mono font-bold px-2 py-0.5 rounded tabular-nums ${
                        item.dwellHours > 48
                          ? 'bg-rose-100 text-rose-800'
                          : item.dwellHours >= 24
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {item.dwellLabel}
                    </span>
                  </div>
                  <div className="font-semibold text-slate-800 line-clamp-1">
                    {item.doc.title}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-600">
                      Held at <strong className="font-mono">{item.holdingUnitCode}</strong> ({item.holdingUnitName})
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded font-semibold ${
                        item.delayType === 'Awaiting Receipt Acknowledgment'
                          ? 'bg-amber-50 text-amber-900 border border-amber-200'
                          : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {item.delayType}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Sortable Division Performance Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Division Performance & Bottleneck Matrix
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any column header to sort or select a division row to inspect its active queue.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => handleToggleSort('unitCode')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    <span>Division / Unit</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4">Unit Head</th>
                <th className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => handleToggleSort('pendingAckCount')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    <span>Pending Ack</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => handleToggleSort('activeInDivisionCount')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    <span>Active Inside</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => handleToggleSort('avgDwellMs')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    <span>Avg. Dwell</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => handleToggleSort('oldestSittingMs')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    <span>Oldest Sitting</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedDivisions.map((metric) => (
                <tr
                  key={metric.unitId}
                  onClick={() => setSelectedDivisionId(metric.unitId)}
                  className={`cursor-pointer transition-colors ${
                    selectedDivisionId === metric.unitId
                      ? 'bg-slate-100'
                      : 'hover:bg-slate-50/80'
                  }`}
                >
                  <td className="py-3.5 px-4 font-semibold text-slate-900">
                    <span className="font-mono font-bold mr-1.5">
                      {metric.unitCode}
                    </span>
                    <span>{metric.displayName}</span>
                  </td>
                  <td className="py-3.5 px-4 text-slate-600">{metric.headName}</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold">
                    {metric.pendingAckCount}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold">
                    {metric.activeInDivisionCount}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                    {metric.avgDwellLabel}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    {metric.oldestSittingLabel}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold ${
                        metric.statusBadge === 'Bottleneck'
                          ? 'bg-rose-100 text-rose-800 border border-rose-200'
                          : metric.statusBadge === 'Watch'
                          ? 'bg-amber-100 text-amber-800 border border-amber-200'
                          : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      }`}
                    >
                      {metric.statusBadge === 'Bottleneck' && (
                        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                      )}
                      {metric.statusBadge === 'Watch' && (
                        <Clock className="w-3 h-3" aria-hidden="true" />
                      )}
                      <span>{metric.statusBadge}</span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Division Drill-Down Panel */}
      {selectedDivision && (
        <section
          aria-label={`Division Drill-Down for ${selectedDivision.unitName}`}
          className="bg-white border-2 border-slate-900 rounded-xl p-5 space-y-4 shadow-md"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Division Queue Drill-Down
              </div>
              <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                {selectedDivision.unitCode} — {selectedDivision.displayName}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {selectedDivision.heldDocuments.length} pending document(s) · Average Dwell: {selectedDivision.avgDwellLabel}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDivisionId(null)}
              aria-label="Close division drill-down"
              className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {selectedDivision.heldDocuments.length === 0 ? (
            <div className="p-5 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200">
              All documents routed through {selectedDivision.unitCode} have been forwarded or completed.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {selectedDivision.heldDocuments.map((doc) => (
                <div
                  key={doc.id}
                  className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 flex flex-col justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900">
                        {doc.trackingId}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          doc.pending_acknowledgment
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-slate-200 text-slate-800'
                        }`}
                      >
                        {doc.pending_acknowledgment
                          ? 'Awaiting Receipt Ack'
                          : 'Active Inside Unit'}
                      </span>
                    </div>
                    <div className="font-semibold text-slate-900 mt-1">
                      {doc.title}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                    <span className="text-slate-500 font-mono">
                      {doc.referenceNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectDocument(doc.id)}
                      className="font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      Open Workspace →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
