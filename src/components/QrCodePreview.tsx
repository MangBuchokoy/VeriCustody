import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { generateQrCodeDataUrl } from '../lib/pdfQrStamper';
import { buildVerificationUrl } from '../lib/lifecycle';

interface QrCodePreviewProps {
  trackingId: string;
  size?: number;
  onOpenVerify?: (trackingId: string) => void;
  showCaption?: boolean;
}

export function QrCodePreview({
  trackingId,
  size = 132,
  onOpenVerify,
  showCaption = true,
}: QrCodePreviewProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    const origin = typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '';
    const url = buildVerificationUrl(trackingId, origin);
    generateQrCodeDataUrl(url, size * 2).then((res) => {
      if (active) setDataUrl(res);
    });
    return () => {
      active = false;
    };
  }, [trackingId, size]);

  return (
    <button
      type="button"
      onClick={() => onOpenVerify?.(trackingId)}
      disabled={!onOpenVerify}
      aria-label={`Open public verification page for ${trackingId}`}
      className="group inline-flex flex-col items-center gap-2 p-3 bg-white border border-slate-200 rounded-xl hover:border-slate-400 disabled:hover:border-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 transition-colors cursor-pointer disabled:cursor-default text-left"
    >
      <div
        style={{ width: size, height: size }}
        className="flex items-center justify-center bg-slate-50 rounded-lg overflow-hidden"
      >
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={`QR Code for ${trackingId}`}
            className="w-full h-full object-contain"
          />
        ) : (
          <div className="w-full h-full bg-slate-100 animate-pulse" />
        )}
      </div>
      {showCaption && (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 group-hover:text-slate-950 whitespace-nowrap">
          <span className="font-mono tabular-nums">{trackingId}</span>
          <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700" aria-hidden="true" />
        </span>
      )}
    </button>
  );
}
