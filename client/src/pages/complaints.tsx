import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  AlertTriangle, Plus, ArrowLeft, Pencil, Trash2, Calendar, Building2,
  User, FileText, CheckCircle, Clock, XCircle, Search, ArrowUpDown
} from "lucide-react";
import type { Complaint, CleaningAccount, Partner } from "@shared/schema";
import { PageError } from "@/components/page-error";

export default function ComplaintsPage() {
  const [view, setView] = useState<"list" | "detail" | "add">("list");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  if (view === "add") {
    return <AddComplaintView onBack={() => setView("list")} onCreated={(id) => { setSelectedId(id); setView("detail"); }} />;
  }

  if (view === "detail" && selectedId) {
    return <ComplaintDetailView id={selectedId} onBack={() => { setSelectedId(null); setView("list"); }} />;
  }

  return <ComplaintListView
    onAdd={() => setView("add")}
    onSelect={(id) => { setSelectedId(id); setView("detail"); }}
  />;
}

function ComplaintListView({ onAdd, onSelect }: { onAdd: () => void; onSelect: (id: number) => void }) {
  const { data: complaintsList, isLoading, isError, error, refetch } = useQuery<Complaint[]>({ queryKey: ["/api/complaints"] });
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

  const openCount = (complaintsList || []).filter(c => c.status === "open").length;
  const resolvedCount = (complaintsList || []).filter(c => c.status === "resolved").length;
  const totalCount = (complaintsList || []).length;

  const sortedComplaints = useMemo(() => {
    if (!complaintsList) return [];
    return [...complaintsList].sort((a, b) => {
      const cmp = new Date(a.dateOfComplaint || 0).getTime() - new Date(b.dateOfComplaint || 0).getTime();
      return sortDirection === "asc" ? cmp : -cmp;
    });
  }, [complaintsList, sortDirection]);

  const severityColor = (severity: string) => {
    switch (severity) {
      case "high": return "text-red-500";
      case "medium": return "text-orange-500";
      case "low": return "text-yellow-500";
      default: return "text-muted-foreground";
    }
  };

  const statusIcon = (status: string) => {
    switch (status) {
      case "open": return <Clock className="w-3.5 h-3.5 text-orange-500" />;
      case "in_progress": return <AlertTriangle className="w-3.5 h-3.5 text-yellow-500" />;
      case "resolved": return <CheckCircle className="w-3.5 h-3.5 text-green-500" />;
      case "closed": return <XCircle className="w-3.5 h-3.5 text-muted-foreground" />;
      default: return null;
    }
  };

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-complaints-title">
            <AlertTriangle className="w-6 h-6 text-primary" />
            Complaints
          </h1>
          <p className="text-muted-foreground mt-1">Track and manage complaints across accounts</p>
        </div>
        <div className="flex items-center gap-2">
          <ArrowUpDown className="w-4 h-4 text-muted-foreground" />
          <Select value={sortDirection} onValueChange={(v) => setSortDirection(v as "asc" | "desc")}>
            <SelectTrigger className="w-[160px]" data-testid="select-sort-direction">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="asc">Oldest First</SelectItem>
              <SelectItem value="desc">Newest First</SelectItem>
            </SelectContent>
          </Select>
          <Button onClick={onAdd} data-testid="button-new-complaint">
            <Plus className="w-4 h-4 mr-2" />
            New Complaint
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card data-testid="stat-total-complaints">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <AlertTriangle className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground font-medium">Total</span>
            </div>
            <p className="text-2xl font-bold">{totalCount}</p>
          </CardContent>
        </Card>
        <Card data-testid="stat-open-complaints">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <Clock className="w-4 h-4 text-orange-500" />
              <span className="text-xs text-muted-foreground font-medium">Open</span>
            </div>
            <p className="text-2xl font-bold text-orange-500">{openCount}</p>
          </CardContent>
        </Card>
        <Card data-testid="stat-resolved-complaints">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <CheckCircle className="w-4 h-4 text-green-500" />
              <span className="text-xs text-muted-foreground font-medium">Resolved</span>
            </div>
            <p className="text-2xl font-bold text-green-500">{resolvedCount}</p>
          </CardContent>
        </Card>
      </div>

      {isError ? (
        <PageError message={error?.message} onRetry={refetch} />
      ) : isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full" />)}
        </div>
      ) : !sortedComplaints?.length ? (
        <Card>
          <CardContent className="p-12 text-center">
            <AlertTriangle className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
            <h3 className="text-lg font-semibold mb-1">No complaints yet</h3>
            <p className="text-muted-foreground mb-4">When complaints come in, log them here to track resolution</p>
            <Button onClick={onAdd} data-testid="button-add-first-complaint">
              <Plus className="w-4 h-4 mr-2" />
              New Complaint
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {sortedComplaints.map(complaint => (
            <Card
              key={complaint.id}
              className="cursor-pointer hover:border-primary/50 transition-colors"
              onClick={() => onSelect(complaint.id)}
              data-testid={`card-complaint-${complaint.id}`}
            >
              <CardContent className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-5 h-5 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold truncate" data-testid={`text-complaint-type-${complaint.id}`}>
                        {complaint.complaintType}
                      </h3>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground mt-0.5">
                        <span className="flex items-center gap-1">
                          <Building2 className="w-3 h-3" />
                          {complaint.accountName}
                        </span>
                        <span className="flex items-center gap-1">
                          <User className="w-3 h-3" />
                          {complaint.partnerName}
                        </span>
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {complaint.dateOfComplaint}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <Badge variant="outline" className={severityColor(complaint.severity)}>
                      {complaint.severity}
                    </Badge>
                    <div className="flex items-center gap-1.5">
                      {statusIcon(complaint.status)}
                      <Badge variant={complaint.status === "open" ? "default" : complaint.status === "resolved" ? "secondary" : "outline"}>
                        {complaint.status.replace("_", " ")}
                      </Badge>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function AccountSearchSelect({ value, onChange }: { value: { id: number | null; name: string }; onChange: (val: { id: number | null; name: string }) => void }) {
  const { data: accounts } = useQuery<CleaningAccount[]>({ queryKey: ["/api/cleaning-accounts"] });
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);

  const filtered = useMemo(() => {
    if (!accounts) return [];
    if (!search) return accounts;
    const lower = search.toLowerCase();
    return accounts.filter(a =>
      a.name.toLowerCase().includes(lower) ||
      (a.city && a.city.toLowerCase().includes(lower)) ||
      (a.address && a.address.toLowerCase().includes(lower))
    );
  }, [accounts, search]);

  return (
    <div className="relative">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          data-testid="input-complaint-account-search"
          className="pl-9"
          placeholder="Search accounts..."
          value={value.name || search}
          onChange={e => {
            setSearch(e.target.value);
            if (value.name) onChange({ id: null, name: "" });
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
        />
      </div>
      {open && filtered.length > 0 && !value.id && (
        <div className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-lg max-h-48 overflow-y-auto">
          {filtered.map(account => (
            <button
              key={account.id}
              type="button"
              className="w-full text-left px-3 py-2 hover:bg-accent text-sm flex items-center gap-2"
              data-testid={`option-account-${account.id}`}
              onClick={() => {
                onChange({ id: account.id, name: account.name });
                setSearch("");
                setOpen(false);
              }}
            >
              <Building2 className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <span className="truncate">{account.name}</span>
              {account.city && account.state && (
                <span className="text-xs text-muted-foreground ml-auto shrink-0">{account.city}, {account.state}</span>
              )}
            </button>
          ))}
        </div>
      )}
      {open && filtered.length === 0 && search && !value.id && (
        <div className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-lg p-3 text-sm text-muted-foreground">
          No accounts found
        </div>
      )}
    </div>
  );
}

function PartnerSearchSelect({ value, onChange }: { value: { id: number | null; name: string }; onChange: (val: { id: number | null; name: string }) => void }) {
  const { data: partnersList } = useQuery<Partner[]>({ queryKey: ["/api/partners"] });
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);

  const filtered = useMemo(() => {
    if (!partnersList) return [];
    if (!search) return partnersList;
    const lower = search.toLowerCase();
    return partnersList.filter(p => p.name.toLowerCase().includes(lower));
  }, [partnersList, search]);

  return (
    <div className="relative">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          data-testid="input-complaint-partner-search"
          className="pl-9"
          placeholder="Search partners..."
          value={value.name || search}
          onChange={e => {
            setSearch(e.target.value);
            if (value.name) onChange({ id: null, name: "" });
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
        />
      </div>
      {open && filtered.length > 0 && !value.id && (
        <div className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-lg max-h-48 overflow-y-auto">
          {filtered.map(partner => (
            <button
              key={partner.id}
              type="button"
              className="w-full text-left px-3 py-2 hover:bg-accent text-sm flex items-center gap-2"
              data-testid={`option-partner-${partner.id}`}
              onClick={() => {
                onChange({ id: partner.id, name: partner.name });
                setSearch("");
                setOpen(false);
              }}
            >
              <User className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <span className="truncate">{partner.name}</span>
            </button>
          ))}
        </div>
      )}
      {open && filtered.length === 0 && search && !value.id && (
        <div className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-lg p-3 text-sm text-muted-foreground">
          No partners found
        </div>
      )}
    </div>
  );
}

function AddComplaintView({ onBack, onCreated }: { onBack: () => void; onCreated: (id: number) => void }) {
  const { toast } = useToast();
  const [form, setForm] = useState({
    dateOfComplaint: new Date().toISOString().split("T")[0],
    complaintType: "",
    severity: "medium",
    description: "",
    status: "open",
    resolutionNotes: "",
  });
  const [account, setAccount] = useState<{ id: number | null; name: string }>({ id: null, name: "" });
  const [partner, setPartner] = useState<{ id: number | null; name: string }>({ id: null, name: "" });

  const { data: allAccounts } = useQuery<CleaningAccount[]>({ queryKey: ["/api/cleaning-accounts"] });
  const { data: allPartners } = useQuery<Partner[]>({ queryKey: ["/api/partners"] });

  const handleAccountChange = (val: { id: number | null; name: string }) => {
    setAccount(val);
    if (val.id && allAccounts && allPartners) {
      const acct = allAccounts.find(a => a.id === val.id);
      if (acct && acct.partnerId) {
        const p = allPartners.find(pt => pt.id === acct.partnerId);
        if (p) setPartner({ id: p.id, name: p.name });
      }
    }
  };

  const mutation = useMutation({
    mutationFn: async () => {
      const payload = {
        ...form,
        accountId: account.id,
        accountName: account.name,
        partnerId: partner.id,
        partnerName: partner.name,
      };
      const res = await apiRequest("POST", "/api/complaints", payload);
      return res.json();
    },
    onSuccess: (data: Complaint) => {
      queryClient.invalidateQueries({ queryKey: ["/api/complaints"] });
      toast({ title: "Complaint logged!" });
      onCreated(data.id);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const update = (field: string, value: string) => setForm(f => ({ ...f, [field]: value }));

  const canSubmit = form.complaintType.trim() && form.description.trim() && account.name.trim() && partner.name.trim();

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={onBack} data-testid="button-back-add-complaint">
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div>
          <h1 className="text-xl font-bold">New Complaint</h1>
          <p className="text-sm text-muted-foreground">Log a new complaint</p>
        </div>
      </div>

      <form onSubmit={(e) => { e.preventDefault(); mutation.mutate(); }} className="space-y-6">
        <Card>
          <CardHeader><CardTitle className="text-base">Complaint Details</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Date of Complaint *</Label>
                <Input data-testid="input-complaint-date" type="date" value={form.dateOfComplaint} onChange={e => update("dateOfComplaint", e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label>Complaint Type *</Label>
                <Select value={form.complaintType} onValueChange={v => update("complaintType", v)}>
                  <SelectTrigger data-testid="select-complaint-type"><SelectValue placeholder="Select type" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Quality Issue">Quality Issue</SelectItem>
                    <SelectItem value="Missed Cleaning">Missed Cleaning</SelectItem>
                    <SelectItem value="Damage">Damage</SelectItem>
                    <SelectItem value="Late Arrival">Late Arrival</SelectItem>
                    <SelectItem value="Unprofessional Conduct">Unprofessional Conduct</SelectItem>
                    <SelectItem value="Supplies Issue">Supplies Issue</SelectItem>
                    <SelectItem value="Communication">Communication</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Account *</Label>
              <AccountSearchSelect value={account} onChange={handleAccountChange} />
            </div>

            <div className="space-y-2">
              <Label>Partner *</Label>
              <PartnerSearchSelect value={partner} onChange={setPartner} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Severity</Label>
                <Select value={form.severity} onValueChange={v => update("severity", v)}>
                  <SelectTrigger data-testid="select-complaint-severity"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Status</Label>
                <Select value={form.status} onValueChange={v => update("status", v)}>
                  <SelectTrigger data-testid="select-complaint-status"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="open">Open</SelectItem>
                    <SelectItem value="in_progress">In Progress</SelectItem>
                    <SelectItem value="resolved">Resolved</SelectItem>
                    <SelectItem value="closed">Closed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Description *</Label>
              <Textarea data-testid="input-complaint-description" value={form.description} onChange={e => update("description", e.target.value)} placeholder="Describe the complaint in detail..." rows={4} required />
            </div>

            <div className="space-y-2">
              <Label>Resolution Notes</Label>
              <Textarea data-testid="input-complaint-resolution" value={form.resolutionNotes} onChange={e => update("resolutionNotes", e.target.value)} placeholder="How was this resolved? (optional)" rows={3} />
            </div>
          </CardContent>
        </Card>

        <div className="flex gap-3">
          <Button type="submit" disabled={mutation.isPending || !canSubmit} data-testid="button-submit-complaint">
            {mutation.isPending ? "Submitting..." : "Log Complaint"}
          </Button>
          <Button type="button" variant="outline" onClick={onBack}>Cancel</Button>
        </div>
      </form>
    </div>
  );
}

function ComplaintDetailView({ id, onBack }: { id: number; onBack: () => void }) {
  const { toast } = useToast();
  const { data: complaint, isLoading } = useQuery<Complaint>({
    queryKey: ["/api/complaints", id],
    queryFn: async () => {
      const res = await fetch(`/api/complaints/${id}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch complaint");
      return res.json();
    },
  });
  const [editing, setEditing] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [editForm, setEditForm] = useState<Record<string, any>>({});

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", `/api/complaints/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/complaints"] });
      toast({ title: "Complaint deleted" });
      onBack();
    },
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("PATCH", `/api/complaints/${id}`, editForm);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/complaints", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/complaints"] });
      toast({ title: "Complaint updated" });
      setEditing(false);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  if (isLoading) return <div className="p-3 sm:p-4 md:p-6 max-w-4xl mx-auto"><Skeleton className="h-96 w-full" /></div>;
  if (!complaint) return null;

  const startEdit = () => {
    setEditForm({
      dateOfComplaint: complaint.dateOfComplaint || "",
      complaintType: complaint.complaintType || "",
      severity: complaint.severity || "medium",
      description: complaint.description || "",
      status: complaint.status || "open",
      resolutionNotes: complaint.resolutionNotes || "",
    });
    setEditing(true);
  };

  const editUpdate = (field: string, value: string) => setEditForm(f => ({ ...f, [field]: value }));

  const severityColor = (s: string) => {
    switch (s) {
      case "high": return "text-red-500 border-red-500/50";
      case "medium": return "text-orange-500 border-orange-500/50";
      case "low": return "text-yellow-500 border-yellow-500/50";
      default: return "";
    }
  };

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} data-testid="button-back-complaint-detail">
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-xl font-bold" data-testid="text-complaint-detail-type">{complaint.complaintType}</h1>
            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              <Badge variant={complaint.status === "open" ? "default" : complaint.status === "resolved" ? "secondary" : "outline"}>
                {complaint.status.replace("_", " ")}
              </Badge>
              <Badge variant="outline" className={severityColor(complaint.severity)}>
                {complaint.severity} severity
              </Badge>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={startEdit} data-testid="button-edit-complaint">
            <Pencil className="w-4 h-4 mr-2" />
            Edit
          </Button>
          <Button variant="destructive" size="icon" onClick={() => setShowDelete(true)} data-testid="button-delete-complaint">
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><FileText className="w-4 h-4" /> Complaint Info</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
              Date: {complaint.dateOfComplaint}
            </p>
            <p className="flex items-center gap-2">
              <Building2 className="w-3.5 h-3.5 text-muted-foreground" />
              Account: {complaint.accountName}
            </p>
            <p className="flex items-center gap-2">
              <User className="w-3.5 h-3.5 text-muted-foreground" />
              Partner: {complaint.partnerName}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> Description</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-wrap">{complaint.description}</p>
          </CardContent>
        </Card>
      </div>

      {complaint.resolutionNotes && (
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><CheckCircle className="w-4 h-4 text-green-500" /> Resolution Notes</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-wrap">{complaint.resolutionNotes}</p>
          </CardContent>
        </Card>
      )}

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Complaint</DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); updateMutation.mutate(); }} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Date</Label>
                <Input data-testid="edit-complaint-date" type="date" value={editForm.dateOfComplaint || ""} onChange={e => editUpdate("dateOfComplaint", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Type</Label>
                <Select value={editForm.complaintType || ""} onValueChange={v => editUpdate("complaintType", v)}>
                  <SelectTrigger data-testid="edit-complaint-type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Quality Issue">Quality Issue</SelectItem>
                    <SelectItem value="Missed Cleaning">Missed Cleaning</SelectItem>
                    <SelectItem value="Damage">Damage</SelectItem>
                    <SelectItem value="Late Arrival">Late Arrival</SelectItem>
                    <SelectItem value="Unprofessional Conduct">Unprofessional Conduct</SelectItem>
                    <SelectItem value="Supplies Issue">Supplies Issue</SelectItem>
                    <SelectItem value="Communication">Communication</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Severity</Label>
                <Select value={editForm.severity || "medium"} onValueChange={v => editUpdate("severity", v)}>
                  <SelectTrigger data-testid="edit-complaint-severity"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Status</Label>
                <Select value={editForm.status || "open"} onValueChange={v => editUpdate("status", v)}>
                  <SelectTrigger data-testid="edit-complaint-status"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="open">Open</SelectItem>
                    <SelectItem value="in_progress">In Progress</SelectItem>
                    <SelectItem value="resolved">Resolved</SelectItem>
                    <SelectItem value="closed">Closed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea data-testid="edit-complaint-description" value={editForm.description || ""} onChange={e => editUpdate("description", e.target.value)} rows={4} />
            </div>
            <div className="space-y-2">
              <Label>Resolution Notes</Label>
              <Textarea data-testid="edit-complaint-resolution" value={editForm.resolutionNotes || ""} onChange={e => editUpdate("resolutionNotes", e.target.value)} rows={3} />
            </div>
            <div className="flex gap-3">
              <Button type="submit" disabled={updateMutation.isPending} data-testid="button-save-complaint-edit">
                {updateMutation.isPending ? "Saving..." : "Save Changes"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={showDelete} onOpenChange={setShowDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Complaint</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">Are you sure you want to delete this complaint? This cannot be undone.</p>
          <div className="flex gap-3 mt-4">
            <Button variant="destructive" onClick={() => deleteMutation.mutate()} disabled={deleteMutation.isPending} data-testid="button-confirm-delete-complaint">
              {deleteMutation.isPending ? "Deleting..." : "Delete"}
            </Button>
            <Button variant="outline" onClick={() => setShowDelete(false)}>Cancel</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
