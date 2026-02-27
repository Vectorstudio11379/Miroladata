import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CreditCard, DollarSign, Calendar, Plus, Trash2, Play, Pause, Clock,
  CheckCircle, XCircle, AlertCircle, Zap
} from "lucide-react";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { Elements, CardNumberElement, CardExpiryElement, CardCvcElement, useStripe, useElements } from "@stripe/react-stripe-js";

type PaymentMethod = {
  id: string;
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
  postalCode?: string;
};

type BillingSchedule = {
  id: number;
  accountId: number;
  amount: number;
  scheduleType: string;
  scheduleDay: number | null;
  scheduleDayOfWeek: number | null;
  scheduleWeekOrdinal: string | null;
  nextBillingDate: string | null;
  lastBilledAt: string | null;
  active: boolean;
};

type BillingHistoryEntry = {
  id: number;
  accountId: number;
  amount: number;
  status: string;
  stripeChargeId: string | null;
  stripePaymentIntentId: string | null;
  failureReason: string | null;
  notes: string | null;
  billedAt: string;
};

const DAYS_OF_WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEK_ORDINALS = [
  { value: "first", label: "First" },
  { value: "second", label: "Second" },
  { value: "third", label: "Third" },
  { value: "fourth", label: "Fourth" },
  { value: "last", label: "Last" },
];

let stripePromise: Promise<Stripe | null> | null = null;

function getStripePromise() {
  if (!stripePromise) {
    stripePromise = fetch("/api/stripe/config")
      .then(r => r.json())
      .then(c => loadStripe(c.publishableKey));
  }
  return stripePromise;
}

function AddCardForm({ accountId, onSuccess }: { accountId: number; onSuccess: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [zipCode, setZipCode] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    if (!zipCode.trim()) {
      toast({ title: "Zip code is required", variant: "destructive" });
      return;
    }
    setLoading(true);

    try {
      const res = await fetch(`/api/cleaning-accounts/${accountId}/setup-intent`);
      const { clientSecret } = await res.json();

      const cardNumberElement = elements.getElement(CardNumberElement);
      if (!cardNumberElement) throw new Error("Card element not found");

      const result = await stripe.confirmCardSetup(clientSecret, {
        payment_method: {
          card: cardNumberElement,
          billing_details: {
            address: {
              postal_code: zipCode.trim(),
            },
          },
        },
      });

      if (result.error) {
        throw new Error(result.error.message || "Card setup failed");
      }

      toast({ title: "Card added successfully" });
      onSuccess();
    } catch (err: any) {
      toast({ title: "Failed to add card", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label className="text-sm">Card Number</Label>
          <div className="p-3 rounded-md border border-zinc-700 bg-zinc-900" data-testid="input-card-number">
            <CardNumberElement
              options={{
                style: {
                  base: {
                    fontSize: "14px",
                    color: "#e4e4e7",
                    "::placeholder": { color: "#71717a" },
                  },
                },
              }}
            />
          </div>
        </div>
        <div className="flex gap-3">
          <div className="flex-1 space-y-1.5">
            <Label className="text-sm">Expiration</Label>
            <div className="p-3 rounded-md border border-zinc-700 bg-zinc-900" data-testid="input-card-expiry">
              <CardExpiryElement
                options={{
                  style: {
                    base: {
                      fontSize: "14px",
                      color: "#e4e4e7",
                      "::placeholder": { color: "#71717a" },
                    },
                  },
                }}
              />
            </div>
          </div>
          <div className="flex-1 space-y-1.5">
            <Label className="text-sm">CVV</Label>
            <div className="p-3 rounded-md border border-zinc-700 bg-zinc-900" data-testid="input-card-cvc">
              <CardCvcElement
                options={{
                  style: {
                    base: {
                      fontSize: "14px",
                      color: "#e4e4e7",
                      "::placeholder": { color: "#71717a" },
                    },
                  },
                }}
              />
            </div>
          </div>
          <div className="flex-1 space-y-1.5">
            <Label className="text-sm">Zip Code</Label>
            <Input
              value={zipCode}
              onChange={e => setZipCode(e.target.value)}
              placeholder="10001"
              maxLength={10}
              className="bg-zinc-900 border-zinc-700"
              data-testid="input-card-zip"
            />
          </div>
        </div>
      </div>
      <Button type="submit" disabled={!stripe || loading} className="w-full" data-testid="button-save-card">
        {loading ? "Processing..." : "Add Card"}
      </Button>
    </form>
  );
}

function formatScheduleDescription(schedule: BillingSchedule): string {
  if (schedule.scheduleType === "day_of_month") {
    const day = schedule.scheduleDay || 1;
    const suffix = day === 1 ? "st" : day === 2 ? "nd" : day === 3 ? "rd" : "th";
    return `${day}${suffix} of every month`;
  }
  if (schedule.scheduleType === "weekday_of_month") {
    const dayName = DAYS_OF_WEEK[schedule.scheduleDayOfWeek ?? 1];
    const ordinal = WEEK_ORDINALS.find(o => o.value === schedule.scheduleWeekOrdinal)?.label || "Last";
    return `${ordinal} ${dayName} of every month`;
  }
  return "Custom schedule";
}

function formatDate(d: string | Date) {
  return new Date(d).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric",
  });
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
}

export default function AccountBilling({ accountId, canEdit }: { accountId: number; canEdit: boolean }) {
  const { toast } = useToast();
  const [showAddCard, setShowAddCard] = useState(false);
  const [showAddSchedule, setShowAddSchedule] = useState(false);
  const [showManualCharge, setShowManualCharge] = useState(false);
  const [chargeAmount, setChargeAmount] = useState("");
  const [chargeNotes, setChargeNotes] = useState("");

  const [scheduleType, setScheduleType] = useState("weekday_of_month");
  const [scheduleDay, setScheduleDay] = useState("1");
  const [scheduleDayOfWeek, setScheduleDayOfWeek] = useState("1");
  const [scheduleWeekOrdinal, setScheduleWeekOrdinal] = useState("last");
  const [scheduleAmount, setScheduleAmount] = useState("");

  const { data: paymentMethods, isLoading: pmLoading } = useQuery<PaymentMethod[]>({
    queryKey: ["/api/cleaning-accounts", accountId, "payment-methods"],
    queryFn: async () => {
      const res = await fetch(`/api/cleaning-accounts/${accountId}/payment-methods`);
      if (!res.ok) return [];
      return res.json();
    },
  });

  const { data: schedules, isLoading: schedLoading } = useQuery<BillingSchedule[]>({
    queryKey: ["/api/cleaning-accounts", accountId, "billing-schedule"],
    queryFn: async () => {
      const res = await fetch(`/api/cleaning-accounts/${accountId}/billing-schedule`);
      if (!res.ok) return [];
      return res.json();
    },
  });

  const { data: history, isLoading: histLoading } = useQuery<BillingHistoryEntry[]>({
    queryKey: ["/api/cleaning-accounts", accountId, "billing-history"],
    queryFn: async () => {
      const res = await fetch(`/api/cleaning-accounts/${accountId}/billing-history`);
      if (!res.ok) return [];
      return res.json();
    },
  });

  const removeCardMutation = useMutation({
    mutationFn: async (pmId: string) => {
      await apiRequest("DELETE", `/api/payment-methods/${pmId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts", accountId, "payment-methods"] });
      toast({ title: "Card removed" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const addScheduleMutation = useMutation({
    mutationFn: async () => {
      const body: any = {
        amount: Number(scheduleAmount),
        scheduleType,
      };
      if (scheduleType === "day_of_month") {
        body.scheduleDay = Number(scheduleDay);
      } else if (scheduleType === "weekday_of_month") {
        body.scheduleDayOfWeek = Number(scheduleDayOfWeek);
        body.scheduleWeekOrdinal = scheduleWeekOrdinal;
      }
      await apiRequest("POST", `/api/cleaning-accounts/${accountId}/billing-schedule`, body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts", accountId, "billing-schedule"] });
      toast({ title: "Billing schedule created" });
      setShowAddSchedule(false);
      setScheduleAmount("");
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const toggleScheduleMutation = useMutation({
    mutationFn: async ({ id, active }: { id: number; active: boolean }) => {
      await apiRequest("PATCH", `/api/billing-schedules/${id}`, { active });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts", accountId, "billing-schedule"] });
    },
  });

  const deleteScheduleMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/billing-schedules/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts", accountId, "billing-schedule"] });
      toast({ title: "Schedule deleted" });
    },
  });

  const manualChargeMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/cleaning-accounts/${accountId}/charge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: Number(chargeAmount), notes: chargeNotes || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Charge failed");
      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts", accountId, "billing-history"] });
      toast({ title: data.success ? "Payment processed successfully" : "Payment failed" });
      setShowManualCharge(false);
      setChargeAmount("");
      setChargeNotes("");
    },
    onError: (err: Error) => {
      toast({ title: "Charge failed", description: err.message, variant: "destructive" });
    },
  });

  const [stripeReady, setStripeReady] = useState<Promise<Stripe | null> | null>(null);
  useEffect(() => {
    setStripeReady(getStripePromise());
  }, []);

  const statusIcon = (status: string) => {
    switch (status) {
      case "succeeded": return <CheckCircle className="w-4 h-4 text-green-500" />;
      case "failed": return <XCircle className="w-4 h-4 text-red-500" />;
      default: return <AlertCircle className="w-4 h-4 text-amber-500" />;
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-primary" />
              Payment Methods
            </CardTitle>
            {canEdit && (
              <Button variant="outline" size="sm" onClick={() => setShowAddCard(true)} data-testid="button-add-card">
                <Plus className="w-4 h-4 mr-1" /> Add Card
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {pmLoading ? (
            <Skeleton className="h-12" />
          ) : !paymentMethods || paymentMethods.length === 0 ? (
            <p className="text-sm text-muted-foreground">No payment methods on file. Add a card to enable billing.</p>
          ) : (
            <div className="space-y-2">
              {paymentMethods.map(pm => (
                <div key={pm.id} className="flex items-center justify-between p-3 rounded-md border border-zinc-800 bg-zinc-900/50" data-testid={`card-pm-${pm.id}`}>
                  <div className="flex items-center gap-3">
                    <CreditCard className="w-5 h-5 text-muted-foreground" />
                    <div>
                      <p className="text-sm font-medium capitalize">{pm.brand} •••• {pm.last4}</p>
                      <p className="text-xs text-muted-foreground">Expires {pm.expMonth}/{pm.expYear}{pm.postalCode ? ` · Zip ${pm.postalCode}` : ""}</p>
                    </div>
                  </div>
                  {canEdit && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive"
                      onClick={() => removeCardMutation.mutate(pm.id)}
                      disabled={removeCardMutation.isPending}
                      data-testid={`button-remove-card-${pm.id}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base flex items-center gap-2">
              <Calendar className="w-4 h-4 text-primary" />
              Billing Schedule
            </CardTitle>
            <div className="flex gap-2">
              {canEdit && (
                <>
                  <Button variant="outline" size="sm" onClick={() => setShowManualCharge(true)} data-testid="button-manual-charge">
                    <Zap className="w-4 h-4 mr-1" /> Charge Now
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setShowAddSchedule(true)} data-testid="button-add-schedule">
                    <Plus className="w-4 h-4 mr-1" /> Add Schedule
                  </Button>
                </>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {schedLoading ? (
            <Skeleton className="h-16" />
          ) : !schedules || schedules.length === 0 ? (
            <p className="text-sm text-muted-foreground">No billing schedules configured. Add one to enable automatic billing.</p>
          ) : (
            <div className="space-y-3">
              {schedules.map(sched => (
                <div key={sched.id} className="flex items-center justify-between p-3 rounded-md border border-zinc-800 bg-zinc-900/50" data-testid={`card-schedule-${sched.id}`}>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant={sched.active ? "default" : "secondary"} className="text-xs">
                        {sched.active ? "Active" : "Paused"}
                      </Badge>
                      <span className="text-sm font-medium">{formatCurrency(sched.amount)}</span>
                    </div>
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatScheduleDescription(sched)}
                    </p>
                    {sched.nextBillingDate && (
                      <p className="text-xs text-muted-foreground">
                        Next billing: {formatDate(sched.nextBillingDate)}
                      </p>
                    )}
                    {sched.lastBilledAt && (
                      <p className="text-xs text-muted-foreground">
                        Last billed: {formatDate(sched.lastBilledAt)}
                      </p>
                    )}
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => toggleScheduleMutation.mutate({ id: sched.id, active: !sched.active })}
                        data-testid={`button-toggle-schedule-${sched.id}`}
                      >
                        {sched.active ? <Pause className="w-4 h-4 text-amber-500" /> : <Play className="w-4 h-4 text-green-500" />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive"
                        onClick={() => deleteScheduleMutation.mutate(sched.id)}
                        data-testid={`button-delete-schedule-${sched.id}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-primary" />
            Billing History
          </CardTitle>
        </CardHeader>
        <CardContent>
          {histLoading ? (
            <Skeleton className="h-24" />
          ) : !history || history.length === 0 ? (
            <p className="text-sm text-muted-foreground">No billing history yet.</p>
          ) : (
            <div className="space-y-2">
              {[...history].reverse().map(entry => (
                <div key={entry.id} className="flex items-center justify-between p-3 rounded-md border border-zinc-800 bg-zinc-900/50" data-testid={`billing-history-${entry.id}`}>
                  <div className="flex items-center gap-3">
                    {statusIcon(entry.status)}
                    <div>
                      <p className="text-sm font-medium">{formatCurrency(entry.amount)}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(entry.billedAt)}</p>
                      {entry.notes && <p className="text-xs text-muted-foreground mt-0.5">{entry.notes}</p>}
                    </div>
                  </div>
                  <Badge
                    variant={entry.status === "succeeded" ? "default" : entry.status === "failed" ? "destructive" : "secondary"}
                    className="text-xs capitalize"
                    data-testid={`badge-billing-status-${entry.id}`}
                  >
                    {entry.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {showAddCard && stripeReady && (
        <Dialog open onOpenChange={() => setShowAddCard(false)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-primary" />
                Add Payment Card
              </DialogTitle>
            </DialogHeader>
            <Elements stripe={stripeReady}>
              <AddCardForm
                accountId={accountId}
                onSuccess={() => {
                  setShowAddCard(false);
                  queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts", accountId, "payment-methods"] });
                }}
              />
            </Elements>
          </DialogContent>
        </Dialog>
      )}

      {showAddSchedule && (
        <Dialog open onOpenChange={() => setShowAddSchedule(false)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-primary" />
                Add Billing Schedule
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Billing Amount ($)</Label>
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={scheduleAmount}
                  onChange={e => setScheduleAmount(e.target.value)}
                  placeholder="0.00"
                  data-testid="input-schedule-amount"
                />
              </div>

              <div className="space-y-2">
                <Label>Schedule Type</Label>
                <Select value={scheduleType} onValueChange={setScheduleType}>
                  <SelectTrigger data-testid="select-schedule-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="day_of_month">Specific Day of Month</SelectItem>
                    <SelectItem value="weekday_of_month">Specific Weekday of Month</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {scheduleType === "day_of_month" && (
                <div className="space-y-2">
                  <Label>Day of Month</Label>
                  <Select value={scheduleDay} onValueChange={setScheduleDay}>
                    <SelectTrigger data-testid="select-schedule-day">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: 31 }, (_, i) => i + 1).map(d => (
                        <SelectItem key={d} value={String(d)}>{d}{d === 1 ? "st" : d === 2 ? "nd" : d === 3 ? "rd" : "th"}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {scheduleType === "weekday_of_month" && (
                <>
                  <div className="space-y-2">
                    <Label>Which Week</Label>
                    <Select value={scheduleWeekOrdinal} onValueChange={setScheduleWeekOrdinal}>
                      <SelectTrigger data-testid="select-schedule-ordinal">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WEEK_ORDINALS.map(o => (
                          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Day of Week</Label>
                    <Select value={scheduleDayOfWeek} onValueChange={setScheduleDayOfWeek}>
                      <SelectTrigger data-testid="select-schedule-dow">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DAYS_OF_WEEK.map((d, i) => (
                          <SelectItem key={i} value={String(i)}>{d}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}

              <div className="bg-zinc-900 border border-zinc-800 rounded-md p-3">
                <p className="text-sm text-muted-foreground">
                  This account will be charged <strong className="text-white">{scheduleAmount ? formatCurrency(Number(scheduleAmount)) : "$0.00"}</strong> on the{" "}
                  <strong className="text-white">
                    {scheduleType === "day_of_month"
                      ? `${scheduleDay}${Number(scheduleDay) === 1 ? "st" : Number(scheduleDay) === 2 ? "nd" : Number(scheduleDay) === 3 ? "rd" : "th"} of every month`
                      : `${WEEK_ORDINALS.find(o => o.value === scheduleWeekOrdinal)?.label || "Last"} ${DAYS_OF_WEEK[Number(scheduleDayOfWeek)]} of every month`}
                  </strong>
                </p>
              </div>

              <Button
                className="w-full"
                onClick={() => addScheduleMutation.mutate()}
                disabled={!scheduleAmount || Number(scheduleAmount) <= 0 || addScheduleMutation.isPending}
                data-testid="button-save-schedule"
              >
                {addScheduleMutation.isPending ? "Creating..." : "Create Billing Schedule"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {showManualCharge && (
        <Dialog open onOpenChange={() => setShowManualCharge(false)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Zap className="w-5 h-5 text-primary" />
                Charge Account Now
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Amount ($)</Label>
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={chargeAmount}
                  onChange={e => setChargeAmount(e.target.value)}
                  placeholder="0.00"
                  data-testid="input-charge-amount"
                />
              </div>
              <div className="space-y-2">
                <Label>Notes (optional)</Label>
                <Textarea
                  value={chargeNotes}
                  onChange={e => setChargeNotes(e.target.value)}
                  placeholder="Reason for charge..."
                  data-testid="input-charge-notes"
                />
              </div>
              <Button
                className="w-full"
                onClick={() => manualChargeMutation.mutate()}
                disabled={!chargeAmount || Number(chargeAmount) <= 0 || manualChargeMutation.isPending}
                data-testid="button-process-charge"
              >
                {manualChargeMutation.isPending ? "Processing..." : `Charge ${chargeAmount ? formatCurrency(Number(chargeAmount)) : "$0.00"}`}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
