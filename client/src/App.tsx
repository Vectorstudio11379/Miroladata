import { useState, useEffect } from "react";
import { Switch, Route, useLocation } from "wouter";
import { queryClient, apiRequest } from "./lib/queryClient";
import { QueryClientProvider, useMutation } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/lib/auth";
import { ThemeProvider } from "@/lib/theme";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { useToast } from "@/hooks/use-toast";
import NotFound from "@/pages/not-found";
import LoginPage from "@/pages/login";
import Dashboard from "@/pages/dashboard";
import NewSection from "@/pages/new-section";
import SectionView from "@/pages/section-view";
import TableView from "@/pages/table-view";
import AdminUsers from "@/pages/admin-users";
import CollectionView from "@/pages/collection-view";
import AccountsPage from "@/pages/accounts";
import PartnersPage from "@/pages/partners";
import ComplaintsPage from "@/pages/complaints";
import AppointmentSettingPage from "@/pages/appointment-setting";
import PhysicalSalesPage from "@/pages/physical-sales";
import SalespeoplePage from "@/pages/salespeople";
import SalesCalendarPage from "@/pages/sales-calendar";
import CleaningCalendarPage from "@/pages/cleaning-calendar";
import MirowatchPage from "@/pages/mirowatch";
import NigerianOnboarding from "@/pages/nigerian-onboarding";
import PartnerQuestionnairePage from "@/pages/partner-questionnaire";
import PartnerDashboard from "@/pages/partner-dashboard";
import MiroMapPage from "@/pages/miro-map";
import SalesFollowUpPage from "@/pages/sales-follow-up";
import NigerianFollowUpPage from "@/pages/nigerian-follow-up";
import OpsCallLogPage from "@/pages/ops-call-log";
import FinalWalkthroughsPage from "@/pages/final-walkthroughs";
import MiroBrainPage from "@/pages/mirobrain";
import MisconductTrackerPage from "@/pages/misconduct-tracker";
import PaymentTrackerPage from "@/pages/payment-tracker";
import QualityChecksPage from "@/pages/quality-checks";
import MiroChatPage from "@/pages/mirochat";
import TasksPage from "@/pages/tasks";
import RingCentralPage from "@/pages/ringcentral";
import SetterCommandCenterPage from "@/pages/setter-command-center";
import DailyReportsPage from "@/pages/daily-reports";
import HrInterviewsPage from "@/pages/hr-interviews";
import ApplicationScreenerPage from "@/pages/application-screener";
import PreferencesPage from "@/pages/preferences";
import BreakInsPage from "@/pages/break-ins";
import AdminPositionsPage from "@/pages/admin-positions";
import { Skeleton } from "@/components/ui/skeleton";
import { RcWidgetProvider } from "@/lib/rc-widget";
import { ErrorBoundary } from "@/components/error-boundary";

function ChangeUsernameScreen() {
  const [newUsername, setNewUsername] = useState("");
  const { toast } = useToast();
  const mutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/auth/change-username", { username: newUsername });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      toast({ title: "Username updated successfully" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const hasSpace = /\s/.test(newUsername);
  const tooShort = newUsername.trim().length < 3;

  return (
    <div className="min-h-screen bg-black flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-lg p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-lg bg-red-600/10 flex items-center justify-center mx-auto">
            <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-red-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
          </div>
          <h2 className="text-2xl font-bold text-white" data-testid="text-change-username-heading">Update Your Username</h2>
          <p className="text-sm text-zinc-400">
            Your current username contains spaces, which are no longer allowed. Please choose a new username to continue.
          </p>
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium text-zinc-300">New Username</label>
          <input
            type="text"
            data-testid="input-new-username"
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value.replace(/\s/g, ""))}
            placeholder="Enter new username (no spaces)"
            className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-red-600 focus:border-transparent"
            autoFocus
          />
          {hasSpace && <p className="text-xs text-red-500">Spaces are not allowed</p>}
        </div>
        <button
          data-testid="button-submit-username"
          onClick={() => mutation.mutate()}
          disabled={hasSpace || tooShort || mutation.isPending}
          className="w-full rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {mutation.isPending ? "Updating..." : "Update Username"}
        </button>
      </div>
    </div>
  );
}

function AuthenticatedLayout() {
  const { user, isLoading } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const state = params.get("state");
    if (code && state) {
      window.history.replaceState({}, "", "/");
      fetch(`/api/ringcentral/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`)
        .then(res => {
          if (res.ok) {
            toast({ title: "RingCentral connected successfully" });
            queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/status"] });
            setLocation("/ringcentral");
          } else {
            toast({ title: "RingCentral connection failed", variant: "destructive" });
          }
        })
        .catch(() => {
          toast({ title: "RingCentral connection failed", variant: "destructive" });
        });
    }
  }, []);

  if (isLoading) {
    return (
      <div className="h-screen flex items-center justify-center">
        <div className="text-center space-y-3">
          <Skeleton className="h-10 w-10 rounded-md mx-auto" />
          <Skeleton className="h-4 w-32" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  if (user.needsUsernameChange) {
    return <ChangeUsernameScreen />;
  }

  if (user.needsOnboarding) {
    return <NigerianOnboarding />;
  }

  if (user.partnerQuestionnaireStatus && user.partnerQuestionnaireStatus !== "approved") {
    return <PartnerQuestionnairePage />;
  }

  if (user.partnerQuestionnaireStatus === "approved") {
    return <PartnerDashboard />;
  }

  const style = {
    "--sidebar-width": "16rem",
    "--sidebar-width-icon": "3rem",
  };

  return (
    <RcWidgetProvider>
    <SidebarProvider style={style as React.CSSProperties}>
      <div className="flex h-screen w-full">
        <AppSidebar />
        <div className="flex flex-col flex-1 min-w-0">
          <header className="flex items-center gap-2 p-2 border-b shrink-0">
            <SidebarTrigger data-testid="button-sidebar-toggle" />
          </header>
          <main className="flex-1 overflow-auto">
            <ErrorBoundary>
            <Switch>
              <Route path="/" component={Dashboard} />
              <Route path="/sections/new" component={NewSection} />
              <Route path="/sections/:id" component={SectionView} />
              <Route path="/sections/:sectionId/tables/:tableId" component={TableView} />
              <Route path="/collections/:id" component={CollectionView} />
              <Route path="/accounts" component={AccountsPage} />
              <Route path="/partners" component={PartnersPage} />
              <Route path="/complaints" component={ComplaintsPage} />
              <Route path="/cleaning-calendar" component={CleaningCalendarPage} />
              <Route path="/sales/appointments" component={AppointmentSettingPage} />
              <Route path="/sales/physical" component={PhysicalSalesPage} />
              <Route path="/sales/team" component={SalespeoplePage} />
              <Route path="/sales/calendar" component={SalesCalendarPage} />
              <Route path="/sales/follow-ups" component={SalesFollowUpPage} />
              <Route path="/sales/ng-follow-ups" component={NigerianFollowUpPage} />
              <Route path="/sales/command-center" component={SetterCommandCenterPage} />
              <Route path="/mirowatch" component={MirowatchPage} />
              <Route path="/admin/users" component={AdminUsers} />
              <Route path="/admin/nigerian-team">{() => <AdminUsers defaultTab="nigerian" />}</Route>
              <Route path="/admin/fired-members">{() => <AdminUsers defaultTab="fired" />}</Route>
              <Route path="/miro-map" component={MiroMapPage} />
              <Route path="/ops/call-log" component={OpsCallLogPage} />
              <Route path="/ops/final-walkthroughs" component={FinalWalkthroughsPage} />
              <Route path="/ops/quality-checks" component={QualityChecksPage} />
              <Route path="/ops/break-ins" component={BreakInsPage} />
              <Route path="/mirobrain" component={MiroBrainPage} />
              <Route path="/admin/misconduct" component={MisconductTrackerPage} />
              <Route path="/admin/payment-tracker" component={PaymentTrackerPage} />
              <Route path="/admin/daily-reports" component={DailyReportsPage} />
              <Route path="/admin/hr-interviews" component={HrInterviewsPage} />
              <Route path="/admin/application-screener" component={ApplicationScreenerPage} />
              <Route path="/admin/positions" component={AdminPositionsPage} />
              <Route path="/chat" component={MiroChatPage} />
              <Route path="/tasks" component={TasksPage} />
              <Route path="/ringcentral" component={RingCentralPage} />
              <Route path="/preferences" component={PreferencesPage} />
              <Route component={NotFound} />
            </Switch>
            </ErrorBoundary>
          </main>
        </div>
      </div>
    </SidebarProvider>
    </RcWidgetProvider>
  );
}

function App() {
  return (
    <ErrorBoundary>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <AuthProvider>
            <AuthenticatedLayout />
          </AuthProvider>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
