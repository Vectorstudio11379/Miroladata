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
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import {
  Users, Plus, Pencil, Trash2, Phone, Mail, MapPin, DollarSign, User, XCircle
} from "lucide-react";
import type { SalespersonProfile } from "@shared/schema";

export default function SalespeoplePage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.role === "admin";

  const [showForm, setShowForm] = useState(false);
  const [editTarget, setEditTarget] = useState<SalespersonProfile | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SalespersonProfile | null>(null);

  const { data: profiles, isLoading, error } = useQuery<SalespersonProfile[]>({
    queryKey: ["/api/sales/profiles"],
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/sales/profiles/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/profiles"] });
      toast({ title: "Salesperson removed" });
      setDeleteTarget(null);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const openEdit = (profile: SalespersonProfile) => {
    setEditTarget(profile);
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditTarget(null);
  };

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Users className="w-6 h-6 text-primary" />
          <h1 className="text-2xl font-bold" data-testid="text-salespeople-title">Sales Team</h1>
        </div>
        {isAdmin && (
          <Button onClick={() => { setEditTarget(null); setShowForm(true); }} data-testid="button-add-salesperson">
            <Plus className="w-4 h-4 mr-2" />
            Add Salesperson
          </Button>
        )}
      </div>

      {error ? (
        <Card>
          <CardContent className="py-12 text-center">
            <XCircle className="w-12 h-12 mx-auto text-destructive mb-4" />
            <h3 className="text-lg font-medium mb-2">Failed to load sales team</h3>
            <p className="text-muted-foreground">{(error as Error).message}</p>
          </CardContent>
        </Card>
      ) : isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1,2,3].map(i => <Skeleton key={i} className="h-48 w-full" />)}
        </div>
      ) : !profiles || profiles.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Users className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-2">No Salespeople Yet</h3>
            <p className="text-muted-foreground mb-4">Add your first salesperson to get started.</p>
            {isAdmin && (
              <Button onClick={() => setShowForm(true)} data-testid="button-empty-add-salesperson">
                <Plus className="w-4 h-4 mr-2" /> Add Salesperson
              </Button>
            )}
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
                      <User className="w-5 h-5 text-primary" />
                    </div>
                    <CardTitle className="text-base" data-testid={`text-salesperson-name-${profile.id}`}>{profile.fullName}</CardTitle>
                  </div>
                  {isAdmin && (
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="sm" onClick={() => openEdit(profile)} data-testid={`button-edit-salesperson-${profile.id}`}>
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(profile)} data-testid={`button-delete-salesperson-${profile.id}`}>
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

      <Dialog open={showForm} onOpenChange={() => closeForm()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editTarget ? "Edit Salesperson" : "Add Salesperson"}</DialogTitle>
          </DialogHeader>
          <SalespersonForm profile={editTarget} onClose={closeForm} />
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Salesperson?</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove the profile for "{deleteTarget?.fullName}". Their walkthroughs will not be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)} data-testid="button-confirm-delete-salesperson">
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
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
    userId: profile?.userId || 0,
  });

  const updateForm = (key: string, value: string) => setForm(prev => ({ ...prev, [key]: value }));

  const { data: users } = useQuery<{ id: number; name: string; username: string }[]>({
    queryKey: ["/api/admin/users"],
    enabled: !isEdit,
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const body = {
        ...form,
        payRatePerMile: parseFloat(form.payRatePerMile) || 1.5,
        userId: form.userId || undefined,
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
      toast({ title: isEdit ? "Salesperson updated" : "Salesperson added" });
      onClose();
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  return (
    <form onSubmit={e => { e.preventDefault(); saveMutation.mutate(); }} className="space-y-4">
      {!isEdit && users && (
        <div className="space-y-2">
          <Label>Link to User Account</Label>
          <select
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            value={form.userId}
            onChange={e => {
              const uid = Number(e.target.value);
              updateForm("userId", e.target.value);
              const u = users.find(u => u.id === uid);
              if (u && !form.fullName) updateForm("fullName", u.name);
            }}
            data-testid="select-user-link"
          >
            <option value={0}>Select a user account...</option>
            {users.map(u => (
              <option key={u.id} value={u.id}>{u.name} (@{u.username})</option>
            ))}
          </select>
        </div>
      )}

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
          {saveMutation.isPending ? "Saving..." : isEdit ? "Save Changes" : "Add Salesperson"}
        </Button>
        <Button type="button" variant="outline" onClick={onClose} data-testid="button-cancel-salesperson">
          Cancel
        </Button>
      </div>
    </form>
  );
}
