import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ChevronLeft, ChevronRight, Plus, Building2, Users, X,
  Calendar as CalendarIcon, Clock, MapPin, UserCheck, Trash2, Pencil,
} from "lucide-react";
import type { CleaningAccount, Partner, BreakIn } from "@shared/schema";
import { PageError } from "@/components/page-error";

type CleaningScheduleEntry = { day: string; cadence: string };

function isDueOnDate(schedule: CleaningScheduleEntry[] | null, date: Date): boolean {
  if (!schedule || schedule.length === 0) return false;
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const dayName = dayNames[date.getDay()];
  const dayOfMonth = date.getDate();
  const weekOfMonth = Math.ceil(dayOfMonth / 7);
  const startOfYear = new Date(date.getFullYear(), 0, 1);
  const weekOfYear = Math.ceil(((date.getTime() - startOfYear.getTime()) / 86400000 + startOfYear.getDay() + 1) / 7);
  const isOddWeek = weekOfYear % 2 === 1;

  return schedule.some(entry => {
    if (entry.day !== dayName) return false;
    switch (entry.cadence) {
      case "every": return true;
      case "every_other": return isOddWeek;
      case "1st_and_3rd": return weekOfMonth === 1 || weekOfMonth === 3;
      case "2nd_and_4th": return weekOfMonth === 2 || weekOfMonth === 4;
      case "once_a_month": return weekOfMonth === 1;
      default: return false;
    }
  });
}

function toDateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export default function CleaningCalendar() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const { toast } = useToast();

  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [breakInForm, setBreakInForm] = useState<BreakIn | null | "new">(null);
  const [editBreakIn, setEditBreakIn] = useState<BreakIn | null>(null);

  const { data: accounts, isLoading: loadingAccounts, isError: accountsError, error: accountsErr, refetch: refetchAccounts } = useQuery<CleaningAccount[]>({
    queryKey: ["/api/cleaning-accounts"],
  });
  const { data: breakIns, isLoading: loadingBreakIns, isError: breakInsError, error: breakInsErr, refetch: refetchBreakIns } = useQuery<BreakIn[]>({
    queryKey: ["/api/break-ins"],
  });
  const { data: partners } = useQuery<Partner[]>({
    queryKey: ["/api/partners"],
  });

  const activeAccounts = useMemo(() => {
    return (accounts || []).filter(a => a.status === "active" && a.cleaningSchedule && (a.cleaningSchedule as CleaningScheduleEntry[]).length > 0);
  }, [accounts]);

  const prevMonth = () => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1));
  const nextMonth = () => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1));
  const goToToday = () => {
    const now = new Date();
    setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelectedDate(toDateStr(now));
  };

  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startOffset = firstDay.getDay();
    const days: (Date | null)[] = [];

    for (let i = 0; i < startOffset; i++) days.push(null);
    for (let d = 1; d <= lastDay.getDate(); d++) {
      days.push(new Date(year, month, d));
    }
    return days;
  }, [currentMonth]);

  const cleaningsByDate = useMemo(() => {
    const map: Record<string, CleaningAccount[]> = {};
    for (const day of calendarDays) {
      if (!day) continue;
      const dateStr = toDateStr(day);
      const dueAccounts = activeAccounts.filter(acc => isDueOnDate(acc.cleaningSchedule as CleaningScheduleEntry[], day));
      if (dueAccounts.length > 0) map[dateStr] = dueAccounts;
    }
    return map;
  }, [calendarDays, activeAccounts]);

  const breakInsByDate = useMemo(() => {
    const map: Record<string, BreakIn[]> = {};
    for (const bi of (breakIns || [])) {
      if (!map[bi.date]) map[bi.date] = [];
      map[bi.date].push(bi);
    }
    return map;
  }, [breakIns]);

  const todayStr = toDateStr(new Date());
  const monthName = currentMonth.toLocaleString("default", { month: "long", year: "numeric" });

  const selectedCleanings = selectedDate ? (cleaningsByDate[selectedDate] || []) : [];
  const selectedBreakIns = selectedDate ? (breakInsByDate[selectedDate] || []) : [];

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/break-ins/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/break-ins"] });
      toast({ title: "Break-in deleted" });
    },
  });

  const isLoading = loadingAccounts || loadingBreakIns;
  const anyIsError = accountsError || breakInsError;
  const anyError = accountsErr || breakInsErr;

  if (anyIsError) {
    return <PageError message={anyError?.message} onRetry={() => { refetchAccounts(); refetchBreakIns(); }} />;
  }

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-7xl mx-auto space-y-4" data-testid="cleaning-calendar-container">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-cleaning-calendar-title">Cleaning Calendar</h1>
          <p className="text-muted-foreground text-sm mt-1">View scheduled cleanings and break-ins</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={goToToday} data-testid="button-today">Today</Button>
          <Button variant="outline" size="sm" onClick={() => { setBreakInForm("new"); setEditBreakIn(null); }} data-testid="button-add-break-in">
            <Plus className="w-3.5 h-3.5 mr-1" /> Add Break-In
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <Button variant="ghost" size="sm" onClick={prevMonth} data-testid="button-prev-month">
          <ChevronLeft className="w-4 h-4" />
        </Button>
        <h2 className="text-lg font-semibold" data-testid="text-calendar-month">{monthName}</h2>
        <Button variant="ghost" size="sm" onClick={nextMonth} data-testid="button-next-month">
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-[500px] w-full" />
        </div>
      ) : (
        <div className="flex gap-4 flex-col lg:flex-row">
          <div className="flex-1">
            <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            <div className="grid grid-cols-7 gap-px bg-border rounded-lg overflow-hidden min-w-[640px]">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(d => (
                <div key={d} className="bg-muted/50 text-center text-xs font-medium text-muted-foreground py-2">{d}</div>
              ))}
              {calendarDays.map((day, i) => {
                if (!day) return <div key={`empty-${i}`} className="bg-background min-h-[80px]" />;
                const dateStr = toDateStr(day);
                const cleanings = cleaningsByDate[dateStr] || [];
                const dayBreakIns = breakInsByDate[dateStr] || [];
                const isToday = dateStr === todayStr;
                const isSelected = dateStr === selectedDate;
                const hasEvents = cleanings.length > 0 || dayBreakIns.length > 0;

                return (
                  <button
                    key={dateStr}
                    onClick={() => setSelectedDate(isSelected ? null : dateStr)}
                    className={`bg-background min-h-[80px] p-1.5 text-left transition-colors hover:bg-muted/30 relative ${isSelected ? "ring-2 ring-primary ring-inset" : ""} ${isToday ? "bg-primary/5" : ""}`}
                    data-testid={`calendar-day-${dateStr}`}
                  >
                    <span className={`text-xs font-medium inline-flex items-center justify-center w-6 h-6 rounded-full ${isToday ? "bg-primary text-primary-foreground" : "text-foreground"}`}>
                      {day.getDate()}
                    </span>
                    <div className="mt-0.5 space-y-0.5">
                      {cleanings.length > 0 && (
                        <div className="flex items-center gap-1">
                          <div className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
                          <span className="text-[10px] text-blue-600 dark:text-blue-400 truncate">{cleanings.length} cleaning{cleanings.length > 1 ? "s" : ""}</span>
                        </div>
                      )}
                      {dayBreakIns.length > 0 && (
                        <div className="flex items-center gap-1">
                          <div className="w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0" />
                          <span className="text-[10px] text-orange-600 dark:text-orange-400 truncate">{dayBreakIns.length} break-in{dayBreakIns.length > 1 ? "s" : ""}</span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
            </div>

            <div className="flex items-center gap-4 mt-3 text-xs text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                Scheduled Cleanings
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-orange-500" />
                Break-Ins (Training)
              </div>
            </div>
          </div>

          <div className="w-full lg:w-80 shrink-0">
            {selectedDate ? (
              <Card data-testid="panel-day-details">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-semibold text-sm flex items-center gap-1.5">
                      <CalendarIcon className="w-4 h-4 text-primary" />
                      {new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}
                    </h3>
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setSelectedDate(null)}>
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  </div>

                  {selectedCleanings.length > 0 && (
                    <div className="mb-4">
                      <p className="text-xs font-medium text-blue-600 dark:text-blue-400 mb-2 flex items-center gap-1">
                        <Building2 className="w-3 h-3" />
                        Cleanings ({selectedCleanings.length})
                      </p>
                      <div className="space-y-1.5">
                        {selectedCleanings.map(acc => (
                          <div key={acc.id} className="text-sm p-2 rounded bg-blue-500/5 border border-blue-500/10" data-testid={`cleaning-item-${acc.id}`}>
                            <p className="font-medium truncate">{acc.name}</p>
                            {(acc.city || acc.state) && (
                              <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                                <MapPin className="w-3 h-3" />
                                {[acc.city, acc.state].filter(Boolean).join(", ")}
                              </p>
                            )}
                            {acc.buildingType && (
                              <Badge variant="outline" className="text-[10px] mt-1">{acc.buildingType}</Badge>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedBreakIns.length > 0 && (
                    <div className="mb-4">
                      <p className="text-xs font-medium text-orange-600 dark:text-orange-400 mb-2 flex items-center gap-1">
                        <UserCheck className="w-3 h-3" />
                        Break-Ins ({selectedBreakIns.length})
                      </p>
                      <div className="space-y-1.5">
                        {selectedBreakIns.map(bi => (
                          <div key={bi.id} className="text-sm p-2 rounded bg-orange-500/5 border border-orange-500/10" data-testid={`breakin-item-${bi.id}`}>
                            <div className="flex items-start justify-between">
                              <p className="font-medium truncate">{bi.locationName}</p>
                              <div className="flex items-center gap-0.5 shrink-0 ml-1">
                                <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => { setEditBreakIn(bi); setBreakInForm(bi); }} data-testid={`button-edit-breakin-${bi.id}`}>
                                  <Pencil className="w-3 h-3" />
                                </Button>
                                {isAdmin && (
                                  <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-destructive" onClick={() => deleteMutation.mutate(bi.id)} data-testid={`button-delete-breakin-${bi.id}`}>
                                    <Trash2 className="w-3 h-3" />
                                  </Button>
                                )}
                              </div>
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              <span className="font-medium">Manager:</span> {bi.managerName}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              <span className="font-medium">Partner:</span> {bi.partnerName}
                            </p>
                            {bi.time && (
                              <p className="text-xs text-muted-foreground flex items-center gap-1">
                                <Clock className="w-3 h-3" /> {bi.time}
                              </p>
                            )}
                            {bi.notes && <p className="text-xs text-muted-foreground mt-1 italic">{bi.notes}</p>}
                            <Badge variant="outline" className={`text-[10px] mt-1 ${bi.status === "completed" ? "border-green-500 text-green-600" : bi.status === "cancelled" ? "border-red-500 text-red-600" : "border-orange-500 text-orange-600"}`}>
                              {bi.status}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedCleanings.length === 0 && selectedBreakIns.length === 0 && (
                    <p className="text-sm text-muted-foreground text-center py-6">Nothing scheduled for this day</p>
                  )}

                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full mt-2"
                    onClick={() => {
                      setBreakInForm("new");
                      setEditBreakIn(null);
                    }}
                    data-testid="button-add-breakin-day"
                  >
                    <Plus className="w-3 h-3 mr-1" /> Add Break-In for This Day
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="p-4">
                  <p className="text-sm text-muted-foreground text-center py-8">
                    Select a day to see details
                  </p>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {breakInForm && (
        <BreakInFormDialog
          breakIn={editBreakIn}
          defaultDate={selectedDate}
          accounts={accounts || []}
          partners={partners || []}
          onClose={() => { setBreakInForm(null); setEditBreakIn(null); }}
        />
      )}
    </div>
  );
}

function BreakInFormDialog({ breakIn, defaultDate, accounts, partners, onClose }: {
  breakIn: BreakIn | null;
  defaultDate: string | null;
  accounts: CleaningAccount[];
  partners: Partner[];
  onClose: () => void;
}) {
  const { toast } = useToast();
  const isEdit = !!breakIn;

  const [form, setForm] = useState({
    date: breakIn?.date || defaultDate || "",
    time: breakIn?.time || "",
    managerName: breakIn?.managerName || "",
    accountId: breakIn?.accountId?.toString() || "",
    locationName: breakIn?.locationName || "",
    partnerId: breakIn?.partnerId?.toString() || "",
    partnerName: breakIn?.partnerName || "",
    notes: breakIn?.notes || "",
    status: breakIn?.status || "scheduled",
  });

  const update = (field: string, value: string) => setForm(p => ({ ...p, [field]: value }));

  const handleAccountSelect = (val: string) => {
    const acc = accounts.find(a => a.id.toString() === val);
    if (acc) {
      update("accountId", val);
      update("locationName", acc.name);
    }
  };

  const handlePartnerSelect = (val: string) => {
    const p = partners.find(pt => pt.id.toString() === val);
    if (p) {
      update("partnerId", val);
      update("partnerName", p.name);
    }
  };

  const saveMutation = useMutation({
    mutationFn: async (data: typeof form) => {
      const payload = {
        ...data,
        accountId: data.accountId ? Number(data.accountId) : null,
        partnerId: data.partnerId ? Number(data.partnerId) : null,
      };
      if (isEdit) {
        await apiRequest("PATCH", `/api/break-ins/${breakIn!.id}`, payload);
      } else {
        await apiRequest("POST", "/api/break-ins", payload);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/break-ins"] });
      toast({ title: isEdit ? "Break-in updated" : "Break-in added" });
      onClose();
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.date || !form.managerName.trim() || !form.locationName.trim() || !form.partnerName.trim()) return;
    saveMutation.mutate(form);
  };

  const activeAccounts = accounts.filter(a => a.status === "active");
  const activePartners = partners.filter(p => p.status === "active");

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit Break-In" : "Add Break-In"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Date *</Label>
              <Input type="date" value={form.date} onChange={e => update("date", e.target.value)} required data-testid="input-breakin-date" />
            </div>
            <div>
              <Label>Time</Label>
              <Input type="time" value={form.time} onChange={e => update("time", e.target.value)} data-testid="input-breakin-time" />
            </div>
          </div>

          <div>
            <Label>Manager Breaking It In *</Label>
            <Input value={form.managerName} onChange={e => update("managerName", e.target.value)} placeholder="Manager's name" required data-testid="input-breakin-manager" />
          </div>

          <div>
            <Label>Location Being Broken In *</Label>
            <Select value={form.accountId} onValueChange={handleAccountSelect}>
              <SelectTrigger data-testid="select-breakin-location">
                <SelectValue placeholder="Select an account/location" />
              </SelectTrigger>
              <SelectContent>
                {activeAccounts.map(a => (
                  <SelectItem key={a.id} value={a.id.toString()}>{a.name}{a.city ? ` - ${a.city}` : ""}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              className="mt-2"
              value={form.locationName}
              onChange={e => update("locationName", e.target.value)}
              placeholder="Or type location name manually"
              data-testid="input-breakin-location"
            />
          </div>

          <div>
            <Label>Partner Showing Up *</Label>
            <Select value={form.partnerId} onValueChange={handlePartnerSelect}>
              <SelectTrigger data-testid="select-breakin-partner">
                <SelectValue placeholder="Select a partner" />
              </SelectTrigger>
              <SelectContent>
                {activePartners.map(p => (
                  <SelectItem key={p.id} value={p.id.toString()}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              className="mt-2"
              value={form.partnerName}
              onChange={e => update("partnerName", e.target.value)}
              placeholder="Or type partner name manually"
              data-testid="input-breakin-partner"
            />
          </div>

          {isEdit && (
            <div>
              <Label>Status</Label>
              <Select value={form.status} onValueChange={v => update("status", v)}>
                <SelectTrigger data-testid="select-breakin-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="scheduled">Scheduled</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <div>
            <Label>Notes</Label>
            <Textarea value={form.notes || ""} onChange={e => update("notes", e.target.value)} rows={2} placeholder="Any additional details..." data-testid="input-breakin-notes" />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose} data-testid="button-cancel-breakin">Cancel</Button>
            <Button type="submit" disabled={saveMutation.isPending || !form.date || !form.managerName.trim() || !form.locationName.trim() || !form.partnerName.trim()} data-testid="button-save-breakin">
              {saveMutation.isPending ? "Saving..." : isEdit ? "Update" : "Add Break-In"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
