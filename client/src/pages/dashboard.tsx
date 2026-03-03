import { useMemo, useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Task } from "@shared/schema";
import { PageError } from "@/components/page-error";
import {
  Building2, AlertTriangle, Phone, Briefcase, FileSpreadsheet,
  Calendar, Quote, ArrowRight, MapPin, Users, BarChart3,
  AlertCircle, CheckCircle2, XCircle, Clock, TrendingUp,
  Plus, Trophy, Map, ListTodo, Check, ThumbsDown, Flame, Target,
  Trash2,
} from "lucide-react";
import type { SheetDeletionRequest } from "@shared/schema";

type DeletionRequestWithDetails = SheetDeletionRequest & {
  tableName: string;
  requesterName: string;
  reviewerName: string | null;
};

const MOTIVATIONAL_MESSAGES = [
  "Success is not final, failure is not fatal: it is the courage to continue that counts.",
  "The only way to do great work is to love what you do.",
  "Believe you can and you're halfway there.",
  "Every accomplishment starts with the decision to try.",
  "The future belongs to those who believe in the beauty of their dreams.",
  "Hard work beats talent when talent doesn't work hard.",
  "Your potential is unlimited. Go do what you were created to do.",
  "Don't watch the clock; do what it does. Keep going.",
  "Great things never come from comfort zones.",
  "Dream big. Work hard. Stay focused. Stay humble.",
  "Opportunities don't happen. You create them.",
  "The secret of getting ahead is getting started.",
  "It always seems impossible until it's done.",
  "Strive not to be a success, but rather to be of value.",
  "You are never too old to set another goal or to dream a new dream.",
  "What you do today can improve all your tomorrows.",
  "The best time to plant a tree was 20 years ago. The second best time is now.",
  "Don't limit your challenges. Challenge your limits.",
  "Your only limit is your mind.",
  "Push yourself, because no one else is going to do it for you.",
  "Wake up with determination. Go to bed with satisfaction.",
  "Little things make big days.",
  "The harder you work for something, the greater you'll feel when you achieve it.",
  "Stay patient and trust your journey.",
  "Work hard in silence, let your success be your noise.",
  "Winners are not people who never fail but people who never quit.",
  "A positive mindset brings positive things.",
  "Be so good they can't ignore you.",
  "You don't have to be perfect to be amazing.",
  "Keep going. Everything you need will come to you at the perfect time.",
];

const SETTER_COMEBACK_MESSAGES = [
  "Yesterday is done — today is YOUR day. Pick up the phone and make it happen!",
  "Every great closer has off days. What separates the best? They bounce back harder.",
  "Zero bookings yesterday means today's first one will feel even sweeter. Go get it!",
  "The phone is your weapon. Today, you're going to war — and winning.",
  "One great call can change your whole day. Stay locked in and make it count.",
  "Champions aren't defined by their losses — they're defined by their comebacks.",
  "Your next booking is just one conversation away. Stay hungry, stay focused.",
  "Tough days build tough setters. Today you prove what you're made of.",
  "Forget yesterday. Right now is the only moment that matters. Dial with purpose.",
  "The best setters don't dwell — they DELIVER. Today is your redemption day.",
];

type DashboardData = {
  permissions: { hasCleaningOps: boolean; hasSales: boolean; hasDataSheets: boolean };
  kpis: {
    accountsDueToday: number;
    recentComplaints: number;
    bookingsYesterday: number;
    walkthroughsThisWeek: number;
    meetingsThisWeek: number;
    meetingsToday: number;
    flaggedRows7d: number;
    activeAccounts: number;
  };
  operationsPanel: {
    dueToday: Array<{ id: number; name: string; city: string; state: string; buildingType: string }>;
    dueTodayCount: number;
    needsScheduleFix: Array<{ id: number; name: string; city: string; state: string }>;
    needsScheduleFixCount: number;
    totalActiveAccounts: number;
    recentComplaintsCount: number;
    unresolvedComplaints: Array<{ id: number; accountName: string; complaintType: string; dateOfComplaint: string; severity: string }>;
  } | null;
  appointmentPanel: {
    yesterdayDate: string;
    totalBookings: number;
    totalDeliverables: number;
    totalPeopleSpoken: number;
    totalDials: number;
    topPerformers: Array<{ name: string; bookings: number; deliverables: number }>;
  } | null;
  salesPanel: {
    scheduledThisWeek: Array<{ id: number; facilityName: string; meetingDate: string; status: string }>;
    scheduledThisWeekCount: number;
    proposalNotSent: Array<{ id: number; facilityName: string; status: string }>;
    proposalNotSentCount: number;
    sentAwaitingCount: number;
    draftsCount: number;
    totalWalkthroughs: number;
    meetingsToday: Array<{ id: number; facilityName: string; walkthroughTime: string; appSetterName: string }>;
    meetingsTodayCount: number;
    meetingsThisWeekCount: number;
    pendingOutcome: Array<{ id: number; facilityName: string; walkthroughDate: string; appSetterName: string }>;
    pendingOutcomeCount: number;
  } | null;
  dataPanel: {
    recentJobs: Array<{ id: number; filename: string; targetState: string; targetBusinessType: string; cleanRows: number; flaggedRows: number }>;
    flaggedBreakdown: { totalFlagged: number; totalDuplicates: number; totalWrongState: number; totalWrongBusiness: number };
  } | null;
  alerts: Array<{ type: string; message: string; link: string; severity: string }>;
  setterLeaderAlerts: Array<{ memberName: string; date: string }> | null;
  leaderHasTodayBookings: boolean;
  setterZeroBookingAlert: { hadZeroYesterday: boolean; hasTodayBooking: boolean; memberName: string } | null;
  pendingCallbacks: Array<{
    id: number;
    callLogId: number;
    userId: number;
    callbackDate: string;
    userName: string;
    callLog: { contactName?: string; fromNumber?: string; toNumber?: string } | null;
  }>;
  pendingCallbackCount: number;
  undisposedCallCount: number;
};

export default function Dashboard() {
  const { user } = useAuth();
  const { data, isLoading, isError, error, refetch } = useQuery<DashboardData>({
    queryKey: ["/api/dashboard"],
    refetchInterval: 60000,
  });
  const [showGifPopup, setShowGifPopup] = useState(false);
  const [gifDismissed, setGifDismissed] = useState(() => sessionStorage.getItem("setterLeaderGifDismissed") === "true");

  const { data: deletionRequests } = useQuery<DeletionRequestWithDetails[]>({
    queryKey: ["/api/deletion-requests", { status: "pending" }],
    queryFn: async () => {
      const res = await fetch("/api/deletion-requests?status=pending", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch deletion requests");
      return res.json();
    },
    enabled: user?.role === "admin",
    refetchInterval: 60000,
  });

  const dailyMessage = useMemo(() => {
    return MOTIVATIONAL_MESSAGES[Math.floor(Math.random() * MOTIVATIONAL_MESSAGES.length)];
  }, []);

  const setterComebackMessage = useMemo(() => {
    return SETTER_COMEBACK_MESSAGES[Math.floor(Math.random() * SETTER_COMEBACK_MESSAGES.length)];
  }, []);

  useEffect(() => {
    if (data?.setterLeaderAlerts && data.setterLeaderAlerts.length > 0) {
      const dismissed = sessionStorage.getItem("setterLeaderGifDismissed");
      if (!dismissed) {
        setShowGifPopup(true);
      }
    }
  }, [data?.setterLeaderAlerts]);

  const perms = data?.permissions;
  const kpis = data?.kpis;

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-7xl mx-auto space-y-4 md:space-y-6" data-testid="dashboard-container">
      {showGifPopup && data?.setterLeaderAlerts && (
        <Dialog open={showGifPopup} onOpenChange={(open) => {
          if (!open) {
            sessionStorage.setItem("setterLeaderGifDismissed", "true");
            setShowGifPopup(false);
            setGifDismissed(true);
          }
        }}>
          <DialogContent className="max-w-lg text-center">
            <div className="space-y-4 py-4">
              <img
                src="https://media.giphy.com/media/vyTnNTrs3wqQ0UIvwE/giphy.gif"
                alt="Unacceptable Performance"
                className="w-full max-w-xs mx-auto rounded-lg"
              />
              <h2 className="text-xl font-bold text-red-500">Unacceptable Performance</h2>
              <p className="text-muted-foreground">
                The following appointment setters had <span className="font-bold text-red-500">ZERO bookings</span> yesterday:
              </p>
              <div className="space-y-1">
                {data.setterLeaderAlerts.map((alert, i) => (
                  <p key={i} className="font-semibold text-foreground" data-testid={`text-zero-booking-popup-${i}`}>
                    <ThumbsDown className="w-4 h-4 inline mr-1 text-red-500" />
                    {alert.memberName}
                  </p>
                ))}
              </div>
              <p className="text-sm text-muted-foreground font-medium">This cannot continue. Handle it today.</p>
              <Button
                onClick={() => {
                  sessionStorage.setItem("setterLeaderGifDismissed", "true");
                  setShowGifPopup(false);
                  setGifDismissed(true);
                }}
                className="w-full"
                data-testid="button-dismiss-gif"
              >
                Got it, I'll handle it
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-dashboard-title">Dashboard</h1>
          <p className="text-muted-foreground mt-1">
            Welcome back, {user?.name}
          </p>
        </div>
      </div>

      <Card className="border-red-600/20 bg-gradient-to-r from-red-600/5 to-transparent" data-testid="card-motivational">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-red-600/10 flex items-center justify-center shrink-0 mt-0.5">
              <Quote className="w-4 h-4 text-red-500" />
            </div>
            <div>
              <p className="text-sm italic text-foreground leading-relaxed" data-testid="text-motivational-message">
                "{dailyMessage}"
              </p>
              <p className="text-xs text-muted-foreground mt-1">Daily inspiration from MIROLA ENTERPRISES</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {data?.setterLeaderAlerts && data.setterLeaderAlerts.length > 0 && gifDismissed && !data.leaderHasTodayBookings && (
        <Card className="border-amber-500/40 bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-transparent" data-testid="card-leader-persistent-banner">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-500/15 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-500" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold text-amber-400">
                  Yesterday wasn't good enough — {data.setterLeaderAlerts.length} setter{data.setterLeaderAlerts.length > 1 ? "s" : ""} had zero bookings.
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Today must be better. This message will clear once the team gets a booking today.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {data?.setterZeroBookingAlert?.hadZeroYesterday && !data.setterZeroBookingAlert.hasTodayBooking && (
        <Card className="border-blue-500/40 bg-gradient-to-r from-blue-500/10 via-indigo-500/5 to-transparent" data-testid="card-setter-motivational-banner">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-500/15 flex items-center justify-center shrink-0">
                <Target className="w-5 h-5 text-blue-400" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold text-blue-400">
                  {setterComebackMessage}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  This message will disappear once you log your first booking today.
                </p>
              </div>
              <div className="w-8 h-8 rounded-full bg-blue-500/10 flex items-center justify-center shrink-0">
                <Flame className="w-4 h-4 text-blue-400" />
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {data && data.pendingCallbacks && data.pendingCallbacks.length > 0 && (
        <Card className="border-red-500/40 bg-gradient-to-r from-red-500/10 via-red-500/5 to-transparent" data-testid="card-pending-callbacks">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2 text-red-400">
              <Phone className="w-4 h-4" />
              Pending Callbacks ({data.pendingCallbacks.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.pendingCallbacks.map((cb) => (
              <CallbackAlertItem key={cb.id} callback={cb} />
            ))}
          </CardContent>
        </Card>
      )}

      {data && data.undisposedCallCount > 0 && (
        <Card className="border-amber-500/40 bg-gradient-to-r from-amber-500/10 to-transparent" data-testid="card-undisposed-calls">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-semibold text-amber-400" data-testid="text-undisposed-count">
                {data.undisposedCallCount} completed call{data.undisposedCallCount > 1 ? "s" : ""} need disposition
              </p>
              <p className="text-xs text-muted-foreground">Go to RingCentral → Call Logs to complete your call checklists.</p>
            </div>
            <Link href="/ringcentral">
              <Button variant="outline" size="sm" data-testid="button-go-to-dispositions">
                <ArrowRight className="w-3 h-3 mr-1" />
                Go
              </Button>
            </Link>
          </CardContent>
        </Card>
      )}

      {isError ? (
        <PageError message={error?.message} onRetry={refetch} />
      ) : isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {[1, 2, 3, 4, 5, 6].map(i => <Skeleton key={i} className="h-20" />)}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-64" />)}
          </div>
        </div>
      ) : data ? (
        <>
          <MyTasksPanel />

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {perms?.hasCleaningOps && (
              <Link href="/accounts">
                <KpiTile label="Due Today" value={kpis?.accountsDueToday ?? 0} icon={Building2} color="text-blue-500" testId="kpi-due-today" />
              </Link>
            )}
            {perms?.hasCleaningOps && (
              <Link href="/accounts">
                <KpiTile label="Active Accounts" value={kpis?.activeAccounts ?? 0} icon={CheckCircle2} color="text-green-500" testId="kpi-active-accounts" />
              </Link>
            )}
            {perms?.hasCleaningOps && (
              <Link href="/complaints">
                <KpiTile label="Complaints (7d)" value={kpis?.recentComplaints ?? 0} icon={AlertTriangle} color="text-orange-500" testId="kpi-complaints" />
              </Link>
            )}
            {perms?.hasSales && (
              <Link href="/sales/appointments">
                <KpiTile label="Bookings Yesterday" value={kpis?.bookingsYesterday ?? 0} icon={Phone} color="text-purple-500" testId="kpi-bookings" />
              </Link>
            )}
            {perms?.hasSales && (
              <Link href="/sales/calendar">
                <KpiTile label="Meetings This Week" value={(kpis?.walkthroughsThisWeek ?? 0) + (kpis?.meetingsThisWeek ?? 0)} icon={Calendar} color="text-indigo-500" testId="kpi-walkthroughs" />
              </Link>
            )}
            {perms?.hasDataSheets && (
              <Link href="/cleaner">
                <KpiTile label="Flagged (7d)" value={kpis?.flaggedRows7d ?? 0} icon={XCircle} color="text-red-500" testId="kpi-flagged" />
              </Link>
            )}
          </div>

          {user?.role === "admin" && (
            <Link href="/miro-map">
              <Card className="border-primary/20 bg-gradient-to-r from-primary/5 to-blue-500/5 hover:border-primary/40 transition-colors cursor-pointer" data-testid="card-miro-map">
                <CardContent className="p-4 flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-primary/20 to-blue-500/20 flex items-center justify-center shrink-0">
                    <Map className="w-6 h-6 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold">MiroMap</h3>
                    <p className="text-sm text-muted-foreground">Live map of buildings, cleaners, and sales activity</p>
                  </div>
                  <ArrowRight className="w-5 h-5 text-muted-foreground shrink-0" />
                </CardContent>
              </Card>
            </Link>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {perms?.hasCleaningOps && data.operationsPanel && (
              <OperationsPanel data={data.operationsPanel} />
            )}
            {perms?.hasSales && data.appointmentPanel && (
              <AppointmentPanel data={data.appointmentPanel} />
            )}
            {perms?.hasSales && data.salesPanel && (
              <SalesPanel data={data.salesPanel} />
            )}
            {perms?.hasDataSheets && data.dataPanel && (
              <DataPanel data={data.dataPanel} />
            )}
          </div>

          {user?.role === "admin" && deletionRequests && deletionRequests.length > 0 && (
            <DeletionRequestsPanel requests={deletionRequests} />
          )}

          {data.alerts.length > 0 && (
            <Card data-testid="card-alerts">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-orange-500" />
                  Action Items
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="space-y-2">
                  {data.alerts.map((alert, i) => (
                    <Link key={i} href={alert.link}>
                      <div className="flex items-center gap-3 p-2 rounded-md hover:bg-muted/50 cursor-pointer transition-colors" data-testid={`alert-item-${i}`}>
                        <div className={`w-2 h-2 rounded-full shrink-0 ${alert.severity === "high" ? "bg-red-500" : alert.severity === "warning" ? "bg-orange-500" : "bg-yellow-500"}`} />
                        <span className="text-sm flex-1">{alert.message}</span>
                        <ArrowRight className="w-3 h-3 text-muted-foreground" />
                      </div>
                    </Link>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </>
      ) : null}
    </div>
  );
}

function KpiTile({ label, value, icon: Icon, color, testId }: { label: string; value: number; icon: any; color: string; testId: string }) {
  return (
    <Card className="cursor-pointer hover:border-primary/30 transition-colors" data-testid={testId}>
      <CardContent className="p-4">
        <div className="flex items-center justify-between mb-1">
          <Icon className={`w-4 h-4 ${color}`} />
        </div>
        <p className="text-2xl font-bold">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </CardContent>
    </Card>
  );
}

function OperationsPanel({ data }: { data: NonNullable<DashboardData["operationsPanel"]> }) {
  return (
    <Card data-testid="panel-operations">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-500" />
            Cleanings Due Today
          </CardTitle>
          <Link href="/accounts">
            <Button variant="ghost" size="sm" className="text-xs" data-testid="link-view-all-accounts">
              View All <ArrowRight className="w-3 h-3 ml-1" />
            </Button>
          </Link>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        {data.dueTodayCount === 0 ? (
          <p className="text-sm text-muted-foreground py-2">No cleanings scheduled for today</p>
        ) : (
          <div className="space-y-2">
            {data.dueToday.map(acc => (
              <Link key={acc.id} href="/accounts">
                <div className="flex items-center gap-3 p-2 rounded-md hover:bg-muted/50 cursor-pointer transition-colors" data-testid={`due-today-${acc.id}`}>
                  <div className="w-8 h-8 rounded bg-blue-500/10 flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4 text-blue-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{acc.name}</p>
                    {(acc.city || acc.state) && (
                      <p className="text-xs text-muted-foreground flex items-center gap-1">
                        <MapPin className="w-3 h-3" />{acc.city}{acc.state ? `, ${acc.state}` : ""}
                      </p>
                    )}
                  </div>
                  {acc.buildingType && <Badge variant="outline" className="text-[10px] shrink-0">{acc.buildingType}</Badge>}
                </div>
              </Link>
            ))}
            {data.dueTodayCount > 10 && (
              <p className="text-xs text-muted-foreground text-center pt-1">+ {data.dueTodayCount - 10} more</p>
            )}
          </div>
        )}
        {data.needsScheduleFixCount > 0 && (
          <div className="mt-3 pt-3 border-t">
            <p className="text-xs font-medium text-orange-500 flex items-center gap-1 mb-2">
              <AlertTriangle className="w-3 h-3" />
              {data.needsScheduleFixCount} account(s) need schedule setup
            </p>
            {data.needsScheduleFix.slice(0, 3).map(acc => (
              <p key={acc.id} className="text-xs text-muted-foreground pl-4">• {acc.name}</p>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AppointmentPanel({ data }: { data: NonNullable<DashboardData["appointmentPanel"]> }) {
  return (
    <Card data-testid="panel-appointments">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <Phone className="w-4 h-4 text-purple-500" />
            Yesterday's Snapshot
          </CardTitle>
          <Link href="/sales/appointments">
            <Button variant="ghost" size="sm" className="text-xs" data-testid="link-view-appointments">
              Weekly Summary <ArrowRight className="w-3 h-3 ml-1" />
            </Button>
          </Link>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="grid grid-cols-2 gap-3 mb-4">
          <StatBox label="Bookings" value={data.totalBookings} color="text-green-500" />
          <StatBox label="Deliverables" value={data.totalDeliverables} color="text-blue-500" />
          <StatBox label="People Spoken To" value={data.totalPeopleSpoken} color="text-purple-500" />
          <StatBox label="Dials" value={data.totalDials} color="text-orange-500" />
        </div>
        {data.topPerformers.length > 0 && (
          <div className="border-t pt-3">
            <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1">
              <Trophy className="w-3 h-3 text-yellow-500" /> Top Performers Yesterday
            </p>
            <div className="space-y-1">
              {data.topPerformers.map((p, i) => (
                <div key={i} className="flex items-center justify-between text-sm" data-testid={`top-performer-${i}`}>
                  <span className="flex items-center gap-2">
                    <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${i === 0 ? "bg-yellow-500/20 text-yellow-500" : "bg-muted text-muted-foreground"}`}>
                      {i + 1}
                    </span>
                    {p.name}
                  </span>
                  <span className="text-muted-foreground text-xs">{p.bookings}B / {p.deliverables}D</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {data.topPerformers.length === 0 && data.totalBookings === 0 && (
          <p className="text-sm text-muted-foreground">No appointment data for yesterday</p>
        )}
      </CardContent>
    </Card>
  );
}

function SalesPanel({ data }: { data: NonNullable<DashboardData["salesPanel"]> }) {
  const { toast } = useToast();
  const [notHeldId, setNotHeldId] = useState<number | null>(null);
  const [notHeldNotes, setNotHeldNotes] = useState("");

  const outcomeMutation = useMutation({
    mutationFn: async ({ id, outcome, notes }: { id: number; outcome: string; notes?: string }) => {
      await apiRequest("PATCH", `/api/sales/bookings/${id}/outcome`, { outcome, notes });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sales/bookings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sales/bookings/not-held"] });
      toast({ title: "Meeting outcome recorded" });
      setNotHeldId(null);
      setNotHeldNotes("");
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  return (
    <>
    <Card data-testid="panel-sales">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-indigo-500" />
            Pipeline Focus
          </CardTitle>
          <Link href="/sales/physical">
            <Button variant="ghost" size="sm" className="text-xs" data-testid="link-view-sales">
              View All <ArrowRight className="w-3 h-3 ml-1" />
            </Button>
          </Link>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="grid grid-cols-2 gap-3 mb-4">
          <StatBox label="Scheduled This Week" value={data.scheduledThisWeekCount} color="text-blue-500" />
          <StatBox label="Proposals Not Sent" value={data.proposalNotSentCount} color="text-orange-500" />
          <StatBox label="Sent / Awaiting" value={data.sentAwaitingCount} color="text-green-500" />
          <StatBox label="Drafts" value={data.draftsCount} color="text-muted-foreground" />
        </div>

        {data.pendingOutcome && data.pendingOutcome.length > 0 && (
          <div className="border-t pt-3 mb-3">
            <p className="text-xs font-medium text-amber-500 mb-2 flex items-center gap-1" data-testid="text-pending-outcome-title">
              <AlertCircle className="w-3 h-3" /> Pending Meeting Outcomes ({data.pendingOutcomeCount})
            </p>
            <div className="space-y-1.5">
              {data.pendingOutcome.map(b => (
                <div key={b.id} className="flex items-center justify-between text-sm p-2 rounded bg-amber-500/10 border border-amber-500/20" data-testid={`pending-outcome-${b.id}`}>
                  <div className="min-w-0 mr-2">
                    <p className="truncate font-medium text-sm">{b.facilityName}</p>
                    <p className="text-xs text-muted-foreground">{b.walkthroughDate} · {b.appSetterName}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs border-green-600 text-green-600 hover:bg-green-600 hover:text-white"
                      onClick={() => outcomeMutation.mutate({ id: b.id, outcome: "held" })}
                      disabled={outcomeMutation.isPending}
                      data-testid={`button-held-${b.id}`}
                    >
                      <CheckCircle2 className="w-3 h-3 mr-1" /> Held
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs border-red-600 text-red-600 hover:bg-red-600 hover:text-white"
                      onClick={() => setNotHeldId(b.id)}
                      disabled={outcomeMutation.isPending}
                      data-testid={`button-not-held-${b.id}`}
                    >
                      <XCircle className="w-3 h-3 mr-1" /> Not Held
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {data.meetingsToday && data.meetingsToday.length > 0 && (
          <div className="border-t pt-3">
            <p className="text-xs font-medium text-indigo-500 mb-2 flex items-center gap-1">
              <Calendar className="w-3 h-3" /> Booked Meetings Today ({data.meetingsTodayCount})
            </p>
            <div className="space-y-1">
              {data.meetingsToday.map(b => (
                <Link key={b.id} href="/sales/calendar">
                  <div className="flex items-center justify-between text-sm p-1.5 rounded hover:bg-muted/50 cursor-pointer" data-testid={`meeting-today-${b.id}`}>
                    <span className="truncate">{b.facilityName}</span>
                    <span className="text-xs text-muted-foreground shrink-0 ml-2">{b.walkthroughTime || "TBD"} · {b.appSetterName}</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
        {data.scheduledThisWeek.length > 0 && (
          <div className="border-t pt-3">
            <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1">
              <Calendar className="w-3 h-3" /> Upcoming This Week
            </p>
            <div className="space-y-1">
              {data.scheduledThisWeek.map(w => (
                <Link key={w.id} href="/sales/physical">
                  <div className="flex items-center justify-between text-sm p-1.5 rounded hover:bg-muted/50 cursor-pointer" data-testid={`scheduled-walkthrough-${w.id}`}>
                    <span className="truncate">{w.facilityName}</span>
                    <span className="text-xs text-muted-foreground shrink-0 ml-2">{w.meetingDate}</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
        {data.proposalNotSent.length > 0 && (
          <div className="border-t pt-3 mt-2">
            <p className="text-xs font-medium text-orange-500 mb-2 flex items-center gap-1">
              <Clock className="w-3 h-3" /> Needs Sending
            </p>
            <div className="space-y-1">
              {data.proposalNotSent.slice(0, 3).map(w => (
                <Link key={w.id} href="/sales/physical">
                  <div className="flex items-center text-sm p-1.5 rounded hover:bg-muted/50 cursor-pointer" data-testid={`proposal-not-sent-${w.id}`}>
                    <span className="truncate">{w.facilityName}</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
        <div className="mt-3">
          <Link href="/sales/physical">
            <Button size="sm" className="w-full" data-testid="button-new-walkthrough-dash">
              <Plus className="w-3 h-3 mr-1" /> Log New Proposal
            </Button>
          </Link>
        </div>
      </CardContent>
    </Card>

    <Dialog open={!!notHeldId} onOpenChange={() => { setNotHeldId(null); setNotHeldNotes(""); }}>
      <DialogContent className="max-w-md">
        <div className="space-y-4">
          <h3 className="text-lg font-semibold" data-testid="text-not-held-dialog-title">Meeting Did Not Hold</h3>
          <p className="text-sm text-muted-foreground">Optionally provide a reason why this meeting did not take place.</p>
          <textarea
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 min-h-[80px]"
            placeholder="Reason (optional)..."
            value={notHeldNotes}
            onChange={e => setNotHeldNotes(e.target.value)}
            data-testid="input-not-held-notes"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setNotHeldId(null); setNotHeldNotes(""); }} data-testid="button-cancel-not-held">Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => notHeldId && outcomeMutation.mutate({ id: notHeldId, outcome: "not_held", notes: notHeldNotes || undefined })}
              disabled={outcomeMutation.isPending}
              data-testid="button-confirm-not-held"
            >
              {outcomeMutation.isPending ? "Saving..." : "Mark as Not Held"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}

function DataPanel({ data }: { data: NonNullable<DashboardData["dataPanel"]> }) {
  return (
    <Card data-testid="panel-data">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-green-500" />
            Lead Quality & Throughput
          </CardTitle>
          <Link href="/cleaner">
            <Button variant="ghost" size="sm" className="text-xs" data-testid="link-view-cleaner">
              Run Job <ArrowRight className="w-3 h-3 ml-1" />
            </Button>
          </Link>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        {data.recentJobs.length === 0 ? (
          <p className="text-sm text-muted-foreground py-2">No completed cleaning jobs yet</p>
        ) : (
          <>
            <div className="space-y-2 mb-4">
              {data.recentJobs.map(j => (
                <div key={j.id} className="flex items-center justify-between text-sm p-2 rounded bg-muted/30" data-testid={`cleaner-job-${j.id}`}>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium truncate text-xs">{j.filename}</p>
                    <p className="text-[10px] text-muted-foreground">{j.targetState} / {j.targetBusinessType}</p>
                  </div>
                  <div className="flex gap-2 shrink-0 text-xs">
                    <span className="text-green-500">{j.cleanRows ?? 0} clean</span>
                    <span className="text-red-500">{j.flaggedRows ?? 0} flagged</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t pt-3">
              <p className="text-xs font-medium text-muted-foreground mb-2">Flagged Breakdown (7 days)</p>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="text-lg font-bold text-orange-500">{data.flaggedBreakdown.totalDuplicates}</p>
                  <p className="text-[10px] text-muted-foreground">Duplicates</p>
                </div>
                <div>
                  <p className="text-lg font-bold text-red-500">{data.flaggedBreakdown.totalWrongState}</p>
                  <p className="text-[10px] text-muted-foreground">Wrong State</p>
                </div>
                <div>
                  <p className="text-lg font-bold text-yellow-500">{data.flaggedBreakdown.totalWrongBusiness}</p>
                  <p className="text-[10px] text-muted-foreground">Wrong Type</p>
                </div>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

type EnrichedTask = Task & { createdByName: string; assignedToName: string };

function MyTasksPanel() {
  const { toast } = useToast();
  const { data: pendingTasks, isLoading } = useQuery<EnrichedTask[]>({
    queryKey: ["/api/tasks/my-pending"],
  });

  const completeMutation = useMutation({
    mutationFn: async (taskId: number) => {
      await apiRequest("PATCH", `/api/tasks/${taskId}`, { status: "completed" });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks/my-pending"] });
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      toast({ title: "Task completed" });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to complete task", description: err.message, variant: "destructive" });
    },
  });

  if (isLoading) return null;
  if (!pendingTasks || pendingTasks.length === 0) return null;

  const priorityColors: Record<string, string> = {
    urgent: "bg-red-500/10 text-red-500 border-red-500/20",
    high: "bg-orange-500/10 text-orange-500 border-orange-500/20",
    medium: "bg-yellow-500/10 text-yellow-500 border-yellow-500/20",
    low: "bg-green-500/10 text-green-500 border-green-500/20",
  };

  const taskRowBorder: Record<string, string> = {
    urgent: "border-l-red-500 shadow-[inset_0_0_12px_-4px_rgba(239,68,68,0.15)]",
    high: "border-l-orange-500 shadow-[inset_0_0_12px_-4px_rgba(249,115,22,0.15)]",
    medium: "",
    low: "",
  };

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const isOverdue = (dueDate: string | null | undefined) => {
    if (!dueDate) return false;
    const due = new Date(dueDate);
    due.setHours(0, 0, 0, 0);
    return due < today;
  };

  const overdueTasks = pendingTasks.filter(t => isOverdue(t.dueDate));
  const urgentTasks = pendingTasks.filter(t => t.priority === "urgent");

  const cardBorderClass = overdueTasks.length > 0
    ? "border-red-500/40"
    : urgentTasks.length > 0
    ? "border-orange-500/30"
    : "";

  return (
    <div className="space-y-3">
      {overdueTasks.length > 0 && (
        <Card className="border-red-500/40 bg-gradient-to-r from-red-600/10 via-red-500/5 to-transparent" data-testid="card-overdue-tasks-banner">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-red-500/15 flex items-center justify-center shrink-0 animate-pulse">
                <AlertCircle className="w-5 h-5 text-red-500" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold text-red-500" data-testid="text-overdue-count">
                  {overdueTasks.length} overdue task{overdueTasks.length > 1 ? "s" : ""} require{overdueTasks.length === 1 ? "s" : ""} immediate attention
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {overdueTasks.map(t => t.title).join(", ")}
                </p>
              </div>
              <Link href="/tasks">
                <Button size="sm" variant="destructive" data-testid="button-view-overdue-tasks">
                  View Tasks
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className={cardBorderClass} data-testid="panel-my-tasks">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base flex items-center gap-2">
              <ListTodo className="w-4 h-4 text-primary" />
              My Tasks
              <Badge variant="destructive" className="ml-1" data-testid="badge-task-count">{pendingTasks.length}</Badge>
              {urgentTasks.length > 0 && (
                <span className="relative flex h-2.5 w-2.5" data-testid="indicator-urgent-pulse">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
                </span>
              )}
            </CardTitle>
            <Link href="/tasks">
              <Button variant="ghost" size="sm" className="text-xs" data-testid="link-view-all-tasks">
                View All <ArrowRight className="w-3 h-3 ml-1" />
              </Button>
            </Link>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="space-y-2">
            {pendingTasks.map((task) => {
              const overdue = isOverdue(task.dueDate);
              return (
                <div
                  key={task.id}
                  className={`flex items-center gap-3 p-2 rounded-md bg-muted/30 border-l-[3px] ${taskRowBorder[task.priority] || "border-l-transparent"} ${overdue ? "border-l-red-500 bg-red-500/5" : ""}`}
                  data-testid={`task-item-${task.id}`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link href="/tasks">
                        <span className="text-sm font-medium hover:underline cursor-pointer truncate" data-testid={`link-task-${task.id}`}>
                          {task.title}
                        </span>
                      </Link>
                      <Badge
                        variant="outline"
                        className={`text-[10px] shrink-0 ${priorityColors[task.priority] || ""}`}
                        data-testid={`badge-priority-${task.id}`}
                      >
                        {task.priority}
                      </Badge>
                      {task.status === "in_progress" && (
                        <Badge variant="outline" className="text-[10px] shrink-0 bg-blue-500/10 text-blue-500 border-blue-500/20" data-testid={`badge-status-${task.id}`}>
                          in progress
                        </Badge>
                      )}
                      {overdue && (
                        <Badge variant="destructive" className="text-[10px] shrink-0" data-testid={`badge-overdue-${task.id}`}>
                          OVERDUE
                        </Badge>
                      )}
                    </div>
                    {task.dueDate && (
                      <p className={`text-xs flex items-center gap-1 mt-0.5 ${overdue ? "text-red-500 font-medium" : "text-muted-foreground"}`}>
                        <Clock className="w-3 h-3" />
                        Due: {task.dueDate}
                      </p>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="shrink-0"
                    disabled={completeMutation.isPending}
                    onClick={() => completeMutation.mutate(task.id)}
                    data-testid={`button-complete-task-${task.id}`}
                  >
                    <Check className="w-3 h-3 mr-1" />
                    Done
                  </Button>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function CallbackAlertItem({ callback }: { callback: { id: number; callLogId: number; callbackDate: string; userName: string; callLog: { contactName?: string; fromNumber?: string; toNumber?: string } | null } }) {
  const { toast } = useToast();
  const completeMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("PATCH", `/api/ringcentral/callbacks/${callback.id}/complete`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/callbacks/pending"] });
      toast({ title: "Callback marked as completed" });
    },
    onError: (err: Error) => toast({ title: "Failed", description: err.message, variant: "destructive" }),
  });

  const isOverdue = new Date(callback.callbackDate) < new Date();
  const contactDisplay = callback.callLog?.contactName || callback.callLog?.toNumber || callback.callLog?.fromNumber || "Unknown";

  return (
    <div className={`flex items-center gap-3 p-3 rounded-lg ${isOverdue ? "bg-red-500/10 border border-red-500/30" : "bg-muted/30 border border-border/50"}`} data-testid={`callback-item-${callback.id}`}>
      <div className="w-8 h-8 rounded-full bg-red-500/15 flex items-center justify-center shrink-0">
        <Phone className="w-4 h-4 text-red-400" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate" data-testid={`text-callback-contact-${callback.id}`}>
          {contactDisplay}
        </p>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Clock className="w-3 h-3" />
          <span>{new Date(callback.callbackDate).toLocaleString()}</span>
          {isOverdue && <Badge variant="destructive" className="text-[10px]">OVERDUE</Badge>}
        </div>
      </div>
      <Button
        size="sm"
        variant="outline"
        className="shrink-0"
        disabled={completeMutation.isPending}
        onClick={() => completeMutation.mutate()}
        data-testid={`button-complete-callback-${callback.id}`}
      >
        <CheckCircle2 className="w-3 h-3 mr-1" />
        Called
      </Button>
    </div>
  );
}

function StatBox({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="p-2 rounded-md bg-muted/30 text-center">
      <p className={`text-xl font-bold ${color}`}>{value}</p>
      <p className="text-[10px] text-muted-foreground">{label}</p>
    </div>
  );
}

function DeletionRequestsPanel({ requests }: { requests: DeletionRequestWithDetails[] }) {
  const { toast } = useToast();

  const approveMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("POST", `/api/deletion-requests/${id}/approve`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/deletion-requests"] });
      queryClient.invalidateQueries({ queryKey: ["/api/data-sheets/tables"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      toast({ title: "Sheet deleted", description: "The deletion request has been approved and the sheet has been removed." });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const denyMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("POST", `/api/deletion-requests/${id}/deny`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/deletion-requests"] });
      toast({ title: "Request denied", description: "The deletion request has been denied." });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const formatDate = (d: string | Date) => {
    return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  };

  return (
    <Card data-testid="card-deletion-requests" className="border-destructive/30">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Trash2 className="w-4 h-4 text-red-500" />
          Sheet Deletion Requests
          <Badge variant="destructive" className="text-[10px] ml-1">{requests.length}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="space-y-3">
          {requests.map((req) => (
            <div key={req.id} className="flex items-start justify-between gap-3 p-3 rounded-md border bg-muted/20" data-testid={`deletion-request-${req.id}`}>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium" data-testid={`text-deletion-sheet-${req.id}`}>{req.tableName}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Requested by <span className="font-medium text-foreground">{req.requesterName}</span> on {formatDate(req.createdAt)}
                </p>
                {req.reason && (
                  <p className="text-xs text-muted-foreground mt-1 italic">"{req.reason}"</p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="destructive"
                  className="h-7 text-xs"
                  onClick={() => approveMutation.mutate(req.id)}
                  disabled={approveMutation.isPending || denyMutation.isPending}
                  data-testid={`button-approve-deletion-${req.id}`}
                >
                  <CheckCircle2 className="w-3 h-3 mr-1" />
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7 text-xs"
                  onClick={() => denyMutation.mutate(req.id)}
                  disabled={approveMutation.isPending || denyMutation.isPending}
                  data-testid={`button-deny-deletion-${req.id}`}
                >
                  <XCircle className="w-3 h-3 mr-1" />
                  Deny
                </Button>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
