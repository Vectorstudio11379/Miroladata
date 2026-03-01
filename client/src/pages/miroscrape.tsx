import { useState, useRef, useCallback, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { ClickToCall } from "@/components/click-to-call";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogAction, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Search, Globe, MapPin, Phone, Mail, ExternalLink, Star, AlertCircle, AlertTriangle,
  Download, Save, Loader2, History, Trash2, ThumbsUp, ThumbsDown,
  Building2, Zap, TrendingUp, Clock, Plus, FileSpreadsheet, Layers, Square,
} from "lucide-react";
import type { ScrapeSession, ScrapedLead, Table as DataTable } from "@shared/schema";

function parseZipCodes(input: string): string[] {
  return input
    .split(/[,\n\r\t\s]+/)
    .map(z => z.trim().replace(/\D/g, ""))
    .filter(z => z.length >= 3 && z.length <= 5)
    .map(z => z.padStart(5, "0"));
}

const US_STATES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA","KS","KY",
  "LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND",
  "OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT","VA","WA","WV","WI","WY","DC",
];

interface ScrapeProgress {
  phase: string;
  current: number;
  total: number;
  message: string;
  currentZip?: number;
  totalZips?: number;
  zip?: string;
  zipsCompleted?: number;
}

interface ScrapeResult {
  session: ScrapeSession;
  leads: ScrapedLead[];
}

function TopScrollbar({ tableScrollRef }: { tableScrollRef: React.RefObject<HTMLDivElement | null> }) {
  const topRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const syncing = useRef(false);

  useEffect(() => {
    const table = tableScrollRef.current;
    if (!table || !innerRef.current || !topRef.current) return;

    const syncWidth = () => {
      if (innerRef.current && table) {
        innerRef.current.style.width = table.scrollWidth + "px";
      }
    };
    syncWidth();
    const observer = new ResizeObserver(syncWidth);
    observer.observe(table);

    const onTableScroll = () => {
      if (syncing.current) return;
      syncing.current = true;
      if (topRef.current) topRef.current.scrollLeft = table.scrollLeft;
      syncing.current = false;
    };
    const onTopScroll = () => {
      if (syncing.current) return;
      syncing.current = true;
      if (table) table.scrollLeft = topRef.current!.scrollLeft;
      syncing.current = false;
    };
    table.addEventListener("scroll", onTableScroll);
    topRef.current.addEventListener("scroll", onTopScroll);
    const topEl = topRef.current;

    return () => {
      observer.disconnect();
      table.removeEventListener("scroll", onTableScroll);
      topEl?.removeEventListener("scroll", onTopScroll);
    };
  }, [tableScrollRef]);

  return (
    <div ref={topRef} className="overflow-x-auto" style={{ height: "12px", marginBottom: "-1px" }}>
      <div ref={innerRef} style={{ height: "1px" }} />
    </div>
  );
}

interface BatchTask {
  id: string;
  state: string;
  zipCodes: string[];
  businessType: string;
  zipInput: string;
}

interface QueueItem {
  id: number;
  userId: number;
  state: string;
  zipCodes: string[];
  businessType: string;
  status: string;
  jobId: string | null;
  sessionIds: number[] | null;
  totalResults: number | null;
  error: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

function BatchQueueBuilder({ onViewResults }: { onViewResults: (queueItemId: number, item: QueueItem) => void }) {
  const { toast } = useToast();
  const [tasks, setTasks] = useState<BatchTask[]>([]);
  const [taskState, setTaskState] = useState("");
  const [taskZips, setTaskZips] = useState("");
  const [taskBusiness, setTaskBusiness] = useState("");
  const [stoppedItem, setStoppedItem] = useState<QueueItem | null>(null);
  const prevItemsRef = useRef<QueueItem[]>([]);

  const { data: queueItems, isLoading: queueLoading } = useQuery<QueueItem[]>({
    queryKey: ["/api/miroscrape/queue"],
    refetchInterval: 5000,
  });

  useEffect(() => {
    if (!queueItems) return;
    const prevItems = prevItemsRef.current;
    const prevStatusMap = new Map(prevItems.map(i => [i.id, i.status]));
    for (const item of queueItems) {
      if (item.status === "stopped" && prevStatusMap.get(item.id) === "running") {
        setStoppedItem(item);
      }
    }
    prevItemsRef.current = queueItems;
  }, [queueItems]);

  const submitMutation = useMutation({
    mutationFn: async (batchTasks: BatchTask[]) => {
      const res = await apiRequest("POST", "/api/miroscrape/queue", {
        tasks: batchTasks.map(t => ({
          state: t.state,
          zipCodes: t.zipCodes,
          businessType: t.businessType,
        })),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/miroscrape/queue"] });
      setTasks([]);
      toast({ title: "Batch queue started", description: "Tasks will run automatically one by one." });
    },
    onError: (err: any) => {
      toast({ title: "Error starting queue", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/miroscrape/queue/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/miroscrape/queue"] });
    },
    onError: (err: any) => {
      toast({ title: "Error removing task", description: err.message, variant: "destructive" });
    },
  });

  const stopMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/miroscrape/queue/${id}/stop`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/miroscrape/queue"] });
      toast({ title: "Stopping...", description: "The scraping task is being stopped. Partial results will be saved." });
    },
    onError: (err: any) => {
      toast({ title: "Error stopping task", description: err.message, variant: "destructive" });
    },
  });

  const addTask = () => {
    const zips = parseZipCodes(taskZips);
    if (!taskState || zips.length === 0 || !taskBusiness.trim()) {
      toast({ title: "Fill all fields", description: "State, zip codes, and business type are required.", variant: "destructive" });
      return;
    }
    setTasks(prev => [...prev, {
      id: `task_${Date.now()}_${Math.random()}`,
      state: taskState,
      zipCodes: Array.from(new Set(zips)),
      businessType: taskBusiness.trim(),
      zipInput: taskZips,
    }]);
    setTaskBusiness("");
    setTaskZips("");
  };

  const removeTask = (id: string) => {
    setTasks(prev => prev.filter(t => t.id !== id));
  };

  const hasActiveQueue = (queueItems || []).some(q => q.status === "running" || q.status === "pending");

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Add multiple scraping tasks below. Each task runs independently and produces its own separate result sheet.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <Label className="text-sm font-medium">State</Label>
            <Select value={taskState} onValueChange={setTaskState}>
              <SelectTrigger data-testid="select-batch-state">
                <MapPin className="w-4 h-4 mr-2 text-muted-foreground" />
                <SelectValue placeholder="Select state" />
              </SelectTrigger>
              <SelectContent>
                {US_STATES.map(s => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-sm font-medium">Zip Codes</Label>
            <Textarea
              placeholder="Paste zip codes..."
              value={taskZips}
              onChange={(e) => setTaskZips(e.target.value)}
              className="min-h-[60px] font-mono text-sm"
              data-testid="input-batch-zips"
            />
            {taskZips.trim() && (
              <p className="text-xs text-muted-foreground">
                {Array.from(new Set(parseZipCodes(taskZips))).length} unique zips
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label className="text-sm font-medium">Business Type</Label>
            <Input
              placeholder="e.g. daycare"
              value={taskBusiness}
              onChange={(e) => setTaskBusiness(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") addTask(); }}
              data-testid="input-batch-business"
            />
            <Button onClick={addTask} className="w-full mt-1.5" variant="outline" size="sm" data-testid="button-add-task">
              <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Task
            </Button>
          </div>
        </div>
      </div>

      {tasks.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">{tasks.length} Task{tasks.length !== 1 ? "s" : ""} Ready</h3>
            <Button
              onClick={() => submitMutation.mutate(tasks)}
              disabled={submitMutation.isPending || hasActiveQueue}
              data-testid="button-start-batch"
            >
              {submitMutation.isPending ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Submitting...</>
              ) : (
                <><Zap className="w-4 h-4 mr-2" /> Start Batch</>
              )}
            </Button>
          </div>
          {hasActiveQueue && (
            <p className="text-xs text-amber-500">A queue is already running. Wait for it to finish before starting a new batch.</p>
          )}
          <div className="space-y-2">
            {tasks.map((t, i) => (
              <div key={t.id} className="flex items-center justify-between bg-muted/30 rounded-lg px-4 py-2.5 border border-border/50" data-testid={`batch-task-${i}`}>
                <div className="flex items-center gap-3 text-sm">
                  <Badge variant="outline" className="font-mono">{i + 1}</Badge>
                  <span className="font-medium">{t.businessType}</span>
                  <span className="text-muted-foreground">in {t.state}</span>
                  <span className="text-muted-foreground">({t.zipCodes.length} zips)</span>
                </div>
                <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => removeTask(t.id)} data-testid={`button-remove-task-${i}`}>
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {queueLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-16" />
        </div>
      ) : (queueItems && queueItems.length > 0) ? (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Clock className="w-4 h-4" /> Queue Status
          </h3>
          <div className="space-y-2">
            {queueItems.map((item) => {
              const statusColor = item.status === "completed" ? "text-green-500" : item.status === "running" ? "text-amber-500" : item.status === "stopped" ? "text-orange-400" : item.status === "failed" ? "text-red-500" : "text-muted-foreground";
              const statusBg = item.status === "completed" ? "bg-green-500/10 border-green-500/30" : item.status === "running" ? "bg-amber-500/10 border-amber-500/30" : item.status === "stopped" ? "bg-orange-500/10 border-orange-500/30" : item.status === "failed" ? "bg-red-500/10 border-red-500/30" : "bg-muted/30 border-border/50";
              const hasResults = item.sessionIds && item.sessionIds.length > 0;
              return (
                <div key={item.id} className={`rounded-lg px-4 py-3 border ${statusBg}`} data-testid={`queue-item-${item.id}`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3 text-sm">
                      <Badge variant="outline" className={statusColor}>
                        {item.status === "running" && <Loader2 className="w-3 h-3 mr-1 animate-spin" />}
                        {item.status.charAt(0).toUpperCase() + item.status.slice(1)}
                      </Badge>
                      <span className="font-medium">{item.businessType}</span>
                      <span className="text-muted-foreground">in {item.state}</span>
                      <span className="text-muted-foreground">({item.zipCodes.length} zips)</span>
                      {item.totalResults != null && item.totalResults > 0 && (
                        <Badge variant="secondary" className="text-xs">{item.totalResults} leads</Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {item.status === "running" && (
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => stopMutation.mutate(item.id)}
                          disabled={stopMutation.isPending}
                          data-testid={`button-stop-queue-${item.id}`}
                        >
                          {stopMutation.isPending ? (
                            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                          ) : (
                            <Square className="w-3.5 h-3.5 mr-1.5" />
                          )}
                          Stop
                        </Button>
                      )}
                      {(item.status === "completed" || item.status === "stopped") && hasResults && (
                        <Button size="sm" variant="outline" onClick={() => onViewResults(item.id, item)} data-testid={`button-view-results-${item.id}`}>
                          <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" /> View Results
                        </Button>
                      )}
                      {item.status !== "running" && (
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => deleteMutation.mutate(item.id)} data-testid={`button-delete-queue-${item.id}`}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                  {item.error && (
                    <p className="text-xs text-red-400 mt-1.5 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" /> {item.error}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <AlertDialog open={!!stoppedItem} onOpenChange={(open) => { if (!open) setStoppedItem(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Task Stopped</AlertDialogTitle>
            <AlertDialogDescription>
              {stoppedItem && (
                <>
                  <strong>{stoppedItem.businessType}</strong> in <strong>{stoppedItem.state}</strong> was stopped.
                  {stoppedItem.totalResults && stoppedItem.totalResults > 0 ? (
                    <> Found <strong>{stoppedItem.totalResults}</strong> leads from partial scraping. Would you like to keep or discard these results?</>
                  ) : (
                    <> No leads were found before stopping. You can discard this task.</>
                  )}
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                if (stoppedItem) deleteMutation.mutate(stoppedItem.id);
                setStoppedItem(null);
              }}
              data-testid="button-discard-stopped"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Discard
            </AlertDialogCancel>
            {stoppedItem && stoppedItem.totalResults && stoppedItem.totalResults > 0 && stoppedItem.sessionIds && stoppedItem.sessionIds.length > 0 && (
              <AlertDialogAction
                onClick={() => {
                  if (stoppedItem) onViewResults(stoppedItem.id, stoppedItem);
                  setStoppedItem(null);
                }}
                data-testid="button-view-stopped-leads"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" /> View Leads
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function MiroscrapePage() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [searchState, setSearchState] = useState("");
  const [searchZip, setSearchZip] = useState("");
  const [searchBusiness, setSearchBusiness] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [progress, setProgress] = useState<ScrapeProgress | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [currentResults, setCurrentResults] = useState<ScrapedLead[] | null>(null);
  const [currentSession, setCurrentSession] = useState<ScrapeSession | null>(null);
  const [searchMode, setSearchMode] = useState<"single" | "multi" | "batch">("single");
  const [multiZips, setMultiZips] = useState("");
  const [multiStats, setMultiStats] = useState<{ totalZips: number; totalFound: number; duplicatesRemoved: number; uniqueResults: number; failedZips?: string[] } | null>(null);
  const [multiSessionIds, setMultiSessionIds] = useState<number[] | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [saveSheetName, setSaveSheetName] = useState("");
  const [saveMode, setSaveMode] = useState<"new" | "existing">("existing");
  const [selectedTableId, setSelectedTableId] = useState<string>("");
  const [collectionType, setCollectionType] = useState<"STATE_DATA_SHEETS" | "BUSINESS_DATA_SHEETS">("STATE_DATA_SHEETS");
  const [showCleanPrompt, setShowCleanPrompt] = useState(false);
  const [savedTableId, setSavedTableId] = useState<number | null>(null);
  const [viewingSessionId, setViewingSessionId] = useState<number | null>(null);
  const [viewingQueueId, setViewingQueueId] = useState<number | null>(null);
  const [viewingQueueItem, setViewingQueueItem] = useState<QueueItem | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [concurrency, setConcurrency] = useState(3);
  const [resumableJob, setResumableJob] = useState<any>(null);
  const [showZipLogs, setShowZipLogs] = useState(false);
  const [zipLogsData, setZipLogsData] = useState<any>(null);
  const abortRef = useRef<AbortController | null>(null);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const scrapeStartRef = useRef<number | null>(null);
  const [elapsedTime, setElapsedTime] = useState<number>(0);
  const [estimatedRemaining, setEstimatedRemaining] = useState<number | null>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const { data: sessions, isLoading: sessionsLoading } = useQuery<ScrapeSession[]>({
    queryKey: ["/api/miroscrape/sessions"],
  });

  const { data: allSheets } = useQuery<(DataTable & { sectionName: string })[]>({
    queryKey: ["/api/all-tables"],
  });

  const { data: viewData } = useQuery<{ session: ScrapeSession; leads: ScrapedLead[] }>({
    queryKey: [`/api/miroscrape/sessions/${viewingSessionId}`],
    enabled: !!viewingSessionId,
  });

  const { data: queueResultsData, isLoading: queueResultsLoading, error: queueResultsError } = useQuery<{ queueItem: QueueItem; leads: ScrapedLead[] }>({
    queryKey: ["/api/miroscrape/queue", viewingQueueId, "results"],
    queryFn: async () => {
      const res = await fetch(`/api/miroscrape/queue/${viewingQueueId}/results`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch queue results");
      return res.json();
    },
    enabled: !!viewingQueueId,
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/miroscrape/sessions/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/miroscrape/sessions"] });
      toast({ title: "Search history deleted" });
    },
  });

  const feedbackMutation = useMutation({
    mutationFn: async (data: { businessType: string; keyword: string; useful: boolean }) => {
      await apiRequest("POST", "/api/miroscrape/feedback", data);
    },
    onSuccess: () => {
      toast({ title: "Feedback recorded", description: "Future searches will be smarter!" });
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (data: { sessionId?: number; sessionIds?: number[]; sheetName?: string; existingTableId?: number; collectionType?: string }) => {
      const res = await apiRequest("POST", "/api/miroscrape/save-to-sheet", data);
      return res.json();
    },
    onSuccess: (data) => {
      const name = saveMode === "existing"
        ? allSheets?.find(s => s.id === Number(selectedTableId))?.name || "sheet"
        : saveSheetName;
      toast({ title: "Saved to sheet", description: `${data.rowCount} leads saved to "${name}"` });
      setShowSaveDialog(false);
      setSaveSheetName("");
      setSelectedTableId("");
      setSavedTableId(data.tableId);
      setShowCleanPrompt(true);
      queryClient.invalidateQueries({ queryKey: ["/api/all-tables"] });
    },
    onError: (err: Error) => {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
  });

  const startSearch = useCallback(async () => {
    if (!searchState || !searchZip || !searchBusiness) {
      toast({ title: "Missing fields", description: "Please fill in all search fields", variant: "destructive" });
      return;
    }

    setIsSearching(true);
    setProgress({ phase: "starting", current: 0, total: 0, message: "Initializing search..." });
    setSearchError(null);
    setCurrentResults(null);
    setCurrentSession(null);
    setMultiStats(null);
    setMultiSessionIds(null);

    try {
      abortRef.current = new AbortController();
      const res = await fetch("/api/miroscrape/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: searchState, zipCode: searchZip, businessType: searchBusiness }),
        signal: abortRef.current.signal,
      });

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response stream");

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              if (data.phase === "complete") {
                setCurrentResults(data.leads);
                setCurrentSession(data.session);
                setProgress(null);
              } else if (data.phase === "error") {
                setSearchError(data.message);
                toast({ title: "Search failed", description: data.message, variant: "destructive" });
                setProgress(null);
              } else {
                setProgress(data);
              }
            } catch {}
          }
        }
      }
    } catch (err: any) {
      if (err.name !== "AbortError") {
        setSearchError(err.message);
        toast({ title: "Search failed", description: err.message, variant: "destructive" });
      }
    } finally {
      setIsSearching(false);
      setProgress(null);
      queryClient.invalidateQueries({ queryKey: ["/api/miroscrape/sessions"] });
    }
  }, [searchState, searchZip, searchBusiness, toast]);

  const cleanupPolling = useCallback(() => {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  }, []);

  const connectToJobStream = useCallback((jobId: string) => {
    setActiveJobId(jobId);
    setIsSearching(true);
    if (!scrapeStartRef.current) {
      scrapeStartRef.current = Date.now();
    }
    setElapsedTime(0);
    setEstimatedRemaining(null);

    cleanupPolling();

    const poll = async () => {
      try {
        const res = await fetch(`/api/miroscrape/jobs/${jobId}/status`);
        if (!res.ok) return;
        const data = await res.json();

        const now = Date.now();
        const elapsed = Math.floor((now - (scrapeStartRef.current || now)) / 1000);
        setElapsedTime(elapsed);

        if (data.zipsCompleted > 0 && data.totalZips > 0 && data.zipsCompleted < data.totalZips) {
          const timePerZip = elapsed / data.zipsCompleted;
          const remaining = Math.ceil(timePerZip * (data.totalZips - data.zipsCompleted));
          setEstimatedRemaining(remaining);
        } else if (data.zipsCompleted >= data.totalZips && data.totalZips > 0) {
          setEstimatedRemaining(0);
        }

        if (data.status === "completed" && data.result) {
          setCurrentResults(data.result.leads);
          setCurrentSession(data.result.session);
          setMultiStats(data.result.stats);
          setMultiSessionIds(data.result.sessionIds || null);
          setProgress(null);
          setIsSearching(false);
          setActiveJobId(null);
          setEstimatedRemaining(null);
          scrapeStartRef.current = null;
          cleanupPolling();
          queryClient.invalidateQueries({ queryKey: ["/api/miroscrape/sessions"] });
        } else if (data.status === "stopped") {
          if (data.result) {
            setCurrentResults(data.result.leads);
            setCurrentSession(data.result.session);
            setMultiStats(data.result.stats);
            setMultiSessionIds(data.result.sessionIds || null);
          }
          setProgress(null);
          setIsSearching(false);
          setActiveJobId(null);
          setEstimatedRemaining(null);
          scrapeStartRef.current = null;
          cleanupPolling();
          queryClient.invalidateQueries({ queryKey: ["/api/miroscrape/sessions"] });
        } else if (data.status === "failed") {
          setSearchError(data.errors?.[data.errors.length - 1] || "Scrape failed");
          setProgress(null);
          setIsSearching(false);
          setActiveJobId(null);
          setEstimatedRemaining(null);
          scrapeStartRef.current = null;
          cleanupPolling();
          queryClient.invalidateQueries({ queryKey: ["/api/miroscrape/sessions"] });
        } else {
          setProgress({
            phase: data.currentPhase,
            current: data.zipsCompleted,
            total: data.totalZips,
            message: data.currentMessage,
            currentZip: data.currentZipIndex,
            totalZips: data.totalZips,
            zipsCompleted: data.zipsCompleted,
          });
        }
      } catch {}
    };

    poll();
    pollingRef.current = setInterval(poll, 2000);
  }, [cleanupPolling]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/miroscrape/jobs/active", { credentials: "include" })
      .then(r => {
        if (!r.ok) return null;
        return r.json();
      })
      .then(data => {
        if (cancelled || !data) return;
        if (data.status === "running" && data.jobId) {
          setSearchMode("multi");
          connectToJobStream(data.jobId);
        } else if (data.canResume) {
          setSearchMode("multi");
          setResumableJob(data);
        } else if (data.result) {
          setCurrentResults(data.result.leads);
          setCurrentSession(data.result.session);
          setMultiStats(data.result.stats);
          setMultiSessionIds(data.result.sessionIds || null);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [connectToJobStream]);

  useEffect(() => {
    return () => { cleanupPolling(); };
  }, [cleanupPolling]);

  const stopMultiSearch = useCallback(async () => {
    if (!activeJobId) return;
    try {
      await apiRequest("POST", `/api/miroscrape/jobs/${activeJobId}/stop`);
      cleanupPolling();
      abortRef.current?.abort();

      await new Promise(resolve => setTimeout(resolve, 1000));
      try {
        const res = await fetch(`/api/miroscrape/jobs/${activeJobId}/status`);
        if (res.ok) {
          const data = await res.json();
          if (data.result) {
            setCurrentResults(data.result.leads);
            setCurrentSession(data.result.session);
            setMultiStats(data.result.stats);
            setMultiSessionIds(data.result.sessionIds || null);
          }
        }
      } catch {}

      setIsSearching(false);
      setProgress(null);
      setActiveJobId(null);
      setEstimatedRemaining(null);
      scrapeStartRef.current = null;
      queryClient.invalidateQueries({ queryKey: ["/api/miroscrape/sessions"] });
      toast({ title: "Search stopped", description: "Auto-curation has been stopped. Leads found so far are shown below." });
    } catch {
      toast({ title: "Failed to stop", variant: "destructive" });
    }
  }, [activeJobId, toast, cleanupPolling]);

  const startMultiSearch = useCallback(async () => {
    if (!searchState || !multiZips.trim() || !searchBusiness) {
      toast({ title: "Missing fields", description: "Please fill in all search fields", variant: "destructive" });
      return;
    }

    const zipCodes = parseZipCodes(multiZips);
    if (zipCodes.length === 0) {
      toast({ title: "No valid zip codes", description: "Paste zip codes in any format — they'll be detected automatically", variant: "destructive" });
      return;
    }

    const uniqueZips = Array.from(new Set(zipCodes));
    const duplicatesRemoved = zipCodes.length - uniqueZips.length;
    if (duplicatesRemoved > 0) {
      toast({ title: "Duplicate zip codes removed", description: `${duplicatesRemoved} duplicate${duplicatesRemoved > 1 ? "s" : ""} removed. Processing ${uniqueZips.length} unique zip codes.` });
    }
    setIsSearching(true);
    scrapeStartRef.current = Date.now();
    setElapsedTime(0);
    setEstimatedRemaining(null);
    setProgress({ phase: "starting", current: 0, total: uniqueZips.length, message: `Starting multi-zip search across ${uniqueZips.length} zip codes...` });
    setSearchError(null);
    setCurrentResults(null);
    setCurrentSession(null);
    setMultiStats(null);
    setMultiSessionIds(null);

    try {
      const res = await fetch("/api/miroscrape/multi-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: searchState, zipCodes: uniqueZips, businessType: searchBusiness, concurrency }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (res.status === 409 && data.jobId) {
          connectToJobStream(data.jobId);
          return;
        }
        throw new Error(data.message || "Failed to start search");
      }

      connectToJobStream(data.jobId);
    } catch (err: any) {
      setSearchError(err.message);
      toast({ title: "Search failed", description: err.message, variant: "destructive" });
      setIsSearching(false);
      setProgress(null);
    }
  }, [searchState, multiZips, searchBusiness, toast, connectToJobStream]);

  const exportCSV = (leads: ScrapedLead[]) => {
    const headers = ["BUSINESS NAME", "PHONE NUMBER", "TOWN", "ZIPCODE", "EMAIL", "DM NAME", "WEBSITE", "INSTAGRAM", "FACEBOOK", "LINKEDIN"];
    const csvRows = [headers.join(",")];
    for (const lead of leads) {
      csvRows.push([
        `"${(lead.businessName || "").replace(/"/g, '""')}"`,
        `"${(lead.phone || "").replace(/"/g, '""')}"`,
        `"${(lead.city || "").replace(/"/g, '""')}"`,
        `"${(lead.zipCode || "").replace(/"/g, '""')}"`,
        `"${(lead.email || "").replace(/"/g, '""')}"`,
        `"${(lead.dmName || "").replace(/"/g, '""')}"`,
        `"${(lead.website || "").replace(/"/g, '""')}"`,
        `"${(lead.instagram || "").replace(/"/g, '""')}"`,
        `"${(lead.facebook || "").replace(/"/g, '""')}"`,
        `"${(lead.linkedin || "").replace(/"/g, '""')}"`,
      ].join(","));
    }
    const blob = new Blob([csvRows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `miroscrape_${searchBusiness}_${searchZip}_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const displayLeads = viewingQueueId && queueResultsData ? queueResultsData.leads : viewingSessionId && viewData ? viewData.leads : currentResults;
  const displaySession = viewingSessionId && viewData ? viewData.session : currentSession;

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  };

  const progressPercent = progress
    ? progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0
    : 0;

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="heading-miroscrape">
            <Globe className="w-6 h-6 text-primary" />
            MiroScrape
          </h1>
          <p className="text-sm text-muted-foreground mt-1">AI-powered lead scraping — find any business, anywhere</p>
        </div>
        <Button
          variant="outline"
          onClick={() => { setShowHistory(true); setViewingSessionId(null); }}
          data-testid="button-search-history"
        >
          <History className="w-4 h-4 mr-2" />
          Search History
        </Button>
      </div>

      <Card>
        <CardContent className="p-6 space-y-4">
          <Tabs value={searchMode} onValueChange={(v) => setSearchMode(v as "single" | "multi" | "batch")}>
            <TabsList className="grid w-full grid-cols-3 max-w-md">
              <TabsTrigger value="single" disabled={isSearching} data-testid="tab-single-zip">
                <MapPin className="w-3.5 h-3.5 mr-1.5" /> Single Zip
              </TabsTrigger>
              <TabsTrigger value="multi" disabled={isSearching} data-testid="tab-multi-zip">
                <Layers className="w-3.5 h-3.5 mr-1.5" /> Multi-Zip
              </TabsTrigger>
              <TabsTrigger value="batch" disabled={isSearching} data-testid="tab-batch-queue">
                <Zap className="w-3.5 h-3.5 mr-1.5" /> Batch Queue
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {searchMode !== "batch" ? (
            <>
              <div className={`grid grid-cols-1 ${searchMode === "single" ? "md:grid-cols-4" : "md:grid-cols-3"} gap-4`}>
                <div className="space-y-2">
                  <Label className="text-sm font-medium">State</Label>
                  <Select value={searchState} onValueChange={setSearchState} disabled={isSearching}>
                    <SelectTrigger data-testid="select-state">
                      <MapPin className="w-4 h-4 mr-2 text-muted-foreground" />
                      <SelectValue placeholder="Select state" />
                    </SelectTrigger>
                    <SelectContent>
                      {US_STATES.map(s => (
                        <SelectItem key={s} value={s}>{s}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {searchMode === "single" ? (
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">Zip Code</Label>
                    <Input
                      placeholder="e.g. 08810"
                      value={searchZip}
                      onChange={(e) => setSearchZip(e.target.value.replace(/\D/g, "").slice(0, 5))}
                      disabled={isSearching}
                      data-testid="input-zipcode"
                    />
                  </div>
                ) : (
                  <div className="space-y-2 md:col-span-2">
                    <Label className="text-sm font-medium">Zip Codes <span className="text-xs text-muted-foreground font-normal">(paste or type — any format)</span></Label>
                    <Textarea
                      placeholder={"Paste zip codes in any format:\n08810 08816 08820\n08810, 08816, 08820\n08810\n08816\n08820"}
                      value={multiZips}
                      onChange={(e) => setMultiZips(e.target.value)}
                      disabled={isSearching}
                      className="min-h-[80px] font-mono text-sm"
                      data-testid="input-multi-zips"
                    />
                    {multiZips.trim() && (
                      <p className="text-xs text-muted-foreground">
                        {Array.from(new Set(parseZipCodes(multiZips))).length} unique zip codes detected
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  <Label className="text-sm font-medium">Business Type</Label>
                  <Input
                    placeholder="e.g. daycare, gym, restaurant"
                    value={searchBusiness}
                    onChange={(e) => setSearchBusiness(e.target.value)}
                    disabled={isSearching}
                    onKeyDown={(e) => { if (e.key === "Enter" && searchMode === "single") startSearch(); }}
                    data-testid="input-business-type"
                  />
                </div>

                {searchMode === "single" && (
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">&nbsp;</Label>
                    <Button
                      className="w-full"
                      onClick={startSearch}
                      disabled={isSearching || !searchState || !searchZip || !searchBusiness}
                      data-testid="button-search"
                    >
                      {isSearching ? (
                        <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Scraping...</>
                      ) : (
                        <><Search className="w-4 h-4 mr-2" /> Scrape Leads</>
                      )}
                    </Button>
                  </div>
                )}
              </div>

              {searchMode === "multi" && (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <Label className="text-sm font-medium whitespace-nowrap">Concurrency</Label>
                    <Select value={String(concurrency)} onValueChange={(v) => setConcurrency(Number(v))} disabled={isSearching}>
                      <SelectTrigger className="w-24" data-testid="select-concurrency">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1</SelectItem>
                        <SelectItem value="2">2</SelectItem>
                        <SelectItem value="3">3</SelectItem>
                        <SelectItem value="5">5</SelectItem>
                        <SelectItem value="10">10</SelectItem>
                        <SelectItem value="15">15</SelectItem>
                        <SelectItem value="20">20</SelectItem>
                      </SelectContent>
                    </Select>
                    <span className="text-xs text-muted-foreground">parallel zips · use 1 for large jobs (50+)</span>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      className="flex-1"
                      onClick={startMultiSearch}
                      disabled={isSearching || !searchState || !multiZips.trim() || !searchBusiness}
                      data-testid="button-multi-search"
                    >
                      {isSearching ? (
                        <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Auto-Curating...</>
                      ) : (
                        <><Layers className="w-4 h-4 mr-2" /> Auto-Curate All Zip Codes</>
                      )}
                    </Button>
                    {isSearching && activeJobId && (
                      <Button
                        variant="destructive"
                        onClick={stopMultiSearch}
                        data-testid="button-stop-search"
                      >
                        <Square className="w-4 h-4 mr-2" /> Stop
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {searchMode === "multi" && resumableJob && !isSearching && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 space-y-3" data-testid="resume-card">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-400" />
                        Interrupted Job — {resumableJob.businessType} in {resumableJob.state}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1">
                        {resumableJob.completedZips || 0} of {resumableJob.totalZips} zips completed · {resumableJob.totalResults || 0} leads found
                        {resumableJob.failedZips > 0 && ` · ${resumableJob.failedZips} failed`}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-amber-400">{resumableJob.status}</Badge>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={async () => {
                        try {
                          setIsSearching(true);
                          setSearchMode("multi");
                          const res = await apiRequest("POST", `/api/miroscrape/jobs/${resumableJob.dbJobId}/resume`);
                          const data = await res.json();
                          setResumableJob(null);
                          connectToJobStream(data.jobId);
                          toast({ title: "Resuming", description: `Continuing with ${data.remainingZips} remaining zip codes...` });
                        } catch (err: any) {
                          setIsSearching(false);
                          toast({ title: "Resume failed", description: err.message, variant: "destructive" });
                        }
                      }}
                      data-testid="button-resume-job"
                    >
                      <TrendingUp className="w-3.5 h-3.5 mr-1.5" /> Resume
                    </Button>
                    {resumableJob.totalResults > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          try {
                            const res = await fetch(`/api/miroscrape/jobs/db/${resumableJob.dbJobId}/results`, { credentials: "include" });
                            if (!res.ok) throw new Error("Failed to load results");
                            const data = await res.json();
                            setCurrentResults(data.leads);
                            setMultiStats({ totalZips: resumableJob.totalZips, totalFound: data.leads.length, duplicatesRemoved: 0, uniqueResults: data.leads.length });
                            setMultiSessionIds(resumableJob.sessionIds || []);
                            setResumableJob(null);
                            setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
                          } catch (err: any) {
                            toast({ title: "Error", description: err.message, variant: "destructive" });
                          }
                        }}
                        data-testid="button-view-partial"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" /> View {resumableJob.totalResults} Leads
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        try {
                          const res = await fetch(`/api/miroscrape/jobs/${resumableJob.dbJobId}/logs`, { credentials: "include" });
                          if (res.ok) {
                            const data = await res.json();
                            setZipLogsData(data);
                            setShowZipLogs(true);
                          }
                        } catch {}
                      }}
                      data-testid="button-view-logs"
                    >
                      <History className="w-3.5 h-3.5 mr-1.5" /> View Logs
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground"
                      onClick={() => setResumableJob(null)}
                      data-testid="button-dismiss-resume"
                    >
                      Dismiss
                    </Button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <BatchQueueBuilder
              onViewResults={(queueItemId: number, item: QueueItem) => {
                setViewingQueueId(queueItemId);
                setViewingQueueItem(item);
                setViewingSessionId(null);
                setShowHistory(false);
                setCurrentResults(null);
                setCurrentSession(null);
                setTimeout(() => {
                  resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                }, 500);
              }}
            />
          )}

          {progress && (
            <div className="space-y-3" data-testid="scrape-progress">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-500 animate-pulse" />
                  {progress.message}
                </span>
                {progress.total > 0 && (
                  <span className="font-medium text-foreground">{progress.current}/{progress.total} zips</span>
                )}
              </div>
              <Progress value={progressPercent} className="h-2.5" />
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span data-testid="text-elapsed-time">
                  Elapsed: {formatTime(elapsedTime)}
                </span>
                <span>
                  {progressPercent}% complete
                </span>
                {estimatedRemaining !== null && estimatedRemaining > 0 ? (
                  <span data-testid="text-estimated-remaining">
                    ~{formatTime(estimatedRemaining)} remaining
                  </span>
                ) : estimatedRemaining === null && progress.zipsCompleted === 0 && progress.total > 0 ? (
                  <span data-testid="text-estimated-remaining">
                    Estimating time...
                  </span>
                ) : null}
              </div>
              {searchMode === "multi" && progress.zipsCompleted != null && progress.total > 0 && (
                <p className="text-xs text-muted-foreground text-right">
                  {progress.zipsCompleted}/{progress.total} zip codes completed
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <div ref={resultsRef} />
      {viewingQueueId && queueResultsLoading && (
        <Card>
          <CardContent className="p-6 flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin text-primary" />
            <span className="text-sm text-muted-foreground">Loading batch results...</span>
          </CardContent>
        </Card>
      )}
      {viewingQueueId && queueResultsError && (
        <Card>
          <CardContent className="p-6 flex items-center gap-3 text-red-400">
            <AlertCircle className="w-5 h-5" />
            <span className="text-sm">Failed to load results. The batch data may no longer be available.</span>
            <Button variant="ghost" size="sm" onClick={() => setViewingQueueId(null)}>Dismiss</Button>
          </CardContent>
        </Card>
      )}
      {((displaySession && displayLeads) || (viewingQueueId && !queueResultsLoading && !queueResultsError && queueResultsData && queueResultsData.leads)) && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="text-lg font-semibold" data-testid="text-results-heading">
                {viewingQueueId && viewingQueueItem
                  ? `Results: ${viewingQueueItem.businessType} in ${viewingQueueItem.state}`
                  : displaySession
                    ? `Results: ${displaySession.businessType} in ${displaySession.zipCode}, ${displaySession.state}`
                    : "Results"}
              </h2>
              <Badge variant="secondary" className="flex items-center gap-1">
                <Building2 className="w-3 h-3" />
                {displayLeads?.length || 0} businesses found
              </Badge>
              {viewingQueueId && viewingQueueItem && (
                <Badge variant="outline" className="flex items-center gap-1 text-xs" data-testid="badge-batch-stats">
                  <Layers className="w-3 h-3" />
                  {viewingQueueItem.zipCodes.length} zips · Batch Queue Results
                </Badge>
              )}
              {!viewingQueueId && multiStats && (
                <Badge variant="outline" className="flex items-center gap-1 text-xs" data-testid="badge-multi-stats">
                  <Layers className="w-3 h-3" />
                  {multiStats.totalZips} zips · {multiStats.duplicatesRemoved} duplicates removed
                </Badge>
              )}
              {!viewingQueueId && displaySession?.expandedKeywords && displaySession.expandedKeywords.length > 0 && (
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-xs text-muted-foreground">Keywords:</span>
                  {displaySession.expandedKeywords.map((kw, i) => (
                    <Badge key={i} variant="outline" className="text-xs gap-1">
                      {kw}
                      <button
                        className="ml-1 hover:text-green-500 transition-colors"
                        onClick={() => feedbackMutation.mutate({ businessType: displaySession.businessType, keyword: kw, useful: true })}
                        title="Mark as useful"
                        data-testid={`button-feedback-up-${i}`}
                      >
                        <ThumbsUp className="w-3 h-3" />
                      </button>
                      <button
                        className="hover:text-red-500 transition-colors"
                        onClick={() => feedbackMutation.mutate({ businessType: displaySession.businessType, keyword: kw, useful: false })}
                        title="Mark as not useful"
                        data-testid={`button-feedback-down-${i}`}
                      >
                        <ThumbsDown className="w-3 h-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            <div className="flex gap-2">
              {viewingQueueId && (
                <Button variant="ghost" size="sm" onClick={() => { setViewingQueueId(null); setViewingQueueItem(null); }} data-testid="button-close-batch-results">
                  ← Back
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={() => exportCSV(displayLeads)} data-testid="button-export-csv">
                <Download className="w-4 h-4 mr-2" />
                Export CSV
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  const name = viewingQueueId && viewingQueueItem
                    ? `${viewingQueueItem.businessType} - ${viewingQueueItem.state}`
                    : displaySession
                      ? `${displaySession.businessType} - ${displaySession.zipCode} ${displaySession.state}`
                      : "Scraped Leads";
                  setSaveSheetName(name);
                  setShowSaveDialog(true);
                }}
                data-testid="button-save-to-sheet"
              >
                <Save className="w-4 h-4 mr-2" />
                Save to Sheet
              </Button>
            </div>
          </div>

          {!viewingQueueId && multiStats?.failedZips && multiStats.failedZips.length > 0 && (
            <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-3 flex items-start gap-2" data-testid="alert-failed-zips">
              <AlertTriangle className="w-4 h-4 text-yellow-500 mt-0.5 shrink-0" />
              <div className="text-sm">
                <span className="font-medium text-yellow-500">
                  {multiStats.failedZips.length} zip code{multiStats.failedZips.length > 1 ? "s" : ""} could not be processed
                </span>
                <span className="text-muted-foreground"> (even after retry): </span>
                <span className="text-foreground">{multiStats.failedZips.join(", ")}</span>
              </div>
            </div>
          )}

          {displayLeads && displayLeads.length > 0 ? (
            <div>
              <TopScrollbar tableScrollRef={tableScrollRef} />
              <div
                ref={tableScrollRef}
                className="border rounded-md overflow-x-auto"
              >
              <table className="w-full text-sm" data-testid="table-results">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left p-3 font-medium">#</th>
                    <th className="text-left p-3 font-medium whitespace-nowrap">Score</th>
                    <th className="text-left p-3 font-medium whitespace-nowrap">Business Name</th>
                    <th className="text-left p-3 font-medium whitespace-nowrap">Phone Number</th>
                    <th className="text-left p-3 font-medium">Town</th>
                    <th className="text-left p-3 font-medium">Zipcode</th>
                    <th className="text-left p-3 font-medium">Email</th>
                    <th className="text-left p-3 font-medium whitespace-nowrap">DM Name</th>
                    <th className="text-left p-3 font-medium">Website</th>
                    <th className="text-left p-3 font-medium">Instagram</th>
                    <th className="text-left p-3 font-medium">Facebook</th>
                    <th className="text-left p-3 font-medium">LinkedIn</th>
                  </tr>
                </thead>
                <tbody>
                  {displayLeads.map((lead, idx) => (
                    <tr key={lead.id} className="border-b hover:bg-muted/30 transition-colors" data-testid={`row-lead-${lead.id}`}>
                      <td className="p-3 text-muted-foreground">{idx + 1}</td>
                      <td className="p-3" data-testid={`score-lead-${lead.id}`}>
                        {lead.qualityScore ? (
                          <Badge
                            variant="outline"
                            className={`text-xs font-bold ${
                              lead.qualityScore >= 8 ? "border-green-500 text-green-500 bg-green-500/10" :
                              lead.qualityScore >= 6 ? "border-yellow-500 text-yellow-500 bg-yellow-500/10" :
                              lead.qualityScore >= 4 ? "border-orange-500 text-orange-500 bg-orange-500/10" :
                              "border-red-500 text-red-500 bg-red-500/10"
                            }`}
                          >
                            {lead.qualityScore}/10
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="p-3 font-medium whitespace-nowrap">{lead.businessName}</td>
                      <td className="p-3 whitespace-nowrap">
                        {lead.phone ? (
                          <span className="flex items-center gap-1">
                            <a href={`tel:${lead.phone}`} className="text-primary hover:underline flex items-center gap-1">
                              <Phone className="w-3 h-3" /> {lead.phone}
                            </a>
                            <ClickToCall phoneNumber={lead.phone} contactName={lead.businessName} />
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap">{lead.city || <span className="text-muted-foreground">—</span>}</td>
                      <td className="p-3 whitespace-nowrap">{lead.zipCode || <span className="text-muted-foreground">—</span>}</td>
                      <td className="p-3">
                        {lead.email ? (
                          <a href={`mailto:${lead.email}`} className="text-primary hover:underline flex items-center gap-1">
                            <Mail className="w-3 h-3" /> {lead.email}
                          </a>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap">{lead.dmName || <span className="text-muted-foreground">—</span>}</td>
                      <td className="p-3">
                        {lead.website ? (
                          <a href={lead.website} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline flex items-center gap-1">
                            <ExternalLink className="w-3 h-3" /> Link
                          </a>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap">{lead.instagram || <span className="text-muted-foreground">—</span>}</td>
                      <td className="p-3 whitespace-nowrap">{lead.facebook || <span className="text-muted-foreground">—</span>}</td>
                      <td className="p-3 whitespace-nowrap">{lead.linkedin || <span className="text-muted-foreground">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          ) : (
            <Card>
              <CardContent className="p-8 text-center">
                <Search className="w-8 h-8 mx-auto text-muted-foreground mb-2" />
                <p className="text-sm text-muted-foreground">No businesses found for this search.</p>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {searchError && !isSearching && (
        <Card className="border-destructive">
          <CardContent className="p-6">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
              <div>
                <h3 className="font-medium text-destructive">Search Failed</h3>
                <p className="text-sm text-muted-foreground mt-1">{searchError}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {!displayLeads && !isSearching && !progress && !searchError && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <CardContent className="p-6 text-center space-y-2">
              <Zap className="w-8 h-8 mx-auto text-amber-500" />
              <h3 className="font-medium">AI-Powered Keywords</h3>
              <p className="text-xs text-muted-foreground">AI expands your search terms to find every relevant business</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6 text-center space-y-2">
              <TrendingUp className="w-8 h-8 mx-auto text-green-500" />
              <h3 className="font-medium">Gets Smarter</h3>
              <p className="text-xs text-muted-foreground">Rate keywords to train the AI — it learns what works for you</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6 text-center space-y-2">
              <Save className="w-8 h-8 mx-auto text-primary" />
              <h3 className="font-medium">Save to Sheets</h3>
              <p className="text-xs text-muted-foreground">Export results as CSV or save directly to your data sheets</p>
            </CardContent>
          </Card>
        </div>
      )}

      {showHistory && (
        <Dialog open onOpenChange={() => setShowHistory(false)}>
          <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <History className="w-5 h-5 text-primary" />
                Search History
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              {sessionsLoading ? (
                <div className="space-y-2">
                  {[1, 2, 3].map(i => <Skeleton key={i} className="h-16" />)}
                </div>
              ) : !sessions || sessions.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">No search history yet.</p>
              ) : (
                sessions.map(session => (
                  <Card key={session.id} className="cursor-pointer hover:border-primary/50 transition-colors" data-testid={`card-session-${session.id}`}>
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div
                          className="flex-1 min-w-0"
                          onClick={() => {
                            setViewingSessionId(session.id);
                            setShowHistory(false);
                            setCurrentResults(null);
                            setCurrentSession(null);
                          }}
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium">{session.businessType}</span>
                            <Badge variant="outline" className="text-xs">
                              <MapPin className="w-3 h-3 mr-1" /> {session.zipCode}, {session.state}
                            </Badge>
                            <Badge variant={session.status === "completed" ? "default" : session.status === "running" ? "secondary" : "destructive"} className="text-xs">
                              {session.status}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <Building2 className="w-3 h-3" /> {session.totalResults} results
                            </span>
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" /> {new Date(session.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                            </span>
                          </div>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive shrink-0"
                          onClick={(e) => { e.stopPropagation(); deleteMutation.mutate(session.id); }}
                          data-testid={`button-delete-session-${session.id}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}

      {showSaveDialog && displaySession && (
        <Dialog open onOpenChange={() => setShowSaveDialog(false)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Save className="w-5 h-5 text-primary" />
                Save to Data Sheet
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <RadioGroup value={saveMode} onValueChange={(v) => setSaveMode(v as "new" | "existing")} className="flex gap-4">
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="existing" id="save-existing" data-testid="radio-existing-sheet" />
                  <Label htmlFor="save-existing" className="cursor-pointer">Existing Sheet</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="new" id="save-new" data-testid="radio-new-sheet" />
                  <Label htmlFor="save-new" className="cursor-pointer">New Sheet</Label>
                </div>
              </RadioGroup>

              {saveMode === "existing" ? (
                <div className="space-y-2">
                  <Label>Select Sheet</Label>
                  <Select value={selectedTableId} onValueChange={setSelectedTableId}>
                    <SelectTrigger data-testid="select-existing-sheet">
                      <FileSpreadsheet className="w-4 h-4 mr-2 text-muted-foreground" />
                      <SelectValue placeholder="Choose a sheet" />
                    </SelectTrigger>
                    <SelectContent className="max-h-[300px]">
                      {allSheets?.filter(sheet => sheet.sectionName === "DATA_SHEETS").map(sheet => (
                        <SelectItem key={sheet.id} value={String(sheet.id)}>
                          {sheet.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Sheet Name</Label>
                    <Input
                      value={saveSheetName}
                      onChange={(e) => setSaveSheetName(e.target.value)}
                      placeholder="Enter a name for the new sheet"
                      data-testid="input-sheet-name"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Sheet Category</Label>
                    <RadioGroup value={collectionType} onValueChange={(v) => setCollectionType(v as "STATE_DATA_SHEETS" | "BUSINESS_DATA_SHEETS")} className="flex gap-4">
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="STATE_DATA_SHEETS" id="ct-state" data-testid="radio-state-sheet" />
                        <Label htmlFor="ct-state" className="cursor-pointer text-sm">State Data Sheet</Label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="BUSINESS_DATA_SHEETS" id="ct-business" data-testid="radio-business-sheet" />
                        <Label htmlFor="ct-business" className="cursor-pointer text-sm">Business Data Sheet</Label>
                      </div>
                    </RadioGroup>
                  </div>
                </div>
              )}

              <p className="text-xs text-muted-foreground">
                {displayLeads?.length || 0} leads will be {saveMode === "existing" ? "added to the selected sheet" : "saved to a new data sheet"}.
              </p>
              <Button
                className="w-full"
                onClick={() => {
                  const basePayload = viewingQueueId && viewingQueueItem?.sessionIds
                    ? { sessionIds: viewingQueueItem.sessionIds }
                    : multiSessionIds
                      ? { sessionIds: multiSessionIds }
                      : { sessionId: displaySession!.id };
                  if (saveMode === "existing") {
                    saveMutation.mutate({ ...basePayload, existingTableId: Number(selectedTableId) });
                  } else {
                    saveMutation.mutate({ ...basePayload, sheetName: saveSheetName, collectionType });
                  }
                }}
                disabled={(saveMode === "new" ? !saveSheetName : !selectedTableId) || saveMutation.isPending}
                data-testid="button-confirm-save"
              >
                {saveMutation.isPending ? (
                  <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...</>
                ) : (
                  <><Save className="w-4 h-4 mr-2" /> Save {displayLeads?.length || 0} Leads</>
                )}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {showCleanPrompt && (
        <Dialog open onOpenChange={() => setShowCleanPrompt(false)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Zap className="w-5 h-5 text-primary" />
                Clean Data with MiroClean?
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Your leads have been saved. Would you like to run them through MiroClean to check for duplicates, wrong states, and mismatched business types?
              </p>
              <div className="flex gap-3">
                <Button
                  className="flex-1"
                  onClick={() => {
                    setShowCleanPrompt(false);
                    navigate(`/cleaner?tableId=${savedTableId}`);
                  }}
                  data-testid="button-clean-yes"
                >
                  <Zap className="w-4 h-4 mr-2" /> Yes, Clean Data
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => setShowCleanPrompt(false)}
                  data-testid="button-clean-no"
                >
                  No, Skip
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={showZipLogs} onOpenChange={setShowZipLogs}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-auto">
          <DialogHeader>
            <DialogTitle>Job Zip Logs</DialogTitle>
          </DialogHeader>
          {zipLogsData && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                <div className="rounded-lg border p-3 text-center">
                  <div className="text-lg font-bold">{zipLogsData.completedZips}</div>
                  <div className="text-xs text-muted-foreground">Completed</div>
                </div>
                <div className="rounded-lg border p-3 text-center">
                  <div className="text-lg font-bold">{zipLogsData.failedZips}</div>
                  <div className="text-xs text-muted-foreground">Failed</div>
                </div>
                <div className="rounded-lg border p-3 text-center">
                  <div className="text-lg font-bold">{zipLogsData.totalResults}</div>
                  <div className="text-xs text-muted-foreground">Leads Found</div>
                </div>
                <div className="rounded-lg border p-3 text-center">
                  <div className="text-lg font-bold">{zipLogsData.totalZips - zipLogsData.completedZips - zipLogsData.failedZips}</div>
                  <div className="text-xs text-muted-foreground">Remaining</div>
                </div>
              </div>
              {zipLogsData.error && (
                <div className="text-sm text-red-400 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4" /> {zipLogsData.error}
                </div>
              )}
              <div className="space-y-1 max-h-[400px] overflow-auto">
                <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">Per-Zip Details</div>
                {Array.isArray(zipLogsData.zipLogs) && zipLogsData.zipLogs.length > 0 ? (
                  <div className="space-y-1">
                    {zipLogsData.zipLogs.map((log: any, i: number) => (
                      <div key={i} className={`flex items-center justify-between text-xs px-2 py-1.5 rounded ${log.status === "completed" ? "bg-green-500/10" : "bg-red-500/10"}`}>
                        <div className="flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full ${log.status === "completed" ? "bg-green-500" : "bg-red-500"}`} />
                          <span className="font-mono">{log.zip}</span>
                          <span className="text-muted-foreground">{log.leadsFound} leads</span>
                        </div>
                        <div className="flex items-center gap-2">
                          {log.error && <span className="text-red-400 truncate max-w-[200px]">{log.error}</span>}
                          <span className="text-muted-foreground">
                            {(() => {
                              const start = new Date(log.startTime).getTime();
                              const end = new Date(log.endTime).getTime();
                              const secs = Math.round((end - start) / 1000);
                              return secs > 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : `${secs}s`;
                            })()}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">No zip logs available yet.</p>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
