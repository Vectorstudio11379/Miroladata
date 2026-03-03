import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  PhoneForwarded, Plus, Phone, PhoneIncoming, PhoneOutgoing,
  Building2, Users, FileAudio, Upload, Trash2, Download, X, Pencil,
  Calendar, Hash, TrendingUp, Sparkles, RefreshCw, Loader2, ClipboardList, ArrowRight, ArrowUpDown,
} from "lucide-react";
import type { OpsCallLog, OpsCallRecording, CleaningAccount, Partner } from "@shared/schema";
import { PageError } from "@/components/page-error";

type CallLogEnriched = OpsCallLog & {
  recordings: OpsCallRecording[];
  accountName?: string;
  partnerName?: string;
  createdByName?: string;
};

type CallStats = {
  totalCalls: number;
  callsThisWeek: number;
  callsThisMonth: number;
  inbound: number;
  outbound: number;
  clientCalls: number;
  partnerCalls: number;
  natureBreakdown: Record<string, number>;
  perAccount: Record<string, number>;
  perPartner: Record<string, number>;
};

const CALL_NATURES = [
  { value: "check_in", label: "Check In" },
  { value: "complaint", label: "Complaint" },
  { value: "scheduling", label: "Scheduling" },
  { value: "billing", label: "Billing" },
  { value: "general", label: "General" },
  { value: "other", label: "Other" },
];

function natureLabel(val: string | null | undefined): string {
  return CALL_NATURES.find(n => n.value === val)?.label || val || "";
}

export default function OpsCallLogPage() {
  const { toast } = useToast();
  const [filterContactType, setFilterContactType] = useState("all");
  const [filterDirection, setFilterDirection] = useState("all");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [showLogForm, setShowLogForm] = useState(false);
  const [editTarget, setEditTarget] = useState<CallLogEnriched | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CallLogEnriched | null>(null);

  const queryParams = useMemo(() => {
    const params = new URLSearchParams();
    if (filterContactType !== "all") params.set("contactType", filterContactType);
    if (filterDirection !== "all") params.set("callDirection", filterDirection);
    return params.toString();
  }, [filterContactType, filterDirection]);

  const { data: callLogs, isLoading: logsLoading, isError: isErrorLogs, error: errorLogs, refetch: refetchLogs } = useQuery<CallLogEnriched[]>({
    queryKey: ["/api/ops/call-logs", queryParams ? `?${queryParams}` : ""],
  });

  const { data: stats, isLoading: statsLoading, isError: isErrorStats, error: errorStats, refetch: refetchStats } = useQuery<CallStats>({
    queryKey: ["/api/ops/call-stats"],
  });

  const anyIsError = isErrorLogs || isErrorStats;
  const anyError = errorLogs || errorStats;

  const sortedCallLogs = useMemo(() => {
    if (!callLogs) return [];
    return [...callLogs].sort((a, b) => {
      const dateA = new Date(a.callDate || "").getTime();
      const dateB = new Date(b.callDate || "").getTime();
      return sortDirection === "asc" ? dateA - dateB : dateB - dateA;
    });
  }, [callLogs, sortDirection]);

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/ops/call-logs/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ops/call-logs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/ops/call-stats"] });
      toast({ title: "Call log deleted" });
      setDeleteTarget(null);
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const openAdd = () => {
    setEditTarget(null);
    setShowLogForm(true);
  };

  const openEdit = (log: CallLogEnriched) => {
    setEditTarget(log);
    setDetailId(null);
    setShowLogForm(true);
  };

  if (anyIsError) {
    return <PageError message={anyError?.message} onRetry={() => { refetchLogs(); refetchStats(); }} />;
  }

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-ops-call-log-title">
            <PhoneForwarded className="w-6 h-6 text-primary" />
            Ops Call Log
          </h1>
          <p className="text-muted-foreground text-sm mt-1">Track and manage operations calls</p>
        </div>
        <Button onClick={openAdd} data-testid="button-log-call">
          <Plus className="w-4 h-4 mr-2" />
          Log Call
        </Button>
      </div>

      {statsLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
          {[1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-24" />)}
        </div>
      ) : stats && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            <Card data-testid="stat-total-calls">
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-1">
                  <Phone className="w-4 h-4 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground font-medium">Total Calls</span>
                </div>
                <p className="text-2xl font-bold">{stats.totalCalls}</p>
              </CardContent>
            </Card>
            <Card data-testid="stat-calls-this-week">
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-1">
                  <Calendar className="w-4 h-4 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground font-medium">This Week</span>
                </div>
                <p className="text-2xl font-bold">{stats.callsThisWeek}</p>
              </CardContent>
            </Card>
            <Card data-testid="stat-calls-this-month">
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-1">
                  <TrendingUp className="w-4 h-4 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground font-medium">This Month</span>
                </div>
                <p className="text-2xl font-bold">{stats.callsThisMonth}</p>
              </CardContent>
            </Card>
            <Card data-testid="stat-inbound">
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-1">
                  <PhoneIncoming className="w-4 h-4 text-green-500" />
                  <span className="text-xs text-muted-foreground font-medium">Inbound</span>
                </div>
                <p className="text-2xl font-bold text-green-500">{stats.inbound}</p>
              </CardContent>
            </Card>
            <Card data-testid="stat-outbound">
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-1">
                  <PhoneOutgoing className="w-4 h-4 text-blue-500" />
                  <span className="text-xs text-muted-foreground font-medium">Outbound</span>
                </div>
                <p className="text-2xl font-bold text-blue-500">{stats.outbound}</p>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Card data-testid="stat-contact-breakdown">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <Users className="w-4 h-4" />
                  Contact Breakdown
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Clients</span>
                  <Badge variant="outline">{stats.clientCalls}</Badge>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Partners</span>
                  <Badge variant="outline">{stats.partnerCalls}</Badge>
                </div>
              </CardContent>
            </Card>

            <Card data-testid="stat-nature-breakdown">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <Hash className="w-4 h-4" />
                  Call Nature
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(stats.natureBreakdown || {}).map(([nature, count]) => (
                    <Badge key={nature} variant="secondary" className="text-xs" data-testid={`badge-nature-${nature}`}>
                      {natureLabel(nature)}: {count}
                    </Badge>
                  ))}
                  {Object.keys(stats.natureBreakdown || {}).length === 0 && (
                    <span className="text-xs text-muted-foreground">No data</span>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card data-testid="stat-top-contacts">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <Building2 className="w-4 h-4" />
                  Top Contacts
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {Object.entries(stats.perAccount || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, count], i) => (
                  <div key={i} className="flex items-center justify-between text-xs">
                    <span className="truncate text-muted-foreground">{name}</span>
                    <Badge variant="outline" className="text-[10px] shrink-0">{count}</Badge>
                  </div>
                ))}
                {Object.entries(stats.perPartner || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, count], i) => (
                  <div key={`p-${i}`} className="flex items-center justify-between text-xs">
                    <span className="truncate text-muted-foreground">{name}</span>
                    <Badge variant="outline" className="text-[10px] shrink-0">{count}</Badge>
                  </div>
                ))}
                {Object.keys(stats.perAccount || {}).length === 0 && Object.keys(stats.perPartner || {}).length === 0 && (
                  <span className="text-xs text-muted-foreground">No data</span>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}

      <Card data-testid="card-call-log-table">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <CardTitle className="text-base">Call Log</CardTitle>
            <div className="flex items-center gap-2 flex-wrap">
              <Select value={filterContactType} onValueChange={setFilterContactType}>
                <SelectTrigger className="w-[140px]" data-testid="filter-contact-type">
                  <SelectValue placeholder="Contact Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="client">Client</SelectItem>
                  <SelectItem value="partner">Partner</SelectItem>
                </SelectContent>
              </Select>
              <Select value={filterDirection} onValueChange={setFilterDirection}>
                <SelectTrigger className="w-[140px]" data-testid="filter-direction">
                  <SelectValue placeholder="Direction" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Directions</SelectItem>
                  <SelectItem value="inbound">Inbound</SelectItem>
                  <SelectItem value="outbound">Outbound</SelectItem>
                </SelectContent>
              </Select>
              <Select value={sortDirection} onValueChange={(val) => setSortDirection(val as "asc" | "desc")}>
                <SelectTrigger className="w-[150px]" data-testid="select-sort-order">
                  <ArrowUpDown className="w-4 h-4 mr-1 shrink-0" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="asc">Oldest First</SelectItem>
                  <SelectItem value="desc">Newest First</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {logsLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : !sortedCallLogs.length ? (
            <div className="text-center py-12">
              <Phone className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">No call logs found</p>
              <Button className="mt-3" onClick={openAdd} data-testid="button-log-first-call">
                <Plus className="w-4 h-4 mr-2" />
                Log First Call
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Direction</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Spoke To</TableHead>
                    <TableHead>Nature</TableHead>
                    <TableHead>Outcome</TableHead>
                    <TableHead>Rec.</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedCallLogs.map(log => (
                    <TableRow
                      key={log.id}
                      className="cursor-pointer"
                      onClick={() => setDetailId(log.id)}
                      data-testid={`row-call-log-${log.id}`}
                    >
                      <TableCell className="text-sm whitespace-nowrap" data-testid={`text-call-date-${log.id}`}>
                        {log.callDate}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={log.callDirection === "inbound" ? "default" : "secondary"}
                          data-testid={`badge-direction-${log.id}`}
                        >
                          {log.callDirection === "inbound" ? (
                            <PhoneIncoming className="w-3 h-3 mr-1" />
                          ) : (
                            <PhoneOutgoing className="w-3 h-3 mr-1" />
                          )}
                          {log.callDirection}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" data-testid={`badge-contact-type-${log.id}`}>
                          {log.contactType}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm" data-testid={`text-contact-name-${log.id}`}>
                        {log.contactType === "client" ? log.accountName : log.partnerName}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{log.spokeTo}</TableCell>
                      <TableCell>
                        {log.callNature && (
                          <Badge variant="outline" className="text-xs">{natureLabel(log.callNature)}</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground max-w-[150px] truncate">
                        {log.callOutcome}
                      </TableCell>
                      <TableCell>
                        {log.recordings?.length > 0 && (
                          <Badge variant="secondary" className="text-xs">
                            <FileAudio className="w-3 h-3 mr-1" />
                            {log.recordings.length}
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {showLogForm && (
        <CallLogFormDialog
          callLog={editTarget}
          onClose={() => { setShowLogForm(false); setEditTarget(null); }}
        />
      )}

      {detailId && (
        <CallLogDetailDialog
          logId={detailId}
          onClose={() => setDetailId(null)}
          onEdit={openEdit}
          onDelete={(log) => { setDetailId(null); setDeleteTarget(log); }}
        />
      )}

      <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete call log?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this call log and all attached recordings.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete-call">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
              data-testid="button-confirm-delete-call"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function CallLogFormDialog({ callLog, onClose }: {
  callLog: CallLogEnriched | null;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const isEdit = !!callLog;

  const { data: accounts } = useQuery<CleaningAccount[]>({ queryKey: ["/api/cleaning-accounts"] });
  const { data: partners } = useQuery<Partner[]>({ queryKey: ["/api/partners"] });

  const today = new Date().toISOString().slice(0, 10);

  const [form, setForm] = useState({
    contactType: callLog?.contactType || "client",
    accountId: callLog?.accountId ? String(callLog.accountId) : "",
    partnerId: callLog?.partnerId ? String(callLog.partnerId) : "",
    callDirection: callLog?.callDirection || "outbound",
    callDate: callLog?.callDate || today,
    contactName: callLog?.contactName || "",
    spokeTo: callLog?.spokeTo || "",
    callNature: callLog?.callNature || "",
    callNotes: callLog?.callNotes || "",
    callOutcome: callLog?.callOutcome || "",
  });

  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);

  const { data: existingDetail } = useQuery<CallLogEnriched>({
    queryKey: ["/api/ops/call-logs", callLog?.id],
    enabled: isEdit && !!callLog?.id,
  });
  const existingRecordings = existingDetail?.recordings || [];

  const update = (field: string, value: string) => setForm(p => ({ ...p, [field]: value }));

  const addFiles = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "audio/*,.mp3,.m4a,.wav";
    input.multiple = true;
    input.onchange = (e) => {
      const files = Array.from((e.target as HTMLInputElement).files || []);
      if (files.length) setStagedFiles(prev => [...prev, ...files]);
    };
    input.click();
  };

  const removeStaged = (idx: number) => setStagedFiles(prev => prev.filter((_, i) => i !== idx));

  const uploadFilesToLog = async (logId: number) => {
    for (const file of stagedFiles) {
      const formData = new FormData();
      formData.append("file", file);
      await fetch(`/api/ops/call-logs/${logId}/recordings`, {
        method: "POST",
        body: formData,
        credentials: "include",
      });
    }
  };

  const deleteRecMutation = useMutation({
    mutationFn: async (recId: number) => {
      await apiRequest("DELETE", `/api/ops/call-logs/${callLog!.id}/recordings/${recId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ops/call-logs", callLog?.id] });
      toast({ title: "Recording deleted" });
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (data: typeof form) => {
      const payload = {
        contactType: data.contactType,
        callDirection: data.callDirection,
        callDate: data.callDate,
        contactName: data.contactName,
        spokeTo: data.spokeTo,
        callNature: data.callNature || null,
        callNotes: data.callNotes,
        callOutcome: data.callOutcome,
        accountId: data.contactType === "client" && data.accountId ? parseInt(data.accountId) : null,
        partnerId: data.contactType === "partner" && data.partnerId ? parseInt(data.partnerId) : null,
      };

      let savedId: number;
      if (isEdit) {
        await apiRequest("PATCH", `/api/ops/call-logs/${callLog!.id}`, payload);
        savedId = callLog!.id;
      } else {
        const res = await apiRequest("POST", "/api/ops/call-logs", payload);
        const created = await res.json();
        savedId = created.id;
      }
      if (stagedFiles.length > 0) {
        setUploading(true);
        await uploadFilesToLog(savedId);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ops/call-logs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/ops/call-stats"] });
      toast({ title: isEdit ? "Call log updated" : "Call logged" });
      onClose();
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.callDate) return;
    saveMutation.mutate(form);
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit Call Log" : "Log a Call"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Contact Type</Label>
              <div className="flex gap-2 mt-1">
                <Button
                  type="button"
                  variant={form.contactType === "client" ? "default" : "outline"}
                  className="flex-1 toggle-elevate"
                  onClick={() => update("contactType", "client")}
                  data-testid="button-contact-type-client"
                >
                  <Building2 className="w-4 h-4 mr-1" />
                  Client
                </Button>
                <Button
                  type="button"
                  variant={form.contactType === "partner" ? "default" : "outline"}
                  className="flex-1 toggle-elevate"
                  onClick={() => update("contactType", "partner")}
                  data-testid="button-contact-type-partner"
                >
                  <Users className="w-4 h-4 mr-1" />
                  Partner
                </Button>
              </div>
            </div>
            <div>
              <Label>Call Direction</Label>
              <div className="flex gap-2 mt-1">
                <Button
                  type="button"
                  variant={form.callDirection === "inbound" ? "default" : "outline"}
                  className="flex-1 toggle-elevate"
                  onClick={() => update("callDirection", "inbound")}
                  data-testid="button-direction-inbound"
                >
                  <PhoneIncoming className="w-4 h-4 mr-1" />
                  Inbound
                </Button>
                <Button
                  type="button"
                  variant={form.callDirection === "outbound" ? "default" : "outline"}
                  className="flex-1 toggle-elevate"
                  onClick={() => update("callDirection", "outbound")}
                  data-testid="button-direction-outbound"
                >
                  <PhoneOutgoing className="w-4 h-4 mr-1" />
                  Outbound
                </Button>
              </div>
            </div>
          </div>

          <div>
            <Label>{form.contactType === "client" ? "Account" : "Partner"}</Label>
            {form.contactType === "client" ? (
              <Select value={form.accountId} onValueChange={v => update("accountId", v)}>
                <SelectTrigger data-testid="select-account">
                  <SelectValue placeholder="Select account..." />
                </SelectTrigger>
                <SelectContent>
                  {(accounts || []).map(a => (
                    <SelectItem key={a.id} value={String(a.id)}>{a.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Select value={form.partnerId} onValueChange={v => update("partnerId", v)}>
                <SelectTrigger data-testid="select-partner">
                  <SelectValue placeholder="Select partner..." />
                </SelectTrigger>
                <SelectContent>
                  {(partners || []).map(p => (
                    <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Call Date</Label>
              <Input
                type="date"
                value={form.callDate}
                onChange={e => update("callDate", e.target.value)}
                required
                data-testid="input-call-date"
              />
            </div>
            <div>
              <Label>Call Nature</Label>
              <Select value={form.callNature} onValueChange={v => update("callNature", v)}>
                <SelectTrigger data-testid="select-call-nature">
                  <SelectValue placeholder="Select nature..." />
                </SelectTrigger>
                <SelectContent>
                  {CALL_NATURES.map(n => (
                    <SelectItem key={n.value} value={n.value}>{n.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Contact Name</Label>
              <Input
                value={form.contactName}
                onChange={e => update("contactName", e.target.value)}
                placeholder="Person's name"
                data-testid="input-contact-name"
              />
            </div>
            <div>
              <Label>Spoke To</Label>
              <Input
                value={form.spokeTo}
                onChange={e => update("spokeTo", e.target.value)}
                placeholder="Who you spoke to"
                data-testid="input-spoke-to"
              />
            </div>
          </div>

          <div>
            <Label>Call Notes</Label>
            <Textarea
              value={form.callNotes}
              onChange={e => update("callNotes", e.target.value)}
              rows={3}
              data-testid="input-call-notes"
            />
          </div>

          <div>
            <Label>Call Outcome</Label>
            <Input
              value={form.callOutcome}
              onChange={e => update("callOutcome", e.target.value)}
              placeholder="Result of the call"
              data-testid="input-call-outcome"
            />
          </div>

          <div className="border-t pt-4">
            <div className="flex items-center justify-between gap-2 mb-2">
              <Label className="flex items-center gap-1.5">
                <FileAudio className="w-4 h-4 text-muted-foreground" />
                Call Recordings
              </Label>
              <Button type="button" variant="outline" size="sm" onClick={addFiles} data-testid="button-add-recording">
                <Upload className="w-3 h-3 mr-1" /> Attach Audio
              </Button>
            </div>
            {isEdit && existingRecordings.length > 0 && (
              <div className="space-y-1 mb-2">
                {existingRecordings.map(rec => (
                  <div key={rec.id} className="flex items-center justify-between text-sm bg-muted/50 rounded px-3 py-1.5" data-testid={`existing-recording-${rec.id}`}>
                    <span className="flex items-center gap-2 truncate">
                      <FileAudio className="w-3.5 h-3.5 text-primary shrink-0" />
                      {rec.originalName}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <a href={`/api/ops/call-logs/${callLog!.id}/recordings/${rec.id}/download`} target="_blank" rel="noreferrer">
                        <Button type="button" variant="ghost" size="icon" data-testid={`button-download-rec-${rec.id}`}>
                          <Download className="w-3 h-3" />
                        </Button>
                      </a>
                      <Button type="button" variant="ghost" size="icon" className="text-destructive" onClick={() => deleteRecMutation.mutate(rec.id)} data-testid={`button-delete-rec-${rec.id}`}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {stagedFiles.length > 0 && (
              <div className="space-y-1">
                {stagedFiles.map((f, i) => (
                  <div key={i} className="flex items-center justify-between text-sm bg-primary/5 border border-primary/20 rounded px-3 py-1.5" data-testid={`staged-file-${i}`}>
                    <span className="flex items-center gap-2 truncate">
                      <FileAudio className="w-3.5 h-3.5 text-primary shrink-0" />
                      {f.name}
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">New</Badge>
                    </span>
                    <Button type="button" variant="ghost" size="icon" onClick={() => removeStaged(i)} data-testid={`button-remove-staged-${i}`}>
                      <X className="w-3 h-3" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
            {existingRecordings.length === 0 && stagedFiles.length === 0 && (
              <p className="text-xs text-muted-foreground">No recordings attached.</p>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose} data-testid="button-cancel-call-form">Cancel</Button>
            <Button type="submit" disabled={saveMutation.isPending || uploading || !form.callDate} data-testid="button-save-call">
              {uploading ? "Uploading..." : saveMutation.isPending ? "Saving..." : isEdit ? "Update" : "Log Call"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CallLogDetailDialog({ logId, onClose, onEdit, onDelete }: {
  logId: number;
  onClose: () => void;
  onEdit: (log: CallLogEnriched) => void;
  onDelete: (log: CallLogEnriched) => void;
}) {
  const { toast } = useToast();
  const { data: log, isLoading } = useQuery<CallLogEnriched>({
    queryKey: ["/api/ops/call-logs", logId],
    refetchInterval: (query) => {
      const data = query.state.data as CallLogEnriched | undefined;
      return data?.aiProcessing ? 3000 : false;
    },
  });

  const deleteRecMutation = useMutation({
    mutationFn: async (recId: number) => {
      await apiRequest("DELETE", `/api/ops/call-logs/${logId}/recordings/${recId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ops/call-logs", logId] });
      toast({ title: "Recording deleted" });
    },
  });

  const retranscribeMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", `/api/ops/call-logs/${logId}/retranscribe`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ops/call-logs", logId] });
      toast({ title: "Re-transcription started" });
    },
  });

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        {isLoading || !log ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center justify-between gap-2 flex-wrap">
                <span className="flex items-center gap-2">
                  <Phone className="w-5 h-5 text-primary" />
                  Call Details
                </span>
                <div className="flex items-center gap-1">
                  <Button variant="outline" size="sm" onClick={() => onEdit(log)} data-testid="button-edit-call">
                    <Pencil className="w-3.5 h-3.5 mr-1" />
                    Edit
                  </Button>
                  <Button variant="destructive" size="sm" onClick={() => onDelete(log)} data-testid="button-delete-call">
                    <Trash2 className="w-3.5 h-3.5 mr-1" />
                    Delete
                  </Button>
                </div>
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">Date</p>
                  <p className="text-sm font-medium" data-testid="detail-call-date">{log.callDate}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">Direction</p>
                  <Badge variant={log.callDirection === "inbound" ? "default" : "secondary"} data-testid="detail-direction">
                    {log.callDirection === "inbound" ? (
                      <PhoneIncoming className="w-3 h-3 mr-1" />
                    ) : (
                      <PhoneOutgoing className="w-3 h-3 mr-1" />
                    )}
                    {log.callDirection}
                  </Badge>
                </div>
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">Contact Type</p>
                  <Badge variant="outline" data-testid="detail-contact-type">{log.contactType}</Badge>
                </div>
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">{log.contactType === "client" ? "Account" : "Partner"}</p>
                  <p className="text-sm font-medium" data-testid="detail-contact-name">
                    {log.contactType === "client" ? log.accountName : log.partnerName}
                  </p>
                </div>
                {log.contactName && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">Contact Name</p>
                    <p className="text-sm">{log.contactName}</p>
                  </div>
                )}
                {log.spokeTo && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">Spoke To</p>
                    <p className="text-sm">{log.spokeTo}</p>
                  </div>
                )}
                {log.callNature && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">Nature</p>
                    <Badge variant="outline">{natureLabel(log.callNature)}</Badge>
                  </div>
                )}
                {log.callOutcome && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">Outcome</p>
                    <p className="text-sm">{log.callOutcome}</p>
                  </div>
                )}
              </div>

              {log.callNotes && (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">Notes</p>
                  <p className="text-sm whitespace-pre-wrap bg-muted/30 rounded p-3">{log.callNotes}</p>
                </div>
              )}

              {log.createdByName && (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">Logged By</p>
                  <p className="text-sm">{log.createdByName}</p>
                </div>
              )}

              {(log.aiProcessing || log.aiNotes || log.aiNextSteps) && (
                <div className="border-t pt-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      AI Analysis
                    </p>
                    {log.recordings?.length > 0 && !log.aiProcessing && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => retranscribeMutation.mutate()}
                        disabled={retranscribeMutation.isPending}
                        data-testid="button-retranscribe"
                      >
                        <RefreshCw className="w-3.5 h-3.5 mr-1" />
                        Re-analyze
                      </Button>
                    )}
                  </div>
                  {log.aiProcessing ? (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground bg-muted/30 rounded p-3" data-testid="ai-processing-indicator">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Transcribing and analyzing recording...
                    </div>
                  ) : (
                    <>
                      {log.aiNotes && (
                        <div className="space-y-1">
                          <p className="text-xs text-muted-foreground flex items-center gap-1">
                            <ClipboardList className="w-3 h-3" /> Key Points
                          </p>
                          <p className="text-sm whitespace-pre-wrap bg-muted/30 rounded p-3" data-testid="ai-notes">{log.aiNotes}</p>
                        </div>
                      )}
                      {log.aiNextSteps && (
                        <div className="space-y-1">
                          <p className="text-xs text-muted-foreground flex items-center gap-1">
                            <ArrowRight className="w-3 h-3" /> Next Steps
                          </p>
                          <p className="text-sm whitespace-pre-wrap bg-muted/30 rounded p-3" data-testid="ai-next-steps">{log.aiNextSteps}</p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              <div className="border-t pt-3">
                <p className="text-sm font-medium mb-2 flex items-center gap-1.5">
                  <FileAudio className="w-4 h-4 text-muted-foreground" />
                  Recordings ({log.recordings?.length || 0})
                </p>
                {log.recordings?.length > 0 ? (
                  <div className="space-y-2">
                    {log.recordings.map(rec => (
                      <div key={rec.id} className="space-y-1 bg-muted/30 rounded p-3" data-testid={`detail-recording-${rec.id}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm flex items-center gap-2 truncate">
                            <FileAudio className="w-3.5 h-3.5 text-primary shrink-0" />
                            {rec.originalName}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <a href={`/api/ops/call-logs/${logId}/recordings/${rec.id}/download`} target="_blank" rel="noreferrer">
                              <Button type="button" variant="ghost" size="icon" data-testid={`button-detail-download-rec-${rec.id}`}>
                                <Download className="w-3.5 h-3.5" />
                              </Button>
                            </a>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="text-destructive"
                              onClick={() => deleteRecMutation.mutate(rec.id)}
                              data-testid={`button-detail-delete-rec-${rec.id}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </div>
                        <audio
                          controls
                          preload="metadata"
                          className="w-full h-8"
                          src={`/api/ops/call-logs/${logId}/recordings/${rec.id}/download`}
                          data-testid={`audio-recording-${rec.id}`}
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">No recordings attached.</p>
                )}
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
