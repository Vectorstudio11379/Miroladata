import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Eye, Activity, Users, Search, ChevronLeft, ChevronRight, Clock, RefreshCw, Shield, BarChart3, Filter, Brain, MessageSquare, Paperclip, ChevronDown, ChevronUp, ArrowUpDown } from "lucide-react";
import { PageError } from "@/components/page-error";

type ActivityLog = {
  id: number;
  userId: number | null;
  userName: string;
  action: string;
  category: string;
  targetType: string | null;
  targetId: string | null;
  targetName: string | null;
  details: Record<string, any> | null;
  ipAddress: string | null;
  duration: number | null;
  createdAt: string;
};

type MiroUser = { id: number; username: string; name: string; role: string };

type Stats = {
  todayTotal: number;
  byUser: { userId: number; userName: string; count: number }[];
  byCategory: { category: string; count: number }[];
  byAction: { action: string; count: number }[];
};

const ACTION_COLORS: Record<string, string> = {
  CREATE: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  UPDATE: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  DELETE: "bg-red-500/20 text-red-400 border-red-500/30",
  LOGIN: "bg-amber-500/20 text-amber-400 border-amber-500/30",
  LOGOUT: "bg-gray-500/20 text-gray-400 border-gray-500/30",
  IMPORT_CSV: "bg-purple-500/20 text-purple-400 border-purple-500/30",
  EXPORT: "bg-indigo-500/20 text-indigo-400 border-indigo-500/30",
  FIRE: "bg-red-600/20 text-red-500 border-red-600/30",
  REINSTATE: "bg-green-600/20 text-green-500 border-green-600/30",
  APPROVE: "bg-emerald-600/20 text-emerald-500 border-emerald-600/30",
  DECLINE: "bg-orange-500/20 text-orange-400 border-orange-500/30",
  UPLOAD: "bg-cyan-500/20 text-cyan-400 border-cyan-500/30",
  RUN: "bg-violet-500/20 text-violet-400 border-violet-500/30",
  SAVE: "bg-teal-500/20 text-teal-400 border-teal-500/30",
  CONFIGURE: "bg-sky-500/20 text-sky-400 border-sky-500/30",
  UPDATE_PERMISSIONS: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  ROLE_CHANGE: "bg-pink-500/20 text-pink-400 border-pink-500/30",
  BATCH_UPDATE: "bg-indigo-500/20 text-indigo-400 border-indigo-500/30",
  BATCH_STATUS: "bg-slate-500/20 text-slate-400 border-slate-500/30",
  ADD_SHEET: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  REMOVE_SHEET: "bg-orange-500/20 text-orange-400 border-orange-500/30",
  IDLE_ALERT: "bg-red-600/20 text-red-500 border-red-600/30",
};

const CATEGORY_LABELS: Record<string, string> = {
  AUTH: "Authentication",
  DATA_SHEETS: "Data Sheets",
  CLEANING_OPS: "Cleaning Ops",
  SALES: "Sales",
  TOOLS: "Tools",
  ADMIN: "Admin",
  NIGERIAN_FOLLOWUP: "NG Follow-Up",
};

const TARGET_LABELS: Record<string, string> = {
  session: "Session",
  row: "Row",
  table: "Table",
  section: "Section",
  complaint: "Complaint",
  account: "Account",
  partner: "Partner",
  break_in: "Break-in",
  walkthrough: "Walkthrough",
  booking: "Booking",
  appointment_member: "Appointment Member",
  appointment_stats: "Appointment Stats",
  salesperson_profile: "Salesperson Profile",
  user: "User",
  nigerian_member: "Nigerian Member",
  cleaner_job: "Cleaner Job",
  keyword: "Keyword",
  collection: "Collection",
  screening_rule: "Screening Rule",
  recording: "Recording",
  scope_pdf: "Scope PDF",
  rows: "Rows",
  account_request: "Account Request",
};

function formatTimeAgo(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSecs = Math.floor(diffMs / 1000);
  const diffMins = Math.floor(diffSecs / 60);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSecs < 60) return "just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

function formatTimestamp(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function describeAction(log: ActivityLog): string {
  const action = log.action.toLowerCase().replace(/_/g, " ");
  const targetLabel = log.targetType ? (TARGET_LABELS[log.targetType] || log.targetType).toLowerCase() : "";
  const name = log.targetName ? `"${log.targetName}"` : "";

  switch (log.action) {
    case "IDLE_ALERT": {
      const mins = log.details?.idleMinutes || 10;
      return `has been idle for ${mins}+ minutes — no follow-up calls logged`;
    }
    case "LOGIN": return "logged in";
    case "LOGOUT": return "logged out";
    case "FIRE": return `fired ${targetLabel} ${name}`.trim();
    case "REINSTATE": return `reinstated ${targetLabel} ${name}`.trim();
    case "APPROVE": return `approved ${targetLabel} ${name}`.trim();
    case "DECLINE": return `declined ${targetLabel} ${name}`.trim();
    case "IMPORT_CSV": return `imported CSV to ${targetLabel} ${name}`.trim();
    case "EXPORT": return `exported ${targetLabel} ${name}`.trim();
    case "UPLOAD": return `uploaded ${targetLabel} ${name}`.trim();
    case "RUN": return `ran ${targetLabel} ${name}`.trim();
    case "SAVE": return `saved ${targetLabel} results ${name}`.trim();
    case "CONFIGURE": return `configured ${targetLabel} ${name}`.trim();
    case "UPDATE_PERMISSIONS": return `updated permissions for ${targetLabel} ${name}`.trim();
    case "ROLE_CHANGE": {
      const newRole = log.details?.newRole || "unknown";
      return `changed role to ${newRole} for ${name}`.trim();
    }
    case "BATCH_UPDATE": return `batch updated ${targetLabel}`;
    case "BATCH_STATUS": return `batch status change on ${targetLabel}`;
    case "ADD_SHEET": return `added sheet to ${targetLabel} ${name}`.trim();
    case "REMOVE_SHEET": return `removed sheet from ${targetLabel}`;
    case "CREATE": return `created ${targetLabel} ${name}`.trim();
    case "UPDATE": return `updated ${targetLabel} ${name}`.trim();
    case "DELETE": return `deleted ${targetLabel} ${name}`.trim();
    default: return `${action} ${targetLabel} ${name}`.trim();
  }
}

export default function MirowatchPage() {
  const [page, setPage] = useState(1);
  const [filterUser, setFilterUser] = useState<string>("all");
  const [filterAction, setFilterAction] = useState<string>("all");
  const [filterCategory, setFilterCategory] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const limit = 50;

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const queryParams = new URLSearchParams();
  queryParams.set("page", String(page));
  queryParams.set("limit", String(limit));
  if (filterUser !== "all") queryParams.set("userId", filterUser);
  if (filterAction !== "all") queryParams.set("action", filterAction);
  if (filterCategory !== "all") queryParams.set("category", filterCategory);
  if (search) queryParams.set("search", search);
  queryParams.set("sort", sortDirection);

  const { data: logsData, isLoading: loadingLogs, isError: isErrorLogs, error: errorLogs, refetch: refetchLogs } = useQuery<{ logs: ActivityLog[]; total: number }>({
    queryKey: ["/api/mirowatch/logs", filterUser, filterAction, filterCategory, search, page, sortDirection],
    queryFn: async () => {
      const res = await fetch(`/api/mirowatch/logs?${queryParams.toString()}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch logs");
      return res.json();
    },
    refetchInterval: 30000,
  });

  const { data: stats, isError: isErrorStats, error: errorStats, refetch: refetchStats } = useQuery<Stats>({
    queryKey: ["/api/mirowatch/stats"],
    queryFn: async () => {
      const res = await fetch("/api/mirowatch/stats", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch stats");
      return res.json();
    },
    refetchInterval: 30000,
  });

  const { data: allUsers } = useQuery<MiroUser[]>({
    queryKey: ["/api/mirowatch/users"],
  });

  const anyIsError = isErrorLogs || isErrorStats;
  const anyError = errorLogs || errorStats;

  const totalPages = Math.ceil((logsData?.total || 0) / limit);

  const sortedLogs = logsData?.logs || [];

  const uniqueActions = stats?.byAction?.map(a => a.action) || [];

  if (anyIsError) {
    return <PageError message={anyError?.message} onRetry={() => { refetchLogs(); refetchStats(); }} />;
  }

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6 max-w-[1400px] mx-auto" data-testid="mirowatch-page">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
          <Eye className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-mirowatch-title">MiroWatch</h1>
          <p className="text-sm text-muted-foreground">Activity monitoring across all team members</p>
        </div>
        <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          <RefreshCw className="w-3 h-3" />
          Auto-refreshes every 30s
        </div>
      </div>

      <Tabs defaultValue="activity" className="w-full">
        <TabsList className="mb-4">
          <TabsTrigger value="activity" data-testid="tab-activity">
            <Activity className="w-4 h-4 mr-1.5" />
            Activity Feed
          </TabsTrigger>
          <TabsTrigger value="mirobrain" data-testid="tab-mirobrain">
            <Brain className="w-4 h-4 mr-1.5" />
            MiroBrain
          </TabsTrigger>
        </TabsList>

        <TabsContent value="activity" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-primary" />
                  <span className="text-sm text-muted-foreground">Actions Today</span>
                </div>
                <p className="text-2xl font-bold mt-1" data-testid="text-today-actions">{stats?.todayTotal ?? "—"}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-primary" />
                  <span className="text-sm text-muted-foreground">Most Active</span>
                </div>
                <p className="text-lg font-bold mt-1 truncate" data-testid="text-most-active">
                  {stats?.byUser?.[0]?.userName || "—"}
                </p>
                {stats?.byUser?.[0] && (
                  <p className="text-xs text-muted-foreground">{stats.byUser[0].count} actions</p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-primary" />
                  <span className="text-sm text-muted-foreground">Total Logged</span>
                </div>
                <p className="text-2xl font-bold mt-1" data-testid="text-total-logged">{logsData?.total ?? "—"}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-primary" />
                  <span className="text-sm text-muted-foreground">Active Users</span>
                </div>
                <p className="text-2xl font-bold mt-1" data-testid="text-active-users">{stats?.byUser?.length ?? "—"}</p>
              </CardContent>
            </Card>
          </div>

          {stats && stats.byCategory && stats.byCategory.length > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
              {stats.byCategory.map(c => (
                <Card key={c.category} className="cursor-pointer hover:border-primary/50 transition-colors"
                  onClick={() => { setFilterCategory(c.category === filterCategory ? "all" : c.category); setPage(1); }}>
                  <CardContent className="p-3 text-center">
                    <p className="text-xs text-muted-foreground">{CATEGORY_LABELS[c.category] || c.category}</p>
                    <p className="text-lg font-bold">{c.count}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-muted-foreground" />
                <CardTitle className="text-sm font-medium">Filters</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-3">
                <div className="w-full sm:w-48">
                  <Select value={filterUser} onValueChange={(v) => { setFilterUser(v); setPage(1); }}>
                    <SelectTrigger data-testid="select-filter-user">
                      <SelectValue placeholder="All Users" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Users</SelectItem>
                      {allUsers?.map(u => (
                        <SelectItem key={u.id} value={String(u.id)}>{u.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-full sm:w-44">
                  <Select value={filterAction} onValueChange={(v) => { setFilterAction(v); setPage(1); }}>
                    <SelectTrigger data-testid="select-filter-action">
                      <SelectValue placeholder="All Actions" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Actions</SelectItem>
                      {uniqueActions.map(a => (
                        <SelectItem key={a} value={a}>{a}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-full sm:w-44">
                  <Select value={filterCategory} onValueChange={(v) => { setFilterCategory(v); setPage(1); }}>
                    <SelectTrigger data-testid="select-filter-category">
                      <SelectValue placeholder="All Categories" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Categories</SelectItem>
                      {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                        <SelectItem key={k} value={k}>{v}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-full sm:flex-1 sm:min-w-48">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      placeholder="Search by name or user..."
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      className="pl-9"
                      data-testid="input-search"
                    />
                  </div>
                </div>
                <div className="w-full sm:w-44">
                  <Select value={sortDirection} onValueChange={(v) => setSortDirection(v as "asc" | "desc")}>
                    <SelectTrigger data-testid="select-sort-direction">
                      <ArrowUpDown className="w-4 h-4 mr-2 text-muted-foreground" />
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="asc">Oldest First</SelectItem>
                      <SelectItem value="desc">Newest First</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {(filterUser !== "all" || filterAction !== "all" || filterCategory !== "all" || search) && (
                  <Button variant="ghost" size="sm" onClick={() => {
                    setFilterUser("all");
                    setFilterAction("all");
                    setFilterCategory("all");
                    setSearchInput("");
                    setSearch("");
                    setPage(1);
                  }} data-testid="button-clear-filters">
                    Clear
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              {loadingLogs ? (
                <div className="p-3 sm:p-4 md:p-6 space-y-3">
                  {[...Array(8)].map((_, i) => (
                    <div key={i} className="flex items-center gap-3">
                      <Skeleton className="w-8 h-8 rounded-full" />
                      <div className="flex-1 space-y-1">
                        <Skeleton className="h-4 w-3/4" />
                        <Skeleton className="h-3 w-1/2" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : sortedLogs.length === 0 ? (
                <div className="p-12 text-center text-muted-foreground">
                  <Eye className="w-12 h-12 mx-auto mb-3 opacity-30" />
                  <p className="text-lg font-medium">No activity recorded yet</p>
                  <p className="text-sm">Actions will appear here as team members use the system</p>
                </div>
              ) : (
                <div className="divide-y">
                  {sortedLogs.map((log) => (
                    <LogEntry key={log.id} log={log} />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {totalPages > 1 && (
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">
                Showing {((page - 1) * limit) + 1}–{Math.min(page * limit, logsData?.total || 0)} of {logsData?.total || 0}
              </p>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)} data-testid="button-prev-page">
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <span className="text-sm px-2">Page {page} of {totalPages}</span>
                <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)} data-testid="button-next-page">
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="mirobrain" className="space-y-6">
          <MiroBrainWatchTab allUsers={allUsers} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function LogEntry({ log }: { log: ActivityLog }) {
  const [expanded, setExpanded] = useState(false);
  const actionColor = ACTION_COLORS[log.action] || "bg-gray-500/20 text-gray-400 border-gray-500/30";

  return (
    <div
      className="px-4 py-3 hover:bg-muted/30 transition-colors cursor-pointer"
      onClick={() => setExpanded(!expanded)}
      data-testid={`log-entry-${log.id}`}
    >
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary shrink-0">
          {log.userName?.charAt(0).toUpperCase()}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium text-sm">{log.userName}</span>
            <span className="text-sm text-muted-foreground">{describeAction(log)}</span>
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <Badge variant="outline" className={`text-[10px] px-1.5 py-0 h-4 ${actionColor}`}>
              {log.action}
            </Badge>
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">
              {CATEGORY_LABELS[log.category] || log.category}
            </Badge>
            {log.duration != null && (
              <span className="text-[10px] text-muted-foreground flex items-center gap-0.5">
                <Clock className="w-2.5 h-2.5" />
                {log.duration}ms
              </span>
            )}
          </div>
        </div>

        <div className="text-right shrink-0">
          <p className="text-xs text-muted-foreground" title={new Date(log.createdAt).toLocaleString()}>
            {formatTimeAgo(log.createdAt)}
          </p>
          <p className="text-[10px] text-muted-foreground/60">{formatTimestamp(log.createdAt)}</p>
        </div>
      </div>

      {expanded && (
        <div className="mt-3 pl-11 space-y-1 text-xs">
          {log.targetId && (
            <div className="flex gap-2">
              <span className="text-muted-foreground">Target ID:</span>
              <span className="font-mono">{log.targetId}</span>
            </div>
          )}
          {log.targetType && (
            <div className="flex gap-2">
              <span className="text-muted-foreground">Target Type:</span>
              <span>{TARGET_LABELS[log.targetType] || log.targetType}</span>
            </div>
          )}
          {log.ipAddress && (
            <div className="flex gap-2">
              <span className="text-muted-foreground">IP:</span>
              <span className="font-mono">{log.ipAddress}</span>
            </div>
          )}
          {log.details && Object.keys(log.details).length > 0 && (
            <div className="mt-2">
              <span className="text-muted-foreground">Details:</span>
              <pre className="mt-1 p-2 bg-muted/50 rounded text-xs font-mono whitespace-pre-wrap break-all max-h-40 overflow-auto">
                {JSON.stringify(log.details, null, 2)}
              </pre>
            </div>
          )}
          <div className="flex gap-2">
            <span className="text-muted-foreground">Timestamp:</span>
            <span>{new Date(log.createdAt).toLocaleString()}</span>
          </div>
        </div>
      )}
    </div>
  );
}

type MiroBrainLog = {
  id: number;
  userId: number;
  userName: string;
  sessionId: string;
  query: string;
  response: string;
  attachmentNames: string[] | null;
  createdAt: string;
};

type MiroBrainStats = {
  totalQueries: number;
  queriesToday: number;
  topUsers: { userName: string; userId: number; count: number }[];
};

function MiroBrainWatchTab({ allUsers }: { allUsers?: MiroUser[] }) {
  const [page, setPage] = useState(1);
  const [filterUser, setFilterUser] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const limit = 30;

  useEffect(() => {
    const timer = setTimeout(() => { setSearch(searchInput); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const queryParams = new URLSearchParams();
  queryParams.set("page", String(page));
  queryParams.set("limit", String(limit));
  if (filterUser !== "all") queryParams.set("userId", filterUser);
  if (search) queryParams.set("search", search);

  const { data: logsData, isLoading } = useQuery<{ logs: MiroBrainLog[]; total: number }>({
    queryKey: ["/api/mirowatch/mirobrain", filterUser, search, page],
    queryFn: async () => {
      const res = await fetch(`/api/mirowatch/mirobrain?${queryParams.toString()}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    refetchInterval: 30000,
  });

  const { data: brainStats } = useQuery<MiroBrainStats>({
    queryKey: ["/api/mirowatch/mirobrain/stats"],
    queryFn: async () => {
      const res = await fetch("/api/mirowatch/mirobrain/stats", { credentials: "include" });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    refetchInterval: 30000,
  });

  const totalPages = Math.ceil((logsData?.total || 0) / limit);

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-purple-400" />
              <span className="text-sm text-muted-foreground">Total Queries</span>
            </div>
            <p className="text-2xl font-bold mt-1" data-testid="text-brain-total">{brainStats?.totalQueries ?? "—"}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <Brain className="w-4 h-4 text-purple-400" />
              <span className="text-sm text-muted-foreground">Queries Today</span>
            </div>
            <p className="text-2xl font-bold mt-1" data-testid="text-brain-today">{brainStats?.queriesToday ?? "—"}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-purple-400" />
              <span className="text-sm text-muted-foreground">Most Active</span>
            </div>
            <p className="text-lg font-bold mt-1 truncate" data-testid="text-brain-active">
              {brainStats?.topUsers?.[0]?.userName || "—"}
            </p>
            {brainStats?.topUsers?.[0] && (
              <p className="text-xs text-muted-foreground">{brainStats.topUsers[0].count} queries</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-purple-400" />
              <span className="text-sm text-muted-foreground">Active Users</span>
            </div>
            <p className="text-2xl font-bold mt-1" data-testid="text-brain-users">{brainStats?.topUsers?.length ?? "—"}</p>
          </CardContent>
        </Card>
      </div>

      {brainStats?.topUsers && brainStats.topUsers.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Top MiroBrain Users</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {brainStats.topUsers.map(u => (
                <Badge
                  key={u.userId}
                  variant="outline"
                  className="cursor-pointer hover:bg-purple-500/10 transition-colors"
                  onClick={() => { setFilterUser(String(u.userId)); setPage(1); }}
                  data-testid={`badge-brain-user-${u.userId}`}
                >
                  {u.userName} ({u.count})
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-muted-foreground" />
            <CardTitle className="text-sm font-medium">Filters</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-3">
            <div className="w-full sm:w-48">
              <Select value={filterUser} onValueChange={v => { setFilterUser(v); setPage(1); }}>
                <SelectTrigger data-testid="select-brain-filter-user">
                  <SelectValue placeholder="All Users" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Users</SelectItem>
                  {allUsers?.map(u => (
                    <SelectItem key={u.id} value={String(u.id)}>{u.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-full sm:flex-1 sm:min-w-48">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Search queries or responses..."
                  value={searchInput}
                  onChange={e => setSearchInput(e.target.value)}
                  className="pl-9"
                  data-testid="input-brain-search"
                />
              </div>
            </div>
            {(filterUser !== "all" || search) && (
              <Button variant="ghost" size="sm" onClick={() => {
                setFilterUser("all");
                setSearchInput("");
                setSearch("");
                setPage(1);
              }} data-testid="button-brain-clear-filters">
                Clear
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-3 sm:p-4 md:p-6 space-y-3">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              ))}
            </div>
          ) : logsData?.logs.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground">
              <Brain className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p className="text-lg font-medium">No MiroBrain queries yet</p>
              <p className="text-sm">All conversations with MiroBrain will be logged here</p>
            </div>
          ) : (
            <div className="divide-y">
              {logsData?.logs.map(log => (
                <MiroBrainLogEntry key={log.id} log={log} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Showing {((page - 1) * limit) + 1}–{Math.min(page * limit, logsData?.total || 0)} of {logsData?.total || 0}
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)} data-testid="button-brain-prev">
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-sm px-2">Page {page} of {totalPages}</span>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)} data-testid="button-brain-next">
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

function MiroBrainLogEntry({ log }: { log: MiroBrainLog }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className="px-4 py-3 hover:bg-muted/30 transition-colors cursor-pointer"
      onClick={() => setExpanded(!expanded)}
      data-testid={`brain-log-${log.id}`}
    >
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-full bg-purple-500/10 flex items-center justify-center text-xs font-bold text-purple-400 shrink-0">
          {log.userName?.charAt(0).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium text-sm">{log.userName}</span>
            {log.attachmentNames && log.attachmentNames.length > 0 && (
              <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 bg-cyan-500/10 text-cyan-400 border-cyan-500/30">
                <Paperclip className="w-2.5 h-2.5 mr-0.5" />
                {log.attachmentNames.length} file{log.attachmentNames.length > 1 ? "s" : ""}
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-0.5 truncate max-w-[600px]" title={log.query}>
            {log.query}
          </p>
        </div>
        <div className="text-right shrink-0 flex items-center gap-2">
          <div>
            <p className="text-xs text-muted-foreground">{formatTimeAgo(log.createdAt)}</p>
            <p className="text-[10px] text-muted-foreground/60">{formatTimestamp(log.createdAt)}</p>
          </div>
          {expanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </div>
      </div>

      {expanded && (
        <div className="mt-3 pl-11 space-y-3">
          <div>
            <p className="text-xs font-medium text-purple-400 mb-1">Question</p>
            <div className="p-3 bg-purple-500/5 border border-purple-500/10 rounded-lg text-sm whitespace-pre-wrap">
              {log.query}
            </div>
          </div>
          <div>
            <p className="text-xs font-medium text-emerald-400 mb-1">AI Response</p>
            <div className="p-3 bg-emerald-500/5 border border-emerald-500/10 rounded-lg text-sm whitespace-pre-wrap max-h-[400px] overflow-auto">
              {log.response}
            </div>
          </div>
          {log.attachmentNames && log.attachmentNames.length > 0 && (
            <div>
              <p className="text-xs font-medium text-cyan-400 mb-1">Attached Files</p>
              <div className="flex flex-wrap gap-1.5">
                {log.attachmentNames.map((name, i) => (
                  <Badge key={i} variant="outline" className="text-xs bg-cyan-500/10 text-cyan-400 border-cyan-500/30">
                    <Paperclip className="w-3 h-3 mr-1" />
                    {name}
                  </Badge>
                ))}
              </div>
            </div>
          )}
          <div className="text-xs text-muted-foreground">
            {new Date(log.createdAt).toLocaleString()}
          </div>
        </div>
      )}
    </div>
  );
}
