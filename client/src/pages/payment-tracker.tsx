import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Wallet, Plus, Trash2, Users, Calendar, Filter, TrendingUp, TrendingDown,
  DollarSign, BarChart3, ArrowUpDown, Image, Eye, X, UserCheck, UserX
} from "lucide-react";
import type { NigerianPayment, NigerianTeamMember } from "@shared/schema";

type EnrichedPayment = NigerianPayment & {
  teamMemberName: string | null;
  loggedByName: string;
};

const PAYMENT_CATEGORIES = [
  "salary",
  "bonus",
  "reimbursement",
  "equipment",
  "transport",
  "data_allowance",
  "commission",
  "penalty_deduction",
  "advance",
  "contractor_fee",
  "miscellaneous",
];

const CATEGORY_LABELS: Record<string, string> = {
  salary: "Salary",
  bonus: "Bonus",
  reimbursement: "Reimbursement",
  equipment: "Equipment",
  transport: "Transport",
  data_allowance: "Data Allowance",
  commission: "Commission",
  penalty_deduction: "Penalty/Deduction",
  advance: "Advance",
  contractor_fee: "Contractor Fee",
  miscellaneous: "Miscellaneous",
};

const CURRENCY_OPTIONS = ["NGN", "USD"];

function formatCurrency(amount: number, currency: string = "NGN") {
  if (currency === "NGN") return `₦${amount.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  return `$${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getCategoryColor(cat: string) {
  const colors: Record<string, string> = {
    salary: "bg-blue-500/20 text-blue-400",
    bonus: "bg-green-500/20 text-green-400",
    reimbursement: "bg-yellow-500/20 text-yellow-400",
    equipment: "bg-purple-500/20 text-purple-400",
    transport: "bg-orange-500/20 text-orange-400",
    data_allowance: "bg-cyan-500/20 text-cyan-400",
    commission: "bg-emerald-500/20 text-emerald-400",
    penalty_deduction: "bg-red-500/20 text-red-400",
    advance: "bg-amber-500/20 text-amber-400",
    contractor_fee: "bg-indigo-500/20 text-indigo-400",
    miscellaneous: "bg-gray-500/20 text-gray-400",
  };
  return colors[cat] || "bg-gray-500/20 text-gray-400";
}

export default function PaymentTrackerPage() {
  const { toast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [showReceipt, setShowReceipt] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [filterCategory, setFilterCategory] = useState<string>("all");
  const [filterRecipient, setFilterRecipient] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState("payments");

  const [recipientType, setRecipientType] = useState("team_member");
  const [teamMemberId, setTeamMemberId] = useState("");
  const [outsiderName, setOutsiderName] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("NGN");
  const [reason, setReason] = useState("");
  const [category, setCategory] = useState("salary");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [notes, setNotes] = useState("");
  const [receiptImage, setReceiptImage] = useState<string | null>(null);

  const { data: payments, isLoading: paymentsLoading } = useQuery<EnrichedPayment[]>({
    queryKey: ["/api/nigerian-payments"],
  });

  const { data: stats, isLoading: statsLoading } = useQuery<any>({
    queryKey: ["/api/nigerian-payments/stats"],
  });

  const { data: teamData } = useQuery<{ members: NigerianTeamMember[]; requesterHierarchy: string }>({
    queryKey: ["/api/nigerian-team"],
  });

  const members = teamData?.members?.filter(m => m.status === "active") || [];

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest("POST", "/api/nigerian-payments", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-payments"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-payments/stats"] });
      toast({ title: "Payment logged successfully" });
      resetForm();
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/nigerian-payments/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-payments"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-payments/stats"] });
      toast({ title: "Payment record deleted" });
      setDeleteId(null);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  function resetForm() {
    setShowForm(false);
    setRecipientType("team_member");
    setTeamMemberId("");
    setOutsiderName("");
    setAmount("");
    setCurrency("NGN");
    setReason("");
    setCategory("salary");
    setDate(new Date().toISOString().split("T")[0]);
    setNotes("");
    setReceiptImage(null);
  }

  function handleReceiptUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "File too large", description: "Max 5MB", variant: "destructive" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setReceiptImage(reader.result as string);
    reader.readAsDataURL(file);
  }

  function handleSubmit() {
    if (!amount || !reason || !date || !category) {
      toast({ title: "Missing fields", description: "Fill in amount, reason, category, and date", variant: "destructive" });
      return;
    }
    createMutation.mutate({
      recipientType,
      teamMemberId: recipientType === "team_member" ? Number(teamMemberId) : null,
      outsiderName: recipientType === "outsider" ? outsiderName : null,
      amount: Number(amount),
      currency,
      reason,
      category,
      date,
      receiptImage,
      notes: notes || null,
    });
  }

  const filteredPayments = (payments || []).filter(p => {
    if (filterCategory !== "all" && p.category !== filterCategory) return false;
    if (filterRecipient === "team_member" && p.recipientType !== "team_member") return false;
    if (filterRecipient === "outsider" && p.recipientType !== "outsider") return false;
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      const name = p.recipientType === "team_member" ? (p.teamMemberName || "") : (p.outsiderName || "");
      if (!name.toLowerCase().includes(term) && !p.reason.toLowerCase().includes(term)) return false;
    }
    return true;
  });

  if (paymentsLoading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-24" />)}
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 max-w-[1400px] mx-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 rounded-lg">
            <Wallet className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold" data-testid="text-payment-tracker-title">Payment Tracker</h1>
            <p className="text-sm text-muted-foreground">Track all outgoing payments to team members and outsiders</p>
          </div>
        </div>
        <Button onClick={() => setShowForm(true)} data-testid="button-log-payment">
          <Plus className="w-4 h-4 mr-2" />
          Log Payment
        </Button>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList data-testid="tabs-payment-tracker">
          <TabsTrigger value="payments" data-testid="tab-payments">Payments</TabsTrigger>
          <TabsTrigger value="statistics" data-testid="tab-statistics">Statistics</TabsTrigger>
        </TabsList>

        <TabsContent value="payments" className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-muted-foreground" />
              <Select value={filterCategory} onValueChange={setFilterCategory}>
                <SelectTrigger className="w-40" data-testid="select-filter-category">
                  <SelectValue placeholder="Category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  {PAYMENT_CATEGORIES.map(cat => (
                    <SelectItem key={cat} value={cat}>{CATEGORY_LABELS[cat]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Select value={filterRecipient} onValueChange={setFilterRecipient}>
              <SelectTrigger className="w-40" data-testid="select-filter-recipient">
                <SelectValue placeholder="Recipient" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Recipients</SelectItem>
                <SelectItem value="team_member">Team Members</SelectItem>
                <SelectItem value="outsider">Outsiders</SelectItem>
              </SelectContent>
            </Select>
            <Input
              placeholder="Search by name or reason..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-64"
              data-testid="input-search-payments"
            />
            <span className="text-sm text-muted-foreground ml-auto">
              {filteredPayments.length} payment{filteredPayments.length !== 1 ? "s" : ""}
            </span>
          </div>

          {filteredPayments.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <Wallet className="w-12 h-12 mx-auto text-muted-foreground/30 mb-3" />
                <p className="text-muted-foreground">No payments found</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2">
              {filteredPayments.map(p => (
                <Card key={p.id} className="hover:border-primary/20 transition-colors" data-testid={`card-payment-${p.id}`}>
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm" data-testid={`text-payment-name-${p.id}`}>
                            {p.recipientType === "team_member" ? p.teamMemberName || "Unknown" : p.outsiderName || "Unknown"}
                          </span>
                          <Badge variant="outline" className={`text-xs ${p.recipientType === "team_member" ? "border-blue-500/30 text-blue-400" : "border-orange-500/30 text-orange-400"}`}>
                            {p.recipientType === "team_member" ? (
                              <><UserCheck className="w-3 h-3 mr-1" />Team</>
                            ) : (
                              <><UserX className="w-3 h-3 mr-1" />Outsider</>
                            )}
                          </Badge>
                          <Badge className={`text-xs ${getCategoryColor(p.category)}`}>
                            {CATEGORY_LABELS[p.category] || p.category}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">{p.reason}</p>
                        {p.notes && <p className="text-xs text-muted-foreground/70">{p.notes}</p>}
                        <div className="flex items-center gap-3 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {p.date}
                          </span>
                          <span>Logged by: {p.loggedByName}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-lg font-bold text-primary" data-testid={`text-payment-amount-${p.id}`}>
                          {formatCurrency(p.amount, p.currency)}
                        </span>
                        <div className="flex items-center gap-1">
                          {p.receiptImage && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setShowReceipt(p.receiptImage)}
                              data-testid={`button-view-receipt-${p.id}`}
                            >
                              <Eye className="w-4 h-4" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleteId(p.id)}
                            className="text-destructive hover:text-destructive"
                            data-testid={`button-delete-payment-${p.id}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="statistics" className="space-y-6">
          {statsLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-28" />)}
            </div>
          ) : stats ? (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <Card data-testid="stat-total-paid">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 text-muted-foreground mb-1">
                      <DollarSign className="w-4 h-4" />
                      <span className="text-xs font-medium uppercase">Total Paid Out</span>
                    </div>
                    <p className="text-2xl font-bold">{formatCurrency(stats.totalPaid)}</p>
                    <p className="text-xs text-muted-foreground">{stats.totalPayments} payments</p>
                  </CardContent>
                </Card>
                <Card data-testid="stat-this-month">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 text-muted-foreground mb-1">
                      <Calendar className="w-4 h-4" />
                      <span className="text-xs font-medium uppercase">This Month</span>
                    </div>
                    <p className="text-2xl font-bold">{formatCurrency(stats.thisMonthTotal)}</p>
                    <p className="text-xs text-muted-foreground">{stats.thisMonthCount} payments</p>
                  </CardContent>
                </Card>
                <Card data-testid="stat-avg-payment">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 text-muted-foreground mb-1">
                      <BarChart3 className="w-4 h-4" />
                      <span className="text-xs font-medium uppercase">Average Payment</span>
                    </div>
                    <p className="text-2xl font-bold">{formatCurrency(stats.avgPayment)}</p>
                  </CardContent>
                </Card>
                <Card data-testid="stat-largest">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 text-muted-foreground mb-1">
                      <ArrowUpDown className="w-4 h-4" />
                      <span className="text-xs font-medium uppercase">Range</span>
                    </div>
                    <p className="text-sm font-semibold text-green-400">{formatCurrency(stats.largestPayment)} largest</p>
                    <p className="text-sm font-semibold text-red-400">{formatCurrency(stats.smallestPayment)} smallest</p>
                  </CardContent>
                </Card>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card data-testid="stat-team-vs-outsider">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Users className="w-4 h-4" />
                      Team vs Outsider Breakdown
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full bg-blue-500" />
                        <span className="text-sm">Team Members</span>
                      </div>
                      <div className="text-right">
                        <span className="text-sm font-semibold">{formatCurrency(stats.teamMemberTotal)}</span>
                        <span className="text-xs text-muted-foreground ml-2">({stats.teamMemberCount} payments)</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full bg-orange-500" />
                        <span className="text-sm">Outsiders</span>
                      </div>
                      <div className="text-right">
                        <span className="text-sm font-semibold">{formatCurrency(stats.outsiderTotal)}</span>
                        <span className="text-xs text-muted-foreground ml-2">({stats.outsiderCount} payments)</span>
                      </div>
                    </div>
                    {stats.totalPaid > 0 && (
                      <div className="w-full h-3 bg-muted rounded-full overflow-hidden flex">
                        <div
                          className="h-full bg-blue-500 transition-all"
                          style={{ width: `${(stats.teamMemberTotal / stats.totalPaid) * 100}%` }}
                        />
                        <div
                          className="h-full bg-orange-500 transition-all"
                          style={{ width: `${(stats.outsiderTotal / stats.totalPaid) * 100}%` }}
                        />
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card data-testid="stat-most-least-paid">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <TrendingUp className="w-4 h-4" />
                      Top & Bottom Recipients
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {stats.mostPaid && (
                      <div className="flex items-center justify-between p-2 bg-green-500/5 rounded-lg border border-green-500/10">
                        <div className="flex items-center gap-2">
                          <TrendingUp className="w-4 h-4 text-green-400" />
                          <div>
                            <p className="text-sm font-medium">{stats.mostPaid.name}</p>
                            <p className="text-xs text-muted-foreground">Most paid ({stats.mostPaid.count} payments)</p>
                          </div>
                        </div>
                        <span className="font-semibold text-green-400">{formatCurrency(stats.mostPaid.total)}</span>
                      </div>
                    )}
                    {stats.leastPaid && stats.leastPaid.name !== stats.mostPaid?.name && (
                      <div className="flex items-center justify-between p-2 bg-red-500/5 rounded-lg border border-red-500/10">
                        <div className="flex items-center gap-2">
                          <TrendingDown className="w-4 h-4 text-red-400" />
                          <div>
                            <p className="text-sm font-medium">{stats.leastPaid.name}</p>
                            <p className="text-xs text-muted-foreground">Least paid ({stats.leastPaid.count} payments)</p>
                          </div>
                        </div>
                        <span className="font-semibold text-red-400">{formatCurrency(stats.leastPaid.total)}</span>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card data-testid="stat-by-category">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <BarChart3 className="w-4 h-4" />
                      By Category
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2">
                      {Object.entries(stats.byCategory || {})
                        .sort(([, a]: any, [, b]: any) => b.total - a.total)
                        .map(([cat, data]: [string, any]) => (
                        <div key={cat} className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Badge className={`text-xs ${getCategoryColor(cat)}`}>
                              {CATEGORY_LABELS[cat] || cat}
                            </Badge>
                          </div>
                          <div className="text-right">
                            <span className="text-sm font-semibold">{formatCurrency(data.total)}</span>
                            <span className="text-xs text-muted-foreground ml-2">({data.count})</span>
                          </div>
                        </div>
                      ))}
                      {Object.keys(stats.byCategory || {}).length === 0 && (
                        <p className="text-sm text-muted-foreground text-center py-4">No data yet</p>
                      )}
                    </div>
                  </CardContent>
                </Card>

                <Card data-testid="stat-by-month">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Calendar className="w-4 h-4" />
                      Monthly Breakdown
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {Object.entries(stats.byMonth || {})
                        .sort(([a], [b]) => b.localeCompare(a))
                        .map(([month, data]: [string, any]) => (
                        <div key={month} className="flex items-center justify-between">
                          <span className="text-sm text-muted-foreground">{month}</span>
                          <div className="text-right">
                            <span className="text-sm font-semibold">{formatCurrency(data.total)}</span>
                            <span className="text-xs text-muted-foreground ml-2">({data.count} payments)</span>
                          </div>
                        </div>
                      ))}
                      {Object.keys(stats.byMonth || {}).length === 0 && (
                        <p className="text-sm text-muted-foreground text-center py-4">No data yet</p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>

              {stats.recipientStats && stats.recipientStats.length > 0 && (
                <Card data-testid="stat-recipient-ranking">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Users className="w-4 h-4" />
                      All Recipients Ranked by Total Received
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2 max-h-80 overflow-y-auto">
                      {stats.recipientStats.map((r: any, i: number) => (
                        <div key={i} className="flex items-center justify-between p-2 bg-muted/30 rounded-lg">
                          <div className="flex items-center gap-3">
                            <span className="text-xs font-bold text-muted-foreground w-6 text-right">#{i + 1}</span>
                            <span className="text-sm font-medium">{r.name}</span>
                          </div>
                          <div className="text-right">
                            <span className="text-sm font-semibold">{formatCurrency(r.total)}</span>
                            <span className="text-xs text-muted-foreground ml-2">({r.count} payments)</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          ) : null}
        </TabsContent>
      </Tabs>

      <Dialog open={showForm} onOpenChange={(open) => { if (!open) resetForm(); }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wallet className="w-5 h-5" />
              Log Payment
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Recipient Type</Label>
              <Select value={recipientType} onValueChange={setRecipientType}>
                <SelectTrigger data-testid="select-recipient-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="team_member">Team Member</SelectItem>
                  <SelectItem value="outsider">Outsider</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {recipientType === "team_member" ? (
              <div>
                <Label>Team Member</Label>
                <Select value={teamMemberId} onValueChange={setTeamMemberId}>
                  <SelectTrigger data-testid="select-team-member">
                    <SelectValue placeholder="Select team member" />
                  </SelectTrigger>
                  <SelectContent>
                    {members.map(m => (
                      <SelectItem key={m.id} value={String(m.id)}>{m.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div>
                <Label>Outsider Name</Label>
                <Input
                  value={outsiderName}
                  onChange={e => setOutsiderName(e.target.value)}
                  placeholder="Enter name of person being paid"
                  data-testid="input-outsider-name"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Amount</Label>
                <Input
                  type="number"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  placeholder="0.00"
                  data-testid="input-amount"
                />
              </div>
              <div>
                <Label>Currency</Label>
                <Select value={currency} onValueChange={setCurrency}>
                  <SelectTrigger data-testid="select-currency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURRENCY_OPTIONS.map(c => (
                      <SelectItem key={c} value={c}>{c === "NGN" ? "₦ NGN" : "$ USD"}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label>Category</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger data-testid="select-category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_CATEGORIES.map(cat => (
                    <SelectItem key={cat} value={cat}>{CATEGORY_LABELS[cat]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label>Reason</Label>
              <Input
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder="What is this payment for?"
                data-testid="input-reason"
              />
            </div>

            <div>
              <Label>Date</Label>
              <Input
                type="date"
                value={date}
                onChange={e => setDate(e.target.value)}
                data-testid="input-date"
              />
            </div>

            <div>
              <Label>Receipt Screenshot (optional)</Label>
              <div className="mt-1">
                {receiptImage ? (
                  <div className="relative border rounded-lg overflow-hidden">
                    <img src={receiptImage} alt="Receipt" className="w-full max-h-48 object-contain bg-black/5" />
                    <Button
                      variant="destructive"
                      size="icon"
                      className="absolute top-2 right-2 w-6 h-6"
                      onClick={() => setReceiptImage(null)}
                    >
                      <X className="w-3 h-3" />
                    </Button>
                  </div>
                ) : (
                  <label className="flex items-center gap-2 p-3 border border-dashed rounded-lg cursor-pointer hover:border-primary/50 transition-colors">
                    <Image className="w-5 h-5 text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">Click to upload receipt</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleReceiptUpload}
                      data-testid="input-receipt-upload"
                    />
                  </label>
                )}
              </div>
            </div>

            <div>
              <Label>Notes (optional)</Label>
              <Textarea
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Additional notes..."
                rows={2}
                data-testid="input-notes"
              />
            </div>

            <Button
              onClick={handleSubmit}
              className="w-full"
              disabled={createMutation.isPending}
              data-testid="button-submit-payment"
            >
              {createMutation.isPending ? "Saving..." : "Log Payment"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!showReceipt} onOpenChange={() => setShowReceipt(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Receipt</DialogTitle>
          </DialogHeader>
          {showReceipt && (
            <img src={showReceipt} alt="Receipt" className="w-full rounded-lg" data-testid="img-receipt-preview" />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteId !== null} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Payment Record</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this payment record? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteId && deleteMutation.mutate(deleteId)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="button-confirm-delete"
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
