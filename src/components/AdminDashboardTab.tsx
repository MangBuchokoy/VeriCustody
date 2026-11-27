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
  Layers,
  Eye,
} from 'lucide-react';
import { isAdminOrSuperAdmin } from '../lib/authRules';
import { authService } from '../services/authService';
import { storageService } from '../services/storageService';
import type {
  AccessRegistryEntry,
  AgencyUnit,
  AuditActionType,
  AuditLogEntry,
  AuthUserSession,
  DeploymentMode,
  DocumentRecord,
  OfficeSettings,
  UserRole,
} from '../types/document';
import { OrgChartPanel } from './OrgChartPanel';

interface AdminDashboardTabProps {
  currentUser: AuthUserSession;
  officeSettings: OfficeSettings;
  deploymentMode: DeploymentMode;
  agencyUnits: AgencyUnit[];
  documents: DocumentRecord[];
  onChangeDeploymentMode: (mode: DeploymentMode) => void;
  onSaveAgencyUnits: (units: AgencyUnit[]) => void;
  onSaveOfficeSettings: (settings: OfficeSettings) => void;
  onRegistryUpdated: (registry: AccessRegistryEntry[]) => void;
  onBackToRegistry: () => void;
  onOpenVerify: (trackingId: string) => void;
  onSelectDocument: (docId: string) => void;
}

export function AdminDashboardTab({
  currentUser,
  officeSettings,
  deploymentMode,
  agencyUnits,
  documents,
  onChangeDeploymentMode,
  onSaveAgencyUnits,
  onSaveOfficeSettings,
  onRegistryUpdated,
  onBackToRegistry,
  onOpenVerify,
  onSelectDocument,
}: AdminDashboardTabProps) {
  const isSuperAdmin = currentUser.role === 'SUPER_ADMIN';
  const activeUnits = useMemo(
    () => agencyUnits.filter((u) => u.is_active),
    [agencyUnits]
  );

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
  const [userOfficeId, setUserOfficeId] = useState<string>(
    currentUser.office_id || activeUnits[0]?.id || ''
  );
  const [accessError, setAccessError] = useState('');
  const [accessMessage, setAccessMessage] = useState('');

  // Office metadata form
  const [officeName, setOfficeName] = useState(officeSettings.officeName);
  const [unitTitle, setUnitTitle] = useState(officeSettings.unitTitle);
  const [qrFooterMicroLabel, setQrFooterMicroLabel] = useState(
    officeSettings.qrFooterMicroLabel
  );
  const [agencyTransparencyEnabled, setAgencyTransparencyEnabled] = useState(
    officeSettings.agencyTransparencyEnabled ?? true
  );
  const [settingsSaved, setSettingsSaved] = useState(false);

  // Audit filter
  const [auditSearch, setAuditSearch] = useState('');
  const [auditTypeFilter, setAuditTypeFilter] = useState<'ALL' | AuditActionType>(
    'ALL'
  );

  const visibleRegistry = useMemo(() => {
    if (isSuperAdmin) return registry;
    return registry.filter((entry) => entry.office_id === currentUser.office_id);
  }, [registry, isSuperAdmin, currentUser.office_id]);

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

  if (!isAdminOrSuperAdmin(currentUser.role)) {
    return (
      <div className="max-w-xl mx-auto bg-white border border-rose-200 rounded-xl p-8 text-center space-y-4">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-rose-50 text-rose-700">
          <ShieldAlert className="w-6 h-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          Administrator Access Required
        </h1>
        <p className="text-sm text-slate-600">
          Your current account ({currentUser.email}) holds the <strong>STAFF</strong> role. Only Unit Administrators or Super Administrators can manage recognized emails, directory structure, and audit logs.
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

  function handleSelectDeploymentMode(nextMode: DeploymentMode) {
    if (!isSuperAdmin || nextMode === deploymentMode) return;
    onChangeDeploymentMode(nextMode);
    const nextLogs = storageService.appendAuditLog({
      actorEmail: currentUser.email,
      actorRole: currentUser.role,
      actionType: 'DEPLOYMENT_MODE_CHANGED',
      targetSummary:
        nextMode === 'WHOLE_AGENCY' ? 'Whole-Agency Mode' : 'Single-Office Mode',
      details: `Switched System Architecture Mode from ${deploymentMode} to ${nextMode}.`,
    });
    setAuditLogs(nextLogs);
  }

  function handleToggleTransparency(enabled: boolean) {
    if (!isSuperAdmin) return;
    setAgencyTransparencyEnabled(enabled);
    const nextSettings: OfficeSettings = {
      ...officeSettings,
      agencyTransparencyEnabled: enabled,
    };
    onSaveOfficeSettings(nextSettings);
    const nextLogs = storageService.appendAuditLog({
      actorEmail: currentUser.email,
      actorRole: currentUser.role,
      actionType: 'OFFICE_SETTINGS_UPDATED',
      targetSummary: 'Agency-Wide Tracker Transparency',
      details: `${enabled ? 'Enabled' : 'Restricted'} Agency-Wide Tracker visibility for unit clerks & unit admins.`,
    });
    setAuditLogs(nextLogs);
  }

  function handleSaveUnitsFromOrgChart(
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
  ) {
    onSaveAgencyUnits(updatedUnits);
    if (syncedUnit) {
      const nextRegistry = authService.syncUnitMetadata(syncedUnit);
      setRegistry(nextRegistry);
      onRegistryUpdated(nextRegistry);
    }
    if (audit) {
      const nextLogs = storageService.appendAuditLog({
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        actionType: audit.actionType,
        targetSummary: audit.targetSummary,
        details: audit.details,
      });
      setAuditLogs(nextLogs);
    }
  }

  function handleBulkReassignAndDeactivate(
    fromUnitId: string,
    targetUnit: AgencyUnit,
    updatedUnits: AgencyUnit[],
    deactivatedUnit: AgencyUnit,
    movedCount: number
  ) {
    const { updatedRegistry } = authService.reassignUsersFromUnit(
      fromUnitId,
      targetUnit
    );
    setRegistry(updatedRegistry);
    onRegistryUpdated(updatedRegistry);
    onSaveAgencyUnits(updatedUnits);

    storageService.appendAuditLog({
      actorEmail: currentUser.email,
      actorRole: currentUser.role,
      actionType: 'STAFF_REASSIGNED',
      targetSummary: `${deactivatedUnit.code} → ${targetUnit.code}`,
      details: `Reassigned ${movedCount} staff account(s) from ${deactivatedUnit.code} to ${targetUnit.code} — ${targetUnit.name}.`,
    });
    const nextLogs = storageService.appendAuditLog({
      actorEmail: currentUser.email,
      actorRole: currentUser.role,
      actionType: 'AGENCY_UNIT_DEACTIVATED',
      targetSummary: `${deactivatedUnit.code} — ${deactivatedUnit.name}`,
      details: `Soft-deactivated ${deactivatedUnit.code} after reassigning assigned staff; historical references preserved.`,
    });
    setAuditLogs(nextLogs);
  }

  function handleAddOrUpdateUser(e: FormEvent) {
    e.preventDefault();
    setAccessError('');
    setAccessMessage('');
    const targetUnitId = isSuperAdmin ? userOfficeId : currentUser.office_id;
    const targetUnit =
      agencyUnits.find((u) => u.id === targetUnitId) ?? activeUnits[0];
    try {
      const updated = authService.addOrUpdateAllowedUser(
        {
          email: userEmail,
          name: userName,
          role: userRole,
          office: targetUnit?.name || currentUser.office_name,
          office_id: targetUnit?.id || currentUser.office_id,
        },
        currentUser,
        agencyUnits
      );
      setRegistry(updated);
      onRegistryUpdated(updated);
      const nextLogs = storageService.appendAuditLog({
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        actionType: 'ACCESS_LIST_UPDATED',
        targetSummary: userEmail.trim().toLowerCase(),
        details: `Granted ${userRole} access to ${
          userName.trim() || userEmail.trim().toLowerCase()
        } (${targetUnit?.code || currentUser.office_code} — ${
          targetUnit?.name || currentUser.office_name
        }).`,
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
          office: entry.office_name || entry.office,
          office_id: entry.office_id,
        },
        currentUser,
        agencyUnits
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
      agencyTransparencyEnabled,
    };
    onSaveOfficeSettings(cleaned);
    const nextLogs = storageService.appendAuditLog({
      actorEmail: currentUser.email,
      actorRole: currentUser.role,
      actionType: 'OFFICE_SETTINGS_UPDATED',
      targetSummary: cleaned.officeName,
      details: `Updated office metadata${
        cleaned.unitTitle ? ` (${cleaned.unitTitle})` : ''
      } and QR footer micro-label: "${cleaned.qrFooterMicroLabel}".`,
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
            Admin Access, Directory &amp; Architecture
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Configure Single-Office vs. Whole-Agency deployment, manage division hierarchies, staff allowlists, and audit logs.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 shrink-0">
          <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
          <span>
            {currentUser.role}: {currentUser.email} ({currentUser.office_code})
          </span>
        </div>
      </header>

      {/* 1. System Architecture Mode Card */}
      <section
        aria-label="System Architecture Mode"
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-slate-700" aria-hidden="true" />
              <span>System Architecture Mode</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isSuperAdmin
                ? 'Choose between standalone single-office encoding or multi-division Whole-Agency handshake routing.'
                : 'Read-only status. Only a Super Admin can switch System Architecture Mode.'}
            </p>
          </div>

          {deploymentMode === 'WHOLE_AGENCY' && isSuperAdmin && (
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={agencyTransparencyEnabled}
                onChange={(e) => handleToggleTransparency(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
              />
              <Eye className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span>Allow Unit Staff to view Agency-Wide Tracker</span>
            </label>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            disabled={!isSuperAdmin}
            onClick={() => handleSelectDeploymentMode('SINGLE_OFFICE')}
            className={`p-4 rounded-xl border text-left transition-all ${
              deploymentMode === 'SINGLE_OFFICE'
                ? 'border-slate-900 bg-slate-50 ring-2 ring-slate-900/10'
                : 'border-slate-200 bg-white hover:border-slate-300'
            } ${!isSuperAdmin ? 'opacity-80 cursor-default' : 'cursor-pointer'}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-900">
                Single-Office Mode
              </span>
              {deploymentMode === 'SINGLE_OFFICE' && (
                <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold uppercase tracking-wider">
                  Active
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Standalone office operation. Clerks manually encode all outgoing and incoming handoffs with wet-ink logbook photos; external offices need zero accounts.
            </p>
          </button>

          <button
            type="button"
            disabled={!isSuperAdmin}
            onClick={() => handleSelectDeploymentMode('WHOLE_AGENCY')}
            className={`p-4 rounded-xl border text-left transition-all ${
              deploymentMode === 'WHOLE_AGENCY'
                ? 'border-indigo-700 bg-indigo-50/70 ring-2 ring-indigo-600/15'
                : 'border-slate-200 bg-white hover:border-slate-300'
            } ${!isSuperAdmin ? 'opacity-80 cursor-default' : 'cursor-pointer'}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-900">
                Whole-Agency Mode
              </span>
              {deploymentMode === 'WHOLE_AGENCY' && (
                <span className="px-2 py-0.5 rounded bg-indigo-700 text-white text-[10px] font-bold uppercase tracking-wider">
                  Active
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Multi-division routing with two-way digital receipt acknowledgment, <span className="font-mono">AGENCY_INTERNAL</span> privacy tier, split queues, and per-division dwell analytics.
            </p>
          </button>
        </div>
      </section>

      {/* 2. Relational Agency Directory & Interactive Org Chart */}
      <OrgChartPanel
        currentUser={currentUser}
        units={agencyUnits}
        registry={registry}
        documents={documents}
        onSaveUnits={handleSaveUnitsFromOrgChart}
        onBulkReassignAndDeactivate={handleBulkReassignAndDeactivate}
        onSelectDocument={onSelectDocument}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Recognized Email Allowlist & Office Metadata */}
        <div className="lg:col-span-6 space-y-6">
          {/* 3. Access Registry */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-slate-700" aria-hidden="true" />
                <span>
                  Recognized Staff Access Registry ({visibleRegistry.length})
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isSuperAdmin
                  ? 'Assign staff and unit admins across any active agency unit.'
                  : `Scoped to your division (${currentUser.office_code} — ${currentUser.office_name}).`}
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
                    <option value="STAFF">STAFF (Unit Clerk)</option>
                    <option value="ADMIN">ADMIN (Unit Admin)</option>
                    {isSuperAdmin && (
                      <option value="SUPER_ADMIN">
                        SUPER_ADMIN (Agency-Wide)
                      </option>
                    )}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="admin-user-office"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Assigned Agency Unit
                  </label>
                  {isSuperAdmin ? (
                    <select
                      id="admin-user-office"
                      value={userOfficeId}
                      onChange={(e) => setUserOfficeId(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                    >
                      {activeUnits.map((unit) => (
                        <option key={unit.id} value={unit.id}>
                          {unit.code} — {unit.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id="admin-user-office"
                      type="text"
                      value={`${currentUser.office_code} — ${currentUser.office_name}`}
                      disabled
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md bg-slate-100 text-slate-600"
                    />
                  )}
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
              {visibleRegistry.map((entry) => {
                const canModifyEntry =
                  isSuperAdmin ||
                  (entry.role !== 'SUPER_ADMIN' &&
                    entry.office_id === currentUser.office_id);
                return (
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
                            entry.role === 'SUPER_ADMIN'
                              ? 'bg-emerald-700 text-white'
                              : entry.role === 'ADMIN'
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {entry.role}
                        </span>
                        <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                          {entry.office_code}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-slate-600 truncate mt-0.5">
                        {entry.email}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {entry.office_name || entry.office}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        aria-label={`Role for ${entry.email}`}
                        value={entry.role}
                        disabled={!canModifyEntry}
                        onChange={(e) =>
                          handleToggleRole(entry, e.target.value as UserRole)
                        }
                        className="px-2 py-1 text-xs border border-slate-300 rounded bg-white text-slate-800 disabled:bg-slate-100 cursor-pointer"
                      >
                        <option value="STAFF">STAFF</option>
                        <option value="ADMIN">ADMIN</option>
                        {isSuperAdmin && (
                          <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                        )}
                      </select>
                      <button
                        type="button"
                        disabled={!canModifyEntry}
                        onClick={() => handleRemoveUser(entry.email)}
                        aria-label={`Remove ${entry.email}`}
                        className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-40 rounded transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. Office Metadata Settings */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-slate-700" aria-hidden="true" />
                <span>Office Metadata &amp; QR Seal Settings</span>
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
                  Agency / Office Name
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
                  Default Records Unit Label (Optional)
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
                <span>Audit &amp; Correction Log ({filteredAuditLogs.length})</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Every document upload, receipt acknowledgment, directory change, and security event.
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
              <option value="RECEIPT_ACKNOWLEDGED">Receipt Acknowledged</option>
              <option value="CUSTODY_CORRECTION">Custody Correction</option>
              <option value="DOCUMENT_SUPERSEDED">Document Superseded</option>
              <option value="PIN_LOCKOUT_TRIGGERED">PIN Brute-Force Lockout</option>
              <option value="DEPLOYMENT_MODE_CHANGED">Architecture Mode Changed</option>
              <option value="AGENCY_UNIT_CREATED">Agency Unit Created</option>
              <option value="AGENCY_UNIT_UPDATED">Agency Unit Updated</option>
              <option value="AGENCY_UNIT_DEACTIVATED">Agency Unit Deactivated</option>
              <option value="STAFF_REASSIGNED">Staff Reassigned</option>
              <option value="ACCESS_LIST_UPDATED">Access Registry Updated</option>
              <option value="OFFICE_SETTINGS_UPDATED">Office Settings Updated</option>
              <option value="USER_LOGIN">User Sign-In</option>
            </select>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-[760px] overflow-y-auto">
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
                        item.actionType === 'PIN_LOCKOUT_TRIGGERED' ||
                        item.actionType === 'AGENCY_UNIT_DEACTIVATED'
                          ? 'bg-rose-700 text-white'
                          : item.actionType === 'RECEIPT_ACKNOWLEDGED'
                          ? 'bg-emerald-700 text-white'
                          : item.actionType === 'CUSTODY_CORRECTION' ||
                            item.actionType === 'DOCUMENT_SUPERSEDED'
                          ? 'bg-amber-100 text-amber-900'
                          : item.actionType === 'ACCESS_LIST_UPDATED' ||
                            item.actionType === 'OFFICE_SETTINGS_UPDATED' ||
                            item.actionType === 'DEPLOYMENT_MODE_CHANGED' ||
                            item.actionType === 'AGENCY_UNIT_CREATED' ||
                            item.actionType === 'AGENCY_UNIT_UPDATED' ||
                            item.actionType === 'STAFF_REASSIGNED'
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
