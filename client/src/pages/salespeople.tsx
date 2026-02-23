import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  Users, Plus, Pencil, Trash2, Phone, Mail, MapPin, DollarSign, User, XCircle, CalendarCheck, Briefcase
} from "lucide-react";
import type { SalespersonProfile, SalesAppointmentMember } from "@shared/schema";

type TeamMemberOption = { id: number; name: string; username: string };

export default function SalespeoplePage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.role === "admin";

  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editTarget, setEditTarget] = useState<SalespersonProfile | null>(null);
  const [showEditForm, setShowEditForm] = useState(false);
  const [deleteRepTarget, setDeleteRepTarget] = useState<SalespersonProfile | null>(null);
  const [deleteSetterTarget, setDeleteSetterTarget] = useState<SalesAppointmentMember | null>(null);

  const { data: profiles = [], isLoading: profilesLoading } = useQuery<SalespersonProfile[]>({
    queryKey: ["/api/sales/profiles"],
  });

  const { data: setters = [], isLoading: settersLoading } = useQuery<SalesAppointmentMember[]>({
    queryKey: ["/api/sales/appointment/members"],
  });

  const deleteRepMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/sales/profiles/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/profiles"] });
      toast({ title: "Sales representative removed" });
      setDeleteRepTarget(null);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteSetterMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("PATCH", `/api/sales/appointment/members/${id}`, {
        active: false,
        terminatedAt: new Date().toISOString().split("T")[0],
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/appointment/members"] });
      toast({ title: "Appointment setter deactivated" });
      setDeleteSetterTarget(null);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const activeSetters = setters.filter(s => s.active);
  const isLoading = profilesLoading || settersLoading;

  return (
    <div className="p-4 sm:p-6 space-y-8">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Users className="w-6 h-6 text-primary" />
          <h1 className="text-2xl font-bold" data-testid="text-salespeople-title">Sales Team</h1>
        </div>
        {isAdmin && (
          <Button onClick={() => setShowAddDialog(true)} data-testid="button-add-to-team">
            <Plus className="w-4 h-4 mr-2" />
            Add to Sales Team
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-6">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : (
        <>
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <CalendarCheck className="w-5 h-5 text-primary" />
              <h2 className="text-lg font-semibold" data-testid="text-setters-section">Appointment Setters</h2>
              <Badge variant="secondary" data-testid="badge-setter-count">{activeSetters.length}</Badge>
            </div>
            {activeSetters.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center">
                  <CalendarCheck className="w-10 h-10 mx-auto text-muted-foreground mb-3" />
                  <p className="text-muted-foreground">No appointment setters added yet.</p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {activeSetters.map(setter => (
                  <Card key={setter.id} data-testid={`card-setter-${setter.id}`}>
                    <CardHeader className="pb-3">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-blue-500/10 flex items-center justify-center">
                            <CalendarCheck className="w-5 h-5 text-blue-500" />
                          </div>
                          <div>
                            <CardTitle className="text-base" data-testid={`text-setter-name-${setter.id}`}>{setter.name}</CardTitle>
                            {setter.position && <p className="text-xs text-muted-foreground">{setter.position}</p>}
                          </div>
                        </div>
                        {isAdmin && (
                          <Button variant="ghost" size="sm" onClick={() => setDeleteSetterTarget(setter)} data-testid={`button-delete-setter-${setter.id}`}>
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        )}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      {setter.phone && (
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <Phone className="w-3.5 h-3.5 shrink-0" />
                          <span>{setter.phone}</span>
                        </div>
                      )}
                      {setter.email && (
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <Mail className="w-3.5 h-3.5 shrink-0" />
                          <span>{setter.email}</span>
                        </div>
                      )}
                      {setter.startDate && (
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>Started {setter.startDate}</span>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>

          <div className="border-t pt-6 space-y-4">
            <div className="flex items-center gap-2">
              <Briefcase className="w-5 h-5 text-primary" />
              <h2 className="text-lg font-semibold" data-testid="text-reps-section">Sales Representatives</h2>
              <Badge variant="secondary" data-testid="badge-rep-count">{profiles.length}</Badge>
            </div>
            {profiles.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center">
                  <Briefcase className="w-10 h-10 mx-auto text-muted-foreground mb-3" />
                  <p className="text-muted-foreground">No sales representatives added yet.</p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {profiles.map(profile => (
                  <Card key={profile.id} data-testid={`card-salesperson-${profile.id}`}>
                    <CardHeader className="pb-3">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                            <Briefcase className="w-5 h-5 text-primary" />
                          </div>
                          <CardTitle className="text-base" data-testid={`text-salesperson-name-${profile.id}`}>{profile.fullName}</CardTitle>
                        </div>
                        {isAdmin && (
                          <div className="flex items-center gap-1">
                            <Button variant="ghost" size="sm" onClick={() => { setEditTarget(profile); setShowEditForm(true); }} data-testid={`button-edit-salesperson-${profile.id}`}>
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => setDeleteRepTarget(profile)} data-testid={`button-delete-salesperson-${profile.id}`}>
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        )}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      {profile.phone && (
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <Phone className="w-3.5 h-3.5 shrink-0" />
                          <span data-testid={`text-salesperson-phone-${profile.id}`}>{profile.phone}</span>
                        </div>
                      )}
                      {profile.email && (
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <Mail className="w-3.5 h-3.5 shrink-0" />
                          <span data-testid={`text-salesperson-email-${profile.id}`}>{profile.email}</span>
                        </div>
                      )}
                      {profile.homeAddress && (
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span data-testid={`text-salesperson-address-${profile.id}`}>{profile.homeAddress}</span>
                        </div>
                      )}
                      {profile.payRatePerMile != null && (
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <DollarSign className="w-3.5 h-3.5 shrink-0" />
                          <span>${profile.payRatePerMile.toFixed(2)}/mile</span>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      <AddToSalesTeamDialog
        open={showAddDialog}
        onOpenChange={setShowAddDialog}
        existingSetters={setters}
        existingProfiles={profiles}
      />

      <Dialog open={showEditForm} onOpenChange={() => { setShowEditForm(false); setEditTarget(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Sales Representative</DialogTitle>
          </DialogHeader>
          <SalespersonForm profile={editTarget} onClose={() => { setShowEditForm(false); setEditTarget(null); }} />
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteRepTarget} onOpenChange={() => setDeleteRepTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Sales Representative?</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove the profile for "{deleteRepTarget?.fullName}". Their walkthroughs will not be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteRepTarget && deleteRepMutation.mutate(deleteRepTarget.id)} data-testid="button-confirm-delete-salesperson">
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleteSetterTarget} onOpenChange={() => setDeleteSetterTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate Appointment Setter?</AlertDialogTitle>
            <AlertDialogDescription>
              This will deactivate "{deleteSetterTarget?.name}" from the appointment setting team. Their stats will be preserved, and they will stop appearing in tracking from today onward.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground"
              onClick={() => deleteSetterTarget && deleteSetterMutation.mutate(deleteSetterTarget.id)}
              data-testid="button-confirm-delete-setter"
            >
              Deactivate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function AddToSalesTeamDialog({ open, onOpenChange, existingSetters, existingProfiles }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingSetters: SalesAppointmentMember[];
  existingProfiles: SalespersonProfile[];
}) {
  const { toast } = useToast();
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [role, setRole] = useState<string>("");
  const [setterStartDate, setSetterStartDate] = useState(new Date().toISOString().split("T")[0]);

  const { data: teamMembers = [] } = useQuery<TeamMemberOption[]>({
    queryKey: ["/api/sales/team-members"],
    enabled: open,
  });

  const existingSetterUserIds = new Set(existingSetters.filter(s => s.userId && s.active).map(s => s.userId));
  const existingProfileUserIds = new Set(existingProfiles.filter(p => p.userId).map(p => p.userId));

  const availableMembers = teamMembers.filter(m => {
    if (role === "setter") return !existingSetterUserIds.has(m.id);
    if (role === "rep") return !existingProfileUserIds.has(m.id);
    return true;
  });

  const addSetterMutation = useMutation({
    mutationFn: async () => {
      const member = teamMembers.find(m => m.id === Number(selectedUserId));
      if (!member) throw new Error("No member selected");
      await apiRequest("POST", "/api/sales/appointment/members", {
        name: member.name,
        userId: member.id,
        active: true,
        startDate: setterStartDate,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/appointment/members"] });
      toast({ title: "Appointment setter added" });
      resetAndClose();
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const addRepMutation = useMutation({
    mutationFn: async () => {
      const member = teamMembers.find(m => m.id === Number(selectedUserId));
      if (!member) throw new Error("No member selected");
      await apiRequest("POST", "/api/sales/profiles", {
        fullName: member.name,
        userId: member.id,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/profiles"] });
      toast({ title: "Sales representative added" });
      resetAndClose();
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const resetAndClose = () => {
    setSelectedUserId("");
    setRole("");
    setSetterStartDate(new Date().toISOString().split("T")[0]);
    onOpenChange(false);
  };

  const handleSubmit = () => {
    if (role === "setter") addSetterMutation.mutate();
    else if (role === "rep") addRepMutation.mutate();
  };

  const isPending = addSetterMutation.isPending || addRepMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) resetAndClose(); else onOpenChange(o); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add to Sales Team</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Role</Label>
            <Select value={role} onValueChange={(v) => { setRole(v); setSelectedUserId(""); }} data-testid="select-role">
              <SelectTrigger data-testid="select-role-trigger">
                <SelectValue placeholder="Select a role..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="setter">Appointment Setter</SelectItem>
                <SelectItem value="rep">Sales Representative</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {role && (
            <>
              <div className="space-y-2">
                <Label>Team Member</Label>
                {availableMembers.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-2">
                    No available team members. All current members are already assigned to this role.
                  </p>
                ) : (
                  <select
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                    value={selectedUserId}
                    onChange={e => setSelectedUserId(e.target.value)}
                    data-testid="select-team-member"
                  >
                    <option value="">Select a team member...</option>
                    {availableMembers.map(m => (
                      <option key={m.id} value={m.id}>{m.name} (@{m.username})</option>
                    ))}
                  </select>
                )}
              </div>
              {role === "setter" && (
                <div className="space-y-2">
                  <Label>Start Date *</Label>
                  <Input
                    type="date"
                    value={setterStartDate}
                    onChange={e => setSetterStartDate(e.target.value)}
                    required
                    data-testid="input-setter-start-date"
                  />
                  <p className="text-xs text-muted-foreground">The member will only appear in stats from this date onward.</p>
                </div>
              )}
            </>
          )}

          <div className="flex gap-3 pt-2">
            <Button
              onClick={handleSubmit}
              disabled={!selectedUserId || !role || isPending}
              data-testid="button-confirm-add-team"
              className="flex-1"
            >
              {isPending ? "Adding..." : `Add as ${role === "setter" ? "Appointment Setter" : "Sales Representative"}`}
            </Button>
            <Button type="button" variant="outline" onClick={resetAndClose} data-testid="button-cancel-add-team">
              Cancel
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SalespersonForm({ profile, onClose }: {
  profile: SalespersonProfile | null;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const isEdit = !!profile;

  const [form, setForm] = useState({
    fullName: profile?.fullName || "",
    phone: profile?.phone || "",
    email: profile?.email || "",
    homeAddress: profile?.homeAddress || "",
    signatureBlock: profile?.signatureBlock || "",
    payRatePerMile: profile?.payRatePerMile?.toString() || "1.50",
  });

  const updateForm = (key: string, value: string) => setForm(prev => ({ ...prev, [key]: value }));

  const saveMutation = useMutation({
    mutationFn: async () => {
      const body = {
        ...form,
        payRatePerMile: parseFloat(form.payRatePerMile) || 1.5,
      };
      if (isEdit && profile) {
        const res = await apiRequest("PATCH", `/api/sales/profiles/${profile.id}`, body);
        return res.json();
      }
      const res = await apiRequest("POST", "/api/sales/profiles", body);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/profiles"] });
      toast({ title: "Sales representative updated" });
      onClose();
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  return (
    <form onSubmit={e => { e.preventDefault(); saveMutation.mutate(); }} className="space-y-4">
      <div className="space-y-2">
        <Label>Full Name *</Label>
        <Input value={form.fullName} onChange={e => updateForm("fullName", e.target.value)} required data-testid="input-salesperson-name" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Phone</Label>
          <Input value={form.phone} onChange={e => updateForm("phone", e.target.value)} data-testid="input-salesperson-phone" />
        </div>
        <div className="space-y-2">
          <Label>Email</Label>
          <Input type="email" value={form.email} onChange={e => updateForm("email", e.target.value)} data-testid="input-salesperson-email" />
        </div>
      </div>

      <div className="space-y-2">
        <Label>Home Address</Label>
        <Input value={form.homeAddress} onChange={e => updateForm("homeAddress", e.target.value)} placeholder="Street, City, State ZIP" data-testid="input-salesperson-address" />
      </div>

      <div className="space-y-2">
        <Label>Pay Rate per Mile ($)</Label>
        <Input type="number" step="0.01" value={form.payRatePerMile} onChange={e => updateForm("payRatePerMile", e.target.value)} data-testid="input-salesperson-pay-rate" />
      </div>

      <div className="space-y-2">
        <Label>Signature Block</Label>
        <Textarea value={form.signatureBlock} onChange={e => updateForm("signatureBlock", e.target.value)} rows={3} placeholder="Email signature text for proposals..." data-testid="input-salesperson-signature" />
      </div>

      <div className="flex gap-3 pt-2">
        <Button type="submit" disabled={saveMutation.isPending || !form.fullName.trim()} data-testid="button-save-salesperson">
          {saveMutation.isPending ? "Saving..." : "Save Changes"}
        </Button>
        <Button type="button" variant="outline" onClick={onClose} data-testid="button-cancel-salesperson">
          Cancel
        </Button>
      </div>
    </form>
  );
}
