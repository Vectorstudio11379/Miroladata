import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ClickToCall } from "@/components/click-to-call";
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
import { useToast } from "@/hooks/use-toast";
import {
  Building2, Plus, DollarSign, TrendingUp, Users, ArrowLeft,
  Pencil, Trash2, Phone, Mail, MapPin, Calendar, User, FileText,
  Upload, Download, X, Clock, UserPlus, UserMinus, CreditCard, Lock, Eye, EyeOff, Shield
} from "lucide-react";
import { Package, Video, Image } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { GeoDenialDialog } from "@/components/geo-denial";
import type { CleaningAccount, CleaningScheduleEntry, Partner, PartnerPackage, ActiveClean } from "@shared/schema";
import AccountBilling from "@/components/account-billing";

const BUILDING_TYPES = [
  "Office", "Daycare", "Gym", "Car Dealership", "Medical Office", "Dental Office",
  "Church", "School", "Warehouse", "Retail Store", "Restaurant", "Bank",
  "Salon / Spa", "Auto Shop", "Veterinary Clinic", "Law Office",
  "Real Estate Office", "Community Center", "Government Building",
  "Industrial", "Other",
];

const DAYS_OF_WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const CADENCE_OPTIONS: { value: CleaningScheduleEntry["cadence"]; label: string }[] = [
  { value: "every", label: "Every week" },
  { value: "every_other", label: "Every other week" },
  { value: "1st_and_3rd", label: "1st & 3rd week" },
  { value: "2nd_and_4th", label: "2nd & 4th week" },
  { value: "once_a_month", label: "Once a month" },
];

function formatMoney(val: string | number | null | undefined): string {
  const num = parseFloat(String(val || "0"));
  return isNaN(num) ? "$0.00" : `$${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function parseMoney(val: string | number | null | undefined): number {
  const num = parseFloat(String(val || "0"));
  return isNaN(num) ? 0 : num;
}

function formatSchedule(schedule: CleaningScheduleEntry[] | null | undefined): string {
  if (!schedule || schedule.length === 0) return "";
  return schedule.map(s => {
    const cadenceLabel = CADENCE_OPTIONS.find(c => c.value === s.cadence)?.label || s.cadence;
    return `${s.day} (${cadenceLabel})`;
  }).join(", ");
}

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
  const availableDays = DAYS_OF_WEEK.filter(d => !selectedDays.includes(d));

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

type PackageMeta = {
  id: number;
  accountId: number;
  hasVideoTour: boolean;
  hasPartnerAgreement: boolean;
  hasKeyHolderAgreement: boolean;
  hasAccountGraphic: boolean;
  videoTourOriginalName: string | null;
  partnerAgreementOriginalName: string | null;
  keyHolderAgreementOriginalName: string | null;
  accountGraphicOriginalName: string | null;
};

function PartnerPackageManager({ accountId }: { accountId: number }) {
  const { toast } = useToast();
  const videoRef = useRef<HTMLInputElement>(null);
  const paRef = useRef<HTMLInputElement>(null);
  const khRef = useRef<HTMLInputElement>(null);
  const graphicRef = useRef<HTMLInputElement>(null);

  const { data: pkg, isLoading } = useQuery<PackageMeta | null>({
    queryKey: ["/api/cleaning-accounts", accountId, "partner-package"],
    queryFn: async () => {
      const res = await fetch(`/api/cleaning-accounts/${accountId}/partner-package`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch");
      return res.json();
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async ({ fieldName, file }: { fieldName: string; file: File }) => {
      const formData = new FormData();
      formData.append(fieldName, file);
      const res = await fetch(`/api/cleaning-accounts/${accountId}/partner-package`, {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Upload failed");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts", accountId, "partner-package"] });
      toast({ title: "Package item uploaded" });
    },
    onError: (err: Error) => {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    },
  });

  const handleUpload = (fieldName: string, ref: React.RefObject<HTMLInputElement | null>) => {
    const file = ref.current?.files?.[0];
    if (!file) return;
    uploadMutation.mutate({ fieldName, file });
    if (ref.current) ref.current.value = "";
  };

  const items = [
    {
      label: "Video Tour",
      fieldName: "videoTour",
      ref: videoRef,
      accept: "video/*",
      has: pkg?.hasVideoTour,
      originalName: pkg?.videoTourOriginalName,
      icon: <Video className="w-4 h-4 text-blue-400" />,
      viewUrl: `/api/cleaning-accounts/${accountId}/partner-package/video`,
    },
    {
      label: "Partner Agreement",
      fieldName: "partnerAgreement",
      ref: paRef,
      accept: ".pdf,application/pdf",
      has: pkg?.hasPartnerAgreement,
      originalName: pkg?.partnerAgreementOriginalName,
      icon: <FileText className="w-4 h-4 text-amber-400" />,
      viewUrl: `/api/cleaning-accounts/${accountId}/partner-package/document/partner-agreement`,
    },
    {
      label: "Key Holder Agreement",
      fieldName: "keyHolderAgreement",
      ref: khRef,
      accept: ".pdf,application/pdf",
      has: pkg?.hasKeyHolderAgreement,
      originalName: pkg?.keyHolderAgreementOriginalName,
      icon: <FileText className="w-4 h-4 text-amber-400" />,
      viewUrl: `/api/cleaning-accounts/${accountId}/partner-package/document/key-holder-agreement`,
    },
    {
      label: "Account Graphic",
      fieldName: "accountGraphic",
      ref: graphicRef,
      accept: "image/*",
      has: pkg?.hasAccountGraphic,
      originalName: pkg?.accountGraphicOriginalName,
      icon: <Image className="w-4 h-4 text-green-400" />,
      viewUrl: `/api/cleaning-accounts/${accountId}/partner-package/document/account-graphic`,
    },
  ];

  if (isLoading) return <Skeleton className="h-48" />;

  return (
    <div className="space-y-3">
      {items.map(item => (
        <div key={item.fieldName} className="flex items-center gap-3 p-3 rounded-md bg-muted/30 border">
          {item.icon}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium">{item.label}</p>
            {item.has ? (
              <p className="text-xs text-muted-foreground truncate">{item.originalName}</p>
            ) : (
              <p className="text-xs text-muted-foreground">Not uploaded yet</p>
            )}
          </div>
          <input
            ref={item.ref}
            type="file"
            accept={item.accept}
            className="hidden"
            onChange={() => handleUpload(item.fieldName, item.ref)}
            data-testid={`input-package-${item.fieldName}`}
          />
          {item.has && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.open(item.viewUrl, "_blank")}
              data-testid={`button-view-${item.fieldName}`}
            >
              View
            </Button>
          )}
          <Button
            type="button"
            variant={item.has ? "ghost" : "default"}
            size="sm"
            onClick={() => item.ref.current?.click()}
            disabled={uploadMutation.isPending}
            data-testid={`button-upload-${item.fieldName}`}
          >
            <Upload className="w-3.5 h-3.5 mr-1" />
            {item.has ? "Replace" : "Upload"}
          </Button>
        </div>
      ))}
      {uploadMutation.isPending && (
        <p className="text-xs text-muted-foreground text-center">Uploading...</p>
      )}
    </div>
  );
}

function ScopeOfWorkUpload({ accountId, currentFile, onUploaded }: {
  accountId: number;
  currentFile: string | null | undefined;
  onUploaded: () => void;
}) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/cleaning-accounts/${accountId}/scope-pdf`, {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Upload failed");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts", accountId] });
      toast({ title: "Scope of work uploaded" });
      onUploaded();
    },
    onError: (err: any) => {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/cleaning-accounts/${accountId}/scope-pdf`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Delete failed");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts", accountId] });
      toast({ title: "Scope of work removed" });
      onUploaded();
    },
  });

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== "application/pdf") {
      toast({ title: "Invalid file", description: "Please upload a PDF file", variant: "destructive" });
      return;
    }
    uploadMutation.mutate(file);
    e.target.value = "";
  };

  return (
    <div className="space-y-2">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={handleFileSelect}
        data-testid="input-scope-pdf"
      />
      {currentFile ? (
        <div className="flex items-center gap-2 p-3 rounded-md bg-muted/30 border">
          <FileText className="w-5 h-5 text-primary shrink-0" />
          <span className="text-sm truncate flex-1">Scope of Work (PDF)</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.open(`/api/cleaning-accounts/${accountId}/scope-pdf`, "_blank")}
            data-testid="button-view-scope-pdf"
          >
            <Download className="w-3.5 h-3.5 mr-1.5" />
            View
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadMutation.isPending}
            data-testid="button-replace-scope-pdf"
          >
            <Upload className="w-3.5 h-3.5 mr-1.5" />
            Replace
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-destructive"
            onClick={() => deleteMutation.mutate()}
            disabled={deleteMutation.isPending}
            data-testid="button-delete-scope-pdf"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploadMutation.isPending}
          data-testid="button-upload-scope-pdf"
        >
          <Upload className="w-4 h-4 mr-2" />
          {uploadMutation.isPending ? "Uploading..." : "Upload Scope of Work (PDF)"}
        </Button>
      )}
    </div>
  );
}

export default function AccountsPage() {
  const [view, setView] = useState<"list" | "detail" | "add">("list");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  if (view === "add") {
    return <AddAccountView onBack={() => setView("list")} onCreated={(id) => { setSelectedId(id); setView("detail"); }} />;
  }

  if (view === "detail" && selectedId) {
    return <AccountDetailView id={selectedId} onBack={() => { setSelectedId(null); setView("list"); }} />;
  }

  return <AccountListView
    onAdd={() => setView("add")}
    onSelect={(id) => { setSelectedId(id); setView("detail"); }}
  />;
}

function AccountListView({ onAdd, onSelect }: { onAdd: () => void; onSelect: (id: number) => void }) {
  const { data: accounts, isLoading } = useQuery<CleaningAccount[]>({ queryKey: ["/api/cleaning-accounts"] });
  const { data: partners } = useQuery<Partner[]>({ queryKey: ["/api/partners"] });
  const partnerMap = new Map((partners || []).map(p => [p.id, p.name]));
  const { data: usTeamMembers } = useQuery<{ id: number; name: string; role: string }[]>({ queryKey: ["/api/us-team-members"] });
  const usTeamMap = new Map((usTeamMembers || []).map(u => [u.id, u.name]));

  const activeAccounts = (accounts || []).filter(a => a.status === "active");
  const totalRevenue = activeAccounts.reduce((sum, a) => sum + parseMoney(a.grossRevenue), 0);
  const totalLabor = activeAccounts.reduce((sum, a) => sum + parseMoney(a.laborCost), 0);
  const totalProfit = totalRevenue - totalLabor;
  const grossProfitMargin = totalRevenue > 0 ? ((totalProfit / totalRevenue) * 100).toFixed(1) : "0.0";
  const activeCount = (accounts || []).filter(a => a.status === "active").length;

  const sortedAccounts = [...(accounts || [])].sort((a, b) => {
    const dateA = a.startDate ? new Date(a.startDate).getTime() : Infinity;
    const dateB = b.startDate ? new Date(b.startDate).getTime() : Infinity;
    return dateA - dateB;
  });

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-accounts-title">
            <Building2 className="w-6 h-6 text-primary" />
            Accounts / Buildings
          </h1>
          <p className="text-muted-foreground mt-1">Manage your cleaning accounts and track financials</p>
        </div>
        <Button onClick={onAdd} data-testid="button-add-account">
          <Plus className="w-4 h-4 mr-2" />
          Add Account
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
        <Card data-testid="stat-total-accounts">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <Building2 className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground font-medium">Active Accounts</span>
            </div>
            <p className="text-2xl font-bold">{activeCount}</p>
          </CardContent>
        </Card>
        <Card data-testid="stat-total-revenue">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <DollarSign className="w-4 h-4 text-green-500" />
              <span className="text-xs text-muted-foreground font-medium">Total Revenue</span>
            </div>
            <p className="text-2xl font-bold text-green-500">{formatMoney(totalRevenue)}</p>
          </CardContent>
        </Card>
        <Card data-testid="stat-total-labor">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <Users className="w-4 h-4 text-orange-500" />
              <span className="text-xs text-muted-foreground font-medium">Total Labor Cost</span>
            </div>
            <p className="text-2xl font-bold text-orange-500">{formatMoney(totalLabor)}</p>
          </CardContent>
        </Card>
        <Card data-testid="stat-total-profit">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp className="w-4 h-4 text-primary" />
              <span className="text-xs text-muted-foreground font-medium">Total Profit</span>
            </div>
            <p className={`text-2xl font-bold ${totalProfit >= 0 ? "text-primary" : "text-red-500"}`}>{formatMoney(totalProfit)}</p>
          </CardContent>
        </Card>
        <Card data-testid="stat-gross-margin">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp className="w-4 h-4 text-blue-500" />
              <span className="text-xs text-muted-foreground font-medium">Gross Profit Margin</span>
            </div>
            <p className={`text-2xl font-bold ${parseFloat(grossProfitMargin) >= 0 ? "text-blue-500" : "text-red-500"}`}>{grossProfitMargin}%</p>
          </CardContent>
        </Card>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full" />)}
        </div>
      ) : !accounts?.length ? (
        <Card>
          <CardContent className="p-12 text-center">
            <Building2 className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
            <h3 className="text-lg font-semibold mb-1">No accounts yet</h3>
            <p className="text-muted-foreground mb-4">Add your first cleaning account to start tracking revenue and costs</p>
            <Button onClick={onAdd} data-testid="button-add-first-account">
              <Plus className="w-4 h-4 mr-2" />
              Add Account
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {sortedAccounts.map(account => {
            const revenue = parseMoney(account.grossRevenue);
            const labor = parseMoney(account.laborCost);
            const profit = revenue - labor;
            const inactive = account.status !== "active";
            return (
              <Card
                key={account.id}
                className={`cursor-pointer transition-colors ${inactive ? "opacity-50 border-muted" : "hover:border-primary/50"}`}
                onClick={() => onSelect(account.id)}
                data-testid={`card-account-${account.id}`}
              >
                <CardContent className="p-4">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${inactive ? "bg-muted" : "bg-primary/10"}`}>
                        <Building2 className={`w-5 h-5 ${inactive ? "text-muted-foreground" : "text-primary"}`} />
                      </div>
                      <div className="min-w-0">
                        <h3 className={`font-semibold truncate ${inactive ? "text-muted-foreground" : ""}`} data-testid={`text-account-name-${account.id}`}>{account.name}</h3>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                          {account.buildingType && (
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0">{account.buildingType}</Badge>
                          )}
                          {account.city && account.state && (
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3 h-3" />
                              {account.city}, {account.state}
                            </span>
                          )}
                          {account.cleaningSchedule && (account.cleaningSchedule as CleaningScheduleEntry[]).length > 0 && (
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {(account.cleaningSchedule as CleaningScheduleEntry[]).map(s => s.day.slice(0, 3)).join(", ")}
                            </span>
                          )}
                          {account.startDate && (
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              {account.startDate}
                            </span>
                          )}
                          {account.partnerId && partnerMap.get(account.partnerId) && (
                            <span className="flex items-center gap-1" data-testid={`text-account-partner-${account.id}`}>
                              <User className="w-3 h-3" />
                              Partner: {partnerMap.get(account.partnerId)}
                            </span>
                          )}
                          {(account as any).assignedUserId && usTeamMap.get((account as any).assignedUserId) && (
                            <span className="flex items-center gap-1 text-orange-400" data-testid={`text-account-user-${account.id}`}>
                              <User className="w-3 h-3" />
                              {usTeamMap.get((account as any).assignedUserId)} (US Team)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 shrink-0 flex-wrap">
                      <div className="text-right">
                        <p className="text-sm text-muted-foreground">Revenue</p>
                        <p className={`font-semibold ${inactive ? "text-muted-foreground" : "text-green-500"}`}>{formatMoney(revenue)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm text-muted-foreground">Labor</p>
                        <p className={`font-semibold ${inactive ? "text-muted-foreground" : "text-orange-500"}`}>{formatMoney(labor)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm text-muted-foreground">Profit</p>
                        <p className={`font-semibold ${inactive ? "text-muted-foreground" : profit >= 0 ? "text-primary" : "text-red-500"}`}>{formatMoney(profit)}</p>
                      </div>
                      <Badge variant={account.status === "active" ? "default" : "secondary"}>
                        {account.status === "active" ? "Active" : account.status}
                      </Badge>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AddAccountView({ onBack, onCreated }: { onBack: () => void; onCreated: (id: number) => void }) {
  const { toast } = useToast();
  const { data: partners } = useQuery<Partner[]>({ queryKey: ["/api/partners"] });
  const [form, setForm] = useState({
    name: "", address: "", city: "", state: "", zip: "",
    startDate: "", grossRevenue: "", laborCost: "",
    frequency: "", scopeNotes: "", buildingType: "",
    contactName: "", contactEmail: "", contactPhone: "",
    pointOfContact: "", notes: "", status: "active",
    partnerId: "",
  });
  const [cleaningSchedule, setCleaningSchedule] = useState<CleaningScheduleEntry[]>([]);

  const revenue = parseMoney(form.grossRevenue);
  const labor = parseMoney(form.laborCost);
  const profit = revenue - labor;

  const mutation = useMutation({
    mutationFn: async () => {
      const { partnerId, ...rest } = form;
      const payload = {
        ...rest,
        partnerId: partnerId ? parseInt(partnerId) : null,
        cleaningSchedule: cleaningSchedule.length > 0 ? cleaningSchedule : null,
      };
      const res = await apiRequest("POST", "/api/cleaning-accounts", payload);
      return res.json();
    },
    onSuccess: (data: CleaningAccount) => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts"] });
      toast({ title: "Account added!" });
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
        <Button variant="ghost" size="icon" onClick={onBack} data-testid="button-back-add">
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div>
          <h1 className="text-xl font-bold">Add New Account</h1>
          <p className="text-sm text-muted-foreground">Enter the details for your new cleaning account</p>
        </div>
      </div>

      <form onSubmit={(e) => { e.preventDefault(); mutation.mutate(); }} className="space-y-6">
        <Card>
          <CardHeader><CardTitle className="text-base">Account Information</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Account Name *</Label>
              <Input data-testid="input-account-name" value={form.name} onChange={e => update("name", e.target.value)} placeholder="e.g., Summit Office Building" required />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Start Date</Label>
                <Input data-testid="input-start-date" type="date" value={form.startDate} onChange={e => update("startDate", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Status</Label>
                <Select value={form.status} onValueChange={v => update("status", v)}>
                  <SelectTrigger data-testid="select-status"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Building Type</Label>
                <Select value={form.buildingType} onValueChange={v => update("buildingType", v)}>
                  <SelectTrigger data-testid="select-building-type"><SelectValue placeholder="Select type..." /></SelectTrigger>
                  <SelectContent>
                    {BUILDING_TYPES.map(type => (
                      <SelectItem key={type} value={type}>{type}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Assigned Partner</Label>
                <Select value={form.partnerId || "none"} onValueChange={v => update("partnerId", v === "none" ? "" : v)}>
                  <SelectTrigger data-testid="select-partner"><SelectValue placeholder="None" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {(partners || []).filter(p => p.status === "active").map(p => (
                      <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Address</Label>
              <AddressAutocomplete
                data-testid="input-address"
                value={form.address}
                onChange={v => update("address", v)}
                onPlaceSelect={place => {
                  update("address", place.address || place.fullAddress);
                  if (place.city) update("city", place.city);
                  if (place.state) update("state", place.state);
                  if (place.zip) update("zip", place.zip);
                }}
                placeholder="Street address"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label>City</Label>
                <Input data-testid="input-city" value={form.city} onChange={e => update("city", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>State</Label>
                <Input data-testid="input-state" value={form.state} onChange={e => update("state", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Zip</Label>
                <Input data-testid="input-zip" value={form.zip} onChange={e => update("zip", e.target.value)} />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><Clock className="w-4 h-4" /> Cleaning Schedule</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <p className="text-xs text-muted-foreground">Select the days this building is cleaned and how often</p>
            <SchedulePicker schedule={cleaningSchedule} onChange={setCleaningSchedule} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Financials</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Gross Revenue ($)</Label>
                <Input data-testid="input-gross-revenue" type="number" step="0.01" value={form.grossRevenue} onChange={e => update("grossRevenue", e.target.value)} placeholder="0.00" />
              </div>
              <div className="space-y-2">
                <Label>Labor Cost ($)</Label>
                <Input data-testid="input-labor-cost" type="number" step="0.01" value={form.laborCost} onChange={e => update("laborCost", e.target.value)} placeholder="0.00" />
              </div>
            </div>
            <div className="p-3 rounded-lg bg-muted/50 border">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">Calculated Profit</span>
                <span className={`text-lg font-bold ${profit >= 0 ? "text-green-500" : "text-red-500"}`} data-testid="text-calculated-profit">
                  {formatMoney(profit)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Contact Information</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Contact Name</Label>
                <Input data-testid="input-contact-name" value={form.contactName} onChange={e => update("contactName", e.target.value)} placeholder="Full name" />
              </div>
              <div className="space-y-2">
                <Label>Point of Contact</Label>
                <Input data-testid="input-point-of-contact" value={form.pointOfContact} onChange={e => update("pointOfContact", e.target.value)} placeholder="e.g., Building Manager" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Email</Label>
                <Input data-testid="input-contact-email" type="email" value={form.contactEmail} onChange={e => update("contactEmail", e.target.value)} placeholder="email@example.com" />
              </div>
              <div className="space-y-2">
                <Label>Phone</Label>
                <Input data-testid="input-contact-phone" value={form.contactPhone} onChange={e => update("contactPhone", e.target.value)} placeholder="(555) 123-4567" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Additional Details</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Scope / Notes</Label>
              <Textarea data-testid="input-scope-notes" value={form.scopeNotes} onChange={e => update("scopeNotes", e.target.value)} placeholder="Cleaning scope, special instructions, etc." rows={3} />
            </div>
            <div className="space-y-2">
              <Label>General Notes</Label>
              <Textarea data-testid="input-notes" value={form.notes} onChange={e => update("notes", e.target.value)} placeholder="Any additional notes..." rows={3} />
            </div>
          </CardContent>
        </Card>

        <div className="flex gap-3">
          <Button type="submit" disabled={mutation.isPending || !form.name.trim()} data-testid="button-submit-account">
            {mutation.isPending ? "Adding..." : "Add Account"}
          </Button>
          <Button type="button" variant="outline" onClick={onBack}>Cancel</Button>
        </div>
      </form>
    </div>
  );
}

const CARD_TYPES = ["Visa", "Mastercard", "Amex", "Discover", "Other"];

function AccountDetailView({ id, onBack }: { id: number; onBack: () => void }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const { data: partners } = useQuery<Partner[]>({ queryKey: ["/api/partners"] });
  const partnerMap = new Map((partners || []).map(p => [p.id, p.name]));
  const { data: usTeamMembers } = useQuery<{ id: number; name: string; role: string }[]>({ queryKey: ["/api/us-team-members"] });
  const usTeamMap = new Map((usTeamMembers || []).map(u => [u.id, u.name]));

  const { data: sensitiveViewAccess } = useQuery<{ hasAccess: boolean }>({
    queryKey: ["/api/me/check-subsection-access", "CLEANING_OPS", "sensitive_details", "VIEW"],
    queryFn: async () => {
      const res = await fetch("/api/me/check-subsection-access?section=CLEANING_OPS&subsection=sensitive_details&level=VIEW");
      if (!res.ok) return { hasAccess: false };
      return res.json();
    },
  });
  const { data: sensitiveEditAccess } = useQuery<{ hasAccess: boolean }>({
    queryKey: ["/api/me/check-subsection-access", "CLEANING_OPS", "sensitive_details", "EDIT"],
    queryFn: async () => {
      const res = await fetch("/api/me/check-subsection-access?section=CLEANING_OPS&subsection=sensitive_details&level=EDIT");
      if (!res.ok) return { hasAccess: false };
      return res.json();
    },
  });
  const canViewSensitive = sensitiveViewAccess?.hasAccess ?? false;
  const canEditSensitive = sensitiveEditAccess?.hasAccess ?? false;

  const { data: account, isLoading } = useQuery<CleaningAccount>({
    queryKey: ["/api/cleaning-accounts", id],
    queryFn: async () => {
      const res = await fetch(`/api/cleaning-accounts/${id}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch account");
      return res.json();
    },
  });
  const [editing, setEditing] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [showAssignPartner, setShowAssignPartner] = useState(false);
  const [assignPartnerId, setAssignPartnerId] = useState("");
  const [assignMode, setAssignMode] = useState<"partner" | "team">("partner");
  const [assignUserId, setAssignUserId] = useState("");
  const [editForm, setEditForm] = useState<Record<string, any>>({});
  const [editSchedule, setEditSchedule] = useState<CleaningScheduleEntry[]>([]);
  const [editingBilling, setEditingBilling] = useState(false);
  const [billingForm, setBillingForm] = useState<Record<string, string>>({});
  const [showBillingDetails, setShowBillingDetails] = useState(false);
  const [geoDenied, setGeoDenied] = useState(false);
  const [geoDeniedDistance, setGeoDeniedDistance] = useState<number | undefined>();

  const isTeamMember = user?.role === "team_member";
  const isAssignedToMe = account && (account as any).assignedUserId === user?.id;
  const showCleanControls = isTeamMember && isAssignedToMe;

  const { data: activeCleans, refetch: refetchActiveCleans } = useQuery<ActiveClean[]>({
    queryKey: ["/api/team/active-cleans"],
    enabled: isTeamMember,
  });

  const activeCleanForAccount = activeCleans?.find(c => c.accountId === id && c.status === "in_progress");

  const getUserLocation = (): Promise<{ latitude: number; longitude: number }> => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error("Geolocation is not supported by your browser"));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        (err) => reject(new Error(err.code === 1 ? "Location access denied. Please enable location services." : "Could not get your location. Please try again.")),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    });
  };

  const startCleanMutation = useMutation({
    mutationFn: async () => {
      const coords = await getUserLocation();
      const res = await fetch("/api/team/start-clean", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ accountId: id, latitude: coords.latitude, longitude: coords.longitude }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.message === "geo_denied") {
          setGeoDeniedDistance(data.distance);
          setGeoDenied(true);
          throw new Error("geo_denied");
        }
        throw new Error(data.message || "Failed to start clean");
      }
      return data;
    },
    onSuccess: () => {
      refetchActiveCleans();
      toast({ title: "Clean started", description: "Timer is now running." });
    },
    onError: (err: Error) => {
      if (err.message === "geo_denied") return;
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const endCleanMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/team/end-clean", { accountId: id });
      return res.json();
    },
    onSuccess: () => {
      refetchActiveCleans();
      toast({ title: "Clean ended", description: "Session has been recorded." });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", `/api/cleaning-accounts/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts"] });
      toast({ title: "Account deleted" });
      onBack();
    },
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      const { partnerId, ...rest } = editForm;
      const payload = {
        ...rest,
        partnerId: partnerId && partnerId !== "none" ? parseInt(partnerId) : null,
        cleaningSchedule: editSchedule.length > 0 ? editSchedule : null,
      };
      const res = await apiRequest("PATCH", `/api/cleaning-accounts/${id}`, payload);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts"] });
      toast({ title: "Account updated" });
      setEditing(false);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const assignPartnerMutation = useMutation({
    mutationFn: async (partnerId: number) => {
      const res = await apiRequest("PATCH", `/api/cleaning-accounts/${id}`, { partnerId });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts"] });
      toast({ title: "Partner assigned" });
      setShowAssignPartner(false);
      setAssignPartnerId("");
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const assignUserMutation = useMutation({
    mutationFn: async (assignedUserId: number) => {
      const res = await apiRequest("PATCH", `/api/cleaning-accounts/${id}`, { assignedUserId });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts"] });
      toast({ title: "Team member assigned" });
      setShowAssignPartner(false);
      setAssignUserId("");
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const unassignPartnerMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("PATCH", `/api/cleaning-accounts/${id}`, { partnerId: null, assignedUserId: null });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts"] });
      toast({ title: "Assignment removed" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const billingMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("PATCH", `/api/cleaning-accounts/${id}`, billingForm);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts", id] });
      toast({ title: "Billing details updated" });
      setEditingBilling(false);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const startBillingEdit = () => {
    setBillingForm({
      billingCardholderName: (account as any).billingCardholderName || "",
      billingCardLast4: (account as any).billingCardLast4 || "",
      billingCardType: (account as any).billingCardType || "",
      billingCardExpiration: (account as any).billingCardExpiration || "",
      billingAddress: (account as any).billingAddress || "",
      billingNotes: (account as any).billingNotes || "",
    });
    setEditingBilling(true);
  };

  const billingUpdate = (field: string, value: string) => setBillingForm(f => ({ ...f, [field]: value }));

  if (isLoading) return <div className="p-3 sm:p-4 md:p-6 max-w-4xl mx-auto"><Skeleton className="h-96 w-full" /></div>;
  if (!account) return null;

  const revenue = parseMoney(account.grossRevenue);
  const labor = parseMoney(account.laborCost);
  const profit = revenue - labor;
  const margin = revenue > 0 ? ((profit / revenue) * 100).toFixed(1) : "0.0";
  const schedule = (account.cleaningSchedule || []) as CleaningScheduleEntry[];
  const acct = account as any;

  const startEdit = () => {
    setEditForm({
      name: account.name || "",
      address: account.address || "",
      city: account.city || "",
      state: account.state || "",
      zip: account.zip || "",
      startDate: account.startDate || "",
      grossRevenue: account.grossRevenue || "0",
      laborCost: account.laborCost || "0",
      frequency: account.frequency || "",
      scopeNotes: account.scopeNotes || "",
      buildingType: account.buildingType || "",
      contactName: account.contactName || "",
      contactEmail: account.contactEmail || "",
      contactPhone: account.contactPhone || "",
      pointOfContact: account.pointOfContact || "",
      status: account.status || "active",
      notes: account.notes || "",
      partnerId: account.partnerId ? String(account.partnerId) : "",
    });
    setEditSchedule(schedule);
    setEditing(true);
  };

  const editUpdate = (field: string, value: string) => setEditForm(f => ({ ...f, [field]: value }));

  const editRevenue = parseMoney(editForm.grossRevenue);
  const editLabor = parseMoney(editForm.laborCost);
  const editProfit = editRevenue - editLabor;

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} data-testid="button-back-detail">
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-xl font-bold" data-testid="text-detail-name">{account.name}</h1>
            <div className="flex items-center gap-2 mt-0.5">
              <Badge variant={account.status === "active" ? "default" : "secondary"}>{account.status}</Badge>
              {account.buildingType && (
                <Badge variant="outline" data-testid="text-detail-building-type">{account.buildingType}</Badge>
              )}
              {schedule.length > 0 && (
                <Badge variant="outline" className="flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {schedule.map(s => s.day.slice(0, 3)).join(", ")}
                </Badge>
              )}
              {account.partnerId && partnerMap.get(account.partnerId) && (
                <Badge variant="outline" className="flex items-center gap-1" data-testid="text-detail-partner">
                  <User className="w-3 h-3" />
                  Partner: {partnerMap.get(account.partnerId)}
                </Badge>
              )}
              {(account as any).assignedUserId && usTeamMap.get((account as any).assignedUserId) && (
                <Badge variant="outline" className="flex items-center gap-1 border-orange-500 text-orange-400" data-testid="text-detail-assigned-user">
                  <User className="w-3 h-3" />
                  {usTeamMap.get((account as any).assignedUserId)} (US Team)
                </Badge>
              )}
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          {(account.partnerId || (account as any).assignedUserId) ? (
            <Button
              variant="outline"
              onClick={() => unassignPartnerMutation.mutate()}
              disabled={unassignPartnerMutation.isPending}
              data-testid="button-unassign-partner"
            >
              <UserMinus className="w-4 h-4 mr-2" />
              {unassignPartnerMutation.isPending ? "Removing..." : "Remove Assignment"}
            </Button>
          ) : (
            <Button
              variant="outline"
              onClick={() => { setAssignMode("partner"); setShowAssignPartner(true); }}
              data-testid="button-assign-partner"
            >
              <UserPlus className="w-4 h-4 mr-2" />
              Assign
            </Button>
          )}
          <Button variant="outline" onClick={startEdit} data-testid="button-edit-account">
            <Pencil className="w-4 h-4 mr-2" />
            Edit
          </Button>
          <Button variant="destructive" size="icon" onClick={() => setShowDelete(true)} data-testid="button-delete-account">
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {showCleanControls && (
        <Card className={activeCleanForAccount ? "border-green-500/40 bg-green-500/5" : "border-primary/30"} data-testid="card-clean-controls">
          <CardContent className="p-4">
            {activeCleanForAccount ? (
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-3 h-3 rounded-full bg-green-500 animate-pulse" />
                  <div>
                    <p className="font-semibold text-green-400" data-testid="text-clean-active">Cleaning in progress</p>
                    <p className="text-xs text-muted-foreground">
                      Started {new Date(activeCleanForAccount.startedAt).toLocaleTimeString()}
                    </p>
                  </div>
                </div>
                <Button
                  variant="destructive"
                  onClick={() => endCleanMutation.mutate()}
                  disabled={endCleanMutation.isPending}
                  data-testid="button-end-clean"
                >
                  {endCleanMutation.isPending ? "Ending..." : "End Clean"}
                </Button>
              </div>
            ) : (
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <p className="font-medium text-sm">Ready to clean?</p>
                  <p className="text-xs text-muted-foreground">You must be at the location to start</p>
                </div>
                <Button
                  className="bg-green-600 hover:bg-green-700 text-white"
                  onClick={() => startCleanMutation.mutate()}
                  disabled={startCleanMutation.isPending}
                  data-testid="button-start-clean"
                >
                  <MapPin className="w-4 h-4 mr-2" />
                  {startCleanMutation.isPending ? "Checking location..." : "Start Clean"}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground mb-1">Revenue</p>
            <p className="text-xl font-bold text-green-500" data-testid="text-detail-revenue">{formatMoney(revenue)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground mb-1">Labor Cost</p>
            <p className="text-xl font-bold text-orange-500" data-testid="text-detail-labor">{formatMoney(labor)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground mb-1">Profit</p>
            <p className={`text-xl font-bold ${profit >= 0 ? "text-primary" : "text-red-500"}`} data-testid="text-detail-profit">{formatMoney(profit)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground mb-1">Margin</p>
            <p className={`text-xl font-bold ${parseFloat(margin) >= 0 ? "text-primary" : "text-red-500"}`} data-testid="text-detail-margin">{margin}%</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><MapPin className="w-4 h-4" /> Location</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {account.address && <p>{account.address}</p>}
            {(account.city || account.state || account.zip) && (
              <p>{[account.city, account.state].filter(Boolean).join(", ")} {account.zip}</p>
            )}
            {account.startDate && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Calendar className="w-3.5 h-3.5" />
                Started: {account.startDate}
              </p>
            )}
            {!account.address && !account.city && !account.startDate && (
              <p className="text-muted-foreground">No location details added</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><User className="w-4 h-4" /> Contact</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {account.contactName && <p className="font-medium">{account.contactName}</p>}
            {account.pointOfContact && <p className="text-muted-foreground">{account.pointOfContact}</p>}
            {account.contactEmail && (
              <p className="flex items-center gap-2"><Mail className="w-3.5 h-3.5 text-muted-foreground" /> {account.contactEmail}</p>
            )}
            {account.contactPhone && (
              <p className="flex items-center gap-2"><Phone className="w-3.5 h-3.5 text-muted-foreground" /> {account.contactPhone} <ClickToCall phoneNumber={account.contactPhone} contactName={account.contactName || account.name} /></p>
            )}
            {!account.contactName && !account.contactEmail && !account.contactPhone && (
              <p className="text-muted-foreground">No contact details added</p>
            )}
          </CardContent>
        </Card>
      </div>

      {schedule.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><Clock className="w-4 h-4" /> Cleaning Schedule</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-1.5">
              {schedule.map(entry => (
                <div key={entry.day} className="flex items-center gap-2 text-sm">
                  <Badge variant="outline" className="min-w-[90px] justify-center">{entry.day}</Badge>
                  <span className="text-muted-foreground">{CADENCE_OPTIONS.find(c => c.value === entry.cadence)?.label || entry.cadence}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><FileText className="w-4 h-4" /> Scope of Work</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <ScopeOfWorkUpload
            accountId={id}
            currentFile={account.scopeOfWorkFile}
            onUploaded={() => {
              queryClient.invalidateQueries({ queryKey: ["/api/cleaning-accounts", id] });
            }}
          />
          {account.scopeNotes && (
            <div>
              <p className="font-medium text-muted-foreground text-xs mb-1">Scope Notes</p>
              <p className="text-sm whitespace-pre-wrap">{account.scopeNotes}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Package className="w-4 h-4" /> Partner Package
          </CardTitle>
          <p className="text-xs text-muted-foreground">Upload materials that partners must review before servicing this account</p>
        </CardHeader>
        <CardContent>
          <PartnerPackageManager accountId={id} />
        </CardContent>
      </Card>

      {account.notes && (
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><FileText className="w-4 h-4" /> General Notes</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-wrap">{account.notes}</p>
          </CardContent>
        </Card>
      )}

      {canViewSensitive ? (
        <Card className="border-amber-500/30">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-amber-500" />
                <Shield className="w-3.5 h-3.5 text-amber-500" />
                Billing & Payment
              </CardTitle>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowBillingDetails(!showBillingDetails)}
                  data-testid="button-toggle-billing"
                >
                  {showBillingDetails ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  <span className="ml-1 text-xs">{showBillingDetails ? "Hide" : "Show"}</span>
                </Button>
                {canEditSensitive && (
                  <Button variant="ghost" size="sm" onClick={startBillingEdit} data-testid="button-edit-billing">
                    <Pencil className="w-4 h-4" />
                  </Button>
                )}
              </div>
            </div>
            <p className="text-xs text-amber-500/80 flex items-center gap-1">
              <Lock className="w-3 h-3" />
              Sensitive data — restricted access
            </p>
          </CardHeader>
          <CardContent>
            {showBillingDetails ? (
              <div className="space-y-3 text-sm">
                {(acct.billingCardholderName || acct.billingCardLast4 || acct.billingCardType || acct.billingCardExpiration) ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {acct.billingCardholderName && (
                      <div>
                        <p className="text-xs text-muted-foreground mb-0.5">Cardholder Name</p>
                        <p className="font-medium" data-testid="text-billing-cardholder">{acct.billingCardholderName}</p>
                      </div>
                    )}
                    {acct.billingCardType && (
                      <div>
                        <p className="text-xs text-muted-foreground mb-0.5">Card Type</p>
                        <p className="font-medium" data-testid="text-billing-card-type">{acct.billingCardType}</p>
                      </div>
                    )}
                    {acct.billingCardLast4 && (
                      <div>
                        <p className="text-xs text-muted-foreground mb-0.5">Card Number</p>
                        <p className="font-medium font-mono" data-testid="text-billing-last4">**** **** **** {acct.billingCardLast4}</p>
                      </div>
                    )}
                    {acct.billingCardExpiration && (
                      <div>
                        <p className="text-xs text-muted-foreground mb-0.5">Expiration</p>
                        <p className="font-medium" data-testid="text-billing-expiration">{acct.billingCardExpiration}</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-muted-foreground">No card information on file</p>
                )}
                {acct.billingAddress && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-0.5">Billing Address</p>
                    <p data-testid="text-billing-address">{acct.billingAddress}</p>
                  </div>
                )}
                {acct.billingNotes && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-0.5">Billing Notes</p>
                    <p className="whitespace-pre-wrap" data-testid="text-billing-notes">{acct.billingNotes}</p>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground flex items-center gap-2">
                <Lock className="w-3.5 h-3.5" />
                Click "Show" to reveal billing details
              </p>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card className="border-zinc-700/50 opacity-60">
          <CardContent className="p-6 text-center">
            <Lock className="w-8 h-8 mx-auto text-muted-foreground mb-2" />
            <p className="text-sm text-muted-foreground">Billing & Payment information requires "Sensitive Details" access</p>
          </CardContent>
        </Card>
      )}

      {canViewSensitive && user?.role === "admin" && (
        <AccountBilling accountId={id} canEdit={canEditSensitive} />
      )}

      {editingBilling && (
        <Dialog open={editingBilling} onOpenChange={setEditingBilling}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-amber-500" />
                Edit Billing & Payment
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={(e) => { e.preventDefault(); billingMutation.mutate(); }} className="space-y-4">
              <div className="space-y-2">
                <Label>Cardholder Name</Label>
                <Input
                  value={billingForm.billingCardholderName}
                  onChange={e => billingUpdate("billingCardholderName", e.target.value)}
                  placeholder="Name on card"
                  data-testid="edit-billing-cardholder"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Card Type</Label>
                  <Select value={billingForm.billingCardType || "none"} onValueChange={v => billingUpdate("billingCardType", v === "none" ? "" : v)}>
                    <SelectTrigger data-testid="edit-billing-card-type">
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {CARD_TYPES.map(t => (
                        <SelectItem key={t} value={t}>{t}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Last 4 Digits</Label>
                  <Input
                    value={billingForm.billingCardLast4}
                    onChange={e => {
                      const v = e.target.value.replace(/\D/g, "").slice(0, 4);
                      billingUpdate("billingCardLast4", v);
                    }}
                    placeholder="1234"
                    maxLength={4}
                    data-testid="edit-billing-last4"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Expiration (MM/YY)</Label>
                <Input
                  value={billingForm.billingCardExpiration}
                  onChange={e => billingUpdate("billingCardExpiration", e.target.value)}
                  placeholder="MM/YY"
                  maxLength={5}
                  data-testid="edit-billing-expiration"
                />
              </div>
              <div className="space-y-2">
                <Label>Billing Address</Label>
                <Input
                  value={billingForm.billingAddress}
                  onChange={e => billingUpdate("billingAddress", e.target.value)}
                  placeholder="Billing address"
                  data-testid="edit-billing-address"
                />
              </div>
              <div className="space-y-2">
                <Label>Billing Notes</Label>
                <Textarea
                  value={billingForm.billingNotes}
                  onChange={e => billingUpdate("billingNotes", e.target.value)}
                  placeholder="Any billing-related notes..."
                  rows={3}
                  data-testid="edit-billing-notes"
                />
              </div>
              <div className="flex gap-2 justify-end">
                <Button type="button" variant="outline" onClick={() => setEditingBilling(false)}>Cancel</Button>
                <Button type="submit" disabled={billingMutation.isPending} data-testid="button-save-billing">
                  {billingMutation.isPending ? "Saving..." : "Save Billing Details"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {showDelete && (
        <Dialog open={showDelete} onOpenChange={setShowDelete}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete Account</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">Are you sure you want to delete "{account.name}"? This cannot be undone.</p>
            <div className="flex gap-2 justify-end mt-4">
              <Button variant="outline" onClick={() => setShowDelete(false)}>Cancel</Button>
              <Button variant="destructive" onClick={() => deleteMutation.mutate()} disabled={deleteMutation.isPending} data-testid="button-confirm-delete">
                {deleteMutation.isPending ? "Deleting..." : "Delete"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {showAssignPartner && (
        <Dialog open onOpenChange={() => { setShowAssignPartner(false); setAssignPartnerId(""); setAssignUserId(""); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-primary" />
                Assign to {account.name}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="flex gap-2">
                <Button
                  variant={assignMode === "partner" ? "default" : "outline"}
                  size="sm"
                  onClick={() => { setAssignMode("partner"); setAssignUserId(""); }}
                  data-testid="button-mode-partner"
                >
                  Partner
                </Button>
                <Button
                  variant={assignMode === "team" ? "default" : "outline"}
                  size="sm"
                  onClick={() => { setAssignMode("team"); setAssignPartnerId(""); }}
                  data-testid="button-mode-team"
                >
                  US Team Member
                </Button>
              </div>
              {assignMode === "partner" ? (
                (partners || []).filter(p => p.status === "active").length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">No active partners available. Add a partner first.</p>
                ) : (
                  <>
                    <div className="space-y-2">
                      <Label>Select Partner</Label>
                      <Select value={assignPartnerId} onValueChange={setAssignPartnerId}>
                        <SelectTrigger data-testid="select-assign-partner">
                          <SelectValue placeholder="Choose a partner..." />
                        </SelectTrigger>
                        <SelectContent>
                          {(partners || []).filter(p => p.status === "active").map(p => {
                            const qs = (p as any).questionnaireStatus;
                            return (
                              <SelectItem key={p.id} value={String(p.id)}>
                                <span className="flex items-center gap-2">
                                  {p.name}
                                  {qs === "approved" && <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-green-600 text-green-400">Approved</Badge>}
                                  {qs === "submitted" && <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-amber-500 text-amber-400">Pending Review</Badge>}
                                  {qs === "draft" && <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-red-500 text-red-400">Incomplete</Badge>}
                                  {(qs === "not_started" || !qs) && <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-muted-foreground text-muted-foreground">No Questionnaire</Badge>}
                                </span>
                              </SelectItem>
                            );
                          })}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex gap-2 justify-end">
                      <Button variant="outline" onClick={() => { setShowAssignPartner(false); setAssignPartnerId(""); }}>Cancel</Button>
                      <Button
                        onClick={() => assignPartnerMutation.mutate(Number(assignPartnerId))}
                        disabled={!assignPartnerId || assignPartnerMutation.isPending}
                        data-testid="button-confirm-assign"
                      >
                        {assignPartnerMutation.isPending ? "Assigning..." : "Assign Partner"}
                      </Button>
                    </div>
                  </>
                )
              ) : (
                (usTeamMembers || []).length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">No US team members available.</p>
                ) : (
                  <>
                    <div className="space-y-2">
                      <Label>Select US Team Member</Label>
                      <Select value={assignUserId} onValueChange={setAssignUserId}>
                        <SelectTrigger data-testid="select-assign-user">
                          <SelectValue placeholder="Choose a team member..." />
                        </SelectTrigger>
                        <SelectContent>
                          {(usTeamMembers || []).map(u => (
                            <SelectItem key={u.id} value={String(u.id)}>
                              {u.name} <span className="text-muted-foreground ml-1">({u.role})</span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex gap-2 justify-end">
                      <Button variant="outline" onClick={() => { setShowAssignPartner(false); setAssignUserId(""); }}>Cancel</Button>
                      <Button
                        onClick={() => assignUserMutation.mutate(Number(assignUserId))}
                        disabled={!assignUserId || assignUserMutation.isPending}
                        data-testid="button-confirm-assign-user"
                      >
                        {assignUserMutation.isPending ? "Assigning..." : "Assign Team Member"}
                      </Button>
                    </div>
                  </>
                )
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}

      {editing && (
        <Dialog open={editing} onOpenChange={setEditing}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Edit Account</DialogTitle>
            </DialogHeader>
            <form onSubmit={(e) => { e.preventDefault(); updateMutation.mutate(); }} className="space-y-4">
              <div className="space-y-2">
                <Label>Account Name *</Label>
                <Input data-testid="edit-account-name" value={editForm.name} onChange={e => editUpdate("name", e.target.value)} required />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Start Date</Label>
                  <Input data-testid="edit-start-date" type="date" value={editForm.startDate} onChange={e => editUpdate("startDate", e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Status</Label>
                  <Select value={editForm.status} onValueChange={v => editUpdate("status", v)}>
                    <SelectTrigger data-testid="edit-status"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="inactive">Inactive</SelectItem>
                      <SelectItem value="pending">Pending</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Building Type</Label>
                  <Select value={editForm.buildingType} onValueChange={v => editUpdate("buildingType", v)}>
                    <SelectTrigger data-testid="edit-building-type"><SelectValue placeholder="Select type..." /></SelectTrigger>
                    <SelectContent>
                      {BUILDING_TYPES.map(type => (
                        <SelectItem key={type} value={type}>{type}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Assigned Partner</Label>
                  <Select value={editForm.partnerId || "none"} onValueChange={v => editUpdate("partnerId", v === "none" ? "" : v)}>
                    <SelectTrigger data-testid="edit-partner"><SelectValue placeholder="None" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {(partners || []).filter(p => p.status === "active").map(p => (
                        <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Address</Label>
                <AddressAutocomplete
                  data-testid="edit-address"
                  value={editForm.address}
                  onChange={v => editUpdate("address", v)}
                  onPlaceSelect={place => {
                    editUpdate("address", place.address || place.fullAddress);
                    if (place.city) editUpdate("city", place.city);
                    if (place.state) editUpdate("state", place.state);
                    if (place.zip) editUpdate("zip", place.zip);
                  }}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label>City</Label>
                  <Input data-testid="edit-city" value={editForm.city} onChange={e => editUpdate("city", e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>State</Label>
                  <Input data-testid="edit-state" value={editForm.state} onChange={e => editUpdate("state", e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Zip</Label>
                  <Input data-testid="edit-zip" value={editForm.zip} onChange={e => editUpdate("zip", e.target.value)} />
                </div>
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-2"><Clock className="w-3.5 h-3.5" /> Cleaning Schedule</Label>
                <SchedulePicker schedule={editSchedule} onChange={setEditSchedule} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Gross Revenue ($)</Label>
                  <Input data-testid="edit-gross-revenue" type="number" step="0.01" value={editForm.grossRevenue} onChange={e => editUpdate("grossRevenue", e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Labor Cost ($)</Label>
                  <Input data-testid="edit-labor-cost" type="number" step="0.01" value={editForm.laborCost} onChange={e => editUpdate("laborCost", e.target.value)} />
                </div>
              </div>
              <div className="p-3 rounded-lg bg-muted/50 border">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">Calculated Profit</span>
                  <span className={`text-lg font-bold ${editProfit >= 0 ? "text-green-500" : "text-red-500"}`}>
                    {formatMoney(editProfit)}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Contact Name</Label>
                  <Input data-testid="edit-contact-name" value={editForm.contactName} onChange={e => editUpdate("contactName", e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Point of Contact</Label>
                  <Input data-testid="edit-point-of-contact" value={editForm.pointOfContact} onChange={e => editUpdate("pointOfContact", e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input data-testid="edit-contact-email" type="email" value={editForm.contactEmail} onChange={e => editUpdate("contactEmail", e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Phone</Label>
                  <Input data-testid="edit-contact-phone" value={editForm.contactPhone} onChange={e => editUpdate("contactPhone", e.target.value)} />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Scope / Notes</Label>
                <Textarea data-testid="edit-scope-notes" value={editForm.scopeNotes} onChange={e => editUpdate("scopeNotes", e.target.value)} rows={3} />
              </div>
              <div className="space-y-2">
                <Label>General Notes</Label>
                <Textarea data-testid="edit-notes" value={editForm.notes} onChange={e => editUpdate("notes", e.target.value)} rows={3} />
              </div>
              <div className="flex gap-2 justify-end">
                <Button type="button" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
                <Button type="submit" disabled={updateMutation.isPending} data-testid="button-save-edit">
                  {updateMutation.isPending ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}

      <GeoDenialDialog
        open={geoDenied}
        onClose={() => setGeoDenied(false)}
        distance={geoDeniedDistance}
      />
    </div>
  );
}
