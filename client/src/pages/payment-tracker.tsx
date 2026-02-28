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
  DollarSign, BarChart3, ArrowUpDown, Image, Eye, X, UserCheck, UserX,
  Globe, PieChart, LineChart, BarChart2, FileText, Briefcase, HelpCircle, Loader2, UserMinus
} from "lucide-react";
import {
  PieChart as RechartsPieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer,
  BarChart as RechartsBarChart, Bar, XAxis, YAxis, CartesianGrid,
  LineChart as RechartsLineChart, Line, Area, AreaChart
} from "recharts";
import type { NigerianPayment, NigerianTeamMember, Partner, FormerTeamMember } from "@shared/schema";

type EnrichedPayment = NigerianPayment & {
  teamMemberName: string | null;
  userName: string | null;
  partnerName: string | null;
  formerTeamMemberName: string | null;
  loggedByName: string;
};

type User = { id: number; username: string; name: string; role: string; firedAt: string | null };

const PAYMENT_CATEGORIES = [
  "salary", "bonus", "reimbursement", "equipment", "transport",
  "data_allowance", "commission", "penalty_deduction", "advance",
  "contractor_fee", "miscellaneous",
];

const CATEGORY_LABELS: Record<string, string> = {
  salary: "Salary", bonus: "Bonus", reimbursement: "Reimbursement",
  equipment: "Equipment", transport: "Transport", data_allowance: "Data Allowance",
  commission: "Commission", penalty_deduction: "Penalty/Deduction", advance: "Advance",
  contractor_fee: "Contractor Fee", miscellaneous: "Miscellaneous",
};

const RECIPIENT_TYPE_LABELS: Record<string, string> = {
  team_member: "Team Member", employee: "Employee", partner: "Partner", outsider: "Outsider",
  project_work: "Project Work", misc: "MISC", former_team_member: "Former Team Member", mixed: "Mixed",
};

const CHART_COLORS = [
  "#ef4444", "#3b82f6", "#22c55e", "#f59e0b", "#8b5cf6",
  "#06b6d4", "#ec4899", "#14b8a6", "#f97316", "#6366f1",
  "#84cc16", "#e11d48",
];

function formatCurrency(amount: number, currency: string = "NGN") {
  if (currency === "NGN") return `₦${amount.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  return `$${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getCategoryColor(cat: string) {
  const colors: Record<string, string> = {
    salary: "bg-blue-500/20 text-blue-400", bonus: "bg-green-500/20 text-green-400",
    reimbursement: "bg-yellow-500/20 text-yellow-400", equipment: "bg-purple-500/20 text-purple-400",
    transport: "bg-orange-500/20 text-orange-400", data_allowance: "bg-cyan-500/20 text-cyan-400",
    commission: "bg-emerald-500/20 text-emerald-400", penalty_deduction: "bg-red-500/20 text-red-400",
    advance: "bg-amber-500/20 text-amber-400", contractor_fee: "bg-indigo-500/20 text-indigo-400",
    miscellaneous: "bg-gray-500/20 text-gray-400",
  };
  return colors[cat] || "bg-gray-500/20 text-gray-400";
}

function getRecipientDisplayName(p: EnrichedPayment) {
  if (p.recipientType === "team_member") return p.teamMemberName || p.userName || "Unknown";
  if (p.recipientType === "employee") return p.userName || "Unknown";
  if (p.recipientType === "partner") return p.partnerName || "Unknown";
  if (p.recipientType === "former_team_member") return p.formerTeamMemberName || "Unknown";
  if (p.recipientType === "project_work" || p.recipientType === "misc") return p.outsiderName || "Unknown";
  return p.outsiderName || "Unknown";
}

function isReceiptPdf(receipt: string): boolean {
  return receipt.startsWith("data:application/pdf");
}

function CustomTooltipContent({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-background border rounded-lg p-3 shadow-lg">
      {label && <p className="text-sm font-medium mb-1">{label}</p>}
      {payload.map((entry: any, i: number) => (
        <p key={i} className="text-sm" style={{ color: entry.color }}>
          {entry.name}: {typeof entry.value === "number" ? formatCurrency(entry.value) : entry.value}
        </p>
      ))}
    </div>
  );
}

function PieLabelRenderer({ cx, cy, midAngle, innerRadius, outerRadius, percent }: any) {
  if (percent < 0.05) return null;
  const RADIAN = Math.PI / 180;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);
  return (
    <text x={x} y={y} fill="white" textAnchor="middle" dominantBaseline="central" fontSize={12} fontWeight={600}>
      {`${(percent * 100).toFixed(0)}%`}
    </text>
  );
}

export default function PaymentTrackerPage() {
  const { toast } = useToast();
  const [regionTab, setRegionTab] = useState("us");
  const [showRegionPicker, setShowRegionPicker] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [formRegion, setFormRegion] = useState("us");
  const [showReceipt, setShowReceipt] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<{ matches: any[] } | null>(null);
  const [pendingPayment, setPendingPayment] = useState<any>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [filterCategory, setFilterCategory] = useState<string>("all");
  const [filterRecipient, setFilterRecipient] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [activeTab, setActiveTab] = useState("payments");
  const [chartType, setChartType] = useState<Record<string, string>>({});

  const [recipientType, setRecipientType] = useState("team_member");
  const [teamMemberId, setTeamMemberId] = useState("");
  const [userId, setUserId] = useState("");
  const [partnerId, setPartnerId] = useState("");
  const [formerMemberId, setFormerMemberId] = useState("");
  const [addingFormerMember, setAddingFormerMember] = useState(false);
  const [newFormerMemberName, setNewFormerMemberName] = useState("");
  const [outsiderName, setOutsiderName] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [reason, setReason] = useState("");
  const [category, setCategory] = useState("salary");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [notes, setNotes] = useState("");
  const [receiptImage, setReceiptImage] = useState<string | null>(null);

  const { data: usPayments, isLoading: usLoading } = useQuery<EnrichedPayment[]>({
    queryKey: ["/api/nigerian-payments?paymentRegion=us"],
  });

  const { data: ngPayments, isLoading: ngLoading } = useQuery<EnrichedPayment[]>({
    queryKey: ["/api/nigerian-payments?paymentRegion=nigerian"],
  });

  const { data: usStats, isLoading: usStatsLoading } = useQuery<any>({
    queryKey: ["/api/nigerian-payments/stats?paymentRegion=us"],
  });

  const { data: ngStats, isLoading: ngStatsLoading } = useQuery<any>({
    queryKey: ["/api/nigerian-payments/stats?paymentRegion=nigerian"],
  });

  const { data: overallStats } = useQuery<any>({
    queryKey: ["/api/nigerian-payments/stats"],
  });

  const { data: teamData } = useQuery<{ members: NigerianTeamMember[]; requesterHierarchy: string }>({
    queryKey: ["/api/nigerian-team"],
  });

  const { data: usUsers } = useQuery<User[]>({
    queryKey: ["/api/admin/team"],
  });

  const { data: partnersData } = useQuery<Partner[]>({
    queryKey: ["/api/partners"],
  });

  const { data: formerTeamMembers } = useQuery<FormerTeamMember[]>({
    queryKey: ["/api/former-team-members"],
  });

  const nigerianMembers = teamData?.members?.filter(m => m.status === "active") || [];
  const activeUsUsers = (usUsers || []).filter(u => !u.firedAt);
  const activePartners = (partnersData || []).filter(p => p.status === "active");

  const payments = regionTab === "us" ? usPayments : ngPayments;
  const stats = regionTab === "us" ? usStats : ngStats;
  const paymentsLoading = regionTab === "us" ? usLoading : ngLoading;
  const statsLoading = regionTab === "us" ? usStatsLoading : ngStatsLoading;

  function invalidateAllPaymentQueries() {
    queryClient.invalidateQueries({ queryKey: ["/api/nigerian-payments?paymentRegion=us"] });
    queryClient.invalidateQueries({ queryKey: ["/api/nigerian-payments?paymentRegion=nigerian"] });
    queryClient.invalidateQueries({ queryKey: ["/api/nigerian-payments/stats?paymentRegion=us"] });
    queryClient.invalidateQueries({ queryKey: ["/api/nigerian-payments/stats?paymentRegion=nigerian"] });
    queryClient.invalidateQueries({ queryKey: ["/api/nigerian-payments/stats"] });
  }

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest("POST", "/api/nigerian-payments", data);
      return res.json();
    },
    onSuccess: () => {
      setIsSubmitting(false);
      invalidateAllPaymentQueries();
      toast({ title: "Payment logged successfully" });
      resetForm();
    },
    onError: (err: any) => {
      setIsSubmitting(false);
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const createFormerMemberMutation = useMutation({
    mutationFn: async (data: { name: string; region: string }) => {
      const res = await apiRequest("POST", "/api/former-team-members", data);
      return res.json();
    },
    onSuccess: (newMember: FormerTeamMember) => {
      queryClient.invalidateQueries({ queryKey: ["/api/former-team-members"] });
      setFormerMemberId(String(newMember.id));
      setAddingFormerMember(false);
      setNewFormerMemberName("");
      toast({ title: "Former team member added" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteFormerMemberMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/former-team-members/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/former-team-members"] });
      toast({ title: "Former team member removed" });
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
      invalidateAllPaymentQueries();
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
    setUserId("");
    setPartnerId("");
    setFormerMemberId("");
    setAddingFormerMember(false);
    setNewFormerMemberName("");
    setOutsiderName("");
    setAmount("");
    setCurrency(formRegion === "us" ? "USD" : "NGN");
    setReason("");
    setCategory("salary");
    setDate(new Date().toISOString().split("T")[0]);
    setNotes("");
    setReceiptImage(null);
  }

  function openRegionPicker() {
    setShowRegionPicker(true);
  }

  function selectRegionAndOpenForm(region: string) {
    setFormRegion(region);
    setRecipientType("team_member");
    setCurrency(region === "us" ? "USD" : "NGN");
    setShowRegionPicker(false);
    setShowForm(true);
  }

  function handleReceiptUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: "File too large", description: "Max 10MB", variant: "destructive" });
      return;
    }
    const validTypes = ["image/jpeg", "image/png", "image/gif", "image/webp", "application/pdf"];
    if (!validTypes.includes(file.type)) {
      toast({ title: "Invalid file type", description: "Upload an image or PDF", variant: "destructive" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setReceiptImage(reader.result as string);
    reader.readAsDataURL(file);
  }

  function buildPaymentData() {
    const isUsTeamMember = recipientType === "team_member" && formRegion === "us";
    const isNgTeamMember = recipientType === "team_member" && formRegion === "nigerian";
    return {
      paymentRegion: formRegion,
      recipientType,
      teamMemberId: isNgTeamMember ? Number(teamMemberId) : null,
      userId: isUsTeamMember ? Number(userId) : null,
      partnerId: recipientType === "partner" ? Number(partnerId) : null,
      formerTeamMemberId: recipientType === "former_team_member" ? Number(formerMemberId) : null,
      outsiderName: (recipientType === "project_work" || recipientType === "misc") ? outsiderName : null,
      amount: Number(amount),
      currency,
      reason,
      category,
      date,
      receiptImage,
      notes: notes || null,
    };
  }

  async function handleSubmit() {
    if (isSubmitting || createMutation.isPending) return;

    if (!amount || !reason || !date || !category) {
      toast({ title: "Missing fields", description: "Fill in amount, reason, category, and date", variant: "destructive" });
      return;
    }
    const isUsTeamMember = recipientType === "team_member" && formRegion === "us";
    const isNgTeamMember = recipientType === "team_member" && formRegion === "nigerian";
    if (isNgTeamMember && !teamMemberId) {
      toast({ title: "Missing field", description: "Please select a team member", variant: "destructive" });
      return;
    }
    if (isUsTeamMember && !userId) {
      toast({ title: "Missing field", description: "Please select a team member", variant: "destructive" });
      return;
    }
    if (recipientType === "partner" && !partnerId) {
      toast({ title: "Missing field", description: "Please select a partner", variant: "destructive" });
      return;
    }
    if ((recipientType === "project_work" || recipientType === "misc") && !outsiderName.trim()) {
      toast({ title: "Missing field", description: "Please enter a recipient name", variant: "destructive" });
      return;
    }
    if (recipientType === "former_team_member" && !formerMemberId) {
      toast({ title: "Missing field", description: "Please select a former team member", variant: "destructive" });
      return;
    }

    setIsSubmitting(true);
    const paymentData = buildPaymentData();

    try {
      const res = await apiRequest("POST", "/api/nigerian-payments/check-duplicate", {
        paymentRegion: formRegion,
        recipientType,
        teamMemberId: isNgTeamMember ? teamMemberId : null,
        userId: isUsTeamMember ? userId : null,
        partnerId: recipientType === "partner" ? partnerId : null,
        formerTeamMemberId: recipientType === "former_team_member" ? formerMemberId : null,
        outsiderName: (recipientType === "project_work" || recipientType === "misc") ? outsiderName : null,
        amount: Number(amount),
        date,
      });
      const dupCheck = await res.json();
      if (dupCheck.isDuplicate && dupCheck.matches.length > 0) {
        setPendingPayment(paymentData);
        setDuplicateWarning({ matches: dupCheck.matches });
        setIsSubmitting(false);
        return;
      }
    } catch (err: any) {
      toast({ title: "Error checking for duplicates", description: err.message || "Please try again", variant: "destructive" });
      setIsSubmitting(false);
      return;
    }

    createMutation.mutate(paymentData);
  }

  function confirmDuplicateSubmit() {
    if (pendingPayment) {
      createMutation.mutate(pendingPayment);
    }
    setDuplicateWarning(null);
    setPendingPayment(null);
  }

  function cancelDuplicateSubmit() {
    setDuplicateWarning(null);
    setPendingPayment(null);
  }

  const filteredPayments = (payments || []).filter(p => {
    if (filterCategory !== "all" && p.category !== filterCategory) return false;
    if (filterRecipient !== "all" && p.recipientType !== filterRecipient) return false;
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      const name = getRecipientDisplayName(p);
      if (!name.toLowerCase().includes(term) && !p.reason.toLowerCase().includes(term)) return false;
    }
    return true;
  }).sort((a, b) => {
    const dateA = new Date(a.date).getTime();
    const dateB = new Date(b.date).getTime();
    return sortDirection === "asc" ? dateA - dateB : dateB - dateA;
  });

  function getChartType(chartId: string, defaultType: string = "pie") {
    return chartType[chartId] || defaultType;
  }

  function setChart(chartId: string, type: string) {
    setChartType(prev => ({ ...prev, [chartId]: type }));
  }

  function ChartToggle({ chartId, options, defaultType = "pie" }: { chartId: string; options: string[]; defaultType?: string }) {
    const current = getChartType(chartId, defaultType);
    const icons: Record<string, any> = { pie: PieChart, bar: BarChart2, line: LineChart, area: LineChart };
    return (
      <div className="flex items-center gap-1">
        {options.map(opt => {
          const Icon = icons[opt] || BarChart2;
          return (
            <Button
              key={opt}
              variant={current === opt ? "default" : "ghost"}
              size="icon"
              className="w-7 h-7"
              onClick={() => setChart(chartId, opt)}
              data-testid={`chart-toggle-${chartId}-${opt}`}
            >
              <Icon className="w-3.5 h-3.5" />
            </Button>
          );
        })}
      </div>
    );
  }

  if (paymentsLoading && !payments) {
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

  const categoryChartData = Object.entries(stats?.byCategory || {})
    .sort(([, a]: any, [, b]: any) => b.total - a.total)
    .map(([cat, data]: [string, any], i) => ({
      name: CATEGORY_LABELS[cat] || cat,
      value: data.total,
      count: data.count,
      fill: CHART_COLORS[i % CHART_COLORS.length],
    }));

  const monthlyChartData = Object.entries(stats?.byMonth || {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, data]: [string, any]) => ({
      name: month,
      total: data.total,
      count: data.count,
    }));

  const recipientChartData = (stats?.recipientStats || []).slice(0, 10).map((r: any, i: number) => ({
    name: r.name.length > 15 ? r.name.substring(0, 15) + "..." : r.name,
    fullName: r.name,
    total: r.total,
    count: r.count,
    fill: CHART_COLORS[i % CHART_COLORS.length],
  }));

  const recipientTypeData = Object.entries(stats?.byRecipientType || {}).map(([type, data]: [string, any], i) => ({
    name: RECIPIENT_TYPE_LABELS[type] || type,
    value: data.total,
    count: data.count,
    fill: CHART_COLORS[i % CHART_COLORS.length],
  }));

  const currencyData = Object.entries(stats?.byCurrency || {}).map(([cur, data]: [string, any], i) => ({
    name: cur,
    value: data.total,
    count: data.count,
    fill: CHART_COLORS[i % CHART_COLORS.length],
  }));

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6 max-w-[1400px] mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 rounded-lg">
            <Wallet className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold" data-testid="text-payment-tracker-title">Payment Tracker</h1>
            <p className="text-sm text-muted-foreground">Track all outgoing payments across US and Nigerian teams</p>
          </div>
        </div>
        <Button onClick={openRegionPicker} data-testid="button-log-payment">
          <Plus className="w-4 h-4 mr-2" />
          Log Payment
        </Button>
      </div>

      {overallStats?.regionSummary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card className="border-blue-500/20" data-testid="stat-us-summary">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 text-blue-400 mb-1">
                <Globe className="w-4 h-4" />
                <span className="text-xs font-medium uppercase">US Payments</span>
              </div>
              <p className="text-xl font-bold">{formatCurrency(overallStats.regionSummary.usTotal, "USD")}</p>
              <p className="text-xs text-muted-foreground">{overallStats.regionSummary.usCount} payments</p>
            </CardContent>
          </Card>
          <Card className="border-green-500/20" data-testid="stat-ng-summary">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 text-green-400 mb-1">
                <Globe className="w-4 h-4" />
                <span className="text-xs font-medium uppercase">Nigerian Payments</span>
              </div>
              <p className="text-xl font-bold">{formatCurrency(overallStats.regionSummary.ngTotal, "NGN")}</p>
              <p className="text-xs text-muted-foreground">{overallStats.regionSummary.ngCount} payments</p>
            </CardContent>
          </Card>
          <Card data-testid="stat-overall-total">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <DollarSign className="w-4 h-4" />
                <span className="text-xs font-medium uppercase">Combined Total</span>
              </div>
              <p className="text-xl font-bold">{overallStats.totalPayments} payments</p>
              <p className="text-xs text-muted-foreground">across all regions</p>
            </CardContent>
          </Card>
          <Card data-testid="stat-overall-avg">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <BarChart3 className="w-4 h-4" />
                <span className="text-xs font-medium uppercase">This Month</span>
              </div>
              <p className="text-xl font-bold">{overallStats.thisMonthCount} payments</p>
              <p className="text-xs text-muted-foreground">{formatCurrency(overallStats.thisMonthTotal)}</p>
            </CardContent>
          </Card>
        </div>
      )}

      <Tabs value={regionTab} onValueChange={setRegionTab} data-testid="tabs-region">
        <TabsList className="mb-4">
          <TabsTrigger value="us" className="gap-2" data-testid="tab-us">
            <Globe className="w-4 h-4" /> US Payments
          </TabsTrigger>
          <TabsTrigger value="nigerian" className="gap-2" data-testid="tab-nigerian">
            <Globe className="w-4 h-4" /> Nigerian Payments
          </TabsTrigger>
        </TabsList>

        <TabsContent value={regionTab}>
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList data-testid="tabs-payment-tracker">
              <TabsTrigger value="payments" data-testid="tab-payments">Payments</TabsTrigger>
              <TabsTrigger value="statistics" data-testid="tab-statistics">Statistics</TabsTrigger>
              <TabsTrigger value="former_members" data-testid="tab-former-members">Former Members</TabsTrigger>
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
                    {regionTab === "us" ? (
                      <>
                        <SelectItem value="team_member">Team Members</SelectItem>
                        <SelectItem value="partner">Partners</SelectItem>
                      </>
                    ) : (
                      <>
                        <SelectItem value="team_member">Team Members</SelectItem>
                        <SelectItem value="project_work">Project Work</SelectItem>
                        <SelectItem value="misc">MISC</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
                <Input
                  placeholder="Search by name or reason..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  className="w-64"
                  data-testid="input-search-payments"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSortDirection(prev => prev === "asc" ? "desc" : "asc")}
                  className="flex items-center gap-1.5"
                  data-testid="button-sort-date"
                >
                  <ArrowUpDown className="w-4 h-4" />
                  {sortDirection === "asc" ? "Oldest First" : "Newest First"}
                </Button>
                <span className="text-sm text-muted-foreground ml-auto">
                  {filteredPayments.length} payment{filteredPayments.length !== 1 ? "s" : ""}
                </span>
              </div>

              {filteredPayments.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center">
                    <Wallet className="w-12 h-12 mx-auto text-muted-foreground/30 mb-3" />
                    <p className="text-muted-foreground">No {regionTab === "us" ? "US" : "Nigerian"} payments found</p>
                    <Button variant="outline" className="mt-3" onClick={openRegionPicker}>
                      <Plus className="w-4 h-4 mr-2" /> Log First Payment
                    </Button>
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
                                {getRecipientDisplayName(p)}
                              </span>
                              <Badge variant="outline" className={`text-xs ${
                                p.recipientType === "team_member" ? "border-blue-500/30 text-blue-400" :
                                p.recipientType === "employee" ? "border-emerald-500/30 text-emerald-400" :
                                p.recipientType === "partner" ? "border-purple-500/30 text-purple-400" :
                                p.recipientType === "project_work" ? "border-amber-500/30 text-amber-400" :
                                p.recipientType === "misc" ? "border-cyan-500/30 text-cyan-400" :
                                p.recipientType === "former_team_member" ? "border-rose-500/30 text-rose-400" :
                                "border-orange-500/30 text-orange-400"
                              }`}>
                                {p.recipientType === "team_member" && <><UserCheck className="w-3 h-3 mr-1" />Team Member</>}
                                {p.recipientType === "employee" && <><UserCheck className="w-3 h-3 mr-1" />Team Member</>}
                                {p.recipientType === "partner" && <><Users className="w-3 h-3 mr-1" />Partner</>}
                                {p.recipientType === "project_work" && <><Briefcase className="w-3 h-3 mr-1" />Project Work</>}
                                {p.recipientType === "misc" && <><HelpCircle className="w-3 h-3 mr-1" />MISC</>}
                                {p.recipientType === "former_team_member" && <><UserMinus className="w-3 h-3 mr-1" />Former Member</>}
                                {p.recipientType === "outsider" && <><UserX className="w-3 h-3 mr-1" />Outsider</>}
                              </Badge>
                              <Badge className={`text-xs ${getCategoryColor(p.category)}`}>
                                {CATEGORY_LABELS[p.category] || p.category}
                              </Badge>
                              <Badge variant="outline" className="text-xs">
                                {p.currency}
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
                                <Button variant="ghost" size="icon" onClick={() => setShowReceipt(p.receiptImage)} data-testid={`button-view-receipt-${p.id}`}>
                                  <Eye className="w-4 h-4" />
                                </Button>
                              )}
                              <Button variant="ghost" size="icon" onClick={() => setDeleteId(p.id)} className="text-destructive hover:text-destructive" data-testid={`button-delete-payment-${p.id}`}>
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
                        <p className="text-2xl font-bold">{formatCurrency(stats.totalPaid, regionTab === "us" ? "USD" : "NGN")}</p>
                        <p className="text-xs text-muted-foreground">{stats.totalPayments} payments</p>
                      </CardContent>
                    </Card>
                    <Card data-testid="stat-this-month">
                      <CardContent className="p-4">
                        <div className="flex items-center gap-2 text-muted-foreground mb-1">
                          <Calendar className="w-4 h-4" />
                          <span className="text-xs font-medium uppercase">This Month</span>
                        </div>
                        <p className="text-2xl font-bold">{formatCurrency(stats.thisMonthTotal, regionTab === "us" ? "USD" : "NGN")}</p>
                        <p className="text-xs text-muted-foreground">{stats.thisMonthCount} payments</p>
                      </CardContent>
                    </Card>
                    <Card data-testid="stat-avg-payment">
                      <CardContent className="p-4">
                        <div className="flex items-center gap-2 text-muted-foreground mb-1">
                          <BarChart3 className="w-4 h-4" />
                          <span className="text-xs font-medium uppercase">Average Payment</span>
                        </div>
                        <p className="text-2xl font-bold">{formatCurrency(stats.avgPayment, regionTab === "us" ? "USD" : "NGN")}</p>
                      </CardContent>
                    </Card>
                    <Card data-testid="stat-largest">
                      <CardContent className="p-4">
                        <div className="flex items-center gap-2 text-muted-foreground mb-1">
                          <ArrowUpDown className="w-4 h-4" />
                          <span className="text-xs font-medium uppercase">Range</span>
                        </div>
                        <p className="text-sm font-semibold text-green-400">{formatCurrency(stats.largestPayment, regionTab === "us" ? "USD" : "NGN")} largest</p>
                        <p className="text-sm font-semibold text-red-400">{formatCurrency(stats.smallestPayment, regionTab === "us" ? "USD" : "NGN")} smallest</p>
                      </CardContent>
                    </Card>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Card data-testid="stat-by-category-chart">
                      <CardHeader className="pb-2">
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-sm flex items-center gap-2">
                            <PieChart className="w-4 h-4" />
                            Spending by Category
                          </CardTitle>
                          <ChartToggle chartId="category" options={["pie", "bar"]} defaultType="pie" />
                        </div>
                      </CardHeader>
                      <CardContent>
                        {categoryChartData.length === 0 ? (
                          <p className="text-sm text-muted-foreground text-center py-8">No data yet</p>
                        ) : getChartType("category", "pie") === "pie" ? (
                          <ResponsiveContainer width="100%" height={280}>
                            <RechartsPieChart>
                              <Pie data={categoryChartData} cx="50%" cy="50%" outerRadius={100} dataKey="value" labelLine={false} label={PieLabelRenderer}>
                                {categoryChartData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                              </Pie>
                              <Tooltip content={<CustomTooltipContent />} />
                              <Legend />
                            </RechartsPieChart>
                          </ResponsiveContainer>
                        ) : (
                          <ResponsiveContainer width="100%" height={280}>
                            <RechartsBarChart data={categoryChartData} layout="vertical" margin={{ left: 30 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                              <XAxis type="number" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                              <YAxis type="category" dataKey="name" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} width={90} />
                              <Tooltip content={<CustomTooltipContent />} />
                              <Bar dataKey="value" name="Amount" radius={[0, 4, 4, 0]}>
                                {categoryChartData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                              </Bar>
                            </RechartsBarChart>
                          </ResponsiveContainer>
                        )}
                      </CardContent>
                    </Card>

                    <Card data-testid="stat-recipient-type-chart">
                      <CardHeader className="pb-2">
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-sm flex items-center gap-2">
                            <Users className="w-4 h-4" />
                            By Recipient Type
                          </CardTitle>
                          <ChartToggle chartId="recipientType" options={["pie", "bar"]} defaultType="pie" />
                        </div>
                      </CardHeader>
                      <CardContent>
                        {recipientTypeData.length === 0 ? (
                          <p className="text-sm text-muted-foreground text-center py-8">No data yet</p>
                        ) : getChartType("recipientType", "pie") === "pie" ? (
                          <ResponsiveContainer width="100%" height={280}>
                            <RechartsPieChart>
                              <Pie data={recipientTypeData} cx="50%" cy="50%" outerRadius={100} dataKey="value" labelLine={false} label={PieLabelRenderer}>
                                {recipientTypeData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                              </Pie>
                              <Tooltip content={<CustomTooltipContent />} />
                              <Legend />
                            </RechartsPieChart>
                          </ResponsiveContainer>
                        ) : (
                          <ResponsiveContainer width="100%" height={280}>
                            <RechartsBarChart data={recipientTypeData}>
                              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                              <XAxis dataKey="name" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                              <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                              <Tooltip content={<CustomTooltipContent />} />
                              <Bar dataKey="value" name="Amount" radius={[4, 4, 0, 0]}>
                                {recipientTypeData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                              </Bar>
                            </RechartsBarChart>
                          </ResponsiveContainer>
                        )}
                      </CardContent>
                    </Card>
                  </div>

                  <Card data-testid="stat-monthly-chart">
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-sm flex items-center gap-2">
                          <Calendar className="w-4 h-4" />
                          Monthly Spending Trend
                        </CardTitle>
                        <ChartToggle chartId="monthly" options={["line", "bar", "area"]} defaultType="line" />
                      </div>
                    </CardHeader>
                    <CardContent>
                      {monthlyChartData.length === 0 ? (
                        <p className="text-sm text-muted-foreground text-center py-8">No data yet</p>
                      ) : getChartType("monthly", "line") === "line" ? (
                        <ResponsiveContainer width="100%" height={300}>
                          <RechartsLineChart data={monthlyChartData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                            <XAxis dataKey="name" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                            <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                            <Tooltip content={<CustomTooltipContent />} />
                            <Line type="monotone" dataKey="total" stroke="#ef4444" strokeWidth={2} name="Amount" dot={{ fill: "#ef4444", r: 4 }} />
                          </RechartsLineChart>
                        </ResponsiveContainer>
                      ) : getChartType("monthly", "line") === "area" ? (
                        <ResponsiveContainer width="100%" height={300}>
                          <AreaChart data={monthlyChartData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                            <XAxis dataKey="name" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                            <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                            <Tooltip content={<CustomTooltipContent />} />
                            <Area type="monotone" dataKey="total" stroke="#ef4444" fill="#ef444433" strokeWidth={2} name="Amount" />
                          </AreaChart>
                        </ResponsiveContainer>
                      ) : (
                        <ResponsiveContainer width="100%" height={300}>
                          <RechartsBarChart data={monthlyChartData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                            <XAxis dataKey="name" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                            <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                            <Tooltip content={<CustomTooltipContent />} />
                            <Bar dataKey="total" name="Amount" fill="#ef4444" radius={[4, 4, 0, 0]} />
                          </RechartsBarChart>
                        </ResponsiveContainer>
                      )}
                    </CardContent>
                  </Card>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Card data-testid="stat-top-recipients-chart">
                      <CardHeader className="pb-2">
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-sm flex items-center gap-2">
                            <TrendingUp className="w-4 h-4" />
                            Top 10 Recipients
                          </CardTitle>
                          <ChartToggle chartId="recipients" options={["bar", "pie"]} defaultType="bar" />
                        </div>
                      </CardHeader>
                      <CardContent>
                        {recipientChartData.length === 0 ? (
                          <p className="text-sm text-muted-foreground text-center py-8">No data yet</p>
                        ) : getChartType("recipients", "bar") === "bar" ? (
                          <ResponsiveContainer width="100%" height={300}>
                            <RechartsBarChart data={recipientChartData} layout="vertical" margin={{ left: 20 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                              <XAxis type="number" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                              <YAxis type="category" dataKey="name" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} width={100} />
                              <Tooltip content={<CustomTooltipContent />} />
                              <Bar dataKey="total" name="Total Paid" radius={[0, 4, 4, 0]}>
                                {recipientChartData.map((entry: any, i: number) => <Cell key={i} fill={entry.fill} />)}
                              </Bar>
                            </RechartsBarChart>
                          </ResponsiveContainer>
                        ) : (
                          <ResponsiveContainer width="100%" height={300}>
                            <RechartsPieChart>
                              <Pie data={recipientChartData} cx="50%" cy="50%" outerRadius={100} dataKey="total" nameKey="name" labelLine={false} label={PieLabelRenderer}>
                                {recipientChartData.map((entry: any, i: number) => <Cell key={i} fill={entry.fill} />)}
                              </Pie>
                              <Tooltip content={<CustomTooltipContent />} />
                              <Legend />
                            </RechartsPieChart>
                          </ResponsiveContainer>
                        )}
                      </CardContent>
                    </Card>

                    <Card data-testid="stat-currency-chart">
                      <CardHeader className="pb-2">
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-sm flex items-center gap-2">
                            <DollarSign className="w-4 h-4" />
                            By Currency
                          </CardTitle>
                          <ChartToggle chartId="currency" options={["pie", "bar"]} defaultType="pie" />
                        </div>
                      </CardHeader>
                      <CardContent>
                        {currencyData.length === 0 ? (
                          <p className="text-sm text-muted-foreground text-center py-8">No data yet</p>
                        ) : getChartType("currency", "pie") === "pie" ? (
                          <ResponsiveContainer width="100%" height={280}>
                            <RechartsPieChart>
                              <Pie data={currencyData} cx="50%" cy="50%" outerRadius={100} dataKey="value" labelLine={false} label={PieLabelRenderer}>
                                {currencyData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                              </Pie>
                              <Tooltip content={<CustomTooltipContent />} />
                              <Legend />
                            </RechartsPieChart>
                          </ResponsiveContainer>
                        ) : (
                          <ResponsiveContainer width="100%" height={280}>
                            <RechartsBarChart data={currencyData}>
                              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                              <XAxis dataKey="name" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                              <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
                              <Tooltip content={<CustomTooltipContent />} />
                              <Bar dataKey="value" name="Amount" radius={[4, 4, 0, 0]}>
                                {currencyData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                              </Bar>
                            </RechartsBarChart>
                          </ResponsiveContainer>
                        )}
                      </CardContent>
                    </Card>
                  </div>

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
                          <span className="font-semibold text-green-400">{formatCurrency(stats.mostPaid.total, regionTab === "us" ? "USD" : "NGN")}</span>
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
                          <span className="font-semibold text-red-400">{formatCurrency(stats.leastPaid.total, regionTab === "us" ? "USD" : "NGN")}</span>
                        </div>
                      )}
                    </CardContent>
                  </Card>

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
                                <div>
                                  <span className="text-sm font-medium">{r.name}</span>
                                  {r.type && (
                                    <span className="text-xs text-muted-foreground ml-2">({RECIPIENT_TYPE_LABELS[r.type] || r.type})</span>
                                  )}
                                </div>
                              </div>
                              <div className="text-right">
                                <span className="text-sm font-semibold">{formatCurrency(r.total, regionTab === "us" ? "USD" : "NGN")}</span>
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

            <TabsContent value="former_members" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <UserMinus className="w-5 h-5" />
                    Former Team Members
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex gap-2">
                    <Input
                      value={newFormerMemberName}
                      onChange={e => setNewFormerMemberName(e.target.value)}
                      placeholder="Enter former team member name"
                      data-testid="input-former-member-tab"
                      onKeyDown={e => {
                        if (e.key === "Enter" && newFormerMemberName.trim()) {
                          e.preventDefault();
                          createFormerMemberMutation.mutate({ name: newFormerMemberName.trim(), region: regionTab });
                        }
                      }}
                    />
                    <Button
                      disabled={!newFormerMemberName.trim() || createFormerMemberMutation.isPending}
                      onClick={() => createFormerMemberMutation.mutate({ name: newFormerMemberName.trim(), region: regionTab })}
                      data-testid="button-add-former-tab"
                    >
                      {createFormerMemberMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Plus className="w-4 h-4 mr-1" /> Add</>}
                    </Button>
                  </div>

                  {(formerTeamMembers || []).length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground">
                      <UserMinus className="w-10 h-10 mx-auto mb-2 opacity-50" />
                      <p data-testid="text-no-former-members">No former team members added yet</p>
                      <p className="text-sm mt-1">Add former team members above to log payments for them.</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {(formerTeamMembers || []).map(fm => (
                        <div key={fm.id} className="flex items-center justify-between p-3 rounded-lg border border-border bg-card" data-testid={`former-member-${fm.id}`}>
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-rose-500/10 flex items-center justify-center">
                              <UserMinus className="w-4 h-4 text-rose-400" />
                            </div>
                            <div>
                              <span className="font-medium" data-testid={`text-former-name-${fm.id}`}>{fm.name}</span>
                              <p className="text-xs text-muted-foreground">Added {new Date(fm.createdAt).toLocaleDateString()}</p>
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground hover:text-red-400"
                            onClick={() => deleteFormerMemberMutation.mutate(fm.id)}
                            data-testid={`button-delete-former-${fm.id}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </TabsContent>
      </Tabs>

      <Dialog open={showRegionPicker} onOpenChange={setShowRegionPicker}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wallet className="w-5 h-5" />
              Log Payment
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">Select the payment region:</p>
          <div className="grid grid-cols-2 gap-3 mt-2">
            <Button
              variant="outline"
              className="h-24 flex flex-col items-center gap-2 hover:border-blue-500/50 hover:bg-blue-500/5"
              onClick={() => selectRegionAndOpenForm("us")}
              data-testid="button-region-us"
            >
              <Globe className="w-6 h-6 text-blue-400" />
              <span className="font-semibold">US Payment</span>
            </Button>
            <Button
              variant="outline"
              className="h-24 flex flex-col items-center gap-2 hover:border-green-500/50 hover:bg-green-500/5"
              onClick={() => selectRegionAndOpenForm("nigerian")}
              data-testid="button-region-nigerian"
            >
              <Globe className="w-6 h-6 text-green-400" />
              <span className="font-semibold">Nigerian Payment</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showForm} onOpenChange={(open) => { if (!open) resetForm(); }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wallet className="w-5 h-5" />
              Log {formRegion === "us" ? "US" : "Nigerian"} Payment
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
                  {formRegion === "us" ? (
                    <>
                      <SelectItem value="team_member">Team Member</SelectItem>
                      <SelectItem value="partner">Partner</SelectItem>
                      <SelectItem value="former_team_member">Former Team Member</SelectItem>
                    </>
                  ) : (
                    <>
                      <SelectItem value="team_member">Team Member</SelectItem>
                      <SelectItem value="project_work">Project Work</SelectItem>
                      <SelectItem value="misc">MISC</SelectItem>
                      <SelectItem value="former_team_member">Former Team Member</SelectItem>
                    </>
                  )}
                </SelectContent>
              </Select>
            </div>

            {recipientType === "team_member" && formRegion === "nigerian" && (
              <div>
                <Label>Team Member</Label>
                <Select value={teamMemberId} onValueChange={setTeamMemberId}>
                  <SelectTrigger data-testid="select-team-member">
                    <SelectValue placeholder="Select team member" />
                  </SelectTrigger>
                  <SelectContent>
                    {nigerianMembers.map(m => (
                      <SelectItem key={m.id} value={String(m.id)}>{m.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {recipientType === "team_member" && formRegion === "us" && (
              <div>
                <Label>Team Member</Label>
                <Select value={userId} onValueChange={setUserId}>
                  <SelectTrigger data-testid="select-us-team-member">
                    <SelectValue placeholder="Select team member" />
                  </SelectTrigger>
                  <SelectContent>
                    {activeUsUsers.map(u => (
                      <SelectItem key={u.id} value={String(u.id)}>{u.name} ({u.username})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {recipientType === "partner" && (
              <div>
                <Label>Partner</Label>
                <Select value={partnerId} onValueChange={setPartnerId}>
                  <SelectTrigger data-testid="select-partner">
                    <SelectValue placeholder="Select partner" />
                  </SelectTrigger>
                  <SelectContent>
                    {activePartners.map(p => (
                      <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {recipientType === "project_work" && (
              <div>
                <Label>Project / Recipient Name</Label>
                <Input
                  value={outsiderName}
                  onChange={e => setOutsiderName(e.target.value)}
                  placeholder="Enter project or recipient name"
                  data-testid="input-project-name"
                />
              </div>
            )}

            {recipientType === "misc" && (
              <div>
                <Label>Recipient Name</Label>
                <Input
                  value={outsiderName}
                  onChange={e => setOutsiderName(e.target.value)}
                  placeholder="Enter recipient name or description"
                  data-testid="input-misc-name"
                />
              </div>
            )}

            {recipientType === "former_team_member" && (
              <div>
                <Label>Former Team Member</Label>
                {!addingFormerMember ? (
                  <div className="space-y-2">
                    <Select value={formerMemberId} onValueChange={setFormerMemberId}>
                      <SelectTrigger data-testid="select-former-member">
                        <SelectValue placeholder="Select former team member" />
                      </SelectTrigger>
                      <SelectContent>
                        {(formerTeamMembers || []).map(fm => (
                          <SelectItem key={fm.id} value={String(fm.id)}>{fm.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() => setAddingFormerMember(true)}
                      data-testid="button-add-former-member"
                    >
                      <Plus className="w-3 h-3 mr-1" /> Add New Former Member
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <Input
                        value={newFormerMemberName}
                        onChange={e => setNewFormerMemberName(e.target.value)}
                        placeholder="Enter name"
                        data-testid="input-new-former-member"
                        onKeyDown={e => {
                          if (e.key === "Enter" && newFormerMemberName.trim()) {
                            e.preventDefault();
                            createFormerMemberMutation.mutate({ name: newFormerMemberName.trim(), region: formRegion });
                          }
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={!newFormerMemberName.trim() || createFormerMemberMutation.isPending}
                        onClick={() => createFormerMemberMutation.mutate({ name: newFormerMemberName.trim(), region: formRegion })}
                        data-testid="button-save-former-member"
                      >
                        {createFormerMemberMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : "Add"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => { setAddingFormerMember(false); setNewFormerMemberName(""); }}
                        data-testid="button-cancel-former-member"
                      >
                        <X className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>
                )}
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
                    <SelectItem value="USD">$ USD</SelectItem>
                    <SelectItem value="NGN">₦ NGN</SelectItem>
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
              <Label>Receipt / Document (optional)</Label>
              <div className="mt-1">
                {receiptImage ? (
                  <div className="relative border rounded-lg overflow-hidden">
                    {isReceiptPdf(receiptImage) ? (
                      <div className="flex items-center gap-3 p-4 bg-muted/30">
                        <FileText className="w-8 h-8 text-red-400" />
                        <div>
                          <p className="text-sm font-medium">PDF Document</p>
                          <p className="text-xs text-muted-foreground">Uploaded successfully</p>
                        </div>
                      </div>
                    ) : (
                      <img src={receiptImage} alt="Receipt" className="w-full max-h-48 object-contain bg-black/5" />
                    )}
                    <Button variant="destructive" size="icon" className="absolute top-2 right-2 w-6 h-6" onClick={() => setReceiptImage(null)}>
                      <X className="w-3 h-3" />
                    </Button>
                  </div>
                ) : (
                  <label className="flex items-center gap-2 p-3 border border-dashed rounded-lg cursor-pointer hover:border-primary/50 transition-colors">
                    <Image className="w-5 h-5 text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">Click to upload receipt (image or PDF)</span>
                    <input type="file" accept="image/*,.pdf,application/pdf" className="hidden" onChange={handleReceiptUpload} data-testid="input-receipt-upload" />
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

            <Button onClick={handleSubmit} className="w-full" disabled={isSubmitting || createMutation.isPending} data-testid="button-submit-payment">
              {(isSubmitting || createMutation.isPending) ? "Saving..." : "Log Payment"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!showReceipt} onOpenChange={() => setShowReceipt(null)}>
        <DialogContent className={showReceipt && isReceiptPdf(showReceipt) ? "max-w-4xl h-[85vh]" : "max-w-2xl"}>
          <DialogHeader>
            <DialogTitle>{showReceipt && isReceiptPdf(showReceipt) ? "Document" : "Receipt"}</DialogTitle>
          </DialogHeader>
          {showReceipt && (
            isReceiptPdf(showReceipt) ? (
              <iframe
                src={showReceipt}
                className="w-full flex-1 min-h-[70vh] rounded-lg border"
                title="PDF Receipt"
                data-testid="iframe-receipt-preview"
              />
            ) : (
              <img src={showReceipt} alt="Receipt" className="w-full rounded-lg" data-testid="img-receipt-preview" />
            )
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

      <AlertDialog open={!!duplicateWarning} onOpenChange={() => cancelDuplicateSubmit()}>
        <AlertDialogContent className="max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-amber-400">
              <Globe className="w-5 h-5" />
              Possible Duplicate Payment
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-3">
              <p>We found existing payment(s) that look similar. Please confirm this is not a duplicate:</p>
              <div className="space-y-2 mt-2">
                {duplicateWarning?.matches.map((m: any, i: number) => (
                  <div key={i} className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-foreground">{m.recipientName}</span>
                      <span className="font-bold text-amber-400">
                        {m.currency === "NGN" ? "₦" : "$"}{m.amount.toLocaleString()}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {m.date} — {m.reason}
                    </div>
                  </div>
                ))}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={cancelDuplicateSubmit} data-testid="button-cancel-duplicate">
              Go Back
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDuplicateSubmit}
              className="bg-amber-600 text-white hover:bg-amber-700"
              data-testid="button-confirm-duplicate"
            >
              Submit Anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
