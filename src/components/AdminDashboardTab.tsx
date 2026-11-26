import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ShieldAlert,
  UserPlus,
  Trash2,
  Building2,
  ClipboardList,
  Check,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { authService } from '../services/authService';
import { storageService } from '../services/storageService';
import type {
  AccessRegistryEntry,
  AuditActionType,
  AuditLogEntry,
  AuthUserSession,
  OfficeSettings,
  UserRole,
} from '../types/document';

interface AdminDashboardTabProps {
  currentUser: AuthUserSession;
  officeSettings: OfficeSettings;
  onSaveOfficeSettings: (settings: OfficeSettings) => void;
  onRegistryUpdated: (registry: AccessRegistryEntry[]) => void;
  onBackToRegistry: () => void;
  onOpenVerify: (trackingId: string) => void;
}

export function AdminDashboardTab({
  currentUser,
  officeSettings,
  onSaveOfficeSettings,
  onRegistryUpdated,
  onBackToRegistry,
  onOpenVerify,
}: AdminDashboardTabProps) {
  const [registry, setRegistry] = useState<AccessRegistryEntry[]>(() =>
    authService.getAccessRegistry()
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() =>
    storageService.listAuditLogs()
  );

  // Add / Update user form
  const [userEmail, setUserEmail] = useState('');
  const [userName, setUserName] = useState('');
  const [userRole, setUserRole] = useState<UserRole>('STAFF');
  const [userOffice, setUserOffice] = useState(
    officeSettings.unitTitle || officeSettings.officeName
  );
  const [accessError, setAccessError] = useState('');
  const [accessMessage, setAccessMessage] = useState('');

  // Office metadata form
  const [officeName, setOfficeName] = useState(officeSettings.officeName);
  const [unitTitle, setUnitTitle] = useState(officeSettings.unitTitle);
  const [qrFooterMicroLabel, setQrFooterMicroLabel] = useState(
    officeSettings.qrFooterMicroLabel
  );
  const [settingsSaved, setSettingsSaved] = useState(false);

  // Audit filter
  const [auditSearch, setAuditSearch] = useState('');
  const [auditTypeFilter, setAuditTypeFilter] = useState<'ALL' | AuditActionType>(
    'ALL'
  );

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (auditTypeFilter !== 'ALL' && entry.actionType !== auditTypeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.actorEmail.toLowerCase().includes(q) ||
        entry.targetSummary.toLowerCase().includes(q) ||
        entry.details.toLowerCase().includes(q) ||
        (entry.trackingId || '').toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditSearch, auditTypeFilter]);

  if (currentUser.role !== 'ADMIN') {
    return (
      <div className="max-w-xl mx-auto bg-white border border-rose-200 rounded-xl p-8 text-center space-y-4">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-rose-50 text-rose-700">
          <ShieldAlert className="w-6 h-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          Administrator Access Required
        </h1>
        <p className="text-sm text-slate-600">
          Your current account ({currentUser.email}) holds the <strong>STAFF</strong> role. Only Office Administrators can manage recognized emails, office settings, and audit logs.
        </p>
        <button
          type="button"
          onClick={onBackToRegistry}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Return to Document Registry</span>
        </button>
      </div>
    );
  }

  function handleAddOrUpdateUser(e: FormEvent) {
    e.preventDefault();
    setAccessError('');
    setAccessMessage('');
    try {
      const updated = authService.addOrUpdateAllowedUser(
        {
          email: userEmail,
          name: userName,
          role: userRole,
          office: userOffice,
        },
        currentUser
      );
      setRegistry(updated);
      onRegistryUpdated(updated);
      const nextLogs = storageService.appendAuditLog({
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        actionType: 'ACCESS_LIST_UPDATED',
        targetSummary: userEmail.trim().toLowerCase(),
        details: `Granted ${userRole} access to ${userName.trim() || userEmail.trim().toLowerCase()} (${userOffice.trim() || 'Records Unit'}).`,
      });
      setAuditLogs(nextLogs);
      setUserEmail('');
      setUserName('');
      setAccessMessage('Access registry updated.');
    } catch (err) {
      setAccessError(
        err instanceof Error ? err.message : 'Unable to update access list.'
      );
    }
  }

  function handleToggleRole(entry: AccessRegistryEntry, nextRole: UserRole) {
    setAccessError('');
    setAccessMessage('');
    if (entry.role === nextRole) return;
    try {
      const updated = authService.addOrUpdateAllowedUser(
        {
          email: entry.email,
          name: entry.name,
          role: nextRole,
          office: entry.office,
        },
        currentUser
      );
      setRegistry(updated);
      onRegistryUpdated(updated);
      const nextLogs = storageService.appendAuditLog({
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        actionType: 'ACCESS_LIST_UPDATED',
        targetSummary: entry.email,
        details: `Changed role for ${entry.email} from ${entry.role} to ${nextRole}.`,
      });
      setAuditLogs(nextLogs);
      setAccessMessage(`Updated ${entry.email} to ${nextRole}.`);
    } catch (err) {
      setAccessError(
        err instanceof Error ? err.message : 'Unable to change user role.'
      );
    }
  }

  function handleRemoveUser(targetEmail: string) {
    setAccessError('');
    setAccessMessage('');
    try {
      const updated = authService.removeAllowedUser(targetEmail, currentUser);
      setRegistry(updated);
      onRegistryUpdated(updated);
      const nextLogs = storageService.appendAuditLog({
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        actionType: 'ACCESS_LIST_UPDATED',
        targetSummary: targetEmail,
        details: `Revoked office portal access for ${targetEmail}.`,
      });
      setAuditLogs(nextLogs);
      setAccessMessage(`Removed ${targetEmail} from access registry.`);
    } catch (err) {
      setAccessError(
        err instanceof Error ? err.message : 'Unable to remove user.'
      );
    }
  }

  function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    const cleaned: OfficeSettings = {
      officeName: officeName.trim() || officeSettings.officeName,
      unitTitle: unitTitle.trim(),
      qrFooterMicroLabel:
        qrFooterMicroLabel.trim() ||
        'Scan to verify PNPKI signature & custody trail',
    };
    onSaveOfficeSettings(cleaned);
    const nextLogs = storageService.appendAuditLog({
      actorEmail: currentUser.email,
      actorRole: currentUser.role,
      actionType: 'OFFICE_SETTINGS_UPDATED',
      targetSummary: cleaned.officeName,
      details: `Updated office metadata${cleaned.unitTitle ? ` (${cleaned.unitTitle})` : ''} and QR footer micro-label: "${cleaned.qrFooterMicroLabel}".`,
    });
    setAuditLogs(nextLogs);
    setSettingsSaved(true);
    setTimeout(() => setSettingsSaved(false), 2200);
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
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Admin Access & Settings
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Manage recognized staff accounts, office QR seal branding, and the office-wide audit trail.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 shrink-0">
          <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
          <span>Administrator: {currentUser.email}</span>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Recognized Email Allowlist & Office Metadata */}
        <div className="lg:col-span-6 space-y-6">
          {/* 1. Access Registry */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-slate-700" aria-hidden="true" />
                <span>Recognized Staff Access Registry</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Only listed email addresses can sign in to the internal staff portal.
              </p>
            </div>

            {accessError && (
              <div
                role="alert"
                className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
              >
                {accessError}
              </div>
            )}
            {accessMessage && (
              <div
                role="status"
                className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg"
              >
                {accessMessage}
              </div>
            )}

            <form
              onSubmit={handleAddOrUpdateUser}
              className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="admin-user-email"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Official Email
                  </label>
                  <input
                    id="admin-user-email"
                    type="email"
                    value={userEmail}
                    onChange={(e) => setUserEmail(e.target.value)}
                    placeholder="encoder@office.gov.ph"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-user-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Full Name
                  </label>
                  <input
                    id="admin-user-name"
                    type="text"
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    placeholder="e.g., Juan M. Dela Cruz"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-user-role"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Role Permission
                  </label>
                  <select
                    id="admin-user-role"
                    value={userRole}
                    onChange={(e) => setUserRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    <option value="STAFF">STAFF (Encoder)</option>
                    <option value="ADMIN">ADMIN (Full Control)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="admin-user-office"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Assigned Unit
                  </label>
                  <input
                    id="admin-user-office"
                    type="text"
                    value={userOffice}
                    onChange={(e) => setUserOffice(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add or Update Access</span>
                </button>
              </div>
            </form>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {registry.map((entry) => (
                <div
                  key={entry.email}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {entry.name}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          entry.role === 'ADMIN'
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {entry.role}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-slate-600 truncate mt-0.5">
                      {entry.email}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {entry.office}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label={`Role for ${entry.email}`}
                      value={entry.role}
                      onChange={(e) =>
                        handleToggleRole(entry, e.target.value as UserRole)
                      }
                      className="px-2 py-1 text-xs border border-slate-300 rounded bg-white text-slate-800 cursor-pointer"
                    >
                      <option value="STAFF">STAFF</option>
                      <option value="ADMIN">ADMIN</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleRemoveUser(entry.email)}
                      aria-label={`Remove ${entry.email}`}
                      className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 3. Office Metadata Settings */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-slate-700" aria-hidden="true" />
                <span>Office Metadata & QR Seal Settings</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Applied across the portal header, new draft defaults, and PDF QR footer stamps.
              </p>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-3">
              <div>
                <label
                  htmlFor="settings-office-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Office Name
                </label>
                <input
                  id="settings-office-name"
                  type="text"
                  value={officeName}
                  onChange={(e) => setOfficeName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="settings-unit-title"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Sub-Unit / Division Label (Optional)
                </label>
                <input
                  id="settings-unit-title"
                  type="text"
                  value={unitTitle}
                  onChange={(e) => setUnitTitle(e.target.value)}
                  placeholder="Leave blank to show agency name only"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="settings-qr-micro-label"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  QR Footer Micro-Label (max 52 characters)
                </label>
                <input
                  id="settings-qr-micro-label"
                  type="text"
                  maxLength={52}
                  value={qrFooterMicroLabel}
                  onChange={(e) => setQrFooterMicroLabel(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  required
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-1">
                {settingsSaved && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Settings Saved</span>
                  </span>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Save Office Settings</span>
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Right: Office-Wide Audit & Correction Log */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-slate-700" aria-hidden="true" />
                <span>Audit & Correction Log ({filteredAuditLogs.length})</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Every document upload, custody entry, correction note, and admin change by user email.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Filter audit logs"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter by email, tracking ID, or details..."
                className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <select
              aria-label="Filter audit logs by action type"
              value={auditTypeFilter}
              onChange={(e) =>
                setAuditTypeFilter(e.target.value as 'ALL' | AuditActionType)
              }
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-800 cursor-pointer"
            >
              <option value="ALL">All Actions</option>
              <option value="DOCUMENT_CREATED">Document Created</option>
              <option value="SIGNED_PDF_UPLOADED">Signed PDF Uploaded</option>
              <option value="CUSTODY_LOGGED">Custody Logged</option>
              <option value="CUSTODY_CORRECTION">Custody Correction</option>
              <option value="ACCESS_LIST_UPDATED">Access Registry Updated</option>
              <option value="OFFICE_SETTINGS_UPDATED">Office Settings Updated</option>
              <option value="USER_LOGIN">User Sign-In</option>
            </select>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-[680px] overflow-y-auto">
            {filteredAuditLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No audit entries match your filter.
              </div>
            ) : (
              filteredAuditLogs.map((item) => (
                <div key={item.id} className="p-3.5 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`font-semibold px-2 py-0.5 rounded text-[10px] tracking-wide ${
                        item.actionType === 'CUSTODY_CORRECTION'
                          ? 'bg-amber-100 text-amber-900'
                          : item.actionType === 'ACCESS_LIST_UPDATED' ||
                            item.actionType === 'OFFICE_SETTINGS_UPDATED'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {item.actionType.replace(/_/g, ' ')}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {new Date(item.timestamp).toLocaleString('en-PH')}
                    </span>
                  </div>
                  <div className="font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                    <span>{item.targetSummary}</span>
                    {item.trackingId && (
                      <button
                        type="button"
                        onClick={() => onOpenVerify(item.trackingId!)}
                        className="font-mono text-[11px] text-emerald-700 hover:underline cursor-pointer"
                      >
                        {item.trackingId}
                      </button>
                    )}
                  </div>
                  <p className="text-slate-600 leading-relaxed">{item.details}</p>
                  <div className="text-[11px] text-slate-500 font-mono">
                    Actor: {item.actorEmail} ({item.actorRole})
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
