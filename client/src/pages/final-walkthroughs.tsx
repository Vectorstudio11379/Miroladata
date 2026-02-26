import { useState, useRef, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Video, Trash2, Building2, Users, Calendar, Filter, Upload, Clock, User,
  CheckCircle, XCircle, Bell, Shield, BarChart3,
} from "lucide-react";
import { GeoDenialDialog } from "@/components/geo-denial";
import type { FinalWalkthrough, Partner, CleaningAccount } from "@shared/schema";

type MyPermissions = { isAdmin: boolean; access: Record<string, Record<string, string>> };

type EnrichedWalkthrough = FinalWalkthrough & {
  partnerName: string | null;
  assignedUserName: string | null;
  accountName: string;
  reviewedByName: string | null;
};

type ApprovalStat = { name: string; type: string; approved: number; denied: number; pending: number };

type NotificationPref = { id: number; userId: number; eventType: string; enabled: boolean; userName: string };

const EVENT_TYPES = [
  { key: "questionnaire_submitted", label: "Questionnaire Submitted" },
  { key: "walkthrough_uploaded", label: "Walkthrough Uploaded" },
  { key: "clean_started", label: "Clean Started" },
  { key: "clean_ended", label: "Clean Ended" },
];

export default function FinalWalkthroughsPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [filterPartner, setFilterPartner] = useState<string>("all");
  const [filterAccount, setFilterAccount] = useState<string>("all");
  const [filterApproval, setFilterApproval] = useState<string>("all");
  const [deleteTarget, setDeleteTarget] = useState<EnrichedWalkthrough | null>(null);
  const [denyTarget, setDenyTarget] = useState<EnrichedWalkthrough | null>(null);
  const [denyNotes, setDenyNotes] = useState("");
  const [showNotifSettings, setShowNotifSettings] = useState(false);
  const [activeTab, setActiveTab] = useState("walkthroughs");
  const [showUploadDialog, setShowUploadDialog] = useState(false);
  const [uploadMode, setUploadMode] = useState<"partner" | "team">("partner");
  const [uploadPartnerId, setUploadPartnerId] = useState("");
  const [uploadUserId, setUploadUserId] = useState("");
  const [uploadAccountId, setUploadAccountId] = useState("");
  const [uploadNotes, setUploadNotes] = useState("");
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [geoDenied, setGeoDenied] = useState(false);
  const [geoDeniedDistance, setGeoDeniedDistance] = useState<number | undefined>();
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

  const { data: usTeamMembers } = useQuery<{ id: number; name: string; role: string }[]>({
    queryKey: ["/api/us-team-members"],
  });

  const { data: myPerms } = useQuery<MyPermissions>({ queryKey: ["/api/my-permissions"] });
  const canApprove = useMemo(() => {
    if (!myPerms) return false;
    if (myPerms.isAdmin) return true;
    return myPerms.access?.["CLEANING_OPS"]?.["approve_walkthroughs"] === "EDIT";
  }, [myPerms]);
  const canManageNotifs = useMemo(() => {
    if (!myPerms) return false;
    if (myPerms.isAdmin) return true;
    const opsAccess = myPerms.access?.["CLEANING_OPS"] || {};
    return opsAccess["partner_notifications"] === "EDIT" || opsAccess["partner_notifications"] === "VIEW";
  }, [myPerms]);

  const { data: approvalStats } = useQuery<ApprovalStat[]>({
    queryKey: ["/api/final-walkthroughs/approval-stats"],
    enabled: activeTab === "stats",
  });

  const filteredWalkthroughs = useMemo(() => {
    if (!walkthroughs) return [];
    if (filterApproval === "all") return walkthroughs;
    if (filterApproval === "pending") return walkthroughs.filter(w => !w.approvalStatus);
    return walkthroughs.filter(w => w.approvalStatus === filterApproval);
  }, [walkthroughs, filterApproval]);

  const myAccounts = accounts?.filter(a => {
    if (isAdmin) return true;
    if ((a as any).assignedUserId === user?.id) return true;
    if (a.partnerId) {
      const myPartner = partners?.find(p => (p as any).userId === user?.id);
      if (myPartner && a.partnerId === myPartner.id) return true;
    }
    return false;
  }) || [];

  const reviewMutation = useMutation({
    mutationFn: async ({ id, status, notes }: { id: number; status: string; notes?: string }) => {
      await apiRequest("PATCH", `/api/final-walkthroughs/${id}/review`, { status, notes });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/final-walkthroughs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/final-walkthroughs/approval-stats"] });
      toast({ title: "Walkthrough reviewed" });
      setDenyTarget(null);
      setDenyNotes("");
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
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

  const getUserLocation = (): Promise<{ latitude: number; longitude: number }> => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error("Geolocation is not supported by your browser"));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        (err) => reject(new Error(err.code === 1 ? "Location access denied. Please enable location services." : "Could not get your location. Please try again.")),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    });
  };

  const CHUNK_SIZE = 5 * 1024 * 1024;

  const sendChunkWithRetry = async (uploadId: string, chunkIndex: number, chunkBlob: Blob, maxRetries = 3): Promise<void> => {
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        const formData = new FormData();
        formData.append("chunk", chunkBlob, "chunk");
        formData.append("uploadId", uploadId);
        formData.append("chunkIndex", String(chunkIndex));
        const res = await fetch("/api/final-walkthroughs/upload-chunk", {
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

  const chunkedUpload = async (file: File, metadata: { accountId: string; partnerId: string | null; assignedUserId: string | null; notes: string }) => {
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

    const initRes = await fetch("/api/final-walkthroughs/init-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        accountId: Number(metadata.accountId),
        partnerId: metadata.partnerId ? Number(metadata.partnerId) : null,
        assignedUserId: metadata.assignedUserId ? Number(metadata.assignedUserId) : null,
        notes: metadata.notes || null,
        fileName: file.name,
        fileSize: file.size,
        totalChunks,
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

    const completeRes = await fetch("/api/final-walkthroughs/complete-upload", {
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
      if (uploadFiles.length === 0 || !uploadAccountId) throw new Error("Missing required fields");
      const effectiveMode = isAdmin ? uploadMode : "team";
      const effectiveUserId = isAdmin ? uploadUserId : String(user?.id);
      if (effectiveMode === "partner" && !uploadPartnerId) throw new Error("Select a partner");
      if (effectiveMode === "team" && !effectiveUserId) throw new Error("Select a team member");

      if (!isAdmin && user?.role === "team_member") {
        const coords = await getUserLocation();
        const geoRes = await fetch("/api/team/check-geo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ accountId: Number(uploadAccountId), latitude: coords.latitude, longitude: coords.longitude }),
        });
        const geoData = await geoRes.json();
        if (!geoRes.ok) throw new Error(geoData.message || "Geo-check failed");
        if (!geoData.allowed) {
          setGeoDeniedDistance(geoData.distance);
          setGeoDenied(true);
          throw new Error("geo_denied");
        }
      }

      const totalSize = uploadFiles.reduce((sum, f) => sum + f.size, 0);
      const metadata = {
        accountId: uploadAccountId,
        partnerId: effectiveMode === "partner" ? uploadPartnerId : null,
        assignedUserId: effectiveMode === "team" ? effectiveUserId : null,
        notes: uploadNotes,
      };

      if (uploadFiles.length === 1 && totalSize > 50 * 1024 * 1024) {
        return chunkedUpload(uploadFiles[0], metadata);
      }

      const formData = new FormData();
      uploadFiles.forEach(f => formData.append("files", f));
      if (effectiveMode === "partner") {
        formData.append("partnerId", uploadPartnerId);
      } else {
        formData.append("assignedUserId", effectiveUserId);
      }
      formData.append("accountId", uploadAccountId);
      if (uploadNotes) formData.append("notes", uploadNotes);

      return new Promise<any>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.withCredentials = true;
        xhr.timeout = 300000;
        xhr.open("POST", "/api/final-walkthroughs");
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            setUploadProgress(Math.round((e.loaded / e.total) * 100));
          }
        };
        xhr.onload = () => {
          setUploadProgress(null);
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(JSON.parse(xhr.responseText));
          } else if (xhr.status === 413) {
            reject(new Error("File is too large. Please try a smaller file or compress the video."));
          } else if (xhr.status === 502 || xhr.status === 504) {
            reject(new Error("Server timed out processing the upload. Please try again."));
          } else {
            try {
              const err = JSON.parse(xhr.responseText);
              reject(new Error(err.message || `Upload failed (status ${xhr.status})`));
            } catch {
              reject(new Error(`Upload failed (status ${xhr.status}). The file may be too large for direct upload.`));
            }
          }
        };
        xhr.onerror = () => {
          setUploadProgress(null);
          reject(new Error("Network error — check your connection and try again."));
        };
        xhr.ontimeout = () => {
          setUploadProgress(null);
          reject(new Error("Upload timed out. Please check your connection and try again."));
        };
        xhr.send(formData);
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/final-walkthroughs"] });
      toast({ title: "Walkthrough uploaded successfully" });
      setShowUploadDialog(false);
      resetUploadForm();
    },
    onError: (err: Error) => {
      if (err.message === "geo_denied") return;
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    },
  });

  const resetUploadForm = () => {
    setUploadPartnerId("");
    setUploadUserId("");
    setUploadAccountId("");
    setUploadNotes("");
    setUploadFiles([]);
    setUploadProgress(null);
    setUploadMode("partner");
  };

  const uploadAccountOptions = (() => {
    if (!isAdmin) return myAccounts;
    if (uploadMode === "partner" && uploadPartnerId) {
      return accounts?.filter(a => a.partnerId === Number(uploadPartnerId)) || [];
    }
    if (uploadMode === "team" && uploadUserId) {
      return accounts?.filter(a => (a as any).assignedUserId === Number(uploadUserId)) || [];
    }
    return [];
  })();

  const handleModeChange = (mode: "partner" | "team") => {
    setUploadMode(mode);
    setUploadPartnerId("");
    setUploadUserId("");
    setUploadAccountId("");
  };

  const handleAssigneeChange = (val: string) => {
    if (uploadMode === "partner") {
      setUploadPartnerId(val);
    } else {
      setUploadUserId(val);
    }
    setUploadAccountId("");
  };

  const totalUploadSize = uploadFiles.reduce((sum, f) => sum + f.size, 0);

  const formatDate = (d: string | Date) => {
    const date = new Date(d);
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  };

  const getSubmitterLabel = (fw: EnrichedWalkthrough) => {
    if (fw.partnerName) return { label: fw.partnerName, type: "Partner" };
    if (fw.assignedUserName) return { label: fw.assignedUserName, type: "US Team" };
    return { label: "Unknown", type: "" };
  };

  const getApprovalBadge = (fw: EnrichedWalkthrough) => {
    if (fw.approvalStatus === "approved") return <Badge className="bg-green-600 text-white" data-testid={`badge-approved-${fw.id}`}><CheckCircle className="w-3 h-3 mr-1" />Approved</Badge>;
    if (fw.approvalStatus === "denied") return <Badge className="bg-red-600 text-white" data-testid={`badge-denied-${fw.id}`}><XCircle className="w-3 h-3 mr-1" />Denied</Badge>;
    return <Badge variant="outline" className="border-yellow-500 text-yellow-400" data-testid={`badge-pending-${fw.id}`}><Clock className="w-3 h-3 mr-1" />Pending Review</Badge>;
  };

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="heading-final-walkthroughs">
            <Video className="w-6 h-6 text-primary" />
            Final Walkthroughs
          </h1>
          <p className="text-sm text-muted-foreground mt-1">Post-cleaning walkthrough videos uploaded by partners and team members</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canManageNotifs && (
            <Button
              variant="outline"
              onClick={() => setShowNotifSettings(true)}
              data-testid="button-partner-notifications"
            >
              <Bell className="w-4 h-4 mr-2" />
              Partner Notifications
            </Button>
          )}
          <Button
            onClick={() => { resetUploadForm(); setShowUploadDialog(true); }}
            className="bg-primary hover:bg-primary/90"
            data-testid="button-upload-walkthrough"
          >
            <Upload className="w-4 h-4 mr-2" />
            Upload Walkthrough
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="walkthroughs" data-testid="tab-walkthroughs">
            <Video className="w-4 h-4 mr-2" />Walkthroughs
          </TabsTrigger>
          <TabsTrigger value="stats" data-testid="tab-stats">
            <BarChart3 className="w-4 h-4 mr-2" />Approval Log
          </TabsTrigger>
        </TabsList>

        <TabsContent value="walkthroughs" className="space-y-4 mt-4">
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
            <Select value={filterApproval} onValueChange={setFilterApproval}>
              <SelectTrigger className="w-[180px]" data-testid="select-filter-approval">
                <Shield className="w-4 h-4 mr-2 text-muted-foreground" />
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="denied">Denied</SelectItem>
              </SelectContent>
            </Select>
            {(filterPartner !== "all" || filterAccount !== "all" || filterApproval !== "all") && (
              <Button variant="ghost" size="sm" onClick={() => { setFilterPartner("all"); setFilterAccount("all"); setFilterApproval("all"); }} data-testid="button-clear-filters">
                Clear
              </Button>
            )}
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-64" />)}
            </div>
          ) : filteredWalkthroughs.length === 0 ? (
            <Card>
              <CardContent className="p-12 text-center">
                <Video className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                <h3 className="text-lg font-medium">No Walkthroughs Found</h3>
                <p className="text-sm text-muted-foreground mt-2">
                  {filterPartner !== "all" || filterAccount !== "all" || filterApproval !== "all"
                    ? "No walkthroughs match the selected filters."
                    : "Partners and team members will upload walkthrough videos after cleaning their assigned accounts."}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredWalkthroughs.map(fw => {
                return (
                  <Card key={fw.id} data-testid={`card-walkthrough-${fw.id}`}>
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            {fw.partnerName ? (
                              <Badge variant="outline" className="flex items-center gap-1" data-testid={`badge-partner-${fw.id}`}>
                                <Users className="w-3 h-3" /> {fw.partnerName}
                              </Badge>
                            ) : fw.assignedUserName ? (
                              <Badge variant="outline" className="flex items-center gap-1 border-orange-500 text-orange-400" data-testid={`badge-user-${fw.id}`}>
                                <User className="w-3 h-3" /> {fw.assignedUserName} (US Team)
                              </Badge>
                            ) : null}
                            <Badge variant="secondary" className="flex items-center gap-1" data-testid={`badge-account-${fw.id}`}>
                              <Building2 className="w-3 h-3" /> {fw.accountName}
                            </Badge>
                            {getApprovalBadge(fw)}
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

                      {fw.approvalStatus === "denied" && fw.reviewNotes && (
                        <div className="bg-red-950/30 border border-red-800/50 rounded p-2 space-y-1">
                          <p className="text-xs font-medium text-red-400">Denial Notes:</p>
                          <p className="text-sm text-muted-foreground">{fw.reviewNotes}</p>
                          {fw.reviewedByName && (
                            <p className="text-xs text-muted-foreground">Reviewed by: {fw.reviewedByName}</p>
                          )}
                        </div>
                      )}
                      {fw.approvalStatus === "approved" && fw.reviewedByName && (
                        <p className="text-xs text-muted-foreground">Approved by: {fw.reviewedByName}</p>
                      )}

                      {canApprove && (
                        <div className="flex items-center gap-2 pt-1 border-t">
                          <Button
                            variant="outline"
                            size="sm"
                            className="border-green-600 text-green-400"
                            onClick={() => reviewMutation.mutate({ id: fw.id, status: "approved" })}
                            disabled={reviewMutation.isPending}
                            data-testid={`button-approve-${fw.id}`}
                          >
                            <CheckCircle className="w-3.5 h-3.5 mr-1" />
                            Approve
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="border-red-600 text-red-400"
                            onClick={() => { setDenyTarget(fw); setDenyNotes(""); }}
                            disabled={reviewMutation.isPending}
                            data-testid={`button-deny-${fw.id}`}
                          >
                            <XCircle className="w-3.5 h-3.5 mr-1" />
                            Deny
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="stats" className="mt-4">
          <Card>
            <CardContent className="p-4">
              <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-primary" />
                Walkthrough Approval Log
              </h3>
              {!approvalStats || approvalStats.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">No walkthrough data yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left p-2">Name</th>
                        <th className="text-left p-2">Type</th>
                        <th className="text-center p-2">Approved</th>
                        <th className="text-center p-2">Denied</th>
                        <th className="text-center p-2">Pending</th>
                        <th className="text-center p-2">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {approvalStats.map((stat, i) => (
                        <tr key={i} className="border-b last:border-0" data-testid={`stat-row-${i}`}>
                          <td className="p-2 font-medium">{stat.name}</td>
                          <td className="p-2"><Badge variant="outline" className="text-xs">{stat.type}</Badge></td>
                          <td className="p-2 text-center text-green-400 font-bold">{stat.approved}</td>
                          <td className="p-2 text-center text-red-400 font-bold">{stat.denied}</td>
                          <td className="p-2 text-center text-yellow-400">{stat.pending}</td>
                          <td className="p-2 text-center font-bold">{stat.approved + stat.denied + stat.pending}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {denyTarget && (
        <Dialog open onOpenChange={() => setDenyTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-red-400">
                <XCircle className="w-5 h-5" />
                Deny Walkthrough
              </DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              Denying walkthrough for <span className="font-medium text-foreground">{denyTarget.accountName}</span>
            </p>
            <div className="space-y-2">
              <Label>Issues / Notes</Label>
              <Textarea
                value={denyNotes}
                onChange={(e) => setDenyNotes(e.target.value)}
                placeholder="Describe the issues with this walkthrough..."
                rows={4}
                data-testid="input-deny-notes"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDenyTarget(null)} data-testid="button-cancel-deny">Cancel</Button>
              <Button
                variant="destructive"
                onClick={() => reviewMutation.mutate({ id: denyTarget.id, status: "denied", notes: denyNotes })}
                disabled={reviewMutation.isPending}
                data-testid="button-confirm-deny"
              >
                Deny Walkthrough
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {showNotifSettings && <PartnerNotificationSettings onClose={() => setShowNotifSettings(false)} />}

      {deleteTarget && (
        <AlertDialog open onOpenChange={() => setDeleteTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Walkthrough</AlertDialogTitle>
              <AlertDialogDescription>
                Delete this walkthrough video for {deleteTarget.accountName}? This cannot be undone.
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
        <Dialog open onOpenChange={() => { setShowUploadDialog(false); resetUploadForm(); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Upload className="w-5 h-5 text-primary" />
                Upload Final Walkthrough
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              {isAdmin ? (
                <>
                  <div className="flex gap-2">
                    <Button
                      variant={uploadMode === "partner" ? "default" : "outline"}
                      size="sm"
                      onClick={() => handleModeChange("partner")}
                      data-testid="button-upload-mode-partner"
                    >
                      Partner
                    </Button>
                    <Button
                      variant={uploadMode === "team" ? "default" : "outline"}
                      size="sm"
                      onClick={() => handleModeChange("team")}
                      data-testid="button-upload-mode-team"
                    >
                      US Team Member
                    </Button>
                  </div>
                  <div className="space-y-2">
                    <Label>{uploadMode === "partner" ? "Partner" : "Team Member"}</Label>
                    <Select
                      value={uploadMode === "partner" ? uploadPartnerId : uploadUserId}
                      onValueChange={handleAssigneeChange}
                    >
                      <SelectTrigger data-testid="select-upload-assignee">
                        <SelectValue placeholder={uploadMode === "partner" ? "Select a partner" : "Select a team member"} />
                      </SelectTrigger>
                      <SelectContent>
                        {uploadMode === "partner"
                          ? partners?.map(p => (
                              <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                            ))
                          : usTeamMembers?.map(u => (
                              <SelectItem key={u.id} value={String(u.id)}>{u.name}</SelectItem>
                            ))
                        }
                      </SelectContent>
                    </Select>
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Uploading as: <span className="font-medium text-foreground">{user?.name}</span></p>
              )}
              <div className="space-y-2">
                <Label>Account</Label>
                {(isAdmin ? (uploadMode === "partner" ? uploadPartnerId : uploadUserId) : true) ? (
                  uploadAccountOptions.length > 0 ? (
                    <Select value={uploadAccountId} onValueChange={setUploadAccountId}>
                      <SelectTrigger data-testid="select-upload-account">
                        <SelectValue placeholder="Select an account" />
                      </SelectTrigger>
                      <SelectContent>
                        {uploadAccountOptions.map(a => (
                          <SelectItem key={a.id} value={String(a.id)}>{a.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {isAdmin ? "No accounts assigned to this selection." : "No accounts assigned to you."}
                    </p>
                  )
                ) : (
                  <p className="text-sm text-muted-foreground">Select {uploadMode === "partner" ? "a partner" : "a team member"} first.</p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Video Files</Label>
                <p className="text-xs text-muted-foreground">You can select multiple clips — they'll be automatically combined into one video. Max 1GB total.</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*,.mov,.mp4,.m4v,.avi,.mkv,.webm"
                  multiple
                  className="block w-full text-sm text-muted-foreground file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:bg-primary file:text-primary-foreground hover:file:bg-primary/90 cursor-pointer"
                  onChange={(e) => setUploadFiles(e.target.files ? Array.from(e.target.files) : [])}
                  data-testid="input-upload-video"
                />
                {uploadFiles.length > 0 && (
                  <div className="text-xs text-muted-foreground space-y-1">
                    {uploadFiles.map((f, i) => {
                      const ext = f.name.split(".").pop()?.toLowerCase() || "";
                      const isVideo = f.type.startsWith("video/") || ["mov", "mp4", "m4v", "avi", "mkv", "webm", "3gp"].includes(ext);
                      return (
                        <div key={i} className="flex items-center gap-2">
                          {isVideo ? (
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-green-600 text-green-400 shrink-0">
                              <Video className="w-3 h-3 mr-1" />Video
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 shrink-0">File</Badge>
                          )}
                          <span className="truncate">{f.name}</span>
                          <span className="shrink-0">({(f.size / 1024 / 1024).toFixed(1)} MB)</span>
                        </div>
                      );
                    })}
                    <p className="font-medium">Total: {(totalUploadSize / 1024 / 1024).toFixed(1)} MB</p>
                    {totalUploadSize > 1024 * 1024 * 1024 && (
                      <p className="text-red-400">Total file size exceeds 1GB limit.</p>
                    )}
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
              {uploadProgress !== null && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Uploading...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <Progress value={uploadProgress} className="h-2" />
                </div>
              )}
              <Button
                className="w-full"
                onClick={() => uploadMutation.mutate()}
                disabled={
                  !uploadAccountId ||
                  uploadFiles.length === 0 ||
                  totalUploadSize > 1024 * 1024 * 1024 ||
                  uploadMutation.isPending ||
                  (isAdmin && ((uploadMode === "partner" && !uploadPartnerId) || (uploadMode === "team" && !uploadUserId)))
                }
                data-testid="button-submit-walkthrough"
              >
                {uploadMutation.isPending
                  ? (uploadFiles.length > 1 ? "Combining & Uploading..." : "Uploading...")
                  : "Upload Walkthrough"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      <GeoDenialDialog
        open={geoDenied}
        onClose={() => setGeoDenied(false)}
        distance={geoDeniedDistance}
      />
    </div>
  );
}

function PartnerNotificationSettings({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const { data: prefs, isLoading: prefsLoading } = useQuery<NotificationPref[]>({
    queryKey: ["/api/partner-notification-preferences"],
  });
  const { data: allUsers } = useQuery<{ id: number; name: string; role: string }[]>({
    queryKey: ["/api/partner-notification-users"],
  });

  const addMutation = useMutation({
    mutationFn: async ({ userId, eventType }: { userId: number; eventType: string }) => {
      await apiRequest("POST", "/api/partner-notification-preferences", { userId, eventType });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/partner-notification-preferences"] });
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const removeMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/partner-notification-preferences/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/partner-notification-preferences"] });
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const eligibleUsers = allUsers || [];

  const hasPref = (userId: number, eventType: string) => {
    return prefs?.find(p => p.userId === userId && p.eventType === eventType);
  };

  const togglePref = (userId: number, eventType: string) => {
    const existing = hasPref(userId, eventType);
    if (existing) {
      removeMutation.mutate(existing.id);
    } else {
      addMutation.mutate({ userId, eventType });
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-primary" />
            Partner Activity Notifications
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Configure which team members receive notifications when partners perform actions.
          Each person can be subscribed to specific event types.
        </p>
        {prefsLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left p-2 min-w-[140px]">Team Member</th>
                  {EVENT_TYPES.map(et => (
                    <th key={et.key} className="text-center p-2 text-xs min-w-[100px]">{et.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {eligibleUsers.map(u => (
                  <tr key={u.id} className="border-b last:border-0 hover:bg-muted/20" data-testid={`notif-row-${u.id}`}>
                    <td className="p-2 font-medium">
                      <div className="flex items-center gap-2">
                        <User className="w-4 h-4 text-muted-foreground" />
                        {u.name}
                        {u.role === "admin" && <Badge variant="outline" className="text-[10px] px-1 py-0">Admin</Badge>}
                      </div>
                    </td>
                    {EVENT_TYPES.map(et => (
                      <td key={et.key} className="text-center p-2">
                        <Switch
                          checked={!!hasPref(u.id, et.key)}
                          onCheckedChange={() => togglePref(u.id, et.key)}
                          disabled={addMutation.isPending || removeMutation.isPending}
                          data-testid={`switch-notif-${u.id}-${et.key}`}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
                {eligibleUsers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="text-center p-4 text-muted-foreground">No team members found</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex justify-end pt-2">
          <Button variant="outline" onClick={onClose} data-testid="button-close-notif-settings">Close</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
