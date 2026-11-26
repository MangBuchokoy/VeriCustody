import {
  ShieldCheck,
  QrCode,
  Building2,
  Smartphone,
  Monitor,
  LogOut,
  Lock,
} from 'lucide-react';
import type { AuthUserSession, DocumentRecord } from '../types/document';

export type PerspectiveMode = 'staff' | 'public';

interface DualPerspectiveBarProps {
  mode: PerspectiveMode;
  onChangeMode: (mode: PerspectiveMode) => void;
  currentUser: AuthUserSession | null;
  onLogout: () => void;
  documents: DocumentRecord[];
  activeVerifyTrackingId: string;
  onSelectVerifyTrackingId: (trackingId: string) => void;
  mobileFrameOnDesktop: boolean;
  onToggleMobileFrame: () => void;
}

export function DualPerspectiveBar({
  mode,
  onChangeMode,
  currentUser,
  onLogout,
  documents,
  activeVerifyTrackingId,
  onSelectVerifyTrackingId,
  mobileFrameOnDesktop,
  onToggleMobileFrame,
}: DualPerspectiveBarProps) {
  return (
    <div className="bg-slate-900 text-slate-100 border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Perspective Switcher */}
        <div className="flex items-center gap-3 min-w-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 whitespace-nowrap">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>Preview Perspective</span>
          </span>
          <div
            role="tablist"
            aria-label="Application perspective switcher"
            className="inline-flex items-center p-0.5 bg-slate-800 rounded-lg border border-slate-700"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'staff'}
              onClick={() => onChangeMode('staff')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'staff'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Building2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Internal Staff Portal</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'public'}
              onClick={() => onChangeMode('public')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'public'
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <QrCode className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Public QR Scan View</span>
            </button>
          </div>
        </div>

        {/* Right: Authenticated Session / Public Scan Controls */}
        <div className="flex items-center gap-3 flex-wrap">
          {mode === 'staff' ? (
            currentUser ? (
              <div className="flex items-center gap-2.5">
                <div className="flex items-center gap-2 text-xs text-slate-200">
                  <span className="font-mono truncate max-w-[200px]">
                    {currentUser.email}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide ${
                      currentUser.role === 'ADMIN'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-700 text-slate-100'
                    }`}
                  >
                    {currentUser.role}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                <Lock className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>Sign In Required</span>
              </div>
            )
          ) : (
            <div className="flex items-center gap-2.5">
              {documents.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="public-scan-doc-select"
                    className="text-xs text-slate-300 whitespace-nowrap hidden sm:inline"
                  >
                    Simulate Scan:
                  </label>
                  <select
                    id="public-scan-doc-select"
                    aria-label="Simulate QR scan document"
                    value={activeVerifyTrackingId}
                    onChange={(e) => onSelectVerifyTrackingId(e.target.value)}
                    className="bg-slate-800 border border-slate-700 text-slate-100 text-xs rounded-md px-2.5 py-1.5 font-mono focus-visible:outline-2 focus-visible:outline-emerald-400 max-w-[210px] cursor-pointer"
                  >
                    {documents.map((doc) => (
                      <option key={doc.id} value={doc.trackingId}>
                        {doc.trackingId} ({doc.privacyMode === 'PIN_PROTECTED' ? 'PIN' : 'Public'})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <button
                type="button"
                onClick={onToggleMobileFrame}
                aria-pressed={mobileFrameOnDesktop}
                className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {mobileFrameOnDesktop ? (
                  <>
                    <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Full Width</span>
                  </>
                ) : (
                  <>
                    <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Phone Frame</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
