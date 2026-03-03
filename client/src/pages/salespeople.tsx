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
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useToast } from "@/hooks/use-toast";
import {
  Users, Plus, Pencil, Trash2, Phone, Mail, MapPin, DollarSign, User, XCircle, CalendarCheck, Briefcase,
  PhoneIncoming, PhoneOutgoing, Clock, ChevronDown, ChevronRight, Sparkles, Loader2, PhoneCall, Mic, RefreshCw
} from "lucide-react";
import { PageError } from "@/components/page-error";
import type { SalespersonProfile, SalesAppointmentMember, RingcentralCallLog } from "@shared/schema";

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
  const [selectedSetter, setSelectedSetter] = useState<SalesAppointmentMember | null>(null);

  const { data: profiles = [], isLoading: profilesLoading, isError: profilesIsError, error: profilesError, refetch: refetchProfiles } = useQuery<SalespersonProfile[]>({
    queryKey: ["/api/sales/profiles"],
  });

  const { data: setters = [], isLoading: settersLoading, isError: settersIsError, error: settersError, refetch: refetchSetters } = useQuery<SalesAppointmentMember[]>({
    queryKey: ["/api/sales/appointment/members"],
  });

  const syncCallsMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/ringcentral/sync-calls", { daysBack: 14 });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales/appointment/members"] });
      toast({ title: "Calls synced from RingCentral" });
    },
    onError: (err: any) => {
      toast({ title: "Sync failed", description: err.message, variant: "destructive" });
    },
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
  const anyIsError = profilesIsError || settersIsError;
  const anyError = profilesError || settersError;

  if (anyIsError) {
    return <PageError message={(anyError as Error)?.message} onRetry={() => { refetchProfiles(); refetchSetters(); }} />;
  }

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-8">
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
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarCheck className="w-5 h-5 text-primary" />
                <h2 className="text-lg font-semibold" data-testid="text-setters-section">Appointment Setters</h2>
                <Badge variant="secondary" data-testid="badge-setter-count">{activeSetters.length}</Badge>
              </div>
              {isAdmin && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => syncCallsMutation.mutate()}
                  disabled={syncCallsMutation.isPending}
                  data-testid="button-sync-calls"
                >
                  {syncCallsMutation.isPending ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                  )}
                  Sync Calls
                </Button>
              )}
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
                  <Card
                    key={setter.id}
                    className="cursor-pointer hover:border-primary/50 transition-colors"
                    onClick={() => setSelectedSetter(setter)}
                    data-testid={`card-setter-${setter.id}`}
                  >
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
                        <div className="flex items-center gap-1">
                          <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); setSelectedSetter(setter); }} data-testid={`button-view-setter-${setter.id}`}>
                            <Mic className="w-4 h-4" />
                          </Button>
                          {isAdmin && (
                            <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); setDeleteSetterTarget(setter); }} data-testid={`button-delete-setter-${setter.id}`}>
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          )}
                        </div>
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
                      <div className="flex items-center gap-2 text-xs text-primary pt-1">
                        <PhoneCall className="w-3 h-3" />
                        <span>Click to view call recordings</span>
                      </div>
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

      {selectedSetter && (
        <SetterCallsDialog
          setter={selectedSetter}
          open={!!selectedSetter}
          onOpenChange={(open) => { if (!open) setSelectedSetter(null); }}
        />
      )}
    </div>
  );
}

function SetterCallsDialog({ setter, open, onOpenChange }: {
  setter: SalesAppointmentMember;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [expandedCall, setExpandedCall] = useState<number | null>(null);

  const { data: calls = [], isLoading } = useQuery<RingcentralCallLog[]>({
    queryKey: ["/api/sales/appointment/members", setter.id, "calls"],
    enabled: open,
    refetchInterval: (query) => {
      const data = query.state.data as RingcentralCallLog[] | undefined;
      if (data?.some(c => c.aiProcessing)) return 3000;
      return false;
    },
  });

  const formatDate = (d: string | Date | null) => {
    if (!d) return "Unknown";
    const date = new Date(d);
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  const formatTime = (d: string | Date | null) => {
    if (!d) return "";
    const date = new Date(d);
    return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  };

  const formatDuration = (secs: number | null) => {
    if (!secs) return "0s";
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col" data-testid="dialog-setter-calls">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-500/10 flex items-center justify-center shrink-0">
              <CalendarCheck className="w-5 h-5 text-blue-500" />
            </div>
            <div>
              <div data-testid="text-setter-dialog-name">{setter.name}</div>
              <div className="text-sm font-normal text-muted-foreground flex items-center gap-3 mt-0.5">
                {setter.phone && <span className="flex items-center gap-1"><Phone className="w-3 h-3" />{setter.phone}</span>}
                {setter.position && <span>{setter.position}</span>}
              </div>
            </div>
          </DialogTitle>
        </DialogHeader>

        <div className="flex items-center gap-2 mb-2">
          <Mic className="w-4 h-4 text-primary" />
          <h3 className="font-semibold text-sm">Call Recordings</h3>
          <Badge variant="secondary" data-testid="badge-call-count">{calls.length}</Badge>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 min-h-0">
          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : calls.length === 0 ? (
            <div className="py-12 text-center">
              <PhoneCall className="w-10 h-10 mx-auto text-muted-foreground mb-3" />
              <p className="text-muted-foreground">No call recordings found</p>
              <p className="text-xs text-muted-foreground mt-1">Calls will appear here after syncing with RingCentral</p>
            </div>
          ) : (
            calls.map(call => (
              <Collapsible
                key={call.id}
                open={expandedCall === call.id}
                onOpenChange={(open) => setExpandedCall(open ? call.id : null)}
              >
                <div className="border rounded-lg" data-testid={`card-call-${call.id}`}>
                  <CollapsibleTrigger className="w-full p-3 flex items-center gap-3 hover:bg-muted/50 transition-colors" data-testid={`trigger-call-${call.id}`}>
                    <div className="shrink-0">
                      {call.direction === "Inbound" ? (
                        <PhoneIncoming className="w-4 h-4 text-green-500" />
                      ) : (
                        <PhoneOutgoing className="w-4 h-4 text-blue-500" />
                      )}
                    </div>
                    <div className="flex-1 text-left min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium" data-testid={`text-call-number-${call.id}`}>
                          {call.direction === "Inbound" ? call.fromNumber : call.toNumber}
                        </span>
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                          {call.direction}
                        </Badge>
                        {call.result && (
                          <Badge
                            variant="outline"
                            className={`text-[10px] px-1.5 py-0 ${call.result === "Accepted" ? "border-green-500/40 text-green-500" : call.result === "Missed" ? "border-red-500/40 text-red-500" : ""}`}
                          >
                            {call.result}
                          </Badge>
                        )}
                        {call.aiProcessing && (
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 gap-1">
                            <Loader2 className="w-2.5 h-2.5 animate-spin" />
                            Transcribing...
                          </Badge>
                        )}
                        {call.aiNotes && !call.aiProcessing && (
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 gap-1 bg-purple-500/10 text-purple-500 border-purple-500/30">
                            <Sparkles className="w-2.5 h-2.5" />
                            AI Notes
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
                        <span data-testid={`text-call-date-${call.id}`}>{formatDate(call.startTime)}</span>
                        <span>{formatTime(call.startTime)}</span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatDuration(call.duration)}
                        </span>
                      </div>
                    </div>
                    {expandedCall === call.id ? (
                      <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                    )}
                  </CollapsibleTrigger>

                  <CollapsibleContent>
                    <div className="px-3 pb-3 space-y-3 border-t pt-3">
                      {call.recordingUrl && (
                        <div>
                          <Label className="text-xs text-muted-foreground mb-1 block">Recording</Label>
                          <audio controls preload="metadata" className="w-full h-8" data-testid={`audio-call-${call.id}`}>
                            <source src={`/api/ringcentral/recordings/${call.id}/audio`} />
                          </audio>
                        </div>
                      )}

                      {call.aiProcessing && (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>AI is transcribing and analyzing this call...</span>
                        </div>
                      )}

                      {call.transcription && !call.aiProcessing && (
                        <div>
                          <Label className="text-xs text-muted-foreground mb-1 block">Transcription</Label>
                          <div className="text-xs bg-muted/50 rounded p-2 max-h-32 overflow-y-auto whitespace-pre-wrap" data-testid={`text-transcription-${call.id}`}>
                            {call.transcription}
                          </div>
                        </div>
                      )}

                      {call.aiNotes && !call.aiProcessing && (
                        <div>
                          <Label className="text-xs text-muted-foreground mb-1 flex items-center gap-1">
                            <Sparkles className="w-3 h-3 text-purple-500" /> Key Points
                          </Label>
                          <div className="text-xs bg-purple-500/5 border border-purple-500/20 rounded p-2 whitespace-pre-wrap" data-testid={`text-ai-notes-${call.id}`}>
                            {call.aiNotes}
                          </div>
                        </div>
                      )}

                      {call.aiNextSteps && !call.aiProcessing && (
                        <div>
                          <Label className="text-xs text-muted-foreground mb-1 flex items-center gap-1">
                            <Sparkles className="w-3 h-3 text-purple-500" /> Next Steps
                          </Label>
                          <div className="text-xs bg-purple-500/5 border border-purple-500/20 rounded p-2 whitespace-pre-wrap" data-testid={`text-ai-next-steps-${call.id}`}>
                            {call.aiNextSteps}
                          </div>
                        </div>
                      )}

                      {!call.recordingUrl && !call.transcription && !call.aiProcessing && (
                        <p className="text-xs text-muted-foreground py-1">No recording available for this call</p>
                      )}
                    </div>
                  </CollapsibleContent>
                </div>
              </Collapsible>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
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
