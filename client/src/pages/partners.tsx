import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ClickToCall } from "@/components/click-to-call";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import {
  Users, Plus, ArrowLeft, Pencil, Trash2, Phone, Mail, MapPin, Calendar, User, FileText, Building2, Bell
} from "lucide-react";
import { CallHistoryCard } from "@/components/call-history-card";
import { ClipboardCheck } from "lucide-react";
import { PageError } from "@/components/page-error";
import type { Partner, CleaningAccount, BreakIn } from "@shared/schema";

type MyPermissions = { isAdmin: boolean; access: Record<string, Record<string, string>> };
type NotificationPref = { id: number; userId: number; eventType: string; enabled: boolean; userName: string };
const EVENT_TYPES = [
  { key: "questionnaire_submitted", label: "Questionnaire Submitted" },
  { key: "walkthrough_uploaded", label: "Walkthrough Uploaded" },
  { key: "clean_started", label: "Clean Started" },
  { key: "clean_ended", label: "Clean Ended" },
];

export default function PartnersPage() {
  const [view, setView] = useState<"list" | "detail" | "add">("list");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  if (view === "add") {
    return <AddPartnerView onBack={() => setView("list")} onCreated={(id) => { setSelectedId(id); setView("detail"); }} />;
  }

  if (view === "detail" && selectedId) {
    return <PartnerDetailView id={selectedId} onBack={() => { setSelectedId(null); setView("list"); }} />;
  }

  return <PartnerListView
    onAdd={() => setView("add")}
    onSelect={(id) => { setSelectedId(id); setView("detail"); }}
  />;
}

function PartnerListView({ onAdd, onSelect }: { onAdd: () => void; onSelect: (id: number) => void }) {
  const { data: partnersList, isLoading } = useQuery<Partner[]>({ queryKey: ["/api/partners"] });
  const { data: allAccounts } = useQuery<CleaningAccount[]>({ queryKey: ["/api/cleaning-accounts"] });
  const { data: myPerms } = useQuery<MyPermissions>({ queryKey: ["/api/my-permissions"] });
  const [showNotifSettings, setShowNotifSettings] = useState(false);

  const canManageNotifs = useMemo(() => {
    if (!myPerms) return false;
    if (myPerms.isAdmin) return true;
    const opsAccess = myPerms.access?.["CLEANING_OPS"] || {};
    return opsAccess["partner_notifications"] === "EDIT" || opsAccess["partner_notifications"] === "VIEW";
  }, [myPerms]);

  const activeCount = (partnersList || []).filter(p => p.status === "active").length;
  const totalCount = (partnersList || []).length;

  const accountCountByPartner = (allAccounts || []).reduce((acc, a) => {
    if (a.partnerId) {
      acc[a.partnerId] = (acc[a.partnerId] || 0) + 1;
    }
    return acc;
  }, {} as Record<number, number>);

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-partners-title">
            <Users className="w-6 h-6 text-primary" />
            Partners
          </h1>
          <p className="text-muted-foreground mt-1">Manage your cleaning partners</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canManageNotifs && (
            <Button
              variant="outline"
              onClick={() => setShowNotifSettings(true)}
              data-testid="button-partner-notifications"
            >
              <Bell className="w-4 h-4 mr-2" />
              Partner Notifications
            </Button>
          )}
          <Button onClick={onAdd} data-testid="button-add-partner">
            <Plus className="w-4 h-4 mr-2" />
            New Partner
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Card data-testid="stat-total-partners">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <Users className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground font-medium">Total Partners</span>
            </div>
            <p className="text-2xl font-bold">{totalCount}</p>
          </CardContent>
        </Card>
        <Card data-testid="stat-active-partners">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <Users className="w-4 h-4 text-green-500" />
              <span className="text-xs text-muted-foreground font-medium">Active Partners</span>
            </div>
            <p className="text-2xl font-bold text-green-500">{activeCount}</p>
          </CardContent>
        </Card>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full" />)}
        </div>
      ) : !partnersList?.length ? (
        <Card>
          <CardContent className="p-12 text-center">
            <Users className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
            <h3 className="text-lg font-semibold mb-1">No partners yet</h3>
            <p className="text-muted-foreground mb-4">Add your first partner to start managing your team</p>
            <Button onClick={onAdd} data-testid="button-add-first-partner">
              <Plus className="w-4 h-4 mr-2" />
              New Partner
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {partnersList.map(partner => (
            <Card
              key={partner.id}
              className="cursor-pointer hover:border-primary/50 transition-colors"
              onClick={() => onSelect(partner.id)}
              data-testid={`card-partner-${partner.id}`}
            >
              <CardContent className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                      <User className="w-5 h-5 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold truncate" data-testid={`text-partner-name-${partner.id}`}>{partner.name}</h3>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground mt-0.5">
                        {partner.phone && (
                          <span className="flex items-center gap-1">
                            <Phone className="w-3 h-3" />
                            {partner.phone}
                            <ClickToCall phoneNumber={partner.phone} contactName={partner.name} />
                          </span>
                        )}
                        {partner.email && (
                          <span className="flex items-center gap-1">
                            <Mail className="w-3 h-3" />
                            {partner.email}
                          </span>
                        )}
                        {partner.region && (
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3" />
                            {partner.region}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {accountCountByPartner[partner.id] > 0 && (
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Building2 className="w-3 h-3" />
                        {accountCountByPartner[partner.id]} account{accountCountByPartner[partner.id] !== 1 ? "s" : ""}
                      </div>
                    )}
                    {partner.payRate && (
                      <div className="text-right">
                        <p className="text-sm text-muted-foreground">Pay Rate</p>
                        <p className="font-semibold">{partner.payRate}</p>
                      </div>
                    )}
                    <Badge variant={partner.status === "active" ? "default" : "secondary"}>
                      {partner.status === "active" ? "Active" : partner.status}
                    </Badge>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {showNotifSettings && <PartnerNotificationSettings onClose={() => setShowNotifSettings(false)} />}
    </div>
  );
}

function AddPartnerView({ onBack, onCreated }: { onBack: () => void; onCreated: (id: number) => void }) {
  const { toast } = useToast();
  const [form, setForm] = useState({
    name: "", phone: "", email: "", region: "",
    status: "active", startDate: "", payRate: "", notes: "",
  });

  const mutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/partners", form);
      return res.json();
    },
    onSuccess: (data: Partner) => {
      queryClient.invalidateQueries({ queryKey: ["/api/partners"] });
      toast({ title: "Partner added!" });
      onCreated(data.id);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const update = (field: string, value: string) => setForm(f => ({ ...f, [field]: value }));

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={onBack} data-testid="button-back-add-partner">
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div>
          <h1 className="text-xl font-bold">Add New Partner</h1>
          <p className="text-sm text-muted-foreground">Enter partner details</p>
        </div>
      </div>

      <form onSubmit={(e) => { e.preventDefault(); mutation.mutate(); }} className="space-y-6">
        <Card>
          <CardHeader><CardTitle className="text-base">Partner Information</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Partner Name *</Label>
              <Input data-testid="input-partner-name" value={form.name} onChange={e => update("name", e.target.value)} placeholder="Full name" required />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Phone</Label>
                <Input data-testid="input-partner-phone" value={form.phone} onChange={e => update("phone", e.target.value)} placeholder="(555) 123-4567" />
              </div>
              <div className="space-y-2">
                <Label>Email</Label>
                <Input data-testid="input-partner-email" type="email" value={form.email} onChange={e => update("email", e.target.value)} placeholder="email@example.com" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Region</Label>
                <Input data-testid="input-partner-region" value={form.region} onChange={e => update("region", e.target.value)} placeholder="e.g., North NJ" />
              </div>
              <div className="space-y-2">
                <Label>Start Date</Label>
                <Input data-testid="input-partner-start-date" type="date" value={form.startDate} onChange={e => update("startDate", e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Pay Rate</Label>
                <Input data-testid="input-partner-pay-rate" value={form.payRate} onChange={e => update("payRate", e.target.value)} placeholder="e.g., $25/hr or $500/job" />
              </div>
              <div className="space-y-2">
                <Label>Status</Label>
                <Select value={form.status} onValueChange={v => update("status", v)}>
                  <SelectTrigger data-testid="select-partner-status"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                    <SelectItem value="on_hold">On Hold</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Notes</Label>
              <Textarea data-testid="input-partner-notes" value={form.notes} onChange={e => update("notes", e.target.value)} placeholder="Any additional notes..." rows={3} />
            </div>
          </CardContent>
        </Card>

        <div className="flex gap-3">
          <Button type="submit" disabled={mutation.isPending || !form.name.trim()} data-testid="button-submit-partner">
            {mutation.isPending ? "Adding..." : "Add Partner"}
          </Button>
          <Button type="button" variant="outline" onClick={onBack}>Cancel</Button>
        </div>
      </form>
    </div>
  );
}

function PartnerDetailView({ id, onBack }: { id: number; onBack: () => void }) {
  const { toast } = useToast();
  const { data: partner, isLoading, isError, error, refetch } = useQuery<Partner>({
    queryKey: ["/api/partners", id],
    queryFn: async () => {
      const res = await fetch(`/api/partners/${id}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch partner");
      return res.json();
    },
  });
  const { data: allAccounts } = useQuery<CleaningAccount[]>({ queryKey: ["/api/cleaning-accounts"] });
  const assignedAccounts = (allAccounts || []).filter(a => a.partnerId === id);
  const [editing, setEditing] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [editForm, setEditForm] = useState<Record<string, string>>({});

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", `/api/partners/${id}`);
    },
    onSuccess: () => {
      setShowDelete(false);
      queryClient.invalidateQueries({ queryKey: ["/api/partners"] });
      toast({ title: "Partner deleted" });
      onBack();
    },
    onError: (err: Error) => {
      setShowDelete(false);
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("PATCH", `/api/partners/${id}`, editForm);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/partners", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/partners"] });
      toast({ title: "Partner updated" });
      setEditing(false);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  if (isLoading) return <div className="p-3 sm:p-4 md:p-6 max-w-4xl mx-auto"><Skeleton className="h-96 w-full" /></div>;
  if (isError) return <PageError message={error?.message} onRetry={refetch} />;
  if (!partner) return <PageError message="Partner not found" onRetry={refetch} />;

  const startEdit = () => {
    setEditForm({
      name: partner.name || "",
      phone: partner.phone || "",
      email: partner.email || "",
      region: partner.region || "",
      status: partner.status || "active",
      startDate: partner.startDate || "",
      payRate: partner.payRate || "",
      notes: partner.notes || "",
    });
    setEditing(true);
  };

  const editUpdate = (field: string, value: string) => setEditForm(f => ({ ...f, [field]: value }));

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} data-testid="button-back-partner-detail">
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-xl font-bold" data-testid="text-partner-detail-name">{partner.name}</h1>
            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              <Badge variant={partner.status === "active" ? "default" : "secondary"}>{partner.status}</Badge>
              {partner.region && <Badge variant="outline">{partner.region}</Badge>}
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={startEdit} data-testid="button-edit-partner">
            <Pencil className="w-4 h-4 mr-2" />
            Edit
          </Button>
          <Button variant="destructive" size="icon" onClick={() => setShowDelete(true)} data-testid="button-delete-partner">
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><User className="w-4 h-4" /> Contact Info</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            {partner.phone && (
              <p className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-muted-foreground" />
                {partner.phone}
                <ClickToCall phoneNumber={partner.phone} contactName={partner.name} />
              </p>
            )}
            {partner.email && (
              <p className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-muted-foreground" />
                {partner.email}
              </p>
            )}
            {partner.region && (
              <p className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                {partner.region}
              </p>
            )}
            {!partner.phone && !partner.email && !partner.region && (
              <p className="text-muted-foreground">No contact info provided</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><FileText className="w-4 h-4" /> Details</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            {partner.startDate && (
              <p className="flex items-center gap-2">
                <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                Started: {partner.startDate}
              </p>
            )}
            {partner.payRate && (
              <p className="flex items-center gap-2">
                <span className="text-muted-foreground font-medium">Pay Rate:</span>
                {partner.payRate}
              </p>
            )}
            {partner.notes && (
              <div>
                <p className="text-muted-foreground font-medium mb-1">Notes:</p>
                <p className="whitespace-pre-wrap">{partner.notes}</p>
              </div>
            )}
            {!partner.startDate && !partner.payRate && !partner.notes && (
              <p className="text-muted-foreground">No additional details</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Building2 className="w-4 h-4" />
            Assigned Accounts ({assignedAccounts.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {assignedAccounts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No accounts assigned to this partner.</p>
          ) : (
            <div className="space-y-2">
              {assignedAccounts.map(acct => (
                <div key={acct.id} className="flex items-center justify-between p-3 bg-muted/50 rounded-lg" data-testid={`partner-account-${acct.id}`}>
                  <div>
                    <p className="font-medium text-sm">{acct.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {[acct.city, acct.state].filter(Boolean).join(", ")}
                      {acct.buildingType && ` · ${acct.buildingType}`}
                    </p>
                  </div>
                  <Badge variant={acct.status === "active" ? "default" : "secondary"} className="text-xs">
                    {acct.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <CallHistoryCard entityType="partner" entityId={id} />

      <PartnerBreakInsCard partnerId={id} />

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Partner</DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); updateMutation.mutate(); }} className="space-y-4">
            <div className="space-y-2">
              <Label>Name</Label>
              <Input data-testid="edit-partner-name" value={editForm.name || ""} onChange={e => editUpdate("name", e.target.value)} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Phone</Label>
                <Input data-testid="edit-partner-phone" value={editForm.phone || ""} onChange={e => editUpdate("phone", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Email</Label>
                <Input data-testid="edit-partner-email" value={editForm.email || ""} onChange={e => editUpdate("email", e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Region</Label>
                <Input data-testid="edit-partner-region" value={editForm.region || ""} onChange={e => editUpdate("region", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Start Date</Label>
                <Input data-testid="edit-partner-start-date" type="date" value={editForm.startDate || ""} onChange={e => editUpdate("startDate", e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Pay Rate</Label>
                <Input data-testid="edit-partner-pay-rate" value={editForm.payRate || ""} onChange={e => editUpdate("payRate", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Status</Label>
                <Select value={editForm.status || "active"} onValueChange={v => editUpdate("status", v)}>
                  <SelectTrigger data-testid="edit-partner-status"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                    <SelectItem value="on_hold">On Hold</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Notes</Label>
              <Textarea data-testid="edit-partner-notes" value={editForm.notes || ""} onChange={e => editUpdate("notes", e.target.value)} rows={3} />
            </div>
            <div className="flex gap-3">
              <Button type="submit" disabled={updateMutation.isPending} data-testid="button-save-partner-edit">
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
            <DialogTitle>Delete Partner</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">Are you sure you want to delete <strong>{partner.name}</strong>? This cannot be undone.</p>
          <div className="flex gap-3 mt-4">
            <Button variant="destructive" onClick={() => deleteMutation.mutate()} disabled={deleteMutation.isPending} data-testid="button-confirm-delete-partner">
              {deleteMutation.isPending ? "Deleting..." : "Delete"}
            </Button>
            <Button variant="outline" onClick={() => setShowDelete(false)}>Cancel</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PartnerNotificationSettings({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const { data: prefs, isLoading: prefsLoading } = useQuery<NotificationPref[]>({
    queryKey: ["/api/partner-notification-preferences"],
  });
  const { data: allUsers } = useQuery<{ id: number; name: string; role: string }[]>({
    queryKey: ["/api/partner-notification-users"],
  });

  const addMutation = useMutation({
    mutationFn: async ({ userId, eventType }: { userId: number; eventType: string }) => {
      await apiRequest("POST", "/api/partner-notification-preferences", { userId, eventType });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/partner-notification-preferences"] });
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const removeMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/partner-notification-preferences/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/partner-notification-preferences"] });
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const eligibleUsers = allUsers || [];

  const hasPref = (userId: number, eventType: string) => {
    return prefs?.find(p => p.userId === userId && p.eventType === eventType);
  };

  const togglePref = (userId: number, eventType: string) => {
    const existing = hasPref(userId, eventType);
    if (existing) {
      removeMutation.mutate(existing.id);
    } else {
      addMutation.mutate({ userId, eventType });
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-primary" />
            Partner Activity Notifications
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Configure which team members receive notifications when partners perform actions.
          Each person can be subscribed to specific event types.
        </p>
        {prefsLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left p-2 min-w-[140px]">Team Member</th>
                  {EVENT_TYPES.map(et => (
                    <th key={et.key} className="text-center p-2 text-xs min-w-[100px]">{et.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {eligibleUsers.map(u => (
                  <tr key={u.id} className="border-b last:border-0" data-testid={`notif-row-${u.id}`}>
                    <td className="p-2 font-medium">
                      <div className="flex items-center gap-2">
                        <User className="w-4 h-4 text-muted-foreground" />
                        {u.name}
                        {u.role === "admin" && <Badge variant="outline" className="text-[10px] px-1 py-0">Admin</Badge>}
                      </div>
                    </td>
                    {EVENT_TYPES.map(et => (
                      <td key={et.key} className="text-center p-2">
                        <Switch
                          checked={!!hasPref(u.id, et.key)}
                          onCheckedChange={() => togglePref(u.id, et.key)}
                          disabled={addMutation.isPending || removeMutation.isPending}
                          data-testid={`switch-notif-${u.id}-${et.key}`}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
                {eligibleUsers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="text-center p-4 text-muted-foreground">No team members found</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex justify-end pt-2">
          <Button variant="outline" onClick={onClose} data-testid="button-close-notif-settings">Close</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PartnerBreakInsCard({ partnerId }: { partnerId: number }) {
  const { data: breakIns, isLoading, isError } = useQuery<BreakIn[]>({
    queryKey: ["/api/break-ins/by-partner", partnerId],
    queryFn: async () => {
      const res = await fetch(`/api/break-ins/by-partner/${partnerId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch break-ins");
      return res.json();
    },
  });

  const statusColors: Record<string, string> = {
    draft: "secondary",
    completed: "default",
    approved: "default",
    needs_corrections: "destructive",
    scheduled: "outline",
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <ClipboardCheck className="w-4 h-4" />
          Break-Ins ({isLoading ? "..." : breakIns?.length || 0})
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : isError ? (
          <p className="text-sm text-destructive" data-testid="text-error-partner-breakins">Failed to load break-ins.</p>
        ) : !breakIns || breakIns.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="text-no-partner-breakins">No break-ins recorded for this partner.</p>
        ) : (
          <div className="space-y-2">
            {breakIns.map(bi => (
              <div
                key={bi.id}
                onClick={() => { window.location.href = `/ops/break-ins?view=${bi.id}`; }}
                className="flex items-center justify-between p-3 bg-muted/50 rounded-lg hover:bg-muted transition-colors cursor-pointer"
                data-testid={`partner-breakin-${bi.id}`}
              >
                <div>
                  <p className="font-medium text-sm">{bi.locationName}</p>
                  <p className="text-xs text-muted-foreground">
                    {bi.date} · {bi.managerName}
                  </p>
                </div>
                <Badge variant={statusColors[bi.status] as any || "secondary"} className="text-xs capitalize">
                  {bi.status.replace(/_/g, " ")}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
