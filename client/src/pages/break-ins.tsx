import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, ClipboardList, Plus, Search, StickyNote, ChevronDown, ChevronRight, Check, X, Loader2 } from "lucide-react";
import type { BreakIn } from "@shared/schema";
import { PageError } from "@/components/page-error";

const CHECKLIST_SECTIONS = [
  {
    key: "standards_expectations",
    title: "Standards & Expectations",
    items: [
      { key: "reviewed_cleaning_scope", label: "Reviewed cleaning scope of work for this location" },
      { key: "reviewed_building_access", label: "Reviewed building access procedures (keys, codes, badges)" },
      { key: "reviewed_alarm_security", label: "Reviewed alarm/security system protocols" },
      { key: "reviewed_chemical_safety", label: "Reviewed chemical safety and SDS sheets" },
      { key: "demonstrated_equipment", label: "Demonstrated proper use of all equipment" },
      { key: "reviewed_time_expectations", label: "Reviewed time expectations and scheduling" },
      { key: "reviewed_dress_code", label: "Reviewed dress code and professional conduct" },
    ],
  },
  {
    key: "restroom_cleaning",
    title: "Restroom Cleaning Inspection",
    items: [
      { key: "toilets_urinals_disinfected", label: "Toilets and urinals cleaned and disinfected" },
      { key: "sinks_counters", label: "Sinks and countertops cleaned and sanitized" },
      { key: "mirrors_fixtures", label: "Mirrors and chrome fixtures polished" },
      { key: "floors_mopped", label: "Floors mopped and disinfected" },
      { key: "partitions_walls", label: "Partitions and walls spot-cleaned" },
      { key: "paper_products", label: "Paper products restocked (toilet paper, paper towels)" },
      { key: "soap_dispensers", label: "Soap dispensers refilled" },
      { key: "trash_emptied", label: "Trash cans emptied and liners replaced" },
      { key: "air_freshener", label: "Air freshener applied/checked" },
      { key: "urinal_mats", label: "Urinal mats/screens checked and replaced if needed" },
    ],
  },
  {
    key: "office_rooms",
    title: "Office Rooms & Work Areas",
    items: [
      { key: "desks_surfaces_dusted", label: "Desks and surfaces dusted and wiped" },
      { key: "trash_emptied", label: "Trash cans emptied and liners replaced" },
      { key: "floors_vacuumed_mopped", label: "Floors vacuumed and/or mopped" },
      { key: "glass_partitions", label: "Glass and partitions cleaned" },
      { key: "electronics_avoided", label: "Electronics properly avoided/cleaned per protocol" },
      { key: "chairs_furniture", label: "Chairs and furniture wiped down" },
      { key: "whiteboards", label: "Whiteboards cleaned (if applicable)" },
    ],
  },
  {
    key: "kitchen_break_room",
    title: "Staff Kitchen / Break Room",
    items: [
      { key: "counters_tables_wiped", label: "Counters and tables wiped and sanitized" },
      { key: "sink_cleaned", label: "Sink cleaned and sanitized" },
      { key: "appliance_exteriors", label: "Appliance exteriors wiped (microwave, fridge, etc.)" },
      { key: "floors_mopped", label: "Floors swept and mopped" },
      { key: "trash_recycling", label: "Trash and recycling emptied" },
      { key: "cabinets_handles", label: "Cabinet handles and light switches wiped" },
    ],
  },
  {
    key: "reception_entrance",
    title: "Reception & Entrance Area",
    items: [
      { key: "lobby_floors", label: "Lobby floors cleaned and polished" },
      { key: "front_desk_surfaces", label: "Front desk and surfaces dusted" },
      { key: "glass_doors", label: "Glass doors and windows cleaned" },
      { key: "waiting_area", label: "Waiting area furniture wiped and organized" },
      { key: "mats_entryway", label: "Mats vacuumed/cleaned, entryway tidy" },
    ],
  },
  {
    key: "janitorial_closet",
    title: "Janitorial Closet / Equipment Check",
    items: [
      { key: "equipment_stored", label: "Equipment properly stored and secured" },
      { key: "chemicals_labeled", label: "Chemicals properly labeled and stored" },
      { key: "closet_organized", label: "Closet organized and clean" },
      { key: "mop_heads", label: "Mop heads clean/replaced as needed" },
      { key: "inventory_noted", label: "Supply inventory noted and reported" },
    ],
  },
  {
    key: "final_quality",
    title: "Final Quality Walkthrough",
    items: [
      { key: "all_areas_reinspected", label: "All areas re-inspected for missed items" },
      { key: "building_secured", label: "Building properly secured (doors locked, windows closed)" },
      { key: "lights_alarms", label: "Lights turned off and alarm system set" },
    ],
  },
];

type ChecklistItemData = { passed: boolean; notes: string };
type SectionData = { items: Record<string, ChecklistItemData>; trainerInitials: string };
type ChecklistData = { sections: Record<string, SectionData> };

function getEmptyChecklist(): ChecklistData {
  const sections: Record<string, SectionData> = {};
  for (const section of CHECKLIST_SECTIONS) {
    const items: Record<string, ChecklistItemData> = {};
    for (const item of section.items) {
      items[item.key] = { passed: false, notes: "" };
    }
    sections[section.key] = { items, trainerInitials: "" };
  }
  return { sections };
}

type Partner = { id: number; name: string; status: string };
type Account = { id: number; name: string; address: string; city: string; state: string };

function statusColor(status: string) {
  switch (status) {
    case "completed": return "bg-green-500/20 text-green-400 border-green-500/30";
    case "approved": return "bg-blue-500/20 text-blue-400 border-blue-500/30";
    case "needs_corrections": return "bg-red-500/20 text-red-400 border-red-500/30";
    case "draft": return "bg-yellow-500/20 text-yellow-400 border-yellow-500/30";
    default: return "bg-muted text-muted-foreground";
  }
}

function statusLabel(status: string) {
  switch (status) {
    case "completed": return "Completed";
    case "approved": return "Approved";
    case "needs_corrections": return "Needs Corrections";
    case "draft": return "Draft";
    case "scheduled": return "Scheduled";
    default: return status;
  }
}

export default function BreakInsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [view, setView] = useState<"list" | "form" | "detail">(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("view") ? "detail" : "list";
  });
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const viewId = params.get("view");
    return viewId ? parseInt(viewId, 10) : null;
  });

  useEffect(() => {
    if (view === "list") {
      const url = new URL(window.location.href);
      url.searchParams.delete("view");
      window.history.replaceState({}, "", url.pathname);
    }
  }, [view]);
  const [editId, setEditId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const { data: breakIns, isLoading, isError, error, refetch } = useQuery<(BreakIn & { trainerName?: string; accountName?: string })[]>({
    queryKey: ["/api/break-ins"],
  });

  const { data: partners } = useQuery<Partner[]>({
    queryKey: ["/api/partners"],
  });

  const { data: accounts } = useQuery<Account[]>({
    queryKey: ["/api/cleaning-accounts"],
  });

  const filtered = breakIns?.filter(bi => {
    if (statusFilter !== "all" && bi.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return bi.partnerName.toLowerCase().includes(q) || bi.locationName.toLowerCase().includes(q) || bi.managerName.toLowerCase().includes(q);
    }
    return true;
  });

  if (view === "form") {
    return (
      <BreakInForm
        editId={editId}
        partners={partners || []}
        accounts={accounts || []}
        user={user}
        onBack={() => { setView("list"); setEditId(null); }}
        onSaved={(id) => { setView("detail"); setSelectedId(id); setEditId(null); }}
      />
    );
  }

  if (view === "detail" && selectedId) {
    return (
      <BreakInDetail
        id={selectedId}
        isAdmin={user?.role === "admin"}
        onBack={() => { setView("list"); setSelectedId(null); }}
        onEdit={(id) => { setEditId(id); setView("form"); }}
      />
    );
  }

  if (isError) {
    return <PageError message={error?.message} onRetry={refetch} />;
  }

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-4" data-testid="page-break-ins">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-xl font-bold flex items-center gap-2">
          <ClipboardList className="w-5 h-5 text-primary" />
          Break-Ins
        </h1>
        <Button onClick={() => { setEditId(null); setView("form"); }} data-testid="button-submit-breakin">
          <Plus className="w-4 h-4 mr-1" /> Submit Break-In
        </Button>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search partner, account, trainer..."
            className="pl-9"
            data-testid="input-breakin-search"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[180px]" data-testid="select-breakin-status-filter">
            <SelectValue placeholder="Filter by status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
            <SelectItem value="needs_corrections">Needs Corrections</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="text-center py-10 text-muted-foreground">Loading break-ins...</div>
      ) : !filtered?.length ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            No break-ins found. Click "Submit Break-In" to create one.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map(bi => (
            <Card
              key={bi.id}
              className="cursor-pointer hover:border-primary/50 transition-colors"
              onClick={() => { setSelectedId(bi.id); setView("detail"); }}
              data-testid={`card-breakin-${bi.id}`}
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-4 flex-wrap">
                    <span className="text-sm font-medium" data-testid={`text-breakin-date-${bi.id}`}>{bi.date}</span>
                    <span className="text-sm" data-testid={`text-breakin-partner-${bi.id}`}>{bi.partnerName}</span>
                    <span className="text-sm text-muted-foreground">{bi.accountName || bi.locationName}</span>
                    <span className="text-xs text-muted-foreground">{bi.trainerName || bi.managerName}</span>
                  </div>
                  <Badge variant="outline" className={statusColor(bi.status)} data-testid={`badge-breakin-status-${bi.id}`}>
                    {statusLabel(bi.status)}
                  </Badge>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function BreakInForm({
  editId,
  partners,
  accounts,
  user,
  onBack,
  onSaved,
}: {
  editId: number | null;
  partners: Partner[];
  accounts: Account[];
  user: any;
  onBack: () => void;
  onSaved: (id: number) => void;
}) {
  const { toast } = useToast();
  const isEdit = !!editId;

  const { data: existingData } = useQuery<BreakIn>({
    queryKey: ["/api/break-ins", editId],
    enabled: isEdit,
  });

  const [partnerId, setPartnerId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [trainerName, setTrainerName] = useState(user?.name || "");
  const [checklist, setChecklist] = useState<ChecklistData>(getEmptyChecklist());
  const [commentsCorrections, setCommentsCorrections] = useState("");
  const [managerSignature, setManagerSignature] = useState("");
  const [dateApproved, setDateApproved] = useState("");
  const [expandedNotes, setExpandedNotes] = useState<Set<string>>(new Set());
  const [loaded, setLoaded] = useState(false);

  if (isEdit && existingData && !loaded) {
    setPartnerId(existingData.partnerId?.toString() || "");
    setAccountId(existingData.accountId?.toString() || "");
    setDate(existingData.date);
    setTrainerName(existingData.managerName);
    const existing = existingData.checklistData as ChecklistData;
    if (existing?.sections) {
      const merged = getEmptyChecklist();
      for (const sKey of Object.keys(merged.sections)) {
        if (existing.sections[sKey]) {
          merged.sections[sKey].trainerInitials = existing.sections[sKey].trainerInitials || "";
          for (const iKey of Object.keys(merged.sections[sKey].items)) {
            if (existing.sections[sKey].items?.[iKey]) {
              merged.sections[sKey].items[iKey] = existing.sections[sKey].items[iKey];
            }
          }
        }
      }
      setChecklist(merged);
    }
    setCommentsCorrections(existingData.commentsCorrections || "");
    setManagerSignature(existingData.managerSignature || "");
    setDateApproved(existingData.dateApproved || "");
    setLoaded(true);
  }

  const toggleNote = (sectionKey: string, itemKey: string) => {
    const key = `${sectionKey}.${itemKey}`;
    setExpandedNotes(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const updateItem = (sectionKey: string, itemKey: string, field: "passed" | "notes", value: any) => {
    setChecklist(prev => ({
      ...prev,
      sections: {
        ...prev.sections,
        [sectionKey]: {
          ...prev.sections[sectionKey],
          items: {
            ...prev.sections[sectionKey].items,
            [itemKey]: { ...prev.sections[sectionKey].items[itemKey], [field]: value },
          },
        },
      },
    }));
  };

  const updateInitials = (sectionKey: string, value: string) => {
    setChecklist(prev => ({
      ...prev,
      sections: {
        ...prev.sections,
        [sectionKey]: { ...prev.sections[sectionKey], trainerInitials: value },
      },
    }));
  };

  const selectedPartner = partners.find(p => p.id.toString() === partnerId);
  const selectedAccount = accounts.find(a => a.id.toString() === accountId);

  const buildPayload = (status: string) => ({
    date,
    managerName: trainerName,
    partnerId: partnerId ? Number(partnerId) : null,
    partnerName: selectedPartner?.name || "",
    accountId: accountId ? Number(accountId) : null,
    locationName: selectedAccount?.name || "",
    trainerUserId: user?.id,
    checklistData: checklist,
    commentsCorrections,
    managerSignature,
    dateApproved,
    status,
  });

  const saveMutation = useMutation({
    mutationFn: async (status: string) => {
      const payload = buildPayload(status);
      if (isEdit) {
        const res = await apiRequest("PATCH", `/api/break-ins/${editId}`, payload);
        return res.json();
      }
      const res = await apiRequest("POST", "/api/break-ins", payload);
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/break-ins"] });
      toast({ title: isEdit ? "Break-in updated" : "Break-in saved" });
      onSaved(data.id);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const canSubmit = !!partnerId && !!accountId && !!trainerName;

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-6" data-testid="form-breakin">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onBack} data-testid="button-breakin-back">
          <ArrowLeft className="w-4 h-4 mr-1" /> Back
        </Button>
        <h1 className="text-xl font-bold">{isEdit ? "Edit Break-In" : "Submit Break-In"}</h1>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Header Information</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium mb-1 block">Partner (Subcontractor) *</label>
              <Select value={partnerId} onValueChange={setPartnerId}>
                <SelectTrigger data-testid="select-breakin-partner">
                  <SelectValue placeholder="Select a partner..." />
                </SelectTrigger>
                <SelectContent>
                  {partners.map(p => (
                    <SelectItem key={p.id} value={p.id.toString()} data-testid={`select-breakin-partner-${p.id}`}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Account / Location *</label>
              <Select value={accountId} onValueChange={setAccountId}>
                <SelectTrigger data-testid="select-breakin-account">
                  <SelectValue placeholder="Select an account..." />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map(a => (
                    <SelectItem key={a.id} value={a.id.toString()} data-testid={`select-breakin-account-${a.id}`}>
                      {a.name} — {a.city}, {a.state}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Trainer (Ops Manager)</label>
              <Input
                value={trainerName}
                onChange={e => setTrainerName(e.target.value)}
                readOnly={user?.role !== "admin"}
                data-testid="input-breakin-trainer"
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Date</label>
              <Input type="date" value={date} onChange={e => setDate(e.target.value)} data-testid="input-breakin-date" />
            </div>
          </div>
        </CardContent>
      </Card>

      {CHECKLIST_SECTIONS.map(section => (
        <Card key={section.key}>
          <CardHeader>
            <CardTitle className="text-base">{section.title}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {section.items.map(item => {
              const noteKey = `${section.key}.${item.key}`;
              const isNoteOpen = expandedNotes.has(noteKey);
              const itemData = checklist.sections[section.key]?.items[item.key];
              return (
                <div key={item.key} className="space-y-1">
                  <div className="flex items-center gap-3">
                    <Checkbox
                      checked={itemData?.passed || false}
                      onCheckedChange={(v) => updateItem(section.key, item.key, "passed", !!v)}
                      data-testid={`checkbox-${section.key}-${item.key}`}
                    />
                    <span className="text-sm flex-1">{item.label}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-muted-foreground"
                      onClick={() => toggleNote(section.key, item.key)}
                      data-testid={`button-note-${section.key}-${item.key}`}
                    >
                      <StickyNote className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                  {isNoteOpen && (
                    <div className="ml-8">
                      <Input
                        value={itemData?.notes || ""}
                        onChange={e => updateItem(section.key, item.key, "notes", e.target.value)}
                        placeholder="Add notes..."
                        className="h-8 text-sm"
                        data-testid={`input-note-${section.key}-${item.key}`}
                      />
                    </div>
                  )}
                </div>
              );
            })}
            <div className="pt-3 border-t mt-3">
              <label className="text-xs font-medium text-muted-foreground block mb-1">Trainer Initials</label>
              <Input
                value={checklist.sections[section.key]?.trainerInitials || ""}
                onChange={e => updateInitials(section.key, e.target.value)}
                className="w-32 h-8 text-sm"
                placeholder="Initials"
                data-testid={`input-initials-${section.key}`}
              />
            </div>
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardHeader><CardTitle className="text-base">Comments / Corrections</CardTitle></CardHeader>
        <CardContent>
          <Textarea
            value={commentsCorrections}
            onChange={e => setCommentsCorrections(e.target.value)}
            placeholder="Enter any comments or corrections..."
            rows={4}
            data-testid="textarea-comments-corrections"
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Signature & Approval</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-1 block">Operations Manager Signature</label>
            <Input
              value={managerSignature}
              onChange={e => setManagerSignature(e.target.value)}
              placeholder="Type your name as signature"
              data-testid="input-manager-signature"
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-1 block">Date Approved</label>
            <Input
              type="date"
              value={dateApproved}
              onChange={e => setDateApproved(e.target.value)}
              data-testid="input-date-approved"
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex gap-3 justify-end pb-8">
        <Button
          variant="outline"
          onClick={() => saveMutation.mutate("draft")}
          disabled={saveMutation.isPending || !canSubmit}
          data-testid="button-save-draft"
        >
          {saveMutation.isPending ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null}
          Save as Draft
        </Button>
        <Button
          onClick={() => saveMutation.mutate("completed")}
          disabled={saveMutation.isPending || !canSubmit}
          data-testid="button-submit-breakin-form"
        >
          {saveMutation.isPending ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Check className="w-4 h-4 mr-1" />}
          Submit
        </Button>
      </div>
    </div>
  );
}

function BreakInDetail({
  id,
  isAdmin,
  onBack,
  onEdit,
}: {
  id: number;
  isAdmin: boolean;
  onBack: () => void;
  onEdit: (id: number) => void;
}) {
  const { toast } = useToast();
  const { data, isLoading } = useQuery<BreakIn & { trainerName?: string; accountName?: string; resolvedPartnerName?: string }>({
    queryKey: ["/api/break-ins", id],
  });

  const statusMutation = useMutation({
    mutationFn: async (status: string) => {
      await apiRequest("PATCH", `/api/break-ins/${id}`, { status });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/break-ins"] });
      queryClient.invalidateQueries({ queryKey: ["/api/break-ins", id] });
      toast({ title: "Status updated" });
    },
  });

  if (isLoading) return <div className="p-6 text-center text-muted-foreground">Loading...</div>;
  if (!data) return <div className="p-6 text-center text-muted-foreground">Break-in not found</div>;

  const checklistData = data.checklistData as ChecklistData;
  const sections = checklistData?.sections || {};

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-4" data-testid="detail-breakin">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={onBack} data-testid="button-detail-back">
            <ArrowLeft className="w-4 h-4 mr-1" /> Back
          </Button>
          <h1 className="text-xl font-bold">Break-In Details</h1>
          <Badge variant="outline" className={statusColor(data.status)}>{statusLabel(data.status)}</Badge>
        </div>
        <div className="flex gap-2">
          {isAdmin && data.status === "completed" && (
            <>
              <Button size="sm" onClick={() => statusMutation.mutate("approved")} data-testid="button-approve-breakin">
                <Check className="w-4 h-4 mr-1" /> Approve
              </Button>
              <Button size="sm" variant="destructive" onClick={() => statusMutation.mutate("needs_corrections")} data-testid="button-needs-corrections">
                <X className="w-4 h-4 mr-1" /> Needs Corrections
              </Button>
            </>
          )}
          <Button size="sm" variant="outline" onClick={() => onEdit(id)} data-testid="button-edit-breakin">
            Edit
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="p-4 grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <span className="text-xs text-muted-foreground block">Date</span>
            <span className="text-sm font-medium" data-testid="text-detail-date">{data.date}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">Partner</span>
            <span className="text-sm font-medium" data-testid="text-detail-partner">{data.resolvedPartnerName || data.partnerName}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">Account</span>
            <span className="text-sm font-medium" data-testid="text-detail-account">{data.accountName || data.locationName}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">Trainer</span>
            <span className="text-sm font-medium" data-testid="text-detail-trainer">{data.trainerName || data.managerName}</span>
          </div>
        </CardContent>
      </Card>

      {CHECKLIST_SECTIONS.map(section => {
        const sData = sections[section.key];
        if (!sData) return null;
        const total = section.items.length;
        const passed = section.items.filter(i => sData.items?.[i.key]?.passed).length;
        return (
          <Card key={section.key}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center justify-between">
                <span>{section.title}</span>
                <Badge variant="outline" className={passed === total ? "bg-green-500/20 text-green-400" : "bg-yellow-500/20 text-yellow-400"}>
                  {passed}/{total}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {section.items.map(item => {
                const iData = sData.items?.[item.key];
                return (
                  <div key={item.key} className="flex items-start gap-3">
                    <div className={`w-5 h-5 rounded flex items-center justify-center text-xs mt-0.5 ${iData?.passed ? "bg-green-500/20 text-green-400" : "bg-muted text-muted-foreground"}`}>
                      {iData?.passed ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                    </div>
                    <div className="flex-1">
                      <span className="text-sm">{item.label}</span>
                      {iData?.notes && <p className="text-xs text-muted-foreground mt-0.5">{iData.notes}</p>}
                    </div>
                  </div>
                );
              })}
              {sData.trainerInitials && (
                <div className="pt-2 border-t mt-2">
                  <span className="text-xs text-muted-foreground">Trainer Initials: </span>
                  <span className="text-sm font-medium">{sData.trainerInitials}</span>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      {data.commentsCorrections && (
        <Card>
          <CardHeader><CardTitle className="text-base">Comments / Corrections</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-wrap">{data.commentsCorrections}</p>
          </CardContent>
        </Card>
      )}

      {(data.managerSignature || data.dateApproved) && (
        <Card>
          <CardHeader><CardTitle className="text-base">Signature & Approval</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {data.managerSignature && (
              <div>
                <span className="text-xs text-muted-foreground block">Operations Manager Signature</span>
                <span className="text-sm font-medium italic">{data.managerSignature}</span>
              </div>
            )}
            {data.dateApproved && (
              <div>
                <span className="text-xs text-muted-foreground block">Date Approved</span>
                <span className="text-sm font-medium">{data.dateApproved}</span>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
