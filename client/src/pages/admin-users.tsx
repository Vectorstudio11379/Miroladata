import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useToast } from "@/hooks/use-toast";
import { Users, Shield, User2, Key, UserPlus, Check, X, Clock, ChevronRight, Flame, RotateCcw } from "lucide-react";
import type { User, Section, Permission } from "@shared/schema";
import { SUBSECTIONS } from "@shared/schema";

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

function buildPermListFromMap(permMap: Record<string, string>) {
  const permList: { sectionId: number; accessLevel: string; subsection?: string }[] = [];
  for (const [key, level] of Object.entries(permMap)) {
    if (key.startsWith("section_") && !key.includes("_sub_")) {
      const sectionId = Number(key.replace("section_", ""));
      if (level !== "NONE") {
        permList.push({ sectionId, accessLevel: level });
      }
    }
    if (key.includes("_sub_")) {
      const parts = key.split("_sub_");
      const sectionId = Number(parts[0].replace("section_", ""));
      const subsection = parts[1];
      if (level !== "NONE") {
        permList.push({ sectionId, accessLevel: level, subsection });
      }
    }
  }
  return permList;
}

function initMapFromPerms(perms: Permission[], sections: Section[]) {
  const map: Record<string, string> = {};
  for (const p of perms) {
    if (p.sectionId && !p.tableId && !p.subsection) {
      map[`section_${p.sectionId}`] = p.accessLevel;
    }
    if (p.sectionId && p.subsection) {
      map[`section_${p.sectionId}_sub_${p.subsection}`] = p.accessLevel;
    }
  }
  return map;
}

function PermissionEditor({ permMap, setPermMap, sections }: {
  permMap: Record<string, string>;
  setPermMap: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  sections: Section[];
}) {
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});

  const getSectionLabel = (st: string) => {
    if (st === "DATA_SHEETS") return "Data Sheets";
    if (st === "SALES") return "Sales";
    return "Cleaning Ops";
  };

  const handleSectionChange = (sectionId: number, sectionType: string, value: string) => {
    setPermMap(prev => {
      const next = { ...prev, [`section_${sectionId}`]: value };
      const subs = SUBSECTIONS[sectionType];
      if (subs) {
        for (const sub of subs) {
          const subKey = `section_${sectionId}_sub_${sub.key}`;
          if (!prev[subKey]) {
          }
        }
      }
      return next;
    });
  };

  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        EDIT allows creating/modifying. VIEW is read-only. NONE hides the section.
      </p>
      <p className="text-xs text-muted-foreground">
        Expand a section to set access per subsection. Subsections without an explicit setting inherit the section level.
      </p>

      {sections?.map((section) => {
        const subs = SUBSECTIONS[section.sectionType];
        const hasSubs = subs && subs.length > 0;
        const isOpen = expanded[section.id] || false;
        const sectionLevel = permMap[`section_${section.id}`] || "NONE";

        return (
          <div key={section.id} className="border rounded-lg overflow-hidden">
            <div className="flex items-center justify-between gap-3 p-3 bg-muted/20">
              <div className="flex items-center gap-2 min-w-0">
                {hasSubs && (
                  <button
                    type="button"
                    onClick={() => setExpanded(prev => ({ ...prev, [section.id]: !isOpen }))}
                    className="p-0.5 rounded hover:bg-muted transition-colors"
                    data-testid={`toggle-section-${section.id}`}
                  >
                    <ChevronRight className={`w-4 h-4 transition-transform ${isOpen ? "rotate-90" : ""}`} />
                  </button>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium">{section.name}</p>
                  <p className="text-xs text-muted-foreground">{getSectionLabel(section.sectionType)}</p>
                </div>
              </div>
              <Select
                value={sectionLevel}
                onValueChange={(v) => handleSectionChange(section.id, section.sectionType, v)}
              >
                <SelectTrigger className="w-28" data-testid={`select-perm-section-${section.id}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">None</SelectItem>
                  <SelectItem value="VIEW">View</SelectItem>
                  <SelectItem value="EDIT">Edit</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {hasSubs && isOpen && (
              <div className="border-t">
                {subs.map((sub) => {
                  const subKey = `section_${section.id}_sub_${sub.key}`;
                  const subLevel = permMap[subKey] || "";
                  const inheritLabel = sectionLevel === "NONE" ? "None" : sectionLevel === "VIEW" ? "View" : "Edit";

                  return (
                    <div key={sub.key} className="flex items-center justify-between gap-3 px-3 py-2 pl-10 border-b last:border-b-0 bg-background">
                      <p className="text-sm text-muted-foreground">{sub.label}</p>
                      <Select
                        value={subLevel || "INHERIT"}
                        onValueChange={(v) => setPermMap(prev => {
                          if (v === "INHERIT") {
                            const next = { ...prev };
                            delete next[subKey];
                            return next;
                          }
                          return { ...prev, [subKey]: v };
                        })}
                      >
                        <SelectTrigger className="w-28" data-testid={`select-perm-sub-${sub.key}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="INHERIT">Inherit ({inheritLabel})</SelectItem>
                          <SelectItem value="NONE">None</SelectItem>
                          <SelectItem value="VIEW">View</SelectItem>
                          <SelectItem value="EDIT">Edit</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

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

  type FiredUser = { id: number; username: string; name: string; role: string; createdAt: string; firedAt: string };

  const { data: firedUsers, isLoading: loadingFired } = useQuery<FiredUser[]>({
    queryKey: ["/api/admin/fired-users"],
  });

  const [fireConfirmId, setFireConfirmId] = useState<number | null>(null);
  const fireConfirmUser = users?.find(u => u.id === fireConfirmId);

  const fireMutation = useMutation({
    mutationFn: async (userId: number) => {
      await apiRequest("POST", `/api/admin/users/${userId}/fire`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/fired-users"] });
      toast({ title: "Team member has been fired", description: "All access has been removed." });
      setFireConfirmId(null);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const reinstateMutation = useMutation({
    mutationFn: async (userId: number) => {
      await apiRequest("POST", `/api/admin/users/${userId}/reinstate`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/fired-users"] });
      toast({ title: "Team member reinstated", description: "Their previous access has been restored." });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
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

  useEffect(() => {
    if (userPerms && sections && permUserId) {
      setPermMap(initMapFromPerms(userPerms, sections));
    }
  }, [userPerms, sections, permUserId]);

  const savePermsMutation = useMutation({
    mutationFn: async () => {
      if (!permUserId) return;
      const permList = buildPermListFromMap(permMap);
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
      const permList = buildPermListFromMap(approvePermMap);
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
          <TabsTrigger value="fired" className="gap-2" data-testid="tab-fired">
            <Flame className="w-4 h-4" />
            Fired Members
            {(firedUsers?.length ?? 0) > 0 && (
              <Badge variant="secondary" className="ml-1 h-5 min-w-5 p-0 flex items-center justify-center text-xs">
                {firedUsers?.length}
              </Badge>
            )}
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
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => openPermissions(u.id)}
                            data-testid={`button-permissions-${u.id}`}
                          >
                            <Key className="w-3.5 h-3.5 mr-1" />
                            Permissions
                          </Button>
                          <Button
                            size="sm"
                            className="bg-red-600 hover:bg-red-700 text-white font-bold"
                            onClick={() => setFireConfirmId(u.id)}
                            data-testid={`button-fire-${u.id}`}
                          >
                            <Flame className="w-3.5 h-3.5 mr-1" />
                            YOU'RE FIRED
                          </Button>
                        </>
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

        <TabsContent value="fired" className="space-y-4 mt-4">
          {loadingFired ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}
            </div>
          ) : firedUsers && firedUsers.length > 0 ? (
            <div className="space-y-2">
              {firedUsers.map((u) => (
                <Card key={u.id} className="border-red-500/20" data-testid={`card-fired-${u.id}`}>
                  <CardContent className="p-4 flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-red-500/10 flex items-center justify-center text-sm font-medium text-red-500 shrink-0">
                        <Flame className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium truncate">{u.name}</p>
                        <p className="text-sm text-muted-foreground truncate">@{u.username}</p>
                        <p className="text-xs text-red-400">
                          Fired on {new Date(u.firedAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => reinstateMutation.mutate(u.id)}
                      disabled={reinstateMutation.isPending}
                      data-testid={`button-reinstate-${u.id}`}
                    >
                      <RotateCcw className="w-3.5 h-3.5 mr-1" />
                      Reinstate
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card>
              <CardContent className="p-8 text-center">
                <Flame className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
                <p className="text-muted-foreground">No fired team members</p>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      <Dialog
        open={!!fireConfirmId}
        onOpenChange={(v) => { if (!v) setFireConfirmId(null); }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-500">
              <Flame className="w-5 h-5" />
              Confirm Termination
            </DialogTitle>
            <DialogDescription>
              This will remove all access for this team member. Their data (bookings, stats, etc.) will be preserved. You can reinstate them later if needed.
            </DialogDescription>
          </DialogHeader>
          {fireConfirmUser && (
            <div className="space-y-4">
              <div className="bg-red-500/5 border border-red-500/20 rounded-lg p-4 space-y-1">
                <p className="text-sm"><span className="font-medium">Name:</span> {fireConfirmUser.name}</p>
                <p className="text-sm"><span className="font-medium">Username:</span> {fireConfirmUser.username}</p>
              </div>
              <Button
                className="w-full bg-red-600 hover:bg-red-700 text-white font-bold text-base py-5"
                onClick={() => fireMutation.mutate(fireConfirmUser.id)}
                disabled={fireMutation.isPending}
                data-testid="button-confirm-fire"
              >
                <Flame className="w-4 h-4 mr-2" />
                {fireMutation.isPending ? "Processing..." : "YOU'RE FIRED"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!permUserId}
        onOpenChange={(v) => { if (!v) setPermUserId(null); }}
      >
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Key className="w-5 h-5" />
              Permissions
            </DialogTitle>
            <DialogDescription>
              Set access level per section and subsection for this team member.
            </DialogDescription>
          </DialogHeader>

          {sections && (
            <div className="space-y-4">
              <PermissionEditor permMap={permMap} setPermMap={setPermMap} sections={sections} />

              <Button
                onClick={() => savePermsMutation.mutate()}
                disabled={savePermsMutation.isPending}
                className="w-full"
                data-testid="button-save-permissions"
              >
                {savePermsMutation.isPending ? "Saving..." : "Save Permissions"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!approveId}
        onOpenChange={(v) => { if (!v) { setApproveId(null); setApprovePermMap({}); } }}
      >
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Check className="w-5 h-5 text-green-500" />
              Approve Account Request
            </DialogTitle>
            <DialogDescription>
              Approve this request and assign section access.
            </DialogDescription>
          </DialogHeader>

          {approveRequest && sections && (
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
                <h4 className="text-sm font-semibold mb-3">Assign Access</h4>
                <PermissionEditor permMap={approvePermMap} setPermMap={setApprovePermMap} sections={sections} />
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
