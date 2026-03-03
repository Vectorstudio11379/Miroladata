import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import {
  AlertTriangle, Plus, Trash2, Users, Calendar, Filter, UserX, Shield, ArrowUpDown,
} from "lucide-react";
import { PageError } from "@/components/page-error";
import type { MisconductLog, NigerianTeamMember } from "@shared/schema";

type EnrichedMisconductLog = MisconductLog & {
  memberName: string;
  loggedByName: string;
};

const MISCONDUCT_TYPES = [
  "Lateness",
  "Absenteeism",
  "Insubordination",
  "Negligence",
  "Unprofessional Conduct",
  "Policy Violation",
  "Poor Performance",
  "Dishonesty",
  "Harassment",
  "Other",
];

const ACTION_TYPES = [
  "Verbal Warning",
  "Written Warning",
  "Fine/Deduction",
  "Suspension",
  "Probation",
  "Final Warning",
  "Termination",
  "Counseling",
  "Other",
];

export default function MisconductTrackerPage() {
  const { toast } = useToast();
  const [filterMember, setFilterMember] = useState<string>("all");
  const [filterType, setFilterType] = useState<string>("all");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EnrichedMisconductLog | null>(null);

  const [formMemberId, setFormMemberId] = useState("");
  const [formType, setFormType] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formAction, setFormAction] = useState("");
  const [formDate, setFormDate] = useState(new Date().toISOString().split("T")[0]);

  const queryParams = new URLSearchParams();
  if (filterMember !== "all") queryParams.set("teamMemberId", filterMember);
  const queryString = queryParams.toString();

  const { data: logs, isLoading, isError, error, refetch } = useQuery<EnrichedMisconductLog[]>({
    queryKey: ["/api/misconduct-logs", queryString],
    queryFn: async () => {
      const res = await fetch(`/api/misconduct-logs${queryString ? `?${queryString}` : ""}`);
      if (!res.ok) throw new Error("Failed to fetch");
      return res.json();
    },
  });

  const { data: members } = useQuery<{ members: NigerianTeamMember[] }>({
    queryKey: ["/api/nigerian-team"],
  });

  const activeMembers = members?.members?.filter(m => m.status === "active") || [];

  const createMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/misconduct-logs", {
        teamMemberId: Number(formMemberId),
        type: formType,
        description: formDescription || null,
        actionTaken: formAction,
        date: formDate,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/misconduct-logs"] });
      toast({ title: "Misconduct logged successfully" });
      setShowAddDialog(false);
      resetForm();
    },
    onError: (err: Error) => {
      toast({ title: "Failed to log misconduct", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/misconduct-logs/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/misconduct-logs"] });
      toast({ title: "Misconduct record deleted" });
      setDeleteTarget(null);
    },
  });

  const resetForm = () => {
    setFormMemberId("");
    setFormType("");
    setFormDescription("");
    setFormAction("");
    setFormDate(new Date().toISOString().split("T")[0]);
  };

  const filteredLogs = (logs || []).filter(l => {
    if (filterType !== "all" && l.type !== filterType) return false;
    return true;
  });

  const sortedLogs = useMemo(() => {
    return [...filteredLogs].sort((a, b) => {
      const cmp = new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime();
      return sortDirection === "asc" ? cmp : -cmp;
    });
  }, [filteredLogs, sortDirection]);

  const memberStats = (logs || []).reduce((acc, log) => {
    acc[log.memberName] = (acc[log.memberName] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const typeStats = (logs || []).reduce((acc, log) => {
    acc[log.type] = (acc[log.type] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const formatDate = (d: string) => {
    const date = new Date(d + "T00:00:00");
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  const getTypeBadgeColor = (type: string) => {
    switch (type) {
      case "Lateness": return "bg-yellow-500/20 text-yellow-400 border-yellow-500/30";
      case "Absenteeism": return "bg-orange-500/20 text-orange-400 border-orange-500/30";
      case "Insubordination": return "bg-red-500/20 text-red-400 border-red-500/30";
      case "Negligence": return "bg-amber-500/20 text-amber-400 border-amber-500/30";
      case "Harassment": return "bg-rose-500/20 text-rose-400 border-rose-500/30";
      case "Termination": return "bg-red-600/20 text-red-300 border-red-600/30";
      default: return "bg-zinc-500/20 text-zinc-400 border-zinc-500/30";
    }
  };

  const getActionBadgeColor = (action: string) => {
    switch (action) {
      case "Verbal Warning": return "bg-blue-500/20 text-blue-400 border-blue-500/30";
      case "Written Warning": return "bg-indigo-500/20 text-indigo-400 border-indigo-500/30";
      case "Fine/Deduction": return "bg-purple-500/20 text-purple-400 border-purple-500/30";
      case "Suspension": return "bg-orange-500/20 text-orange-400 border-orange-500/30";
      case "Probation": return "bg-amber-500/20 text-amber-400 border-amber-500/30";
      case "Final Warning": return "bg-red-500/20 text-red-400 border-red-500/30";
      case "Termination": return "bg-red-600/20 text-red-300 border-red-600/30";
      default: return "bg-zinc-500/20 text-zinc-400 border-zinc-500/30";
    }
  };

  if (isError) {
    return <PageError message={error?.message} onRetry={refetch} />;
  }

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="heading-misconduct-tracker">
            <AlertTriangle className="w-6 h-6 text-primary" />
            Misconduct Tracker
          </h1>
          <p className="text-sm text-muted-foreground mt-1">Track and manage team member misconduct records</p>
        </div>
        <Button
          onClick={() => setShowAddDialog(true)}
          className="bg-primary hover:bg-primary/90"
          data-testid="button-add-misconduct"
        >
          <Plus className="w-4 h-4 mr-2" />
          Add Misconduct
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card data-testid="card-total-incidents">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-red-500/10 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-red-500" />
            </div>
            <div>
              <p className="text-2xl font-bold">{logs?.length || 0}</p>
              <p className="text-xs text-muted-foreground">Total Incidents</p>
            </div>
          </CardContent>
        </Card>
        <Card data-testid="card-members-with-incidents">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-orange-500/10 flex items-center justify-center">
              <UserX className="w-5 h-5 text-orange-500" />
            </div>
            <div>
              <p className="text-2xl font-bold">{Object.keys(memberStats).length}</p>
              <p className="text-xs text-muted-foreground">Members with Records</p>
            </div>
          </CardContent>
        </Card>
        <Card data-testid="card-most-common-type">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-yellow-500/10 flex items-center justify-center">
              <Shield className="w-5 h-5 text-yellow-500" />
            </div>
            <div>
              <p className="text-2xl font-bold truncate">
                {Object.entries(typeStats).sort((a, b) => b[1] - a[1])[0]?.[0] || "None"}
              </p>
              <p className="text-xs text-muted-foreground">Most Common Type</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {Object.keys(memberStats).length > 0 && (
        <Card data-testid="card-member-breakdown">
          <CardContent className="p-4">
            <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
              <Users className="w-4 h-4 text-muted-foreground" />
              Per-Member Breakdown
            </h3>
            <div className="flex flex-wrap gap-2">
              {Object.entries(memberStats)
                .sort((a, b) => b[1] - a[1])
                .map(([name, count]) => (
                  <Badge key={name} variant="outline" className="text-sm px-3 py-1" data-testid={`badge-member-count-${name}`}>
                    {name}: <span className="font-bold ml-1 text-red-400">{count}</span>
                  </Badge>
                ))}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">Filters:</span>
        </div>
        <Select value={filterMember} onValueChange={setFilterMember}>
          <SelectTrigger className="w-[200px]" data-testid="select-filter-member">
            <Users className="w-4 h-4 mr-2 text-muted-foreground" />
            <SelectValue placeholder="All Members" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Members</SelectItem>
            {activeMembers.map(m => (
              <SelectItem key={m.id} value={String(m.id)}>{m.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger className="w-[200px]" data-testid="select-filter-type">
            <AlertTriangle className="w-4 h-4 mr-2 text-muted-foreground" />
            <SelectValue placeholder="All Types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            {MISCONDUCT_TYPES.map(t => (
              <SelectItem key={t} value={t}>{t}</SelectItem>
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
        {(filterMember !== "all" || filterType !== "all") && (
          <Button variant="ghost" size="sm" onClick={() => { setFilterMember("all"); setFilterType("all"); }} data-testid="button-clear-filters">
            Clear
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-24" />)}
        </div>
      ) : sortedLogs.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <AlertTriangle className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium">No Misconduct Records</h3>
            <p className="text-sm text-muted-foreground mt-2">
              {filterMember !== "all" || filterType !== "all"
                ? "No records match the selected filters."
                : "No misconduct has been logged yet. Use the \"Add Misconduct\" button to create a record."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {sortedLogs.map(log => (
            <Card key={log.id} data-testid={`card-misconduct-${log.id}`}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm" data-testid={`text-member-${log.id}`}>{log.memberName}</span>
                      <Badge variant="outline" className={`text-xs ${getTypeBadgeColor(log.type)}`} data-testid={`badge-type-${log.id}`}>
                        {log.type}
                      </Badge>
                      <Badge variant="outline" className={`text-xs ${getActionBadgeColor(log.actionTaken)}`} data-testid={`badge-action-${log.id}`}>
                        {log.actionTaken}
                      </Badge>
                    </div>
                    {log.description && (
                      <p className="text-sm text-muted-foreground" data-testid={`text-description-${log.id}`}>{log.description}</p>
                    )}
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {formatDate(log.date)}
                      </span>
                      <span>Logged by: {log.loggedByName}</span>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive shrink-0"
                    onClick={() => setDeleteTarget(log)}
                    data-testid={`button-delete-misconduct-${log.id}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {deleteTarget && (
        <AlertDialog open onOpenChange={() => setDeleteTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Misconduct Record</AlertDialogTitle>
              <AlertDialogDescription>
                Delete this misconduct record for {deleteTarget.memberName} ({deleteTarget.type})? This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground"
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
                data-testid="button-confirm-delete"
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}

      {showAddDialog && (
        <Dialog open onOpenChange={() => { setShowAddDialog(false); resetForm(); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-primary" />
                Log Misconduct
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Team Member *</Label>
                <Select value={formMemberId} onValueChange={setFormMemberId}>
                  <SelectTrigger data-testid="select-form-member">
                    <SelectValue placeholder="Select a team member" />
                  </SelectTrigger>
                  <SelectContent>
                    {activeMembers.map(m => (
                      <SelectItem key={m.id} value={String(m.id)}>{m.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Misconduct Type *</Label>
                <Select value={formType} onValueChange={setFormType}>
                  <SelectTrigger data-testid="select-form-type">
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    {MISCONDUCT_TYPES.map(t => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Description (optional)</Label>
                <Textarea
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Describe what happened..."
                  data-testid="input-form-description"
                />
              </div>
              <div className="space-y-2">
                <Label>Action Taken *</Label>
                <Select value={formAction} onValueChange={setFormAction}>
                  <SelectTrigger data-testid="select-form-action">
                    <SelectValue placeholder="Select action taken" />
                  </SelectTrigger>
                  <SelectContent>
                    {ACTION_TYPES.map(a => (
                      <SelectItem key={a} value={a}>{a}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Date *</Label>
                <Input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  data-testid="input-form-date"
                />
              </div>
              <Button
                className="w-full"
                onClick={() => createMutation.mutate()}
                disabled={!formMemberId || !formType || !formAction || !formDate || createMutation.isPending}
                data-testid="button-submit-misconduct"
              >
                {createMutation.isPending ? "Logging..." : "Log Misconduct"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
