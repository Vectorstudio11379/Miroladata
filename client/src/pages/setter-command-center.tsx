import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PageError } from "@/components/page-error";
import {
  Phone, CalendarCheck, Target, Users, Mail, MessageSquare, PhoneForwarded, BarChart3, Clock
} from "lucide-react";

type CommandCenterData = {
  totals: {
    bookings: number;
    dials: number;
    peopleSpokenTo: number;
    emails: number;
    dmNames: number;
    callbacks: number;
    dms: number;
    deliverables: number;
  };
  todayBookings: {
    id: number;
    facilityName: string;
    appSetterName: string;
    walkthroughDate: string;
    walkthroughTime: string;
    status: string;
    createdAt: string;
    createdByName: string;
  }[];
  members: {
    id: number;
    name: string;
    bookings: number;
    dials: number;
    peopleSpokenTo: number;
    emails: number;
    dmNames: number;
    callbacks: number;
    dms: number;
    deliverables: number;
  }[];
};

function formatTime(dateStr: string): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
}

function statusColor(status: string): string {
  switch (status) {
    case "completed":
    case "won":
      return "bg-green-600/10 text-green-600 border-green-600/20";
    case "cancelled":
    case "lost":
      return "bg-red-600/10 text-red-600 border-red-600/20";
    case "rescheduled":
      return "bg-yellow-600/10 text-yellow-600 border-yellow-600/20";
    default:
      return "bg-blue-600/10 text-blue-600 border-blue-600/20";
  }
}

export default function SetterCommandCenterPage() {
  const { data, isLoading, isError, error, refetch } = useQuery<CommandCenterData>({
    queryKey: ["/api/setter-command-center"],
    refetchInterval: 30000,
  });

  if (isError) {
    return <PageError message={(error as Error)?.message} onRetry={refetch} />;
  }

  if (isLoading) {
    return (
      <div className="p-3 sm:p-4 md:p-6 space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  const totals = data?.totals;
  const members = data?.members || [];
  const todayBookings = data?.todayBookings || [];

  const kpiCards = [
    { label: "Dials", value: totals?.dials || 0, icon: Phone, color: "text-blue-500" },
    { label: "Bookings", value: totals?.bookings || 0, icon: CalendarCheck, color: "text-green-500" },
    { label: "Deliverables", value: totals?.deliverables || 0, icon: Target, color: "text-purple-500" },
    { label: "People Spoken To", value: totals?.peopleSpokenTo || 0, icon: Users, color: "text-orange-500" },
    { label: "Emails", value: totals?.emails || 0, icon: Mail, color: "text-cyan-500" },
    { label: "DM Names", value: totals?.dmNames || 0, icon: MessageSquare, color: "text-pink-500" },
    { label: "Callbacks", value: totals?.callbacks || 0, icon: PhoneForwarded, color: "text-amber-500" },
    { label: "DMs", value: totals?.dms || 0, icon: BarChart3, color: "text-indigo-500" },
  ];

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6" data-testid="page-setter-command-center">
      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="text-2xl font-bold" data-testid="text-page-title">Setter Command Center</h1>
        <Badge className="text-xs" data-testid="badge-live">
          <Clock className="w-3 h-3 mr-1" />
          Live — auto-refreshes every 30s
        </Badge>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {kpiCards.map((kpi) => (
          <Card key={kpi.label} data-testid={`card-kpi-${kpi.label.toLowerCase().replace(/\s+/g, "-")}`}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-sm text-muted-foreground">{kpi.label}</span>
                <kpi.icon className={`w-4 h-4 ${kpi.color}`} />
              </div>
              <p className="text-3xl font-bold mt-2" data-testid={`text-kpi-value-${kpi.label.toLowerCase().replace(/\s+/g, "-")}`}>
                {kpi.value.toLocaleString()}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card data-testid="card-member-breakdown">
        <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
          <CardTitle className="text-lg">Per-Member Breakdown</CardTitle>
          <Badge variant="secondary" className="text-xs" data-testid="badge-active-members">
            {members.length} active
          </Badge>
        </CardHeader>
        <CardContent>
          {members.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center" data-testid="text-no-members">No active members found</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-testid="table-member-breakdown">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="text-left py-2 pr-4 font-medium">Name</th>
                    <th className="text-center py-2 px-2 font-medium">Dials</th>
                    <th className="text-center py-2 px-2 font-medium">Bookings</th>
                    <th className="text-center py-2 px-2 font-medium">Deliverables</th>
                    <th className="text-center py-2 px-2 font-medium">Spoken To</th>
                    <th className="text-center py-2 px-2 font-medium">Emails</th>
                    <th className="text-center py-2 px-2 font-medium">DM Names</th>
                    <th className="text-center py-2 px-2 font-medium">Callbacks</th>
                    <th className="text-center py-2 px-2 font-medium">DMs</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.id} className="border-b last:border-b-0" data-testid={`row-member-${m.id}`}>
                      <td className="py-2 pr-4 font-medium" data-testid={`text-member-name-${m.id}`}>{m.name}</td>
                      <td className="text-center py-2 px-2">{m.dials}</td>
                      <td className="text-center py-2 px-2">
                        {m.bookings > 0 ? (
                          <span className="font-semibold text-green-600">{m.bookings}</span>
                        ) : (
                          <span className="text-muted-foreground">0</span>
                        )}
                      </td>
                      <td className="text-center py-2 px-2">{m.deliverables}</td>
                      <td className="text-center py-2 px-2">{m.peopleSpokenTo}</td>
                      <td className="text-center py-2 px-2">{m.emails}</td>
                      <td className="text-center py-2 px-2">{m.dmNames}</td>
                      <td className="text-center py-2 px-2">{m.callbacks}</td>
                      <td className="text-center py-2 px-2">{m.dms}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card data-testid="card-today-bookings">
        <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
          <CardTitle className="text-lg">Today's Bookings Feed</CardTitle>
          <Badge variant="secondary" className="text-xs" data-testid="badge-booking-count">
            {todayBookings.length} booking{todayBookings.length !== 1 ? "s" : ""}
          </Badge>
        </CardHeader>
        <CardContent>
          {todayBookings.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center" data-testid="text-no-bookings">No bookings created today yet</p>
          ) : (
            <div className="space-y-3">
              {todayBookings.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-md border flex-wrap"
                  data-testid={`card-booking-${b.id}`}
                >
                  <div className="flex flex-col gap-1 min-w-0">
                    <span className="font-medium truncate" data-testid={`text-booking-facility-${b.id}`}>{b.facilityName}</span>
                    <span className="text-xs text-muted-foreground" data-testid={`text-booking-setter-${b.id}`}>
                      Set by {b.appSetterName || b.createdByName}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {b.walkthroughDate && (
                      <span className="text-xs text-muted-foreground" data-testid={`text-booking-date-${b.id}`}>
                        {b.walkthroughDate}{b.walkthroughTime ? ` @ ${b.walkthroughTime}` : ""}
                      </span>
                    )}
                    <Badge variant="outline" className={`text-xs ${statusColor(b.status)}`} data-testid={`badge-booking-status-${b.id}`}>
                      {b.status}
                    </Badge>
                    <span className="text-xs text-muted-foreground" data-testid={`text-booking-time-${b.id}`}>
                      {formatTime(b.createdAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
