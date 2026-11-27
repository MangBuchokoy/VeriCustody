import { useEffect, useState } from 'react';
import {
  DualPerspectiveBar,
  type PerspectiveMode,
} from './components/DualPerspectiveBar';
import { StaffPortal } from './components/StaffPortal';
import { DocumentWorkspace } from './components/DocumentWorkspace';
import { RegisterDraftModal } from './components/RegisterDraftModal';
import { IssueRevisionModal } from './components/IssueRevisionModal';
import { PublicVerifyPage } from './components/PublicVerifyPage';
import { PersonInChargeModal } from './components/PersonInChargeModal';
import { LoginScreen } from './components/LoginScreen';
import { AdminDashboardTab } from './components/AdminDashboardTab';
import { BottleneckAnalyticsPage } from './components/BottleneckAnalyticsPage';
import {
  canAccessRoute,
  parseAppRoute,
  type AppRoute,
} from './lib/authRules';
import { acknowledgeOfficialReceipt } from './lib/custodyRouting';
import { authService } from './services/authService';
import { storageService } from './services/storageService';
import type {
  AgencyUnit,
  AuthUserSession,
  DeploymentMode,
  DocumentRecord,
  OfficeSettings,
  StaffOfficer,
} from './types/document';

function navigateHash(hash: string) {
  if (window.location.hash !== hash) {
    window.location.hash = hash;
  }
}

export function App() {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<AuthUserSession | null>(() =>
    authService.getCurrentSession()
  );
  const [officeSettings, setOfficeSettings] = useState<OfficeSettings>(() =>
    storageService.getOfficeSettings()
  );
  const [deploymentMode, setDeploymentMode] = useState<DeploymentMode>(() =>
    storageService.getDeploymentMode()
  );
  const [agencyUnits, setAgencyUnits] = useState<AgencyUnit[]>(() =>
    storageService.listAgencyUnits()
  );
  const [staffOfficers, setStaffOfficers] = useState<StaffOfficer[]>(() =>
    storageService.listStaffOfficers()
  );
  const [activeStaff, setActiveStaff] = useState<StaffOfficer>(() =>
    storageService.getActiveStaff()
  );

  const [route, setRoute] = useState<AppRoute>(() =>
    parseAppRoute(window.location.hash)
  );
  const [authNotice, setAuthNotice] = useState<string>('');
  const [postLoginHash, setPostLoginHash] = useState<string>('#/dashboard');
  const [verifyTrackingId, setVerifyTrackingId] = useState<string>(() => {
    const initial = parseAppRoute(window.location.hash);
    return initial.name === 'verify' ? initial.trackingId : '';
  });
  const [isStaffManagerOpen, setIsStaffManagerOpen] = useState(false);
  const [mobileFrameOnDesktop, setMobileFrameOnDesktop] = useState(false);
  const [verifyAsPublicOverride, setVerifyAsPublicOverride] = useState(false);
  const [revisionParentDoc, setRevisionParentDoc] =
    useState<DocumentRecord | null>(null);

  // Enforce route guard whenever route or currentUser changes
  useEffect(() => {
    const check = canAccessRoute(currentUser, route);
    if (!check.allowed && check.redirectTo) {
      if (!currentUser && route.name !== 'login' && route.name !== 'verify') {
        const currentHash = window.location.hash;
        if (currentHash && currentHash.startsWith('#/dashboard')) {
          setPostLoginHash(currentHash);
        }
      }
      if (check.reason) {
        setAuthNotice(check.reason);
      }
      navigateHash(check.redirectTo);
      setRoute(parseAppRoute(check.redirectTo));
    }
  }, [route, currentUser]);

  // Initial seed
  useEffect(() => {
    let active = true;
    const origin = window.location.origin + window.location.pathname;
    storageService
      .ensureSeeded(origin)
      .then((seededDocs) => {
        if (!active) return;
        setDocuments(seededDocs);
        setAgencyUnits(storageService.listAgencyUnits());
        setDeploymentMode(storageService.getDeploymentMode());
        if (!verifyTrackingId && seededDocs.length > 0) {
          setVerifyTrackingId(seededDocs[0].trackingId);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Sync URL hash changes
  useEffect(() => {
    function handleHashChange() {
      const next = parseAppRoute(window.location.hash);
      setRoute(next);
      if (next.name === 'verify') {
        setVerifyTrackingId(next.trackingId);
      }
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const mode: PerspectiveMode = route.name === 'verify' ? 'public' : 'staff';

  function handleChangeMode(nextMode: PerspectiveMode) {
    setAuthNotice('');
    if (nextMode === 'public') {
      const fallbackId =
        verifyTrackingId || documents[0]?.trackingId || 'DOC-2026-8F92A';
      setVerifyTrackingId(fallbackId);
      const hash = `#/verify/${encodeURIComponent(fallbackId)}`;
      navigateHash(hash);
      setRoute({ name: 'verify', trackingId: fallbackId });
    } else {
      const target = currentUser ? '#/dashboard' : '#/login';
      navigateHash(target);
      setRoute(parseAppRoute(target));
    }
  }

  function handleChangeVerifyPerspective(asPublic: boolean) {
    if (!asPublic && !currentUser) {
      const currentVerifyHash = `#/verify/${encodeURIComponent(
        verifyTrackingId || documents[0]?.trackingId || 'DOC-2026-8F92A'
      )}`;
      setPostLoginHash(currentVerifyHash);
      setVerifyAsPublicOverride(false);
      setAuthNotice(
        'Sign in as STAFF or ADMIN to unlock Staff Quick-Log on QR scan.'
      );
      navigateHash('#/login');
      setRoute({ name: 'login' });
      return;
    }
    setVerifyAsPublicOverride(asPublic);
  }

  function handleOpenVerify(trackingId: string) {
    setVerifyTrackingId(trackingId);
    const hash = `#/verify/${encodeURIComponent(trackingId)}`;
    navigateHash(hash);
    setRoute({ name: 'verify', trackingId });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleLoginSuccess(session: AuthUserSession) {
    setCurrentUser(session);
    setAuthNotice('');
    setVerifyAsPublicOverride(false);
    storageService.appendAuditLog({
      actorEmail: session.email,
      actorRole: session.role,
      actionType: 'USER_LOGIN',
      targetSummary: session.email,
      details: `Signed in to internal staff portal with ${session.role} role.`,
    });
    const nextRoute = parseAppRoute(postLoginHash);
    const check = canAccessRoute(session, nextRoute);
    const targetHash = check.allowed ? postLoginHash : '#/dashboard';
    setPostLoginHash('#/dashboard');
    navigateHash(targetHash);
    setRoute(parseAppRoute(targetHash));
  }

  function handleLogout() {
    authService.logout();
    setCurrentUser(null);
    setVerifyAsPublicOverride(false);
    setAuthNotice('You have been signed out of the staff portal.');
    navigateHash('#/login');
    setRoute({ name: 'login' });
  }

  function handleSaveStaffDirectory(
    updatedList: StaffOfficer[],
    savedOfficer: StaffOfficer
  ) {
    setStaffOfficers(updatedList);
    storageService.saveStaffOfficers(updatedList);
    if (activeStaff.id === savedOfficer.id) {
      setActiveStaff(savedOfficer);
      storageService.setActiveStaff(savedOfficer);
    }
  }

  function handleSaveOfficeSettings(nextSettings: OfficeSettings) {
    storageService.saveOfficeSettings(nextSettings);
    setOfficeSettings(nextSettings);
  }

  function handleChangeDeploymentMode(nextMode: DeploymentMode) {
    storageService.setDeploymentMode(nextMode);
    setDeploymentMode(nextMode);
  }

  function handleSaveAgencyUnits(nextUnits: AgencyUnit[]) {
    storageService.saveAgencyUnits(nextUnits);
    setAgencyUnits(nextUnits);
  }

  function handleQuickAcknowledge(doc: DocumentRecord) {
    if (!currentUser) return;
    try {
      const updated = acknowledgeOfficialReceipt(doc, currentUser);
      storageService.saveDocument(updated);
      storageService.appendAuditLog({
        actorEmail: currentUser.email,
        actorRole: currentUser.role,
        actionType: 'RECEIPT_ACKNOWLEDGED',
        trackingId: doc.trackingId,
        targetSummary: `${currentUser.office_code} — ${currentUser.office_name}`,
        details: `One-tap receipt acknowledgment from dashboard queue by ${currentUser.name} (${currentUser.office_code}).`,
      });
      setDocuments(storageService.listDocuments());
    } catch (err) {
      setAuthNotice(
        err instanceof Error ? err.message : 'Unable to acknowledge receipt.'
      );
    }
  }

  function handleRequestStaffLoginFromVerify(trackingId: string) {
    const returnHash = `#/verify/${encodeURIComponent(trackingId)}`;
    setPostLoginHash(returnHash);
    setVerifyAsPublicOverride(false);
    setAuthNotice(
      'Sign in with a recognized agency email to view internal records or log custody.'
    );
    navigateHash('#/login');
    setRoute({ name: 'login' });
  }

  function handleRecordRegistered(newRecord: DocumentRecord) {
    setDocuments(storageService.listDocuments());
    const hash = `#/dashboard/documents/${encodeURIComponent(newRecord.id)}`;
    navigateHash(hash);
    setRoute({ name: 'dashboard-doc', docId: newRecord.id });
  }

  function handleRecordUpdated(updated: DocumentRecord) {
    setDocuments(storageService.listDocuments());
    if (route.name === 'verify') {
      return;
    }
    const hash = `#/dashboard/documents/${encodeURIComponent(updated.id)}`;
    navigateHash(hash);
    setRoute({ name: 'dashboard-doc', docId: updated.id });
  }

  function handleRevisionIssued(newRevision: DocumentRecord) {
    setDocuments(storageService.listDocuments());
    setRevisionParentDoc(null);
    const hash = `#/dashboard/documents/${encodeURIComponent(newRevision.id)}`;
    navigateHash(hash);
    setRoute({ name: 'dashboard-doc', docId: newRevision.id });
  }

  function handleSelectDocumentById(docId: string) {
    const hash = `#/dashboard/documents/${encodeURIComponent(docId)}`;
    navigateHash(hash);
    setRoute({ name: 'dashboard-doc', docId });
  }

  async function handleResetDemo() {
    setIsLoading(true);
    const origin = window.location.origin + window.location.pathname;
    const docs = await storageService.resetDemoData(origin);
    setDocuments(docs);
    setAgencyUnits(storageService.listAgencyUnits());
    setDeploymentMode(storageService.getDeploymentMode());
    const refreshed = authService.getCurrentSession();
    setCurrentUser(refreshed);
    navigateHash('#/dashboard');
    setRoute({ name: 'dashboard' });
    if (docs.length > 0) {
      setVerifyTrackingId(docs[0].trackingId);
    }
    setIsLoading(false);
  }

  const selectedDocument =
    route.name === 'dashboard-doc'
      ? documents.find((d) => d.id === route.docId)
      : undefined;

  const verifyRecord = documents.find(
    (d) => d.trackingId.toUpperCase() === verifyTrackingId.trim().toUpperCase()
  );

  const effectiveVerifyStaffUser =
    currentUser && !verifyAsPublicOverride ? currentUser : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      <DualPerspectiveBar
        mode={mode}
        onChangeMode={handleChangeMode}
        currentUser={currentUser}
        deploymentMode={deploymentMode}
        activeRouteName={route.name}
        onNavigateHash={(hash) => {
          setAuthNotice('');
          navigateHash(hash);
          setRoute(parseAppRoute(hash));
        }}
        onLogout={handleLogout}
        mobileFrameOnDesktop={mobileFrameOnDesktop}
        onToggleMobileFrame={() => setMobileFrameOnDesktop((p) => !p)}
        verifyAsPublicOverride={verifyAsPublicOverride}
        onChangeVerifyPerspective={handleChangeVerifyPerspective}
      />

      <main className="flex-1 w-full">
        {isLoading ? (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-4">
            <div className="h-8 w-64 bg-slate-200 rounded animate-pulse" />
            <div className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
            <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
          </div>
        ) : route.name === 'verify' ? (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
            <div
              className={
                mobileFrameOnDesktop
                  ? 'max-w-[430px] mx-auto bg-[#F8FAFC] border-8 border-slate-900 rounded-[2.25rem] p-3.5 shadow-2xl'
                  : 'max-w-3xl mx-auto'
              }
            >
              <PublicVerifyPage
                trackingId={verifyTrackingId}
                record={verifyRecord}
                allDocuments={documents}
                officeSettings={officeSettings}
                deploymentMode={deploymentMode}
                agencyUnits={agencyUnits}
                activeStaffUser={effectiveVerifyStaffUser}
                onOpenVerify={handleOpenVerify}
                onRecordUpdated={handleRecordUpdated}
                onReturnToPortal={() => handleChangeMode('staff')}
                onRequestStaffLogin={handleRequestStaffLoginFromVerify}
              />
            </div>
          </div>
        ) : !currentUser || route.name === 'login' ? (
          <LoginScreen
            officeSettings={officeSettings}
            notice={authNotice}
            onLoginSuccess={handleLoginSuccess}
            onOpenPublicVerify={() => handleChangeMode('public')}
          />
        ) : (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-4">
            {authNotice && (
              <div
                role="alert"
                className="px-4 py-3 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-between gap-3"
              >
                <span>{authNotice}</span>
                <button
                  type="button"
                  onClick={() => setAuthNotice('')}
                  className="text-amber-800 hover:text-amber-950 font-semibold cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {route.name === 'dashboard-admin' ? (
              <AdminDashboardTab
                currentUser={currentUser}
                officeSettings={officeSettings}
                deploymentMode={deploymentMode}
                agencyUnits={agencyUnits}
                documents={documents}
                onChangeDeploymentMode={handleChangeDeploymentMode}
                onSaveAgencyUnits={handleSaveAgencyUnits}
                onSaveOfficeSettings={handleSaveOfficeSettings}
                onRegistryUpdated={() => {
                  const refreshed = authService.getCurrentSession();
                  if (!refreshed) {
                    handleLogout();
                  } else {
                    setCurrentUser(refreshed);
                  }
                }}
                onBackToRegistry={() => {
                  navigateHash('#/dashboard');
                  setRoute({ name: 'dashboard' });
                }}
                onOpenVerify={handleOpenVerify}
                onSelectDocument={handleSelectDocumentById}
              />
            ) : route.name === 'dashboard-analytics' ? (
              <BottleneckAnalyticsPage
                currentUser={currentUser}
                deploymentMode={deploymentMode}
                units={agencyUnits}
                documents={documents}
                onBackToRegistry={() => {
                  navigateHash('#/dashboard');
                  setRoute({ name: 'dashboard' });
                }}
                onOpenAdminSettings={() => {
                  navigateHash('#/dashboard/admin');
                  setRoute({ name: 'dashboard-admin' });
                }}
                onSelectDocument={handleSelectDocumentById}
              />
            ) : selectedDocument ? (
              <DocumentWorkspace
                record={selectedDocument}
                allDocuments={documents}
                currentUser={currentUser}
                officeName={officeSettings.officeName}
                deploymentMode={deploymentMode}
                agencyUnits={agencyUnits}
                staffOfficers={staffOfficers}
                onBack={() => {
                  navigateHash('#/dashboard');
                  setRoute({ name: 'dashboard' });
                }}
                onRecordUpdated={handleRecordUpdated}
                onOpenVerify={handleOpenVerify}
                onIssueRevision={(doc) => setRevisionParentDoc(doc)}
                onSelectDocumentById={handleSelectDocumentById}
              />
            ) : (
              <StaffPortal
                documents={documents}
                currentUser={currentUser}
                officeSettings={officeSettings}
                deploymentMode={deploymentMode}
                agencyUnits={agencyUnits}
                onOpenRegister={() => {
                  navigateHash('#/dashboard/new');
                  setRoute({ name: 'dashboard-new' });
                }}
                onOpenStaffManager={() => setIsStaffManagerOpen(true)}
                onOpenAdmin={() => {
                  navigateHash('#/dashboard/admin');
                  setRoute({ name: 'dashboard-admin' });
                }}
                onOpenAnalytics={() => {
                  navigateHash('#/dashboard/analytics');
                  setRoute({ name: 'dashboard-analytics' });
                }}
                onSelectDocument={(doc) => {
                  const hash = `#/dashboard/documents/${encodeURIComponent(doc.id)}`;
                  navigateHash(hash);
                  setRoute({ name: 'dashboard-doc', docId: doc.id });
                }}
                onOpenVerify={handleOpenVerify}
                onIssueRevision={(doc) => setRevisionParentDoc(doc)}
                onQuickAcknowledge={handleQuickAcknowledge}
                onResetDemo={handleResetDemo}
              />
            )}
          </div>
        )}
      </main>

      {currentUser && (
        <>
          <RegisterDraftModal
            isOpen={route.name === 'dashboard-new'}
            onClose={() => {
              navigateHash('#/dashboard');
              setRoute({ name: 'dashboard' });
            }}
            existingTrackingIds={documents.map((d) => d.trackingId)}
            currentUser={currentUser}
            officeSettings={officeSettings}
            agencyUnits={agencyUnits}
            staffOfficers={staffOfficers}
            onRegistered={handleRecordRegistered}
          />

          <IssueRevisionModal
            parentRecord={revisionParentDoc}
            existingTrackingIds={documents.map((d) => d.trackingId)}
            currentUser={currentUser}
            officeSettings={officeSettings}
            onClose={() => setRevisionParentDoc(null)}
            onRevisionIssued={handleRevisionIssued}
          />

          <PersonInChargeModal
            isOpen={isStaffManagerOpen}
            onClose={() => setIsStaffManagerOpen(false)}
            staffOfficers={staffOfficers}
            activeStaff={activeStaff}
            onSaveStaffList={handleSaveStaffDirectory}
            onSelectActiveStaff={(officer) => {
              setActiveStaff(officer);
              storageService.setActiveStaff(officer);
            }}
          />
        </>
      )}
    </div>
  );
}

export default App;
