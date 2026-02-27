import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { Briefcase, Plus, ArrowLeft, Upload, FileText, Users, Star, RefreshCw, Eye, CheckCircle, XCircle, Calendar, Filter, Search, Globe, Trash2, ExternalLink, Paperclip, Video, ImageIcon, AlertTriangle, Wrench, FileUp } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import type { ScreenerJob, ScreenerApplicant, ScreenerRubric, ScreenerBatch } from "@shared/schema";

const KNOWN_HEADERS_MAP: Record<string, string> = {
  "full name": "name",
  "email address": "email",
  "whats app #": "phone",
  "whatsapp #": "phone",
  "whatsapp number": "phone",
  "telegram #": "phone_telegram",
  "which state do you live in?": "state",
  "gender": "gender",
  "your date of birth": "dob",
  "date of birth": "dob",
  "timestamp": "timestamp",
  "today's date": "todays_date",
  "nin #": "nin",
  "nin number": "nin",
};

type JobWithMeta = ScreenerJob & { applicantCount: number; lastBatch: ScreenerBatch | null };

export default function ApplicationScreenerPage() {
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState("jobs");

  if (selectedJobId) {
    return (
      <JobDetailView
        jobId={selectedJobId}
        onBack={() => { setSelectedJobId(null); setActiveTab("jobs"); }}
      />
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold" data-testid="text-screener-title">Application Screener</h1>
          <p className="text-muted-foreground">Manage job applications and screen candidates</p>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="jobs" data-testid="tab-jobs"><Briefcase className="w-4 h-4 mr-1" />Jobs</TabsTrigger>
          <TabsTrigger value="all-applicants" data-testid="tab-all-applicants"><Globe className="w-4 h-4 mr-1" />All Applicants</TabsTrigger>
        </TabsList>

        <TabsContent value="jobs">
          <JobManagerView onSelectJob={(id) => { setSelectedJobId(id); }} />
        </TabsContent>

        <TabsContent value="all-applicants">
          <AllApplicantsView />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function JobManagerView({ onSelectJob }: { onSelectJob: (id: number) => void }) {
  const { toast } = useToast();
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [newJobTitle, setNewJobTitle] = useState("");

  const { data: jobs = [], isLoading } = useQuery<JobWithMeta[]>({
    queryKey: ["/api/screener/jobs"],
  });

  const createJobMutation = useMutation({
    mutationFn: async (title: string) => {
      const res = await apiRequest("POST", "/api/screener/jobs", { jobTitle: title });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/screener/jobs"] });
      setShowCreateDialog(false);
      setNewJobTitle("");
      toast({ title: "Job created successfully" });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const deleteJobMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("DELETE", `/api/screener/jobs/${id}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/screener/jobs"] });
      toast({ title: "Job deleted successfully" });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  if (isLoading) return <div className="text-center py-8 text-muted-foreground">Loading jobs...</div>;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
          <DialogTrigger asChild>
            <Button data-testid="button-create-job"><Plus className="w-4 h-4 mr-1" />Create Job</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create New Job Application</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label>Job Title</Label>
                <Input
                  data-testid="input-job-title"
                  value={newJobTitle}
                  onChange={(e) => setNewJobTitle(e.target.value)}
                  placeholder="e.g., Appointment Setter"
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                data-testid="button-confirm-create-job"
                onClick={() => createJobMutation.mutate(newJobTitle)}
                disabled={!newJobTitle.trim() || createJobMutation.isPending}
              >
                {createJobMutation.isPending ? "Creating..." : "Create"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {jobs.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            <Briefcase className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p>No jobs created yet. Create your first job to start screening applicants.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {jobs.map((job) => (
            <Card
              key={job.id}
              className="cursor-pointer hover:border-primary transition-colors"
              onClick={() => onSelectJob(job.id)}
              data-testid={`card-job-${job.id}`}
            >
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg">{job.jobTitle}</CardTitle>
                  <Badge variant={job.jobStatus === "Active" ? "default" : "secondary"}>
                    {job.jobStatus}
                  </Badge>
                </div>
                <CardDescription>
                  {job.applicantCount} applicant{job.applicantCount !== 1 ? "s" : ""}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm text-muted-foreground">
                      {job.questionsSchema?.length
                        ? `${job.questionsSchema.length} question${job.questionsSchema.length !== 1 ? "s" : ""} mapped`
                        : "No questions set up yet"}
                    </div>
                    {job.lastBatch && (
                      <div className="text-xs text-muted-foreground mt-1">
                        Last import: {new Date(job.lastBatch.importedAt).toLocaleDateString()} ({job.lastBatch.rowCount} rows)
                      </div>
                    )}
                  </div>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground"
                        onClick={(e) => e.stopPropagation()}
                        data-testid={`button-delete-job-${job.id}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent onClick={(e) => e.stopPropagation()}>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete "{job.jobTitle}"?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This will permanently delete this job and all {job.applicantCount} applicant(s), batches, and rubrics. This action cannot be undone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() => deleteJobMutation.mutate(job.id)}
                          className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          data-testid={`button-confirm-delete-job-${job.id}`}
                        >
                          Delete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function JobDetailView({ jobId, onBack }: { jobId: number; onBack: () => void }) {
  const [detailTab, setDetailTab] = useState("applicants");
  const [repairResult, setRepairResult] = useState<any>(null);
  const { toast } = useToast();

  const { data: job } = useQuery<ScreenerJob & { applicantCount: number }>({
    queryKey: ["/api/screener/jobs", jobId],
  });

  const deleteJobMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("DELETE", `/api/screener/jobs/${jobId}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/screener/jobs"] });
      toast({ title: "Job deleted successfully" });
      onBack();
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const repairMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/screener/jobs/${jobId}/repair`, {});
      return res.json();
    },
    onSuccess: (data) => {
      setRepairResult(data);
      queryClient.invalidateQueries({ queryKey: ["/api/screener/jobs", jobId, "applicants"] });
      queryClient.invalidateQueries({ queryKey: ["/api/screener/applicants/all"] });
      toast({ title: "Repair complete", description: `${data.repairedCount || 0} applicants re-mapped.` });
    },
    onError: (e: any) => toast({ title: "Repair Error", description: e.message, variant: "destructive" }),
  });

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={onBack} data-testid="button-back-to-jobs">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold" data-testid="text-job-title">{job?.jobTitle || "Loading..."}</h1>
          <p className="text-muted-foreground">{job?.applicantCount || 0} applicants</p>
        </div>
        {job && (
          <Badge variant={job.jobStatus === "Active" ? "default" : "secondary"} className="ml-2">
            {job?.jobStatus}
          </Badge>
        )}
        {job && (
          <div className="ml-auto flex gap-2">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" size="sm" data-testid="button-repair-job">
                  <Wrench className="w-4 h-4 mr-1" />Repair
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Repair / Re-map Applicants?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will re-parse all {job.applicantCount} applicant(s) using the current questions schema and known header dictionary. It rebuilds normalizedFields and answersJson from the stored raw row data. Previously mis-mapped fields (e.g. URLs in name/gender) will be corrected.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => repairMutation.mutate()}
                    disabled={repairMutation.isPending}
                    data-testid="button-confirm-repair"
                  >
                    {repairMutation.isPending ? "Repairing..." : "Repair All"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="icon" data-testid="button-delete-job-detail">
                  <Trash2 className="w-4 h-4" />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete "{job.jobTitle}"?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will permanently delete this job and all {job.applicantCount} applicant(s), batches, and rubrics. This action cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => deleteJobMutation.mutate()}
                    disabled={deleteJobMutation.isPending}
                    className="bg-destructive text-destructive-foreground"
                    data-testid="button-confirm-delete-job-detail"
                  >
                    {deleteJobMutation.isPending ? "Deleting..." : "Delete"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        )}
      </div>

      {repairResult && (
        <Card className="border-green-500/50">
          <CardContent className="py-4">
            <div className="flex items-center gap-2 mb-2">
              <CheckCircle className="w-5 h-5 text-green-500" />
              <span className="font-medium">Repair Complete</span>
            </div>
            <div className="text-sm text-muted-foreground">
              {repairResult.totalApplicants || 0} applicants processed, {repairResult.repairedCount || 0} updated, {repairResult.skippedNoRawData || 0} skipped (no raw data)
            </div>
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => setRepairResult(null)}>Dismiss</Button>
          </CardContent>
        </Card>
      )}

      <Tabs value={detailTab} onValueChange={setDetailTab}>
        <TabsList>
          <TabsTrigger value="applicants" data-testid="tab-applicants"><Users className="w-4 h-4 mr-1" />Applicants</TabsTrigger>
          <TabsTrigger value="import" data-testid="tab-import"><Upload className="w-4 h-4 mr-1" />Import</TabsTrigger>
          <TabsTrigger value="form-setup" data-testid="tab-form-setup"><FileText className="w-4 h-4 mr-1" />Form Setup</TabsTrigger>
          <TabsTrigger value="rubric" data-testid="tab-rubric"><Star className="w-4 h-4 mr-1" />Rubric</TabsTrigger>
        </TabsList>

        <TabsContent value="applicants">
          <ApplicantsDashboard jobId={jobId} />
        </TabsContent>
        <TabsContent value="import">
          <ImportView jobId={jobId} />
        </TabsContent>
        <TabsContent value="form-setup">
          <FormSetupView jobId={jobId} />
        </TabsContent>
        <TabsContent value="rubric">
          <RubricView jobId={jobId} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function FormSetupView({ jobId }: { jobId: number }) {
  const { toast } = useToast();
  const [headerText, setHeaderText] = useState("");

  const { data: job, isLoading } = useQuery<ScreenerJob>({
    queryKey: ["/api/screener/jobs", jobId],
  });

  const saveSchemaM = useMutation({
    mutationFn: async (schema: any[]) => {
      const res = await apiRequest("PATCH", `/api/screener/jobs/${jobId}`, { questionsSchema: schema });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/screener/jobs", jobId] });
      queryClient.invalidateQueries({ queryKey: ["/api/screener/jobs"] });
      toast({ title: "Questions schema saved" });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const handlePasteHeader = () => {
    if (!headerText.trim()) return;
    const isTabSeparated = headerText.includes("\t");
    const questions = isTabSeparated
      ? headerText.split("\t").map((q) => q.trim()).filter(Boolean)
      : headerText.split("\n").map((q) => q.trim()).filter(Boolean);

    const schema = questions.map((question, index) => {
      const qLower = question.toLowerCase();
      const normKey = question.trim().toLowerCase().replace(/\s+/g, " ");
      let fieldType: string | undefined;

      const knownField = KNOWN_HEADERS_MAP[normKey];
      if (knownField) {
        fieldType = knownField;
      } else {
        const fileKeywords = ["upload", "video", "mp4", "image", "photo", "picture", "resume", "cv", "screenshot", "attachment", "file", "recording", "document", "portfolio"];
        const timestampKeywords = ["timestamp"];
        if (fileKeywords.some(kw => qLower.includes(kw))) fieldType = "file_url";
        else if (timestampKeywords.some(kw => qLower === kw)) fieldType = "timestamp";
        else if (qLower.includes("name") && !qLower.includes("user")) fieldType = "name";
        else if (qLower.includes("email")) fieldType = "email";
        else if (qLower.includes("phone") || qLower.includes("mobile") || qLower.includes("whatsapp")) fieldType = "phone";
        else if (qLower.includes("gender") || qLower.includes("sex")) fieldType = "gender";
        else if ((qLower.includes("date of birth") || qLower.includes("dob")) && !qLower.includes("today")) fieldType = "dob";
        else if (qLower.includes("age") || qLower.includes("old")) fieldType = "age";
        else if (qLower.includes("city")) fieldType = "city";
        else if (qLower.includes("state") || qLower.includes("province")) fieldType = "state";
        else if (qLower.includes("location") || qLower.includes("address") || qLower.includes("country")) fieldType = "location";
        else if (qLower.includes("nin")) fieldType = "nin";
        else if (qLower.includes("telegram")) fieldType = "phone_telegram";
      }
      return { index, question, fieldType };
    });

    saveSchemaM.mutate(schema);
    setHeaderText("");
  };

  const updateFieldType = (index: number, fieldType: string) => {
    if (!job?.questionsSchema) return;
    const updated = job.questionsSchema.map((q) =>
      q.index === index ? { ...q, fieldType: fieldType === "none" ? undefined : fieldType } : q
    );
    saveSchemaM.mutate(updated);
  };

  if (isLoading) return <div className="text-center py-4 text-muted-foreground">Loading...</div>;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Paste Questions / Header Row</CardTitle>
          <CardDescription>
            Paste the Google Sheets header row (tab-separated) or questions (one per line).
            The system will auto-detect standard fields like Name, Email, Phone, etc.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Textarea
            data-testid="textarea-header-paste"
            placeholder="Paste header row from Google Sheets or questions (one per line)..."
            value={headerText}
            onChange={(e) => setHeaderText(e.target.value)}
            rows={4}
          />
          <Button
            data-testid="button-save-schema"
            onClick={handlePasteHeader}
            disabled={!headerText.trim() || saveSchemaM.isPending}
          >
            {saveSchemaM.isPending ? "Saving..." : "Parse & Save Schema"}
          </Button>
        </CardContent>
      </Card>

      {job?.questionsSchema && job.questionsSchema.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Column Mapping</CardTitle>
            <CardDescription>Review and adjust the column-to-field mapping. These mappings determine which columns populate standard fields for filtering.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">#</TableHead>
                  <TableHead>Question / Column Header</TableHead>
                  <TableHead className="w-48">Field Type</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {job.questionsSchema.map((q) => (
                  <TableRow key={q.index} data-testid={`row-question-${q.index}`}>
                    <TableCell className="text-muted-foreground">{q.index + 1}</TableCell>
                    <TableCell className="font-medium">{q.question}</TableCell>
                    <TableCell>
                      <Select
                        value={q.fieldType || "none"}
                        onValueChange={(val) => updateFieldType(q.index, val)}
                      >
                        <SelectTrigger data-testid={`select-field-type-${q.index}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">— None —</SelectItem>
                          <SelectItem value="name">Name</SelectItem>
                          <SelectItem value="email">Email</SelectItem>
                          <SelectItem value="phone">Phone (WhatsApp)</SelectItem>
                          <SelectItem value="phone_telegram">Phone (Telegram)</SelectItem>
                          <SelectItem value="gender">Gender</SelectItem>
                          <SelectItem value="dob">Date of Birth</SelectItem>
                          <SelectItem value="age">Age</SelectItem>
                          <SelectItem value="city">City</SelectItem>
                          <SelectItem value="state">State</SelectItem>
                          <SelectItem value="location">Location</SelectItem>
                          <SelectItem value="nin">NIN</SelectItem>
                          <SelectItem value="timestamp">Timestamp</SelectItem>
                          <SelectItem value="todays_date">Today's Date</SelectItem>
                          <SelectItem value="file_url">File / URL</SelectItem>
                        </SelectContent>
                      </Select>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ImportView({ jobId }: { jobId: number }) {
  const { toast } = useToast();
  const [rawText, setRawText] = useState("");
  const [importNotes, setImportNotes] = useState("");
  const [previewData, setPreviewData] = useState<any>(null);
  const [mappingConfirmed, setMappingConfirmed] = useState(false);
  const [duplicatesResponse, setDuplicatesResponse] = useState<any>(null);
  const [selectedDuplicates, setSelectedDuplicates] = useState<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: job } = useQuery<ScreenerJob>({
    queryKey: ["/api/screener/jobs", jobId],
  });

  const previewMutation = useMutation({
    mutationFn: async (body: any) => {
      const res = await apiRequest("POST", `/api/screener/jobs/${jobId}/import-preview`, body);
      return res.json();
    },
    onSuccess: (data) => {
      setPreviewData(data);
      setMappingConfirmed(false);
      if (data.hasBlockingErrors) {
        toast({ title: "Import has errors", description: "Fix the issues shown below before importing.", variant: "destructive" });
      }
    },
    onError: (e: any) => toast({ title: "Preview Error", description: e.message, variant: "destructive" }),
  });

  const importMutation = useMutation({
    mutationFn: async (body: any) => {
      const res = await apiRequest("POST", `/api/screener/jobs/${jobId}/import`, body);
      return res.json();
    },
    onSuccess: (data) => {
      if (data.status === "duplicates_found") {
        setDuplicatesResponse(data);
        toast({ title: `${data.duplicateCount} duplicate(s) found`, description: "Review and choose which to skip or create anyway." });
      } else {
        queryClient.invalidateQueries({ queryKey: ["/api/screener/jobs", jobId, "applicants"] });
        queryClient.invalidateQueries({ queryKey: ["/api/screener/jobs"] });
        queryClient.invalidateQueries({ queryKey: ["/api/screener/applicants/all"] });
        setRawText("");
        setImportNotes("");
        setPreviewData(null);
        setDuplicatesResponse(null);
        setSelectedDuplicates(new Set());
        setMappingConfirmed(false);
        toast({ title: "Import successful", description: `${data.importedCount} applicants imported. AI scoring started in background.` });
      }
    },
    onError: (e: any) => toast({ title: "Import Error", description: e.message, variant: "destructive" }),
  });

  const handlePreview = () => {
    previewMutation.mutate({ rows: rawText, format: "auto" });
  };

  const handleImport = () => {
    importMutation.mutate({ rows: rawText, format: "auto", notes: importNotes });
  };

  const handleImportWithSkips = () => {
    const skipIds = duplicatesResponse.duplicates
      .filter((d: any) => !selectedDuplicates.has(d.rowId))
      .map((d: any) => d.rowId);
    importMutation.mutate({ rows: rawText, format: "auto", notes: importNotes, skipDuplicateIds: skipIds });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      setRawText(text);
      setPreviewData(null);
      setDuplicatesResponse(null);
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const previewLines = rawText.split("\n").filter((l) => l.trim());
  const schemaReady = job?.questionsSchema && job.questionsSchema.length > 0;

  return (
    <div className="space-y-6">
      {!schemaReady && (
        <Card className="border-yellow-500/50">
          <CardContent className="py-4">
            <p className="text-yellow-500 font-medium">Set up the form questions first (Form Setup tab) before importing applicants.</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Import Applicants</CardTitle>
          <CardDescription>Paste from Google Sheets (TSV), paste raw CSV, or upload a CSV file. First row must be the header.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} data-testid="button-upload-csv">
              <FileUp className="w-4 h-4 mr-1" />Upload CSV File
            </Button>
            <input ref={fileInputRef} type="file" accept=".csv,.tsv,.txt" className="hidden" onChange={handleFileUpload} />
            <span className="text-xs text-muted-foreground">or paste data below</span>
          </div>
          <Textarea
            data-testid="textarea-import-paste"
            placeholder="Paste rows from Google Sheets (TSV) or raw CSV text here. First row should be the header row..."
            value={rawText}
            onChange={(e) => { setRawText(e.target.value); setPreviewData(null); setDuplicatesResponse(null); }}
            rows={8}
            className="font-mono text-sm"
          />
          <div className="flex items-center gap-4">
            <Input
              data-testid="input-import-notes"
              placeholder="Import notes (optional)"
              value={importNotes}
              onChange={(e) => setImportNotes(e.target.value)}
              className="max-w-sm"
            />
          </div>

          {rawText.trim() && (
            <div className="p-3 rounded-md bg-muted text-sm">
              {previewLines.length} total lines ({previewLines.length > 0 ? previewLines.length - 1 : 0} data rows, header excluded)
            </div>
          )}

          <Button
            data-testid="button-preview-import"
            onClick={handlePreview}
            disabled={!rawText.trim() || !schemaReady || previewMutation.isPending}
            variant="outline"
          >
            {previewMutation.isPending ? "Analyzing..." : <><Eye className="w-4 h-4 mr-1" />Preview Import</>}
          </Button>
        </CardContent>
      </Card>

      {previewData && (
        <Card className={previewData.hasBlockingErrors ? "border-red-500/50" : "border-green-500/50"}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              Import Preview
              <Badge variant={previewData.hasBlockingErrors ? "destructive" : "default"}>
                {previewData.headerCount} columns, {previewData.dataRowCount} rows
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {previewData.warnings && previewData.warnings.length > 0 && (
              <div className="space-y-2">
                {previewData.warnings.map((w: any, i: number) => (
                  <div key={i} className={`p-3 rounded-md flex items-center gap-2 text-sm ${w.type === "error" ? "bg-red-500/10 text-red-400 border border-red-500/30" : "bg-yellow-500/10 text-yellow-400 border border-yellow-500/30"}`}>
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{w.type === "error" ? "BLOCKING: " : "WARNING: "}{w.message}</span>
                  </div>
                ))}
              </div>
            )}

            {previewData.columnMappings && (
              <div className="border rounded-md overflow-auto max-h-[400px]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">#</TableHead>
                      <TableHead>Column Header</TableHead>
                      <TableHead className="w-40">Mapped Field</TableHead>
                      <TableHead>Sample Values</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {previewData.columnMappings.map((col: any) => (
                      <TableRow key={col.index} data-testid={`preview-col-${col.index}`}>
                        <TableCell className="text-muted-foreground">{col.index + 1}</TableCell>
                        <TableCell className="font-medium text-sm max-w-[200px] truncate">{col.header}</TableCell>
                        <TableCell>
                          <Badge variant={col.mappedField ? "default" : "secondary"} className="text-xs">
                            {col.mappedField || "answer"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground max-w-[300px]">
                          {(col.sampleValues || []).map((v: string, i: number) => (
                            <div key={i} className="truncate">{v || "—"}</div>
                          ))}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {!previewData.hasBlockingErrors && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="confirm-mapping"
                    checked={mappingConfirmed}
                    onCheckedChange={(checked) => setMappingConfirmed(!!checked)}
                    data-testid="checkbox-confirm-mapping"
                  />
                  <Label htmlFor="confirm-mapping" className="text-sm cursor-pointer">
                    I confirm the mapping is correct and data looks valid
                  </Label>
                </div>
                <Button
                  data-testid="button-import"
                  onClick={handleImport}
                  disabled={!mappingConfirmed || importMutation.isPending}
                >
                  {importMutation.isPending ? "Importing..." : <><Upload className="w-4 h-4 mr-1" />Import {previewData.dataRowCount} Applicants</>}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {duplicatesResponse && (
        <Card className="border-yellow-500/50">
          <CardHeader>
            <CardTitle>Duplicate Applicants Found</CardTitle>
            <CardDescription>
              {duplicatesResponse.duplicateCount} row(s) match existing applicants by email/phone.
              Select which ones to create anyway, or leave unchecked to skip.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">Create?</TableHead>
                  <TableHead>Row</TableHead>
                  <TableHead>Name / Email / Phone</TableHead>
                  <TableHead>Matches</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {duplicatesResponse.duplicates.map((dup: any) => (
                  <TableRow key={dup.rowId}>
                    <TableCell>
                      <Switch
                        checked={selectedDuplicates.has(dup.rowId)}
                        onCheckedChange={(checked) => {
                          const next = new Set(selectedDuplicates);
                          if (checked) next.add(dup.rowId); else next.delete(dup.rowId);
                          setSelectedDuplicates(next);
                        }}
                        data-testid={`switch-dup-${dup.rowId}`}
                      />
                    </TableCell>
                    <TableCell className="text-muted-foreground">{dup.rowIndex + 1}</TableCell>
                    <TableCell>
                      <div>{dup.normalizedFields?.name || "—"}</div>
                      <div className="text-xs text-muted-foreground">{dup.normalizedFields?.email || ""} {dup.normalizedFields?.phone || ""}</div>
                    </TableCell>
                    <TableCell>
                      {dup.existingMatches.map((m: any) => (
                        <div key={m.id} className="text-xs">{m.name || "—"} ({m.email || m.phone})</div>
                      ))}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="mt-4 flex gap-2">
              <Button
                data-testid="button-import-with-skips"
                onClick={handleImportWithSkips}
                disabled={importMutation.isPending}
              >
                {importMutation.isPending ? "Importing..." : `Import (${duplicatesResponse.cleanRows + selectedDuplicates.size} rows)`}
              </Button>
              <Button variant="outline" onClick={() => setDuplicatesResponse(null)}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function RubricView({ jobId }: { jobId: number }) {
  const { toast } = useToast();
  const [rubricText, setRubricText] = useState("");

  const { data: rubrics = [] } = useQuery<ScreenerRubric[]>({
    queryKey: ["/api/screener/jobs", jobId, "rubrics"],
    queryFn: async () => {
      const res = await fetch(`/api/screener/jobs/${jobId}/rubrics`);
      return res.json();
    },
  });

  const createRubricM = useMutation({
    mutationFn: async (text: string) => {
      const res = await apiRequest("POST", `/api/screener/jobs/${jobId}/rubrics`, { rubricText: text });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/screener/jobs", jobId, "rubrics"] });
      setRubricText("");
      toast({ title: "Rubric saved" });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const rescoreJobM = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/screener/jobs/${jobId}/rescore-all`, {});
      return res.json();
    },
    onSuccess: (data) => toast({ title: "Re-scoring started", description: data.message }),
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const rescoreAllJobsM = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/screener/rescore-all-jobs", {});
      return res.json();
    },
    onSuccess: (data) => toast({ title: "Global re-score started", description: data.message }),
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const currentRubric = rubrics[0];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Scoring Rubric</CardTitle>
          <CardDescription>
            Define what each rating 1–10 means for this job. The AI will score applicants using this rubric.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {currentRubric && (
            <div className="p-4 rounded-md bg-muted">
              <div className="flex items-center gap-2 mb-2">
                <Badge>v{currentRubric.rubricVersion}</Badge>
                <span className="text-sm text-muted-foreground">Current rubric</span>
              </div>
              <pre className="text-sm whitespace-pre-wrap">{currentRubric.rubricText}</pre>
            </div>
          )}
          <Textarea
            data-testid="textarea-rubric"
            placeholder="Paste your scoring rubric here. E.g.:\n1-2: No relevant experience, poor communication\n3-4: Some experience but major gaps\n5-6: Adequate experience, meets minimum requirements\n7-8: Strong candidate, relevant experience\n9-10: Exceptional, exceeds all requirements"
            value={rubricText}
            onChange={(e) => setRubricText(e.target.value)}
            rows={8}
          />
          <Button
            data-testid="button-save-rubric"
            onClick={() => createRubricM.mutate(rubricText)}
            disabled={!rubricText.trim() || createRubricM.isPending}
          >
            {createRubricM.isPending ? "Saving..." : `Save Rubric ${currentRubric ? `(v${currentRubric.rubricVersion + 1})` : "(v1)"}`}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Re-Score Applicants</CardTitle>
          <CardDescription>Re-run AI scoring using the latest rubric</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2 flex-wrap">
          <Button
            variant="outline"
            onClick={() => rescoreJobM.mutate()}
            disabled={rescoreJobM.isPending}
            data-testid="button-rescore-job"
          >
            <RefreshCw className="w-4 h-4 mr-1" />
            {rescoreJobM.isPending ? "Scoring..." : "Re-score This Job"}
          </Button>
          <Button
            variant="outline"
            onClick={() => rescoreAllJobsM.mutate()}
            disabled={rescoreAllJobsM.isPending}
            data-testid="button-rescore-all-jobs"
          >
            <Globe className="w-4 h-4 mr-1" />
            {rescoreAllJobsM.isPending ? "Scoring..." : "Re-score ALL Jobs"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function ApplicantsDashboard({ jobId }: { jobId: number }) {
  const { toast } = useToast();
  const [filters, setFilters] = useState<Record<string, any>>({});
  const [showFilters, setShowFilters] = useState(false);
  const [viewApplicant, setViewApplicant] = useState<ScreenerApplicant | null>(null);

  const queryParams = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => { if (v) queryParams.set(k, String(v)); });

  const { data: applicants = [], isLoading } = useQuery<ScreenerApplicant[]>({
    queryKey: ["/api/screener/jobs", jobId, "applicants", filters],
    queryFn: async () => {
      const res = await fetch(`/api/screener/jobs/${jobId}/applicants?${queryParams}`);
      return res.json();
    },
  });

  const { data: batches = [] } = useQuery<ScreenerBatch[]>({
    queryKey: ["/api/screener/jobs", jobId, "batches"],
    queryFn: async () => {
      const res = await fetch(`/api/screener/jobs/${jobId}/batches`);
      return res.json();
    },
  });

  const { data: job } = useQuery<ScreenerJob>({
    queryKey: ["/api/screener/jobs", jobId],
  });

  const updateStatusM = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      const res = await apiRequest("PATCH", `/api/screener/applicants/${id}`, { status });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/screener/jobs", jobId, "applicants"] });
      toast({ title: "Status updated" });
    },
  });

  const rescoreM = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/screener/applicants/${id}/rescore`, {});
      return res.json();
    },
    onSuccess: () => toast({ title: "Re-scoring started" }),
  });

  const rescoreBatchM = useMutation({
    mutationFn: async (batchId: number) => {
      const res = await apiRequest("POST", `/api/screener/jobs/${jobId}/rescore-batch`, { batchId });
      return res.json();
    },
    onSuccess: (data) => toast({ title: "Batch re-score started", description: data.message }),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowFilters(!showFilters)}
          data-testid="button-toggle-filters"
        >
          <Filter className="w-4 h-4 mr-1" />Filters
        </Button>
        <div className="flex items-center gap-2 ml-auto">
          <Input
            placeholder="Search..."
            value={filters.search || ""}
            onChange={(e) => setFilters({ ...filters, search: e.target.value || undefined })}
            className="w-48"
            data-testid="input-search-applicants"
          />
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => queryClient.invalidateQueries({ queryKey: ["/api/screener/jobs", jobId, "applicants"] })}
          data-testid="button-refresh-applicants"
        >
          <RefreshCw className="w-4 h-4" />
        </Button>
      </div>

      {showFilters && (
        <Card>
          <CardContent className="py-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <Label className="text-xs">Status</Label>
                <Select
                  value={filters.status || "all"}
                  onValueChange={(v) => setFilters({ ...filters, status: v === "all" ? undefined : v })}
                >
                  <SelectTrigger data-testid="select-filter-status"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="New">New</SelectItem>
                    <SelectItem value="Shortlisted">Shortlisted</SelectItem>
                    <SelectItem value="Rejected">Rejected</SelectItem>
                    <SelectItem value="Interview Scheduled">Interview Scheduled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Min Rating</Label>
                <Select
                  value={String(filters.minRating || "any")}
                  onValueChange={(v) => setFilters({ ...filters, minRating: v === "any" ? undefined : Number(v) })}
                >
                  <SelectTrigger data-testid="select-filter-min-rating"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">Any</SelectItem>
                    {[1,2,3,4,5,6,7,8,9,10].map(n => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Max Rating</Label>
                <Select
                  value={String(filters.maxRating || "any")}
                  onValueChange={(v) => setFilters({ ...filters, maxRating: v === "any" ? undefined : Number(v) })}
                >
                  <SelectTrigger data-testid="select-filter-max-rating"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">Any</SelectItem>
                    {[1,2,3,4,5,6,7,8,9,10].map(n => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Gender</Label>
                <Select
                  value={filters.gender || "all"}
                  onValueChange={(v) => setFilters({ ...filters, gender: v === "all" ? undefined : v })}
                >
                  <SelectTrigger data-testid="select-filter-gender"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="Male">Male</SelectItem>
                    <SelectItem value="Female">Female</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">State</Label>
                <Input
                  placeholder="State..."
                  value={filters.state || ""}
                  onChange={(e) => setFilters({ ...filters, state: e.target.value || undefined })}
                  data-testid="input-filter-state"
                />
              </div>
              <div>
                <Label className="text-xs">Age Min</Label>
                <Input
                  type="number"
                  placeholder="Min"
                  value={filters.ageMin || ""}
                  onChange={(e) => setFilters({ ...filters, ageMin: e.target.value ? Number(e.target.value) : undefined })}
                  data-testid="input-filter-age-min"
                />
              </div>
              <div>
                <Label className="text-xs">Age Max</Label>
                <Input
                  type="number"
                  placeholder="Max"
                  value={filters.ageMax || ""}
                  onChange={(e) => setFilters({ ...filters, ageMax: e.target.value ? Number(e.target.value) : undefined })}
                  data-testid="input-filter-age-max"
                />
              </div>
              <div>
                <Label className="text-xs">Batch</Label>
                <Select
                  value={String(filters.batchId || "all")}
                  onValueChange={(v) => setFilters({ ...filters, batchId: v === "all" ? undefined : Number(v) })}
                >
                  <SelectTrigger data-testid="select-filter-batch"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Batches</SelectItem>
                    {batches.map(b => (
                      <SelectItem key={b.id} value={String(b.id)}>
                        Batch #{b.id} ({b.rowCount} rows, {new Date(b.importedAt).toLocaleDateString()})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-end">
                <Button variant="ghost" size="sm" onClick={() => setFilters({})} data-testid="button-clear-filters">
                  Clear Filters
                </Button>
              </div>
            </div>

          </CardContent>
        </Card>
      )}

      {isLoading ? (
        <div className="text-center py-8 text-muted-foreground">Loading applicants...</div>
      ) : applicants.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            <Users className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p>No applicants yet. Import some via the Import tab.</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="text-sm text-muted-foreground">{applicants.length} applicant{applicants.length !== 1 ? "s" : ""}</div>
          <div className="border rounded-md overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>WhatsApp</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>Gender</TableHead>
                  <TableHead>Age</TableHead>
                  <TableHead>Rating</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Batch</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {applicants.map((a) => (
                  <ApplicantRow
                    key={a.id}
                    applicant={a}
                    onView={() => setViewApplicant(a)}
                    onStatusChange={(status) => updateStatusM.mutate({ id: a.id, status })}
                    onRescore={() => rescoreM.mutate(a.id)}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
          {batches.length > 0 && (
            <div className="flex gap-2 flex-wrap">
              {batches.map(b => (
                <Button
                  key={b.id}
                  variant="outline"
                  size="sm"
                  onClick={() => rescoreBatchM.mutate(b.id)}
                  disabled={rescoreBatchM.isPending}
                  data-testid={`button-rescore-batch-${b.id}`}
                >
                  <RefreshCw className="w-3 h-3 mr-1" />Re-score Batch #{b.id}
                </Button>
              ))}
            </div>
          )}
        </>
      )}

      {viewApplicant && (
        <ApplicantDetailDialog
          applicant={viewApplicant}
          onClose={() => setViewApplicant(null)}
          jobId={jobId}
        />
      )}
    </div>
  );
}

function getRatingColor(r: number | null) {
  if (!r) return "text-muted-foreground";
  if (r >= 8) return "text-green-500";
  if (r >= 6) return "text-yellow-500";
  if (r >= 4) return "text-orange-500";
  return "text-red-500";
}

function ApplicantRow({
  applicant: a,
  onView,
  onStatusChange,
  onRescore,
  showJob,
}: {
  applicant: ScreenerApplicant & { jobTitle?: string };
  onView: () => void;
  onStatusChange: (status: string) => void;
  onRescore: () => void;
  showJob?: boolean;
}) {
  const nf = a.normalizedFields as any;
  return (
    <TableRow data-testid={`row-applicant-${a.id}`}>
      <TableCell className="font-medium max-w-[160px] truncate" title={nf?.name || ""}>{nf?.name || "—"}</TableCell>
      <TableCell className="text-sm max-w-[180px] truncate" title={nf?.email || ""}>{nf?.email || "—"}</TableCell>
      <TableCell className="text-sm max-w-[120px] truncate" title={nf?.phone || ""}>{nf?.phone || "—"}</TableCell>
      <TableCell className="text-sm max-w-[120px] truncate" title={nf?.state || ""}>{nf?.state || "—"}</TableCell>
      <TableCell className="text-sm">{nf?.gender || "—"}</TableCell>
      <TableCell className="text-sm">{nf?.age || "—"}</TableCell>
      <TableCell>
        <span className={`font-bold ${getRatingColor(a.ratingOverall)}`}>
          {a.ratingOverall !== null && a.ratingOverall !== undefined ? `${a.ratingOverall}/10` : "—"}
        </span>
      </TableCell>
      <TableCell>
        <StatusBadge status={a.status} />
      </TableCell>
      {showJob && <TableCell className="text-sm max-w-[120px] truncate">{(a as any).jobTitle || "—"}</TableCell>}
      <TableCell className="text-sm">#{a.batchId}</TableCell>
      <TableCell>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" onClick={onView} title="View" data-testid={`button-view-${a.id}`}>
            <Eye className="w-4 h-4" />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => onStatusChange("Shortlisted")} title="Shortlist" data-testid={`button-shortlist-${a.id}`}>
            <CheckCircle className="w-4 h-4 text-green-500" />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => onStatusChange("Rejected")} title="Reject" data-testid={`button-reject-${a.id}`}>
            <XCircle className="w-4 h-4 text-red-500" />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => onStatusChange("Interview Scheduled")} title="Schedule Interview" data-testid={`button-schedule-${a.id}`}>
            <Calendar className="w-4 h-4 text-blue-500" />
          </Button>
          <Button variant="ghost" size="icon" onClick={onRescore} title="Re-score" data-testid={`button-rescore-${a.id}`}>
            <RefreshCw className="w-3 h-3" />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}

function StatusBadge({ status }: { status: string }) {
  const variant = status === "Shortlisted" ? "default"
    : status === "Rejected" ? "destructive"
    : status === "Interview Scheduled" ? "outline"
    : "secondary";
  return <Badge variant={variant as any} data-testid={`badge-status-${status}`}>{status}</Badge>;
}

function isUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

function getFileIcon(url: string) {
  const lower = url.toLowerCase();
  if (/\.(mp4|mov|avi|webm|mkv)/.test(lower) || lower.includes("video")) return <Video className="w-4 h-4 inline mr-1" />;
  if (/\.(jpg|jpeg|png|gif|webp|bmp|svg)/.test(lower) || lower.includes("image") || lower.includes("photo")) return <ImageIcon className="w-4 h-4 inline mr-1" />;
  return <Paperclip className="w-4 h-4 inline mr-1" />;
}

function AnswerValue({ question, answer, questionsSchema }: { question: string; answer: string; questionsSchema?: any[] }) {
  const val = String(answer || "");
  if (!val || val === "—") return <span>—</span>;

  const schemaEntry = questionsSchema?.find((q: any) => q.question === question);
  const isFileField = schemaEntry?.fieldType === "file_url";
  const looksLikeUrl = isUrl(val);

  if (isFileField || looksLikeUrl) {
    if (looksLikeUrl) {
      const isImage = /\.(jpg|jpeg|png|gif|webp|bmp|svg)/i.test(val);
      return (
        <div className="space-y-1">
          {isImage && (
            <img src={val} alt="Attachment" className="max-w-[200px] max-h-[150px] rounded border object-cover" />
          )}
          <a href={val} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-400 hover:text-blue-300 inline-flex items-center gap-1" data-testid="link-file-attachment">
            {getFileIcon(val)}
            {isImage ? "View full image" : "Open attachment"}
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      );
    }
    return <span className="text-sm">{val}</span>;
  }

  return <span className="text-sm">{val}</span>;
}

function ApplicantDetailDialog({
  applicant: a,
  onClose,
  jobId,
}: {
  applicant: ScreenerApplicant;
  onClose: () => void;
  jobId: number;
}) {
  const { toast } = useToast();
  const [notes, setNotes] = useState(a.notes || "");

  const { data: job } = useQuery<ScreenerJob & { applicantCount: number }>({
    queryKey: ["/api/screener/jobs", jobId],
  });

  const saveNotesM = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("PATCH", `/api/screener/applicants/${a.id}`, { notes });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/screener/jobs", jobId, "applicants"] });
      toast({ title: "Notes saved" });
    },
  });

  const nf = a.normalizedFields as any;

  const answers = a.answersJson as Record<string, any> || {};
  const urlAnswers: [string, string][] = [];
  const textAnswers: [string, string][] = [];
  Object.entries(answers).forEach(([q, ans]) => {
    const val = String(ans || "");
    if (isUrl(val)) urlAnswers.push([q, val]);
    else textAnswers.push([q, val]);
  });

  return (
    <Dialog open onOpenChange={() => onClose()}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{nf?.name || "Applicant"} Details</DialogTitle>
        </DialogHeader>
        <div className="space-y-5">
          <div>
            <h4 className="text-sm font-semibold mb-2 text-muted-foreground uppercase tracking-wide">Contact Info</h4>
            <div className="grid grid-cols-2 gap-3">
              <div><Label className="text-xs text-muted-foreground">Email</Label><div className="text-sm">{nf?.email || "—"}</div></div>
              <div><Label className="text-xs text-muted-foreground">WhatsApp</Label><div className="text-sm">{nf?.phone || "—"}</div></div>
              {nf?.phone_telegram && <div><Label className="text-xs text-muted-foreground">Telegram</Label><div className="text-sm">{nf.phone_telegram}</div></div>}
              {nf?.nin && <div><Label className="text-xs text-muted-foreground">NIN</Label><div className="text-sm">{nf.nin}</div></div>}
            </div>
          </div>

          <div>
            <h4 className="text-sm font-semibold mb-2 text-muted-foreground uppercase tracking-wide">Personal</h4>
            <div className="grid grid-cols-2 gap-3">
              <div><Label className="text-xs text-muted-foreground">Gender</Label><div className="text-sm">{nf?.gender || "—"}</div></div>
              <div><Label className="text-xs text-muted-foreground">Age</Label><div className="text-sm">{nf?.age || "—"}{nf?.dob ? ` (DOB: ${nf.dob})` : ""}</div></div>
              <div><Label className="text-xs text-muted-foreground">State</Label><div className="text-sm">{nf?.state || "—"}</div></div>
              {nf?.timestamp && <div><Label className="text-xs text-muted-foreground">Submitted</Label><div className="text-sm">{nf.timestamp}</div></div>}
            </div>
          </div>

          <div>
            <h4 className="text-sm font-semibold mb-2 text-muted-foreground uppercase tracking-wide">Rating</h4>
            <div className={`font-bold text-lg ${getRatingColor(a.ratingOverall)}`}>
              {a.ratingOverall !== null && a.ratingOverall !== undefined ? `${a.ratingOverall}/10` : "Not scored"}
            </div>
            {a.ratingReasoning && (
              <div className="mt-2">
                <div className="p-3 bg-muted rounded-md text-sm whitespace-pre-wrap">{a.ratingReasoning}</div>
                {a.rubricVersionUsed && <div className="text-xs text-muted-foreground mt-1">Rubric v{a.rubricVersionUsed}</div>}
              </div>
            )}
          </div>

          {urlAnswers.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold mb-2 text-muted-foreground uppercase tracking-wide">Uploads / Links</h4>
              <div className="space-y-2">
                {urlAnswers.map(([q, val]) => (
                  <div key={q} className="p-2 bg-muted rounded-md">
                    <div className="text-xs text-muted-foreground font-medium mb-1">{q}</div>
                    <AnswerValue question={q} answer={val} questionsSchema={job?.questionsSchema as any[]} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {textAnswers.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold mb-2 text-muted-foreground uppercase tracking-wide">All Answers</h4>
              <div className="space-y-2">
                {textAnswers.map(([q, val]) => (
                  <div key={q} className="p-2 bg-muted rounded-md">
                    <div className="text-xs text-muted-foreground font-medium">{q}</div>
                    <div className="text-sm break-words">{val || "—"}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <Label className="text-xs text-muted-foreground">Notes</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              data-testid="textarea-applicant-notes"
            />
            <Button
              className="mt-2"
              size="sm"
              onClick={() => saveNotesM.mutate()}
              disabled={saveNotesM.isPending}
              data-testid="button-save-notes"
            >
              {saveNotesM.isPending ? "Saving..." : "Save Notes"}
            </Button>
          </div>

          {a.rawRowText && (
            <div>
              <Label className="text-xs text-muted-foreground">Raw Row (Audit)</Label>
              <div className="p-2 bg-muted rounded-md text-xs font-mono overflow-auto whitespace-pre">{a.rawRowText}</div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AllApplicantsView() {
  const { toast } = useToast();
  const [filters, setFilters] = useState<Record<string, any>>({});
  const [showFilters, setShowFilters] = useState(false);
  const [viewApplicant, setViewApplicant] = useState<(ScreenerApplicant & { jobTitle?: string }) | null>(null);

  const queryParams = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => { if (v) queryParams.set(k, String(v)); });

  const { data: allApplicants = [], isLoading } = useQuery<(ScreenerApplicant & { jobTitle?: string })[]>({
    queryKey: ["/api/screener/applicants/all", filters],
    queryFn: async () => {
      const res = await fetch(`/api/screener/applicants/all?${queryParams}`);
      return res.json();
    },
  });

  const { data: jobs = [] } = useQuery<ScreenerJob[]>({
    queryKey: ["/api/screener/jobs"],
  });

  const updateStatusM = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      const res = await apiRequest("PATCH", `/api/screener/applicants/${id}`, { status });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/screener/applicants/all"] });
      toast({ title: "Status updated" });
    },
  });

  const rescoreM = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/screener/applicants/${id}/rescore`, {});
      return res.json();
    },
    onSuccess: () => toast({ title: "Re-scoring started" }),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowFilters(!showFilters)}
          data-testid="button-toggle-global-filters"
        >
          <Filter className="w-4 h-4 mr-1" />Filters
        </Button>
        <Input
          placeholder="Search across all jobs..."
          value={filters.search || ""}
          onChange={(e) => setFilters({ ...filters, search: e.target.value || undefined })}
          className="w-64 ml-auto"
          data-testid="input-search-all-applicants"
        />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => queryClient.invalidateQueries({ queryKey: ["/api/screener/applicants/all"] })}
          data-testid="button-refresh-all-applicants"
        >
          <RefreshCw className="w-4 h-4" />
        </Button>
      </div>

      {showFilters && (
        <Card>
          <CardContent className="py-4">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div>
                <Label className="text-xs">Job</Label>
                <Select
                  value={String(filters.jobId || "all")}
                  onValueChange={(v) => setFilters({ ...filters, jobId: v === "all" ? undefined : Number(v) })}
                >
                  <SelectTrigger data-testid="select-filter-global-job"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Jobs</SelectItem>
                    {jobs.map(j => <SelectItem key={j.id} value={String(j.id)}>{j.jobTitle}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Status</Label>
                <Select
                  value={filters.status || "all"}
                  onValueChange={(v) => setFilters({ ...filters, status: v === "all" ? undefined : v })}
                >
                  <SelectTrigger data-testid="select-filter-global-status"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="New">New</SelectItem>
                    <SelectItem value="Shortlisted">Shortlisted</SelectItem>
                    <SelectItem value="Rejected">Rejected</SelectItem>
                    <SelectItem value="Interview Scheduled">Interview Scheduled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Min Rating</Label>
                <Select
                  value={String(filters.minRating || "any")}
                  onValueChange={(v) => setFilters({ ...filters, minRating: v === "any" ? undefined : Number(v) })}
                >
                  <SelectTrigger data-testid="select-filter-global-min-rating"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">Any</SelectItem>
                    {[1,2,3,4,5,6,7,8,9,10].map(n => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">State</Label>
                <Input
                  placeholder="State..."
                  value={filters.state || ""}
                  onChange={(e) => setFilters({ ...filters, state: e.target.value || undefined })}
                  data-testid="input-filter-global-state"
                />
              </div>
              <div>
                <Label className="text-xs">Age Min</Label>
                <Input
                  type="number"
                  placeholder="Min"
                  value={filters.ageMin || ""}
                  onChange={(e) => setFilters({ ...filters, ageMin: e.target.value ? Number(e.target.value) : undefined })}
                  data-testid="input-filter-global-age-min"
                />
              </div>
              <div>
                <Label className="text-xs">Age Max</Label>
                <Input
                  type="number"
                  placeholder="Max"
                  value={filters.ageMax || ""}
                  onChange={(e) => setFilters({ ...filters, ageMax: e.target.value ? Number(e.target.value) : undefined })}
                  data-testid="input-filter-global-age-max"
                />
              </div>
              <div>
                <Label className="text-xs">Gender</Label>
                <Select
                  value={filters.gender || "all"}
                  onValueChange={(v) => setFilters({ ...filters, gender: v === "all" ? undefined : v })}
                >
                  <SelectTrigger data-testid="select-filter-global-gender"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="Male">Male</SelectItem>
                    <SelectItem value="Female">Female</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setFilters({})} className="mt-2" data-testid="button-clear-global-filters">
              Clear Filters
            </Button>
          </CardContent>
        </Card>
      )}

      {isLoading ? (
        <div className="text-center py-8 text-muted-foreground">Loading all applicants...</div>
      ) : allApplicants.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            <Users className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p>No applicants found across any jobs.</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="text-sm text-muted-foreground">{allApplicants.length} applicant{allApplicants.length !== 1 ? "s" : ""} across all jobs</div>
          <div className="border rounded-md overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>WhatsApp</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>Gender</TableHead>
                  <TableHead>Age</TableHead>
                  <TableHead>Rating</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Job</TableHead>
                  <TableHead>Batch</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {allApplicants.map((a) => (
                  <ApplicantRow
                    key={a.id}
                    applicant={a}
                    showJob
                    onView={() => setViewApplicant(a)}
                    onStatusChange={(status) => updateStatusM.mutate({ id: a.id, status })}
                    onRescore={() => rescoreM.mutate(a.id)}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      {viewApplicant && (
        <ApplicantDetailDialog
          applicant={viewApplicant}
          onClose={() => setViewApplicant(null)}
          jobId={viewApplicant.jobId}
        />
      )}
    </div>
  );
}
