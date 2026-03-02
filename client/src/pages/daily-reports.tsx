import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  FileText, Calendar, Clock, User, Search, Settings, CheckCircle, AlertCircle, Users, ArrowUpDown,
} from "lucide-react";
import type { DailyReport, DailyReportAssignment, NigerianTeamMember } from "@shared/schema";

type EnrichedReport = DailyReport & { memberName: string };
type EnrichedAssignment = DailyReportAssignment & { memberName: string; hasEverSubmitted: boolean };

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

const MONTHS = [
  { value: "1", label: "January" }, { value: "2", label: "February" }, { value: "3", label: "March" },
  { value: "4", label: "April" }, { value: "5", label: "May" }, { value: "6", label: "June" },
  { value: "7", label: "July" }, { value: "8", label: "August" }, { value: "9", label: "September" },
  { value: "10", label: "October" }, { value: "11", label: "November" }, { value: "12", label: "December" },
];

export default function DailyReportsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const { data: myStatus, isLoading: statusLoading } = useQuery<{ assigned: boolean; submittedToday: boolean; todayReport: DailyReport | null; nigerianMemberId?: number; isNigerianMember?: boolean }>({
    queryKey: ["/api/daily-reports/my-status"],
  });

  if (statusLoading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (isAdmin) return <AdminView />;
  if (myStatus?.assigned) return <MemberView myStatus={myStatus!} />;

  if (myStatus?.isNigerianMember) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="heading-daily-reports">
            <FileText className="w-6 h-6 text-primary" />
            Daily Reports
          </h1>
          <p className="text-sm text-muted-foreground mt-1">Submit your end-of-day work report</p>
        </div>
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
            <p className="text-lg font-medium">Not Yet Assigned</p>
            <p className="text-sm text-muted-foreground">
              You are a team member but have not been assigned to submit daily reports yet. Please contact your admin or team leader to get assigned.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <AdminView readOnly />;
}

function AdminView({ readOnly }: { readOnly?: boolean } = {}) {
  const { toast } = useToast();
  const [showAssignments, setShowAssignments] = useState(false);
  const [filterMember, setFilterMember] = useState("all");
  const [filterMonth, setFilterMonth] = useState("all");
  const [filterYear, setFilterYear] = useState(String(new Date().getFullYear()));
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedReport, setExpandedReport] = useState<number | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

  const queryParams = new URLSearchParams();
  if (filterMember !== "all") queryParams.set("memberId", filterMember);
  if (filterMonth !== "all") queryParams.set("month", filterMonth);
  if (filterYear && filterYear !== "all") queryParams.set("year", filterYear);
  const queryString = queryParams.toString();

  const { data: reports, isLoading } = useQuery<EnrichedReport[]>({
    queryKey: ["/api/daily-reports", queryString],
    queryFn: async () => {
      const res = await fetch(`/api/daily-reports${queryString ? `?${queryString}` : ""}`);
      if (!res.ok) throw new Error("Failed to fetch reports");
      return res.json();
    },
  });

  const { data: assignments } = useQuery<EnrichedAssignment[]>({
    queryKey: ["/api/daily-report-assignments"],
    queryFn: async () => {
      const res = await fetch("/api/daily-report-assignments");
      if (!res.ok) return [];
      return res.json();
    },
  });

  const { data: nigerianMembers } = useQuery<NigerianTeamMember[]>({
    queryKey: ["/api/nigerian-team"],
    queryFn: async () => {
      const res = await fetch("/api/nigerian-team");
      if (!res.ok) return [];
      const data = await res.json();
      return data.members || data;
    },
  });

  const { data: todaysReportsData } = useQuery<EnrichedReport[]>({
    queryKey: ["/api/daily-reports", "today-check"],
    queryFn: async () => {
      const now = new Date();
      const params = new URLSearchParams({ month: String(now.getMonth() + 1), year: String(now.getFullYear()) });
      const res = await fetch(`/api/daily-reports?${params}`);
      if (!res.ok) return [];
      return res.json();
    },
  });

  const activeAssignments = (assignments || []).filter(a => a.active);
  const today = new Date().toISOString().split("T")[0];
  const todayDayName = DAY_NAMES[new Date().getDay()];
  const todaysReports = (todaysReportsData || []).filter(r => r.reportDate === today);
  const missingToday = activeAssignments.filter(a => {
    if (!a.hasEverSubmitted) return false;
    if (a.workDays && a.workDays.length > 0 && !a.workDays.includes(todayDayName)) return false;
    return !todaysReports.find(r => r.nigerianMemberId === a.nigerianMemberId);
  });

  const filteredReports = searchQuery
    ? (reports || []).filter(r =>
        r.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.memberName.toLowerCase().includes(searchQuery.toLowerCase()))
    : reports || [];

  const sortedReports = useMemo(() => {
    return [...filteredReports].sort((a, b) => {
      const cmp = new Date(a.reportDate || 0).getTime() - new Date(b.reportDate || 0).getTime();
      return sortDirection === "asc" ? cmp : -cmp;
    });
  }, [filteredReports, sortDirection]);

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 3 }, (_, i) => String(currentYear - i));

  const formatDate = (d: string) => {
    const [y, m, day] = d.split("-");
    return new Date(Number(y), Number(m) - 1, Number(day)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  };

  const formatTime = (d: string | Date) => {
    return new Date(d).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  };

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="heading-daily-reports">
            <FileText className="w-6 h-6 text-primary" />
            Daily Reports
          </h1>
          <p className="text-sm text-muted-foreground mt-1">End-of-day work reports from the Nigerian team</p>
        </div>
        {!readOnly && (
        <Button onClick={() => setShowAssignments(true)} variant="outline" data-testid="button-manage-assignments">
          <Settings className="w-4 h-4 mr-2" />
          Manage Assignments
        </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground mb-1">Reports Today</p>
            <p className="text-2xl font-bold" data-testid="stat-reports-today">{todaysReports.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground mb-1">Members Assigned</p>
            <p className="text-2xl font-bold" data-testid="stat-members-assigned">{activeAssignments.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground mb-1">Missing Today</p>
            <p className={`text-2xl font-bold ${missingToday.length > 0 ? "text-red-500" : "text-green-500"}`} data-testid="stat-missing-today">
              {missingToday.length}
            </p>
            {missingToday.length > 0 && (
              <p className="text-xs text-red-400 mt-1">{missingToday.map(a => a.memberName).join(", ")}</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search reports..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
            data-testid="input-search-reports"
          />
        </div>
        <Select value={filterMember} onValueChange={setFilterMember}>
          <SelectTrigger className="w-[180px]" data-testid="select-filter-member">
            <User className="w-4 h-4 mr-2 text-muted-foreground" />
            <SelectValue placeholder="All Members" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Members</SelectItem>
            {(nigerianMembers || []).filter(m => m.status === "active").map(m => (
              <SelectItem key={m.id} value={String(m.id)}>{m.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterMonth} onValueChange={setFilterMonth}>
          <SelectTrigger className="w-[150px]" data-testid="select-filter-month">
            <Calendar className="w-4 h-4 mr-2 text-muted-foreground" />
            <SelectValue placeholder="All Months" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Months</SelectItem>
            {MONTHS.map(m => (
              <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterYear} onValueChange={setFilterYear}>
          <SelectTrigger className="w-[120px]" data-testid="select-filter-year">
            <SelectValue placeholder="Year" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Years</SelectItem>
            {years.map(y => (
              <SelectItem key={y} value={y}>{y}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={sortDirection} onValueChange={(v) => setSortDirection(v as "asc" | "desc")}>
          <SelectTrigger className="w-[160px]" data-testid="select-sort-direction">
            <ArrowUpDown className="w-4 h-4 mr-2 text-muted-foreground" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="asc">Oldest First</SelectItem>
            <SelectItem value="desc">Newest First</SelectItem>
          </SelectContent>
        </Select>
        {(filterMember !== "all" || filterMonth !== "all" || searchQuery) && (
          <Button variant="ghost" size="sm" onClick={() => { setFilterMember("all"); setFilterMonth("all"); setSearchQuery(""); }} data-testid="button-clear-filters">
            Clear
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-32" />)}
        </div>
      ) : sortedReports.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <FileText className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium">No Reports Found</h3>
            <p className="text-sm text-muted-foreground mt-2">
              {searchQuery ? "No reports match your search." : "No daily reports have been submitted for the selected filters."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {sortedReports.map(report => (
            <Card key={report.id} className="cursor-pointer hover:border-primary/30 transition-colors" onClick={() => setExpandedReport(expandedReport === report.id ? null : report.id)} data-testid={`card-report-${report.id}`}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="outline" className="flex items-center gap-1">
                        <User className="w-3 h-3" /> {report.memberName}
                      </Badge>
                      <Badge variant="secondary" className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" /> {formatDate(report.reportDate)}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Submitted at {formatTime(report.submittedAt)}
                    </p>
                  </div>
                  <CheckCircle className="w-4 h-4 text-green-500 shrink-0" />
                </div>
                <div className={`mt-3 text-sm whitespace-pre-wrap ${expandedReport === report.id ? "" : "line-clamp-3"}`}>
                  {report.content}
                </div>
                {report.content.length > 200 && expandedReport !== report.id && (
                  <p className="text-xs text-primary mt-1">Click to expand</p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {showAssignments && (
        <AssignmentDialog
          assignments={assignments || []}
          nigerianMembers={(nigerianMembers || []).filter(m => m.status === "active")}
          onClose={() => setShowAssignments(false)}
        />
      )}
    </div>
  );
}

function AssignmentDialog({
  assignments,
  nigerianMembers,
  onClose,
}: {
  assignments: EnrichedAssignment[];
  nigerianMembers: NigerianTeamMember[];
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [expandedMember, setExpandedMember] = useState<number | null>(null);

  const assignMap = new Map(assignments.map(a => [a.nigerianMemberId, a]));

  const assignMutation = useMutation({
    mutationFn: async (nigerianMemberId: number) => {
      const res = await apiRequest("POST", "/api/daily-report-assignments", { nigerianMemberId });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/daily-report-assignments"] });
      toast({ title: "Member assigned to daily reports" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ id, active }: { id: number; active: boolean }) => {
      const res = await apiRequest("PATCH", `/api/daily-report-assignments/${id}`, { active });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/daily-report-assignments"] });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const updateWorkDaysMutation = useMutation({
    mutationFn: async ({ id, workDays }: { id: number; workDays: string[] }) => {
      const res = await apiRequest("PATCH", `/api/daily-report-assignments/${id}`, { workDays });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/daily-report-assignments"] });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const toggleDay = (assignment: EnrichedAssignment, day: string) => {
    const current = assignment.workDays || [];
    const updated = current.includes(day) ? current.filter(d => d !== day) : [...current, day];
    updateWorkDaysMutation.mutate({ id: assignment.id, workDays: updated });
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-primary" />
            Manage Report Assignments
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">Toggle which Nigerian team members are required to submit daily reports. Click on an assigned member to set their work days.</p>
        <div className="space-y-2 mt-2">
          {nigerianMembers.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">No active Nigerian team members found.</p>
          ) : (
            nigerianMembers.map(member => {
              const assignment = assignMap.get(member.id);
              const isActive = assignment?.active ?? false;
              const isExpanded = expandedMember === member.id && isActive && assignment;
              return (
                <div key={member.id} className="rounded-md border" data-testid={`assignment-row-${member.id}`}>
                  <div
                    className="flex items-center justify-between p-3 cursor-pointer"
                    onClick={() => isActive && assignment && setExpandedMember(expandedMember === member.id ? null : member.id)}
                  >
                    <div className="flex items-center gap-2">
                      <User className="w-4 h-4 text-muted-foreground" />
                      <div>
                        <p className="text-sm font-medium">{member.name}</p>
                        <p className="text-xs text-muted-foreground capitalize">{member.position || member.hierarchyLevel}</p>
                        {isActive && assignment && (
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {assignment.workDays && assignment.workDays.length > 0
                              ? assignment.workDays.map(d => d.slice(0, 3)).join(", ")
                              : "All days"}
                          </p>
                        )}
                      </div>
                    </div>
                    <Switch
                      checked={isActive}
                      onCheckedChange={(checked) => {
                        if (assignment) {
                          toggleMutation.mutate({ id: assignment.id, active: checked });
                        } else {
                          assignMutation.mutate(member.id);
                        }
                      }}
                      onClick={(e) => e.stopPropagation()}
                      data-testid={`switch-assign-${member.id}`}
                    />
                  </div>
                  {isExpanded && assignment && (
                    <div className="px-3 pb-3 pt-1 border-t">
                      <p className="text-xs text-muted-foreground mb-2">Work Days (leave all unchecked for every day)</p>
                      <div className="flex flex-wrap gap-1.5">
                        {DAY_NAMES.map(day => {
                          const isSelected = assignment.workDays?.includes(day) ?? false;
                          return (
                            <button
                              key={day}
                              onClick={() => toggleDay(assignment, day)}
                              className={`px-2 py-1 text-xs rounded-md border transition-colors ${isSelected ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-muted"}`}
                              data-testid={`workday-${member.id}-${day}`}
                            >
                              {day.slice(0, 3)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function MemberView({ myStatus }: { myStatus: { assigned: boolean; submittedToday: boolean; todayReport: DailyReport | null; nigerianMemberId?: number } }) {
  const { toast } = useToast();
  const [reportContent, setReportContent] = useState("");
  const [reportDate, setReportDate] = useState(new Date().toISOString().split("T")[0]);
  const [filterMonth, setFilterMonth] = useState("all");
  const [filterYear, setFilterYear] = useState(String(new Date().getFullYear()));
  const [expandedReport, setExpandedReport] = useState<number | null>(null);

  const queryParams = new URLSearchParams();
  if (myStatus.nigerianMemberId) queryParams.set("memberId", String(myStatus.nigerianMemberId));
  if (filterMonth !== "all") queryParams.set("month", filterMonth);
  if (filterYear && filterYear !== "all") queryParams.set("year", filterYear);
  const queryString = queryParams.toString();

  const { data: reports, isLoading } = useQuery<EnrichedReport[]>({
    queryKey: ["/api/daily-reports", queryString],
    queryFn: async () => {
      const res = await fetch(`/api/daily-reports${queryString ? `?${queryString}` : ""}`);
      if (!res.ok) throw new Error("Failed to fetch reports");
      return res.json();
    },
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!reportContent.trim()) throw new Error("Report content is required");
      const res = await apiRequest("POST", "/api/daily-reports", {
        reportDate,
        content: reportContent.trim(),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/daily-reports"] });
      queryClient.invalidateQueries({ queryKey: ["/api/daily-reports/my-status"] });
      toast({ title: "Report submitted successfully" });
      setReportContent("");
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const today = new Date().toISOString().split("T")[0];
  const isToday = reportDate === today;
  const alreadySubmittedForDate = (reports || []).some(r => r.reportDate === reportDate);

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 3 }, (_, i) => String(currentYear - i));

  const formatDate = (d: string) => {
    const [y, m, day] = d.split("-");
    return new Date(Number(y), Number(m) - 1, Number(day)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  };

  const formatTime = (d: string | Date) => {
    return new Date(d).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="heading-daily-reports">
          <FileText className="w-6 h-6 text-primary" />
          Daily Reports
        </h1>
        <p className="text-sm text-muted-foreground mt-1">Submit your end-of-day work report</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            {myStatus.submittedToday ? (
              <>
                <CheckCircle className="w-5 h-5 text-green-500" />
                Today's Report Submitted
              </>
            ) : (
              <>
                <AlertCircle className="w-5 h-5 text-amber-500" />
                Submit Your Report
              </>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {myStatus.submittedToday && myStatus.todayReport ? (
            <div>
              <p className="text-xs text-muted-foreground mb-2">Submitted at {formatTime(myStatus.todayReport.submittedAt)}</p>
              <div className="bg-muted/30 rounded-md p-3 text-sm whitespace-pre-wrap">{myStatus.todayReport.content}</div>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <Label>Report Date</Label>
                <Input
                  type="date"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                  max={today}
                  data-testid="input-report-date"
                />
              </div>
              {alreadySubmittedForDate && !isToday ? (
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-md p-3">
                  <p className="text-sm text-amber-400 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4" />
                    You have already submitted a report for this date.
                  </p>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label>What work did you complete today?</Label>
                    <Textarea
                      value={reportContent}
                      onChange={(e) => setReportContent(e.target.value)}
                      placeholder="Describe all the tasks you completed today, including any important details, challenges faced, and outcomes achieved. You can type or paste your report here."
                      rows={8}
                      className="min-h-[200px] resize-y"
                      data-testid="input-report-content"
                    />
                    <p className="text-xs text-muted-foreground">{reportContent.length} characters · You can paste text from other apps</p>
                  </div>
                  <Button
                    className="w-full"
                    onClick={() => submitMutation.mutate()}
                    disabled={!reportContent.trim() || submitMutation.isPending || alreadySubmittedForDate}
                    data-testid="button-submit-report"
                  >
                    {submitMutation.isPending ? "Submitting..." : "Submit Report"}
                  </Button>
                </>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold">Your Past Reports</h2>
          <div className="flex gap-2">
            <Select value={filterMonth} onValueChange={setFilterMonth}>
              <SelectTrigger className="w-[140px]" data-testid="select-member-filter-month">
                <SelectValue placeholder="All Months" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Months</SelectItem>
                {MONTHS.map(m => (
                  <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterYear} onValueChange={setFilterYear}>
              <SelectTrigger className="w-[100px]" data-testid="select-member-filter-year">
                <SelectValue placeholder="Year" />
              </SelectTrigger>
              <SelectContent>
                {years.map(y => (
                  <SelectItem key={y} value={y}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-24" />)}
          </div>
        ) : !reports || reports.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center">
              <FileText className="w-10 h-10 mx-auto text-muted-foreground mb-3" />
              <p className="text-sm text-muted-foreground">No reports found for the selected period.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2">
            {reports.map(report => (
              <Card key={report.id} className="cursor-pointer hover:border-primary/30 transition-colors" onClick={() => setExpandedReport(expandedReport === report.id ? null : report.id)} data-testid={`card-my-report-${report.id}`}>
                <CardContent className="p-3">
                  <div className="flex items-center justify-between mb-1">
                    <Badge variant="secondary" className="flex items-center gap-1">
                      <Calendar className="w-3 h-3" /> {formatDate(report.reportDate)}
                    </Badge>
                    <span className="text-xs text-muted-foreground">{formatTime(report.submittedAt)}</span>
                  </div>
                  <div className={`text-sm whitespace-pre-wrap mt-2 ${expandedReport === report.id ? "" : "line-clamp-2"}`}>
                    {report.content}
                  </div>
                  {report.content.length > 150 && expandedReport !== report.id && (
                    <p className="text-xs text-primary mt-1">Click to expand</p>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
