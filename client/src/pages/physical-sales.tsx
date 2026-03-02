import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { AddressAutocomplete } from "@/components/address-autocomplete";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import {
  ShoppingBag, Plus, ArrowLeft, Pencil, Trash2, Phone, Mail, MapPin,
  Calendar, User, FileText, Download, Copy, Search, Building2, ClipboardList,
  Send, CheckCircle, XCircle, Clock, DollarSign, History, Trophy, ExternalLink,
  Paperclip, Upload, Lock, Undo2, Info, Archive
} from "lucide-react";
import type { Walkthrough, SalespersonProfile, SowArea, SowTask, CleaningScheduleEntry, WalkthroughHistoryEntry } from "@shared/schema";
import { X, MessageCircle } from "lucide-react";
import { SiWhatsapp } from "react-icons/si";
import { useLocation } from "wouter";

type WalkthroughWithAreas = Walkthrough & {
  areas: (SowArea & { tasks: SowTask[] })[];
};

type AreaInput = { areaName: string; tasks: string[] };

const DAYS_OF_WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const CADENCE_OPTIONS: { value: CleaningScheduleEntry["cadence"]; label: string }[] = [
  { value: "every", label: "Every week" },
  { value: "every_other", label: "Every other week" },
  { value: "1st_and_3rd", label: "1st & 3rd week" },
  { value: "2nd_and_4th", label: "2nd & 4th week" },
  { value: "once_a_month", label: "Once a month" },
];

function SchedulePicker({ schedule, onChange }: {
  schedule: CleaningScheduleEntry[];
  onChange: (schedule: CleaningScheduleEntry[]) => void;
}) {
  const addDay = (day: string) => {
    if (schedule.some(s => s.day === day)) return;
    onChange([...schedule, { day, cadence: "every" }]);
  };
  const removeDay = (day: string) => {
    onChange(schedule.filter(s => s.day !== day));
  };
  const updateCadence = (day: string, cadence: CleaningScheduleEntry["cadence"]) => {
    onChange(schedule.map(s => s.day === day ? { ...s, cadence } : s));
  };
  const selectedDays = schedule.map(s => s.day);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {DAYS_OF_WEEK.map(day => {
          const isSelected = selectedDays.includes(day);
          return (
            <button
              key={day}
              type="button"
              data-testid={`day-toggle-${day.toLowerCase()}`}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors border ${
                isSelected
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-muted/50 text-muted-foreground border-border hover:bg-muted"
              }`}
              onClick={() => isSelected ? removeDay(day) : addDay(day)}
            >
              {day.slice(0, 3)}
            </button>
          );
        })}
      </div>
      {schedule.length > 0 && (
        <div className="space-y-2">
          {schedule.map(entry => (
            <div key={entry.day} className="flex items-center gap-2 p-2 rounded-md bg-muted/30 border">
              <span className="text-sm font-medium min-w-[80px]">{entry.day}</span>
              <Select value={entry.cadence} onValueChange={(v) => updateCadence(entry.day, v as CleaningScheduleEntry["cadence"])}>
                <SelectTrigger className="h-8 text-xs flex-1" data-testid={`cadence-${entry.day.toLowerCase()}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CADENCE_OPTIONS.map(opt => (
                    <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => removeDay(entry.day)}>
                <X className="w-3 h-3" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  draft: { label: "Draft", color: "bg-gray-500" },
  proposal_ready: { label: "Proposal Complete", color: "bg-red-600" },
  proposal_generated: { label: "Proposal Complete", color: "bg-red-600" },
  sent: { label: "Sent", color: "bg-yellow-500" },
  won: { label: "Won", color: "bg-green-500" },
  lost: { label: "Lost", color: "bg-red-500" },
};

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_MAP[status] || STATUS_MAP.draft;
  return <Badge className={`${s.color} text-white`} data-testid={`badge-status-${status}`}>{s.label}</Badge>;
}

function formatCurrency(val: number | null | undefined): string {
  if (val == null) return "$0.00";
  return `$${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

type MyPermissions = { isAdmin: boolean; access: Record<string, Record<string, string>> };

export default function PhysicalSalesPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.role === "admin";

  const { data: myPerms } = useQuery<MyPermissions>({ queryKey: ["/api/my-permissions"] });
  const canEdit = useMemo(() => {
    if (!myPerms) return false;
    if (myPerms.isAdmin) return true;
    const salesAccess = myPerms.access["SALES"];
    if (!salesAccess) return false;
    return salesAccess["physical_sales"] === "EDIT";
  }, [myPerms]);

  const canMarkSent = useMemo(() => {
    if (!myPerms) return false;
    if (myPerms.isAdmin) return true;
    const salesAccess = myPerms.access["SALES"];
    if (!salesAccess) return false;
    return salesAccess["mark_proposal_sent"] === "EDIT";
  }, [myPerms]);

  const [view, setView] = useState<"list" | "create" | "detail" | "edit">("list");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [deleteTarget, setDeleteTarget] = useState<Walkthrough | null>(null);
  const [showEmailDraft, setShowEmailDraft] = useState(false);

  const walkthroughsUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (searchQuery) params.set("search", searchQuery);
    if (statusFilter !== "all" && statusFilter !== "proposal_complete") params.set("status", statusFilter);
    const qs = params.toString();
    return `/api/sales/walkthroughs${qs ? `?${qs}` : ""}`;
  }, [searchQuery, statusFilter]);

  const { data: walkthroughsRaw, isLoading, error: listError } = useQuery<Walkthrough[]>({
    queryKey: [walkthroughsUrl],
  });

  const walkthroughs = useMemo(() => {
    if (!walkthroughsRaw) return walkthroughsRaw;
    if (statusFilter === "proposal_complete") {
      return walkthroughsRaw.filter(w => w.status === "proposal_ready" || w.status === "proposal_generated");
    }
    return walkthroughsRaw;
  }, [walkthroughsRaw, statusFilter]);

  const { data: detail, isLoading: detailLoading, error: detailError } = useQuery<WalkthroughWithAreas>({
    queryKey: ["/api/sales/walkthroughs", selectedId],
    enabled: !!selectedId && (view === "detail" || view === "edit"),
  });

  const { data: profiles } = useQuery<SalespersonProfile[]>({
    queryKey: ["/api/sales/profiles"],
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/sales/walkthroughs/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/walkthroughs"] });
      toast({ title: "Walkthrough deleted" });
      setDeleteTarget(null);
      if (view !== "list") { setView("list"); setSelectedId(null); }
    },
  });

  const generateProposalMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/sales/walkthroughs/${id}/generate-proposal`);
      return { id, data: await res.json() };
    },
    onSuccess: ({ id }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/walkthroughs"] });
      toast({ title: "Proposal PDF generated successfully" });
      window.open(`/api/sales/walkthroughs/${id}/proposal-pdf`, "_blank");
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const finishMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/sales/walkthroughs/${id}/finish`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/walkthroughs"] });
      toast({ title: "Proposal marked as finished" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const unfinishMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/sales/walkthroughs/${id}/unfinish`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/walkthroughs"] });
      toast({ title: "Proposal reverted to draft" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const generateEmailMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/sales/walkthroughs/${id}/email-draft`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/walkthroughs"] });
      setShowEmailDraft(true);
      toast({ title: "Email draft generated" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const openDetail = (id: number) => { setSelectedId(id); setView("detail"); };
  const openEdit = (id: number) => { setSelectedId(id); setView("edit"); };
  const goBack = () => { setView("list"); setSelectedId(null); setShowEmailDraft(false); };

  if (view === "create") {
    return <WalkthroughForm onBack={goBack} isAdmin={isAdmin} userId={user?.id} />;
  }

  if (view === "edit" && selectedId) {
    return <WalkthroughForm onBack={() => { setView("detail"); }} isAdmin={isAdmin} userId={user?.id} editData={detail} />;
  }

  if (view === "detail" && selectedId) {
    return (
      <WalkthroughDetail
        data={detail}
        isLoading={detailLoading}
        error={detailError}
        isAdmin={isAdmin}
        canEdit={canEdit}
        canMarkSent={canMarkSent}
        profiles={profiles || []}
        onBack={goBack}
        onEdit={() => openEdit(selectedId)}
        onDelete={() => detail && setDeleteTarget(detail)}
        onGenerateProposal={() => generateProposalMutation.mutateAsync(selectedId)}
        onGenerateEmail={() => generateEmailMutation.mutateAsync(selectedId)}
        onFinish={() => finishMutation.mutate(selectedId)}
        onUnfinish={() => unfinishMutation.mutate(selectedId)}
        proposalPending={generateProposalMutation.isPending}
        emailPending={generateEmailMutation.isPending}
        finishPending={finishMutation.isPending || unfinishMutation.isPending}
        showEmailDraft={showEmailDraft}
        setShowEmailDraft={setShowEmailDraft}
      />
    );
  }

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ShoppingBag className="w-6 h-6 text-primary" />
          <h1 className="text-2xl font-bold" data-testid="text-physical-sales-title">Physical Sales</h1>
        </div>
        {canEdit && (
          <Button onClick={() => setView("create")} data-testid="button-new-walkthrough">
            <Plus className="w-4 h-4 mr-2" />
            New Proposal
          </Button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row flex-wrap gap-3 items-stretch sm:items-end">
        <div className="relative flex-1 min-w-0 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search by facility name or city..."
            className="pl-9"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            data-testid="input-search-walkthroughs"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-48" data-testid="select-status-filter">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="proposal_complete">Proposal Complete</SelectItem>
            <SelectItem value="sent">Sent</SelectItem>
            <SelectItem value="won">Won</SelectItem>
            <SelectItem value="lost">Lost</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {listError ? (
        <Card>
          <CardContent className="py-12 text-center">
            <XCircle className="w-12 h-12 mx-auto text-destructive mb-4" />
            <h3 className="text-lg font-medium mb-2">Failed to load walkthroughs</h3>
            <p className="text-muted-foreground">{(listError as Error).message}</p>
          </CardContent>
        </Card>
      ) : isLoading ? (
        <div className="space-y-3">
          {[1,2,3].map(i => <Skeleton key={i} className="h-20 w-full" />)}
        </div>
      ) : !walkthroughs || walkthroughs.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <ShoppingBag className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-2">No Proposals Yet</h3>
            <p className="text-muted-foreground mb-4">Create your first proposal to start tracking sales visits.</p>
            {canEdit && (
              <Button onClick={() => setView("create")} data-testid="button-empty-new-walkthrough">
                <Plus className="w-4 h-4 mr-2" /> New Proposal
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {walkthroughs.map(w => (
            <Card key={w.id} className="cursor-pointer" onClick={() => openDetail(w.id)} data-testid={`card-walkthrough-${w.id}`}>
              <CardContent className="py-4 flex items-center justify-between">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 mb-1">
                    <h3 className="font-semibold truncate" data-testid={`text-facility-${w.id}`}>{w.facilityName}</h3>
                    <StatusBadge status={w.status} />
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                    {w.facilityCity && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{w.facilityCity}{w.facilityState ? `, ${w.facilityState}` : ""}</span>}
                    {w.pocName && <span className="flex items-center gap-1"><User className="w-3 h-3" />{w.pocName}</span>}
                    {w.meetingDate && <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{w.meetingDate}</span>}
                    {w.priceQuote != null && <span className="flex items-center gap-1">{formatCurrency(w.priceQuote)}</span>}
                    {w.distanceMiles != null && <span>{w.distanceMiles.toFixed(1)} mi</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2 ml-4">
                  <Button variant="ghost" size="sm" onClick={e => { e.stopPropagation(); openEdit(w.id); }} data-testid={`button-edit-${w.id}`}>
                    <Pencil className="w-4 h-4" />
                  </Button>
                  <Button variant="ghost" size="sm" onClick={e => { e.stopPropagation(); setDeleteTarget(w); }} data-testid={`button-delete-${w.id}`}>
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Walkthrough?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the walkthrough for "{deleteTarget?.facilityName}" including all SOW data and proposals.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)} data-testid="button-confirm-delete">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function WalkthroughForm({ onBack, isAdmin, userId, editData }: {
  onBack: () => void;
  isAdmin: boolean;
  userId?: number;
  editData?: WalkthroughWithAreas | null;
}) {
  const { toast } = useToast();
  const isEdit = !!editData;

  const DRAFT_KEY = "mirodata_proposal_draft";
  const savedDraft = useMemo(() => {
    if (isEdit) return null;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }, []);
  const [hasDraft, setHasDraft] = useState(!!savedDraft);
  const [draftRestored, setDraftRestored] = useState(false);
  const [draftEnabled, setDraftEnabled] = useState(true);

  const [form, setForm] = useState(() => {
    const defaults = {
      facilityName: editData?.facilityName || "",
      facilityAddress: editData?.facilityAddress || "",
      facilityCity: editData?.facilityCity || "",
      facilityState: editData?.facilityState || "",
      facilityZip: editData?.facilityZip || "",
      pocName: editData?.pocName || "",
      pocTitle: editData?.pocTitle || "",
      pocPhone: editData?.pocPhone || "",
      pocEmail: editData?.pocEmail || "",
      poc2Name: editData?.poc2Name || "",
      poc2Title: editData?.poc2Title || "",
      poc2Phone: editData?.poc2Phone || "",
      poc2Email: editData?.poc2Email || "",
      facilitySchedule: editData?.facilitySchedule || "",
      cleaningSchedule: (editData?.cleaningSchedule as CleaningScheduleEntry[] | null) || [] as CleaningScheduleEntry[],
      customSchedule: editData?.customSchedule || "",
      useCustomSchedule: !!(editData?.customSchedule),
      pcaSummary: editData?.pcaSummary || "",
      priceQuote: editData?.priceQuote?.toString() || "",
      quoteDetails: editData?.quoteDetails || "",
      quotes: (editData?.quotes as {label: string, amount: number}[] | null) || [{label: "", amount: 0}],
      meetingDate: editData?.meetingDate || "",
      internalNotes: editData?.internalNotes || "",
      status: editData?.status || "draft",
      salespersonUserId: editData?.salespersonUserId?.toString() || (userId?.toString() || ""),
    };
    if (savedDraft?.form) return { ...defaults, ...savedDraft.form };
    return defaults;
  });

  const [showPoc2, setShowPoc2] = useState(() => !!(editData?.poc2Name || editData?.poc2Title || editData?.poc2Phone || editData?.poc2Email));

  const [areas, setAreas] = useState<AreaInput[]>(() => {
    if (savedDraft?.areas?.length) return savedDraft.areas;
    return editData?.areas?.map(a => ({
      areaName: a.areaName,
      tasks: a.tasks.map(t => t.taskText),
    })) || [{ areaName: "", tasks: [""] }];
  });

  useEffect(() => {
    if (hasDraft && !isEdit && !draftRestored) {
      setDraftRestored(true);
      toast({ title: "Draft restored", description: "Your previous proposal draft has been loaded." });
    }
  }, [hasDraft, isEdit, draftRestored]);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (isEdit || !draftEnabled) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      const hasContent = form.facilityName || form.facilityAddress || form.pocName || form.pocEmail || areas.some(a => a.areaName.trim());
      if (!hasContent) return;
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ form, areas, savedAt: Date.now() }));
      } catch {}
    }, 500);
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
  }, [form, areas, isEdit, draftEnabled]);

  const clearDraft = useCallback(() => {
    setDraftEnabled(false);
    setHasDraft(false);
    try { localStorage.removeItem(DRAFT_KEY); } catch {}
  }, []);

  const { data: allProfiles } = useQuery<SalespersonProfile[]>({
    queryKey: ["/api/sales/profiles"],
  });

  const { data: allUsers } = useQuery<{id: number, username: string, name: string}[]>({
    queryKey: ["/api/sales/assignable-users"],
    enabled: !allProfiles || allProfiles.length === 0,
  });

  const updateForm = (key: string, value: string) => {
    if (!draftEnabled && !isEdit) setDraftEnabled(true);
    setForm(prev => ({ ...prev, [key]: value }));
  };

  const reEnableDraft = () => { if (!draftEnabled && !isEdit) setDraftEnabled(true); };
  const addArea = () => { reEnableDraft(); setAreas(prev => [...prev, { areaName: "", tasks: [""] }]); };
  const removeArea = (idx: number) => { reEnableDraft(); setAreas(prev => prev.filter((_, i) => i !== idx)); };
  const updateAreaName = (idx: number, name: string) => { reEnableDraft(); setAreas(prev => prev.map((a, i) => i === idx ? { ...a, areaName: name } : a)); };
  const addTask = (areaIdx: number) => { reEnableDraft(); setAreas(prev => prev.map((a, i) => i === areaIdx ? { ...a, tasks: [...a.tasks, ""] } : a)); };
  const removeTask = (areaIdx: number, taskIdx: number) => { reEnableDraft(); setAreas(prev => prev.map((a, i) => i === areaIdx ? { ...a, tasks: a.tasks.filter((_, j) => j !== taskIdx) } : a)); };
  const updateTask = (areaIdx: number, taskIdx: number, text: string) => { reEnableDraft(); setAreas(prev => prev.map((a, i) => i === areaIdx ? { ...a, tasks: a.tasks.map((t, j) => j === taskIdx ? text : t) } : a)); };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const validQuotes = form.quotes.filter((q: any) => q.label.trim() && q.amount > 0);
      const { useCustomSchedule, ...formData } = form;
      const body = {
        ...formData,
        priceQuote: validQuotes.length > 0 ? validQuotes[0].amount : (form.priceQuote ? parseFloat(form.priceQuote) : null),
        quoteDetails: form.quoteDetails || null,
        quotes: validQuotes.length > 0 ? validQuotes : null,
        customSchedule: useCustomSchedule ? form.customSchedule : null,
        cleaningSchedule: useCustomSchedule ? [] : form.cleaningSchedule,
        salespersonUserId: form.salespersonUserId ? Number(form.salespersonUserId) : userId,
        areas: areas
          .filter(a => a.areaName.trim())
          .map(a => ({
            areaName: a.areaName.trim(),
            tasks: a.tasks.filter(t => t.trim()).map(t => ({ taskText: t.trim() })),
          })),
      };
      if (isEdit && editData) {
        const res = await apiRequest("PATCH", `/api/sales/walkthroughs/${editData.id}`, body);
        return res.json();
      }
      const res = await apiRequest("POST", "/api/sales/walkthroughs", body);
      return res.json();
    },
    onSuccess: () => {
      clearDraft();
      queryClient.invalidateQueries({ queryKey: ["/api/sales/walkthroughs"] });
      toast({ title: isEdit ? "Walkthrough updated" : "Walkthrough created" });
      onBack();
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const handleBack = () => {
    if (!isEdit && hasDraft) {
      onBack();
    } else if (!isEdit) {
      const hasContent = form.facilityName || form.facilityAddress || form.pocName || form.pocEmail || areas.some(a => a.areaName.trim());
      if (!hasContent) clearDraft();
      onBack();
    } else {
      onBack();
    }
  };

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={handleBack} data-testid="button-back">
          <ArrowLeft className="w-4 h-4 mr-1" /> Back
        </Button>
        <h1 className="text-2xl font-bold">{isEdit ? "Edit Proposal" : "New Proposal"}</h1>
        {!isEdit && hasDraft && (
          <Button
            variant="outline"
            size="sm"
            className="ml-auto text-xs"
            onClick={() => {
              clearDraft();
              setForm({
                facilityName: "", facilityAddress: "", facilityCity: "", facilityState: "", facilityZip: "",
                pocName: "", pocTitle: "", pocPhone: "", pocEmail: "",
                poc2Name: "", poc2Title: "", poc2Phone: "", poc2Email: "",
                facilitySchedule: "", cleaningSchedule: [] as CleaningScheduleEntry[], customSchedule: "", useCustomSchedule: false,
                pcaSummary: "", priceQuote: "", quoteDetails: "", quotes: [{label: "", amount: 0}],
                meetingDate: "", internalNotes: "", status: "draft",
                salespersonUserId: userId?.toString() || "",
              });
              setAreas([{ areaName: "", tasks: [""] }]);
              toast({ title: "Draft cleared" });
            }}
            data-testid="button-clear-draft"
          >
            <Trash2 className="w-3 h-3 mr-1" /> Clear Draft
          </Button>
        )}
      </div>

      <form onSubmit={e => { e.preventDefault(); saveMutation.mutate(); }} className="space-y-6 max-w-4xl">
        <Card>
          <CardHeader><CardTitle className="text-lg flex items-center gap-2"><User className="w-5 h-5" /> Assigned Salesperson</CardTitle></CardHeader>
          <CardContent>
            {(allProfiles && allProfiles.length > 0) || (allUsers && allUsers.length > 0) ? (
              <Select value={form.salespersonUserId} onValueChange={v => updateForm("salespersonUserId", v)}>
                <SelectTrigger data-testid="select-salesperson">
                  <SelectValue placeholder="Select a salesperson..." />
                </SelectTrigger>
                <SelectContent>
                  {allProfiles && allProfiles.length > 0 ? (
                    allProfiles.map(p => (
                      <SelectItem key={p.userId} value={p.userId.toString()} data-testid={`select-salesperson-option-${p.userId}`}>
                        {p.fullName}{p.phone ? ` (${p.phone})` : ""}
                      </SelectItem>
                    ))
                  ) : (
                    allUsers!.map(u => (
                      <SelectItem key={u.id} value={u.id.toString()} data-testid={`select-salesperson-option-${u.id}`}>
                        {u.name || u.username}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            ) : (
              <p className="text-sm text-amber-500" data-testid="text-no-sales-staff">
                No Sales Staff found. Go to Admin → Team to assign Sales Staff.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-lg flex items-center gap-2"><Building2 className="w-5 h-5" /> Facility Information</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2 md:col-span-2">
                <Label>Facility Name *</Label>
                <Input value={form.facilityName} onChange={e => updateForm("facilityName", e.target.value)} required data-testid="input-facility-name" />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label>Address</Label>
                <AddressAutocomplete
                  data-testid="input-facility-address"
                  value={form.facilityAddress}
                  onChange={v => updateForm("facilityAddress", v)}
                  onPlaceSelect={place => {
                    updateForm("facilityAddress", place.address || place.fullAddress);
                    if (place.city) updateForm("facilityCity", place.city);
                    if (place.state) updateForm("facilityState", place.state);
                    if (place.zip) updateForm("facilityZip", place.zip);
                  }}
                />
              </div>
              <div className="space-y-2">
                <Label>City</Label>
                <Input value={form.facilityCity} onChange={e => updateForm("facilityCity", e.target.value)} data-testid="input-facility-city" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>State</Label>
                  <Input value={form.facilityState} onChange={e => updateForm("facilityState", e.target.value)} data-testid="input-facility-state" />
                </div>
                <div className="space-y-2">
                  <Label>Zip</Label>
                  <Input value={form.facilityZip} onChange={e => updateForm("facilityZip", e.target.value)} data-testid="input-facility-zip" />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-lg flex items-center gap-2"><User className="w-5 h-5" /> Point of Contact</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>POC Name</Label>
                <Input value={form.pocName} onChange={e => updateForm("pocName", e.target.value)} data-testid="input-poc-name" />
              </div>
              <div className="space-y-2">
                <Label>POC Role/Title</Label>
                <Input value={form.pocTitle} onChange={e => updateForm("pocTitle", e.target.value)} data-testid="input-poc-title" />
              </div>
              <div className="space-y-2">
                <Label>POC Phone</Label>
                <Input value={form.pocPhone} onChange={e => updateForm("pocPhone", e.target.value)} data-testid="input-poc-phone" />
              </div>
              <div className="space-y-2">
                <Label>POC Email</Label>
                <Input value={form.pocEmail} onChange={e => updateForm("pocEmail", e.target.value)} data-testid="input-poc-email" />
              </div>
            </div>
            {showPoc2 ? (
              <div className="pt-3 border-t border-border/50 space-y-4">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-semibold">Second Point of Contact</Label>
                  <Button type="button" variant="destructive" size="sm" onClick={() => { setShowPoc2(false); updateForm("poc2Name", ""); updateForm("poc2Title", ""); updateForm("poc2Phone", ""); updateForm("poc2Email", ""); }} data-testid="button-remove-poc2">
                    <X className="w-3 h-3 mr-1" /> Remove
                  </Button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Name</Label>
                    <Input value={form.poc2Name} onChange={e => updateForm("poc2Name", e.target.value)} data-testid="input-poc2-name" />
                  </div>
                  <div className="space-y-2">
                    <Label>Role/Title</Label>
                    <Input value={form.poc2Title} onChange={e => updateForm("poc2Title", e.target.value)} data-testid="input-poc2-title" />
                  </div>
                  <div className="space-y-2">
                    <Label>Phone</Label>
                    <Input value={form.poc2Phone} onChange={e => updateForm("poc2Phone", e.target.value)} data-testid="input-poc2-phone" />
                  </div>
                  <div className="space-y-2">
                    <Label>Email</Label>
                    <Input type="email" value={form.poc2Email} onChange={e => updateForm("poc2Email", e.target.value)} data-testid="input-poc2-email" />
                  </div>
                </div>
              </div>
            ) : (
              <div className="pt-3 border-t border-border/50">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowPoc2(true)} data-testid="button-add-poc2">
                  <Plus className="w-3 h-3 mr-1" /> Add Second Point of Contact
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-lg flex items-center gap-2"><Calendar className="w-5 h-5" /> Schedule</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Facility Schedule</Label>
                <Input value={form.facilitySchedule} onChange={e => updateForm("facilitySchedule", e.target.value)} placeholder="e.g., 24/7" data-testid="input-facility-schedule" />
              </div>
              <div className="space-y-2">
                <Label>Meeting Date</Label>
                <Input type="date" value={form.meetingDate} onChange={e => updateForm("meetingDate", e.target.value)} data-testid="input-meeting-date" />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Cleaning Schedule</Label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="toggle-schedule-type"
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-colors border ${!form.useCustomSchedule ? "bg-primary text-primary-foreground border-primary" : "bg-muted/50 text-muted-foreground border-border hover:bg-muted"}`}
                    onClick={() => setForm(prev => ({ ...prev, useCustomSchedule: false }))}
                  >
                    Standard
                  </button>
                  <button
                    type="button"
                    data-testid="toggle-custom-schedule"
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-colors border ${form.useCustomSchedule ? "bg-primary text-primary-foreground border-primary" : "bg-muted/50 text-muted-foreground border-border hover:bg-muted"}`}
                    onClick={() => setForm(prev => ({ ...prev, useCustomSchedule: true }))}
                  >
                    Custom
                  </button>
                </div>
              </div>
              {form.useCustomSchedule ? (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">Enter a custom cleaning schedule for unconventional arrangements</p>
                  <Textarea
                    value={form.customSchedule}
                    onChange={e => setForm(prev => ({ ...prev, customSchedule: e.target.value }))}
                    rows={3}
                    placeholder="e.g., Mon/Wed/Fri mornings, every other Saturday afternoon, first Tuesday of each month..."
                    data-testid="input-custom-schedule"
                  />
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">Select the days and how often cleaning is requested</p>
                  <SchedulePicker
                    schedule={form.cleaningSchedule as CleaningScheduleEntry[]}
                    onChange={(s) => setForm(prev => ({ ...prev, cleaningSchedule: s }))}
                  />
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg flex items-center gap-2"><DollarSign className="w-5 h-5" /> Quotes</CardTitle>
              <Button type="button" variant="outline" size="sm" onClick={() => setForm(prev => ({ ...prev, quotes: [...prev.quotes, {label: "", amount: 0}] }))} data-testid="button-add-quote">
                <Plus className="w-4 h-4 mr-1" /> Add Quote
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs text-muted-foreground">Add multiple pricing options (e.g., different day frequencies). The first quote is used as the primary price.</p>
            {form.quotes.map((q: any, idx: number) => (
              <div key={idx} className="flex items-start gap-2 p-3 rounded-md bg-muted/30 border" data-testid={`quote-entry-${idx}`}>
                <div className="flex-1 space-y-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Description</Label>
                    <Input
                      value={q.label}
                      onChange={e => {
                        const updated = [...form.quotes];
                        updated[idx] = { ...updated[idx], label: e.target.value };
                        setForm(prev => ({ ...prev, quotes: updated }));
                      }}
                      placeholder="e.g., 3 days/week, 5 days/week, Full service..."
                      data-testid={`input-quote-label-${idx}`}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Amount ($)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={q.amount || ""}
                      onChange={e => {
                        const updated = [...form.quotes];
                        updated[idx] = { ...updated[idx], amount: parseFloat(e.target.value) || 0 };
                        setForm(prev => ({ ...prev, quotes: updated }));
                      }}
                      placeholder="e.g., 2500.00"
                      data-testid={`input-quote-amount-${idx}`}
                    />
                  </div>
                </div>
                {form.quotes.length > 1 && (
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 mt-5" onClick={() => setForm(prev => ({ ...prev, quotes: prev.quotes.filter((_: any, i: number) => i !== idx) }))} data-testid={`button-remove-quote-${idx}`}>
                    <X className="w-4 h-4" />
                  </Button>
                )}
              </div>
            ))}
            <div className="space-y-2">
              <Label>Quote Details / Breakdown</Label>
              <Textarea value={form.quoteDetails} onChange={e => updateForm("quoteDetails", e.target.value)} rows={4} placeholder="Itemized breakdown, payment terms, included services, exclusions..." data-testid="input-quote-details" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-lg flex items-center gap-2"><FileText className="w-5 h-5" /> PCA / Summary</CardTitle></CardHeader>
          <CardContent>
            <Textarea value={form.pcaSummary} onChange={e => updateForm("pcaSummary", e.target.value)} rows={4} placeholder="Property condition assessment and cleaning summary..." data-testid="input-pca-summary" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
              <CardTitle className="text-lg flex items-center gap-2"><ClipboardList className="w-5 h-5" /> Statement of Work</CardTitle>
              <Button type="button" variant="outline" size="sm" onClick={addArea} data-testid="button-add-area">
                <Plus className="w-4 h-4 mr-1" /> Add Area
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {areas.map((area, areaIdx) => (
              <div key={areaIdx} className="border rounded-lg p-4 space-y-3" data-testid={`sow-area-${areaIdx}`}>
                <div className="flex items-center gap-2">
                  <Input
                    value={area.areaName}
                    onChange={e => updateAreaName(areaIdx, e.target.value)}
                    placeholder="Area name (e.g., Bathrooms, Lobby)"
                    className="font-medium"
                    data-testid={`input-area-name-${areaIdx}`}
                  />
                  {areas.length > 1 && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => removeArea(areaIdx)} data-testid={`button-remove-area-${areaIdx}`}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </div>
                <div className="pl-4 space-y-2">
                  {area.tasks.map((task, taskIdx) => (
                    <div key={taskIdx} className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground w-5">{taskIdx + 1}.</span>
                      <Input
                        value={task}
                        onChange={e => updateTask(areaIdx, taskIdx, e.target.value)}
                        placeholder="Task description"
                        className="text-sm"
                        data-testid={`input-task-${areaIdx}-${taskIdx}`}
                      />
                      {area.tasks.length > 1 && (
                        <Button type="button" variant="ghost" size="sm" onClick={() => removeTask(areaIdx, taskIdx)}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  ))}
                  <Button type="button" variant="ghost" size="sm" className="text-xs" onClick={() => addTask(areaIdx)} data-testid={`button-add-task-${areaIdx}`}>
                    <Plus className="w-3 h-3 mr-1" /> Add Task
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {isEdit && (
          <Card>
            <CardHeader><CardTitle className="text-lg">Status</CardTitle></CardHeader>
            <CardContent>
              <Select value={form.status} onValueChange={v => updateForm("status", v)}>
                <SelectTrigger className="w-full sm:w-56" data-testid="select-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="proposal_ready">Proposal Complete</SelectItem>
                  <SelectItem value="proposal_generated">Proposal Complete (Generated)</SelectItem>
                  <SelectItem value="sent">Sent</SelectItem>
                  <SelectItem value="won">Won</SelectItem>
                  <SelectItem value="lost">Lost</SelectItem>
                </SelectContent>
              </Select>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader><CardTitle className="text-lg">Internal Notes</CardTitle></CardHeader>
          <CardContent>
            <Textarea value={form.internalNotes} onChange={e => updateForm("internalNotes", e.target.value)} rows={3} placeholder="Notes visible only to your team..." data-testid="input-internal-notes" />
          </CardContent>
        </Card>

        <div className="flex gap-3">
          <Button type="submit" disabled={saveMutation.isPending || !form.facilityName.trim()} data-testid="button-save-walkthrough">
            {saveMutation.isPending ? "Saving..." : isEdit ? "Save Changes" : "Create Proposal"}
          </Button>
          <Button type="button" variant="outline" onClick={onBack} data-testid="button-cancel">
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}

function WalkthroughDetail({ data, isLoading, error, isAdmin, canEdit, canMarkSent, profiles, onBack, onEdit, onDelete, onGenerateProposal, onGenerateEmail, onFinish, onUnfinish, proposalPending, emailPending, finishPending, showEmailDraft, setShowEmailDraft }: {
  data?: WalkthroughWithAreas | null;
  isLoading: boolean;
  error: Error | null;
  isAdmin: boolean;
  canEdit: boolean;
  canMarkSent: boolean;
  profiles: SalespersonProfile[];
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onGenerateProposal: () => Promise<any>;
  onGenerateEmail: () => Promise<any>;
  onFinish: () => void;
  onUnfinish: () => void;
  proposalPending: boolean;
  emailPending: boolean;
  finishPending: boolean;
  showEmailDraft: boolean;
  setShowEmailDraft: (v: boolean) => void;
}) {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [showTransferDialog, setShowTransferDialog] = useState(false);
  const [winType, setWinType] = useState<"new" | "previous" | "held" | null>(null);
  const [showWhatsAppDialog, setShowWhatsAppDialog] = useState(false);
  const [editedSubject, setEditedSubject] = useState(data?.emailSubject || "");
  const [editedBody, setEditedBody] = useState(data?.emailBody || "");
  const [emailEdited, setEmailEdited] = useState(false);
  const [generateStep, setGenerateStep] = useState<"idle" | "pdf" | "email">("idle");
  const [emailConfirmed, setEmailConfirmed] = useState(false);

  const handleGenerateAll = async () => {
    try {
      setGenerateStep("pdf");
      await onGenerateProposal();
      setGenerateStep("email");
      await onGenerateEmail();
      setGenerateStep("idle");
      setEmailConfirmed(false);
    } catch {
      setGenerateStep("idle");
    }
  };

  const isGenerating = generateStep !== "idle";
  const isFinished = data?.status !== "draft";
  const isProposalComplete = data?.status === "proposal_ready" || data?.status === "proposal_generated";
  const hasGenerated = !!(data?.proposalPdfUrl && data?.emailBody);
  const proposalStep = !isFinished ? 1 : !hasGenerated ? 2 : !emailConfirmed ? 3 : 4;

  useEffect(() => {
    if (!emailEdited && data) {
      setEditedSubject(data.emailSubject || "");
      setEditedBody(data.emailBody || "");
    }
  }, [data?.emailSubject, data?.emailBody]);

  const assignedProfile = profiles.find(p => p.userId === data?.salespersonUserId);
  const salespersonName = (data as any)?.salespersonName || assignedProfile?.fullName || "Unassigned";

  const markSentMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", `/api/sales/walkthroughs/${data!.id}/mark-sent`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/walkthroughs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sales/walkthroughs", data!.id] });
      toast({ title: "Proposal marked as sent" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const saveEmailMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("PATCH", `/api/sales/walkthroughs/${data!.id}`, {
        emailSubject: editedSubject,
        emailBody: editedBody,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/walkthroughs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sales/walkthroughs", data!.id] });
      setEmailEdited(false);
      toast({ title: "Email draft saved" });
    },
    onError: (err: any) => {
      toast({ title: "Error saving email", description: err.message, variant: "destructive" });
    },
  });

  const existingAccountCheck = useQuery<{ exists: boolean; account?: { id: number; name: string; address: string } }>({
    queryKey: ['/api/sales/walkthroughs', data?.id, 'check-existing-account'],
    queryFn: () => fetch(`/api/sales/walkthroughs/${data?.id}/check-existing-account`).then(r => r.json()),
    enabled: !!data?.id && showTransferDialog && winType === "new",
  });

  const historyQuery = useQuery<WalkthroughHistoryEntry[]>({
    queryKey: ['/api/sales/walkthroughs', data?.id, 'history'],
    queryFn: () => fetch(`/api/sales/walkthroughs/${data?.id}/history`).then(r => r.json()),
    enabled: !!data?.id,
  });

  const transferMutation = useMutation({
    mutationFn: async (opts?: { previouslyHeld?: boolean }) => {
      const res = await apiRequest("POST", `/api/sales/walkthroughs/${data!.id}/transfer-to-account`, opts || {});
      return res.json();
    },
    onSuccess: (result: any) => {
      queryClient.invalidateQueries({ queryKey: ['/api/sales/walkthroughs'] });
      queryClient.invalidateQueries({ queryKey: ['/api/sales/walkthroughs', data!.id] });
      queryClient.invalidateQueries({ queryKey: ['/api/sales/walkthroughs', data!.id, 'history'] });
      queryClient.invalidateQueries({ queryKey: ['/api/cleaning-accounts'] });
      if (result.previouslyHeld) {
        toast({ title: "Previously held account recorded", description: "Inactive account created for historical tracking." });
      } else {
        toast({ title: result.linkedExisting ? "Deal won! Linked to existing account." : "Deal won! Account created successfully." });
      }
      setShowTransferDialog(false);
      setWinType(null);
    },
    onError: (err: any) => {
      toast({ title: "Transfer failed", description: err.message, variant: "destructive" });
    },
  });

  const previousWinMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/sales/walkthroughs/${data!.id}/mark-previous-win`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/sales/walkthroughs'] });
      queryClient.invalidateQueries({ queryKey: ['/api/sales/walkthroughs', data!.id] });
      queryClient.invalidateQueries({ queryKey: ['/api/sales/walkthroughs', data!.id, 'history'] });
      toast({ title: "Marked as previous win" });
      setShowTransferDialog(false);
      setWinType(null);
    },
    onError: (err: any) => {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    },
  });

  if (isLoading) {
    return (
      <div className="p-3 sm:p-4 md:p-6 space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <Button variant="ghost" onClick={onBack} data-testid="button-back"><ArrowLeft className="w-4 h-4 mr-1" /> Back</Button>
        <Card className="mt-4">
          <CardContent className="py-8 text-center">
            <XCircle className="w-10 h-10 mx-auto text-destructive mb-3" />
            <p className="text-muted-foreground">{(error as Error).message}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-6">
        <Button variant="ghost" onClick={onBack} data-testid="button-back"><ArrowLeft className="w-4 h-4 mr-1" /> Back</Button>
        <p className="text-muted-foreground mt-4">Walkthrough not found.</p>
      </div>
    );
  }

  const fullAddress = [data.facilityAddress, data.facilityCity, data.facilityState, data.facilityZip].filter(Boolean).join(", ");

  const copyEmail = () => {
    const text = `Subject: ${editedSubject || data.emailSubject}\n\n${editedBody || data.emailBody}`;
    navigator.clipboard.writeText(text);
    toast({ title: "Email draft copied to clipboard" });
  };

  const sendViaWhatsApp = (mode: "proposal" | "email" | "both" = "email") => {
    const phone = "2347031605934";
    const proposalLink = data.proposalShareToken ? `${window.location.origin}/api/public/proposal/${data.proposalShareToken}` : "";
    const emailText = (editedBody || data.emailBody || "").trim();
    let messageText = "";
    if (mode === "proposal" && proposalLink) {
      messageText = `Here is the cleaning proposal for ${data.facilityName}:\n\n${proposalLink}`;
    } else if (mode === "email" && emailText) {
      messageText = emailText;
    } else if (mode === "both" && emailText && proposalLink) {
      messageText = `${emailText}\n\nProposal PDF: ${proposalLink}`;
    }
    if (!messageText) return;
    const message = encodeURIComponent(messageText);
    const url = phone
      ? `https://wa.me/${phone}?text=${message}`
      : `https://wa.me/?text=${message}`;
    window.open(url, "_blank");
    setShowWhatsAppDialog(false);
  };

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <Button variant="ghost" size="sm" onClick={onBack} data-testid="button-back">
            <ArrowLeft className="w-4 h-4 mr-1" /> Back
          </Button>
          <h1 className="text-2xl font-bold" data-testid="text-detail-title">{data.facilityName}</h1>
          <StatusBadge status={data.status} />
        </div>
        {canEdit && (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onEdit} data-testid="button-edit-detail">
              <Pencil className="w-4 h-4 mr-1" /> Edit
            </Button>
            <Button variant="outline" size="sm" onClick={onDelete} data-testid="button-delete-detail">
              <Trash2 className="w-4 h-4 mr-1" /> Delete
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-lg flex items-center gap-2"><Building2 className="w-5 h-5" /> Facility Details</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
                <DetailRow label="Sales Representative" value={salespersonName} icon={<User className="w-3.5 h-3.5" />} />
                {fullAddress && <DetailRow label="Address" value={fullAddress} icon={<MapPin className="w-3.5 h-3.5" />} />}
                {data.facilitySchedule && <DetailRow label="Facility Schedule" value={data.facilitySchedule} icon={<Clock className="w-3.5 h-3.5" />} />}
                {data.customSchedule && (
                  <DetailRow label="Cleaning Schedule (Custom)" value={data.customSchedule} />
                )}
                {!data.customSchedule && data.cleaningSchedule && Array.isArray(data.cleaningSchedule) && data.cleaningSchedule.length > 0 && (
                  <DetailRow label="Cleaning Schedule" value={data.cleaningSchedule.map((s: CleaningScheduleEntry) => {
                    const cadenceLabel = CADENCE_OPTIONS.find(o => o.value === s.cadence)?.label || s.cadence;
                    return `${s.day} (${cadenceLabel})`;
                  }).join(", ")} />
                )}
                {data.meetingDate && <DetailRow label="Meeting Date" value={data.meetingDate} icon={<Calendar className="w-3.5 h-3.5" />} />}
                {data.quotes && Array.isArray(data.quotes) && data.quotes.length > 0 ? (
                  <>
                    {data.quotes.map((q: any, idx: number) => (
                      <DetailRow key={idx} label={q.label || `Quote ${idx + 1}`} value={formatCurrency(q.amount)} />
                    ))}
                  </>
                ) : (
                  data.priceQuote != null && <DetailRow label="Price Quote" value={formatCurrency(data.priceQuote)} />
                )}
                {data.quoteDetails && <DetailRow label="Quote Details" value={data.quoteDetails} />}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-lg flex items-center gap-2"><User className="w-5 h-5" /> Point of Contact</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
                {data.pocName && <DetailRow label="Name" value={data.pocName} />}
                {data.pocTitle && <DetailRow label="Title" value={data.pocTitle} />}
                {data.pocPhone && <DetailRow label="Phone" value={data.pocPhone} icon={<Phone className="w-3.5 h-3.5" />} />}
                {data.pocEmail && <DetailRow label="Email" value={data.pocEmail} icon={<Mail className="w-3.5 h-3.5" />} />}
              </dl>
            </CardContent>
          </Card>

          {data.pcaSummary && (
            <Card>
              <CardHeader><CardTitle className="text-lg">PCA / Summary</CardTitle></CardHeader>
              <CardContent>
                <p className="text-sm whitespace-pre-wrap" data-testid="text-pca-summary">{data.pcaSummary}</p>
              </CardContent>
            </Card>
          )}

          {data.areas && data.areas.length > 0 && (
            <Card>
              <CardHeader><CardTitle className="text-lg flex items-center gap-2"><ClipboardList className="w-5 h-5" /> Statement of Work</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                {data.areas.map((area, i) => (
                  <div key={area.id} data-testid={`detail-sow-area-${i}`}>
                    <h4 className="font-semibold text-sm mb-2">{area.areaName}</h4>
                    {area.tasks.length > 0 && (
                      <ul className="list-decimal list-inside text-sm text-muted-foreground space-y-1 ml-2">
                        {area.tasks.map((task, j) => (
                          <li key={task.id}>{task.taskText}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {data.internalNotes && (
            <Card>
              <CardHeader><CardTitle className="text-lg">Internal Notes</CardTitle></CardHeader>
              <CardContent>
                <p className="text-sm whitespace-pre-wrap text-muted-foreground">{data.internalNotes}</p>
              </CardContent>
            </Card>
          )}

          <AttachmentsSection walkthroughId={data.id} attachments={(data.attachments as any[]) || []} />
        </div>

        <div className="space-y-4">
          {data.status !== "won" && data.status !== "lost" && (
          <Card>
            <CardHeader><CardTitle className="text-base">Proposal Flow</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className={`flex items-start gap-3 ${proposalStep >= 1 ? "" : "opacity-40"}`}>
                <div className={`flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${proposalStep > 1 ? "bg-green-600 text-white" : proposalStep === 1 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                  {proposalStep > 1 ? <CheckCircle className="w-3.5 h-3.5" /> : "1"}
                </div>
                <div className="flex-1 space-y-2">
                  <p className="text-sm font-medium">Finish Proposal</p>
                  {proposalStep === 1 && canEdit && (
                    <Button className="w-full" onClick={onFinish} disabled={finishPending} data-testid="button-finish-proposal">
                      <CheckCircle className="w-4 h-4 mr-2" />
                      {finishPending ? "Processing..." : "Finish Proposal"}
                    </Button>
                  )}
                  {proposalStep === 1 && !canEdit && (
                    <p className="text-xs text-muted-foreground">You need Edit access to finish proposals.</p>
                  )}
                </div>
              </div>

              <div className={`flex items-start gap-3 ${proposalStep >= 2 ? "" : "opacity-40"}`}>
                <div className={`flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${proposalStep > 2 ? "bg-green-600 text-white" : proposalStep === 2 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                  {proposalStep > 2 ? <CheckCircle className="w-3.5 h-3.5" /> : "2"}
                </div>
                <div className="flex-1 space-y-2">
                  <p className="text-sm font-medium">Generate Proposal & Email</p>
                  {proposalStep === 2 && canEdit && (
                    <Button className="w-full" onClick={handleGenerateAll} disabled={isGenerating} data-testid="button-generate-proposal">
                      <FileText className="w-4 h-4 mr-2" />
                      {generateStep === "pdf" ? "Generating PDF..." : generateStep === "email" ? "Generating Email..." : "Generate Proposal"}
                    </Button>
                  )}
                  {proposalStep > 2 && canEdit && (
                    <button className="text-xs text-muted-foreground hover:text-foreground underline" onClick={handleGenerateAll} disabled={isGenerating} data-testid="button-regenerate">
                      {isGenerating ? (generateStep === "pdf" ? "Regenerating PDF..." : "Regenerating Email...") : "Regenerate"}
                    </button>
                  )}
                </div>
              </div>

              <div className={`flex items-start gap-3 ${proposalStep >= 3 ? "" : "opacity-40"}`}>
                <div className={`flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${proposalStep > 3 ? "bg-green-600 text-white" : proposalStep === 3 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                  {proposalStep > 3 ? <CheckCircle className="w-3.5 h-3.5" /> : "3"}
                </div>
                <div className="flex-1 space-y-2">
                  <p className="text-sm font-medium">Review Email Draft</p>
                  {proposalStep === 3 && (
                    <div className="space-y-3 mt-2">
                      {canEdit ? (
                        <>
                          <div>
                            <Label className="text-xs text-muted-foreground">Subject</Label>
                            <Input
                              value={editedSubject}
                              onChange={(e) => { setEditedSubject(e.target.value); setEmailEdited(true); }}
                              className="mt-1"
                              data-testid="input-email-subject"
                            />
                          </div>
                          <div>
                            <Label className="text-xs text-muted-foreground">Body</Label>
                            <Textarea
                              value={editedBody}
                              onChange={(e) => { setEditedBody(e.target.value); setEmailEdited(true); }}
                              className="mt-1 min-h-[150px] text-sm font-mono"
                              data-testid="input-email-body"
                            />
                          </div>
                          <div className="flex gap-2">
                            {emailEdited && (
                              <Button variant="outline" size="sm" onClick={() => saveEmailMutation.mutate()} disabled={saveEmailMutation.isPending} data-testid="button-save-email">
                                {saveEmailMutation.isPending ? "Saving..." : "Save Changes"}
                              </Button>
                            )}
                            <Button onClick={copyEmail} variant="outline" size="sm" data-testid="button-copy-email">
                              <Copy className="w-3.5 h-3.5 mr-1.5" /> Copy
                            </Button>
                          </div>
                          <Button className="w-full bg-green-600 hover:bg-green-700 text-white" onClick={async () => { if (emailEdited) { try { await saveEmailMutation.mutateAsync(); } catch { return; } } setEmailConfirmed(true); }} disabled={saveEmailMutation.isPending} data-testid="button-confirm-email">
                            <CheckCircle className="w-4 h-4 mr-2" /> {saveEmailMutation.isPending ? "Saving..." : "Looks Good"}
                          </Button>
                        </>
                      ) : (
                        <>
                          <div>
                            <Label className="text-xs text-muted-foreground">Subject</Label>
                            <p className="text-sm mt-1">{editedSubject}</p>
                          </div>
                          <div>
                            <Label className="text-xs text-muted-foreground">Body</Label>
                            <p className="text-sm mt-1 whitespace-pre-wrap font-mono">{editedBody}</p>
                          </div>
                          <Button onClick={copyEmail} variant="outline" size="sm" data-testid="button-copy-email">
                            <Copy className="w-3.5 h-3.5 mr-1.5" /> Copy
                          </Button>
                          <Button className="w-full bg-green-600 hover:bg-green-700 text-white" onClick={() => setEmailConfirmed(true)} data-testid="button-confirm-email">
                            <CheckCircle className="w-4 h-4 mr-2" /> Looks Good
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className={`flex items-start gap-3 ${proposalStep >= 4 ? "" : "opacity-40"}`}>
                <div className={`flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${proposalStep === 4 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                  4
                </div>
                <div className="flex-1 space-y-2">
                  <p className="text-sm font-medium">Send & Complete</p>
                  {proposalStep === 4 && (
                    <div className="space-y-2">
                      <Button className="w-full bg-green-600 hover:bg-green-700 text-white" onClick={() => setShowWhatsAppDialog(true)} data-testid="button-send-whatsapp">
                        <SiWhatsapp className="w-4 h-4 mr-2" /> Send via WhatsApp
                      </Button>
                      {canMarkSent && (
                        <Button
                          variant="outline"
                          className="w-full text-yellow-600 hover:text-yellow-700 hover:bg-yellow-50 dark:hover:bg-yellow-950/20"
                          onClick={() => markSentMutation.mutate()}
                          disabled={markSentMutation.isPending}
                          data-testid="button-mark-sent"
                        >
                          <CheckCircle className="w-4 h-4 mr-2" />
                          {markSentMutation.isPending ? "Marking..." : "Mark as Sent"}
                        </Button>
                      )}
                      <button className="text-xs text-muted-foreground hover:text-foreground underline" onClick={() => setEmailConfirmed(false)} data-testid="button-back-to-email">
                        Back to email review
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {canEdit && isFinished && data.status !== "sent" && (
                <div className="pt-2 border-t border-border">
                  <button className="text-xs text-muted-foreground hover:text-foreground underline" onClick={onUnfinish} disabled={finishPending} data-testid="button-unfinish-proposal">
                    {finishPending ? "Processing..." : "Unfinish Proposal"}
                  </button>
                </div>
              )}
            </CardContent>
          </Card>
          )}

          {data.distanceMiles != null && (
            <Card>
              <CardHeader><CardTitle className="text-base">Mileage</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Distance</span><span>{data.distanceMiles.toFixed(1)} miles</span></div>
                {data.mileagePay != null && <div className="flex justify-between"><span className="text-muted-foreground">Mileage Pay</span><span>{formatCurrency(data.mileagePay)}</span></div>}
              </CardContent>
            </Card>
          )}

          {data.status === "won" && (
            <Card className="border-green-500/30 bg-green-950/10">
              <CardHeader><CardTitle className="text-base flex items-center gap-2 text-green-500"><Trophy className="w-5 h-5" /> Deal Won</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {data.accountId ? (
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">This deal has been transferred to an active account.</p>
                    <Button variant="outline" className="w-full justify-start" onClick={() => navigate("/accounts")} data-testid="button-view-account">
                      <ExternalLink className="w-4 h-4 mr-2" /> View in Accounts
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">Ready to transfer this deal to a cleaning account.</p>
                    <Button className="w-full justify-start bg-green-600 hover:bg-green-700 text-white" onClick={() => setShowTransferDialog(true)} data-testid="button-transfer-to-account">
                      <Building2 className="w-4 h-4 mr-2" /> Transfer to Accounts
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {data.status !== "won" && (data.status === "proposal_ready" || data.status === "proposal_generated" || data.status === "sent") && (
            <Card>
              <CardContent className="py-4">
                <Button variant="outline" className="w-full justify-start text-green-600 hover:text-green-700" onClick={() => setShowTransferDialog(true)} data-testid="button-mark-won">
                  <Trophy className="w-4 h-4 mr-2" /> Mark as Won & Transfer
                </Button>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader><CardTitle className="text-base flex items-center gap-2"><History className="w-4 h-4" /> Timeline</CardTitle></CardHeader>
            <CardContent>
              {historyQuery.isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-3/4" />
                </div>
              ) : historyQuery.data && historyQuery.data.length > 0 ? (
                <div className="space-y-3">
                  {historyQuery.data.map((entry) => (
                    <div key={entry.id} className="flex gap-3 text-sm" data-testid={`history-entry-${entry.id}`}>
                      <div className="flex flex-col items-center">
                        <div className={`w-2 h-2 rounded-full mt-1.5 ${
                          entry.action === "won" || entry.action === "transferred_to_account" ? "bg-green-500" :
                          entry.action === "previously_held" ? "bg-muted-foreground" :
                          entry.action === "proposal_generated" ? "bg-blue-500" :
                          entry.action === "email_drafted" ? "bg-purple-500" :
                          entry.action === "status_changed" ? "bg-yellow-500" :
                          "bg-muted-foreground"
                        }`} />
                        <div className="w-px h-full bg-border mt-1" />
                      </div>
                      <div className="pb-3">
                        <p className="text-foreground">{entry.details}</p>
                        <p className="text-xs text-muted-foreground">{new Date(entry.createdAt).toLocaleString()}</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No history yet.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <AlertDialog open={showTransferDialog} onOpenChange={(open) => { setShowTransferDialog(open); if (!open) setWinType(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2"><Trophy className="w-5 h-5 text-green-500" /> Mark Deal as Won</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                {!winType ? (
                  <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">How would you like to record this deal?</p>
                    <div
                      className="rounded-md border border-green-500/30 bg-green-950/10 p-4 cursor-pointer hover:border-green-500/60 transition-colors"
                      onClick={() => setWinType("new")}
                      data-testid="option-new-win"
                    >
                      <p className="text-sm font-medium text-green-400 flex items-center gap-2"><Building2 className="w-4 h-4" /> New Win</p>
                      <p className="text-sm text-muted-foreground mt-1">A brand new deal we just won. Creates an active cleaning account with the walkthrough details.</p>
                    </div>
                    <div
                      className="rounded-md border border-yellow-500/30 bg-yellow-950/10 p-4 cursor-pointer hover:border-yellow-500/60 transition-colors"
                      onClick={() => setWinType("previous")}
                      data-testid="option-previous-win"
                    >
                      <p className="text-sm font-medium text-yellow-400 flex items-center gap-2"><Clock className="w-4 h-4" /> Previous Win</p>
                      <p className="text-sm text-muted-foreground mt-1">Already won before the app. Marks as won without creating a new account.</p>
                    </div>
                    <div
                      className="rounded-md border border-muted-foreground/30 bg-muted/10 p-4 cursor-pointer hover:border-muted-foreground/60 transition-colors"
                      onClick={() => setWinType("held")}
                      data-testid="option-previously-held"
                    >
                      <p className="text-sm font-medium text-muted-foreground flex items-center gap-2"><Archive className="w-4 h-4" /> Previously Held Account</p>
                      <p className="text-sm text-muted-foreground mt-1">An account we had before but lost. Creates an inactive account for historical tracking — won't affect revenue or KPIs.</p>
                    </div>
                  </div>
                ) : winType === "previous" ? (
                  <div className="rounded-md border border-yellow-500/30 bg-yellow-950/10 p-3">
                    <p className="text-sm text-yellow-400 font-medium flex items-center gap-2"><Clock className="w-4 h-4" /> Previous Win</p>
                    <p className="text-sm text-muted-foreground mt-1">This will mark "{data.facilityName}" as won without creating a new cleaning account. Use this for deals that were already won before the app.</p>
                  </div>
                ) : winType === "held" ? (
                  <div className="rounded-md border border-muted-foreground/30 bg-muted/10 p-3">
                    <p className="text-sm text-muted-foreground font-medium flex items-center gap-2"><Archive className="w-4 h-4" /> Previously Held Account</p>
                    <p className="text-sm text-muted-foreground mt-1">This will create an <strong>inactive</strong> cleaning account for "{data.facilityName}" with the walkthrough details and mark the walkthrough as lost. The account will appear greyed out and won't count toward revenue or KPIs.</p>
                  </div>
                ) : existingAccountCheck.isLoading ? (
                  <p className="text-sm text-muted-foreground">Checking for existing account...</p>
                ) : existingAccountCheck.isError ? (
                  <div className="rounded-md border border-green-500/30 bg-green-950/10 p-3">
                    <p className="text-sm text-green-400 font-medium flex items-center gap-2"><Building2 className="w-4 h-4" /> New Win</p>
                    <p className="text-sm text-muted-foreground mt-1">This will mark "{data.facilityName}" as won and create a new cleaning account with the walkthrough details.</p>
                  </div>
                ) : existingAccountCheck.data?.exists ? (
                  <div className="rounded-md border border-green-500/30 bg-green-950/10 p-3">
                    <p className="text-sm text-green-400 font-medium flex items-center gap-2"><Info className="w-4 h-4" /> Existing account found</p>
                    <p className="text-sm text-muted-foreground mt-1">An account named "{existingAccountCheck.data.account?.name}" already exists at this address. This walkthrough will be <strong>linked to the existing account</strong> instead of creating a duplicate.</p>
                  </div>
                ) : (
                  <div className="rounded-md border border-green-500/30 bg-green-950/10 p-3">
                    <p className="text-sm text-green-400 font-medium flex items-center gap-2"><Building2 className="w-4 h-4" /> New Win</p>
                    <p className="text-sm text-muted-foreground mt-1">This will mark "{data.facilityName}" as won and create a new cleaning account with the walkthrough details (facility info, POC, schedule, pricing).</p>
                  </div>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {winType && (
              <Button variant="ghost" onClick={() => setWinType(null)} className="mr-auto" data-testid="button-back-win-type">Back</Button>
            )}
            <AlertDialogCancel data-testid="button-cancel-transfer">Cancel</AlertDialogCancel>
            {winType === "previous" && (
              <AlertDialogAction
                className="bg-yellow-600 hover:bg-yellow-700 text-white"
                onClick={() => previousWinMutation.mutate()}
                disabled={previousWinMutation.isPending}
                data-testid="button-confirm-previous-win"
              >
                {previousWinMutation.isPending ? "Saving..." : "Mark as Previous Win"}
              </AlertDialogAction>
            )}
            {winType === "new" && (
              <AlertDialogAction
                className="bg-green-600 hover:bg-green-700 text-white"
                onClick={() => transferMutation.mutate({})}
                disabled={transferMutation.isPending}
                data-testid="button-confirm-transfer"
              >
                {transferMutation.isPending ? "Transferring..." : existingAccountCheck.data?.exists ? "Link to Existing Account" : "Confirm & Create Account"}
              </AlertDialogAction>
            )}
            {winType === "held" && (
              <AlertDialogAction
                className="bg-muted-foreground hover:bg-muted-foreground/80 text-white"
                onClick={() => transferMutation.mutate({ previouslyHeld: true })}
                disabled={transferMutation.isPending}
                data-testid="button-confirm-previously-held"
              >
                {transferMutation.isPending ? "Creating..." : "Record as Previously Held"}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={showWhatsAppDialog} onOpenChange={setShowWhatsAppDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <SiWhatsapp className="w-5 h-5 text-green-500" /> Send via WhatsApp
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Choose what to send:</p>
            <Button
              variant="outline"
              className="w-full justify-start text-green-600 hover:text-green-700 hover:bg-green-50 dark:hover:bg-green-950/20"
              onClick={() => sendViaWhatsApp("proposal")}
              disabled={!data.proposalShareToken}
              data-testid="button-whatsapp-proposal"
            >
              <FileText className="w-4 h-4 mr-2" /> Send Proposal PDF
              {!data.proposalShareToken && <span className="ml-auto text-xs text-muted-foreground">(not generated)</span>}
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start text-green-600 hover:text-green-700 hover:bg-green-50 dark:hover:bg-green-950/20"
              onClick={() => sendViaWhatsApp("email")}
              disabled={!data.emailBody}
              data-testid="button-whatsapp-email"
            >
              <Mail className="w-4 h-4 mr-2" /> Send Email Draft
              {!data.emailBody && <span className="ml-auto text-xs text-muted-foreground">(not generated)</span>}
            </Button>
            <Button
              className="w-full justify-start bg-green-600 hover:bg-green-700 text-white"
              onClick={() => sendViaWhatsApp("both")}
              disabled={!data.proposalShareToken || !data.emailBody}
              data-testid="button-whatsapp-both"
            >
              <Send className="w-4 h-4 mr-2" /> Send Both
              {(!data.proposalShareToken || !data.emailBody) && <span className="ml-auto text-xs text-muted-foreground">(requires both)</span>}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AttachmentsSection({ walkthroughId, attachments }: { walkthroughId: number; attachments: any[] }) {
  const { toast } = useToast();
  const fileInputRef = { current: null as HTMLInputElement | null };

  const uploadMutation = useMutation({
    mutationFn: async (files: FileList) => {
      const formData = new FormData();
      for (let i = 0; i < files.length; i++) {
        formData.append("files", files[i]);
      }
      const res = await fetch(`/api/sales/walkthroughs/${walkthroughId}/attachments`, {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!res.ok) {
        const contentType = res.headers.get("content-type") || "";
        if (contentType.includes("application/json")) {
          const data = await res.json();
          throw new Error(data.message || "Upload failed");
        }
        throw new Error(`Upload failed (${res.status})`);
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/walkthroughs", walkthroughId] });
      toast({ title: "Files uploaded successfully" });
    },
    onError: (err: any) => {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (filename: string) => {
      await apiRequest("DELETE", `/api/sales/walkthroughs/${walkthroughId}/attachments/${filename}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/walkthroughs", walkthroughId] });
      toast({ title: "Attachment deleted" });
    },
    onError: (err: any) => {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    },
  });

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const getFileIcon = (name: string) => {
    const ext = name.split(".").pop()?.toLowerCase() || "";
    if (["pdf"].includes(ext)) return <FileText className="w-4 h-4 text-red-500" />;
    if (["jpg", "jpeg", "png", "gif", "webp"].includes(ext)) return <FileText className="w-4 h-4 text-blue-500" />;
    if (["doc", "docx"].includes(ext)) return <FileText className="w-4 h-4 text-blue-700" />;
    if (["xls", "xlsx", "csv"].includes(ext)) return <FileText className="w-4 h-4 text-green-600" />;
    return <FileText className="w-4 h-4 text-muted-foreground" />;
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <CardTitle className="text-lg flex items-center gap-2"><Paperclip className="w-5 h-5" /> Attachments</CardTitle>
          <div>
            <input
              type="file"
              multiple
              accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt"
              className="hidden"
              ref={(el) => { fileInputRef.current = el; }}
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  uploadMutation.mutate(e.target.files);
                  e.target.value = "";
                }
              }}
              data-testid="input-attachment-file"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadMutation.isPending}
              data-testid="button-upload-attachment"
            >
              <Upload className="w-4 h-4 mr-1" />
              {uploadMutation.isPending ? "Uploading..." : "Upload Files"}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {attachments.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="text-no-attachments">No attachments yet.</p>
        ) : (
          <div className="space-y-2">
            {attachments.map((att: any, idx: number) => (
              <div
                key={att.filename}
                className="flex items-center gap-3 p-2 rounded-md border text-sm"
                data-testid={`attachment-item-${idx}`}
              >
                {getFileIcon(att.originalName)}
                <div className="flex-1 min-w-0">
                  <p className="truncate font-medium" data-testid={`text-attachment-name-${idx}`}>{att.originalName}</p>
                  <p className="text-xs text-muted-foreground">{formatFileSize(att.size)}</p>
                </div>
                <a
                  href={`/api/sales/walkthroughs/${walkthroughId}/attachments/${att.filename}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Button variant="ghost" size="icon" data-testid={`button-download-attachment-${idx}`}>
                    <Download className="w-4 h-4" />
                  </Button>
                </a>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => deleteMutation.mutate(att.filename)}
                  disabled={deleteMutation.isPending}
                  data-testid={`button-delete-attachment-${idx}`}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DetailRow({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground mb-0.5">{label}</dt>
      <dd className="flex items-center gap-1.5">
        {icon}
        <span>{value}</span>
      </dd>
    </div>
  );
}
