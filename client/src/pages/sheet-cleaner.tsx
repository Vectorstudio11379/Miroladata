import { useState, useCallback, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useLocation, useRoute } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  Sparkles, Upload, Settings2, Play, Eye, Save,
  FileSpreadsheet, AlertTriangle, CheckCircle2, Copy,
  MapPin, Building2, Trash2, ArrowLeft, Loader2, ChevronLeft, ChevronRight, X
} from "lucide-react";
import type { CleaningJob, CleaningJobRow, Table as TableType } from "@shared/schema";

type Step = "list" | "upload" | "configure" | "running" | "results";

export default function SheetCleaner() {
  const [, params] = useRoute("/cleaner/:id");
  const [location, setLocation] = useLocation();
  const { toast } = useToast();
  const [step, setStep] = useState<Step>(params?.id ? "results" : "list");
  const [activeJobId, setActiveJobId] = useState<number | null>(params?.id ? Number(params.id) : null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importingTable, setImportingTable] = useState(false);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const tableId = urlParams.get("tableId");
    if (tableId && !activeJobId && !importingTable) {
      setImportingTable(true);
      window.history.replaceState({}, "", "/cleaner");
      apiRequest("POST", "/api/cleaner/import-from-table", { tableId: Number(tableId) })
        .then(res => res.json())
        .then(data => {
          setActiveJobId(data.job.id);
          setStep("configure");
          toast({ title: "Data imported", description: `${data.rowCount} rows loaded from table. Configure your cleaning options.` });
        })
        .catch(err => {
          toast({ title: "Import failed", description: err.message, variant: "destructive" });
          setStep("list");
        })
        .finally(() => setImportingTable(false));
    }
  }, []);

  if (importingTable) {
    return (
      <div className="h-[60vh] flex items-center justify-center">
        <div className="text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin mx-auto text-primary" />
          <p className="text-sm text-muted-foreground">Importing table data into MiroClean...</p>
        </div>
      </div>
    );
  }

  if (step === "list" && !activeJobId) {
    return <JobListView onSelectJob={(id, status) => {
      setActiveJobId(id);
      if (status === "completed" || status === "failed") setStep("results");
      else if (status === "uploaded" || status === "configured") setStep("configure");
      else setStep("upload");
    }} onNewJob={() => setStep("upload")} />;
  }

  if (step === "upload") {
    return <UploadStep
      jobId={activeJobId}
      onJobCreated={(id) => setActiveJobId(id)}
      onNext={() => setStep("configure")}
      onBack={() => { setActiveJobId(null); setStep("list"); }}
    />;
  }

  if (step === "configure" && activeJobId) {
    return <ConfigureStep
      jobId={activeJobId}
      onNext={() => setStep("running")}
      onBack={() => setStep("upload")}
    />;
  }

  if (step === "running" && activeJobId) {
    return <RunningStep
      jobId={activeJobId}
      onComplete={() => setStep("results")}
    />;
  }

  if (step === "results" && activeJobId) {
    return <ResultsStep
      jobId={activeJobId}
      onBack={() => { setActiveJobId(null); setStep("list"); }}
      onRerun={() => setStep("running")}
    />;
  }

  return null;
}

function JobListView({ onSelectJob, onNewJob }: { onSelectJob: (id: number, status: string) => void; onNewJob: () => void }) {
  const { data: jobs, isLoading } = useQuery<CleaningJob[]>({ queryKey: ["/api/cleaner/jobs"] });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/cleaner/jobs/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaner/jobs"] });
    },
  });

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-cleaner-title">
            <Sparkles className="w-6 h-6 text-primary" />
            MiroClean
          </h1>
          <p className="text-muted-foreground mt-1">Clean CSV files by checking for wrong states, duplicates, and wrong business types</p>
        </div>
        <Button onClick={onNewJob} data-testid="button-new-cleaning-job">
          <Upload className="w-4 h-4 mr-2" />
          New Cleaning Job
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full" />)}
        </div>
      ) : !jobs?.length ? (
        <Card>
          <CardContent className="p-12 text-center">
            <Sparkles className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-1">No cleaning jobs yet</h3>
            <p className="text-muted-foreground mb-4">Upload a CSV to start cleaning your lead data</p>
            <Button onClick={onNewJob} data-testid="button-new-cleaning-job-empty">
              <Upload className="w-4 h-4 mr-2" />
              Start First Job
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {jobs.map(job => (
            <Card
              key={job.id}
              className="cursor-pointer hover:border-primary/50 transition-colors"
              onClick={() => onSelectJob(job.id, job.status)}
              data-testid={`card-job-${job.id}`}
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <FileSpreadsheet className="w-5 h-5 text-muted-foreground" />
                    <div>
                      <p className="font-medium">{job.originalFilename}</p>
                      <div className="flex items-center gap-2 mt-1 text-sm text-muted-foreground">
                        {job.targetState && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{job.targetState}</span>}
                        {job.targetBusinessType && <span className="flex items-center gap-1"><Building2 className="w-3 h-3" />{job.targetBusinessType}</span>}
                        <span>{job.totalRows ?? 0} rows</span>
                        <span>{new Date(job.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {job.status === "completed" && (
                      <div className="flex items-center gap-2 text-sm">
                        <Badge variant="default" className="bg-green-600">{job.cleanRows} clean</Badge>
                        {(job.flaggedRows ?? 0) > 0 && <Badge variant="destructive">{job.flaggedRows} flagged</Badge>}
                      </div>
                    )}
                    <StatusBadge status={job.status} />
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={(e) => { e.stopPropagation(); deleteMutation.mutate(job.id); }}
                      data-testid={`button-delete-job-${job.id}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
    draft: { label: "Draft", variant: "outline" },
    uploaded: { label: "Uploaded", variant: "secondary" },
    configured: { label: "Configured", variant: "secondary" },
    running: { label: "Running", variant: "default" },
    completed: { label: "Completed", variant: "default" },
    failed: { label: "Failed", variant: "destructive" },
  };
  const info = map[status] || { label: status, variant: "outline" as const };
  return <Badge variant={info.variant} data-testid={`badge-status-${status}`}>{info.label}</Badge>;
}

function UploadStep({ jobId, onJobCreated, onNext, onBack }: {
  jobId: number | null;
  onJobCreated: (id: number) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const { toast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [rowCount, setRowCount] = useState(0);
  const [uploaded, setUploaded] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) setFile(f);
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    try {
      let jid = jobId;
      if (!jid) {
        const res = await apiRequest("POST", "/api/cleaner/jobs", { originalFilename: file.name });
        const job = await res.json();
        jid = job.id;
        onJobCreated(job.id);
      }

      const formData = new FormData();
      formData.append("file", file);

      const uploadRes = await fetch(`/api/cleaner/jobs/${jid}/upload`, {
        method: "POST",
        body: formData,
        credentials: "include",
      });

      if (!uploadRes.ok) {
        const err = await uploadRes.json();
        throw new Error(err.message || "Upload failed");
      }

      const result = await uploadRes.json();
      setCsvHeaders(result.csvHeaders || []);
      setRowCount(result.rowCount || 0);
      setUploaded(true);
      queryClient.invalidateQueries({ queryKey: ["/api/cleaner/jobs"] });
      toast({ title: "File uploaded", description: `${result.rowCount} rows parsed` });
    } catch (err: any) {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={onBack} data-testid="button-back-upload">
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div>
          <h1 className="text-xl font-bold">Step 1: Upload CSV</h1>
          <p className="text-sm text-muted-foreground">Upload the CSV file you want to clean</p>
        </div>
      </div>

      <StepIndicator current={0} />

      <Card>
        <CardContent className="p-6 space-y-4">
          <div
            className="border-2 border-dashed rounded-lg p-8 text-center cursor-pointer hover:border-primary/50 transition-colors"
            onClick={() => fileInputRef.current?.click()}
            data-testid="dropzone-upload"
          >
            <Upload className="w-10 h-10 mx-auto text-muted-foreground mb-3" />
            <p className="font-medium">{file ? file.name : "Click to select CSV file"}</p>
            <p className="text-sm text-muted-foreground mt-1">
              {file ? `${(file.size / 1024).toFixed(1)} KB` : "Supports .csv files up to 50MB"}
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={handleFileSelect}
            data-testid="input-file-upload"
          />

          {uploaded && (
            <div className="bg-green-500/10 border border-green-500/20 rounded-lg p-4 flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-green-500" />
              <div>
                <p className="font-medium text-green-500">File uploaded successfully</p>
                <p className="text-sm text-muted-foreground">{rowCount} rows · {csvHeaders.length} columns detected</p>
              </div>
            </div>
          )}

          <div className="flex gap-3 justify-end">
            {!uploaded ? (
              <Button
                onClick={handleUpload}
                disabled={!file || uploading}
                data-testid="button-upload-csv"
              >
                {uploading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Uploading...</> : <><Upload className="w-4 h-4 mr-2" />Upload</>}
              </Button>
            ) : (
              <Button onClick={onNext} data-testid="button-next-configure">
                Next: Configure Checks
                <ChevronRight className="w-4 h-4 ml-2" />
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function ConfigureStep({ jobId, onNext, onBack }: { jobId: number; onNext: () => void; onBack: () => void }) {
  const { toast } = useToast();
  const { data: job } = useQuery<CleaningJob>({ queryKey: ["/api/cleaner/jobs", jobId] });

  const [targetState, setTargetState] = useState("");
  const [targetBusinessType, setTargetBusinessType] = useState("");
  const [checkWrongState, setCheckWrongState] = useState(true);
  const [checkDuplicates, setCheckDuplicates] = useState(true);
  const [checkWrongBusiness, setCheckWrongBusiness] = useState(true);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (job && !initialized) {
      if (job.targetState) setTargetState(job.targetState);
      if (job.targetBusinessType) setTargetBusinessType(job.targetBusinessType);
      const checks = job.checksEnabled as any;
      if (checks) {
        setCheckWrongState(checks.wrongState ?? true);
        setCheckDuplicates(checks.duplicates ?? true);
        setCheckWrongBusiness(checks.wrongBusinessType ?? true);
      }
      setInitialized(true);
    }
  }, [job, initialized]);

  const configureMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("PATCH", `/api/cleaner/jobs/${jobId}/configure`, {
        targetState,
        targetBusinessType,
        checksEnabled: { wrongState: checkWrongState, duplicates: checkDuplicates, wrongBusinessType: checkWrongBusiness },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cleaner/jobs", jobId] });
      toast({ title: "Configuration saved" });
      onNext();
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={onBack} data-testid="button-back-configure">
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div>
          <h1 className="text-xl font-bold">Step 2: Configure Checks</h1>
          <p className="text-sm text-muted-foreground">
            {job?.originalFilename} · {job?.totalRows ?? 0} rows
          </p>
        </div>
      </div>

      <StepIndicator current={1} />

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Target Criteria</CardTitle>
          <CardDescription>Set the expected state and business type for this data</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Target State</Label>
              <Input
                value={targetState}
                onChange={(e) => setTargetState(e.target.value)}
                placeholder="e.g., New Jersey"
                data-testid="input-target-state"
              />
            </div>
            <div className="space-y-2">
              <Label>Target Business Type</Label>
              <Input
                value={targetBusinessType}
                onChange={(e) => setTargetBusinessType(e.target.value)}
                placeholder="e.g., GYM, RESTAURANT"
                data-testid="input-target-business-type"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Checks to Run</CardTitle>
          <CardDescription>Select which cleaning checks to apply</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex items-center gap-3 p-3 rounded-lg border cursor-pointer hover:bg-accent/50">
            <Checkbox
              checked={checkWrongState}
              onCheckedChange={(c) => setCheckWrongState(!!c)}
              data-testid="checkbox-wrong-state"
            />
            <div>
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-orange-500" />
                <span className="font-medium">Wrong State Check</span>
              </div>
              <p className="text-sm text-muted-foreground mt-0.5">Flag rows where the state doesn't match the target</p>
            </div>
          </label>

          <label className="flex items-center gap-3 p-3 rounded-lg border cursor-pointer hover:bg-accent/50">
            <Checkbox
              checked={checkDuplicates}
              onCheckedChange={(c) => setCheckDuplicates(!!c)}
              data-testid="checkbox-duplicates"
            />
            <div>
              <div className="flex items-center gap-2">
                <Copy className="w-4 h-4 text-blue-500" />
                <span className="font-medium">Duplicate Detection</span>
              </div>
              <p className="text-sm text-muted-foreground mt-0.5">Find duplicate entries with multi-location awareness</p>
            </div>
          </label>

          <label className="flex items-center gap-3 p-3 rounded-lg border cursor-pointer hover:bg-accent/50">
            <Checkbox
              checked={checkWrongBusiness}
              onCheckedChange={(c) => setCheckWrongBusiness(!!c)}
              data-testid="checkbox-wrong-business"
            />
            <div>
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-purple-500" />
                <span className="font-medium">Wrong Business Type</span>
              </div>
              <p className="text-sm text-muted-foreground mt-0.5">Flag businesses that don't match the target type using keyword analysis</p>
            </div>
          </label>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button
          onClick={() => configureMutation.mutate()}
          disabled={configureMutation.isPending || (!checkWrongState && !checkDuplicates && !checkWrongBusiness)}
          data-testid="button-run-cleaner"
        >
          {configureMutation.isPending ? (
            <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Saving...</>
          ) : (
            <><Play className="w-4 h-4 mr-2" />Run Cleaner</>
          )}
        </Button>
      </div>
    </div>
  );
}

function RunningStep({ jobId, onComplete }: { jobId: number; onComplete: () => void }) {
  const { toast } = useToast();
  const [progress, setProgress] = useState<{ processed: number; total: number; cleanCount: number; flaggedCount: number; status: string }>({
    processed: 0, total: 0, cleanCount: 0, flaggedCount: 0, status: "starting",
  });
  const startedRef = useRef(false);
  const completedRef = useRef(false);

  const handleComplete = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    queryClient.removeQueries({ queryKey: ["/api/cleaner/jobs", jobId, "rows"] });
    queryClient.removeQueries({ queryKey: ["/api/cleaner/jobs", jobId] });
    queryClient.removeQueries({ queryKey: [`/api/cleaner/jobs/${jobId}/counts`] });
    queryClient.invalidateQueries({ queryKey: ["/api/cleaner/jobs"] });
    onComplete();
  }, [jobId, onComplete]);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    apiRequest("POST", `/api/cleaner/jobs/${jobId}/run`)
      .then(r => r.json())
      .then(data => {
        if (data.status === "running") {
          setProgress(p => ({ ...p, status: "running" }));
        }
      })
      .catch((err: any) => {
        if (err?.message?.includes("already running")) {
          setProgress(p => ({ ...p, status: "running" }));
        } else {
          toast({ title: "Failed to start cleaner", description: err.message, variant: "destructive" });
          handleComplete();
        }
      });
  }, [jobId, handleComplete, toast]);

  useEffect(() => {
    const es = new EventSource("/api/events", { withCredentials: true });
    const handler = (e: MessageEvent) => {
      try {
        const data = JSON.parse(e.data);
        if (data.jobId === jobId) {
          setProgress({ processed: data.processed, total: data.total, cleanCount: data.cleanCount, flaggedCount: data.flaggedCount, status: data.status });
          if (data.status === "completed" || data.status === "failed" || data.status === "cancelled") {
            if (data.status === "failed") {
              toast({ title: "Cleaner job failed", variant: "destructive" });
            }
            if (data.status === "cancelled") {
              toast({ title: "Cleaner job cancelled" });
            }
            handleComplete();
          }
        }
      } catch {}
    };
    es.addEventListener("cleaner_job_progress", handler);
    return () => { es.removeEventListener("cleaner_job_progress", handler); es.close(); };
  }, [jobId, handleComplete, toast]);

  useEffect(() => {
    const interval = setInterval(async () => {
      if (completedRef.current) return;
      try {
        const res = await fetch(`/api/cleaner/jobs/${jobId}/progress`, { credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          setProgress({ processed: data.processed, total: data.total, cleanCount: data.cleanCount, flaggedCount: data.flaggedCount, status: data.status });
          if (data.status === "completed" || data.status === "failed" || data.status === "cancelled") {
            handleComplete();
          }
        }
      } catch {}
    }, 3000);
    return () => clearInterval(interval);
  }, [jobId, handleComplete]);

  const cancelMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/cleaner/jobs/${jobId}/cancel`);
      return res.json();
    },
  });

  const pct = progress.total > 0 ? Math.round((progress.processed / progress.total) * 100) : 0;

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-3xl mx-auto">
      <Card>
        <CardContent className="p-8 sm:p-12 text-center">
          <Loader2 className="w-12 h-12 mx-auto text-primary animate-spin mb-4" />
          <h2 className="text-xl font-bold mb-2" data-testid="text-running-title">Running Cleaner</h2>
          <p className="text-muted-foreground mb-4">Checking rows for wrong state, duplicates, and business type mismatches...</p>

          {progress.total > 0 && (
            <div className="space-y-3 mb-4" data-testid="cleaner-progress">
              <div className="w-full bg-muted rounded-full h-3 overflow-hidden">
                <div
                  className="bg-primary h-3 rounded-full transition-all duration-500"
                  style={{ width: `${pct}%` }}
                  data-testid="progress-bar"
                />
              </div>
              <p className="text-sm font-medium" data-testid="text-progress">
                {progress.processed.toLocaleString()} / {progress.total.toLocaleString()} rows ({pct}%)
              </p>
              <div className="flex justify-center gap-4 text-sm text-muted-foreground">
                <span className="flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-green-500" />
                  {progress.cleanCount.toLocaleString()} clean
                </span>
                <span className="flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-yellow-500" />
                  {progress.flaggedCount.toLocaleString()} flagged
                </span>
              </div>
            </div>
          )}

          {progress.total === 0 && (
            <p className="text-sm text-muted-foreground mb-4">Preparing to process rows...</p>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => cancelMutation.mutate()}
            disabled={cancelMutation.isPending || completedRef.current}
            data-testid="button-cancel-cleaner"
          >
            <X className="w-4 h-4 mr-1" />
            Cancel
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function ResultsStep({ jobId, onBack, onRerun }: { jobId: number; onBack: () => void; onRerun: () => void }) {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { data: job, isLoading: jobLoading } = useQuery<CleaningJob>({
    queryKey: ["/api/cleaner/jobs", jobId],
    staleTime: 0,
    refetchOnMount: "always",
  });
  const { data: liveCounts } = useQuery<{ clean: number; flagged: number; wrongState: number; duplicates: number; wrongBusiness: number }>({
    queryKey: [`/api/cleaner/jobs/${jobId}/counts`],
    enabled: !!job && job.status === "completed",
    staleTime: 0,
    refetchOnMount: "always",
  });
  const [viewFilter, setViewFilter] = useState<string>("all");
  const [bucketFilter, setBucketFilter] = useState<string>("");
  const [page, setPage] = useState(1);
  const pageSize = 1000;
  const [bulkDeleteTarget, setBulkDeleteTarget] = useState<string | null>(null);

  const rowsQueryKey = ["/api/cleaner/jobs", jobId, "rows", viewFilter, bucketFilter, page];
  const { data: rowsData, isLoading: rowsLoading } = useQuery<{
    rows: CleaningJobRow[];
    total: number;
    totalPages: number;
  }>({
    queryKey: rowsQueryKey,
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (viewFilter === "clean") params.set("status", "clean");
      if (viewFilter === "flagged") params.set("status", "flagged");
      if (bucketFilter) params.set("bucket", bucketFilter);
      const res = await fetch(`/api/cleaner/jobs/${jobId}/rows?${params}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch rows");
      return res.json();
    },
  });

  const [showSave, setShowSave] = useState(false);
  const [saveAction, setSaveAction] = useState<"create" | "append">("create");
  const [saveName, setSaveName] = useState("");
  const [saveCategory, setSaveCategory] = useState("STATE_SHEET");
  const [existingTableId, setExistingTableId] = useState<number | null>(null);

  const { data: existingTables } = useQuery<TableType[]>({
    queryKey: ["/api/data-sheets/tables"],
    queryFn: async () => {
      const res = await fetch("/api/data-sheets/tables", { credentials: "include" });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    enabled: showSave,
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/cleaner/jobs/${jobId}/save`, {
        action: saveAction,
        sheetName: saveName,
        existingTableId,
        sheetCategory: saveCategory,
      });
      return res.json();
    },
    onSuccess: (data: any) => {
      toast({ title: "Saved!", description: `${data.rowsInserted} clean rows saved to sheet` });
      queryClient.invalidateQueries({ queryKey: ["/api/data-sheets/tables"] });
      setShowSave(false);
      if (data.table) {
        setLocation(`/sections/${data.table.sectionId}/tables/${data.table.id}`);
      }
    },
    onError: (err: any) => {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/cleaner/jobs", jobId, "rows"] });
    queryClient.invalidateQueries({ queryKey: [`/api/cleaner/jobs/${jobId}/counts`] });
    queryClient.invalidateQueries({ queryKey: ["/api/cleaner/jobs", jobId] });
  };

  const removeRowMutation = useMutation({
    mutationFn: async (rowId: number) => {
      const res = await apiRequest("DELETE", `/api/cleaner/jobs/${jobId}/rows/${rowId}`);
      return res.json();
    },
    onSuccess: () => {
      invalidateAll();
      toast({ title: "Row removed" });
    },
    onError: (err: any) => {
      toast({ title: "Failed to remove row", description: err.message, variant: "destructive" });
    },
  });

  const bulkRemoveMutation = useMutation({
    mutationFn: async (bucket: string) => {
      const res = await apiRequest("DELETE", `/api/cleaner/jobs/${jobId}/rows/bulk/${bucket}`);
      return res.json();
    },
    onSuccess: (data: any) => {
      invalidateAll();
      setBulkDeleteTarget(null);
      toast({ title: "Rows removed", description: `${data.deleted} rows removed` });
    },
    onError: (err: any) => {
      toast({ title: "Failed to remove rows", description: err.message, variant: "destructive" });
      setBulkDeleteTarget(null);
    },
  });

  const bulkDeleteLabels: Record<string, string> = {
    flagged: "All Flagged Rows",
    wrong_state: "All Wrong State Rows",
    duplicate: "All Duplicate Rows",
    wrong_business_type: "All Wrong Business Type Rows",
  };

  if (jobLoading) {
    return <div className="p-3 sm:p-4 md:p-6 max-w-5xl mx-auto"><Skeleton className="h-96 w-full" /></div>;
  }

  if (!job) return null;

  const columns = (job.columns as string[]) || [];

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6" style={{ maxWidth: "100%", width: "100%" }}>
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} data-testid="button-back-results">
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-xl font-bold">{job.originalFilename}</h1>
            <p className="text-sm text-muted-foreground">
              {job.targetState && <><MapPin className="w-3 h-3 inline mr-1" />{job.targetState}</>}
              {job.targetBusinessType && <> · <Building2 className="w-3 h-3 inline mr-1" />{job.targetBusinessType}</>}
            </p>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" onClick={onRerun} data-testid="button-rerun">
            <Play className="w-4 h-4 mr-2" />
            Re-run
          </Button>
          <Button onClick={() => { setShowSave(true); setSaveName(`${job.originalFilename.replace('.csv', '')} - Clean`); }} data-testid="button-save-clean">
            <Save className="w-4 h-4 mr-2" />
            Save Clean Rows
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard label="Total Rows" value={liveCounts ? (liveCounts.clean + liveCounts.flagged) : (job.totalRows ?? 0)} icon={<FileSpreadsheet className="w-4 h-4" />} />
        <StatCard label="Clean" value={liveCounts?.clean ?? job.cleanRows ?? 0} icon={<CheckCircle2 className="w-4 h-4 text-green-500" />} color="text-green-500" />
        <StatCard label="Flagged" value={liveCounts?.flagged ?? job.flaggedRows ?? 0} icon={<AlertTriangle className="w-4 h-4 text-red-500" />} color="text-red-500" />
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <Button
          size="sm"
          variant={viewFilter === "all" ? "default" : "outline"}
          onClick={() => { setViewFilter("all"); setBucketFilter(""); setPage(1); }}
          data-testid="filter-all"
        >
          All ({liveCounts ? (liveCounts.clean + liveCounts.flagged) : (job.totalRows ?? 0)})
        </Button>
        <Button
          size="sm"
          variant={viewFilter === "clean" ? "default" : "outline"}
          onClick={() => { setViewFilter("clean"); setBucketFilter(""); setPage(1); }}
          data-testid="filter-clean"
        >
          <CheckCircle2 className="w-3 h-3 mr-1" />
          Clean ({liveCounts?.clean ?? job.cleanRows ?? 0})
        </Button>
        <Button
          size="sm"
          variant={viewFilter === "flagged" && !bucketFilter ? "default" : "outline"}
          onClick={() => { setViewFilter("flagged"); setBucketFilter(""); setPage(1); }}
          data-testid="filter-flagged"
        >
          <AlertTriangle className="w-3 h-3 mr-1" />
          Flagged ({liveCounts?.flagged ?? job.flaggedRows ?? 0})
        </Button>

        <span className="text-muted-foreground px-1">|</span>

        <Button
          size="sm"
          variant={bucketFilter === "wrong_state" ? "default" : "outline"}
          onClick={() => { setViewFilter("flagged"); setBucketFilter("wrong_state"); setPage(1); }}
          data-testid="filter-wrong-state"
        >
          <MapPin className="w-3 h-3 mr-1 text-orange-500" />
          Wrong State ({liveCounts?.wrongState ?? 0})
        </Button>
        <Button
          size="sm"
          variant={bucketFilter === "duplicate" ? "default" : "outline"}
          onClick={() => { setViewFilter("flagged"); setBucketFilter("duplicate"); setPage(1); }}
          data-testid="filter-duplicates"
        >
          <Copy className="w-3 h-3 mr-1 text-blue-500" />
          Duplicates ({liveCounts?.duplicates ?? 0})
        </Button>
        <Button
          size="sm"
          variant={bucketFilter === "wrong_business_type" ? "default" : "outline"}
          onClick={() => { setViewFilter("flagged"); setBucketFilter("wrong_business_type"); setPage(1); }}
          data-testid="filter-wrong-business"
        >
          <Building2 className="w-3 h-3 mr-1 text-purple-500" />
          Wrong Business ({liveCounts?.wrongBusiness ?? 0})
        </Button>
      </div>

      {liveCounts && liveCounts.flagged > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm text-muted-foreground font-medium mr-1">Remove:</span>
          {liveCounts.duplicates > 0 && (
            <Button size="sm" variant="outline" className="text-blue-500 border-blue-500/30 hover:bg-blue-500/10"
              onClick={() => setBulkDeleteTarget("duplicate")} data-testid="button-remove-duplicates">
              <Trash2 className="w-3 h-3 mr-1" />All Duplicates ({liveCounts.duplicates})
            </Button>
          )}
          {liveCounts.wrongState > 0 && (
            <Button size="sm" variant="outline" className="text-orange-500 border-orange-500/30 hover:bg-orange-500/10"
              onClick={() => setBulkDeleteTarget("wrong_state")} data-testid="button-remove-wrong-state">
              <Trash2 className="w-3 h-3 mr-1" />All Wrong State ({liveCounts.wrongState})
            </Button>
          )}
          {liveCounts.wrongBusiness > 0 && (
            <Button size="sm" variant="outline" className="text-purple-500 border-purple-500/30 hover:bg-purple-500/10"
              onClick={() => setBulkDeleteTarget("wrong_business_type")} data-testid="button-remove-wrong-business">
              <Trash2 className="w-3 h-3 mr-1" />All Wrong Business ({liveCounts.wrongBusiness})
            </Button>
          )}
          <Button size="sm" variant="outline" className="text-red-500 border-red-500/30 hover:bg-red-500/10"
            onClick={() => setBulkDeleteTarget("flagged")} data-testid="button-remove-all-flagged">
            <Trash2 className="w-3 h-3 mr-1" />All Flagged ({liveCounts.flagged})
          </Button>
        </div>
      )}

      <Card className="overflow-hidden">
        <div
          className="overflow-x-auto border-b border-border"
          style={{ maxWidth: "100%", overflowY: "hidden" }}
          onScroll={(e) => {
            const target = e.currentTarget;
            const sibling = target.nextElementSibling as HTMLElement | null;
            if (sibling) sibling.scrollLeft = target.scrollLeft;
          }}
          data-testid="top-scrollbar"
        >
          <div style={{ height: "12px", minWidth: `${columns.length * 200 + 350}px` }} />
        </div>
        <div
          className="overflow-x-auto"
          style={{ maxWidth: "100%", WebkitOverflowScrolling: "touch" }}
          onScroll={(e) => {
            const target = e.currentTarget;
            const sibling = target.previousElementSibling as HTMLElement | null;
            if (sibling) sibling.scrollLeft = target.scrollLeft;
          }}
        >
          <table className="text-sm" style={{ minWidth: `${columns.length * 200 + 350}px` }} data-testid="table-cleaner-results">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left p-3 font-medium" style={{ minWidth: "40px", width: "40px" }}></th>
                <th className="text-left p-3 font-medium" style={{ minWidth: "50px", width: "50px" }}>#</th>
                <th className="text-left p-3 font-medium" style={{ minWidth: "90px", width: "90px" }}>Status</th>
                <th className="text-left p-3 font-medium" style={{ minWidth: "130px", width: "130px" }}>Issues</th>
                {columns.map(col => (
                  <th key={col} className="text-left p-3 font-medium whitespace-nowrap" style={{ minWidth: "200px" }}>{col}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rowsLoading ? (
                Array.from({ length: 10 }).map((_, i) => (
                  <tr key={i} className="border-b">
                    <td colSpan={columns.length + 4} className="p-3"><Skeleton className="h-5 w-full" /></td>
                  </tr>
                ))
              ) : !rowsData?.rows?.length ? (
                <tr>
                  <td colSpan={columns.length + 4} className="p-8 text-center text-muted-foreground">
                    No rows match the current filter
                  </td>
                </tr>
              ) : (
                rowsData.rows.map((row, idx) => (
                  <tr key={row.id} className="border-b hover:bg-muted/30" data-testid={`row-cleaner-${row.id}`}>
                    <td className="p-2" style={{ minWidth: "40px" }}>
                      <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-red-500"
                        onClick={() => removeRowMutation.mutate(row.id)}
                        disabled={removeRowMutation.isPending}
                        data-testid={`button-remove-row-${row.id}`}>
                        <X className="w-3.5 h-3.5" />
                      </Button>
                    </td>
                    <td className="p-3 text-muted-foreground" style={{ minWidth: "50px" }}>{(page - 1) * pageSize + idx + 1}</td>
                    <td className="p-3" style={{ minWidth: "90px" }}>
                      {row.resultStatus === "clean" ? (
                        <Badge variant="outline" className="text-green-500 border-green-500/30">Clean</Badge>
                      ) : (
                        <Badge variant="destructive">Flagged</Badge>
                      )}
                    </td>
                    <td className="p-3" style={{ minWidth: "130px" }}>
                      {(row.reasons as any[])?.map((r: any, i: number) => (
                        <div key={i} className="text-xs mb-1">
                          <Badge variant="outline" className={
                            r.type === "wrong_state" ? "text-orange-500 border-orange-500/30" :
                            r.type.includes("duplicate") ? "text-blue-500 border-blue-500/30" :
                            "text-purple-500 border-purple-500/30"
                          }>
                            {r.type === "wrong_state" ? "Wrong State" :
                             r.type.includes("duplicate") ? "Duplicate" :
                             "Wrong Biz Type"}
                          </Badge>
                        </div>
                      )) || null}
                    </td>
                    {columns.map(col => {
                      const cellValue = (row.data as Record<string, string>)?.[col] || "";
                      return (
                        <td key={col} className="p-3" style={{ minWidth: "200px" }} title={cellValue}>
                          <span className="block whitespace-nowrap">{cellValue}</span>
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {rowsData && rowsData.totalPages > 1 && (
          <div className="flex items-center justify-between p-3 border-t">
            <p className="text-sm text-muted-foreground">
              Showing {(page - 1) * pageSize + 1}-{Math.min(page * pageSize, rowsData.total)} of {rowsData.total}
            </p>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(p => p - 1)} data-testid="button-prev-page">
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button size="sm" variant="outline" disabled={page >= rowsData.totalPages} onClick={() => setPage(p => p + 1)} data-testid="button-next-page">
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      {showSave && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setShowSave(false)}>
          <Card className="w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <CardHeader>
              <CardTitle>Save Clean Rows</CardTitle>
              <CardDescription>{job.cleanRows ?? 0} clean rows will be saved</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant={saveAction === "create" ? "default" : "outline"}
                  onClick={() => setSaveAction("create")}
                  data-testid="button-save-create"
                >
                  Create New Sheet
                </Button>
                <Button
                  size="sm"
                  variant={saveAction === "append" ? "default" : "outline"}
                  onClick={() => setSaveAction("append")}
                  data-testid="button-save-append"
                >
                  Append to Existing
                </Button>
              </div>

              {saveAction === "create" ? (
                <>
                  <div className="space-y-2">
                    <Label>Sheet Name</Label>
                    <Input
                      value={saveName}
                      onChange={(e) => setSaveName(e.target.value)}
                      placeholder="Sheet name"
                      data-testid="input-save-sheet-name"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Category</Label>
                    <Select value={saveCategory} onValueChange={setSaveCategory}>
                      <SelectTrigger data-testid="select-save-category">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="STATE_SHEET">State Data Sheet</SelectItem>
                        <SelectItem value="BUSINESS_SHEET">Business Data Sheet</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </>
              ) : (
                <div className="space-y-2">
                  <Label>Select Sheet</Label>
                  <Select value={existingTableId?.toString() ?? ""} onValueChange={(v) => setExistingTableId(Number(v))}>
                    <SelectTrigger data-testid="select-existing-table">
                      <SelectValue placeholder="Choose a sheet" />
                    </SelectTrigger>
                    <SelectContent>
                      {(existingTables || []).map(t => (
                        <SelectItem key={t.id} value={t.id.toString()}>{t.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="flex gap-2 justify-end">
                <Button variant="outline" onClick={() => setShowSave(false)} data-testid="button-cancel-save">Cancel</Button>
                <Button
                  onClick={() => saveMutation.mutate()}
                  disabled={saveMutation.isPending || (saveAction === "create" && !saveName.trim()) || (saveAction === "append" && !existingTableId)}
                  data-testid="button-confirm-save"
                >
                  {saveMutation.isPending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Saving...</> : <><Save className="w-4 h-4 mr-2" />Save</>}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <Dialog open={bulkDeleteTarget !== null} onOpenChange={() => setBulkDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {bulkDeleteLabels[bulkDeleteTarget || ""] || "Rows"}?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This will permanently remove {bulkDeleteTarget === "flagged"
              ? `all ${liveCounts?.flagged ?? 0} flagged rows`
              : bulkDeleteTarget === "wrong_state"
              ? `all ${liveCounts?.wrongState ?? 0} wrong state rows`
              : bulkDeleteTarget === "duplicate"
              ? `all ${liveCounts?.duplicates ?? 0} duplicate rows`
              : `all ${liveCounts?.wrongBusiness ?? 0} wrong business type rows`
            } from this cleaning job. This cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkDeleteTarget(null)} data-testid="button-cancel-bulk-delete">Cancel</Button>
            <Button variant="destructive"
              onClick={() => bulkDeleteTarget && bulkRemoveMutation.mutate(bulkDeleteTarget)}
              disabled={bulkRemoveMutation.isPending}
              data-testid="button-confirm-bulk-delete">
              {bulkRemoveMutation.isPending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Removing...</> : <><Trash2 className="w-4 h-4 mr-2" />Remove</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatCard({ label, value, icon, color }: { label: string; value: number; icon: React.ReactNode; color?: string }) {
  return (
    <Card>
      <CardContent className="p-4 flex items-center gap-3">
        {icon}
        <div>
          <p className={`text-xl font-bold ${color || ""}`}>{value}</p>
          <p className="text-xs text-muted-foreground">{label}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function StepIndicator({ current }: { current: number }) {
  const steps = ["Upload", "Configure", "Run", "Results"];
  return (
    <div className="flex items-center gap-2 flex-wrap" data-testid="step-indicator">
      {steps.map((step, i) => (
        <div key={step} className="flex items-center gap-2">
          <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
            i === current ? "bg-primary text-primary-foreground" :
            i < current ? "bg-green-500 text-white" :
            "bg-muted text-muted-foreground"
          }`}>
            {i < current ? <CheckCircle2 className="w-4 h-4" /> : i + 1}
          </div>
          <span className={`text-sm ${i === current ? "font-medium" : "text-muted-foreground"}`}>{step}</span>
          {i < steps.length - 1 && <div className="w-8 h-px bg-border" />}
        </div>
      ))}
    </div>
  );
}
