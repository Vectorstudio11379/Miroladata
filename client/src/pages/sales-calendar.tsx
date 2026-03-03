import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AddressAutocomplete } from "@/components/address-autocomplete";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Calendar, ChevronLeft, ChevronRight, Plus, Building2, User, Phone, Mail,
  Clock, MapPin, FileAudio, Upload, Trash2, Download, X, Pencil, MessageSquare, Send,
  CheckCircle2, XCircle, AlertCircle, Ban,
} from "lucide-react";
import { PageError } from "@/components/page-error";
import type { SalesBooking, SalesBookingRecording, SetterFeedback } from "@shared/schema";

type BookingWithRecordings = SalesBooking & { recordings?: SalesBookingRecording[] };
type FeedbackWithUser = SetterFeedback & { fromUserName: string };

const TIMEZONE_OPTIONS = [
  { value: "America/New_York", label: "Eastern (ET)" },
  { value: "America/Chicago", label: "Central (CT)" },
  { value: "America/Denver", label: "Mountain (MT)" },
  { value: "America/Los_Angeles", label: "Pacific (PT)" },
  { value: "America/Anchorage", label: "Alaska (AKT)" },
  { value: "Pacific/Honolulu", label: "Hawaii (HT)" },
  { value: "Africa/Lagos", label: "West Africa (WAT)" },
  { value: "UTC", label: "UTC" },
];

function getUtcOffsetMinutes(tz: string, refDate: Date): number {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(refDate);
  const g = (t: string) => Number(parts.find(p => p.type === t)?.value || "0");
  let hour = g("hour");
  if (hour === 24) hour = 0;
  const wallUtc = Date.UTC(g("year"), g("month") - 1, g("day"), hour, g("minute"), g("second"));
  return (wallUtc - refDate.getTime()) / 60000;
}

function formatTimeLocal(time24: string, sourceTimezone?: string | null, date?: string): string {
  if (!time24) return "";
  const [hours, minutes] = time24.split(":").map(Number);
  if (isNaN(hours) || isNaN(minutes)) return time24;
  const srcTz = sourceTimezone || "America/New_York";
  const dateStr = date || new Date().toISOString().slice(0, 10);
  const approxUtc = new Date(`${dateStr}T${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00Z`);
  const srcOffset = getUtcOffsetMinutes(srcTz, approxUtc);
  const utcMs = approxUtc.getTime() - srcOffset * 60000;
  const utcTime = new Date(utcMs);
  const viewerTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: viewerTz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  }).format(utcTime);
}

export default function SalesCalendarPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.role === "admin";
  const [activeTab, setActiveTab] = useState("calendar");

  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editTarget, setEditTarget] = useState<SalesBooking | null>(null);
  const [detailBooking, setDetailBooking] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SalesBooking | null>(null);

  const { data: bookings, isLoading, isError: bookingsIsError, error: bookingsError, refetch: refetchBookings } = useQuery<SalesBooking[]>({ queryKey: ["/api/sales/bookings"] });
  const { data: notHeldBookings, isLoading: notHeldLoading, isError: notHeldIsError, error: notHeldError, refetch: refetchNotHeld } = useQuery<SalesBooking[]>({ queryKey: ["/api/sales/bookings/not-held"] });

  const notHeldCount = notHeldBookings?.length || 0;

  const bookingsByDate = useMemo(() => {
    const map = new Map<string, SalesBooking[]>();
    for (const b of bookings || []) {
      const existing = map.get(b.walkthroughDate) || [];
      existing.push(b);
      map.set(b.walkthroughDate, existing);
    }
    return map;
  }, [bookings]);

  const calendarDays = useMemo(() => {
    const { year, month } = currentMonth;
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startPad = firstDay.getDay();
    const days: Array<{ date: string; day: number; isCurrentMonth: boolean; isToday: boolean }> = [];

    for (let i = startPad - 1; i >= 0; i--) {
      const d = new Date(year, month, -i);
      days.push({ date: d.toISOString().slice(0, 10), day: d.getDate(), isCurrentMonth: false, isToday: false });
    }

    const today = new Date().toISOString().slice(0, 10);
    for (let d = 1; d <= lastDay.getDate(); d++) {
      const dateStr = new Date(year, month, d).toISOString().slice(0, 10);
      days.push({ date: dateStr, day: d, isCurrentMonth: true, isToday: dateStr === today });
    }

    const remaining = 42 - days.length;
    for (let i = 1; i <= remaining; i++) {
      const d = new Date(year, month + 1, i);
      days.push({ date: d.toISOString().slice(0, 10), day: d.getDate(), isCurrentMonth: false, isToday: false });
    }

    return days;
  }, [currentMonth]);

  const monthLabel = new Date(currentMonth.year, currentMonth.month).toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const prevMonth = () => setCurrentMonth(p => {
    const m = p.month - 1;
    return m < 0 ? { year: p.year - 1, month: 11 } : { year: p.year, month: m };
  });
  const nextMonth = () => setCurrentMonth(p => {
    const m = p.month + 1;
    return m > 11 ? { year: p.year + 1, month: 0 } : { year: p.year, month: m };
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => { await apiRequest("DELETE", `/api/sales/bookings/${id}`); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/sales/bookings"] }); toast({ title: "Booking deleted" }); setDeleteTarget(null); },
    onError: (err: Error) => { setDeleteTarget(null); toast({ title: "Delete failed", description: err.message, variant: "destructive" }); },
  });

  const anyIsError = bookingsIsError || notHeldIsError;
  const anyError = bookingsError || notHeldError;

  const openAdd = (date?: string) => {
    setEditTarget(null);
    setSelectedDate(date || null);
    setShowForm(true);
  };

  const openEdit = (booking: SalesBooking) => {
    setEditTarget(booking);
    setShowForm(true);
  };

  if (anyIsError) {
    return <PageError message={(anyError as Error)?.message} onRetry={() => { refetchBookings(); refetchNotHeld(); }} />;
  }

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-calendar-title">
            <Calendar className="w-6 h-6 text-primary" />
            Sales Calendar
          </h1>
          <p className="text-muted-foreground text-sm mt-1">Booked meetings and walkthroughs</p>
        </div>
        <Button onClick={() => openAdd()} data-testid="button-add-booking">
          <Plus className="w-4 h-4 mr-2" />
          Book Meeting
        </Button>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList data-testid="tabs-calendar">
          <TabsTrigger value="calendar" data-testid="tab-calendar">Calendar</TabsTrigger>
          <TabsTrigger value="not-held" className="flex items-center gap-1.5" data-testid="tab-not-held">
            <Ban className="w-3.5 h-3.5" /> Not Held
            {notHeldCount > 0 && <Badge variant="destructive" className="ml-1 h-5 min-w-[20px] text-[10px] px-1.5">{notHeldCount}</Badge>}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="calendar" className="mt-4">
      <Card data-testid="card-calendar">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <Button variant="ghost" size="sm" onClick={prevMonth} data-testid="button-prev-month">
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <CardTitle className="text-lg" data-testid="text-month-label">{monthLabel}</CardTitle>
            <Button variant="ghost" size="sm" onClick={nextMonth} data-testid="button-next-month">
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-96 w-full" />
          ) : (
            <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0"><div className="grid grid-cols-7 gap-px bg-border rounded-lg overflow-hidden min-w-[640px]">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(d => (
                <div key={d} className="bg-muted p-2 text-center text-xs font-medium text-muted-foreground">{d}</div>
              ))}
              {calendarDays.map((day, i) => {
                const dayBookings = bookingsByDate.get(day.date) || [];
                return (
                  <div
                    key={i}
                    className={`bg-card min-h-[80px] p-1 cursor-pointer hover:bg-muted/50 transition-colors border-t border-border
                      ${!day.isCurrentMonth ? "opacity-40" : ""}
                      ${day.isToday ? "ring-2 ring-primary ring-inset" : ""}
                    `}
                    onClick={() => openAdd(day.date)}
                    data-testid={`calendar-day-${day.date}`}
                  >
                    <p className={`text-xs font-medium mb-0.5 ${day.isToday ? "text-primary font-bold" : ""}`}>{day.day}</p>
                    {dayBookings.slice(0, 3).map(b => {
                      const isPast = b.walkthroughDate < new Date().toISOString().slice(0, 10);
                      const chipClass = b.meetingOutcome === "held"
                        ? "bg-green-500/15 text-green-400 hover:bg-green-500/25"
                        : b.meetingOutcome === "not_held"
                        ? "bg-red-500/15 text-red-400 line-through hover:bg-red-500/25"
                        : isPast && !b.meetingOutcome
                        ? "bg-amber-500/15 text-amber-400 hover:bg-amber-500/25"
                        : "bg-primary/10 text-primary hover:bg-primary/20";
                      return (
                      <div
                        key={b.id}
                        className={`text-[10px] rounded px-1 py-0.5 truncate mb-0.5 cursor-pointer flex items-center gap-0.5 ${chipClass}`}
                        onClick={e => { e.stopPropagation(); setDetailBooking(b.id); }}
                        data-testid={`booking-chip-${b.id}`}
                      >
                        {b.meetingOutcome === "held" && <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />}
                        {b.meetingOutcome === "not_held" && <XCircle className="w-2.5 h-2.5 shrink-0" />}
                        {isPast && !b.meetingOutcome && <AlertCircle className="w-2.5 h-2.5 shrink-0" />}
                        {b.walkthroughTime && <span className="font-medium">{formatTimeLocal(b.walkthroughTime, (b as any).walkthroughTimezone, b.walkthroughDate)} </span>}
                        <span className="truncate">{b.facilityName}</span>
                      </div>
                      );
                    })}
                    {dayBookings.length > 3 && (
                      <p className="text-[10px] text-muted-foreground text-center">+{dayBookings.length - 3} more</p>
                    )}
                  </div>
                );
              })}
            </div></div>
          )}
        </CardContent>
      </Card>
        </TabsContent>

        <TabsContent value="not-held" className="mt-4">
          <Card data-testid="card-not-held">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Ban className="w-4 h-4 text-red-500" />
                Meetings That Did Not Hold
              </CardTitle>
            </CardHeader>
            <CardContent>
              {notHeldLoading ? (
                <Skeleton className="h-32 w-full" />
              ) : !notHeldBookings || notHeldBookings.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8" data-testid="text-no-not-held">No meetings marked as not held</p>
              ) : (
                <div className="space-y-2">
                  {notHeldBookings.map(b => (
                    <div
                      key={b.id}
                      className="p-3 rounded-lg border border-red-500/20 bg-red-500/5 cursor-pointer hover:bg-red-500/10 transition-colors"
                      onClick={() => setDetailBooking(b.id)}
                      data-testid={`not-held-item-${b.id}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-sm flex items-center gap-1.5" data-testid={`text-not-held-name-${b.id}`}>
                            <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                            {b.facilityName}
                          </p>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{b.walkthroughDate}</span>
                            <span className="flex items-center gap-1"><User className="w-3 h-3" />{b.appSetterName}</span>
                            {b.facilityType && <span className="flex items-center gap-1"><Building2 className="w-3 h-3" />{b.facilityType}</span>}
                          </div>
                          {b.outcomeNotes && (
                            <p className="text-sm text-muted-foreground mt-2 bg-muted/30 p-2 rounded" data-testid={`text-not-held-reason-${b.id}`}>
                              {b.outcomeNotes}
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          {b.outcomeMarkedAt && (
                            <p className="text-[10px] text-muted-foreground">
                              {new Date(b.outcomeMarkedAt).toLocaleDateString()}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {showForm && (
        <BookingFormDialog
          booking={editTarget}
          defaultDate={selectedDate}
          userName={user?.name || ""}
          onClose={() => { setShowForm(false); setEditTarget(null); setSelectedDate(null); }}
        />
      )}

      {detailBooking && (
        <BookingDetailDialog
          bookingId={detailBooking}
          isAdmin={!!isAdmin}
          onClose={() => setDetailBooking(null)}
          onEdit={b => { setDetailBooking(null); openEdit(b); }}
          onDelete={b => { setDetailBooking(null); setDeleteTarget(b); }}
        />
      )}

      <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete booking?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the booking for "{deleteTarget?.facilityName}" and all attached recordings.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete-booking">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)} data-testid="button-confirm-delete-booking">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function BookingFormDialog({ booking, defaultDate, userName, onClose }: {
  booking: SalesBooking | null;
  defaultDate: string | null;
  userName: string;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const isEdit = !!booking;

  const { data: members } = useQuery<Array<{ id: number; name: string; active: boolean }>>({
    queryKey: ["/api/sales/appointment/members"],
  });

  const [form, setForm] = useState({
    appSetterName: booking?.appSetterName || userName || "",
    facilityName: booking?.facilityName || "",
    facilityAddress: booking?.facilityAddress || "",
    facilityType: booking?.facilityType || "",
    facilityPhone: booking?.facilityPhone || "",
    facilityEmail: booking?.facilityEmail || "",
    walkthroughDate: booking?.walkthroughDate || defaultDate || "",
    walkthroughTime: booking?.walkthroughTime || "",
    walkthroughTimezone: (booking as any)?.walkthroughTimezone || (() => {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return TIMEZONE_OPTIONS.some(o => o.value === detected) ? detected : "America/New_York";
    })(),
    pocName: booking?.pocName || "",
    pocPosition: booking?.pocPosition || "",
    reasonForBooking: booking?.reasonForBooking || "",
    notes: booking?.notes || "",
  });

  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);

  const { data: bookingDetail } = useQuery<BookingWithRecordings>({
    queryKey: ["/api/sales/bookings", booking?.id],
    enabled: isEdit && !!booking?.id,
  });
  const existingRecordings = bookingDetail?.recordings || [];

  const update = (field: string, value: string) => setForm(p => ({ ...p, [field]: value }));

  const addFiles = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "audio/*,.mp3,.m4a,.wav";
    input.multiple = true;
    input.onchange = (e) => {
      const files = Array.from((e.target as HTMLInputElement).files || []);
      if (files.length) setStagedFiles(prev => [...prev, ...files]);
    };
    input.click();
  };

  const removeStaged = (idx: number) => setStagedFiles(prev => prev.filter((_, i) => i !== idx));

  const uploadFilesToBooking = async (bookingId: number) => {
    for (const file of stagedFiles) {
      const formData = new FormData();
      formData.append("file", file);
      await fetch(`/api/sales/bookings/${bookingId}/recordings`, {
        method: "POST",
        body: formData,
        credentials: "include",
      });
    }
  };

  const deleteRecMutation = useMutation({
    mutationFn: async (recId: number) => {
      await apiRequest("DELETE", `/api/sales/bookings/${booking!.id}/recordings/${recId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/bookings", booking?.id] });
      toast({ title: "Recording deleted" });
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (data: typeof form) => {
      let savedId: number;
      if (isEdit) {
        await apiRequest("PATCH", `/api/sales/bookings/${booking!.id}`, data);
        savedId = booking!.id;
      } else {
        const res = await apiRequest("POST", "/api/sales/bookings", data);
        const created = await res.json();
        savedId = created.id;
      }
      if (stagedFiles.length > 0) {
        setUploading(true);
        await uploadFilesToBooking(savedId);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/bookings"] });
      toast({ title: isEdit ? "Booking updated" : "Meeting booked" });
      onClose();
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.facilityName.trim() || !form.walkthroughDate || !form.appSetterName.trim()) return;
    saveMutation.mutate(form);
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit Booking" : "Book a Meeting"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>App Setter *</Label>
              <Select value={form.appSetterName} onValueChange={v => update("appSetterName", v)}>
                <SelectTrigger data-testid="input-app-setter">
                  <SelectValue placeholder="Select app setter" />
                </SelectTrigger>
                <SelectContent>
                  {members?.filter(m => m.active).map(m => (
                    <SelectItem key={m.id} value={m.name} data-testid={`option-setter-${m.id}`}>{m.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Facility Name *</Label>
              <Input value={form.facilityName} onChange={e => update("facilityName", e.target.value)} required data-testid="input-booking-facility" />
            </div>
          </div>

          <div>
            <Label>Facility Address</Label>
            <AddressAutocomplete
              data-testid="input-booking-address"
              value={form.facilityAddress}
              onChange={v => update("facilityAddress", v)}
              onPlaceSelect={place => {
                update("facilityAddress", place.fullAddress);
                if (place.name && !form.facilityName.trim()) {
                  update("facilityName", place.name);
                }
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label>Facility Type</Label>
              <Select value={form.facilityType} onValueChange={v => update("facilityType", v)}>
                <SelectTrigger data-testid="input-booking-type">
                  <SelectValue placeholder="Select facility type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Daycare">Daycare</SelectItem>
                  <SelectItem value="Gym">Gym</SelectItem>
                  <SelectItem value="Office">Office</SelectItem>
                  <SelectItem value="Doctor's Office/Urgent Care">Doctor's Office/Urgent Care</SelectItem>
                  <SelectItem value="Dentist Office">Dentist Office</SelectItem>
                  <SelectItem value="Car Dealership">Car Dealership</SelectItem>
                  <SelectItem value="Church/Religious">Church/Religious</SelectItem>
                  <SelectItem value="School/Education">School/Education</SelectItem>
                  <SelectItem value="Restaurant/Food Service">Restaurant/Food Service</SelectItem>
                  <SelectItem value="Warehouse/Industrial">Warehouse/Industrial</SelectItem>
                  <SelectItem value="Retail Store">Retail Store</SelectItem>
                  <SelectItem value="Medical/Healthcare">Medical/Healthcare</SelectItem>
                  <SelectItem value="Government Building">Government Building</SelectItem>
                  <SelectItem value="Salon/Barbershop">Salon/Barbershop</SelectItem>
                  <SelectItem value="Hotel/Hospitality">Hotel/Hospitality</SelectItem>
                  <SelectItem value="Other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Facility Phone</Label>
              <Input value={form.facilityPhone} onChange={e => update("facilityPhone", e.target.value)} data-testid="input-booking-phone" />
            </div>
            <div>
              <Label>Facility Email</Label>
              <Input type="email" value={form.facilityEmail} onChange={e => update("facilityEmail", e.target.value)} data-testid="input-booking-email" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label>Date of Walkthrough *</Label>
              <Input type="date" value={form.walkthroughDate} onChange={e => update("walkthroughDate", e.target.value)} required data-testid="input-booking-date" />
            </div>
            <div>
              <Label>Time of Walkthrough</Label>
              <Input type="time" value={form.walkthroughTime} onChange={e => update("walkthroughTime", e.target.value)} data-testid="input-booking-time" />
            </div>
            <div>
              <Label>Timezone</Label>
              <Select value={form.walkthroughTimezone} onValueChange={v => update("walkthroughTimezone", v)}>
                <SelectTrigger data-testid="select-booking-timezone">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIMEZONE_OPTIONS.map(tz => (
                    <SelectItem key={tz.value} value={tz.value}>{tz.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>POC Name</Label>
              <Input value={form.pocName} onChange={e => update("pocName", e.target.value)} data-testid="input-booking-poc-name" />
            </div>
            <div>
              <Label>POC Position</Label>
              <Input value={form.pocPosition} onChange={e => update("pocPosition", e.target.value)} data-testid="input-booking-poc-position" />
            </div>
          </div>

          <div>
            <Label>Reason for Booking</Label>
            <Textarea value={form.reasonForBooking} onChange={e => update("reasonForBooking", e.target.value)} rows={2} data-testid="input-booking-reason" />
          </div>

          <div>
            <Label>Notes</Label>
            <Textarea value={form.notes} onChange={e => update("notes", e.target.value)} rows={2} data-testid="input-booking-notes" />
          </div>

          <div className="border-t pt-4">
            <div className="flex items-center justify-between mb-2">
              <Label className="flex items-center gap-1.5">
                <FileAudio className="w-4 h-4 text-muted-foreground" />
                Call Recordings
              </Label>
              <Button type="button" variant="outline" size="sm" onClick={addFiles} data-testid="button-add-recording">
                <Upload className="w-3 h-3 mr-1" /> Attach MP3
              </Button>
            </div>
            {isEdit && existingRecordings.length > 0 && (
              <div className="space-y-1 mb-2">
                {existingRecordings.map(rec => (
                  <div key={rec.id} className="flex items-center justify-between text-sm bg-muted/50 rounded px-3 py-1.5" data-testid={`existing-recording-${rec.id}`}>
                    <span className="flex items-center gap-2 truncate">
                      <FileAudio className="w-3.5 h-3.5 text-primary shrink-0" />
                      {rec.originalName}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <a href={`/api/sales/bookings/${booking!.id}/recordings/${rec.id}/download`} target="_blank" rel="noreferrer">
                        <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0" data-testid={`button-download-rec-${rec.id}`}>
                          <Download className="w-3 h-3" />
                        </Button>
                      </a>
                      <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0 text-destructive" onClick={() => deleteRecMutation.mutate(rec.id)} data-testid={`button-delete-rec-${rec.id}`}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {stagedFiles.length > 0 && (
              <div className="space-y-1">
                {stagedFiles.map((f, i) => (
                  <div key={i} className="flex items-center justify-between text-sm bg-primary/5 border border-primary/20 rounded px-3 py-1.5" data-testid={`staged-file-${i}`}>
                    <span className="flex items-center gap-2 truncate">
                      <FileAudio className="w-3.5 h-3.5 text-primary shrink-0" />
                      {f.name}
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">New</Badge>
                    </span>
                    <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => removeStaged(i)} data-testid={`button-remove-staged-${i}`}>
                      <X className="w-3 h-3" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
            {existingRecordings.length === 0 && stagedFiles.length === 0 && (
              <p className="text-xs text-muted-foreground">No recordings attached. Click "Attach MP3" to add call recordings.</p>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose} data-testid="button-cancel-booking">Cancel</Button>
            <Button type="submit" disabled={saveMutation.isPending || uploading || !form.facilityName.trim() || !form.walkthroughDate || !form.appSetterName.trim()} data-testid="button-save-booking">
              {uploading ? "Uploading recordings..." : saveMutation.isPending ? "Saving..." : isEdit ? "Update Booking" : "Book Meeting"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type MyPermissions = { isAdmin: boolean; access: Record<string, Record<string, string>> };

function BookingDetailDialog({ bookingId, isAdmin, onClose, onEdit, onDelete }: {
  bookingId: number;
  isAdmin: boolean;
  onClose: () => void;
  onEdit: (b: SalesBooking) => void;
  onDelete: (b: SalesBooking) => void;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [feedbackText, setFeedbackText] = useState("");
  const [showNotHeldDialog, setShowNotHeldDialog] = useState(false);
  const [outcomeNotes, setOutcomeNotes] = useState("");

  const { data: booking, isLoading } = useQuery<BookingWithRecordings>({
    queryKey: ["/api/sales/bookings", bookingId],
  });

  const { data: myPerms } = useQuery<MyPermissions>({ queryKey: ["/api/my-permissions"] });
  const canManageAll = useMemo(() => {
    if (!myPerms) return false;
    if (myPerms.isAdmin) return true;
    const salesAccess = myPerms.access?.["SALES"] || {};
    return salesAccess["manage_all_bookings"] === "EDIT";
  }, [myPerms]);

  const isLeader = isAdmin || !!user?.isAppointmentSetterLeader;
  const isMyBooking = booking?.createdById === user?.id;

  const { data: feedbackList, isLoading: feedbackLoading } = useQuery<FeedbackWithUser[]>({
    queryKey: ["/api/setter-feedback/by-target", "booking", bookingId],
    enabled: !!bookingId,
  });

  const sendFeedbackMutation = useMutation({
    mutationFn: async (text: string) => {
      await apiRequest("POST", "/api/setter-feedback", {
        targetType: "booking",
        targetId: bookingId,
        toUserId: booking?.createdById,
        feedback: text,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/setter-feedback/by-target", "booking", bookingId] });
      setFeedbackText("");
      toast({ title: "Feedback sent" });
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const markReadMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("PATCH", `/api/setter-feedback/${id}/read`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/setter-feedback/by-target", "booking", bookingId] });
    },
  });

  const outcomeMutation = useMutation({
    mutationFn: async ({ outcome, notes }: { outcome: string; notes?: string }) => {
      await apiRequest("PATCH", `/api/sales/bookings/${bookingId}/outcome`, { outcome, notes });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/bookings", bookingId] });
      queryClient.invalidateQueries({ queryKey: ["/api/sales/bookings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sales/bookings/not-held"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      toast({ title: "Meeting outcome recorded" });
      setShowNotHeldDialog(false);
      setOutcomeNotes("");
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/sales/bookings/${bookingId}/recordings`, {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!res.ok) throw new Error("Upload failed");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/bookings", bookingId] });
      toast({ title: "Recording uploaded" });
    },
    onError: () => toast({ title: "Upload failed", variant: "destructive" }),
  });

  const deleteRecMutation = useMutation({
    mutationFn: async (recId: number) => {
      await apiRequest("DELETE", `/api/sales/bookings/${bookingId}/recordings/${recId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/bookings", bookingId] });
      toast({ title: "Recording deleted" });
    },
  });

  const handleFileUpload = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "audio/*,.mp3,.m4a,.wav";
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) uploadMutation.mutate(file);
    };
    input.click();
  };

  return (
    <>
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        {isLoading || !booking ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-primary" />
                  {booking.facilityName}
                </span>
                <div className="flex items-center gap-1">
                  {(isAdmin || isMyBooking || canManageAll) && (
                  <Button variant="ghost" size="sm" onClick={() => onEdit(booking)} data-testid="button-edit-booking-detail">
                    <Pencil className="w-4 h-4" />
                  </Button>
                  )}
                  {(isAdmin || isMyBooking || canManageAll) && (
                    <Button variant="ghost" size="sm" onClick={() => onDelete(booking)} data-testid="button-delete-booking-detail">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <InfoRow icon={User} label="App Setter" value={booking.appSetterName} testId="text-detail-setter" />
                <InfoRow icon={Calendar} label="Walkthrough Date" value={booking.walkthroughDate} testId="text-detail-date" />
                {booking.walkthroughTime && <InfoRow icon={Clock} label="Time" value={formatTimeLocal(booking.walkthroughTime, (booking as any).walkthroughTimezone, booking.walkthroughDate)} testId="text-detail-time" />}
                {booking.facilityType && <InfoRow icon={Building2} label="Facility Type" value={booking.facilityType} testId="text-detail-type" />}
                {booking.facilityPhone && <InfoRow icon={Phone} label="Phone" value={booking.facilityPhone} testId="text-detail-phone" />}
                {booking.facilityEmail && <InfoRow icon={Mail} label="Email" value={booking.facilityEmail} testId="text-detail-email" />}
                {booking.pocName && <InfoRow icon={User} label="POC Name" value={booking.pocName} testId="text-detail-poc" />}
                {booking.pocPosition && <InfoRow icon={User} label="POC Position" value={booking.pocPosition} testId="text-detail-poc-pos" />}
              </div>

              {booking.facilityAddress && (
                <div className="flex items-start gap-2 text-sm">
                  <MapPin className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-muted-foreground">Address</p>
                    <p data-testid="text-detail-address">{booking.facilityAddress}</p>
                  </div>
                </div>
              )}

              {booking.reasonForBooking && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Reason for Booking</p>
                  <p className="text-sm bg-muted/30 p-2 rounded" data-testid="text-detail-reason">{booking.reasonForBooking}</p>
                </div>
              )}

              {booking.notes && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Notes</p>
                  <p className="text-sm bg-muted/30 p-2 rounded" data-testid="text-detail-notes">{booking.notes}</p>
                </div>
              )}

              <div className="border-t pt-4" data-testid="section-meeting-outcome">
                <h3 className="text-sm font-semibold flex items-center gap-2 mb-3">
                  {booking.meetingOutcome === "held" ? (
                    <CheckCircle2 className="w-4 h-4 text-green-500" />
                  ) : booking.meetingOutcome === "not_held" ? (
                    <XCircle className="w-4 h-4 text-red-500" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-500" />
                  )}
                  Meeting Outcome
                </h3>

                {booking.meetingOutcome === "held" && (
                  <div className="bg-green-500/10 border border-green-500/20 rounded p-3 text-sm" data-testid="text-outcome-held">
                    <p className="font-medium text-green-500 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" /> Meeting Held
                    </p>
                    {booking.outcomeMarkedAt && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Marked on {new Date(booking.outcomeMarkedAt).toLocaleString()}
                      </p>
                    )}
                  </div>
                )}

                {booking.meetingOutcome === "not_held" && (
                  <div className="bg-red-500/10 border border-red-500/20 rounded p-3 text-sm" data-testid="text-outcome-not-held">
                    <p className="font-medium text-red-500 flex items-center gap-1.5">
                      <XCircle className="w-4 h-4" /> Meeting Did Not Hold
                    </p>
                    {booking.outcomeNotes && (
                      <p className="text-muted-foreground mt-1.5">{booking.outcomeNotes}</p>
                    )}
                    {booking.outcomeMarkedAt && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Marked on {new Date(booking.outcomeMarkedAt).toLocaleString()}
                      </p>
                    )}
                  </div>
                )}

                {!booking.meetingOutcome && (isAdmin || isLeader || isMyBooking || canManageAll) && (
                  <div className="flex items-center gap-2" data-testid="section-mark-outcome">
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-green-600 text-green-600 hover:bg-green-600 hover:text-white"
                      onClick={() => outcomeMutation.mutate({ outcome: "held" })}
                      disabled={outcomeMutation.isPending}
                      data-testid="button-mark-held"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> Mark as Held
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-red-600 text-red-600 hover:bg-red-600 hover:text-white"
                      onClick={() => setShowNotHeldDialog(true)}
                      disabled={outcomeMutation.isPending}
                      data-testid="button-mark-not-held"
                    >
                      <XCircle className="w-3.5 h-3.5 mr-1.5" /> Mark as Not Held
                    </Button>
                  </div>
                )}

                {!booking.meetingOutcome && !(isAdmin || isLeader || isMyBooking || canManageAll) && (
                  <p className="text-sm text-muted-foreground">No outcome recorded yet</p>
                )}
              </div>

              <div className="border-t pt-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <FileAudio className="w-4 h-4 text-primary" />
                    Call Recordings
                  </h3>
                  <Button size="sm" variant="outline" onClick={handleFileUpload} disabled={uploadMutation.isPending} data-testid="button-upload-recording">
                    <Upload className="w-3 h-3 mr-1" />
                    {uploadMutation.isPending ? "Uploading..." : "Upload MP3"}
                  </Button>
                </div>

                {(!booking.recordings || booking.recordings.length === 0) ? (
                  <p className="text-sm text-muted-foreground py-2">No recordings attached yet</p>
                ) : (
                  <div className="space-y-2">
                    {booking.recordings.map(rec => (
                      <div key={rec.id} className="space-y-1 p-2 bg-muted/30 rounded" data-testid={`recording-${rec.id}`}>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 min-w-0">
                            <FileAudio className="w-4 h-4 text-primary shrink-0" />
                            <span className="text-sm truncate">{rec.originalName}</span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <a href={`/api/sales/bookings/${bookingId}/recordings/${rec.id}/download`} download={rec.originalName}>
                              <Button variant="ghost" size="sm" data-testid={`button-download-recording-${rec.id}`}>
                                <Download className="w-3 h-3" />
                              </Button>
                            </a>
                            <Button variant="ghost" size="sm" onClick={() => deleteRecMutation.mutate(rec.id)} data-testid={`button-delete-recording-${rec.id}`}>
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </div>
                        </div>
                        <audio
                          controls
                          preload="metadata"
                          className="w-full h-8"
                          src={`/api/sales/bookings/${bookingId}/recordings/${rec.id}/download`}
                          data-testid={`audio-recording-${rec.id}`}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border-t pt-4" data-testid="section-booking-feedback">
                <h3 className="text-sm font-semibold flex items-center gap-2 mb-3">
                  <MessageSquare className="w-4 h-4 text-primary" />
                  Feedback
                  {feedbackList && feedbackList.length > 0 && (
                    <Badge variant="secondary" data-testid="badge-feedback-count">{feedbackList.length}</Badge>
                  )}
                </h3>

                {feedbackLoading ? (
                  <Skeleton className="h-16 w-full" />
                ) : feedbackList && feedbackList.length > 0 ? (
                  <div className="space-y-2 mb-3">
                    {feedbackList.map(fb => {
                      const isUnread = isMyBooking && !fb.readAt;
                      return (
                        <div
                          key={fb.id}
                          className={`p-2.5 rounded text-sm ${isUnread ? "bg-primary/10 border border-primary/20" : "bg-muted/30"}`}
                          onClick={() => { if (isUnread) markReadMutation.mutate(fb.id); }}
                          data-testid={`feedback-item-${fb.id}`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                            <span className="font-medium text-xs" data-testid={`text-feedback-from-${fb.id}`}>
                              {fb.fromUserName}
                            </span>
                            <div className="flex items-center gap-2 flex-wrap">
                              {isUnread && (
                                <Badge variant="default" className="text-[10px]" data-testid={`badge-unread-${fb.id}`}>New</Badge>
                              )}
                              <span className="text-xs text-muted-foreground" data-testid={`text-feedback-time-${fb.id}`}>
                                {fb.createdAt ? new Date(fb.createdAt).toLocaleString() : ""}
                              </span>
                            </div>
                          </div>
                          <p data-testid={`text-feedback-message-${fb.id}`}>{fb.feedback}</p>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground mb-3">No feedback yet</p>
                )}

                {isLeader && (
                  <div className="flex items-start gap-2">
                    <Textarea
                      value={feedbackText}
                      onChange={e => setFeedbackText(e.target.value)}
                      placeholder="Write feedback for this booking..."
                      rows={2}
                      className="flex-1"
                      data-testid="input-booking-feedback"
                    />
                    <Button
                      size="sm"
                      disabled={!feedbackText.trim() || sendFeedbackMutation.isPending}
                      onClick={() => sendFeedbackMutation.mutate(feedbackText)}
                      data-testid="button-send-booking-feedback"
                    >
                      <Send className="w-3.5 h-3.5 mr-1" />
                      {sendFeedbackMutation.isPending ? "Sending..." : "Send"}
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>

    <Dialog open={showNotHeldDialog} onOpenChange={() => { setShowNotHeldDialog(false); setOutcomeNotes(""); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle data-testid="text-not-held-title">Meeting Did Not Hold</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Optionally provide a reason why this meeting did not take place.</p>
          <Textarea
            placeholder="Reason (optional)..."
            value={outcomeNotes}
            onChange={e => setOutcomeNotes(e.target.value)}
            rows={3}
            data-testid="input-outcome-notes"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setShowNotHeldDialog(false); setOutcomeNotes(""); }} data-testid="button-cancel-outcome">Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => outcomeMutation.mutate({ outcome: "not_held", notes: outcomeNotes || undefined })}
              disabled={outcomeMutation.isPending}
              data-testid="button-confirm-not-held"
            >
              {outcomeMutation.isPending ? "Saving..." : "Mark as Not Held"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}

function InfoRow({ icon: Icon, label, value, testId }: { icon: any; label: string; value: string; testId: string }) {
  return (
    <div className="flex items-start gap-2 text-sm">
      <Icon className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p data-testid={testId}>{value}</p>
      </div>
    </div>
  );
}
