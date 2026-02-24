import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import {
  Video, Trash2, Building2, Users, Calendar, Filter, Upload, Clock,
} from "lucide-react";
import type { FinalWalkthrough, Partner, CleaningAccount } from "@shared/schema";

type EnrichedWalkthrough = FinalWalkthrough & {
  partnerName: string;
  accountName: string;
};

export default function FinalWalkthroughsPage() {
  const { toast } = useToast();
  const [filterPartner, setFilterPartner] = useState<string>("all");
  const [filterAccount, setFilterAccount] = useState<string>("all");
  const [deleteTarget, setDeleteTarget] = useState<EnrichedWalkthrough | null>(null);
  const [showUploadDialog, setShowUploadDialog] = useState(false);
  const [uploadPartnerId, setUploadPartnerId] = useState("");
  const [uploadAccountId, setUploadAccountId] = useState("");
  const [uploadNotes, setUploadNotes] = useState("");
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const queryParams = new URLSearchParams();
  if (filterPartner !== "all") queryParams.set("partnerId", filterPartner);
  if (filterAccount !== "all") queryParams.set("accountId", filterAccount);
  const queryString = queryParams.toString();

  const { data: walkthroughs, isLoading } = useQuery<EnrichedWalkthrough[]>({
    queryKey: ["/api/final-walkthroughs", queryString],
    queryFn: async () => {
      const res = await fetch(`/api/final-walkthroughs${queryString ? `?${queryString}` : ""}`);
      if (!res.ok) throw new Error("Failed to fetch walkthroughs");
      return res.json();
    },
  });

  const { data: partners } = useQuery<Partner[]>({
    queryKey: ["/api/partners"],
  });

  const { data: accounts } = useQuery<CleaningAccount[]>({
    queryKey: ["/api/cleaning-accounts"],
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/final-walkthroughs/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/final-walkthroughs"] });
      toast({ title: "Walkthrough deleted" });
      setDeleteTarget(null);
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (uploadFiles.length === 0 || !uploadPartnerId || !uploadAccountId) throw new Error("Missing required fields");
      const formData = new FormData();
      uploadFiles.forEach(f => formData.append("files", f));
      formData.append("partnerId", uploadPartnerId);
      formData.append("accountId", uploadAccountId);
      if (uploadNotes) formData.append("notes", uploadNotes);
      const res = await fetch("/api/final-walkthroughs", {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Upload failed");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/final-walkthroughs"] });
      toast({ title: "Walkthrough uploaded successfully" });
      setShowUploadDialog(false);
      setUploadPartnerId("");
      setUploadAccountId("");
      setUploadNotes("");
      setUploadFiles([]);
    },
    onError: (err: Error) => {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    },
  });

  const partnerAccounts = accounts?.filter(a => a.partnerId === Number(uploadPartnerId)) || [];

  const handlePartnerChange = (val: string) => {
    setUploadPartnerId(val);
    setUploadAccountId("");
  };

  const formatDate = (d: string | Date) => {
    const date = new Date(d);
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="heading-final-walkthroughs">
            <Video className="w-6 h-6 text-primary" />
            Final Walkthroughs
          </h1>
          <p className="text-sm text-muted-foreground mt-1">Post-cleaning walkthrough videos uploaded by partners</p>
        </div>
        <Button
          onClick={() => setShowUploadDialog(true)}
          className="bg-primary hover:bg-primary/90"
          data-testid="button-upload-walkthrough"
        >
          <Upload className="w-4 h-4 mr-2" />
          Upload Walkthrough
        </Button>
      </div>

      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">Filters:</span>
        </div>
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
        {(filterPartner !== "all" || filterAccount !== "all") && (
          <Button variant="ghost" size="sm" onClick={() => { setFilterPartner("all"); setFilterAccount("all"); }} data-testid="button-clear-filters">
            Clear
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-64" />)}
        </div>
      ) : !walkthroughs || walkthroughs.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <Video className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium">No Walkthroughs Found</h3>
            <p className="text-sm text-muted-foreground mt-2">
              {filterPartner !== "all" || filterAccount !== "all"
                ? "No walkthroughs match the selected filters."
                : "Partners will upload walkthrough videos after cleaning their assigned accounts."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {walkthroughs.map(fw => (
            <Card key={fw.id} data-testid={`card-walkthrough-${fw.id}`}>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="outline" className="flex items-center gap-1" data-testid={`badge-partner-${fw.id}`}>
                        <Users className="w-3 h-3" /> {fw.partnerName}
                      </Badge>
                      <Badge variant="secondary" className="flex items-center gap-1" data-testid={`badge-account-${fw.id}`}>
                        <Building2 className="w-3 h-3" /> {fw.accountName}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {formatDate(fw.createdAt)}
                    </p>
                    {fw.cleaningDurationMinutes != null && (
                      <p className="text-xs text-muted-foreground flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Cleaning time: {fw.cleaningDurationMinutes >= 60
                          ? `${Math.floor(fw.cleaningDurationMinutes / 60)}h ${fw.cleaningDurationMinutes % 60}m`
                          : `${fw.cleaningDurationMinutes}m`}
                      </p>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive shrink-0"
                    onClick={() => setDeleteTarget(fw)}
                    data-testid={`button-delete-walkthrough-${fw.id}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
                <video
                  controls
                  className="w-full rounded-md bg-black"
                  src={`/api/final-walkthroughs/${fw.id}/video`}
                  preload="metadata"
                  data-testid={`video-walkthrough-${fw.id}`}
                />
                {fw.notes && (
                  <p className="text-sm text-muted-foreground bg-muted/30 rounded p-2">{fw.notes}</p>
                )}
                <p className="text-xs text-muted-foreground truncate">{fw.originalName}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {deleteTarget && (
        <AlertDialog open onOpenChange={() => setDeleteTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Walkthrough</AlertDialogTitle>
              <AlertDialogDescription>
                Delete this walkthrough video from {deleteTarget.partnerName} for {deleteTarget.accountName}? This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground"
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
                data-testid="button-confirm-delete"
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}

      {showUploadDialog && (
        <Dialog open onOpenChange={() => setShowUploadDialog(false)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Upload className="w-5 h-5 text-primary" />
                Upload Final Walkthrough
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Partner</Label>
                <Select value={uploadPartnerId} onValueChange={handlePartnerChange}>
                  <SelectTrigger data-testid="select-upload-partner">
                    <SelectValue placeholder="Select a partner" />
                  </SelectTrigger>
                  <SelectContent>
                    {partners?.map(p => (
                      <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Account</Label>
                {uploadPartnerId ? (
                  partnerAccounts.length > 0 ? (
                    <Select value={uploadAccountId} onValueChange={setUploadAccountId}>
                      <SelectTrigger data-testid="select-upload-account">
                        <SelectValue placeholder="Select an account" />
                      </SelectTrigger>
                      <SelectContent>
                        {partnerAccounts.map(a => (
                          <SelectItem key={a.id} value={String(a.id)}>{a.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <p className="text-sm text-muted-foreground">No accounts assigned to this partner.</p>
                  )
                ) : (
                  <p className="text-sm text-muted-foreground">Select a partner first.</p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Video Files</Label>
                <p className="text-xs text-muted-foreground">You can select multiple clips — they'll be automatically combined into one video.</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  multiple
                  className="block w-full text-sm text-muted-foreground file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:bg-primary file:text-primary-foreground hover:file:bg-primary/90 cursor-pointer"
                  onChange={(e) => setUploadFiles(e.target.files ? Array.from(e.target.files) : [])}
                  data-testid="input-upload-video"
                />
                {uploadFiles.length > 0 && (
                  <div className="text-xs text-muted-foreground space-y-0.5">
                    {uploadFiles.map((f, i) => (
                      <p key={i}>{f.name} ({(f.size / 1024 / 1024).toFixed(1)} MB)</p>
                    ))}
                    {uploadFiles.length > 1 && (
                      <p className="text-amber-400">These {uploadFiles.length} clips will be combined into one video.</p>
                    )}
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <Label>Notes (optional)</Label>
                <Textarea
                  value={uploadNotes}
                  onChange={(e) => setUploadNotes(e.target.value)}
                  placeholder="Any notes about this walkthrough..."
                  data-testid="input-upload-notes"
                />
              </div>
              <Button
                className="w-full"
                onClick={() => uploadMutation.mutate()}
                disabled={!uploadPartnerId || !uploadAccountId || uploadFiles.length === 0 || uploadMutation.isPending}
                data-testid="button-submit-walkthrough"
              >
                {uploadMutation.isPending ? (uploadFiles.length > 1 ? "Combining & Uploading..." : "Uploading...") : "Upload Walkthrough"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
