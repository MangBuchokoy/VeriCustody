import { useState } from 'react';
import { Printer, Download, Lock, QrCode, Loader2 } from 'lucide-react';
import { buildVerificationUrl } from '../lib/lifecycle';
import { generateHardcopyQrStickerPdf } from '../lib/qrStickerPdf';
import type { DocumentRecord } from '../types/document';
import { QrCodePreview } from './QrCodePreview';

interface QrRoutingStickerProps {
  record: DocumentRecord;
  officeName: string;
  onOpenVerify?: (trackingId: string) => void;
}

export function QrRoutingSticker({
  record,
  officeName,
  onOpenVerify,
}: QrRoutingStickerProps) {
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const origin =
    typeof window !== 'undefined'
      ? window.location.origin + window.location.pathname
      : '';
  const verifyUrl = buildVerificationUrl(record.trackingId, origin);

  async function handleDownloadStickerPdf() {
    setIsDownloadingPdf(true);
    try {
      const pdfBytes = await generateHardcopyQrStickerPdf(
        record,
        verifyUrl,
        officeName
      );
      const copy = new Uint8Array(pdfBytes.byteLength);
      copy.set(pdfBytes);
      const blob = new Blob([copy.buffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${record.trackingId}-QR-Routing-Sticker.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setIsDownloadingPdf(false);
    }
  }

  function handlePrintSticker() {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  }

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <QrCode className="w-4 h-4 text-slate-700" aria-hidden="true" />
            <span>Stage 2: Printable QR Routing Sticker</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Print and attach to the physical voucher folder or routing slip
          </p>
        </div>
        <span className="text-xs font-semibold text-emerald-800 whitespace-nowrap">
          Sticker Ready
        </span>
      </div>

      {/* Printable Dashed Cut-Out Sticker Preview */}
      <div className="print-sticker-area">
        <div className="border-2 border-dashed border-slate-400 rounded-xl overflow-hidden bg-white">
          <div className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[10px] font-bold tracking-wider uppercase text-slate-300">
                Hardcopy Routing & Verification Sticker
              </div>
              <div className="text-xs font-semibold truncate">{officeName}</div>
            </div>
            <div className="font-mono text-xs font-bold text-emerald-400 tabular-nums whitespace-nowrap shrink-0">
              {record.trackingId}
            </div>
          </div>

          <div className="p-4 flex flex-col sm:flex-row items-start gap-4">
            <div className="shrink-0 space-y-2">
              <QrCodePreview
                trackingId={record.trackingId}
                size={118}
                onOpenVerify={onOpenVerify}
                showCaption={false}
              />
              {record.privacyMode === 'PIN_PROTECTED' && record.pinCode && (
                <div className="px-2 py-1 rounded bg-amber-50 border border-amber-300 text-center">
                  <div className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-900">
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    <span className="font-mono tabular-nums">
                      PIN: {record.pinCode}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 text-xs flex-1 min-w-0">
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Voucher / Control No.
                </dt>
                <dd className="font-mono font-bold text-slate-900 mt-0.5 break-all">
                  {record.referenceNumber}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Document Type
                </dt>
                <dd className="font-semibold text-slate-900 mt-0.5">
                  {record.documentType}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Payee / Claimant
                </dt>
                <dd className="font-semibold text-slate-900 mt-0.5 break-words">
                  {record.payee || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Amount
                </dt>
                <dd className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
                  {record.amount || '—'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Certifying Officer / Signatory
                </dt>
                <dd className="font-medium text-slate-800 mt-0.5">
                  {record.designatedSignatory}
                </dd>
              </div>
            </dl>
          </div>

          <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 text-[10px] text-slate-500">
            <span className="font-mono truncate" title={verifyUrl}>
              {verifyUrl}
            </span>
            <span className="whitespace-nowrap shrink-0 font-medium">
              Scan QR to view & log custody
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 pt-1 no-print">
        <button
          type="button"
          onClick={handlePrintSticker}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Print Sticker / Routing Slip</span>
        </button>
        <button
          type="button"
          onClick={handleDownloadStickerPdf}
          disabled={isDownloadingPdf}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isDownloadingPdf ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{isDownloadingPdf ? 'Generating PDF...' : 'Download Sticker PDF'}</span>
        </button>
      </div>
    </section>
  );
}
