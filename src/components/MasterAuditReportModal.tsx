import { useEffect } from 'react';
import { Printer, X, FileSpreadsheet } from 'lucide-react';
import { formatDivisionDwellBreakdown } from '../lib/dwellTimeCalculator';
import {
  computeDocumentTurnaround,
  computeMasterReportSummary,
  flattenCustodyHistory,
  formatRevisionStatusLabel,
  formatSignatureStatusLabel,
} from '../lib/masterReport';
import type {
  AgencyUnit,
  DeploymentMode,
  DocumentRecord,
  OfficeSettings,
  ScanLogEntry,
} from '../types/document';

interface MasterAuditReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  documents: DocumentRecord[];
  scanLogs: ScanLogEntry[];
  officeSettings: OfficeSettings;
  deploymentMode?: DeploymentMode;
  agencyUnits?: AgencyUnit[];
  filterSummary: string;
}

export function MasterAuditReportModal({
  isOpen,
  onClose,
  documents,
  scanLogs,
  officeSettings,
  deploymentMode = 'SINGLE_OFFICE',
  agencyUnits = [],
  filterSummary,
}: MasterAuditReportModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add('printing-report');
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.classList.remove('printing-report');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isWholeAgency = deploymentMode === 'WHOLE_AGENCY';
  const generatedAt = new Date();
  const summary = computeMasterReportSummary(
    documents,
    scanLogs,
    generatedAt.getTime(),
    { deploymentMode, agencyUnits }
  );

  function handlePrint() {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="master-audit-report-title"
    >
      <style>{`@media print { @page { size: A4 landscape; margin: 10mm; } }`}</style>

      <div className="bg-white rounded-2xl max-w-6xl w-full border border-slate-200 shadow-2xl my-auto overflow-hidden">
        {/* Modal Action Header (Hidden in Print) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h2
              id="master-audit-report-title"
              className="text-base font-bold text-slate-900 flex items-center gap-2"
            >
              <FileSpreadsheet className="w-4 h-4 text-slate-700" aria-hidden="true" />
              <span>QMS / COA Master Audit Report Preview (A4 Landscape)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Formatted for ISO 9001 Quality Management System &amp; Commission on Audit (COA) binders
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              <span>Print / Save as PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close audit report preview"
              className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/70 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Report Content */}
        <div className="print-report-area p-6 space-y-5 max-h-[78vh] overflow-y-auto bg-white text-slate-900">
          {/* Office Header */}
          <div className="border-b-2 border-slate-900 pb-3 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Republic of the Philippines · VeriCustody Official Registry Audit (
                {isWholeAgency ? 'Whole-Agency Mode' : 'Single-Office Mode'})
              </div>
              <h3 className="text-xl font-bold text-slate-900 mt-0.5">
                {officeSettings.officeName}
                {officeSettings.unitTitle.trim()
                  ? ` — ${officeSettings.unitTitle.trim()}`
                  : ''}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Document Verification, Revision Control &amp; Chain-of-Custody Master Log ({filterSummary})
              </p>
            </div>
            <div className="text-left sm:text-right text-xs text-slate-600 font-mono">
              <div>Generated: {generatedAt.toLocaleString('en-PH')}</div>
              <div>Scope: {documents.length} Record(s)</div>
            </div>
          </div>

          {/* Summary KPI Strip */}
          <div
            className={`grid grid-cols-2 ${
              isWholeAgency ? 'sm:grid-cols-3 lg:grid-cols-6' : 'sm:grid-cols-4'
            } border border-slate-300 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-300 bg-slate-50`}
          >
            <div className="p-3">
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Total Documents
              </div>
              <div className="text-xl font-bold text-slate-900 mt-0.5 tabular-nums">
                {summary.totalDocuments}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                PNPKI Verified
              </div>
              <div className="text-xl font-bold text-emerald-800 mt-0.5 tabular-nums">
                {summary.pnpkiVerifiedCount}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Superseded Count
              </div>
              <div className="text-xl font-bold text-amber-800 mt-0.5 tabular-nums">
                {summary.supersededCount}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Avg. Turnaround
              </div>
              <div className="text-xl font-bold text-slate-900 mt-0.5 tabular-nums">
                {summary.averageTurnaroundLabel}
              </div>
            </div>
            {isWholeAgency && (
              <>
                <div className="p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    48h Clearance Rate
                  </div>
                  <div className="text-xl font-bold text-slate-900 mt-0.5 font-mono tabular-nums">
                    {summary.clearanceRate48hPercent ?? 100}%
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Primary Bottleneck
                  </div>
                  <div className="text-xs font-bold text-rose-800 mt-1 leading-snug">
                    {summary.primaryBottleneckUnitLabel || 'None'}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Multi-Row Audit Table */}
          <div className="overflow-x-auto border border-slate-300 rounded-lg">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-slate-900 text-white uppercase tracking-wider text-[10px]">
                  <th className="py-2 px-2.5 border-r border-slate-700">Tracking ID</th>
                  <th className="py-2 px-2.5 border-r border-slate-700">Revision Status</th>
                  <th className="py-2 px-2.5 border-r border-slate-700">Ref No.</th>
                  <th className="py-2 px-2.5 border-r border-slate-700">Document Title &amp; Type</th>
                  <th className="py-2 px-2.5 border-r border-slate-700">Privacy</th>
                  <th className="py-2 px-2.5 border-r border-slate-700">Signatory &amp; Signature</th>
                  <th className="py-2 px-2.5 border-r border-slate-700 text-right">Ext. Scans</th>
                  <th className="py-2 px-2.5 border-r border-slate-700">Latest Custody</th>
                  <th className="py-2 px-2.5 border-r border-slate-700">Turnaround</th>
                  {isWholeAgency && (
                    <th className="py-2 px-2.5 border-r border-slate-700">
                      Division Dwell-Time Breakdown
                    </th>
                  )}
                  <th className="py-2 px-2.5">Chain-of-Custody History</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {documents.map((doc) => {
                  const latest =
                    doc.custodyLogs.length > 0
                      ? doc.custodyLogs[doc.custodyLogs.length - 1]
                      : undefined;
                  const turnaround = computeDocumentTurnaround(
                    doc,
                    generatedAt.getTime()
                  );
                  const scanCount =
                    summary.scanCounts.get(doc.trackingId.toUpperCase()) ?? 0;
                  return (
                    <tr key={doc.id} className="align-top odd:bg-white even:bg-slate-50/70">
                      <td className="py-2 px-2.5 border-r border-slate-200 font-mono font-bold whitespace-nowrap">
                        {doc.trackingId}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 whitespace-nowrap">
                        {formatRevisionStatusLabel(doc)}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 font-mono whitespace-nowrap">
                        {doc.referenceNumber}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 max-w-[200px]">
                        <div className="font-semibold text-slate-900">{doc.title}</div>
                        <div className="text-[10px] text-slate-500">
                          {doc.documentType} · {new Date(doc.createdAt).toLocaleDateString('en-PH')}
                        </div>
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 whitespace-nowrap">
                        {doc.privacyMode === 'PIN_PROTECTED'
                          ? 'PIN Gate'
                          : doc.privacyMode === 'AGENCY_INTERNAL'
                          ? 'Agency Internal'
                          : 'Public'}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 max-w-[160px]">
                        <div className="font-medium text-slate-900">
                          {doc.pnpkiMetadata?.signatoryCommonName || doc.designatedSignatory}
                        </div>
                        <div className="text-[10px] text-slate-600">
                          {formatSignatureStatusLabel(doc)}
                        </div>
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 text-right font-mono tabular-nums">
                        {scanCount}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 whitespace-nowrap">
                        {latest ? latest.actionStatus : 'None'}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 font-mono whitespace-nowrap tabular-nums">
                        {turnaround.formatted} ({turnaround.hoursLabel})
                      </td>
                      {isWholeAgency && (
                        <td className="py-2 px-2.5 border-r border-slate-200 max-w-[220px] font-mono text-[10px] text-slate-800 leading-snug">
                          {formatDivisionDwellBreakdown(
                            doc,
                            agencyUnits,
                            generatedAt.getTime()
                          )}
                        </td>
                      )}
                      <td className="py-2 px-2.5 max-w-[240px] text-[10px] text-slate-700 leading-snug">
                        {flattenCustodyHistory(doc)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="text-[10px] text-slate-500 flex flex-wrap justify-between gap-2 pt-2 border-t border-slate-200">
            <span>
              Prepared under R.A. 8792 (PNPKI), R.A. 10173 (Data Privacy), and R.A. 11032 (Ease of Doing Business).
            </span>
            <span>Confidential PIN codes are automatically omitted from all audit reports.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
