import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/lib/auth";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import NotFound from "@/pages/not-found";
import LoginPage from "@/pages/login";
import Dashboard from "@/pages/dashboard";
import NewSection from "@/pages/new-section";
import SectionView from "@/pages/section-view";
import TableView from "@/pages/table-view";
import AdminUsers from "@/pages/admin-users";
import CollectionView from "@/pages/collection-view";
import SheetCleaner from "@/pages/sheet-cleaner";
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
import OpsCallLogPage from "@/pages/ops-call-log";
import FinalWalkthroughsPage from "@/pages/final-walkthroughs";
import MiroBrainPage from "@/pages/mirobrain";
import MiroscrapePage from "@/pages/miroscrape";
import MisconductTrackerPage from "@/pages/misconduct-tracker";
import QualityChecksPage from "@/pages/quality-checks";
import { Skeleton } from "@/components/ui/skeleton";

function AuthenticatedLayout() {
  const { user, isLoading } = useAuth();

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
    <SidebarProvider style={style as React.CSSProperties}>
      <div className="flex h-screen w-full">
        <AppSidebar />
        <div className="flex flex-col flex-1 min-w-0">
          <header className="flex items-center gap-2 p-2 border-b shrink-0">
            <SidebarTrigger data-testid="button-sidebar-toggle" />
          </header>
          <main className="flex-1 overflow-auto">
            <Switch>
              <Route path="/" component={Dashboard} />
              <Route path="/sections/new" component={NewSection} />
              <Route path="/sections/:id" component={SectionView} />
              <Route path="/sections/:sectionId/tables/:tableId" component={TableView} />
              <Route path="/collections/:id" component={CollectionView} />
              <Route path="/cleaner" component={SheetCleaner} />
              <Route path="/cleaner/:id" component={SheetCleaner} />
              <Route path="/accounts" component={AccountsPage} />
              <Route path="/partners" component={PartnersPage} />
              <Route path="/complaints" component={ComplaintsPage} />
              <Route path="/cleaning-calendar" component={CleaningCalendarPage} />
              <Route path="/sales/appointments" component={AppointmentSettingPage} />
              <Route path="/sales/physical" component={PhysicalSalesPage} />
              <Route path="/sales/team" component={SalespeoplePage} />
              <Route path="/sales/calendar" component={SalesCalendarPage} />
              <Route path="/sales/follow-ups" component={SalesFollowUpPage} />
              <Route path="/mirowatch" component={MirowatchPage} />
              <Route path="/admin/users" component={AdminUsers} />
              <Route path="/miro-map" component={MiroMapPage} />
              <Route path="/ops/call-log" component={OpsCallLogPage} />
              <Route path="/ops/final-walkthroughs" component={FinalWalkthroughsPage} />
              <Route path="/ops/quality-checks" component={QualityChecksPage} />
              <Route path="/mirobrain" component={MiroBrainPage} />
              <Route path="/miroscrape" component={MiroscrapePage} />
              <Route path="/admin/misconduct" component={MisconductTrackerPage} />
              <Route component={NotFound} />
            </Switch>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthProvider>
          <AuthenticatedLayout />
        </AuthProvider>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
