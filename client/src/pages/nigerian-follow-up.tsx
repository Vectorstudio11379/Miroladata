import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  PhoneCall, Plus, Pencil, Trash2, Upload, FileAudio, X,
  Sparkles, Loader2, Check, Clock, MessageSquare, Eye, Headphones,
  BarChart3, Send, ArrowUpDown,
} from "lucide-react";
import { PageError } from "@/components/page-error";
import type { NigerianFollowUpCall, NigerianFollowUpRecording, LeaderCallReview } from "@shared/schema";

type EnrichedCall = NigerianFollowUpCall & {
  createdByName: string;
  recordings?: NigerianFollowUpRecording[];
};

type EnrichedReview = LeaderCallReview & {
  leaderName: string;
};

type FollowUpStats = {
  totalCalls: number;
  callsThisWeek: number;
  callsThisMonth: number;
  pendingFollowUps: number;
  outcomeBreakdown: Record<string, number>;
};

type LeaderStats = {
  callsReviewed: { today: number; thisWeek: number; allTime: number };
  listenHours: { today: number; thisWeek: number; thisMonth: number };
  feedbackGiven: { today: number; thisWeek: number; allTime: number };
  totalSetterCallingHours: number;
  recentReviews: Array<EnrichedReview & { contactName: string; setterName: string }>;
};

const OUTCOME_OPTIONS = [
  { value: "callback", label: "Callback" },
  { value: "interested", label: "Interested" },
  { value: "not_interested", label: "Not Interested" },
  { value: "voicemail", label: "Voicemail" },
  { value: "no_answer", label: "No Answer" },
  { value: "scheduled", label: "Meeting Scheduled" },
  { value: "completed", label: "Completed" },
  { value: "other", label: "Other" },
];

const OUTCOME_COLORS: Record<string, string> = {
  callback: "bg-blue-500",
  interested: "bg-green-500",
  not_interested: "bg-red-500",
  voicemail: "bg-yellow-500",
  no_answer: "bg-gray-500",
  scheduled: "bg-purple-500",
  completed: "bg-emerald-500",
  other: "bg-gray-400",
};

function formatDuration(seconds: number | null | undefined): string {
  if (!seconds) return "-";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export default function NigerianFollowUpPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.role === "admin";
  const isLeader = user?.isAppointmentSetterLeader || isAdmin;
  const [showForm, setShowForm] = useState(false);
  const [editTarget, setEditTarget] = useState<EnrichedCall | null>(null);
  const [detailCall, setDetailCall] = useState<EnrichedCall | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EnrichedCall | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

  const { data: stats, isLoading: statsLoading, isError: statsIsError, error: statsError, refetch: refetchStats } = useQuery<FollowUpStats>({
    queryKey: ["/api/nigerian-follow-ups/stats"],
  });

  const { data: calls, isLoading: callsLoading, isError: callsIsError, error: callsError, refetch: refetchCalls } = useQuery<EnrichedCall[]>({
    queryKey: ["/api/nigerian-follow-ups"],
  });

  const sortedCalls = useMemo(() => {
    if (!calls) return [];
    return [...calls].sort((a, b) => {
      const cmp = new Date(a.callDate || 0).getTime() - new Date(b.callDate || 0).getTime();
      return sortDirection === "asc" ? cmp : -cmp;
    });
  }, [calls, sortDirection]);

  const { data: leaderStats, isLoading: leaderStatsLoading } = useQuery<LeaderStats>({
    queryKey: ["/api/nigerian-follow-ups/leader-stats"],
    enabled: !!isLeader,
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/nigerian-follow-ups/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-follow-ups"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-follow-ups/stats"] });
      toast({ title: "Call deleted" });
      setDeleteTarget(null);
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const anyIsError = statsIsError || callsIsError;
  const anyError = statsError || callsError;

  if (anyIsError) {
    return <PageError message={(anyError as Error)?.message} onRetry={() => { refetchStats(); refetchCalls(); }} />;
  }

  const openAdd = () => {
    setEditTarget(null);
    setShowForm(true);
  };

  const openEdit = (call: EnrichedCall) => {
    setEditTarget(call);
    setDetailCall(null);
    setShowForm(true);
  };

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <PhoneCall className="w-6 h-6 text-emerald-500" />
          <h1 className="text-2xl font-bold" data-testid="text-ng-followup-title">NG Follow-Up Log</h1>
        </div>
        <div className="flex items-center gap-2">
          <ArrowUpDown className="w-4 h-4 text-muted-foreground" />
          <Select value={sortDirection} onValueChange={(v) => setSortDirection(v as "asc" | "desc")}>
            <SelectTrigger className="w-[160px]" data-testid="select-sort-direction">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="asc">Oldest First</SelectItem>
              <SelectItem value="desc">Newest First</SelectItem>
            </SelectContent>
          </Select>
          <Button className="bg-emerald-600 hover:bg-emerald-700 text-white" onClick={openAdd} data-testid="button-add-ng-call">
            <Plus className="w-4 h-4 mr-2" />
            Log Call
          </Button>
        </div>
      </div>

      {isLeader ? (
        <Tabs defaultValue="follow-up-log">
          <TabsList data-testid="tabs-ng-follow-up">
            <TabsTrigger value="follow-up-log" data-testid="tab-follow-up-log">Follow-Up Log</TabsTrigger>
            <TabsTrigger value="leader-review" data-testid="tab-leader-review">Leader Review</TabsTrigger>
          </TabsList>

          <TabsContent value="follow-up-log" className="space-y-6 mt-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {statsLoading ? (
                [1, 2, 3, 4].map(i => <Skeleton key={i} className="h-24" />)
              ) : (
                <>
                  <Card data-testid="stat-ng-total-calls">
                    <CardContent className="pt-4 pb-4">
                      <p className="text-sm text-muted-foreground">Total Calls</p>
                      <p className="text-2xl font-bold">{stats?.totalCalls || 0}</p>
                    </CardContent>
                  </Card>
                  <Card data-testid="stat-ng-calls-this-week">
                    <CardContent className="pt-4 pb-4">
                      <p className="text-sm text-muted-foreground">This Week</p>
                      <p className="text-2xl font-bold">{stats?.callsThisWeek || 0}</p>
                    </CardContent>
                  </Card>
                  <Card data-testid="stat-ng-calls-this-month">
                    <CardContent className="pt-4 pb-4">
                      <p className="text-sm text-muted-foreground">This Month</p>
                      <p className="text-2xl font-bold">{stats?.callsThisMonth || 0}</p>
                    </CardContent>
                  </Card>
                  <Card data-testid="stat-ng-pending-followups">
                    <CardContent className="pt-4 pb-4">
                      <p className="text-sm text-muted-foreground">Pending Follow-Ups</p>
                      <p className="text-2xl font-bold">{stats?.pendingFollowUps || 0}</p>
                    </CardContent>
                  </Card>
                </>
              )}
            </div>

            <Card>
              <CardContent className="p-0">
                {callsLoading ? (
                  <div className="p-4 space-y-3">
                    {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
                  </div>
                ) : !sortedCalls || sortedCalls.length === 0 ? (
                  <div className="py-12 text-center">
                    <PhoneCall className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                    <h3 className="text-lg font-medium mb-2">No Follow-Up Calls Yet</h3>
                    <p className="text-muted-foreground mb-4">Start logging your follow-up calls to keep track of your outreach.</p>
                    <Button className="bg-emerald-600 hover:bg-emerald-700 text-white" onClick={openAdd} data-testid="button-empty-add-ng-call">
                      <Plus className="w-4 h-4 mr-2" /> Log Call
                    </Button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table data-testid="table-ng-follow-up-calls">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date</TableHead>
                          {(isAdmin || isLeader) && <TableHead>Setter</TableHead>}
                          <TableHead>Contact Name</TableHead>
                          <TableHead>Phone</TableHead>
                          <TableHead>Spoke To</TableHead>
                          <TableHead>Duration</TableHead>
                          <TableHead>Outcome</TableHead>
                          <TableHead>Follow-Up</TableHead>
                          <TableHead>Lead Source</TableHead>
                          <TableHead className="w-[80px]">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {sortedCalls.map(call => (
                          <TableRow
                            key={call.id}
                            className="cursor-pointer"
                            onClick={() => setDetailCall(call)}
                            data-testid={`row-ng-call-${call.id}`}
                          >
                            <TableCell data-testid={`text-ng-call-date-${call.id}`}>{call.callDate}</TableCell>
                            {(isAdmin || isLeader) && <TableCell className="text-sm">{call.createdByName}</TableCell>}
                            <TableCell data-testid={`text-ng-contact-${call.id}`}>{call.contactName}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">{call.contactPhone || "-"}</TableCell>
                            <TableCell>{call.spokeTo || "-"}</TableCell>
                            <TableCell className="text-sm">
                              {call.callDurationSeconds ? (
                                <span className="flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-muted-foreground" />
                                  {formatDuration(call.callDurationSeconds)}
                                </span>
                              ) : "-"}
                            </TableCell>
                            <TableCell>
                              {call.callOutcome ? (
                                <Badge className={`${OUTCOME_COLORS[call.callOutcome] || "bg-gray-400"} text-white`} data-testid={`badge-ng-outcome-${call.id}`}>
                                  {OUTCOME_OPTIONS.find(o => o.value === call.callOutcome)?.label || call.callOutcome}
                                </Badge>
                              ) : "-"}
                            </TableCell>
                            <TableCell>
                              {call.followUpNeeded ? (
                                <Badge variant="destructive" data-testid={`badge-ng-followup-${call.id}`}>
                                  {call.nextFollowUpDate || "Needed"}
                                </Badge>
                              ) : "-"}
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">{call.leadSource || "-"}</TableCell>
                            <TableCell>
                              <div className="flex items-center gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={e => { e.stopPropagation(); openEdit(call); }}
                                  data-testid={`button-edit-ng-call-${call.id}`}
                                >
                                  <Pencil className="w-4 h-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={e => { e.stopPropagation(); setDeleteTarget(call); }}
                                  data-testid={`button-delete-ng-call-${call.id}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="leader-review" className="mt-4">
            <LeaderReviewDashboard stats={leaderStats} isLoading={leaderStatsLoading} />
          </TabsContent>
        </Tabs>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {statsLoading ? (
              [1, 2, 3, 4].map(i => <Skeleton key={i} className="h-24" />)
            ) : (
              <>
                <Card data-testid="stat-ng-total-calls">
                  <CardContent className="pt-4 pb-4">
                    <p className="text-sm text-muted-foreground">Total Calls</p>
                    <p className="text-2xl font-bold">{stats?.totalCalls || 0}</p>
                  </CardContent>
                </Card>
                <Card data-testid="stat-ng-calls-this-week">
                  <CardContent className="pt-4 pb-4">
                    <p className="text-sm text-muted-foreground">This Week</p>
                    <p className="text-2xl font-bold">{stats?.callsThisWeek || 0}</p>
                  </CardContent>
                </Card>
                <Card data-testid="stat-ng-calls-this-month">
                  <CardContent className="pt-4 pb-4">
                    <p className="text-sm text-muted-foreground">This Month</p>
                    <p className="text-2xl font-bold">{stats?.callsThisMonth || 0}</p>
                  </CardContent>
                </Card>
                <Card data-testid="stat-ng-pending-followups">
                  <CardContent className="pt-4 pb-4">
                    <p className="text-sm text-muted-foreground">Pending Follow-Ups</p>
                    <p className="text-2xl font-bold">{stats?.pendingFollowUps || 0}</p>
                  </CardContent>
                </Card>
              </>
            )}
          </div>

          <Card>
            <CardContent className="p-0">
              {callsLoading ? (
                <div className="p-4 space-y-3">
                  {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
                </div>
              ) : !sortedCalls || sortedCalls.length === 0 ? (
                <div className="py-12 text-center">
                  <PhoneCall className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                  <h3 className="text-lg font-medium mb-2">No Follow-Up Calls Yet</h3>
                  <p className="text-muted-foreground mb-4">Start logging your follow-up calls to keep track of your outreach.</p>
                  <Button className="bg-emerald-600 hover:bg-emerald-700 text-white" onClick={openAdd} data-testid="button-empty-add-ng-call">
                    <Plus className="w-4 h-4 mr-2" /> Log Call
                  </Button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table data-testid="table-ng-follow-up-calls">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Contact Name</TableHead>
                        <TableHead>Phone</TableHead>
                        <TableHead>Spoke To</TableHead>
                        <TableHead>Duration</TableHead>
                        <TableHead>Outcome</TableHead>
                        <TableHead>Follow-Up</TableHead>
                        <TableHead>Lead Source</TableHead>
                        <TableHead className="w-[80px]">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedCalls.map(call => (
                        <TableRow
                          key={call.id}
                          className="cursor-pointer"
                          onClick={() => setDetailCall(call)}
                          data-testid={`row-ng-call-${call.id}`}
                        >
                          <TableCell data-testid={`text-ng-call-date-${call.id}`}>{call.callDate}</TableCell>
                          <TableCell data-testid={`text-ng-contact-${call.id}`}>{call.contactName}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">{call.contactPhone || "-"}</TableCell>
                          <TableCell>{call.spokeTo || "-"}</TableCell>
                          <TableCell className="text-sm">
                            {call.callDurationSeconds ? (
                              <span className="flex items-center gap-1">
                                <Clock className="w-3 h-3 text-muted-foreground" />
                                {formatDuration(call.callDurationSeconds)}
                              </span>
                            ) : "-"}
                          </TableCell>
                          <TableCell>
                            {call.callOutcome ? (
                              <Badge className={`${OUTCOME_COLORS[call.callOutcome] || "bg-gray-400"} text-white`} data-testid={`badge-ng-outcome-${call.id}`}>
                                {OUTCOME_OPTIONS.find(o => o.value === call.callOutcome)?.label || call.callOutcome}
                              </Badge>
                            ) : "-"}
                          </TableCell>
                          <TableCell>
                            {call.followUpNeeded ? (
                              <Badge variant="destructive" data-testid={`badge-ng-followup-${call.id}`}>
                                {call.nextFollowUpDate || "Needed"}
                              </Badge>
                            ) : "-"}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">{call.leadSource || "-"}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={e => { e.stopPropagation(); openEdit(call); }}
                                data-testid={`button-edit-ng-call-${call.id}`}
                              >
                                <Pencil className="w-4 h-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={e => { e.stopPropagation(); setDeleteTarget(call); }}
                                data-testid={`button-delete-ng-call-${call.id}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {showForm && (
        <NGCallFormDialog
          call={editTarget}
          onClose={() => { setShowForm(false); setEditTarget(null); }}
        />
      )}

      {detailCall && (
        <NGCallDetailDialog
          call={detailCall}
          onClose={() => setDetailCall(null)}
          onEdit={() => openEdit(detailCall)}
          isLeader={!!isLeader}
        />
      )}

      <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Call?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this follow-up call and all attached recordings.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete-ng-call">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
              data-testid="button-confirm-delete-ng-call"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function LeaderReviewDashboard({ stats, isLoading }: { stats: LeaderStats | undefined; isLoading: boolean }) {
  if (isLoading) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-emerald-500" />
            Leader Review Stats
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-20" />)}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!stats) return null;

  return (
    <Card data-testid="card-leader-review-stats">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-emerald-500" />
          Leader Review Stats
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-muted/50 rounded-lg p-3" data-testid="stat-calls-reviewed">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
              <Eye className="w-3 h-3" /> Calls Reviewed
            </div>
            <p className="text-xl font-bold">{stats.callsReviewed.allTime}</p>
            <p className="text-xs text-muted-foreground">
              Today: {stats.callsReviewed.today} | Week: {stats.callsReviewed.thisWeek}
            </p>
          </div>
          <div className="bg-muted/50 rounded-lg p-3" data-testid="stat-listen-hours">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
              <Headphones className="w-3 h-3" /> Listening Hours
            </div>
            <p className="text-xl font-bold">{stats.listenHours.thisMonth}h</p>
            <p className="text-xs text-muted-foreground">
              Today: {stats.listenHours.today}h | Week: {stats.listenHours.thisWeek}h
            </p>
          </div>
          <div className="bg-muted/50 rounded-lg p-3" data-testid="stat-feedback-given">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
              <MessageSquare className="w-3 h-3" /> Feedback Given
            </div>
            <p className="text-xl font-bold">{stats.feedbackGiven.allTime}</p>
            <p className="text-xs text-muted-foreground">
              Today: {stats.feedbackGiven.today} | Week: {stats.feedbackGiven.thisWeek}
            </p>
          </div>
          <div className="bg-muted/50 rounded-lg p-3" data-testid="stat-setter-calling-hours">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
              <PhoneCall className="w-3 h-3" /> Total Setter Calling
            </div>
            <p className="text-xl font-bold">{stats.totalSetterCallingHours}h</p>
            <p className="text-xs text-muted-foreground">All setters combined</p>
          </div>
        </div>

        {stats.recentReviews.length > 0 && (
          <div>
            <p className="text-xs text-muted-foreground mb-2">Recent Reviews</p>
            <div className="space-y-1.5 max-h-[200px] overflow-y-auto">
              {stats.recentReviews.slice(0, 8).map(r => (
                <div key={r.id} className="flex items-center justify-between text-sm bg-muted/30 rounded px-3 py-1.5" data-testid={`recent-review-${r.id}`}>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-medium truncate">{r.contactName}</span>
                    <span className="text-xs text-muted-foreground">by {r.setterName}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-xs text-muted-foreground">
                    {r.listenDurationSeconds > 0 && (
                      <span className="flex items-center gap-1">
                        <Headphones className="w-3 h-3" />
                        {formatDuration(r.listenDurationSeconds)}
                      </span>
                    )}
                    {r.feedback && (
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                        <MessageSquare className="w-2.5 h-2.5 mr-0.5" /> Feedback
                      </Badge>
                    )}
                    <span>{new Date(r.reviewedAt).toLocaleDateString()}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function NGCallFormDialog({ call, onClose }: {
  call: EnrichedCall | null;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const isEdit = !!call;

  const [form, setForm] = useState({
    contactName: call?.contactName || "",
    contactPhone: call?.contactPhone || "",
    spokeTo: call?.spokeTo || "",
    callDate: call?.callDate || new Date().toISOString().slice(0, 10),
    callOutcome: call?.callOutcome || "",
    callNotes: call?.callNotes || "",
    followUpNeeded: call?.followUpNeeded ?? true,
    nextFollowUpDate: call?.nextFollowUpDate || "",
    leadSource: call?.leadSource || "",
    callDurationMinutes: call?.callDurationSeconds ? String(Math.round(call.callDurationSeconds / 60)) : "",
  });

  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);

  const update = (field: string, value: string | boolean) => setForm(p => ({ ...p, [field]: value }));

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

  const uploadFilesToCall = async (callId: number) => {
    for (const file of stagedFiles) {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/nigerian-follow-ups/${callId}/recordings`, {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!res.ok) {
        const contentType = res.headers.get("content-type") || "";
        if (contentType.includes("application/json")) {
          const data = await res.json();
          throw new Error(data.message || "Upload failed");
        }
        throw new Error(`Upload failed (${res.status})`);
      }
    }
  };

  const saveMutation = useMutation({
    mutationFn: async (data: typeof form) => {
      const durationMinutes = data.callDurationMinutes ? parseInt(data.callDurationMinutes, 10) : null;
      const body = {
        contactName: data.contactName,
        contactPhone: data.contactPhone,
        spokeTo: data.spokeTo,
        callDate: data.callDate,
        callOutcome: data.callOutcome,
        callNotes: data.callNotes,
        followUpNeeded: data.followUpNeeded,
        nextFollowUpDate: data.followUpNeeded ? data.nextFollowUpDate || null : null,
        leadSource: data.leadSource,
        callDurationSeconds: durationMinutes ? durationMinutes * 60 : null,
      };
      let savedId: number;
      if (isEdit) {
        await apiRequest("PATCH", `/api/nigerian-follow-ups/${call!.id}`, body);
        savedId = call!.id;
      } else {
        const res = await apiRequest("POST", "/api/nigerian-follow-ups", body);
        const created = await res.json();
        savedId = created.id;
      }
      if (stagedFiles.length > 0) {
        setUploading(true);
        await uploadFilesToCall(savedId);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-follow-ups"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-follow-ups/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-follow-ups/leader-stats"] });
      toast({ title: isEdit ? "Call updated" : "Call logged" });
      onClose();
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.callDate || !form.contactName) return;
    saveMutation.mutate(form);
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit Call" : "Log Follow-Up Call"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Contact Name *</Label>
              <Input
                value={form.contactName}
                onChange={e => update("contactName", e.target.value)}
                required
                data-testid="input-ng-contact-name"
              />
            </div>
            <div>
              <Label>Contact Phone</Label>
              <Input
                value={form.contactPhone}
                onChange={e => update("contactPhone", e.target.value)}
                data-testid="input-ng-contact-phone"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Spoke To</Label>
              <Input
                value={form.spokeTo}
                onChange={e => update("spokeTo", e.target.value)}
                placeholder="Person actually spoken to"
                data-testid="input-ng-spoke-to"
              />
            </div>
            <div>
              <Label>Call Date *</Label>
              <Input
                type="date"
                value={form.callDate}
                onChange={e => update("callDate", e.target.value)}
                required
                data-testid="input-ng-call-date"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label>Call Outcome</Label>
              <Select value={form.callOutcome} onValueChange={v => update("callOutcome", v)}>
                <SelectTrigger data-testid="select-ng-call-outcome">
                  <SelectValue placeholder="Select outcome" />
                </SelectTrigger>
                <SelectContent>
                  {OUTCOME_OPTIONS.map(o => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Call Duration (minutes)</Label>
              <Input
                type="number"
                min="0"
                value={form.callDurationMinutes}
                onChange={e => update("callDurationMinutes", e.target.value)}
                placeholder="e.g. 15"
                data-testid="input-ng-call-duration"
              />
            </div>
            <div>
              <Label>Lead Source</Label>
              <Input
                value={form.leadSource}
                onChange={e => update("leadSource", e.target.value)}
                placeholder="Where did this lead come from?"
                data-testid="input-ng-lead-source"
              />
            </div>
          </div>

          <div>
            <Label>Notes</Label>
            <Textarea
              value={form.callNotes}
              onChange={e => update("callNotes", e.target.value)}
              rows={3}
              placeholder="Key points from the conversation..."
              data-testid="input-ng-call-notes"
            />
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="ngFollowUpNeeded"
              checked={form.followUpNeeded}
              onCheckedChange={(checked) => update("followUpNeeded", !!checked)}
              data-testid="checkbox-ng-followup-needed"
            />
            <Label htmlFor="ngFollowUpNeeded" className="cursor-pointer">Follow-up needed</Label>
          </div>

          {form.followUpNeeded && (
            <div>
              <Label>Next Follow-Up Date</Label>
              <Input
                type="date"
                value={form.nextFollowUpDate}
                onChange={e => update("nextFollowUpDate", e.target.value)}
                data-testid="input-ng-next-followup-date"
              />
            </div>
          )}

          <div className="border-t pt-4">
            <div className="flex items-center justify-between mb-2">
              <Label className="flex items-center gap-1.5">
                <FileAudio className="w-4 h-4 text-muted-foreground" />
                Call Recordings
              </Label>
              <Button type="button" variant="outline" size="sm" onClick={addFiles} data-testid="button-ng-add-recording">
                <Upload className="w-3 h-3 mr-1" /> Attach MP3
              </Button>
            </div>
            {stagedFiles.length > 0 && (
              <div className="space-y-1">
                {stagedFiles.map((f, i) => (
                  <div key={i} className="flex items-center justify-between text-sm bg-primary/5 border border-primary/20 rounded px-3 py-1.5" data-testid={`ng-staged-file-${i}`}>
                    <span className="flex items-center gap-2 truncate">
                      <FileAudio className="w-3.5 h-3.5 text-primary shrink-0" />
                      {f.name}
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">New</Badge>
                    </span>
                    <Button type="button" variant="ghost" size="icon" onClick={() => removeStaged(i)} data-testid={`button-ng-remove-staged-${i}`}>
                      <X className="w-3 h-3" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
            {stagedFiles.length === 0 && (
              <p className="text-xs text-muted-foreground">No recordings attached. Click "Attach MP3" to add call recordings.</p>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose} data-testid="button-cancel-ng-call">Cancel</Button>
            <Button
              type="submit"
              disabled={saveMutation.isPending || uploading || !form.callDate || !form.contactName}
              data-testid="button-save-ng-call"
            >
              {uploading ? "Uploading..." : saveMutation.isPending ? "Saving..." : isEdit ? "Update Call" : "Log Call"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TrackedAudioPlayer({ callId, recording, isLeader }: {
  callId: number;
  recording: NigerianFollowUpRecording;
  isLeader: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const listenStartRef = useRef<number | null>(null);
  const accumulatedRef = useRef(0);
  const loggedRef = useRef(false);

  const reviewMutation = useMutation({
    mutationFn: async (duration: number) => {
      await apiRequest("POST", `/api/nigerian-follow-ups/${callId}/review`, {
        recordingId: recording.id,
        listenDurationSeconds: duration,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-follow-ups", callId, "reviews"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-follow-ups/leader-stats"] });
    },
  });

  const logListenTime = useCallback(() => {
    if (listenStartRef.current !== null) {
      accumulatedRef.current += Math.round((Date.now() - listenStartRef.current) / 1000);
      listenStartRef.current = null;
    }
    if (accumulatedRef.current > 0 && !loggedRef.current) {
      loggedRef.current = true;
      reviewMutation.mutate(accumulatedRef.current);
    }
  }, []);

  const handlePlay = () => {
    listenStartRef.current = Date.now();
    loggedRef.current = false;
  };

  const handlePause = () => {
    if (listenStartRef.current !== null) {
      accumulatedRef.current += Math.round((Date.now() - listenStartRef.current) / 1000);
      listenStartRef.current = null;
    }
  };

  const handleEnded = () => {
    logListenTime();
  };

  useEffect(() => {
    return () => {
      if (listenStartRef.current !== null) {
        accumulatedRef.current += Math.round((Date.now() - listenStartRef.current) / 1000);
        listenStartRef.current = null;
      }
      if (accumulatedRef.current > 0 && !loggedRef.current) {
        loggedRef.current = true;
        const duration = accumulatedRef.current;
        fetch(`/api/nigerian-follow-ups/${callId}/review`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ recordingId: recording.id, listenDurationSeconds: duration }),
        }).catch(() => {});
      }
    };
  }, [callId, recording.id]);

  if (!isLeader) {
    return (
      <audio
        src={`/api/nigerian-follow-ups/${callId}/recordings/${recording.id}/audio`}
        controls
        preload="metadata"
        className="h-8 max-w-[200px]"
        data-testid={`ng-audio-player-${recording.id}`}
      />
    );
  }

  return (
    <audio
      ref={audioRef}
      src={`/api/nigerian-follow-ups/${callId}/recordings/${recording.id}/audio`}
      controls
      preload="metadata"
      className="h-8 max-w-[200px]"
      onPlay={handlePlay}
      onPause={handlePause}
      onEnded={handleEnded}
      data-testid={`ng-audio-player-${recording.id}`}
    />
  );
}

function NGCallDetailDialog({ call, onClose, onEdit, isLeader }: {
  call: EnrichedCall;
  onClose: () => void;
  onEdit: () => void;
  isLeader: boolean;
}) {
  const { toast } = useToast();
  const [feedbackText, setFeedbackText] = useState("");

  const { data: recordings, isLoading: recLoading } = useQuery<NigerianFollowUpRecording[]>({
    queryKey: ["/api/nigerian-follow-ups", call.id, "recordings"],
    queryFn: async () => {
      const res = await fetch(`/api/nigerian-follow-ups/${call.id}/recordings`, { credentials: "include" });
      return res.json();
    },
  });

  const { data: reviews, isLoading: reviewsLoading } = useQuery<EnrichedReview[]>({
    queryKey: ["/api/nigerian-follow-ups", call.id, "reviews"],
    queryFn: async () => {
      const res = await fetch(`/api/nigerian-follow-ups/${call.id}/reviews`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
  });

  const { data: liveCall } = useQuery<EnrichedCall>({
    queryKey: ["/api/nigerian-follow-ups", call.id],
    queryFn: async () => {
      const res = await fetch(`/api/nigerian-follow-ups`, { credentials: "include" });
      const all = await res.json();
      return all.find((c: any) => c.id === call.id) || call;
    },
    initialData: call,
    refetchInterval: (query) => {
      const data = query.state.data as EnrichedCall | undefined;
      return data?.aiProcessing ? 3000 : false;
    },
  });
  const c = liveCall || call;

  const feedbackMutation = useMutation({
    mutationFn: async (text: string) => {
      await apiRequest("POST", `/api/nigerian-follow-ups/${call.id}/feedback`, { feedback: text });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-follow-ups", call.id, "reviews"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-follow-ups/leader-stats"] });
      toast({ title: "Feedback submitted" });
      setFeedbackText("");
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const handleFeedbackSubmit = () => {
    if (!feedbackText.trim()) return;
    feedbackMutation.mutate(feedbackText.trim());
  };

  const reviewedRecordingIds = new Set((reviews || []).filter(r => r.recordingId && r.listenDurationSeconds > 0).map(r => r.recordingId));
  const feedbackEntries = (reviews || []).filter(r => r.feedback);

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PhoneCall className="w-5 h-5 text-primary" />
            Call Details
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <p className="text-xs text-muted-foreground">Date</p>
              <p className="text-sm font-medium" data-testid="ng-detail-call-date">{c.callDate}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Contact Name</p>
              <p className="text-sm font-medium" data-testid="ng-detail-contact-name">{c.contactName}</p>
            </div>
            {c.contactPhone && (
              <div>
                <p className="text-xs text-muted-foreground">Phone</p>
                <p className="text-sm font-medium">{c.contactPhone}</p>
              </div>
            )}
            <div>
              <p className="text-xs text-muted-foreground">Spoke To</p>
              <p className="text-sm font-medium">{c.spokeTo || "-"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Outcome</p>
              {c.callOutcome ? (
                <Badge className={`${OUTCOME_COLORS[c.callOutcome] || "bg-gray-400"} text-white`}>
                  {OUTCOME_OPTIONS.find(o => o.value === c.callOutcome)?.label || c.callOutcome}
                </Badge>
              ) : <p className="text-sm">-</p>}
            </div>
            {c.callDurationSeconds && (
              <div>
                <p className="text-xs text-muted-foreground">Call Duration</p>
                <p className="text-sm font-medium flex items-center gap-1">
                  <Clock className="w-3 h-3" /> {formatDuration(c.callDurationSeconds)}
                </p>
              </div>
            )}
            {c.leadSource && (
              <div>
                <p className="text-xs text-muted-foreground">Lead Source</p>
                <p className="text-sm font-medium">{c.leadSource}</p>
              </div>
            )}
            {c.followUpNeeded && (
              <div>
                <p className="text-xs text-muted-foreground">Next Follow-Up</p>
                <Badge variant="destructive">{c.nextFollowUpDate || "Needed"}</Badge>
              </div>
            )}
          </div>

          {c.callNotes && (
            <div>
              <p className="text-xs text-muted-foreground mb-1">Notes</p>
              <div className="text-sm bg-muted/50 rounded-lg p-3 whitespace-pre-wrap">{c.callNotes}</div>
            </div>
          )}

          {c.aiProcessing && (
            <div className="flex items-center gap-2 text-sm text-primary bg-primary/5 p-3 rounded-lg">
              <Loader2 className="w-4 h-4 animate-spin" />
              AI is transcribing and analyzing the recording...
            </div>
          )}

          {c.aiNotes && (
            <div>
              <p className="text-xs text-muted-foreground mb-1 flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> AI Summary
              </p>
              <div className="text-sm bg-primary/5 border border-primary/10 rounded-lg p-3 whitespace-pre-wrap">{c.aiNotes}</div>
            </div>
          )}

          {c.aiNextSteps && (
            <div>
              <p className="text-xs text-muted-foreground mb-1 flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> AI Suggested Next Steps
              </p>
              <div className="text-sm bg-primary/5 border border-primary/10 rounded-lg p-3 whitespace-pre-wrap">{c.aiNextSteps}</div>
            </div>
          )}

          <div>
            <p className="text-xs text-muted-foreground mb-2">Recordings</p>
            {recLoading ? (
              <Skeleton className="h-10 w-full" />
            ) : !recordings || recordings.length === 0 ? (
              <p className="text-sm text-muted-foreground">No recordings attached.</p>
            ) : (
              <div className="space-y-2">
                {recordings.map(rec => (
                  <div key={rec.id} className="flex items-center gap-2 bg-muted/50 rounded-lg p-2" data-testid={`ng-recording-${rec.id}`}>
                    <FileAudio className="w-4 h-4 text-primary shrink-0" />
                    <span className="text-sm truncate flex-1">{rec.originalName}</span>
                    {reviewedRecordingIds.has(rec.id) && (
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0 shrink-0 border-green-500/50 text-green-500">
                        <Check className="w-2.5 h-2.5 mr-0.5" /> Reviewed
                      </Badge>
                    )}
                    <TrackedAudioPlayer callId={call.id} recording={rec} isLeader={isLeader} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t pt-4">
            <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1">
              <MessageSquare className="w-3 h-3" /> Leader Feedback
            </p>

            {reviewsLoading ? (
              <Skeleton className="h-16 w-full" />
            ) : feedbackEntries.length === 0 ? (
              <p className="text-sm text-muted-foreground mb-3">No feedback yet.</p>
            ) : (
              <div className="space-y-2 mb-3 max-h-[200px] overflow-y-auto">
                {feedbackEntries.map(r => (
                  <div key={r.id} className="bg-muted/30 rounded-lg p-3" data-testid={`ng-feedback-${r.id}`}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium">{r.leaderName}</span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(r.reviewedAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-sm whitespace-pre-wrap">{r.feedback}</p>
                  </div>
                ))}
              </div>
            )}

            {isLeader && (
              <div className="flex gap-2">
                <Textarea
                  value={feedbackText}
                  onChange={e => setFeedbackText(e.target.value)}
                  placeholder="Write feedback for this call..."
                  rows={2}
                  className="flex-1"
                  data-testid="input-ng-feedback"
                />
                <Button
                  variant="default"
                  size="icon"
                  className="shrink-0 self-end"
                  disabled={!feedbackText.trim() || feedbackMutation.isPending}
                  onClick={handleFeedbackSubmit}
                  data-testid="button-ng-submit-feedback"
                >
                  {feedbackMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </Button>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button variant="outline" onClick={onEdit} data-testid="button-ng-detail-edit">
              <Pencil className="w-4 h-4 mr-1" /> Edit
            </Button>
            <Button variant="outline" onClick={onClose} data-testid="button-ng-detail-close">Close</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
