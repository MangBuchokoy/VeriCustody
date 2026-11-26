import { useMemo, useState } from 'react';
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
} from 'lucide-react';
import { generateDocumentsCsv } from '../lib/csvExport';
import { filterDocumentsByQuery } from '../lib/personInCharge';
import type {
  AuthUserSession,
  DocumentRecord,
  OfficeSettings,
} from '../types/document';

interface StaffPortalProps {
  documents: DocumentRecord[];
  currentUser: AuthUserSession;
  officeSettings: OfficeSettings;
  onOpenRegister: () => void;
  onOpenStaffManager: () => void;
  onOpenAdmin: () => void;
  onSelectDocument: (doc: DocumentRecord) => void;
  onOpenVerify: (trackingId: string) => void;
  onResetDemo: () => void;
}

type StatusFilter = 'ALL' | 'VERIFIED_ACTIVE' | 'DRAFT_STAMPED';

export function StaffPortal({
  documents,
  currentUser,
  officeSettings,
  onOpenRegister,
  onOpenStaffManager,
  onOpenAdmin,
  onSelectDocument,
  onOpenVerify,
  onResetDemo,
}: StaffPortalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [exportSuccess, setExportSuccess] = useState(false);

  const filteredDocs = useMemo(
    () => filterDocumentsByQuery(documents, searchQuery, statusFilter),
    [documents, searchQuery, statusFilter]
  );

  function handleExportCsv() {
    if (filteredDocs.length === 0) return;
    const csvContent = generateDocumentsCsv(filteredDocs);
    const blob = new Blob([`\uFEFF${csvContent}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vericustody-documents-${dateStamp}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExportSuccess(true);
    setTimeout(() => setExportSuccess(false), 2000);
  }

  const metrics = useMemo(() => {
    const verified = documents.filter((d) => d.status === 'VERIFIED_ACTIVE').length;
    const drafts = documents.filter((d) => d.status === 'DRAFT_STAMPED').length;
    const totalLogs = documents.reduce((sum, d) => sum + d.custodyLogs.length, 0);
    return {
      total: documents.length,
      verified,
      drafts,
      totalLogs,
    };
  }, [documents]);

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
            {officeSettings.unitTitle.trim() ? ` · ${officeSettings.unitTitle.trim()}` : ''} ·{' '}
            <span className="font-mono text-xs text-slate-800">{currentUser.email}</span>{' '}
            ({currentUser.role})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {currentUser.role === 'ADMIN' && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-medium text-emerald-900 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Shield className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <span>Admin Access & Settings</span>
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
        className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Registered Documents</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {metrics.total}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">PNPKI Verified & Active</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {metrics.verified}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">QR-Stamped Drafts</div>
          <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {metrics.drafts}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Recorded Custody Handoffs</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {metrics.totalLogs}
          </div>
        </div>
      </section>

      {/* Search & Filter Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="flex-1 max-w-lg space-y-1">
            <label
              htmlFor="registry-search"
              className="block text-xs font-semibold text-slate-700"
            >
              Search Documents
            </label>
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
                placeholder="Filter by title, tracking ID, signatory, or person in charge..."
                className="w-full pl-9 pr-9 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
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
            <p
              id="registry-search-help"
              aria-live="polite"
              className="text-[11px] text-slate-500"
            >
              Showing {filteredDocs.length} of {documents.length} documents
              {searchQuery.trim() ? ` matching “${searchQuery.trim()}”` : ''}
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div
              role="group"
              aria-label="Filter documents by lifecycle status"
              className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
            >
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'VERIFIED_ACTIVE', label: 'Verified Active' },
                  { id: 'DRAFT_STAMPED', label: 'Draft Stamped' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredDocs.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span>{exportSuccess ? 'Exported CSV' : 'Export CSV'}</span>
            </button>
          </div>
        </div>

        {/* Registry Table */}
        {filteredDocs.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700">
              No matching documents found in the registry.
            </p>
            <button
              type="button"
              onClick={onOpenRegister}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>Register First Draft</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Tracking ID</th>
                  <th className="py-3 px-4">Document & Metadata</th>
                  <th className="py-3 px-4">Privacy</th>
                  <th className="py-3 px-4">Lifecycle Status</th>
                  <th className="py-3 px-4 text-right">Custody Logs</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredDocs.map((doc) => (
                  <tr
                    key={doc.id}
                    className="hover:bg-slate-50/80 transition-colors"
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
                    </td>
                    <td className="py-3.5 px-4 align-top max-w-md">
                      <button
                        type="button"
                        onClick={() => onSelectDocument(doc)}
                        className="text-left font-semibold text-slate-900 hover:underline cursor-pointer line-clamp-2"
                      >
                        {doc.title}
                      </button>
                      <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-1.5">
                        <span>{doc.documentType}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{doc.referenceNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span>{doc.designatedSignatory}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-700">
                          PIC: {doc.personInCharge || doc.createdBy}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px] text-slate-500">
                          By: {doc.createdByEmail || doc.createdBy}
                        </span>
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
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700">
                          <Globe className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                          <span>Public</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      {doc.status === 'VERIFIED_ACTIVE' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                          <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                          <span>Verified Active</span>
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
                      <div className="inline-flex items-center gap-2">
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Quiet Compliance Footer */}
      <footer className="flex flex-wrap items-center justify-between gap-4 pt-2 text-xs text-slate-500">
        <div>
          Compliant with R.A. 8792 (Electronic Commerce Act · PNPKI) and R.A. 10173 (Data Privacy Act).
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
    </div>
  );
}
