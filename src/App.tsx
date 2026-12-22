import React, { useEffect } from 'react';
import { OpsProvider, useOps } from './context/OpsContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthPage } from './pages/AuthPage';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { NewReportModal } from './components/modals/NewReportModal';
import { FieldInspectionModal } from './components/modals/FieldInspectionModal';
import { OperationsMap } from './components/map/OperationsMap';
import { ReportsPage } from './pages/ReportsPage';
import { InspectionsPage } from './pages/InspectionsPage';
import { WorkAssignmentsPage } from './pages/WorkAssignmentsPage';
import { RecurringIssuesPage } from './pages/RecurringIssuesPage';
import { GovernmentLandPage } from './pages/GovernmentLandPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';
import { Button, ErrorState, Toast } from './components/ui';

const AppShell: React.FC = () => {
  const {
    activeSection,
    syncFailed,
    role,
    state,
    toasts,
    dismissToast,
    isNewReportOpen,
    closeNewReport,
    activeInspectLocationId,
    setActiveInspectLocationId,
  } = useOps();
  const { mode, profile, logoutError } = useAuth();

  // Citizens stay inside the spatial Google-Maps-style experience for Explore & My Reports
  const isSpatialView =
    activeSection === 'map' || (role === 'citizen' && activeSection === 'reports');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isNewReportOpen) closeNewReport();
      else if (activeInspectLocationId) setActiveInspectLocationId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeInspectLocationId, closeNewReport, isNewReportOpen, setActiveInspectLocationId]);

  const renderSection = () => {
    if (role === 'citizen' && activeSection === 'reports') {
      return <OperationsMap panelMode="my_reports" />;
    }
    switch (activeSection) {
      case 'map':
        return <OperationsMap panelMode={role === 'field_worker' ? 'worker_next' : 'explore'} />;
      case 'reports':
        return <ReportsPage />;
      case 'inspections':
        return <InspectionsPage />;
      case 'assignments':
        return <WorkAssignmentsPage />;
      case 'recurring':
        return <RecurringIssuesPage />;
      case 'land':
        return <GovernmentLandPage />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <OperationsMap panelMode="explore" />;
    }
  };

  return (
    <div
      className={`flex h-dvh w-screen flex-col overflow-hidden bg-[#f6f6f4] text-[#111214] ${
        role === 'citizen' && state.settings.seniorMode ? 'senior-mode' : ''
      }`}
    >
      {/* Unified full-bleed top navigation bar */}
      <Header />

      {syncFailed && (
        <div
          role="alert"
          className="flex items-center justify-center gap-3 border-b border-[#f0c6be] bg-[#fdf1ee] px-3 py-1.5 text-[12.5px] text-[#b42318]"
        >
          <span>Couldn’t refresh records. Showing last loaded data.</span>
          <Button size="sm" onClick={() => window.location.reload()}>
            Reload
          </Button>
        </div>
      )}
      {logoutError && (
        <p role="alert" className="border-b border-[#f0c6be] bg-[#fdf1ee] p-2 text-center text-[12.5px] text-[#b42318]">
          {logoutError}
        </p>
      )}

      {/* Permanent Desktop Left Navigation Rail + Active Workspace */}
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <Sidebar />
        <main
          key={isSpatialView ? 'spatial' : activeSection}
          data-section={activeSection}
          className={`relative flex min-w-0 flex-1 flex-col overflow-hidden ${
            isSpatialView ? '' : 'anim-page has-bottom-nav'
          }`}
        >
          {renderSection()}
        </main>
      </div>

      {mode === 'connected' && profile && <NewReportModal />}
      {role !== 'citizen' && <FieldInspectionModal />}

      {toasts.length > 0 && (
        <div className="pointer-events-none fixed bottom-20 right-4 z-[1500] flex flex-col gap-2 lg:bottom-5">
          {toasts.map((t) => (
            <Toast
              key={t.id}
              text={t.text}
              tone={t.tone}
              onDismiss={() => dismissToast(t.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
};

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected rendering error.' };
  }

  componentDidCatch(error: Error) {
    console.error('Tekkali runtime error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen items-center justify-center bg-[#f6f6f4] p-6">
          <div className="w-full max-w-md">
            <ErrorState
              title="Something went wrong"
              message={this.state.message}
              action={
                <Button variant="primary" onClick={() => window.location.reload()}>
                  Reload page
                </Button>
              }
            />
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function Workspace() {
  const { mode, profile, userEmail, checkingConnection, checkingProfile, logout, logoutError } =
    useAuth();
  if (checkingConnection || (checkingProfile && !profile)) {
    return (
      <main
        role="status"
        className="grid h-dvh place-items-center bg-[#f6f6f4] text-[14px] text-[#4e525a]"
      >
        Opening Tekkali…
      </main>
    );
  }
  if (userEmail && (!profile || mode !== 'connected')) {
    return (
      <main className="grid h-dvh place-items-center bg-[#f6f6f4] p-6">
        <section className="w-full max-w-md space-y-4 rounded-[8px] border border-[#e6e6e2] bg-white p-6">
          <h1 className="text-[18px] font-semibold text-[#111214]">Couldn’t load your account</h1>
          <p role="alert" className="text-[13px] text-[#4e525a]">
            {logoutError ||
              'Check your connection and try again. If this continues, ask your administrator to check your profile.'}
          </p>
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => window.location.reload()}>
              Retry
            </Button>
            <Button onClick={logout}>Log out</Button>
          </div>
        </section>
      </main>
    );
  }
  return (
    <OpsProvider key={[mode, profile?.id, profile?.role].join('-')}>
      <AppShell />
    </OpsProvider>
  );
}

export function App() {
  const path = window.location.pathname.replace(/\/+$/, '');
  if (path === '/login' || path === '/signup') {
    return (
      <AppErrorBoundary>
        <AuthPage signup={path === '/signup'} />
      </AppErrorBoundary>
    );
  }
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <Workspace />
      </AuthProvider>
    </AppErrorBoundary>
  );
}

export default App;
