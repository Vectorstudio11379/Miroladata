import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { HrInterview } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Upload, Search, UserSearch, Video, Trash2, Edit, X, ChevronDown, ChevronUp,
  Phone, Mail, MapPin, Briefcase, Clock, Loader2, CheckCircle, AlertCircle, FileText,
  RefreshCw, Info
} from "lucide-react";

const US_STATES = [
  "Alabama","Alaska","Arizona","Arkansas","California","Colorado","Connecticut","Delaware",
  "Florida","Georgia","Hawaii","Idaho","Illinois","Indiana","Iowa","Kansas","Kentucky",
  "Louisiana","Maine","Maryland","Massachusetts","Michigan","Minnesota","Mississippi",
  "Missouri","Montana","Nebraska","Nevada","New Hampshire","New Jersey","New Mexico",
  "New York","North Carolina","North Dakota","Ohio","Oklahoma","Oregon","Pennsylvania",
  "Rhode Island","South Carolina","South Dakota","Tennessee","Texas","Utah","Vermont",
  "Virginia","Washington","West Virginia","Wisconsin","Wyoming"
];

const NIGERIAN_STATES = [
  "Abia","Adamawa","Akwa Ibom","Anambra","Bauchi","Bayelsa","Benue","Borno",
  "Cross River","Delta","Ebonyi","Edo","Ekiti","Enugu","FCT","Gombe","Imo",
  "Jigawa","Kaduna","Kano","Katsina","Kebbi","Kogi","Kwara","Lagos","Nasarawa",
  "Niger","Ogun","Ondo","Osun","Oyo","Plateau","Rivers","Sokoto","Taraba",
  "Yobe","Zamfara"
];

const COUNTRY_OPTIONS = [
  { value: "USA", label: "United States" },
  { value: "Nigeria", label: "Nigeria" },
];

function getStatesForCountry(country: string) {
  if (country === "Nigeria") return NIGERIAN_STATES;
  if (country === "USA") return US_STATES;
  return [];
}

const GENDER_OPTIONS = ["Male", "Female", "Other", "Prefer not to say"];

function AiStatusBadge({ status }: { status: string }) {
  switch (status) {
    case "completed":
      return <Badge className="bg-green-600/20 text-green-400 border-green-600/30" data-testid="badge-ai-completed"><CheckCircle className="w-3 h-3 mr-1" />AI Complete</Badge>;
    case "processing":
      return <Badge className="bg-yellow-600/20 text-yellow-400 border-yellow-600/30" data-testid="badge-ai-processing"><Loader2 className="w-3 h-3 mr-1 animate-spin" />Processing</Badge>;
    case "failed":
      return <Badge className="bg-red-600/20 text-red-400 border-red-600/30" data-testid="badge-ai-failed"><AlertCircle className="w-3 h-3 mr-1" />AI Failed</Badge>;
    default:
      return <Badge className="bg-gray-600/20 text-gray-400 border-gray-600/30" data-testid="badge-ai-pending"><Clock className="w-3 h-3 mr-1" />Pending</Badge>;
  }
}

export default function HrInterviewsPage() {
  const { toast } = useToast();
  const [showUpload, setShowUpload] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [searchName, setSearchName] = useState("");
  const [filterGender, setFilterGender] = useState("");
  const [filterState, setFilterState] = useState("");
  const [filterPosition, setFilterPosition] = useState("");

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadForm, setUploadForm] = useState({
    candidateName: "", candidateAge: "", candidateGender: "",
    candidateCountry: "", candidateCity: "", candidateState: "", candidatePhone: "",
    candidateEmail: "", position: "", notes: "",
  });

  const [reprocessingIds, setReprocessingIds] = useState<Set<number>>(new Set());

  const [editForm, setEditForm] = useState({
    candidateName: "", candidateAge: "", candidateGender: "",
    candidateCountry: "", candidateCity: "", candidateState: "", candidatePhone: "",
    candidateEmail: "", position: "", notes: "",
  });

  const queryParams = new URLSearchParams();
  if (searchName) queryParams.set("candidateName", searchName);
  if (filterGender) queryParams.set("candidateGender", filterGender);
  if (filterState) queryParams.set("candidateState", filterState);
  if (filterPosition) queryParams.set("position", filterPosition);
  const queryString = queryParams.toString();

  const { data: interviews, isLoading, error } = useQuery<HrInterview[]>({
    queryKey: ["/api/hr-interviews", queryString],
    queryFn: async () => {
      const r = await fetch(`/api/hr-interviews${queryString ? `?${queryString}` : ""}`, { credentials: "include" });
      if (!r.ok) {
        const err = await r.json().catch(() => ({ message: "Failed to load interviews" }));
        throw new Error(err.message || "Failed to load interviews");
      }
      return r.json();
    },
    refetchInterval: 10000,
  });

  const CHUNK_SIZE = 5 * 1024 * 1024;

  const sendChunkWithRetry = async (uploadId: string, chunkIndex: number, chunkBlob: Blob, maxRetries = 3): Promise<void> => {
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        const formData = new FormData();
        formData.append("chunk", chunkBlob, "chunk");
        formData.append("uploadId", uploadId);
        formData.append("chunkIndex", String(chunkIndex));
        const res = await fetch("/api/hr-interviews/upload-chunk", {
          method: "POST",
          credentials: "include",
          body: formData,
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.message || `Chunk upload failed (${res.status})`);
        }
        return;
      } catch (err) {
        if (attempt === maxRetries - 1) throw err;
        await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
  };

  const chunkedUpload = async (file: File) => {
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
    setUploadProgress(0);

    const initRes = await fetch("/api/hr-interviews/init-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        fileName: file.name,
        fileSize: file.size,
        totalChunks,
        ...uploadForm,
      }),
    });
    if (!initRes.ok) {
      const data = await initRes.json().catch(() => ({}));
      throw new Error(data.message || "Failed to start upload");
    }
    const { uploadId } = await initRes.json();

    for (let i = 0; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE;
      const end = Math.min(start + CHUNK_SIZE, file.size);
      const chunk = file.slice(start, end);
      await sendChunkWithRetry(uploadId, i, chunk);
      setUploadProgress(Math.round(((i + 1) / totalChunks) * 100));
    }

    const completeRes = await fetch("/api/hr-interviews/complete-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ uploadId }),
    });
    if (!completeRes.ok) {
      const data = await completeRes.json().catch(() => ({}));
      throw new Error(data.message || "Failed to finalize upload");
    }
    return completeRes.json();
  };

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!uploadFile) throw new Error("No file selected");
      if (uploadFile.size > 50 * 1024 * 1024) {
        return chunkedUpload(uploadFile);
      }
      setUploadProgress(null);
      const formData = new FormData();
      formData.append("video", uploadFile);
      Object.entries(uploadForm).forEach(([k, v]) => { if (v) formData.append(k, v); });
      const res = await fetch("/api/hr-interviews", { method: "POST", body: formData, credentials: "include" });
      if (!res.ok) { const err = await res.json().catch(() => ({ message: "Upload failed" })); throw new Error(err.message || "Upload failed"); }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/hr-interviews"] });
      setShowUpload(false);
      setUploadFile(null);
      setUploadProgress(null);
      setUploadForm({ candidateName: "", candidateAge: "", candidateGender: "", candidateCountry: "", candidateCity: "", candidateState: "", candidatePhone: "", candidateEmail: "", position: "", notes: "" });
      toast({ title: "Interview uploaded", description: "AI transcription has started in the background." });
    },
    onError: (err: Error) => {
      setUploadProgress(null);
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: any }) => {
      const res = await apiRequest("PATCH", `/api/hr-interviews/${id}`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/hr-interviews"] });
      setEditingId(null);
      toast({ title: "Interview updated" });
    },
    onError: (err: Error) => { toast({ title: "Update failed", description: err.message, variant: "destructive" }); },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/hr-interviews/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/hr-interviews"] });
      setDeleteId(null);
      setExpandedId(null);
      toast({ title: "Interview deleted" });
    },
    onError: (err: Error) => { toast({ title: "Delete failed", description: err.message, variant: "destructive" }); },
  });

  const reprocessMutation = useMutation({
    mutationFn: async (id: number) => {
      setReprocessingIds(prev => new Set(prev).add(id));
      const res = await apiRequest("POST", `/api/hr-interviews/${id}/reprocess`);
      return res.json();
    },
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: ["/api/hr-interviews"] });
      toast({ title: "Reprocessing started", description: "AI transcription has been restarted." });
      setReprocessingIds(prev => { const n = new Set(prev); n.delete(id); return n; });
    },
    onError: (err: Error, id) => {
      toast({ title: "Reprocess failed", description: err.message, variant: "destructive" });
      setReprocessingIds(prev => { const n = new Set(prev); n.delete(id); return n; });
    },
  });

  const reprocessAllMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/hr-interviews/reprocess-all-failed");
      return res.json();
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/hr-interviews"] });
      toast({ title: "Reprocessing started", description: `${data.count} interview(s) queued for AI processing.` });
    },
    onError: (err: Error) => { toast({ title: "Reprocess all failed", description: err.message, variant: "destructive" }); },
  });

  const startEdit = (interview: HrInterview) => {
    setEditingId(interview.id);
    setEditForm({
      candidateName: interview.candidateName || "",
      candidateAge: interview.candidateAge?.toString() || "",
      candidateGender: interview.candidateGender || "",
      candidateCountry: interview.candidateCountry || "",
      candidateCity: interview.candidateCity || "",
      candidateState: interview.candidateState || "",
      candidatePhone: interview.candidatePhone || "",
      candidateEmail: interview.candidateEmail || "",
      position: interview.position || "",
      notes: interview.notes || "",
    });
  };

  const positions = [...new Set((interviews || []).map(i => i.position).filter(Boolean))];

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-hr-interviews-title">
            <UserSearch className="w-6 h-6 text-primary" />
            HR Interviews
          </h1>
          <p className="text-sm text-muted-foreground mt-1">{interviews?.length || 0} interview{(interviews?.length || 0) !== 1 ? "s" : ""} recorded</p>
        </div>
        <div className="flex items-center gap-2">
          {interviews && interviews.some(i => i.aiStatus === "failed" || i.aiStatus === "pending") && (
            <Button variant="outline" onClick={() => reprocessAllMutation.mutate()} disabled={reprocessAllMutation.isPending}
              data-testid="button-reprocess-all-failed">
              {reprocessAllMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2" />}
              Retry All Failed
            </Button>
          )}
          <Button onClick={() => setShowUpload(true)} data-testid="button-upload-interview">
            <Upload className="w-4 h-4 mr-2" />Upload Interview
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search by name..." value={searchName} onChange={e => setSearchName(e.target.value)}
            className="pl-9" data-testid="input-search-name" />
        </div>
        <Select value={filterGender} onValueChange={v => setFilterGender(v === "all" ? "" : v)}>
          <SelectTrigger data-testid="select-filter-gender"><SelectValue placeholder="Filter by gender" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Genders</SelectItem>
            {GENDER_OPTIONS.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterState} onValueChange={v => setFilterState(v === "all" ? "" : v)}>
          <SelectTrigger data-testid="select-filter-state"><SelectValue placeholder="Filter by state" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All States</SelectItem>
            <SelectItem value="__sep_us" disabled>— United States —</SelectItem>
            {US_STATES.map(s => <SelectItem key={`us-${s}`} value={s}>{s}</SelectItem>)}
            <SelectItem value="__sep_ng" disabled>— Nigeria —</SelectItem>
            {NIGERIAN_STATES.map(s => <SelectItem key={`ng-${s}`} value={s}>{s}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterPosition} onValueChange={v => setFilterPosition(v === "all" ? "" : v)}>
          <SelectTrigger data-testid="select-filter-position"><SelectValue placeholder="Filter by position" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Positions</SelectItem>
            {positions.map(p => <SelectItem key={p!} value={p!}>{p}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1,2,3].map(i => <Skeleton key={i} className="h-24 w-full" />)}
        </div>
      ) : error ? (
        <Card className="bg-card border-border">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <AlertCircle className="w-12 h-12 text-red-400 mb-3" />
            <p className="text-lg font-medium" data-testid="text-access-denied">Access Denied</p>
            <p className="text-sm text-muted-foreground mt-1">{(error as Error).message || "You do not have permission to view HR Interviews."}</p>
          </CardContent>
        </Card>
      ) : !interviews?.length ? (
        <Card className="bg-card border-border">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <UserSearch className="w-12 h-12 text-muted-foreground mb-3" />
            <p className="text-lg font-medium" data-testid="text-no-interviews">No interviews found</p>
            <p className="text-sm text-muted-foreground mt-1">Upload your first interview recording to get started.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {interviews.map(interview => (
            <Card key={interview.id} className="bg-card border-border" data-testid={`card-interview-${interview.id}`}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between cursor-pointer"
                  onClick={() => setExpandedId(expandedId === interview.id ? null : interview.id)}
                  data-testid={`button-expand-interview-${interview.id}`}>
                  <div className="flex items-center gap-4 flex-1 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                      <Video className="w-5 h-5 text-primary" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold truncate" data-testid={`text-candidate-name-${interview.id}`}>{interview.candidateName}</h3>
                        {interview.position && <Badge variant="outline" className="text-xs shrink-0">{interview.position}</Badge>}
                        <AiStatusBadge status={interview.aiStatus} />
                      </div>
                      <div className="flex items-center gap-3 text-sm text-muted-foreground mt-1 flex-wrap">
                        {interview.candidateGender && <span>{interview.candidateGender}</span>}
                        {interview.candidateAge && <span>Age {interview.candidateAge}</span>}
                        {(interview.candidateCity || interview.candidateState || interview.candidateCountry) && (
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3" />
                            {[interview.candidateCity, interview.candidateState, interview.candidateCountry].filter(Boolean).join(", ")}
                          </span>
                        )}
                        <span>{new Date(interview.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 ml-2">
                    <Button variant="ghost" size="icon" onClick={e => { e.stopPropagation(); startEdit(interview); }} data-testid={`button-edit-interview-${interview.id}`}>
                      <Edit className="w-4 h-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={e => { e.stopPropagation(); setDeleteId(interview.id); }} data-testid={`button-delete-interview-${interview.id}`}>
                      <Trash2 className="w-4 h-4 text-destructive" />
                    </Button>
                    {expandedId === interview.id ? <ChevronUp className="w-5 h-5 text-muted-foreground" /> : <ChevronDown className="w-5 h-5 text-muted-foreground" />}
                  </div>
                </div>

                {expandedId === interview.id && (
                  <div className="mt-4 space-y-4 border-t border-border pt-4">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div className="space-y-3">
                        <h4 className="font-medium text-sm text-muted-foreground uppercase tracking-wider">Candidate Details</h4>
                        <div className="grid grid-cols-2 gap-2 text-sm">
                          <div><span className="text-muted-foreground">Name:</span> <span className="font-medium">{interview.candidateName}</span></div>
                          {interview.candidateAge && <div><span className="text-muted-foreground">Age:</span> {interview.candidateAge}</div>}
                          {interview.candidateGender && <div><span className="text-muted-foreground">Gender:</span> {interview.candidateGender}</div>}
                          {interview.position && <div><span className="text-muted-foreground">Position:</span> {interview.position}</div>}
                          {interview.candidatePhone && (
                            <div className="flex items-center gap-1"><Phone className="w-3 h-3 text-muted-foreground" /> {interview.candidatePhone}</div>
                          )}
                          {interview.candidateEmail && (
                            <div className="flex items-center gap-1"><Mail className="w-3 h-3 text-muted-foreground" /> {interview.candidateEmail}</div>
                          )}
                          {(interview.candidateCity || interview.candidateState || interview.candidateCountry) && (
                            <div className="flex items-center gap-1 col-span-2">
                              <MapPin className="w-3 h-3 text-muted-foreground" />
                              {[interview.candidateCity, interview.candidateState, interview.candidateCountry].filter(Boolean).join(", ")}
                            </div>
                          )}
                        </div>
                        {interview.notes && (
                          <div>
                            <h4 className="font-medium text-sm text-muted-foreground uppercase tracking-wider mb-1">Notes</h4>
                            <p className="text-sm whitespace-pre-wrap bg-muted/50 p-3 rounded" data-testid={`text-notes-${interview.id}`}>{interview.notes}</p>
                          </div>
                        )}
                      </div>
                      <div>
                        <h4 className="font-medium text-sm text-muted-foreground uppercase tracking-wider mb-2">Video Recording</h4>
                        <video
                          controls
                          playsInline
                          preload="metadata"
                          className="w-full rounded border border-border bg-black"
                          src={`/api/hr-interviews/${interview.id}/video`}
                          data-testid={`video-player-${interview.id}`}
                        />
                        <p className="text-xs text-muted-foreground mt-1">{interview.originalName}</p>
                      </div>
                    </div>

                    {interview.aiStatus === "completed" && (
                      <div className="space-y-3">
                        {interview.aiSummary && (
                          <div>
                            <h4 className="font-medium text-sm text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-1">
                              <Briefcase className="w-4 h-4" />AI Summary
                            </h4>
                            <div className="text-sm whitespace-pre-wrap bg-muted/50 p-4 rounded border border-border" data-testid={`text-ai-summary-${interview.id}`}>
                              {interview.aiSummary}
                            </div>
                          </div>
                        )}
                        {interview.transcript && (
                          <details className="group">
                            <summary className="cursor-pointer font-medium text-sm text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                              <FileText className="w-4 h-4" />Full Transcript
                              <ChevronDown className="w-4 h-4 group-open:rotate-180 transition-transform" />
                            </summary>
                            <div className="text-sm whitespace-pre-wrap bg-muted/50 p-4 rounded border border-border mt-2 max-h-96 overflow-y-auto" data-testid={`text-transcript-${interview.id}`}>
                              {interview.transcript}
                            </div>
                          </details>
                        )}
                      </div>
                    )}

                    {interview.aiStatus === "processing" && (
                      <div className="flex items-center gap-2 text-yellow-400 text-sm p-3 bg-yellow-600/10 rounded border border-yellow-600/20">
                        <Loader2 className="w-4 h-4 animate-spin" />AI is transcribing and summarizing this interview...
                      </div>
                    )}

                    {interview.aiStatus === "failed" && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-red-400 text-sm p-3 bg-red-600/10 rounded border border-red-600/20">
                          <div className="flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>AI processing failed.{(interview as any).aiError ? ` Error: ${(interview as any).aiError}` : " The video may be too long or in an unsupported format."}</span>
                          </div>
                          <Button size="sm" variant="outline" className="shrink-0 ml-2"
                            onClick={() => reprocessMutation.mutate(interview.id)}
                            disabled={reprocessingIds.has(interview.id)}
                            data-testid={`button-retry-ai-${interview.id}`}>
                            {reprocessingIds.has(interview.id) ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <RefreshCw className="w-3 h-3 mr-1" />}
                            Retry AI
                          </Button>
                        </div>
                      </div>
                    )}

                    <details className="group" data-testid={`debug-info-${interview.id}`}>
                      <summary className="cursor-pointer font-medium text-xs text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                        <Info className="w-3 h-3" />Debug Info
                        <ChevronDown className="w-3 h-3 group-open:rotate-180 transition-transform" />
                      </summary>
                      <div className="mt-2 text-xs bg-muted/30 p-3 rounded border border-border space-y-1 font-mono">
                        <div><span className="text-muted-foreground">ID:</span> {interview.id}</div>
                        <div><span className="text-muted-foreground">Filename:</span> {interview.filename}</div>
                        <div><span className="text-muted-foreground">Original:</span> {interview.originalName}</div>
                        <div><span className="text-muted-foreground">AI Status:</span> {interview.aiStatus}</div>
                        {(interview as any).aiError && <div><span className="text-muted-foreground">AI Error:</span> <span className="text-red-400">{(interview as any).aiError}</span></div>}
                        <div><span className="text-muted-foreground">Created:</span> {new Date(interview.createdAt).toLocaleString()}</div>
                      </div>
                    </details>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={showUpload} onOpenChange={setShowUpload}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Upload className="w-5 h-5" />Upload Interview</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="video-file">Video File *</Label>
              <Input id="video-file" type="file" accept="video/*,audio/*" onChange={e => setUploadFile(e.target.files?.[0] || null)}
                data-testid="input-video-file" className="mt-1" />
              {uploadFile && <p className="text-xs text-muted-foreground mt-1">{uploadFile.name} ({(uploadFile.size / 1024 / 1024).toFixed(1)} MB)</p>}
            </div>
            <div>
              <Label>Candidate Name *</Label>
              <Input value={uploadForm.candidateName} onChange={e => setUploadForm(f => ({ ...f, candidateName: e.target.value }))}
                placeholder="Full name" data-testid="input-candidate-name" className="mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Age</Label>
                <Input type="number" value={uploadForm.candidateAge} onChange={e => setUploadForm(f => ({ ...f, candidateAge: e.target.value }))}
                  placeholder="Age" data-testid="input-candidate-age" className="mt-1" />
              </div>
              <div>
                <Label>Gender</Label>
                <Select value={uploadForm.candidateGender} onValueChange={v => setUploadForm(f => ({ ...f, candidateGender: v }))}>
                  <SelectTrigger data-testid="select-candidate-gender" className="mt-1"><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>
                    {GENDER_OPTIONS.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Country</Label>
              <Select value={uploadForm.candidateCountry} onValueChange={v => setUploadForm(f => ({ ...f, candidateCountry: v, candidateState: "" }))}>
                <SelectTrigger data-testid="select-candidate-country" className="mt-1"><SelectValue placeholder="Select country" /></SelectTrigger>
                <SelectContent>
                  {COUNTRY_OPTIONS.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>City</Label>
                <Input value={uploadForm.candidateCity} onChange={e => setUploadForm(f => ({ ...f, candidateCity: e.target.value }))}
                  placeholder="City" data-testid="input-candidate-city" className="mt-1" />
              </div>
              <div>
                <Label>State</Label>
                <Select value={uploadForm.candidateState} onValueChange={v => setUploadForm(f => ({ ...f, candidateState: v }))}>
                  <SelectTrigger data-testid="select-candidate-state" className="mt-1"><SelectValue placeholder={uploadForm.candidateCountry ? "Select state" : "Select country first"} /></SelectTrigger>
                  <SelectContent>
                    {getStatesForCountry(uploadForm.candidateCountry).map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Phone</Label>
                <Input value={uploadForm.candidatePhone} onChange={e => setUploadForm(f => ({ ...f, candidatePhone: e.target.value }))}
                  placeholder="Phone number" data-testid="input-candidate-phone" className="mt-1" />
              </div>
              <div>
                <Label>Email</Label>
                <Input type="email" value={uploadForm.candidateEmail} onChange={e => setUploadForm(f => ({ ...f, candidateEmail: e.target.value }))}
                  placeholder="Email" data-testid="input-candidate-email" className="mt-1" />
              </div>
            </div>
            <div>
              <Label>Position</Label>
              <Input value={uploadForm.position} onChange={e => setUploadForm(f => ({ ...f, position: e.target.value }))}
                placeholder="Role they're interviewing for" data-testid="input-position" className="mt-1" />
            </div>
            <div>
              <Label>Notes</Label>
              <Textarea value={uploadForm.notes} onChange={e => setUploadForm(f => ({ ...f, notes: e.target.value }))}
                placeholder="Additional notes about the interview..." data-testid="input-notes" className="mt-1" rows={3} />
            </div>
          </div>
          {uploadMutation.isPending && uploadProgress !== null && (
            <div className="space-y-1" data-testid="upload-progress-container">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Uploading chunks...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="w-full bg-muted rounded-full h-2">
                <div className="bg-red-600 h-2 rounded-full transition-all duration-300" style={{ width: `${uploadProgress}%` }} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowUpload(false)} disabled={uploadMutation.isPending} data-testid="button-cancel-upload">Cancel</Button>
            <Button onClick={() => uploadMutation.mutate()} disabled={!uploadFile || !uploadForm.candidateName || uploadMutation.isPending}
              data-testid="button-submit-upload">
              {uploadMutation.isPending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />{uploadProgress !== null ? `Uploading ${uploadProgress}%` : "Uploading..."}</> : <><Upload className="w-4 h-4 mr-2" />Upload</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editingId !== null} onOpenChange={() => setEditingId(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Edit className="w-5 h-5" />Edit Interview Details</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Candidate Name *</Label>
              <Input value={editForm.candidateName} onChange={e => setEditForm(f => ({ ...f, candidateName: e.target.value }))}
                data-testid="input-edit-candidate-name" className="mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Age</Label>
                <Input type="number" value={editForm.candidateAge} onChange={e => setEditForm(f => ({ ...f, candidateAge: e.target.value }))}
                  data-testid="input-edit-candidate-age" className="mt-1" />
              </div>
              <div>
                <Label>Gender</Label>
                <Select value={editForm.candidateGender} onValueChange={v => setEditForm(f => ({ ...f, candidateGender: v }))}>
                  <SelectTrigger data-testid="select-edit-candidate-gender" className="mt-1"><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>
                    {GENDER_OPTIONS.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Country</Label>
              <Select value={editForm.candidateCountry} onValueChange={v => setEditForm(f => ({ ...f, candidateCountry: v, candidateState: "" }))}>
                <SelectTrigger data-testid="select-edit-candidate-country" className="mt-1"><SelectValue placeholder="Select country" /></SelectTrigger>
                <SelectContent>
                  {COUNTRY_OPTIONS.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>City</Label>
                <Input value={editForm.candidateCity} onChange={e => setEditForm(f => ({ ...f, candidateCity: e.target.value }))}
                  data-testid="input-edit-candidate-city" className="mt-1" />
              </div>
              <div>
                <Label>State</Label>
                <Select value={editForm.candidateState} onValueChange={v => setEditForm(f => ({ ...f, candidateState: v }))}>
                  <SelectTrigger data-testid="select-edit-candidate-state" className="mt-1"><SelectValue placeholder={editForm.candidateCountry ? "Select state" : "Select country first"} /></SelectTrigger>
                  <SelectContent>
                    {getStatesForCountry(editForm.candidateCountry).map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Phone</Label>
                <Input value={editForm.candidatePhone} onChange={e => setEditForm(f => ({ ...f, candidatePhone: e.target.value }))}
                  data-testid="input-edit-candidate-phone" className="mt-1" />
              </div>
              <div>
                <Label>Email</Label>
                <Input type="email" value={editForm.candidateEmail} onChange={e => setEditForm(f => ({ ...f, candidateEmail: e.target.value }))}
                  data-testid="input-edit-candidate-email" className="mt-1" />
              </div>
            </div>
            <div>
              <Label>Position</Label>
              <Input value={editForm.position} onChange={e => setEditForm(f => ({ ...f, position: e.target.value }))}
                data-testid="input-edit-position" className="mt-1" />
            </div>
            <div>
              <Label>Notes</Label>
              <Textarea value={editForm.notes} onChange={e => setEditForm(f => ({ ...f, notes: e.target.value }))}
                data-testid="input-edit-notes" className="mt-1" rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingId(null)} data-testid="button-cancel-edit">Cancel</Button>
            <Button onClick={() => editingId && updateMutation.mutate({ id: editingId, data: editForm })}
              disabled={!editForm.candidateName || updateMutation.isPending} data-testid="button-submit-edit">
              {updateMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteId !== null} onOpenChange={() => setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Interview?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">This will permanently delete the interview recording, transcript, and AI summary. This action cannot be undone.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)} data-testid="button-cancel-delete">Cancel</Button>
            <Button variant="destructive" onClick={() => deleteId && deleteMutation.mutate(deleteId)}
              disabled={deleteMutation.isPending} data-testid="button-confirm-delete">
              {deleteMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Trash2 className="w-4 h-4 mr-2" />}Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}