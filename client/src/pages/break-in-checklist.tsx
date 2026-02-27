import { useState, useCallback, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useToast } from "@/hooks/use-toast";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import {
  ClipboardList, Plus, ArrowLeft, ChevronRight, CheckCircle, XCircle, Clock,
  User, Building2, Users, Calendar, Filter, Search, Trash2, Star, Save, Check
} from "lucide-react";
import { BREAK_IN_CHECKLIST_SECTIONS } from "@shared/schema";
import type { BreakInSession, BreakInChecklistResponse, BreakInFeedback } from "@shared/schema";

type EnrichedSession = BreakInSession & { trainerName: string; partnerName: string; accountName: string };

export default function BreakInChecklistPage() {
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);

  if (selectedSessionId) {
    return <SessionDetailView sessionId={selectedSessionId} onBack={() => setSelectedSessionId(null)} />;
  }
  return <SessionListView onSelect={(id) => setSelectedSessionId(id)} />;
}

function SessionListView({ onSelect }: { onSelect: (id: number) => void }) {
  const { toast } = useToast();
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [searchText, setSearchText] = useState("");

  const { data: sessions = [], isLoading } = useQuery<EnrichedSession[]>({
    queryKey: ["/api/break-in-sessions", filters],
    queryFn: async () => {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });
      const res = await fetch(`/api/break-in-sessions?${params.toString()}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch sessions");
      return res.json();
    },
  });

  const deleteM = useMutation({
    mutationFn: async (id: number) => { await apiRequest("DELETE", `/api/break-in-sessions/${id}`); },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/break-in-sessions"] });
      toast({ title: "Session deleted" });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const filtered = sessions.filter((s) => {
    if (!searchText) return true;
    const q = searchText.toLowerCase();
    return s.trainerName.toLowerCase().includes(q) || s.partnerName.toLowerCase().includes(q) || s.accountName.toLowerCase().includes(q);
  });

  const statusIcon = (status: string) => {
    if (status === "Approved") return <CheckCircle className="w-4 h-4 text-green-500" />;
    if (status === "Completed") return <Check className="w-4 h-4 text-blue-500" />;
    if (status === "In Progress") return <Clock className="w-4 h-4 text-yellow-500" />;
    return <Clock className="w-4 h-4 text-muted-foreground" />;
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold" data-testid="text-page-title">Break-In Checklist</h1>
          <p className="text-muted-foreground">Partner training and break-in sessions</p>
        </div>
        <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
          <DialogTrigger asChild>
            <Button data-testid="button-new-session"><Plus className="w-4 h-4 mr-1" />New Session</Button>
          </DialogTrigger>
          <DialogContent>
            <CreateSessionForm onCreated={(id) => { setShowCreateDialog(false); onSelect(id); }} />
          </DialogContent>
        </Dialog>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2 top-2.5 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search by trainer, partner, or account..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            className="pl-8"
            data-testid="input-search-sessions"
          />
        </div>
        <Button variant="outline" size="sm" onClick={() => setShowFilters(!showFilters)} data-testid="button-toggle-filters">
          <Filter className="w-4 h-4 mr-1" />Filters
        </Button>
      </div>

      {showFilters && (
        <Card>
          <CardContent className="pt-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <Label className="text-xs">Status</Label>
                <Select value={filters.status || "all"} onValueChange={(v) => setFilters({ ...filters, status: v === "all" ? "" : v })}>
                  <SelectTrigger data-testid="select-filter-status"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="Draft">Draft</SelectItem>
                    <SelectItem value="In Progress">In Progress</SelectItem>
                    <SelectItem value="Completed">Completed</SelectItem>
                    <SelectItem value="Approved">Approved</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Result</Label>
                <Select value={filters.overallResult || "all"} onValueChange={(v) => setFilters({ ...filters, overallResult: v === "all" ? "" : v })}>
                  <SelectTrigger data-testid="select-filter-result"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="Pass">Pass</SelectItem>
                    <SelectItem value="Fail">Fail</SelectItem>
                    <SelectItem value="Needs Follow-Up">Needs Follow-Up</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Solo Approved</Label>
                <Select value={filters.approvedForSolo || "all"} onValueChange={(v) => setFilters({ ...filters, approvedForSolo: v === "all" ? "" : v })}>
                  <SelectTrigger data-testid="select-filter-solo"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="true">Yes</SelectItem>
                    <SelectItem value="false">No</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">From Date</Label>
                <Input type="date" value={filters.dateFrom || ""} onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })} data-testid="input-filter-from" />
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {isLoading ? (
        <div className="text-center py-8 text-muted-foreground">Loading sessions...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">No break-in sessions found</div>
      ) : (
        <div className="border rounded-md">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Trainer</TableHead>
                <TableHead>Partner</TableHead>
                <TableHead>Account</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Result</TableHead>
                <TableHead>Solo</TableHead>
                <TableHead className="w-12"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((s) => (
                <TableRow key={s.id} className="cursor-pointer" onClick={() => onSelect(s.id)} data-testid={`row-session-${s.id}`}>
                  <TableCell className="font-medium">{s.dateStarted}</TableCell>
                  <TableCell>{s.trainerName}</TableCell>
                  <TableCell>{s.partnerName}</TableCell>
                  <TableCell>{s.accountName}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      {statusIcon(s.status)}
                      <span className="text-sm">{s.status}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    {s.overallResult ? (
                      <Badge variant={s.overallResult === "Pass" ? "default" : s.overallResult === "Fail" ? "destructive" : "secondary"}>
                        {s.overallResult}
                      </Badge>
                    ) : "—"}
                  </TableCell>
                  <TableCell>{s.approvedForSolo ? <CheckCircle className="w-4 h-4 text-green-500" /> : "—"}</TableCell>
                  <TableCell>
                    {s.status === "Draft" && (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" size="icon" className="text-muted-foreground" onClick={(e) => e.stopPropagation()} data-testid={`button-delete-session-${s.id}`}>
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent onClick={(e) => e.stopPropagation()}>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Delete this session?</AlertDialogTitle>
                            <AlertDialogDescription>This will permanently delete this break-in session.</AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={() => deleteM.mutate(s.id)} className="bg-destructive text-destructive-foreground">Delete</AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function CreateSessionForm({ onCreated }: { onCreated: (id: number) => void }) {
  const { toast } = useToast();
  const [partnerId, setPartnerId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [dateStarted, setDateStarted] = useState(new Date().toISOString().split("T")[0]);

  const { data: partners = [] } = useQuery<any[]>({ queryKey: ["/api/partners"] });
  const { data: accounts = [] } = useQuery<any[]>({ queryKey: ["/api/cleaning-accounts"] });

  const createM = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/break-in-sessions", {
        partnerId: Number(partnerId),
        accountId: Number(accountId),
        dateStarted,
      });
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/break-in-sessions"] });
      toast({ title: "Session created" });
      onCreated(data.id);
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>New Break-In Session</DialogTitle>
      </DialogHeader>
      <div className="space-y-4 py-4">
        <div>
          <Label>Partner</Label>
          <Select value={partnerId} onValueChange={setPartnerId}>
            <SelectTrigger data-testid="select-partner"><SelectValue placeholder="Select partner..." /></SelectTrigger>
            <SelectContent>
              {(partners || []).map((p: any) => (
                <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Account / Building</Label>
          <Select value={accountId} onValueChange={setAccountId}>
            <SelectTrigger data-testid="select-account"><SelectValue placeholder="Select account..." /></SelectTrigger>
            <SelectContent>
              {(accounts || []).map((a: any) => (
                <SelectItem key={a.id} value={String(a.id)}>{a.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Date</Label>
          <Input type="date" value={dateStarted} onChange={(e) => setDateStarted(e.target.value)} data-testid="input-date" />
        </div>
      </div>
      <DialogFooter>
        <Button onClick={() => createM.mutate()} disabled={!partnerId || !accountId || createM.isPending} data-testid="button-create-session">
          {createM.isPending ? "Creating..." : "Create Session"}
        </Button>
      </DialogFooter>
    </>
  );
}

function SessionDetailView({ sessionId, onBack }: { sessionId: number; onBack: () => void }) {
  const { toast } = useToast();
  const autoSaveTimer = useRef<NodeJS.Timeout | null>(null);

  const { data: session, isLoading } = useQuery<EnrichedSession>({
    queryKey: ["/api/break-in-sessions", sessionId],
    queryFn: async () => {
      const res = await fetch(`/api/break-in-sessions/${sessionId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch session");
      return res.json();
    },
  });

  const { data: currentUser } = useQuery<any>({ queryKey: ["/api/user"] });

  const updateM = useMutation({
    mutationFn: async (data: Partial<BreakInSession>) => {
      const res = await apiRequest("PATCH", `/api/break-in-sessions/${sessionId}`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/break-in-sessions", sessionId] });
    },
    onError: (e: any) => toast({ title: "Auto-save failed", description: e.message, variant: "destructive" }),
  });

  const approveM = useMutation({
    mutationFn: async (data: { trainerSignatureName: string; approvedForSolo: boolean }) => {
      const res = await apiRequest("POST", `/api/break-in-sessions/${sessionId}/approve`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/break-in-sessions", sessionId] });
      queryClient.invalidateQueries({ queryKey: ["/api/break-in-sessions"] });
      toast({ title: "Session approved" });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const debouncedSave = useCallback((data: Partial<BreakInSession>) => {
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(() => {
      updateM.mutate(data);
    }, 500);
  }, []);

  if (isLoading || !session) return <div className="p-6 text-center text-muted-foreground">Loading session...</div>;

  const isReadOnly = (session.status === "Completed" || session.status === "Approved") && currentUser?.role !== "admin";
  const responses = (session.responsesJson || {}) as Record<string, Record<string, BreakInChecklistResponse>>;
  const feedback = (session.feedbackJson || {}) as BreakInFeedback;

  const totalItems = BREAK_IN_CHECKLIST_SECTIONS.reduce((sum, sec) => sum + sec.items.length, 0);
  const checkedItems = Object.values(responses).reduce(
    (sum, sec) => sum + Object.values(sec).filter((r) => r.checked).length, 0
  );
  const progressPercent = totalItems > 0 ? Math.round((checkedItems / totalItems) * 100) : 0;

  const handleCheckItem = (sectionKey: string, itemKey: string, checked: boolean) => {
    if (isReadOnly) return;
    const updated = { ...responses };
    if (!updated[sectionKey]) updated[sectionKey] = {};
    updated[sectionKey][itemKey] = {
      ...updated[sectionKey][itemKey],
      checked,
      timestampChecked: checked ? new Date().toISOString() : undefined,
    };
    debouncedSave({ responsesJson: updated });
  };

  const handleItemNote = (sectionKey: string, itemKey: string, note: string) => {
    if (isReadOnly) return;
    const updated = { ...responses };
    if (!updated[sectionKey]) updated[sectionKey] = {};
    updated[sectionKey][itemKey] = { ...updated[sectionKey][itemKey], note };
    debouncedSave({ responsesJson: updated });
  };

  const handleFeedbackChange = (field: keyof BreakInFeedback, value: any) => {
    if (isReadOnly) return;
    const updated = { ...feedback, [field]: value };
    debouncedSave({ feedbackJson: updated });
  };

  const handleStatusChange = (status: string) => {
    const data: Partial<BreakInSession> = { status };
    if (status === "Completed") data.dateCompleted = new Date().toISOString().split("T")[0];
    updateM.mutate(data);
    queryClient.invalidateQueries({ queryKey: ["/api/break-in-sessions"] });
    toast({ title: `Session marked as ${status}` });
  };

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-4 flex-wrap">
        <Button variant="ghost" size="icon" onClick={onBack} data-testid="button-back">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl md:text-2xl font-bold truncate" data-testid="text-session-title">Break-In Session #{session.id}</h1>
          <div className="flex flex-wrap gap-2 text-sm text-muted-foreground">
            <span className="flex items-center gap-1"><User className="w-3 h-3" />{session.trainerName}</span>
            <span className="flex items-center gap-1"><Users className="w-3 h-3" />{session.partnerName}</span>
            <span className="flex items-center gap-1"><Building2 className="w-3 h-3" />{session.accountName}</span>
            <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{session.dateStarted}</span>
          </div>
        </div>
        <Badge variant={session.status === "Approved" ? "default" : session.status === "Completed" ? "secondary" : "outline"} data-testid="badge-status">
          {session.status}
        </Badge>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Progress</span>
          <span className="font-medium" data-testid="text-progress">{checkedItems}/{totalItems} ({progressPercent}%)</span>
        </div>
        <div className="w-full bg-muted rounded-full h-2.5">
          <div className="bg-primary h-2.5 rounded-full transition-all" style={{ width: `${progressPercent}%` }} data-testid="progress-bar" />
        </div>
      </div>

      {isReadOnly && (
        <div className="bg-muted/50 border rounded-md p-3 text-sm text-muted-foreground flex items-center gap-2">
          <CheckCircle className="w-4 h-4" />
          This session is {session.status.toLowerCase()} and read-only.
        </div>
      )}

      {BREAK_IN_CHECKLIST_SECTIONS.map((section) => {
        const sectionResponses = responses[section.key] || {};
        const sectionChecked = section.items.filter((item) => sectionResponses[item.key]?.checked).length;
        return (
          <Collapsible key={section.key} defaultOpen>
            <Card>
              <CollapsibleTrigger asChild>
                <CardHeader className="cursor-pointer select-none" data-testid={`section-${section.key}`}>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base flex items-center gap-2">
                      <ChevronRight className="w-4 h-4 transition-transform group-data-[state=open]:rotate-90" />
                      {section.title}
                    </CardTitle>
                    <Badge variant="outline" className="text-xs">{sectionChecked}/{section.items.length}</Badge>
                  </div>
                </CardHeader>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <CardContent className="space-y-3 pt-0">
                  {section.items.map((item) => {
                    const resp = sectionResponses[item.key] || { checked: false };
                    return (
                      <div key={item.key} className="flex items-start gap-3 p-2 rounded-md border" data-testid={`item-${section.key}-${item.key}`}>
                        <Checkbox
                          checked={resp.checked}
                          onCheckedChange={(checked) => handleCheckItem(section.key, item.key, !!checked)}
                          disabled={isReadOnly}
                          className="mt-0.5"
                          data-testid={`checkbox-${section.key}-${item.key}`}
                        />
                        <div className="flex-1 min-w-0">
                          <label className={`text-sm ${resp.checked ? "line-through text-muted-foreground" : ""}`}>{item.label}</label>
                          <Input
                            placeholder="Add note..."
                            value={resp.note || ""}
                            onChange={(e) => handleItemNote(section.key, item.key, e.target.value)}
                            disabled={isReadOnly}
                            className="mt-1 h-7 text-xs"
                            data-testid={`note-${section.key}-${item.key}`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </CollapsibleContent>
            </Card>
          </Collapsible>
        );
      })}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Overall Result & Notes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label>Overall Result</Label>
              <Select
                value={session.overallResult || "none"}
                onValueChange={(v) => updateM.mutate({ overallResult: v === "none" ? null : v } as any)}
                disabled={isReadOnly}
              >
                <SelectTrigger data-testid="select-overall-result"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— Not Set —</SelectItem>
                  <SelectItem value="Pass">Pass</SelectItem>
                  <SelectItem value="Fail">Fail</SelectItem>
                  <SelectItem value="Needs Follow-Up">Needs Follow-Up</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-3 pt-5">
              <Label>Approved for Solo</Label>
              <Switch
                checked={session.approvedForSolo || false}
                onCheckedChange={(v) => updateM.mutate({ approvedForSolo: v })}
                disabled={isReadOnly}
                data-testid="switch-solo"
              />
            </div>
          </div>
          <div>
            <Label>General Notes / Corrections</Label>
            <Textarea
              value={session.generalNotes || ""}
              onChange={(e) => debouncedSave({ generalNotes: e.target.value })}
              disabled={isReadOnly}
              rows={3}
              data-testid="textarea-general-notes"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Trainer Feedback</CardTitle>
          <CardDescription>Rate the partner's performance during this break-in</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {[
              { key: "professionalism" as const, label: "Professionalism" },
              { key: "communication" as const, label: "Communication" },
              { key: "coachability" as const, label: "Coachability" },
              { key: "attentionToDetail" as const, label: "Attention to Detail" },
              { key: "speedUrgency" as const, label: "Speed / Urgency" },
            ].map(({ key, label }) => (
              <div key={key}>
                <Label className="text-xs">{label}</Label>
                <div className="flex gap-1 mt-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Button
                      key={n}
                      variant={feedback[key] === n ? "default" : "outline"}
                      size="sm"
                      className="w-8 h-8 p-0"
                      onClick={() => handleFeedbackChange(key, n)}
                      disabled={isReadOnly}
                      data-testid={`rating-${key}-${n}`}
                    >
                      {n}
                    </Button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <Label className="text-xs">Strengths</Label>
              <Textarea
                value={feedback.strengths || ""}
                onChange={(e) => handleFeedbackChange("strengths", e.target.value)}
                disabled={isReadOnly}
                rows={2}
                data-testid="textarea-strengths"
              />
            </div>
            <div>
              <Label className="text-xs">Concerns</Label>
              <Textarea
                value={feedback.concerns || ""}
                onChange={(e) => handleFeedbackChange("concerns", e.target.value)}
                disabled={isReadOnly}
                rows={2}
                data-testid="textarea-concerns"
              />
            </div>
            <div>
              <Label className="text-xs">Next Steps</Label>
              <Textarea
                value={feedback.nextSteps || ""}
                onChange={(e) => handleFeedbackChange("nextSteps", e.target.value)}
                disabled={isReadOnly}
                rows={2}
                data-testid="textarea-next-steps"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {!isReadOnly && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Session Actions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-3">
              {session.status === "Draft" && (
                <Button onClick={() => handleStatusChange("In Progress")} data-testid="button-start">
                  <Clock className="w-4 h-4 mr-1" />Start Session
                </Button>
              )}
              {(session.status === "Draft" || session.status === "In Progress") && (
                <Button variant="secondary" onClick={() => handleStatusChange("Completed")} data-testid="button-complete">
                  <Check className="w-4 h-4 mr-1" />Mark Completed
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {(session.status === "Completed" || session.status === "Approved") && session.status !== "Approved" && (
        <ApprovalSection session={session} onApprove={(sig, solo) => approveM.mutate({ trainerSignatureName: sig, approvedForSolo: solo })} isPending={approveM.isPending} />
      )}

      {session.status === "Approved" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><CheckCircle className="w-5 h-5 text-green-500" />Approved</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div><Label className="text-xs text-muted-foreground">Signed By</Label><div>{session.trainerSignatureName || "—"}</div></div>
              <div><Label className="text-xs text-muted-foreground">Approved Date</Label><div>{session.approvedDate || "—"}</div></div>
              <div><Label className="text-xs text-muted-foreground">Approved for Solo</Label><div>{session.approvedForSolo ? "Yes" : "No"}</div></div>
              <div><Label className="text-xs text-muted-foreground">Overall Result</Label><div>{session.overallResult || "—"}</div></div>
            </div>
          </CardContent>
        </Card>
      )}

      {updateM.isPending && (
        <div className="fixed bottom-4 right-4 bg-primary text-primary-foreground px-3 py-1.5 rounded-md text-sm flex items-center gap-2 shadow-lg">
          <Save className="w-4 h-4 animate-pulse" />Saving...
        </div>
      )}
    </div>
  );
}

function ApprovalSection({ session, onApprove, isPending }: { session: EnrichedSession; onApprove: (sig: string, solo: boolean) => void; isPending: boolean }) {
  const [signatureName, setSignatureName] = useState("");
  const [approveForSolo, setApproveForSolo] = useState(session.approvedForSolo || false);

  return (
    <Card className="border-green-500/30">
      <CardHeader>
        <CardTitle className="text-base">Approval Sign-Off</CardTitle>
        <CardDescription>Confirm the training session and approve the partner</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label>Operations Manager Signature (typed confirmation)</Label>
          <Input
            value={signatureName}
            onChange={(e) => setSignatureName(e.target.value)}
            placeholder="Type your full name to confirm..."
            data-testid="input-signature"
          />
        </div>
        <div className="flex items-center gap-3">
          <Switch checked={approveForSolo} onCheckedChange={setApproveForSolo} data-testid="switch-approve-solo" />
          <Label>Approved to clean solo</Label>
        </div>
        <Button
          onClick={() => onApprove(signatureName, approveForSolo)}
          disabled={!signatureName.trim() || isPending}
          data-testid="button-approve"
        >
          {isPending ? "Approving..." : "Approve Session"}
        </Button>
      </CardContent>
    </Card>
  );
}
