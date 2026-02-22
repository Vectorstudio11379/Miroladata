import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { Users, Shield, User2, Key, UserPlus, Check, X, Clock } from "lucide-react";
import type { User, Section, Permission } from "@shared/schema";

type AccountRequest = {
  id: number;
  username: string;
  name: string;
  position?: string;
  status: string;
  declineReason?: string;
  createdAt: string;
  reviewedAt?: string;
};

export default function AdminUsers() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState("requests");

  const { data: users, isLoading } = useQuery<User[]>({
    queryKey: ["/api/admin/users"],
  });

  const { data: sections } = useQuery<Section[]>({
    queryKey: ["/api/sections"],
  });

  const { data: pendingRequests, isLoading: loadingRequests } = useQuery<AccountRequest[]>({
    queryKey: ["/api/admin/account-requests", "pending"],
    queryFn: async () => {
      const res = await fetch("/api/admin/account-requests?status=pending", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load requests");
      return res.json();
    },
  });

  const { data: allRequests } = useQuery<AccountRequest[]>({
    queryKey: ["/api/admin/account-requests", "all"],
    queryFn: async () => {
      const res = await fetch("/api/admin/account-requests", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load requests");
      return res.json();
    },
  });

  const [permUserId, setPermUserId] = useState<number | null>(null);
  const [permMap, setPermMap] = useState<Record<string, string>>({});

  const { data: userPerms } = useQuery<Permission[]>({
    queryKey: ["/api/admin/users", permUserId, "permissions"],
    enabled: !!permUserId,
  });

  const openPermissions = (userId: number) => {
    setPermUserId(userId);
    setPermMap({});
  };

  const initPermMap = () => {
    if (userPerms && sections) {
      const map: Record<string, string> = {};
      for (const p of userPerms) {
        if (p.sectionId && !p.tableId) {
          map[`section_${p.sectionId}`] = p.accessLevel;
        }
      }
      setPermMap(map);
    }
  };

  const savePermsMutation = useMutation({
    mutationFn: async () => {
      if (!permUserId) return;
      const permList = [];
      for (const [key, level] of Object.entries(permMap)) {
        if (key.startsWith("section_") && level !== "NONE") {
          const sectionId = Number(key.replace("section_", ""));
          permList.push({ sectionId, accessLevel: level });
        }
      }
      await apiRequest("POST", `/api/admin/users/${permUserId}/permissions`, { permissions: permList });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users", permUserId, "permissions"] });
      toast({ title: "Permissions saved" });
      setPermUserId(null);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const [approveId, setApproveId] = useState<number | null>(null);
  const [approvePermMap, setApprovePermMap] = useState<Record<string, string>>({});

  const approveRequest = pendingRequests?.find(r => r.id === approveId);

  const approveMutation = useMutation({
    mutationFn: async () => {
      if (!approveId) return;
      const permList = [];
      for (const [key, level] of Object.entries(approvePermMap)) {
        if (key.startsWith("section_") && level !== "NONE") {
          const sectionId = Number(key.replace("section_", ""));
          permList.push({ sectionId, accessLevel: level });
        }
      }
      await apiRequest("POST", `/api/admin/account-requests/${approveId}/approve`, { permissions: permList });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/account-requests"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      toast({ title: "Account approved", description: "The team member can now sign in." });
      setApproveId(null);
      setApprovePermMap({});
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const [declineId, setDeclineId] = useState<number | null>(null);
  const [declineReason, setDeclineReason] = useState("");

  const declineMutation = useMutation({
    mutationFn: async () => {
      if (!declineId) return;
      await apiRequest("POST", `/api/admin/account-requests/${declineId}/decline`, { reason: declineReason });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/account-requests"] });
      toast({ title: "Request declined" });
      setDeclineId(null);
      setDeclineReason("");
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const pendingCount = pendingRequests?.length || 0;

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Manage Team</h1>
        <p className="text-muted-foreground mt-1">Review account requests and manage team member permissions</p>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="requests" className="gap-2" data-testid="tab-requests">
            <UserPlus className="w-4 h-4" />
            Requests
            {pendingCount > 0 && (
              <Badge variant="destructive" className="ml-1 h-5 w-5 p-0 flex items-center justify-center text-xs">
                {pendingCount}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="team" className="gap-2" data-testid="tab-team">
            <Users className="w-4 h-4" />
            Team Members
          </TabsTrigger>
        </TabsList>

        <TabsContent value="requests" className="space-y-4 mt-4">
          <div className="space-y-2">
            <h2 className="text-lg font-semibold">Pending Requests</h2>
            {loadingRequests ? (
              <div className="space-y-3">
                {[1, 2].map((i) => <Skeleton key={i} className="h-16" />)}
              </div>
            ) : pendingRequests && pendingRequests.length > 0 ? (
              pendingRequests.map((req) => (
                <Card key={req.id} data-testid={`card-request-${req.id}`}>
                  <CardContent className="p-4 flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-yellow-500/10 flex items-center justify-center text-sm font-medium text-yellow-500 shrink-0">
                        <Clock className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium truncate">{req.name}</p>
                        <p className="text-sm text-muted-foreground truncate">Username: {req.username}</p>
                        {req.position && (
                          <p className="text-sm text-muted-foreground truncate">Position: {req.position}</p>
                        )}
                        <p className="text-xs text-muted-foreground">
                          Requested {new Date(req.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="default"
                        onClick={() => { setApproveId(req.id); setApprovePermMap({}); }}
                        data-testid={`button-approve-${req.id}`}
                      >
                        <Check className="w-4 h-4 mr-1" />
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => { setDeclineId(req.id); setDeclineReason(""); }}
                        data-testid={`button-decline-${req.id}`}
                      >
                        <X className="w-4 h-4 mr-1" />
                        Decline
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))
            ) : (
              <Card>
                <CardContent className="p-6 text-center">
                  <UserPlus className="w-8 h-8 mx-auto text-muted-foreground/40 mb-2" />
                  <p className="text-muted-foreground text-sm">No pending account requests</p>
                </CardContent>
              </Card>
            )}
          </div>

          {allRequests && allRequests.filter(r => r.status !== "pending").length > 0 && (
            <div className="space-y-2">
              <h2 className="text-lg font-semibold">Previous Requests</h2>
              {allRequests.filter(r => r.status !== "pending").map((req) => (
                <Card key={req.id} className="opacity-70">
                  <CardContent className="p-4 flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-medium shrink-0 ${
                        req.status === "approved" ? "bg-green-500/10 text-green-500" : "bg-red-500/10 text-red-500"
                      }`}>
                        {req.status === "approved" ? <Check className="w-5 h-5" /> : <X className="w-5 h-5" />}
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium truncate">{req.name}</p>
                        <p className="text-sm text-muted-foreground truncate">Username: {req.username}</p>
                      </div>
                    </div>
                    <Badge variant={req.status === "approved" ? "default" : "destructive"}>
                      {req.status === "approved" ? "Approved" : "Declined"}
                    </Badge>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="team" className="space-y-4 mt-4">
          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}
            </div>
          ) : users && users.length > 0 ? (
            <div className="space-y-2">
              {users.map((u) => (
                <Card key={u.id}>
                  <CardContent className="p-4 flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-sm font-medium text-primary shrink-0">
                        {u.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium truncate">{u.name}</p>
                        <p className="text-sm text-muted-foreground truncate">@{u.username}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={u.role === "admin" ? "default" : "secondary"} data-testid={`badge-role-${u.id}`}>
                        {u.role === "admin" ? (
                          <><Shield className="w-3 h-3 mr-1" />Admin</>
                        ) : (
                          <><User2 className="w-3 h-3 mr-1" />Team Member</>
                        )}
                      </Badge>
                      {u.role !== "admin" && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openPermissions(u.id)}
                          data-testid={`button-permissions-${u.id}`}
                        >
                          <Key className="w-3.5 h-3.5 mr-1" />
                          Permissions
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card>
              <CardContent className="p-8 text-center">
                <Users className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
                <p className="text-muted-foreground">No users found</p>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      <Dialog
        open={!!permUserId}
        onOpenChange={(v) => { if (!v) setPermUserId(null); else initPermMap(); }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Key className="w-5 h-5" />
              Section Permissions
            </DialogTitle>
            <DialogDescription>
              Set access level per section for this team member.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              EDIT allows creating/modifying rows. VIEW is read-only. NONE hides the section.
            </p>

            {sections?.map((section) => (
              <div key={section.id} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{section.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {section.sectionType === "DATA_SHEETS" ? "Data Sheets" : section.sectionType === "SALES" ? "Sales" : "Cleaning Ops"}
                  </p>
                </div>
                <Select
                  value={permMap[`section_${section.id}`] || "NONE"}
                  onValueChange={(v) => setPermMap(prev => ({ ...prev, [`section_${section.id}`]: v }))}
                >
                  <SelectTrigger className="w-32" data-testid={`select-perm-section-${section.id}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">None</SelectItem>
                    <SelectItem value="VIEW">View</SelectItem>
                    <SelectItem value="EDIT">Edit</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ))}

            <Button
              onClick={() => savePermsMutation.mutate()}
              disabled={savePermsMutation.isPending}
              className="w-full"
              data-testid="button-save-permissions"
            >
              {savePermsMutation.isPending ? "Saving..." : "Save Permissions"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!approveId}
        onOpenChange={(v) => { if (!v) { setApproveId(null); setApprovePermMap({}); } }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Check className="w-5 h-5 text-green-500" />
              Approve Account Request
            </DialogTitle>
            <DialogDescription>
              Approve this request and assign section access.
            </DialogDescription>
          </DialogHeader>

          {approveRequest && (
            <div className="space-y-4">
              <div className="bg-muted/50 rounded-lg p-4 space-y-1">
                <p className="text-sm"><span className="font-medium">Name:</span> {approveRequest.name}</p>
                <p className="text-sm"><span className="font-medium">Username:</span> {approveRequest.username}</p>
                {approveRequest.position && (
                  <p className="text-sm"><span className="font-medium">Position:</span> {approveRequest.position}</p>
                )}
                <p className="text-sm"><span className="font-medium">Requested:</span> {new Date(approveRequest.createdAt).toLocaleDateString()}</p>
              </div>

              <div>
                <h4 className="text-sm font-semibold mb-3">Assign Section Access</h4>
                {sections?.map((section) => (
                  <div key={section.id} className="flex items-center justify-between gap-3 mb-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{section.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {section.sectionType === "DATA_SHEETS" ? "Data Sheets" : section.sectionType === "SALES" ? "Sales" : "Cleaning Ops"}
                      </p>
                    </div>
                    <Select
                      value={approvePermMap[`section_${section.id}`] || "NONE"}
                      onValueChange={(v) => setApprovePermMap(prev => ({ ...prev, [`section_${section.id}`]: v }))}
                    >
                      <SelectTrigger className="w-32" data-testid={`select-approve-perm-${section.id}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NONE">None</SelectItem>
                        <SelectItem value="VIEW">View</SelectItem>
                        <SelectItem value="EDIT">Edit</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>

              <Button
                onClick={() => approveMutation.mutate()}
                disabled={approveMutation.isPending}
                className="w-full"
                data-testid="button-confirm-approve"
              >
                {approveMutation.isPending ? "Approving..." : "Approve & Create Account"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!declineId}
        onOpenChange={(v) => { if (!v) { setDeclineId(null); setDeclineReason(""); } }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <X className="w-5 h-5 text-red-500" />
              Decline Request
            </DialogTitle>
            <DialogDescription>
              Optionally provide a reason for declining this request.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="decline-reason">Reason (optional)</Label>
              <Textarea
                id="decline-reason"
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                placeholder="Why is this request being declined?"
                data-testid="input-decline-reason"
              />
            </div>
            <Button
              variant="destructive"
              onClick={() => declineMutation.mutate()}
              disabled={declineMutation.isPending}
              className="w-full"
              data-testid="button-confirm-decline"
            >
              {declineMutation.isPending ? "Declining..." : "Decline Request"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
