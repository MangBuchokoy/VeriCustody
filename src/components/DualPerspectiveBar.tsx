import {
  ShieldCheck,
  QrCode,
  Building2,
  Smartphone,
  Monitor,
  LogOut,
  Lock,
  UserCheck,
  Eye,
  BarChart3,
  Layers,
  Shield,
} from 'lucide-react';
import { isAdminOrSuperAdmin } from '../lib/authRules';
import type { AuthUserSession, DeploymentMode } from '../types/document';

export type PerspectiveMode = 'staff' | 'public';

interface DualPerspectiveBarProps {
  mode: PerspectiveMode;
  onChangeMode: (mode: PerspectiveMode) => void;
  currentUser: AuthUserSession | null;
  deploymentMode: DeploymentMode;
  activeRouteName?: string;
  onNavigateHash?: (hash: string) => void;
  onLogout: () => void;
  mobileFrameOnDesktop: boolean;
  onToggleMobileFrame: () => void;
  verifyAsPublicOverride?: boolean;
  onChangeVerifyPerspective?: (asPublic: boolean) => void;
}

export function DualPerspectiveBar({
  mode,
  onChangeMode,
  currentUser,
  deploymentMode,
  activeRouteName,
  onNavigateHash,
  onLogout,
  mobileFrameOnDesktop,
  onToggleMobileFrame,
  verifyAsPublicOverride = false,
  onChangeVerifyPerspective,
}: DualPerspectiveBarProps) {
  const isViewingAsStaff = Boolean(currentUser) && !verifyAsPublicOverride;

  return (
    <div className="bg-slate-900 text-slate-100 border-b border-slate-800 no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Perspective Switcher & Deployment Mode Pill */}
        <div className="flex items-center gap-2.5 flex-wrap max-w-full min-w-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 whitespace-nowrap">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>VeriCustody</span>
          </span>

          <span
            data-testid="header-deployment-mode-pill"
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap shrink-0 ${
              deploymentMode === 'WHOLE_AGENCY'
                ? 'bg-indigo-950/90 text-indigo-200 border-indigo-700'
                : 'bg-slate-800 text-slate-300 border-slate-700'
            }`}
          >
            <Layers className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>
              {deploymentMode === 'WHOLE_AGENCY'
                ? 'Whole-Agency Mode'
                : 'Single-Office Mode'}
            </span>
          </span>

          <div
            role="tablist"
            aria-label="Application perspective switcher"
            className="flex flex-wrap sm:inline-flex items-center max-w-full p-0.5 bg-slate-800 rounded-lg border border-slate-700 gap-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'staff'}
              onClick={() => onChangeMode('staff')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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

        {/* Right: Authenticated Nav / Session or Public Scan Controls */}
        <div className="flex items-center gap-2.5 flex-wrap max-w-full">
          {mode === 'staff' ? (
            currentUser ? (
              <div className="flex items-center gap-2 flex-wrap max-w-full">
                {onNavigateHash && (
                  <nav
                    aria-label="Staff Portal Navigation"
                    className="flex flex-wrap items-center gap-1"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigateHash('#/dashboard')}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        activeRouteName === 'dashboard' ||
                        activeRouteName === 'dashboard-doc' ||
                        activeRouteName === 'dashboard-new'
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                      }`}
                    >
                      Registry
                    </button>
                    {isAdminOrSuperAdmin(currentUser.role) && (
                      <>
                        <button
                          type="button"
                          onClick={() => onNavigateHash('#/dashboard/analytics')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                            activeRouteName === 'dashboard-analytics'
                              ? 'bg-slate-800 text-white'
                              : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                          }`}
                        >
                          <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Bottleneck Analytics</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigateHash('#/dashboard/admin')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                            activeRouteName === 'dashboard-admin'
                              ? 'bg-slate-800 text-white'
                              : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                          }`}
                        >
                          <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Admin &amp; Directory</span>
                        </button>
                      </>
                    )}
                  </nav>
                )}

                <div className="flex items-center gap-1.5 text-xs text-slate-200 min-w-0">
                  <span className="font-mono truncate max-w-[175px]">
                    {currentUser.email}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-200 whitespace-nowrap">
                    {currentUser.office_code}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide whitespace-nowrap ${
                      currentUser.role === 'SUPER_ADMIN'
                        ? 'bg-emerald-500 text-slate-950'
                        : currentUser.role === 'ADMIN'
                        ? 'bg-indigo-400 text-slate-950'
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
            <div className="flex items-center gap-2.5 flex-wrap max-w-full">
              {onChangeVerifyPerspective && (
                <div
                  role="group"
                  aria-label="QR verification viewer perspective"
                  className="flex flex-wrap sm:inline-flex items-center max-w-full p-0.5 bg-slate-800 rounded-lg border border-slate-700 gap-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={!isViewingAsStaff}
                    onClick={() => onChangeVerifyPerspective(true)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      !isViewingAsStaff
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Eye className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Viewing as: Public / External Scanner</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={isViewingAsStaff}
                    onClick={() => onChangeVerifyPerspective(false)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isViewingAsStaff
                        ? 'bg-emerald-500 text-slate-950 font-semibold shadow-xs'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <UserCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Viewing as: Logged-In Office Staff</span>
                  </button>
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
