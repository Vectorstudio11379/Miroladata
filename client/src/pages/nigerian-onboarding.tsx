import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Loader2, UserCheck } from "lucide-react";
import { PageError } from "@/components/page-error";

export default function NigerianOnboarding() {
  const { user } = useAuth();
  const { toast } = useToast();

  const { data: profile, isError, error, refetch } = useQuery<{ name: string; position: string }>({
    queryKey: ["/api/nigerian-onboarding/profile"],
  });

  const [form, setForm] = useState({
    name: "",
    position: "",
    phone: "",
    email: "",
    address: "",
    city: "",
    state: "",
    birthday: "",
    startDate: "",
    notes: "",
  });

  const [initialized, setInitialized] = useState(false);
  if (profile && !initialized) {
    setForm(f => ({ ...f, name: profile.name, position: profile.position }));
    setInitialized(true);
  }

  const submitMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("PATCH", "/api/nigerian-onboarding/complete", form);
    },
    onSuccess: () => {
      toast({ title: "Profile completed", description: "Welcome to MIROLA ENTERPRISES!" });
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const update = (key: string, value: string) => {
    setForm(f => ({ ...f, [key]: value }));
  };

  if (isError) return <PageError message={error?.message} onRetry={refetch} />;

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-lg space-y-6">
        <div className="text-center space-y-3">
          <h1 className="text-2xl font-bold tracking-tight">Welcome, {user?.name}!</h1>
          <p className="text-muted-foreground text-sm">Complete your profile to get started with MIRODATA.</p>
        </div>

        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-primary" />
              Your Profile
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <Label>Full Name *</Label>
              <Input
                value={form.name}
                onChange={e => update("name", e.target.value)}
                placeholder="Your full name"
                data-testid="input-onboard-name"
              />
            </div>

            <div className="space-y-1">
              <Label>Position</Label>
              <Input
                value={form.position}
                onChange={e => update("position", e.target.value)}
                placeholder="e.g. Executive Admin"
                data-testid="input-onboard-position"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Phone</Label>
                <Input
                  value={form.phone}
                  onChange={e => update("phone", e.target.value)}
                  placeholder="Phone number"
                  data-testid="input-onboard-phone"
                />
              </div>
              <div className="space-y-1">
                <Label>Email</Label>
                <Input
                  type="email"
                  value={form.email}
                  onChange={e => update("email", e.target.value)}
                  placeholder="Email address"
                  data-testid="input-onboard-email"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Full Address</Label>
              <Input
                value={form.address}
                onChange={e => update("address", e.target.value)}
                placeholder="Street address"
                data-testid="input-onboard-address"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>City</Label>
                <Input
                  value={form.city}
                  onChange={e => update("city", e.target.value)}
                  placeholder="City"
                  data-testid="input-onboard-city"
                />
              </div>
              <div className="space-y-1">
                <Label>State</Label>
                <Input
                  value={form.state}
                  onChange={e => update("state", e.target.value)}
                  placeholder="State"
                  data-testid="input-onboard-state"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Birthday</Label>
                <Input
                  type="date"
                  value={form.birthday}
                  onChange={e => update("birthday", e.target.value)}
                  data-testid="input-onboard-birthday"
                />
              </div>
              <div className="space-y-1">
                <Label>Start Date</Label>
                <Input
                  type="date"
                  value={form.startDate}
                  onChange={e => update("startDate", e.target.value)}
                  data-testid="input-onboard-startdate"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Notes</Label>
              <Textarea
                value={form.notes}
                onChange={e => update("notes", e.target.value)}
                placeholder="Any additional information..."
                rows={3}
                data-testid="input-onboard-notes"
              />
            </div>

            <Button
              className="w-full"
              onClick={() => submitMutation.mutate()}
              disabled={submitMutation.isPending || !form.name.trim()}
              data-testid="button-complete-onboarding"
            >
              {submitMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Submitting...
                </>
              ) : (
                "Complete Profile & Get Started"
              )}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
