import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  PhoneCall, Plus, Pencil, Trash2, Download, Upload, FileAudio, X,
  Calendar, Building2, MapPin, User, Trophy, DollarSign, Clock,
  Sparkles, RefreshCw, Loader2, ClipboardList, ArrowRight,
} from "lucide-react";
import type { SalesFollowUpCall, SalesFollowUpRecording, Walkthrough } from "@shared/schema";

type EnrichedCall = SalesFollowUpCall & {
  recordings: SalesFollowUpRecording[];
  walkthroughFacilityName: string | null;
  walkthroughFacilityAddress: string | null;
  walkthroughStatus: string | null;
  createdByName: string | null;
};

type MeetingHistoryData = {
  meetings: Array<{
    id: number;
    facilityName: string;
    facilityAddress: string;
    meetingDate: string;
    pocName: string | null;
    pocTitle: string | null;
    status: string;
    mileageDistance: number | null;
    mileagePay: number | null;
  }>;
  stats: {
    totalMeetings: number;
    meetingsThisMonth: number;
    totalMileagePay: number;
    winRate: string;
  };
};

type FollowUpStats = {
  totalCalls: number;
  callsThisWeek: number;
  callsThisMonth: number;
  pendingFollowUps: number;
};

const OUTCOME_OPTIONS = [
  { value: "callback", label: "Callback" },
  { value: "interested", label: "Interested" },
  { value: "not_interested", label: "Not Interested" },
  { value: "voicemail", label: "Voicemail" },
  { value: "no_answer", label: "No Answer" },
  { value: "scheduled", label: "Scheduled" },
  { value: "other", label: "Other" },
];

const OUTCOME_COLORS: Record<string, string> = {
  callback: "bg-blue-500",
  interested: "bg-green-500",
  not_interested: "bg-red-500",
  voicemail: "bg-yellow-500",
  no_answer: "bg-gray-500",
  scheduled: "bg-purple-500",
  other: "bg-gray-400",
};

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  draft: { label: "Draft", color: "bg-gray-500" },
  proposal_generated: { label: "Proposal Generated", color: "bg-blue-500" },
  sent: { label: "Sent", color: "bg-yellow-500" },
  won: { label: "Won", color: "bg-green-500" },
  lost: { label: "Lost", color: "bg-red-500" },
};

function formatCurrency(val: number | null | undefined): string {
  if (val == null) return "$0.00";
  return `$${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function SalesFollowUpPage() {
  const [activeTab, setActiveTab] = useState("follow-ups");

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <PhoneCall className="w-6 h-6 text-primary" />
        <h1 className="text-2xl font-bold" data-testid="text-follow-up-title">Follow-Up Log</h1>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList data-testid="tabs-follow-up">
          <TabsTrigger value="follow-ups" data-testid="tab-follow-ups">Follow-Up Calls</TabsTrigger>
          <TabsTrigger value="meetings" data-testid="tab-meetings">Meeting History</TabsTrigger>
        </TabsList>

        <TabsContent value="follow-ups" className="space-y-6 mt-4">
          <FollowUpCallsTab />
        </TabsContent>

        <TabsContent value="meetings" className="space-y-6 mt-4">
          <MeetingHistoryTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function FollowUpCallsTab() {
  const { toast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [editTarget, setEditTarget] = useState<EnrichedCall | null>(null);
  const [detailCall, setDetailCall] = useState<EnrichedCall | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EnrichedCall | null>(null);

  const { data: stats, isLoading: statsLoading } = useQuery<FollowUpStats>({
    queryKey: ["/api/sales/follow-up-stats"],
  });

  const { data: calls, isLoading: callsLoading } = useQuery<EnrichedCall[]>({
    queryKey: ["/api/sales/follow-up-calls"],
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/sales/follow-up-calls/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/follow-up-calls"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sales/follow-up-stats"] });
      toast({ title: "Call deleted" });
      setDeleteTarget(null);
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const openAdd = () => {
    setEditTarget(null);
    setShowForm(true);
  };

  const openEdit = (call: EnrichedCall) => {
    setEditTarget(call);
    setDetailCall(null);
    setShowForm(true);
  };

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {statsLoading ? (
          [1, 2, 3, 4].map(i => <Skeleton key={i} className="h-24" />)
        ) : (
          <>
            <Card data-testid="stat-total-calls">
              <CardContent className="pt-4 pb-4">
                <p className="text-sm text-muted-foreground">Total Calls</p>
                <p className="text-2xl font-bold">{stats?.totalCalls || 0}</p>
              </CardContent>
            </Card>
            <Card data-testid="stat-calls-this-week">
              <CardContent className="pt-4 pb-4">
                <p className="text-sm text-muted-foreground">This Week</p>
                <p className="text-2xl font-bold">{stats?.callsThisWeek || 0}</p>
              </CardContent>
            </Card>
            <Card data-testid="stat-calls-this-month">
              <CardContent className="pt-4 pb-4">
                <p className="text-sm text-muted-foreground">This Month</p>
                <p className="text-2xl font-bold">{stats?.callsThisMonth || 0}</p>
              </CardContent>
            </Card>
            <Card data-testid="stat-pending-followups">
              <CardContent className="pt-4 pb-4">
                <p className="text-sm text-muted-foreground">Pending Follow-Ups</p>
                <p className="text-2xl font-bold">{stats?.pendingFollowUps || 0}</p>
              </CardContent>
            </Card>
          </>
        )}
      </div>

      <div className="flex justify-end">
        <Button onClick={openAdd} data-testid="button-add-call">
          <Plus className="w-4 h-4 mr-2" />
          Add Call
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {callsLoading ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : !calls || calls.length === 0 ? (
            <div className="py-12 text-center">
              <PhoneCall className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">No Follow-Up Calls</h3>
              <p className="text-muted-foreground mb-4">Start logging your follow-up calls.</p>
              <Button onClick={openAdd} data-testid="button-empty-add-call">
                <Plus className="w-4 h-4 mr-2" /> Add Call
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table data-testid="table-follow-up-calls">
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Proposal</TableHead>
                    <TableHead>Called Person</TableHead>
                    <TableHead>Spoke To</TableHead>
                    <TableHead>Outcome</TableHead>
                    <TableHead>Recordings</TableHead>
                    <TableHead>Follow-Up</TableHead>
                    <TableHead className="w-[80px]">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {calls.map(call => (
                    <TableRow
                      key={call.id}
                      className="cursor-pointer"
                      onClick={() => setDetailCall(call)}
                      data-testid={`row-call-${call.id}`}
                    >
                      <TableCell data-testid={`text-call-date-${call.id}`}>{call.callDate}</TableCell>
                      <TableCell data-testid={`text-call-proposal-${call.id}`}>
                        {call.walkthroughFacilityName || "-"}
                      </TableCell>
                      <TableCell data-testid={`text-called-person-${call.id}`}>
                        {call.calledPersonName || "-"}
                      </TableCell>
                      <TableCell>{call.spokeTo || "-"}</TableCell>
                      <TableCell>
                        {call.callOutcome ? (
                          <Badge className={`${OUTCOME_COLORS[call.callOutcome] || "bg-gray-400"} text-white`} data-testid={`badge-outcome-${call.id}`}>
                            {OUTCOME_OPTIONS.find(o => o.value === call.callOutcome)?.label || call.callOutcome}
                          </Badge>
                        ) : "-"}
                      </TableCell>
                      <TableCell>
                        {call.recordings.length > 0 ? (
                          <Badge variant="secondary" data-testid={`badge-recordings-${call.id}`}>
                            <FileAudio className="w-3 h-3 mr-1" />
                            {call.recordings.length}
                          </Badge>
                        ) : "-"}
                      </TableCell>
                      <TableCell>
                        {call.followUpNeeded ? (
                          <Badge variant="destructive" data-testid={`badge-followup-${call.id}`}>
                            {call.nextFollowUpDate || "Needed"}
                          </Badge>
                        ) : "-"}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={e => { e.stopPropagation(); openEdit(call); }}
                            data-testid={`button-edit-call-${call.id}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={e => { e.stopPropagation(); setDeleteTarget(call); }}
                            data-testid={`button-delete-call-${call.id}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {showForm && (
        <CallFormDialog
          call={editTarget}
          onClose={() => { setShowForm(false); setEditTarget(null); }}
        />
      )}

      {detailCall && (
        <CallDetailDialog
          call={detailCall}
          onClose={() => setDetailCall(null)}
          onEdit={() => openEdit(detailCall)}
          onDelete={() => { setDetailCall(null); setDeleteTarget(detailCall); }}
        />
      )}

      <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Call?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this follow-up call and all attached recordings.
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
    </>
  );
}

function CallFormDialog({ call, onClose }: {
  call: EnrichedCall | null;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const isEdit = !!call;

  const { data: walkthroughs } = useQuery<Walkthrough[]>({
    queryKey: ["/api/sales/walkthroughs"],
  });

  const [form, setForm] = useState({
    walkthroughId: call?.walkthroughId?.toString() || "",
    calledPersonName: call?.calledPersonName || "",
    spokeTo: call?.spokeTo || "",
    callDate: call?.callDate || new Date().toISOString().slice(0, 10),
    callOutcome: call?.callOutcome || "",
    callNotes: call?.callNotes || "",
    followUpNeeded: call?.followUpNeeded || false,
    nextFollowUpDate: call?.nextFollowUpDate || "",
  });

  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);

  const update = (field: string, value: string | boolean) => setForm(p => ({ ...p, [field]: value }));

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

  const uploadFilesToCall = async (callId: number) => {
    for (const file of stagedFiles) {
      const formData = new FormData();
      formData.append("file", file);
      await fetch(`/api/sales/follow-up-calls/${callId}/recordings`, {
        method: "POST",
        body: formData,
        credentials: "include",
      });
    }
  };

  const deleteRecMutation = useMutation({
    mutationFn: async (recId: number) => {
      await apiRequest("DELETE", `/api/sales/follow-up-calls/${call!.id}/recordings/${recId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/follow-up-calls"] });
      toast({ title: "Recording deleted" });
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (data: typeof form) => {
      const body = {
        ...data,
        walkthroughId: data.walkthroughId ? Number(data.walkthroughId) : null,
        followUpNeeded: data.followUpNeeded,
        nextFollowUpDate: data.followUpNeeded ? data.nextFollowUpDate || null : null,
      };
      let savedId: number;
      if (isEdit) {
        await apiRequest("PATCH", `/api/sales/follow-up-calls/${call!.id}`, body);
        savedId = call!.id;
      } else {
        const res = await apiRequest("POST", "/api/sales/follow-up-calls", body);
        const created = await res.json();
        savedId = created.id;
      }
      if (stagedFiles.length > 0) {
        setUploading(true);
        await uploadFilesToCall(savedId);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/follow-up-calls"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sales/follow-up-stats"] });
      toast({ title: isEdit ? "Call updated" : "Call logged" });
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
          <DialogTitle>{isEdit ? "Edit Call" : "Log Follow-Up Call"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label>Linked Proposal</Label>
            <Select value={form.walkthroughId} onValueChange={v => update("walkthroughId", v)}>
              <SelectTrigger data-testid="select-walkthrough">
                <SelectValue placeholder="Select a proposal (optional)" />
              </SelectTrigger>
              <SelectContent>
                {walkthroughs?.map(w => (
                  <SelectItem key={w.id} value={w.id.toString()} data-testid={`option-walkthrough-${w.id}`}>
                    {w.facilityName}{w.meetingDate ? ` - ${w.meetingDate}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Called Person Name</Label>
              <Input
                value={form.calledPersonName}
                onChange={e => update("calledPersonName", e.target.value)}
                data-testid="input-called-person"
              />
            </div>
            <div>
              <Label>Spoke To</Label>
              <Input
                value={form.spokeTo}
                onChange={e => update("spokeTo", e.target.value)}
                data-testid="input-spoke-to"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Call Date *</Label>
              <Input
                type="date"
                value={form.callDate}
                onChange={e => update("callDate", e.target.value)}
                required
                data-testid="input-call-date"
              />
            </div>
            <div>
              <Label>Call Outcome</Label>
              <Select value={form.callOutcome} onValueChange={v => update("callOutcome", v)}>
                <SelectTrigger data-testid="select-call-outcome">
                  <SelectValue placeholder="Select outcome" />
                </SelectTrigger>
                <SelectContent>
                  {OUTCOME_OPTIONS.map(o => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label>Notes</Label>
            <Textarea
              value={form.callNotes}
              onChange={e => update("callNotes", e.target.value)}
              rows={3}
              data-testid="input-call-notes"
            />
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="followUpNeeded"
              checked={form.followUpNeeded}
              onCheckedChange={(checked) => update("followUpNeeded", !!checked)}
              data-testid="checkbox-followup-needed"
            />
            <Label htmlFor="followUpNeeded" className="cursor-pointer">Follow-up needed</Label>
          </div>

          {form.followUpNeeded && (
            <div>
              <Label>Next Follow-Up Date</Label>
              <Input
                type="date"
                value={form.nextFollowUpDate}
                onChange={e => update("nextFollowUpDate", e.target.value)}
                data-testid="input-next-followup-date"
              />
            </div>
          )}

          <div className="border-t pt-4">
            <div className="flex items-center justify-between mb-2">
              <Label className="flex items-center gap-1.5">
                <FileAudio className="w-4 h-4 text-muted-foreground" />
                Call Recordings
              </Label>
              <Button type="button" variant="outline" size="sm" onClick={addFiles} data-testid="button-add-recording">
                <Upload className="w-3 h-3 mr-1" /> Attach MP3
              </Button>
            </div>
            {isEdit && call.recordings.length > 0 && (
              <div className="space-y-1 mb-2">
                {call.recordings.map(rec => (
                  <div key={rec.id} className="flex items-center justify-between text-sm bg-muted/50 rounded px-3 py-1.5" data-testid={`existing-recording-${rec.id}`}>
                    <span className="flex items-center gap-2 truncate">
                      <FileAudio className="w-3.5 h-3.5 text-primary shrink-0" />
                      {rec.originalName}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <a href={`/api/sales/follow-up-calls/${call.id}/recordings/${rec.id}/download`} target="_blank" rel="noreferrer">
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
            {(!isEdit || call.recordings.length === 0) && stagedFiles.length === 0 && (
              <p className="text-xs text-muted-foreground">No recordings attached.</p>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose} data-testid="button-cancel-call">Cancel</Button>
            <Button
              type="submit"
              disabled={saveMutation.isPending || uploading || !form.callDate}
              data-testid="button-save-call"
            >
              {uploading ? "Uploading..." : saveMutation.isPending ? "Saving..." : isEdit ? "Update Call" : "Log Call"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CallDetailDialog({ call, onClose, onEdit, onDelete }: {
  call: EnrichedCall;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { toast } = useToast();

  const { data: liveCall } = useQuery<EnrichedCall>({
    queryKey: ["/api/sales/follow-up-calls", call.id],
    initialData: call,
    refetchInterval: (query) => {
      const data = query.state.data as EnrichedCall | undefined;
      return data?.aiProcessing ? 3000 : false;
    },
  });
  const c = liveCall || call;

  const deleteRecMutation = useMutation({
    mutationFn: async ({ callId, recId }: { callId: number; recId: number }) => {
      await apiRequest("DELETE", `/api/sales/follow-up-calls/${callId}/recordings/${recId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/follow-up-calls"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sales/follow-up-calls", call.id] });
      toast({ title: "Recording deleted" });
    },
  });

  const retranscribeMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", `/api/sales/follow-up-calls/${call.id}/retranscribe`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/follow-up-calls"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sales/follow-up-calls", call.id] });
      toast({ title: "Re-transcription started" });
    },
  });

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PhoneCall className="w-5 h-5 text-primary" />
            Call Details
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <p className="text-xs text-muted-foreground">Date</p>
              <p className="text-sm font-medium" data-testid="detail-call-date">{call.callDate}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Linked Proposal</p>
              <p className="text-sm font-medium" data-testid="detail-proposal">{call.walkthroughFacilityName || "None"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Called Person</p>
              <p className="text-sm font-medium" data-testid="detail-called-person">{call.calledPersonName || "-"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Spoke To</p>
              <p className="text-sm font-medium" data-testid="detail-spoke-to">{call.spokeTo || "-"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Outcome</p>
              {call.callOutcome ? (
                <Badge className={`${OUTCOME_COLORS[call.callOutcome] || "bg-gray-400"} text-white`} data-testid="detail-outcome">
                  {OUTCOME_OPTIONS.find(o => o.value === call.callOutcome)?.label || call.callOutcome}
                </Badge>
              ) : <p className="text-sm">-</p>}
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Follow-Up</p>
              {call.followUpNeeded ? (
                <Badge variant="destructive" data-testid="detail-followup">
                  {call.nextFollowUpDate || "Needed"}
                </Badge>
              ) : <p className="text-sm">Not needed</p>}
            </div>
          </div>

          {call.callNotes && (
            <div>
              <p className="text-xs text-muted-foreground mb-1">Notes</p>
              <p className="text-sm whitespace-pre-wrap bg-muted/30 rounded p-3" data-testid="detail-notes">{call.callNotes}</p>
            </div>
          )}

          {(c.aiProcessing || c.aiNotes || c.aiNextSteps) && (
            <div className="border-t pt-3 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  AI Analysis
                </p>
                {c.recordings?.length > 0 && !c.aiProcessing && (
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
              {c.aiProcessing ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground bg-muted/30 rounded p-3" data-testid="ai-processing-indicator">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Transcribing and analyzing recording...
                </div>
              ) : (
                <>
                  {c.aiNotes && (
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground flex items-center gap-1">
                        <ClipboardList className="w-3 h-3" /> Key Points
                      </p>
                      <p className="text-sm whitespace-pre-wrap bg-muted/30 rounded p-3" data-testid="ai-notes">{c.aiNotes}</p>
                    </div>
                  )}
                  {c.aiNextSteps && (
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground flex items-center gap-1">
                        <ArrowRight className="w-3 h-3" /> Next Steps
                      </p>
                      <p className="text-sm whitespace-pre-wrap bg-muted/30 rounded p-3" data-testid="ai-next-steps">{c.aiNextSteps}</p>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {call.recordings.length > 0 && (
            <div>
              <p className="text-xs text-muted-foreground mb-2">Recordings ({call.recordings.length})</p>
              <div className="space-y-2">
                {call.recordings.map(rec => (
                  <div key={rec.id} className="bg-muted/30 rounded p-3" data-testid={`detail-recording-${rec.id}`}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium flex items-center gap-2">
                        <FileAudio className="w-4 h-4 text-primary" />
                        {rec.originalName}
                      </span>
                      <div className="flex items-center gap-1">
                        <a href={`/api/sales/follow-up-calls/${call.id}/recordings/${rec.id}/download`} target="_blank" rel="noreferrer">
                          <Button variant="ghost" size="icon" data-testid={`button-detail-download-${rec.id}`}>
                            <Download className="w-4 h-4" />
                          </Button>
                        </a>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive"
                          onClick={() => deleteRecMutation.mutate({ callId: call.id, recId: rec.id })}
                          data-testid={`button-detail-delete-rec-${rec.id}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                    <audio
                      controls
                      className="w-full"
                      src={`/api/sales/follow-up-calls/${call.id}/recordings/${rec.id}/download`}
                      data-testid={`audio-player-${rec.id}`}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button variant="outline" onClick={onEdit} data-testid="button-detail-edit">
              <Pencil className="w-4 h-4 mr-2" /> Edit
            </Button>
            <Button variant="destructive" onClick={onDelete} data-testid="button-detail-delete">
              <Trash2 className="w-4 h-4 mr-2" /> Delete
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function MeetingHistoryTab() {
  const { data, isLoading } = useQuery<MeetingHistoryData>({
    queryKey: ["/api/sales/meeting-history"],
  });

  const meetings = data?.meetings || [];
  const stats = data?.stats;

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {isLoading ? (
          [1, 2, 3, 4].map(i => <Skeleton key={i} className="h-24" />)
        ) : (
          <>
            <Card data-testid="stat-total-meetings">
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center gap-2 mb-1">
                  <Calendar className="w-4 h-4 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">Total Meetings</p>
                </div>
                <p className="text-2xl font-bold">{stats?.totalMeetings || 0}</p>
              </CardContent>
            </Card>
            <Card data-testid="stat-meetings-this-month">
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center gap-2 mb-1">
                  <Clock className="w-4 h-4 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">This Month</p>
                </div>
                <p className="text-2xl font-bold">{stats?.meetingsThisMonth || 0}</p>
              </CardContent>
            </Card>
            <Card data-testid="stat-total-mileage-pay">
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center gap-2 mb-1">
                  <DollarSign className="w-4 h-4 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">Total Mileage Pay</p>
                </div>
                <p className="text-2xl font-bold">{formatCurrency(stats?.totalMileagePay)}</p>
              </CardContent>
            </Card>
            <Card data-testid="stat-win-rate">
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center gap-2 mb-1">
                  <Trophy className="w-4 h-4 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">Win Rate</p>
                </div>
                <p className="text-2xl font-bold">{stats?.winRate || "0"}%</p>
              </CardContent>
            </Card>
          </>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : meetings.length === 0 ? (
            <div className="py-12 text-center">
              <Building2 className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">No Meeting History</h3>
              <p className="text-muted-foreground">Meetings from your proposals will appear here.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table data-testid="table-meeting-history">
                <TableHeader>
                  <TableRow>
                    <TableHead>Facility</TableHead>
                    <TableHead>Address</TableHead>
                    <TableHead>Meeting Date</TableHead>
                    <TableHead>POC</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Distance</TableHead>
                    <TableHead>Mileage Pay</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {meetings.map(meeting => {
                    const s = STATUS_MAP[meeting.status] || STATUS_MAP.draft;
                    return (
                      <TableRow key={meeting.id} data-testid={`row-meeting-${meeting.id}`}>
                        <TableCell className="font-medium" data-testid={`text-meeting-facility-${meeting.id}`}>
                          {meeting.facilityName}
                        </TableCell>
                        <TableCell className="max-w-[200px] truncate" data-testid={`text-meeting-address-${meeting.id}`}>
                          {meeting.facilityAddress || "-"}
                        </TableCell>
                        <TableCell data-testid={`text-meeting-date-${meeting.id}`}>
                          {meeting.meetingDate ? new Date(meeting.meetingDate).toLocaleDateString() : "-"}
                        </TableCell>
                        <TableCell>{meeting.pocName || "-"}</TableCell>
                        <TableCell>
                          <Badge className={`${s.color} text-white`} data-testid={`badge-meeting-status-${meeting.id}`}>
                            {s.label}
                          </Badge>
                        </TableCell>
                        <TableCell data-testid={`text-meeting-distance-${meeting.id}`}>
                          {meeting.mileageDistance != null ? `${Number(meeting.mileageDistance).toFixed(1)} mi` : "-"}
                        </TableCell>
                        <TableCell data-testid={`text-meeting-mileage-${meeting.id}`}>
                          {meeting.mileagePay != null ? formatCurrency(Number(meeting.mileagePay)) : "-"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
