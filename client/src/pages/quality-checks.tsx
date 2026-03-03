import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import {
  ClipboardCheck, Plus, Building2, Users, Calendar, Filter, Trash2, Star, Image, Video, Eye,
} from "lucide-react";
import type { CleaningAccount, Partner, QualityCheck, QualityCheckMedia } from "@shared/schema";
import { PageError } from "@/components/page-error";

type EnrichedQualityCheck = QualityCheck & {
  accountName: string;
  partnerName: string;
  inspectorName: string;
  media: QualityCheckMedia[];
};

const CHECKLIST_ITEMS = [
  { key: "floors", label: "Floors" },
  { key: "restrooms", label: "Restrooms" },
  { key: "trash", label: "Trash Removal" },
  { key: "surfaces", label: "Surfaces / Dusting" },
  { key: "windows", label: "Windows / Glass" },
  { key: "commonAreas", label: "Common Areas" },
] as const;

const STATUS_OPTIONS = [
  { value: "pass", label: "Pass", color: "text-green-500" },
  { value: "fail", label: "Fail", color: "text-red-500" },
  { value: "na", label: "N/A", color: "text-muted-foreground" },
];

function getStatusBadge(status: string) {
  if (status === "pass") return <Badge className="bg-green-600/20 text-green-400 border-green-600/30">Pass</Badge>;
  if (status === "fail") return <Badge className="bg-red-600/20 text-red-400 border-red-600/30">Fail</Badge>;
  return <Badge variant="outline" className="text-muted-foreground">N/A</Badge>;
}

function getRatingStars(rating: number) {
  return Array.from({ length: 5 }, (_, i) => (
    <Star key={i} className={`w-4 h-4 ${i < rating ? "fill-yellow-500 text-yellow-500" : "text-muted-foreground/30"}`} />
  ));
}

export default function QualityChecksPage() {
  const { toast } = useToast();
  const [filterAccount, setFilterAccount] = useState<string>("all");
  const [filterPartner, setFilterPartner] = useState<string>("all");
  const [showLogDialog, setShowLogDialog] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EnrichedQualityCheck | null>(null);
  const [viewTarget, setViewTarget] = useState<EnrichedQualityCheck | null>(null);

  const [formAccountId, setFormAccountId] = useState("");
  const [formDate, setFormDate] = useState(new Date().toISOString().split("T")[0]);
  const [formRating, setFormRating] = useState("3");
  const [formNotes, setFormNotes] = useState("");
  const [formFiles, setFormFiles] = useState<File[]>([]);
  const [formChecklist, setFormChecklist] = useState<Record<string, string>>({
    floors: "pass", restrooms: "pass", trash: "pass", surfaces: "pass", windows: "pass", commonAreas: "pass",
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const queryParams = new URLSearchParams();
  if (filterAccount !== "all") queryParams.set("accountId", filterAccount);
  if (filterPartner !== "all") queryParams.set("partnerId", filterPartner);
  const queryString = queryParams.toString();

  const { data: checks, isLoading, isError, error, refetch } = useQuery<EnrichedQualityCheck[]>({
    queryKey: ["/api/quality-checks", queryString],
    queryFn: async () => {
      const res = await fetch(`/api/quality-checks${queryString ? `?${queryString}` : ""}`);
      if (!res.ok) throw new Error("Failed to fetch");
      return res.json();
    },
  });

  const { data: accounts } = useQuery<CleaningAccount[]>({ queryKey: ["/api/cleaning-accounts"] });
  const { data: partners } = useQuery<Partner[]>({ queryKey: ["/api/partners"] });

  const detectedPartner = accounts?.find(a => a.id === Number(formAccountId))?.partnerId;
  const detectedPartnerName = partners?.find(p => p.id === detectedPartner)?.name;

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!formAccountId || !formDate || !formRating) throw new Error("Missing required fields");
      const formData = new FormData();
      formData.append("accountId", formAccountId);
      if (detectedPartner) formData.append("partnerId", String(detectedPartner));
      formData.append("inspectionDate", formDate);
      formData.append("overallRating", formRating);
      for (const [key, val] of Object.entries(formChecklist)) {
        formData.append(key, val);
      }
      if (formNotes) formData.append("notes", formNotes);
      formFiles.forEach(f => formData.append("files", f));

      const res = await fetch("/api/quality-checks", { method: "POST", body: formData });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to create");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quality-checks"] });
      toast({ title: "Quality check logged successfully" });
      resetForm();
    },
    onError: (err: Error) => {
      toast({ title: "Failed to log quality check", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/quality-checks/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quality-checks"] });
      toast({ title: "Quality check deleted" });
      setDeleteTarget(null);
    },
  });

  const resetForm = () => {
    setShowLogDialog(false);
    setFormAccountId("");
    setFormDate(new Date().toISOString().split("T")[0]);
    setFormRating("3");
    setFormNotes("");
    setFormFiles([]);
    setFormChecklist({ floors: "pass", restrooms: "pass", trash: "pass", surfaces: "pass", windows: "pass", commonAreas: "pass" });
  };

  const formatDate = (d: string | Date) => {
    const date = new Date(d);
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  const failCount = (check: EnrichedQualityCheck) =>
    CHECKLIST_ITEMS.filter(item => (check as any)[item.key] === "fail").length;

  if (isError) {
    return <PageError message={error?.message} onRetry={refetch} />;
  }

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="heading-quality-checks">
            <ClipboardCheck className="w-6 h-6 text-primary" />
            Quality Checks
          </h1>
          <p className="text-sm text-muted-foreground mt-1">Inspect and document cleaning quality for your accounts</p>
        </div>
        <Button onClick={() => setShowLogDialog(true)} data-testid="button-log-quality-check">
          <Plus className="w-4 h-4 mr-2" />
          Log Quality Check
        </Button>
      </div>

      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">Filters:</span>
        </div>
        <Select value={filterAccount} onValueChange={setFilterAccount}>
          <SelectTrigger className="w-[200px]" data-testid="select-filter-account">
            <Building2 className="w-4 h-4 mr-2 text-muted-foreground" />
            <SelectValue placeholder="All Accounts" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Accounts</SelectItem>
            {accounts?.map(a => (
              <SelectItem key={a.id} value={String(a.id)}>{a.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterPartner} onValueChange={setFilterPartner}>
          <SelectTrigger className="w-[200px]" data-testid="select-filter-partner">
            <Users className="w-4 h-4 mr-2 text-muted-foreground" />
            <SelectValue placeholder="All Partners" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Partners</SelectItem>
            {partners?.map(p => (
              <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(filterAccount !== "all" || filterPartner !== "all") && (
          <Button variant="ghost" size="sm" onClick={() => { setFilterAccount("all"); setFilterPartner("all"); }} data-testid="button-clear-filters">
            Clear
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-32" />)}
        </div>
      ) : !checks || checks.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <ClipboardCheck className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium">No Quality Checks Yet</h3>
            <p className="text-sm text-muted-foreground mt-2">
              Click "Log Quality Check" to record your first inspection.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {checks.map(check => (
            <Card key={check.id} data-testid={`card-quality-check-${check.id}`}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="secondary" className="flex items-center gap-1" data-testid={`badge-account-${check.id}`}>
                        <Building2 className="w-3 h-3" /> {check.accountName}
                      </Badge>
                      {check.partnerName !== "N/A" && (
                        <Badge variant="outline" className="flex items-center gap-1" data-testid={`badge-partner-${check.id}`}>
                          <Users className="w-3 h-3" /> {check.partnerName}
                        </Badge>
                      )}
                      <div className="flex items-center gap-0.5">{getRatingStars(check.overallRating)}</div>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                      <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{formatDate(check.inspectionDate)}</span>
                      <span>By: {check.inspectorName}</span>
                      {check.media.length > 0 && (
                        <span className="flex items-center gap-1">
                          <Image className="w-3 h-3" /> {check.media.length} file{check.media.length !== 1 ? "s" : ""}
                        </span>
                      )}
                      {failCount(check) > 0 && (
                        <Badge className="bg-red-600/20 text-red-400 border-red-600/30 text-xs">{failCount(check)} failed</Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {CHECKLIST_ITEMS.map(item => (
                        <span key={item.key} className="text-xs">
                          {item.label}: {getStatusBadge((check as any)[item.key])}
                        </span>
                      ))}
                    </div>
                    {check.notes && <p className="text-sm text-muted-foreground bg-muted/30 rounded p-2 mt-2">{check.notes}</p>}
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button variant="ghost" size="icon" onClick={() => setViewTarget(check)} data-testid={`button-view-check-${check.id}`}>
                      <Eye className="w-4 h-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="text-destructive" onClick={() => setDeleteTarget(check)} data-testid={`button-delete-check-${check.id}`}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {deleteTarget && (
        <AlertDialog open onOpenChange={() => setDeleteTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Quality Check</AlertDialogTitle>
              <AlertDialogDescription>
                Delete this quality check for {deleteTarget.accountName}? All attached media will also be removed. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={() => deleteMutation.mutate(deleteTarget.id)} data-testid="button-confirm-delete">
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}

      {viewTarget && (
        <Dialog open onOpenChange={() => setViewTarget(null)}>
          <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ClipboardCheck className="w-5 h-5 text-primary" />
                Quality Check — {viewTarget.accountName}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-muted-foreground">Account:</span> <span className="font-medium">{viewTarget.accountName}</span></div>
                <div><span className="text-muted-foreground">Partner:</span> <span className="font-medium">{viewTarget.partnerName}</span></div>
                <div><span className="text-muted-foreground">Date:</span> <span className="font-medium">{formatDate(viewTarget.inspectionDate)}</span></div>
                <div><span className="text-muted-foreground">Inspector:</span> <span className="font-medium">{viewTarget.inspectorName}</span></div>
                <div className="col-span-2 flex items-center gap-2">
                  <span className="text-muted-foreground">Rating:</span>
                  <div className="flex gap-0.5">{getRatingStars(viewTarget.overallRating)}</div>
                </div>
              </div>
              <div className="space-y-2">
                <h4 className="text-sm font-medium">Checklist Results</h4>
                <div className="grid grid-cols-2 gap-2">
                  {CHECKLIST_ITEMS.map(item => (
                    <div key={item.key} className="flex items-center justify-between p-2 rounded bg-muted/30">
                      <span className="text-sm">{item.label}</span>
                      {getStatusBadge((viewTarget as any)[item.key])}
                    </div>
                  ))}
                </div>
              </div>
              {viewTarget.notes && (
                <div>
                  <h4 className="text-sm font-medium mb-1">Notes</h4>
                  <p className="text-sm text-muted-foreground bg-muted/30 rounded p-3">{viewTarget.notes}</p>
                </div>
              )}
              {viewTarget.media.length > 0 && (
                <div>
                  <h4 className="text-sm font-medium mb-2">Media ({viewTarget.media.length})</h4>
                  <div className="grid grid-cols-2 gap-3">
                    {viewTarget.media.map(m => (
                      <div key={m.id} className="rounded overflow-hidden border">
                        {m.mediaType === "video" ? (
                          <video controls playsInline className="w-full" src={`/api/quality-checks/media/${m.id}`} preload="metadata" data-testid={`video-media-${m.id}`} />
                        ) : (
                          <img className="w-full object-cover" src={`/api/quality-checks/media/${m.id}`} alt={m.originalName} data-testid={`img-media-${m.id}`} />
                        )}
                        <p className="text-xs text-muted-foreground p-1 truncate">{m.originalName}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}

      {showLogDialog && (
        <Dialog open onOpenChange={() => resetForm()}>
          <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ClipboardCheck className="w-5 h-5 text-primary" />
                Log Quality Check
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Account *</Label>
                <Select value={formAccountId} onValueChange={setFormAccountId}>
                  <SelectTrigger data-testid="select-qc-account">
                    <SelectValue placeholder="Select an account" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts?.filter(a => a.status === "active").map(a => (
                      <SelectItem key={a.id} value={String(a.id)}>{a.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {formAccountId && (
                <div className="space-y-2">
                  <Label>Partner (auto-detected)</Label>
                  <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-muted/50 border text-sm">
                    <Users className="w-4 h-4 text-muted-foreground" />
                    {detectedPartnerName || "No partner assigned"}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label>Inspection Date *</Label>
                <Input type="date" value={formDate} onChange={e => setFormDate(e.target.value)} data-testid="input-qc-date" />
              </div>

              <div className="space-y-2">
                <Label>Overall Rating *</Label>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map(n => (
                    <button key={n} type="button" onClick={() => setFormRating(String(n))} data-testid={`button-rating-${n}`}>
                      <Star className={`w-6 h-6 transition-colors ${n <= Number(formRating) ? "fill-yellow-500 text-yellow-500" : "text-muted-foreground/30 hover:text-yellow-500/50"}`} />
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label>Checklist</Label>
                <div className="space-y-2">
                  {CHECKLIST_ITEMS.map(item => (
                    <div key={item.key} className="flex items-center justify-between gap-3 p-2 rounded bg-muted/30">
                      <span className="text-sm font-medium">{item.label}</span>
                      <Select value={formChecklist[item.key]} onValueChange={v => setFormChecklist(prev => ({ ...prev, [item.key]: v }))}>
                        <SelectTrigger className="w-[100px] h-8" data-testid={`select-checklist-${item.key}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {STATUS_OPTIONS.map(opt => (
                            <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label>Photos & Videos</Label>
                <p className="text-xs text-muted-foreground">Upload pictures and videos documenting the inspection.</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  className="block w-full text-sm text-muted-foreground file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:bg-primary file:text-primary-foreground hover:file:bg-primary/90 cursor-pointer"
                  onChange={e => setFormFiles(e.target.files ? Array.from(e.target.files) : [])}
                  data-testid="input-qc-files"
                />
                {formFiles.length > 0 && (
                  <div className="text-xs text-muted-foreground space-y-0.5">
                    {formFiles.map((f, i) => (
                      <p key={i} className="flex items-center gap-1">
                        {f.type.startsWith("video/") ? <Video className="w-3 h-3" /> : <Image className="w-3 h-3" />}
                        {f.name} ({(f.size / 1024 / 1024).toFixed(1)} MB)
                      </p>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Label>Notes (optional)</Label>
                <Textarea
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  placeholder="Additional observations, issues, or comments..."
                  data-testid="input-qc-notes"
                />
              </div>

              <Button
                className="w-full"
                onClick={() => createMutation.mutate()}
                disabled={!formAccountId || !formDate || createMutation.isPending}
                data-testid="button-submit-quality-check"
              >
                {createMutation.isPending ? "Submitting..." : "Log Quality Check"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
