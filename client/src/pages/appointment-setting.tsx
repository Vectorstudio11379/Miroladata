import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  CalendarCheck, Upload, Trash2, ChevronLeft, ChevronRight,
  BarChart3, Users, Phone, Mail, MessageSquare, Target, Check, Plus, UserPlus, Clock
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { PageError } from "@/components/page-error";
import type { SalesAppointmentMember, SalesAppointmentDailyStats, SetterFeedback } from "@shared/schema";

function formatCallTime(seconds: number): string {
  if (!seconds) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function parseCallTime(str: string): number {
  if (!str) return 0;
  const parts = str.split(":");
  if (parts.length === 2) {
    return (parseInt(parts[0]) || 0) * 60 + (parseInt(parts[1]) || 0);
  }
  return parseInt(str) || 0;
}

function pct(numerator: number, denominator: number): string {
  if (!denominator) return "\u2014";
  return ((numerator / denominator) * 100).toFixed(2) + "%";
}

function totalDeliverables(row: { bookings: number; emails: number; dmNames: number; callbacks: number }): number {
  return (row.bookings || 0) + (row.emails || 0) + (row.dmNames || 0) + (row.callbacks || 0);
}

function getMonday(d: Date): Date {
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(d);
  monday.setDate(diff);
  monday.setHours(0, 0, 0, 0);
  return monday;
}

function parseDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

function getWeeksInMonth(year: number, month: number): { start: string; end: string; label: string }[] {
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const weeks: { start: string; end: string; label: string }[] = [];
  let current = getMonday(firstDay);
  let weekNum = 1;

  while (current <= lastDay) {
    const weekEnd = addDays(current, 6);
    weeks.push({
      start: formatDate(current),
      end: formatDate(weekEnd),
      label: `Week ${weekNum}`,
    });
    current = addDays(current, 7);
    weekNum++;
  }
  return weeks;
}

const STAT_FIELDS = [
  { key: "bookings", label: "Bookings", short: "Book" },
  { key: "dms", label: "DMs", short: "DMs" },
  { key: "emails", label: "Emails", short: "Email" },
  { key: "peopleSpokenTo", label: "People Spoken To", short: "Spoken" },
  { key: "dials", label: "Dials", short: "Dials" },
  { key: "dmNames", label: "DM Names", short: "DMN" },
  { key: "callbacks", label: "Callbacks", short: "CB" },
  { key: "avgCallTimeSeconds", label: "Avg Call Time", short: "AvgT" },
] as const;

type StatKey = typeof STAT_FIELDS[number]["key"];

function sumStats(rows: SalesAppointmentDailyStats[]): Record<string, number> {
  const result: Record<string, number> = {};
  for (const f of STAT_FIELDS) {
    if (f.key === "avgCallTimeSeconds") {
      const totalTime = rows.reduce((s, r) => s + (r.avgCallTimeSeconds || 0), 0);
      result[f.key] = rows.length > 0 ? Math.round(totalTime / rows.length) : 0;
    } else {
      result[f.key] = rows.reduce((s, r) => s + ((r as any)[f.key] || 0), 0);
    }
  }
  result.totalDeliverables = (result.bookings || 0) + (result.emails || 0) + (result.dmNames || 0) + (result.callbacks || 0);
  return result;
}

export default function AppointmentSettingPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState("daily");
  const [selectedDate, setSelectedDate] = useState(formatDate(new Date()));
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [memberToDelete, setMemberToDelete] = useState<SalesAppointmentMember | null>(null);
  const [showImportCSV, setShowImportCSV] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [addMemberFormer, setAddMemberFormer] = useState(false);
  const [selectedSetterId, setSelectedSetterId] = useState("");
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberPhone, setNewMemberPhone] = useState("");
  const [newMemberEmail, setNewMemberEmail] = useState("");
  const [newMemberPosition, setNewMemberPosition] = useState("");
  const [newMemberStartDate, setNewMemberStartDate] = useState("");
  const [newMemberTerminatedAt, setNewMemberTerminatedAt] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const monthDate = useMemo(() => {
    const [y, m] = selectedMonth.split("-").map(Number);
    return { year: y, month: m - 1 };
  }, [selectedMonth]);

  const monthRange = useMemo(() => {
    const firstDay = new Date(monthDate.year, monthDate.month, 1);
    const lastDay = new Date(monthDate.year, monthDate.month + 1, 0);
    return { from: formatDate(firstDay), to: formatDate(lastDay) };
  }, [monthDate]);

  const weekOfDate = useMemo(() => {
    const parts = selectedDate.split("-").map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    const monday = getMonday(d);
    const sunday = addDays(monday, 6);
    return { from: formatDate(monday), to: formatDate(sunday) };
  }, [selectedDate]);

  const weeks = useMemo(() => getWeeksInMonth(monthDate.year, monthDate.month), [monthDate]);

  const { data: members = [], isLoading: membersLoading, isError: membersIsError, error: membersError, refetch: refetchMembers } = useQuery<SalesAppointmentMember[]>({
    queryKey: ["/api/sales/appointment/members"],
  });

  const { data: availableSetters = [] } = useQuery<{ id: number; name: string; phone: string; email: string; position: string }[]>({
    queryKey: ["/api/sales/appointment/available-setters"],
    enabled: showAddMember && !addMemberFormer,
  });

  const { data: dailyStats = [] } = useQuery<SalesAppointmentDailyStats[]>({
    queryKey: ["/api/sales/appointment/stats", { from: selectedDate, to: selectedDate }],
    queryFn: async () => {
      const res = await fetch(`/api/sales/appointment/stats?from=${selectedDate}&to=${selectedDate}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch");
      return res.json();
    },
  });

  const { data: weeklyStats = [] } = useQuery<SalesAppointmentDailyStats[]>({
    queryKey: ["/api/sales/appointment/stats", { from: weekOfDate.from, to: weekOfDate.to }],
    queryFn: async () => {
      const res = await fetch(`/api/sales/appointment/stats?from=${weekOfDate.from}&to=${weekOfDate.to}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch");
      return res.json();
    },
  });

  const { data: allTimeStats = [] } = useQuery<SalesAppointmentDailyStats[]>({
    queryKey: ["/api/sales/appointment/stats", "all-time"],
    queryFn: async () => {
      const res = await fetch(`/api/sales/appointment/stats`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch");
      return res.json();
    },
    enabled: activeTab === "roster",
  });

  const { data: monthlyStats = [] } = useQuery<SalesAppointmentDailyStats[]>({
    queryKey: ["/api/sales/appointment/stats", { from: monthRange.from, to: monthRange.to }],
    queryFn: async () => {
      const res = await fetch(`/api/sales/appointment/stats?from=${monthRange.from}&to=${monthRange.to}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch");
      return res.json();
    },
  });

  const deleteMemberMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/sales/appointment/members/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/appointment/members"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sales/appointment/stats"] });
      toast({ title: "Member removed" });
    },
  });

  const createMemberMutation = useMutation({
    mutationFn: async (data: { name: string; phone?: string; email?: string; position?: string; startDate?: string; terminatedAt?: string; active?: boolean; userId?: number }) => {
      const res = await apiRequest("POST", "/api/sales/appointment/members", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/appointment/members"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sales/appointment/available-setters"] });
      toast({ title: "Team member added" });
      setShowAddMember(false);
      setSelectedSetterId("");
      setNewMemberName("");
      setNewMemberPhone("");
      setNewMemberEmail("");
      setNewMemberPosition("");
      setNewMemberStartDate("");
      setNewMemberTerminatedAt("");
      setAddMemberFormer(false);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const saveStat = useMutation({
    mutationFn: async (data: { memberId: number; date: string; field: string; value: number }) => {
      const res = await apiRequest("PATCH", "/api/sales/appointment/stats", data);
      return { stat: await res.json(), memberId: data.memberId, field: data.field };
    },
    onSuccess: ({ stat: updatedStat, memberId, field }: { stat: any; memberId: number; field: string }) => {
      const cellKey = `${memberId}-${field}`;
      if (savedTimersRef.current[cellKey]) {
        clearTimeout(savedTimersRef.current[cellKey]);
      }
      setSavedCells(prev => ({ ...prev, [cellKey]: true }));
      savedTimersRef.current[cellKey] = setTimeout(() => {
        setSavedCells(prev => {
          const next = { ...prev };
          delete next[cellKey];
          return next;
        });
        delete savedTimersRef.current[cellKey];
      }, 2000);

      queryClient.setQueryData(
        ["/api/sales/appointment/stats", { from: selectedDate, to: selectedDate }],
        (old: any[] | undefined) => {
          if (!old) return [updatedStat];
          const idx = old.findIndex((s: any) => s.memberId === updatedStat.memberId && s.date === updatedStat.date);
          if (idx >= 0) {
            const existing = old[idx];
            if (existing.updatedAt && updatedStat.updatedAt && new Date(updatedStat.updatedAt) < new Date(existing.updatedAt)) {
              return old;
            }
            const newArr = [...old];
            newArr[idx] = updatedStat;
            return newArr;
          }
          return [...old, updatedStat];
        }
      );
      queryClient.invalidateQueries({ queryKey: ["/api/sales/appointment/stats", "all-time"] });
    },
    onError: (error: any) => {
      toast({ title: "Failed to save stat", description: error.message || "Please try again", variant: "destructive" });
    },
  });

  const importCSVMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/sales/appointment/stats/import-csv", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: (result: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/appointment/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sales/appointment/members"] });
      toast({ title: "CSV Imported", description: `Created: ${result.created}, Updated: ${result.updated}, Skipped: ${result.skipped}` });
      setShowImportCSV(false);
    },
    onError: (err: any) => {
      toast({ title: "Import Error", description: err.message, variant: "destructive" });
    },
  });

  function isMemberActiveOnDate(m: SalesAppointmentMember, dateStr: string): boolean {
    if (m.startDate && dateStr < m.startDate) return false;
    if (m.terminatedAt && dateStr > m.terminatedAt) return false;
    return true;
  }

  function getMembersForDate(dateStr: string): SalesAppointmentMember[] {
    return members.filter(m => isMemberActiveOnDate(m, dateStr));
  }

  function getMembersForDateRange(startStr: string, endStr: string): SalesAppointmentMember[] {
    return members.filter(m => {
      if (m.startDate && m.startDate > endStr) return false;
      if (m.terminatedAt && m.terminatedAt < startStr) return false;
      return true;
    });
  }

  const dailyMembers = getMembersForDate(selectedDate);
  const weeklyMembers = getMembersForDateRange(weekOfDate.from, weekOfDate.to);
  const monthStart = `${monthDate.year}-${String(monthDate.month).padStart(2, "0")}-01`;
  const monthEndDate = new Date(monthDate.year, monthDate.month, 0);
  const monthEnd = `${monthDate.year}-${String(monthDate.month).padStart(2, "0")}-${String(monthEndDate.getDate()).padStart(2, "0")}`;
  const monthlyMembers = getMembersForDateRange(monthStart, monthEnd);
  const activeMembers = members.filter(m => m.active);
  const [savedCells, setSavedCells] = useState<Record<string, boolean>>({});
  const savedTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const isAdmin = user?.role === "admin";

  const { data: userPerms = [] } = useQuery<{ sectionId: number | null; subsection: string | null; accessLevel: string }[]>({
    queryKey: ["/api/me/permissions"],
    enabled: !isAdmin,
  });

  const { data: sections = [] } = useQuery<{ id: number; sectionType: string }[]>({
    queryKey: ["/api/sections"],
    enabled: !isAdmin,
  });

  if (membersIsError) {
    return <PageError message={(membersError as Error)?.message} onRetry={refetchMembers} />;
  }

  const canEdit = isAdmin || (() => {
    const salesSection = sections.find(s => s.sectionType === "SALES");
    if (!salesSection) return false;
    const subPerm = userPerms.find(p => p.sectionId === salesSection.id && p.subsection === "appointment_setting");
    if (subPerm) return subPerm.accessLevel === "EDIT";
    const sectionPerm = userPerms.find(p => p.sectionId === salesSection.id && !p.subsection);
    return sectionPerm?.accessLevel === "EDIT" || false;
  })();

  function getStatForMember(memberId: number, stats: SalesAppointmentDailyStats[]): SalesAppointmentDailyStats | undefined {
    return stats.find(s => s.memberId === memberId);
  }

  function handleCellChange(memberId: number, field: StatKey, value: string) {
    const numVal = field === "avgCallTimeSeconds" ? parseCallTime(value) : (parseInt(value) || 0);
    saveStat.mutate({ memberId, date: selectedDate, field, value: numVal });
  }

  return (
    <div className="p-3 sm:p-4 md:p-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <CalendarCheck className="w-6 h-6 text-primary" />
          <h1 className="text-2xl font-bold" data-testid="text-appointment-title">Appointment Setting</h1>
        </div>
        <div className="flex gap-2 flex-wrap">
          {canEdit && (
            <Button variant="outline" size="sm" onClick={() => setShowImportCSV(true)} data-testid="button-import-csv">
              <Upload className="w-4 h-4 mr-1" /> Import CSV
            </Button>
          )}
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <div className="overflow-x-auto mb-4">
          <TabsList className="w-full flex-wrap" data-testid="tabs-appointment">
            <TabsTrigger value="daily" data-testid="tab-daily">Daily Entry</TabsTrigger>
            <TabsTrigger value="weekly" data-testid="tab-weekly">Weekly Summary</TabsTrigger>
            <TabsTrigger value="cumulative" data-testid="tab-cumulative">Cumulative Summary</TabsTrigger>
            <TabsTrigger value="charts" data-testid="tab-charts">Charts</TabsTrigger>
            <TabsTrigger value="roster" data-testid="tab-roster">Team Roster</TabsTrigger>
            <TabsTrigger value="my-feedback" data-testid="tab-my-feedback">My Feedback</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="daily">
          <DailyEntryTab
            date={selectedDate}
            onDateChange={setSelectedDate}
            members={dailyMembers}
            stats={dailyStats}
            onCellChange={handleCellChange}
            isAdmin={canEdit}
            onDeleteMember={isAdmin ? (m) => setMemberToDelete(m) : undefined}
            savedCells={savedCells}
            onAddMember={canEdit ? () => { setAddMemberFormer(false); setShowAddMember(true); } : undefined}
            onAddFormerMember={canEdit ? () => { setAddMemberFormer(true); setShowAddMember(true); } : undefined}
          />
        </TabsContent>

        <TabsContent value="weekly">
          <WeeklySummaryTab
            date={selectedDate}
            onDateChange={setSelectedDate}
            members={weeklyMembers}
            stats={weeklyStats}
            weekRange={weekOfDate}
          />
        </TabsContent>

        <TabsContent value="cumulative">
          <CumulativeSummaryTab
            selectedMonth={selectedMonth}
            onMonthChange={setSelectedMonth}
            members={monthlyMembers}
            stats={monthlyStats}
            weeks={weeks}
            getMembersForDateRange={getMembersForDateRange}
          />
        </TabsContent>

        <TabsContent value="charts">
          <ChartsTab
            members={monthlyMembers}
            stats={monthlyStats}
            weeks={weeks}
            selectedMonth={selectedMonth}
            onMonthChange={setSelectedMonth}
          />
        </TabsContent>

        <TabsContent value="roster">
          <TeamRosterTab
            members={members}
            allStats={allTimeStats}
            isAdmin={canEdit}
            onDeleteMember={isAdmin ? (m) => setMemberToDelete(m) : undefined}
          />
        </TabsContent>

        <TabsContent value="my-feedback">
          <MyFeedbackTab />
        </TabsContent>
      </Tabs>

      <AlertDialog open={!!memberToDelete} onOpenChange={(open) => { if (!open) setMemberToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Team Member</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove <strong>{memberToDelete?.name}</strong> and all their recorded stats. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete">Cancel</AlertDialogCancel>
            <AlertDialogAction
              data-testid="button-confirm-delete"
              className="bg-destructive text-destructive-foreground"
              onClick={() => {
                if (memberToDelete) {
                  deleteMemberMutation.mutate(memberToDelete.id);
                  setMemberToDelete(null);
                }
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={showImportCSV} onOpenChange={setShowImportCSV}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Import CSV</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Upload a CSV with columns: name (or member), date (YYYY-MM-DD), bookings, dms, emails, people_spoken_to, dials, dm_names, callbacks, avg_call_time_seconds.
              Team total rows will be skipped.
            </p>
            <Input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              data-testid="input-csv-file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) importCSVMutation.mutate(file);
              }}
            />
            {importCSVMutation.isPending && <p className="text-sm">Importing...</p>}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showAddMember} onOpenChange={(open) => {
        setShowAddMember(open);
        if (!open) {
          setSelectedSetterId("");
          setNewMemberName("");
          setNewMemberPhone("");
          setNewMemberEmail("");
          setNewMemberPosition("");
          setNewMemberStartDate("");
          setNewMemberTerminatedAt("");
          setAddMemberFormer(false);
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle data-testid="text-add-member-title">
              {addMemberFormer ? "Add Former Team Member" : "Add Team Member"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {!addMemberFormer ? (
              <>
                <p className="text-sm text-muted-foreground">Select an appointment setter to add to tracking.</p>
                <Select value={selectedSetterId} onValueChange={setSelectedSetterId}>
                  <SelectTrigger data-testid="select-setter">
                    <SelectValue placeholder="Select a team member..." />
                  </SelectTrigger>
                  <SelectContent>
                    {availableSetters.length === 0 ? (
                      <SelectItem value="__none" disabled>No available setters</SelectItem>
                    ) : (
                      availableSetters.map(s => (
                        <SelectItem key={s.id} value={String(s.id)}>{s.name} — {s.position}</SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
                <Button
                  className="w-full"
                  disabled={!selectedSetterId || selectedSetterId === "__none" || createMemberMutation.isPending}
                  onClick={() => {
                    const setter = availableSetters.find(s => String(s.id) === selectedSetterId);
                    if (!setter) return;
                    createMemberMutation.mutate({
                      name: setter.name,
                      phone: setter.phone || undefined,
                      email: setter.email || undefined,
                      position: setter.position || undefined,
                      userId: setter.id,
                      active: true,
                    });
                  }}
                  data-testid="button-submit-add-member"
                >
                  {createMemberMutation.isPending ? "Adding..." : "Add Team Member"}
                </Button>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 p-3 rounded-md border border-amber-600/30 bg-amber-600/5">
                  <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                  <p className="text-sm text-amber-400">This member will be added as inactive for historical stat tracking.</p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2 space-y-1">
                    <Label className="text-xs">Name *</Label>
                    <Input
                      value={newMemberName}
                      onChange={e => setNewMemberName(e.target.value)}
                      placeholder="Full name"
                      data-testid="input-new-member-name"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Phone</Label>
                    <Input
                      value={newMemberPhone}
                      onChange={e => setNewMemberPhone(e.target.value)}
                      placeholder="Phone number"
                      data-testid="input-new-member-phone"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Email</Label>
                    <Input
                      value={newMemberEmail}
                      onChange={e => setNewMemberEmail(e.target.value)}
                      placeholder="Email address"
                      data-testid="input-new-member-email"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Position</Label>
                    <Input
                      value={newMemberPosition}
                      onChange={e => setNewMemberPosition(e.target.value)}
                      placeholder="e.g. Appointment Setter"
                      data-testid="input-new-member-position"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Start Date</Label>
                    <Input
                      type="date"
                      value={newMemberStartDate}
                      onChange={e => setNewMemberStartDate(e.target.value)}
                      data-testid="input-new-member-start-date"
                    />
                  </div>
                  <div className="col-span-2 space-y-1">
                    <Label className="text-xs">Termination Date *</Label>
                    <Input
                      type="date"
                      value={newMemberTerminatedAt}
                      onChange={e => setNewMemberTerminatedAt(e.target.value)}
                      data-testid="input-new-member-terminated"
                    />
                  </div>
                </div>
                <Button
                  className="w-full"
                  disabled={!newMemberName.trim() || !newMemberTerminatedAt || createMemberMutation.isPending}
                  onClick={() => {
                    createMemberMutation.mutate({
                      name: newMemberName.trim(),
                      phone: newMemberPhone.trim() || undefined,
                      email: newMemberEmail.trim() || undefined,
                      position: newMemberPosition.trim() || undefined,
                      startDate: newMemberStartDate || undefined,
                      terminatedAt: newMemberTerminatedAt || undefined,
                      active: false,
                    });
                  }}
                  data-testid="button-submit-add-member"
                >
                  {createMemberMutation.isPending ? "Adding..." : "Add Former Member"}
                </Button>
              </>
            )}
            <div className="flex items-center justify-center gap-2 pt-1 border-t border-border">
              <button
                type="button"
                className={`text-xs px-3 py-1.5 rounded transition-colors mt-2 ${!addMemberFormer ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`}
                onClick={() => { setAddMemberFormer(false); setSelectedSetterId(""); }}
                data-testid="button-toggle-current"
              >
                Current Member
              </button>
              <button
                type="button"
                className={`text-xs px-3 py-1.5 rounded transition-colors mt-2 ${addMemberFormer ? "bg-amber-600 text-white" : "bg-muted text-muted-foreground hover:text-foreground"}`}
                onClick={() => setAddMemberFormer(true)}
                data-testid="button-toggle-former"
              >
                Former Member
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DailyStatInput({ fieldKey, value, type, placeholder, onChange, disabled, testId, saved }: {
  fieldKey: string;
  value: string;
  type: "text" | "number";
  placeholder?: string;
  onChange: (val: string) => void;
  disabled: boolean;
  testId: string;
  saved?: boolean;
}) {
  const [localValue, setLocalValue] = useState(value);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedRef = useRef(value);
  const isFocusedRef = useRef(false);
  const localValueRef = useRef(localValue);
  const onChangeRef = useRef(onChange);
  localValueRef.current = localValue;
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!isFocusedRef.current) {
      setLocalValue(value);
      lastSavedRef.current = value;
    }
  }, [value]);

  const save = useCallback((val: string) => {
    if (val !== lastSavedRef.current) {
      lastSavedRef.current = val;
      onChangeRef.current(val);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        const val = localValueRef.current;
        if (val !== lastSavedRef.current) {
          lastSavedRef.current = val;
          onChangeRef.current(val);
        }
      }
    };
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setLocalValue(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      save(val);
    }, 400);
  };

  const handleFocus = () => {
    isFocusedRef.current = true;
  };

  const handleBlur = () => {
    isFocusedRef.current = false;
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    save(localValue);
  };

  return (
    <div className="relative inline-block">
      <Input
        type={type}
        className={`w-20 h-8 text-center text-xs mx-auto transition-colors ${saved ? "border-green-500/70" : ""}`}
        value={localValue}
        onChange={handleChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        min={type === "number" ? 0 : undefined}
        placeholder={placeholder}
        data-testid={testId}
        disabled={disabled}
      />
      {saved && (
        <span
          className="absolute -top-1 -right-1 flex items-center justify-center w-4 h-4 rounded-full bg-green-500 text-white animate-in fade-in zoom-in duration-200"
          data-testid={`saved-indicator-${testId}`}
        >
          <Check className="w-2.5 h-2.5" />
        </span>
      )}
    </div>
  );
}

type FeedbackWithUser = SetterFeedback & { fromUserName: string };

function DailyStatsFeedbackDialog({ open, onOpenChange, statId, memberName, toUserId, canGiveFeedback }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  statId: number | null;
  memberName: string;
  toUserId: number | null;
  canGiveFeedback: boolean;
}) {
  const { toast } = useToast();
  const [feedbackText, setFeedbackText] = useState("");

  const { data: feedbackList = [], isLoading } = useQuery<FeedbackWithUser[]>({
    queryKey: ["/api/setter-feedback/by-target", "daily_stats", statId],
    queryFn: async () => {
      if (!statId) return [];
      const res = await fetch(`/api/setter-feedback/by-target/daily_stats/${statId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch feedback");
      return res.json();
    },
    enabled: open && !!statId,
  });

  const submitFeedback = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/setter-feedback", {
        targetType: "daily_stats",
        targetId: statId,
        toUserId,
        feedback: feedbackText.trim(),
      });
    },
    onSuccess: () => {
      setFeedbackText("");
      queryClient.invalidateQueries({ queryKey: ["/api/setter-feedback/by-target", "daily_stats", statId] });
      queryClient.invalidateQueries({ queryKey: ["/api/setter-feedback/mine"] });
      toast({ title: "Feedback sent" });
    },
    onError: (err: any) => {
      toast({ title: "Failed to send feedback", description: err.message, variant: "destructive" });
    },
  });

  const markRead = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("PATCH", `/api/setter-feedback/${id}/read`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/setter-feedback/by-target", "daily_stats", statId] });
      queryClient.invalidateQueries({ queryKey: ["/api/setter-feedback/mine"] });
    },
  });

  useEffect(() => {
    if (open && feedbackList.length > 0) {
      const unread = feedbackList.filter(f => !f.readAt && f.toUserId !== f.fromUserId);
      unread.forEach(f => markRead.mutate(f.id));
    }
  }, [open, feedbackList]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle data-testid="text-feedback-dialog-title">Feedback - {memberName}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 max-h-80 overflow-y-auto">
          {isLoading ? (
            <Skeleton className="h-16 w-full" />
          ) : !statId ? (
            <p className="text-sm text-muted-foreground" data-testid="text-no-stats-entry">No stats entry for this date yet. Enter stats first to enable feedback.</p>
          ) : feedbackList.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="text-no-feedback">No feedback yet.</p>
          ) : (
            feedbackList.map(fb => (
              <div key={fb.id} className={`p-3 rounded-md border text-sm ${!fb.readAt ? "bg-muted/50 border-primary/30" : ""}`} data-testid={`feedback-item-${fb.id}`}>
                <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                  <span className="font-medium" data-testid={`text-feedback-from-${fb.id}`}>{fb.fromUserName}</span>
                  <span className="text-xs text-muted-foreground">{new Date(fb.createdAt).toLocaleString()}</span>
                </div>
                <p data-testid={`text-feedback-message-${fb.id}`}>{fb.feedback}</p>
                {!fb.readAt && (
                  <Badge variant="secondary" className="mt-1" data-testid={`badge-unread-${fb.id}`}>Unread</Badge>
                )}
              </div>
            ))
          )}
        </div>
        {canGiveFeedback && statId && toUserId && (
          <div className="space-y-2 pt-2 border-t">
            <Textarea
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              placeholder="Write feedback..."
              className="resize-none text-sm"
              data-testid="input-feedback-text"
            />
            <Button
              size="sm"
              onClick={() => submitFeedback.mutate()}
              disabled={!feedbackText.trim() || submitFeedback.isPending}
              data-testid="button-submit-feedback"
            >
              {submitFeedback.isPending ? "Sending..." : "Send Feedback"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DailyEntryTab({ date, onDateChange, members, stats, onCellChange, isAdmin, onDeleteMember, savedCells = {}, onAddMember, onAddFormerMember }: {
  date: string;
  onDateChange: (d: string) => void;
  members: SalesAppointmentMember[];
  stats: SalesAppointmentDailyStats[];
  onCellChange: (memberId: number, field: StatKey, value: string) => void;
  isAdmin: boolean;
  onDeleteMember?: (member: SalesAppointmentMember) => void;
  savedCells?: Record<string, boolean>;
  onAddMember?: () => void;
  onAddFormerMember?: () => void;
}) {
  const { user } = useAuth();
  const dayOfWeek = parseDate(date).toLocaleDateString("en-US", { weekday: "long" });
  const teamTotals = sumStats(stats);
  const [feedbackTarget, setFeedbackTarget] = useState<{ statId: number | null; memberName: string; toUserId: number | null } | null>(null);

  const canGiveFeedback = user?.role === "admin" || user?.isAppointmentSetterLeader === true;

  const { data: myFeedback = [] } = useQuery<FeedbackWithUser[]>({
    queryKey: ["/api/setter-feedback/mine"],
    enabled: !!user,
  });

  const unreadStatIds = useMemo(() => {
    const ids = new Set<number>();
    myFeedback.forEach(f => {
      if (!f.readAt && f.targetType === "daily_stats") {
        ids.add(f.targetId);
      }
    });
    return ids;
  }, [myFeedback]);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <CardTitle className="text-lg">Daily Entry - {dayOfWeek}</CardTitle>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" onClick={() => onDateChange(formatDate(addDays(parseDate(date), -1)))} data-testid="button-prev-day">
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Input type="date" value={date} onChange={e => onDateChange(e.target.value)} className="w-40" data-testid="input-date" />
            <Button variant="ghost" size="icon" onClick={() => onDateChange(formatDate(addDays(parseDate(date), 1)))} data-testid="button-next-day">
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
        {(onAddMember || onAddFormerMember) && (
          <div className="flex gap-2 mt-2">
            {onAddMember && (
              <Button variant="outline" size="sm" onClick={onAddMember} data-testid="button-add-member">
                <UserPlus className="w-4 h-4 mr-1" /> Add Team Member
              </Button>
            )}
            {onAddFormerMember && (
              <Button variant="outline" size="sm" onClick={onAddFormerMember} data-testid="button-add-former-member" className="text-amber-500 border-amber-600/30 hover:bg-amber-600/10">
                <Clock className="w-4 h-4 mr-1" /> Add Former Member
              </Button>
            )}
          </div>
        )}
      </CardHeader>
      <CardContent>
        {members.length === 0 ? (
          <div className="text-center py-8 space-y-4">
            <p className="text-muted-foreground" data-testid="text-no-members">No team members added yet. Add members to start tracking.</p>
            {(onAddMember || onAddFormerMember) && (
              <div className="flex justify-center gap-3">
                {onAddMember && (
                  <Button onClick={onAddMember} data-testid="button-add-member-empty">
                    <UserPlus className="w-4 h-4 mr-2" /> Add Team Member
                  </Button>
                )}
                {onAddFormerMember && (
                  <Button variant="outline" onClick={onAddFormerMember} data-testid="button-add-former-member-empty" className="text-amber-500 border-amber-600/30 hover:bg-amber-600/10">
                    <Clock className="w-4 h-4 mr-2" /> Add Former Member
                  </Button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="table-daily-entry">
              <thead>
                <tr className="border-b">
                  <th className="text-left p-2 sticky left-0 bg-background font-medium">Member</th>
                  {STAT_FIELDS.map(f => (
                    <th key={f.key} className="text-center p-2 font-medium min-w-[60px]">{f.short}</th>
                  ))}
                  <th className="text-center p-2 font-medium min-w-[60px]">Deliv.</th>
                  <th className="text-center p-2 font-medium min-w-[60px]">%DM</th>
                  <th className="text-center p-2 font-medium min-w-[60px]">%Email</th>
                  <th className="text-center p-2 font-medium min-w-[60px]">%DMN</th>
                  <th className="text-center p-2 font-medium min-w-[60px]">%CB</th>
                  <th className="p-2 w-10"></th>
                  {isAdmin && onDeleteMember && <th className="p-2 w-10"></th>}
                </tr>
              </thead>
              <tbody key={date}>
                {members.map(member => {
                  const stat = stats.find(s => s.memberId === member.id);
                  const spoken = stat?.peopleSpokenTo || 0;
                  const deliv = totalDeliverables({ bookings: stat?.bookings || 0, emails: stat?.emails || 0, dmNames: stat?.dmNames || 0, callbacks: stat?.callbacks || 0 });
                  const hasUnread = stat?.id ? unreadStatIds.has(stat.id) : false;
                  return (
                    <tr key={member.id} className="border-b hover:bg-muted/50" data-testid={`row-member-${member.id}`}>
                      <td className="p-2 sticky left-0 bg-background font-medium">{member.name}</td>
                      {STAT_FIELDS.map(f => (
                        <td key={f.key} className="p-1 text-center">
                          <DailyStatInput
                            fieldKey={f.key}
                            value={f.key === "avgCallTimeSeconds" ? formatCallTime(stat?.avgCallTimeSeconds || 0) : String((stat as any)?.[f.key] || 0)}
                            type={f.key === "avgCallTimeSeconds" ? "text" : "number"}
                            placeholder={f.key === "avgCallTimeSeconds" ? "0:00" : undefined}
                            onChange={(val) => onCellChange(member.id, f.key, val)}
                            disabled={!isAdmin}
                            testId={`input-${member.id}-${f.key}`}
                            saved={!!savedCells[`${member.id}-${f.key}`]}
                          />
                        </td>
                      ))}
                      <td className="p-2 text-center font-medium" data-testid={`text-deliv-${member.id}`}>{deliv}</td>
                      <td className="p-2 text-center text-xs">{pct(stat?.dms || 0, spoken)}</td>
                      <td className="p-2 text-center text-xs">{pct(stat?.emails || 0, spoken)}</td>
                      <td className="p-2 text-center text-xs">{pct(stat?.dmNames || 0, spoken)}</td>
                      <td className="p-2 text-center text-xs">{pct(stat?.callbacks || 0, spoken)}</td>
                      <td className="p-1 text-center">
                        <div className="relative inline-flex">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground"
                            onClick={() => setFeedbackTarget({ statId: stat?.id || null, memberName: member.name, toUserId: member.userId || null })}
                            data-testid={`button-feedback-${member.id}`}
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </Button>
                          {hasUnread && (
                            <span className="absolute top-0 right-0 w-2 h-2 rounded-full bg-destructive" data-testid={`badge-unread-feedback-${member.id}`} />
                          )}
                        </div>
                      </td>
                      {isAdmin && onDeleteMember && (
                        <td className="p-1 text-center">
                          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => onDeleteMember(member)} data-testid={`button-delete-member-${member.id}`}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })}
                <tr className="bg-muted/30 font-bold border-t-2" data-testid="row-team-totals">
                  <td className="p-2 sticky left-0 bg-muted/30">TEAM TOTALS</td>
                  {STAT_FIELDS.map(f => (
                    <td key={f.key} className="p-2 text-center">
                      {f.key === "avgCallTimeSeconds" ? formatCallTime(teamTotals[f.key] || 0) : (teamTotals[f.key] || 0)}
                    </td>
                  ))}
                  <td className="p-2 text-center">{teamTotals.totalDeliverables || 0}</td>
                  <td className="p-2 text-center text-xs">{pct(teamTotals.dms || 0, teamTotals.peopleSpokenTo || 0)}</td>
                  <td className="p-2 text-center text-xs">{pct(teamTotals.emails || 0, teamTotals.peopleSpokenTo || 0)}</td>
                  <td className="p-2 text-center text-xs">{pct(teamTotals.dmNames || 0, teamTotals.peopleSpokenTo || 0)}</td>
                  <td className="p-2 text-center text-xs">{pct(teamTotals.callbacks || 0, teamTotals.peopleSpokenTo || 0)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </CardContent>

      {feedbackTarget && (
        <DailyStatsFeedbackDialog
          open={!!feedbackTarget}
          onOpenChange={(open) => { if (!open) setFeedbackTarget(null); }}
          statId={feedbackTarget.statId}
          memberName={feedbackTarget.memberName}
          toUserId={feedbackTarget.toUserId}
          canGiveFeedback={canGiveFeedback}
        />
      )}
    </Card>
  );
}

function WeeklySummaryTab({ date, onDateChange, members, stats, weekRange }: {
  date: string;
  onDateChange: (d: string) => void;
  members: SalesAppointmentMember[];
  stats: SalesAppointmentDailyStats[];
  weekRange: { from: string; to: string };
}) {
  const teamTotals = sumStats(stats);

  function navigateWeek(dir: number) {
    const d = parseDate(date);
    d.setDate(d.getDate() + dir * 7);
    onDateChange(formatDate(d));
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <CardTitle className="text-lg">Weekly Summary</CardTitle>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" onClick={() => navigateWeek(-1)} data-testid="button-prev-week">
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-sm font-medium" data-testid="text-week-range">{weekRange.from} to {weekRange.to}</span>
            <Button variant="ghost" size="icon" onClick={() => navigateWeek(1)} data-testid="button-next-week">
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="table-weekly-summary">
            <thead>
              <tr className="border-b">
                <th className="text-left p-2 font-medium">Member</th>
                {STAT_FIELDS.map(f => (
                  <th key={f.key} className="text-center p-2 font-medium min-w-[60px]">{f.short}</th>
                ))}
                <th className="text-center p-2 font-medium">Deliv.</th>
                <th className="text-center p-2 font-medium">%DM</th>
                <th className="text-center p-2 font-medium">%Email</th>
                <th className="text-center p-2 font-medium">%DMN</th>
                <th className="text-center p-2 font-medium">%CB</th>
              </tr>
            </thead>
            <tbody>
              {members.map(member => {
                const memberStats = stats.filter(s => s.memberId === member.id);
                const totals = sumStats(memberStats);
                return (
                  <tr key={member.id} className="border-b hover:bg-muted/50" data-testid={`row-weekly-${member.id}`}>
                    <td className="p-2 font-medium">{member.name}</td>
                    {STAT_FIELDS.map(f => (
                      <td key={f.key} className="p-2 text-center">
                        {f.key === "avgCallTimeSeconds" ? formatCallTime(totals[f.key] || 0) : (totals[f.key] || 0)}
                      </td>
                    ))}
                    <td className="p-2 text-center font-medium">{totals.totalDeliverables || 0}</td>
                    <td className="p-2 text-center text-xs">{pct(totals.dms || 0, totals.peopleSpokenTo || 0)}</td>
                    <td className="p-2 text-center text-xs">{pct(totals.emails || 0, totals.peopleSpokenTo || 0)}</td>
                    <td className="p-2 text-center text-xs">{pct(totals.dmNames || 0, totals.peopleSpokenTo || 0)}</td>
                    <td className="p-2 text-center text-xs">{pct(totals.callbacks || 0, totals.peopleSpokenTo || 0)}</td>
                  </tr>
                );
              })}
              <tr className="bg-muted/30 font-bold border-t-2" data-testid="row-weekly-team-totals">
                <td className="p-2">TEAM TOTALS</td>
                {STAT_FIELDS.map(f => (
                  <td key={f.key} className="p-2 text-center">
                    {f.key === "avgCallTimeSeconds" ? formatCallTime(teamTotals[f.key] || 0) : (teamTotals[f.key] || 0)}
                  </td>
                ))}
                <td className="p-2 text-center">{teamTotals.totalDeliverables || 0}</td>
                <td className="p-2 text-center text-xs">{pct(teamTotals.dms || 0, teamTotals.peopleSpokenTo || 0)}</td>
                <td className="p-2 text-center text-xs">{pct(teamTotals.emails || 0, teamTotals.peopleSpokenTo || 0)}</td>
                <td className="p-2 text-center text-xs">{pct(teamTotals.dmNames || 0, teamTotals.peopleSpokenTo || 0)}</td>
                <td className="p-2 text-center text-xs">{pct(teamTotals.callbacks || 0, teamTotals.peopleSpokenTo || 0)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function CumulativeSummaryTab({ selectedMonth, onMonthChange, members, stats, weeks, getMembersForDateRange }: {
  selectedMonth: string;
  onMonthChange: (m: string) => void;
  members: SalesAppointmentMember[];
  stats: SalesAppointmentDailyStats[];
  weeks: { start: string; end: string; label: string }[];
  getMembersForDateRange?: (start: string, end: string) => SalesAppointmentMember[];
}) {
  const [viewMode, setViewMode] = useState<"team" | number>("team");

  const cumulativeData = useMemo(() => {
    const result: { weekLabel: string; team: Record<string, number>; members: Record<number, Record<string, number>>; activeMembers: SalesAppointmentMember[] }[] = [];

    for (let i = 0; i < weeks.length; i++) {
      const cumulEnd = weeks[i].end;
      const cumulStart = weeks[0].start;
      const cumulLabel = i === 0 ? "Week 1" : `Week 1\u2013${i + 1}`;

      const filteredStats = stats.filter(s => s.date >= cumulStart && s.date <= cumulEnd);
      const weekMembers = getMembersForDateRange ? getMembersForDateRange(cumulStart, cumulEnd) : members;
      const teamTotals = sumStats(filteredStats);

      const memberTotals: Record<number, Record<string, number>> = {};
      for (const member of weekMembers) {
        const memberStats = filteredStats.filter(s => s.memberId === member.id);
        memberTotals[member.id] = sumStats(memberStats);
      }

      result.push({ weekLabel: cumulLabel, team: teamTotals, members: memberTotals, activeMembers: weekMembers });
    }
    return result;
  }, [stats, weeks, members, getMembersForDateRange]);

  const DISPLAY_FIELDS = [
    ...STAT_FIELDS.filter(f => f.key !== "avgCallTimeSeconds"),
    { key: "totalDeliverables" as const, label: "Total Deliverables", short: "Deliv." },
  ];

  function renderRow(label: string, data: Record<string, number>, testId: string) {
    return (
      <tr key={label} className="border-b hover:bg-muted/50" data-testid={testId}>
        <td className="p-2 font-medium sticky left-0 bg-background">{label}</td>
        {DISPLAY_FIELDS.map(f => (
          <td key={f.key} className="p-2 text-center">{data[f.key] || 0}</td>
        ))}
        <td className="p-2 text-center text-xs">{pct(data.dms || 0, data.peopleSpokenTo || 0)}</td>
        <td className="p-2 text-center text-xs">{pct(data.emails || 0, data.peopleSpokenTo || 0)}</td>
        <td className="p-2 text-center text-xs">{pct(data.dmNames || 0, data.peopleSpokenTo || 0)}</td>
        <td className="p-2 text-center text-xs">{pct(data.callbacks || 0, data.peopleSpokenTo || 0)}</td>
      </tr>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between flex-wrap gap-3">
          <CardTitle className="text-lg">Cumulative Summary</CardTitle>
          <div className="flex items-center gap-3">
            <Input type="month" value={selectedMonth} onChange={e => onMonthChange(e.target.value)} className="w-40" data-testid="input-month" />
            <Select value={String(viewMode)} onValueChange={v => setViewMode(v === "team" ? "team" : Number(v))}>
              <SelectTrigger className="w-[180px]" data-testid="select-cumulative-view">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="team">Team View</SelectItem>
                {members.map(m => (
                  <SelectItem key={m.id} value={String(m.id)}>{m.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="table-cumulative">
            <thead>
              <tr className="border-b">
                <th className="text-left p-2 font-medium sticky left-0 bg-background">Checkpoint</th>
                {DISPLAY_FIELDS.map(f => (
                  <th key={f.key} className="text-center p-2 font-medium min-w-[60px]">{f.short}</th>
                ))}
                <th className="text-center p-2 font-medium">%DM</th>
                <th className="text-center p-2 font-medium">%Email</th>
                <th className="text-center p-2 font-medium">%DMN</th>
                <th className="text-center p-2 font-medium">%CB</th>
              </tr>
            </thead>
            <tbody>
              {cumulativeData.map((cd, i) => {
                if (viewMode === "team") {
                  return renderRow(cd.weekLabel, cd.team, `row-cumul-team-${i}`);
                } else {
                  const memberId = viewMode as number;
                  const memberData = cd.members[memberId] || {};
                  const memberName = members.find(m => m.id === memberId)?.name || "";
                  return renderRow(`${cd.weekLabel}`, memberData, `row-cumul-member-${i}`);
                }
              })}
            </tbody>
          </table>
        </div>

        {viewMode === "team" && members.length > 0 && (
          <div className="mt-6">
            <h3 className="text-sm font-semibold mb-3">Individual Cumulative Breakdowns</h3>
            {members.map(member => (
              <div key={member.id} className="mb-4">
                <h4 className="text-sm font-medium text-muted-foreground mb-1">{member.name}</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left p-1.5 font-medium">Checkpoint</th>
                        {DISPLAY_FIELDS.map(f => (
                          <th key={f.key} className="text-center p-1.5 font-medium">{f.short}</th>
                        ))}
                        <th className="text-center p-1.5 font-medium">%DM</th>
                        <th className="text-center p-1.5 font-medium">%Email</th>
                        <th className="text-center p-1.5 font-medium">%DMN</th>
                        <th className="text-center p-1.5 font-medium">%CB</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cumulativeData.map((cd, i) => {
                        const d = cd.members[member.id] || {};
                        return (
                          <tr key={i} className="border-b" data-testid={`row-individual-${member.id}-${i}`}>
                            <td className="p-1.5 font-medium">{cd.weekLabel}</td>
                            {DISPLAY_FIELDS.map(f => (
                              <td key={f.key} className="p-1.5 text-center">{d[f.key] || 0}</td>
                            ))}
                            <td className="p-1.5 text-center">{pct(d.dms || 0, d.peopleSpokenTo || 0)}</td>
                            <td className="p-1.5 text-center">{pct(d.emails || 0, d.peopleSpokenTo || 0)}</td>
                            <td className="p-1.5 text-center">{pct(d.dmNames || 0, d.peopleSpokenTo || 0)}</td>
                            <td className="p-1.5 text-center">{pct(d.callbacks || 0, d.peopleSpokenTo || 0)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function TeamRosterTab({ members, allStats, isAdmin, onDeleteMember }: {
  members: SalesAppointmentMember[];
  allStats: SalesAppointmentDailyStats[];
  isAdmin: boolean;
  onDeleteMember?: (member: SalesAppointmentMember) => void;
}) {
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"team" | "individual">("team");
  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>({
    bookings: true, dms: true, emails: true, peopleSpokenTo: true,
    dials: true, dmNames: true, callbacks: true, avgCallTimeSeconds: true,
    totalDeliverables: true, daysWorked: true,
  });

  const filteredStats = useMemo(() => {
    let stats = allStats;
    if (dateFrom) stats = stats.filter(s => s.date >= dateFrom);
    if (dateTo) stats = stats.filter(s => s.date <= dateTo);
    return stats;
  }, [allStats, dateFrom, dateTo]);

  const dateRange = useMemo(() => {
    if (allStats.length === 0) return { first: "", last: "" };
    const dates = allStats.map(s => s.date).sort();
    return { first: dates[0], last: dates[dates.length - 1] };
  }, [allStats]);

  const memberStats = useMemo(() => {
    const map: Record<number, {
      bookings: number; dms: number; emails: number; peopleSpokenTo: number;
      dials: number; dmNames: number; callbacks: number; avgCallTimeSeconds: number;
      totalDeliverables: number; daysWorked: number;
    }> = {};
    for (const m of members) {
      map[m.id] = { bookings: 0, dms: 0, emails: 0, peopleSpokenTo: 0, dials: 0, dmNames: 0, callbacks: 0, avgCallTimeSeconds: 0, totalDeliverables: 0, daysWorked: 0 };
    }
    for (const s of filteredStats) {
      if (!map[s.memberId]) continue;
      map[s.memberId].bookings += s.bookings;
      map[s.memberId].dms += s.dms;
      map[s.memberId].emails += s.emails;
      map[s.memberId].peopleSpokenTo += s.peopleSpokenTo;
      map[s.memberId].dials += s.dials;
      map[s.memberId].dmNames += s.dmNames;
      map[s.memberId].callbacks += s.callbacks;
      map[s.memberId].avgCallTimeSeconds += s.avgCallTimeSeconds;
      map[s.memberId].daysWorked += 1;
    }
    for (const id of Object.keys(map)) {
      const m = map[Number(id)];
      m.totalDeliverables = m.bookings + m.emails + m.dmNames + m.callbacks;
      if (m.daysWorked > 0) m.avgCallTimeSeconds = Math.round(m.avgCallTimeSeconds / m.daysWorked);
    }
    return map;
  }, [members, filteredStats]);

  const teamTotals = useMemo(() => {
    const totals = { bookings: 0, dms: 0, emails: 0, peopleSpokenTo: 0, dials: 0, dmNames: 0, callbacks: 0, avgCallTimeSeconds: 0, totalDeliverables: 0, daysWorked: 0 };
    for (const id of Object.keys(memberStats)) {
      const m = memberStats[Number(id)];
      totals.bookings += m.bookings;
      totals.dms += m.dms;
      totals.emails += m.emails;
      totals.peopleSpokenTo += m.peopleSpokenTo;
      totals.dials += m.dials;
      totals.dmNames += m.dmNames;
      totals.callbacks += m.callbacks;
      totals.daysWorked += m.daysWorked;
    }
    totals.totalDeliverables = totals.bookings + totals.emails + totals.dmNames + totals.callbacks;
    const callTimeSum = filteredStats.reduce((sum, s) => sum + s.avgCallTimeSeconds, 0);
    totals.avgCallTimeSeconds = filteredStats.length > 0 ? Math.round(callTimeSum / filteredStats.length) : 0;
    return totals;
  }, [memberStats, filteredStats]);

  const displayMembers = selectedMemberId === "all" ? members : members.filter(m => m.id === Number(selectedMemberId));

  const COLS = [
    { key: "daysWorked", label: "Days Worked" },
    { key: "bookings", label: "Bookings" },
    { key: "dms", label: "DMs" },
    { key: "emails", label: "Emails" },
    { key: "peopleSpokenTo", label: "Spoken To" },
    { key: "dials", label: "Dials" },
    { key: "dmNames", label: "DM Names" },
    { key: "callbacks", label: "Callbacks" },
    { key: "totalDeliverables", label: "Deliverables" },
    { key: "avgCallTimeSeconds", label: "Avg Call Time" },
  ];
  const activeCols = COLS.filter(c => visibleColumns[c.key]);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Users className="w-5 h-5" />
            Team Roster & All-Time Stats
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3 items-end">
            <div className="space-y-1">
              <Label className="text-xs">From</Label>
              <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="w-40 h-9" data-testid="input-roster-from" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">To</Label>
              <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="w-40 h-9" data-testid="input-roster-to" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Member</Label>
              <Select value={selectedMemberId} onValueChange={setSelectedMemberId}>
                <SelectTrigger className="w-44 h-9" data-testid="select-roster-member">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Members</SelectItem>
                  {members.map(m => (
                    <SelectItem key={m.id} value={String(m.id)}>{m.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">View</Label>
              <Select value={viewMode} onValueChange={(v) => setViewMode(v as "team" | "individual")}>
                <SelectTrigger className="w-36 h-9" data-testid="select-roster-view">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="team">Team Overview</SelectItem>
                  <SelectItem value="individual">Individual</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {(dateFrom || dateTo) && (
              <Button variant="outline" size="sm" onClick={() => { setDateFrom(""); setDateTo(""); }} data-testid="button-clear-date-filter">
                Clear Dates
              </Button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <Label className="text-xs text-muted-foreground w-full">Show Columns:</Label>
            {COLS.map(col => (
              <Button
                key={col.key}
                variant={visibleColumns[col.key] ? "default" : "outline"}
                size="sm"
                className="text-xs h-7"
                onClick={() => setVisibleColumns(prev => ({ ...prev, [col.key]: !prev[col.key] }))}
                data-testid={`toggle-col-${col.key}`}
              >
                {col.label}
              </Button>
            ))}
          </div>

          {dateRange.first && (
            <p className="text-xs text-muted-foreground">
              Data range: {dateRange.first} to {dateRange.last}
              {(dateFrom || dateTo) && <span className="ml-2">(filtered: {dateFrom || dateRange.first} to {dateTo || dateRange.last})</span>}
            </p>
          )}
        </CardContent>
      </Card>

      {viewMode === "team" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Team Totals</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              {activeCols.map(col => (
                <div key={col.key} className="bg-muted/50 rounded-lg p-3 text-center" data-testid={`stat-team-${col.key}`}>
                  <p className="text-xs text-muted-foreground">{col.label}</p>
                  <p className="text-xl font-bold mt-1">
                    {col.key === "avgCallTimeSeconds" ? formatCallTime((teamTotals as any)[col.key]) : (teamTotals as any)[col.key]}
                  </p>
                </div>
              ))}
            </div>
            {teamTotals.peopleSpokenTo > 0 && (
              <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-muted/30 rounded-lg p-3 text-center">
                  <p className="text-xs text-muted-foreground">Booking %</p>
                  <p className="text-lg font-semibold">{pct(teamTotals.bookings, teamTotals.peopleSpokenTo)}</p>
                </div>
                <div className="bg-muted/30 rounded-lg p-3 text-center">
                  <p className="text-xs text-muted-foreground">DM %</p>
                  <p className="text-lg font-semibold">{pct(teamTotals.dms, teamTotals.peopleSpokenTo)}</p>
                </div>
                <div className="bg-muted/30 rounded-lg p-3 text-center">
                  <p className="text-xs text-muted-foreground">Email %</p>
                  <p className="text-lg font-semibold">{pct(teamTotals.emails, teamTotals.peopleSpokenTo)}</p>
                </div>
                <div className="bg-muted/30 rounded-lg p-3 text-center">
                  <p className="text-xs text-muted-foreground">Deliverables %</p>
                  <p className="text-lg font-semibold">{pct(teamTotals.totalDeliverables, teamTotals.peopleSpokenTo)}</p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{viewMode === "team" ? "Individual Breakdown" : "Member Stats"}</CardTitle>
        </CardHeader>
        <CardContent>
          {displayMembers.length === 0 ? (
            <p className="text-muted-foreground text-center py-4">No team members found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-testid="table-roster">
                <thead>
                  <tr className="border-b">
                    <th className="text-left p-2 sticky left-0 bg-background font-medium">Member</th>
                    <th className="text-left p-2 font-medium">Position</th>
                    <th className="text-left p-2 font-medium">Started</th>
                    <th className="text-left p-2 font-medium">Ended</th>
                    {activeCols.map(col => (
                      <th key={col.key} className="text-center p-2 font-medium min-w-[60px]">{col.label}</th>
                    ))}
                    {isAdmin && onDeleteMember && <th className="p-2 w-10"></th>}
                  </tr>
                </thead>
                <tbody>
                  {displayMembers.map(member => {
                    const ms = memberStats[member.id] || { bookings: 0, dms: 0, emails: 0, peopleSpokenTo: 0, dials: 0, dmNames: 0, callbacks: 0, avgCallTimeSeconds: 0, totalDeliverables: 0, daysWorked: 0 };
                    return (
                      <tr key={member.id} className="border-b" data-testid={`roster-row-${member.id}`}>
                        <td className="p-2 sticky left-0 bg-background">
                          <div>
                            <span className="font-medium">{member.name}</span>
                            {!member.active && <Badge variant="outline" className="ml-2 text-xs">Inactive</Badge>}
                          </div>
                          {(member.phone || member.email) && (
                            <div className="text-xs text-muted-foreground mt-0.5">
                              {member.phone && <span className="mr-3">{member.phone}</span>}
                              {member.email && <span>{member.email}</span>}
                            </div>
                          )}
                        </td>
                        <td className="p-2 text-sm text-muted-foreground">{member.position || "—"}</td>
                        <td className="p-2 text-sm text-muted-foreground">{member.startDate || "—"}</td>
                        <td className="p-2 text-sm text-muted-foreground">{member.terminatedAt || (member.active ? "Active" : "—")}</td>
                        {activeCols.map(col => (
                          <td key={col.key} className="p-2 text-center">
                            {col.key === "avgCallTimeSeconds" ? formatCallTime((ms as any)[col.key]) : (ms as any)[col.key]}
                          </td>
                        ))}
                        {isAdmin && onDeleteMember && (
                          <td className="p-1 text-center">
                            <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => onDeleteMember(member)} data-testid={`button-roster-delete-${member.id}`}>
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {viewMode === "individual" && selectedMemberId !== "all" && (() => {
        const member = members.find(m => m.id === Number(selectedMemberId));
        const ms = memberStats[Number(selectedMemberId)];
        if (!member || !ms) return null;
        return (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{member.name} - Performance Summary</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {activeCols.map(col => (
                  <div key={col.key} className="bg-muted/50 rounded-lg p-3 text-center" data-testid={`stat-individual-${col.key}`}>
                    <p className="text-xs text-muted-foreground">{col.label}</p>
                    <p className="text-xl font-bold mt-1">
                      {col.key === "avgCallTimeSeconds" ? formatCallTime((ms as any)[col.key]) : (ms as any)[col.key]}
                    </p>
                  </div>
                ))}
              </div>
              {ms.peopleSpokenTo > 0 && (
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-muted/30 rounded-lg p-3 text-center">
                    <p className="text-xs text-muted-foreground">Booking %</p>
                    <p className="text-lg font-semibold">{pct(ms.bookings, ms.peopleSpokenTo)}</p>
                  </div>
                  <div className="bg-muted/30 rounded-lg p-3 text-center">
                    <p className="text-xs text-muted-foreground">DM %</p>
                    <p className="text-lg font-semibold">{pct(ms.dms, ms.peopleSpokenTo)}</p>
                  </div>
                  <div className="bg-muted/30 rounded-lg p-3 text-center">
                    <p className="text-xs text-muted-foreground">Email %</p>
                    <p className="text-lg font-semibold">{pct(ms.emails, ms.peopleSpokenTo)}</p>
                  </div>
                  <div className="bg-muted/30 rounded-lg p-3 text-center">
                    <p className="text-xs text-muted-foreground">Deliverables %</p>
                    <p className="text-lg font-semibold">{pct(ms.totalDeliverables, ms.peopleSpokenTo)}</p>
                  </div>
                </div>
              )}
              {member.notes && (
                <div className="mt-4 p-3 bg-muted/30 rounded-lg">
                  <p className="text-xs text-muted-foreground mb-1">Notes</p>
                  <p className="text-sm">{member.notes}</p>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })()}
    </div>
  );
}

function ChartsTab({ members, stats, weeks, selectedMonth, onMonthChange }: {
  members: SalesAppointmentMember[];
  stats: SalesAppointmentDailyStats[];
  weeks: { start: string; end: string; label: string }[];
  selectedMonth: string;
  onMonthChange: (m: string) => void;
}) {
  const chartData = useMemo(() => {
    return weeks.map((week, i) => {
      const weekStats = stats.filter(s => s.date >= week.start && s.date <= week.end);
      const totals = sumStats(weekStats);

      const memberBreakdown: Record<string, number> = {};
      for (const m of members) {
        const ms = weekStats.filter(s => s.memberId === m.id);
        memberBreakdown[m.name] = sumStats(ms).bookings || 0;
      }

      return {
        week: week.label,
        bookings: totals.bookings || 0,
        deliverables: totals.totalDeliverables || 0,
        peopleSpokenTo: totals.peopleSpokenTo || 0,
        dials: totals.dials || 0,
        ...memberBreakdown,
      };
    });
  }, [stats, weeks, members]);

  const maxBookings = Math.max(1, ...chartData.map(d => d.bookings));
  const maxDeliverables = Math.max(1, ...chartData.map(d => d.deliverables));
  const maxSpoken = Math.max(1, ...chartData.map(d => d.peopleSpokenTo));

  const COLORS = ["#ef4444", "#3b82f6", "#22c55e", "#f59e0b", "#8b5cf6", "#ec4899", "#06b6d4"];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Performance Charts</h2>
        <Input type="month" value={selectedMonth} onChange={e => onMonthChange(e.target.value)} className="w-40" data-testid="input-chart-month" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <Target className="w-4 h-4 text-primary" /> Bookings per Week
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3" data-testid="chart-bookings">
              {chartData.map((d, i) => (
                <div key={i} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span>{d.week}</span>
                    <span className="font-medium">{d.bookings}</span>
                  </div>
                  <div className="h-6 bg-muted rounded overflow-hidden">
                    <div className="h-full bg-primary rounded transition-all" style={{ width: `${(d.bookings / maxBookings) * 100}%` }} />
                  </div>
                  <div className="flex gap-1 flex-wrap">
                    {members.map((m, mi) => {
                      const val = (d as any)[m.name] || 0;
                      return val > 0 ? (
                        <Badge key={m.id} variant="outline" className="text-[10px] h-4" style={{ borderColor: COLORS[mi % COLORS.length], color: COLORS[mi % COLORS.length] }}>
                          {m.name}: {val}
                        </Badge>
                      ) : null;
                    })}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-green-500" /> Deliverables per Week
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3" data-testid="chart-deliverables">
              {chartData.map((d, i) => (
                <div key={i} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span>{d.week}</span>
                    <span className="font-medium">{d.deliverables}</span>
                  </div>
                  <div className="h-6 bg-muted rounded overflow-hidden">
                    <div className="h-full bg-green-500 rounded transition-all" style={{ width: `${(d.deliverables / maxDeliverables) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-500" /> People Spoken To per Week
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3" data-testid="chart-spoken">
              {chartData.map((d, i) => (
                <div key={i} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span>{d.week}</span>
                    <span className="font-medium">{d.peopleSpokenTo}</span>
                  </div>
                  <div className="h-6 bg-muted rounded overflow-hidden">
                    <div className="h-full bg-blue-500 rounded transition-all" style={{ width: `${(d.peopleSpokenTo / maxSpoken) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <Phone className="w-4 h-4 text-yellow-500" /> Dials per Week
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3" data-testid="chart-dials">
              {chartData.map((d, i) => {
                const maxDials = Math.max(1, ...chartData.map(x => x.dials));
                return (
                  <div key={i} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span>{d.week}</span>
                      <span className="font-medium">{d.dials}</span>
                    </div>
                    <div className="h-6 bg-muted rounded overflow-hidden">
                      <div className="h-full bg-yellow-500 rounded transition-all" style={{ width: `${(d.dials / maxDials) * 100}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function MyFeedbackTab() {
  const { toast } = useToast();

  const { data: feedbackList = [], isLoading } = useQuery<FeedbackWithUser[]>({
    queryKey: ["/api/setter-feedback/mine"],
    refetchInterval: 30000,
  });

  const markReadMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("PATCH", `/api/setter-feedback/${id}/read`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/setter-feedback/mine"] });
    },
  });

  const unreadCount = feedbackList.filter(f => !f.readAt).length;

  if (isLoading) {
    return (
      <Card>
        <CardContent className="p-6 space-y-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full" />)}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2" data-testid="text-my-feedback-title">
          <MessageSquare className="h-5 w-5" />
          My Feedback
          {unreadCount > 0 && (
            <Badge variant="destructive" data-testid="badge-unread-count">{unreadCount} unread</Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {feedbackList.length === 0 ? (
          <p className="text-muted-foreground text-center py-8" data-testid="text-no-feedback">
            No feedback received yet.
          </p>
        ) : (
          <div className="space-y-3" data-testid="list-my-feedback">
            {feedbackList.map((fb) => {
              const isUnread = !fb.readAt;
              return (
                <div
                  key={fb.id}
                  data-testid={`feedback-item-${fb.id}`}
                  className={`p-4 rounded-lg border cursor-pointer transition-colors ${
                    isUnread
                      ? "bg-primary/10 border-primary/30 hover:bg-primary/15"
                      : "bg-card border-border hover:bg-muted/50"
                  }`}
                  onClick={() => {
                    if (isUnread) {
                      markReadMutation.mutate(fb.id);
                    }
                  }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-medium text-sm" data-testid={`text-feedback-from-${fb.id}`}>
                          {fb.fromUserName}
                        </span>
                        <Badge variant="outline" className="text-xs" data-testid={`badge-feedback-type-${fb.id}`}>
                          {fb.targetType === "booking" ? "Booking" : "Daily Stats"}
                        </Badge>
                        {isUnread && (
                          <Badge variant="destructive" className="text-xs" data-testid={`badge-unread-${fb.id}`}>
                            New
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm text-foreground whitespace-pre-wrap" data-testid={`text-feedback-msg-${fb.id}`}>
                        {fb.feedback}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1" data-testid={`text-feedback-time-${fb.id}`}>
                        {new Date(fb.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
