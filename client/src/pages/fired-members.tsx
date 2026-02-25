import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Flame, RotateCcw, Trash2, Users, Globe } from "lucide-react";
import type { NigerianTeamMember } from "@shared/schema";

type FiredUser = {
  id: number;
  username: string;
  name: string;
  role: string;
  createdAt: string;
  firedAt: string;
};

export default function FiredMembersPage() {
  const { toast } = useToast();
  const { user: currentUser } = useAuth();
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);

  const { data: myPerms } = useQuery<{ isAdmin: boolean; access: Record<string, Record<string, string>> }>({
    queryKey: ["/api/my-permissions"],
  });

  const hasAccess = currentUser?.role === "admin" || (myPerms?.access?.ADMIN?.fired_members && myPerms.access.ADMIN.fired_members !== "NONE");

  const { data: firedUsers, isLoading: loadingFired } = useQuery<FiredUser[]>({
    queryKey: ["/api/admin/fired-users"],
    enabled: !!hasAccess,
  });

  const { data: firedNigerianTeam, isLoading: loadingNigerian } = useQuery<NigerianTeamMember[]>({
    queryKey: ["/api/nigerian-team/fired"],
    enabled: !!hasAccess,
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
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const reinstateNigerianMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("POST", `/api/nigerian-team/${id}/reinstate`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-team"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-team/fired"] });
      toast({ title: "Nigerian team member reinstated", description: "They have been restored to active status." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteUserMutation = useMutation({
    mutationFn: async (userId: number) => {
      await apiRequest("DELETE", `/api/admin/users/${userId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/fired-users"] });
      toast({ title: "Team member permanently deleted" });
      setDeleteConfirmId(null);
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const isLoading = loadingFired || loadingNigerian;
  const hasUS = firedUsers && firedUsers.length > 0;
  const hasNG = firedNigerianTeam && firedNigerianTeam.length > 0;
  const isEmpty = !isLoading && !hasUS && !hasNG;

  if (myPerms && !hasAccess) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="p-8 text-center">
            <Flame className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
            <p className="text-muted-foreground">You don't have permission to view fired members.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="p-6 space-y-6">
        <div className="flex items-center gap-3">
          <Skeleton className="h-8 w-8 rounded-md" />
          <Skeleton className="h-8 w-48" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-32 rounded-md" data-testid={`skeleton-fired-${i}`} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-md bg-red-600/10 flex items-center justify-center">
          <Flame className="w-5 h-5 text-red-500" />
        </div>
        <h1 className="text-2xl font-bold" data-testid="text-fired-members-heading">Fired Members</h1>
      </div>

      {isEmpty && (
        <div className="flex flex-col items-center justify-center py-20 text-center" data-testid="empty-fired-members">
          <div className="w-16 h-16 rounded-full bg-red-600/10 flex items-center justify-center mb-4">
            <Flame className="w-8 h-8 text-red-500/50" />
          </div>
          <p className="text-lg font-medium text-muted-foreground">No fired team members</p>
        </div>
      )}

      {hasUS && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-muted-foreground" />
            <h2 className="text-lg font-semibold" data-testid="text-us-team-heading">US Team Members</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {firedUsers.map((u) => (
              <Card
                key={u.id}
                className="border-red-500/20"
                data-testid={`card-fired-us-${u.id}`}
              >
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-md bg-red-600/10 flex items-center justify-center shrink-0">
                      <Flame className="w-5 h-5 text-red-500" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate" data-testid={`text-name-us-${u.id}`}>{u.name}</p>
                      <p className="text-sm text-muted-foreground truncate" data-testid={`text-username-us-${u.id}`}>@{u.username}</p>
                      <p className="text-xs text-muted-foreground mt-1" data-testid={`text-fired-date-us-${u.id}`}>
                        Fired: {new Date(u.firedAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 mt-3 flex-wrap">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => reinstateMutation.mutate(u.id)}
                      disabled={reinstateMutation.isPending}
                      data-testid={`button-reinstate-us-${u.id}`}
                    >
                      <RotateCcw className="w-4 h-4 mr-1" />
                      Reinstate
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => setDeleteConfirmId(u.id)}
                      data-testid={`button-delete-fired-us-${u.id}`}
                    >
                      <Trash2 className="w-4 h-4 text-red-500" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {hasNG && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Globe className="w-5 h-5 text-muted-foreground" />
            <h2 className="text-lg font-semibold" data-testid="text-ng-team-heading">Nigerian Team Members</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {firedNigerianTeam.map((m) => (
              <Card
                key={m.id}
                className="border-red-500/20"
                data-testid={`card-fired-ng-${m.id}`}
              >
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-md bg-red-600/10 flex items-center justify-center shrink-0">
                      <Flame className="w-5 h-5 text-red-500" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate" data-testid={`text-name-ng-${m.id}`}>{m.name}</p>
                      <p className="text-sm text-muted-foreground truncate" data-testid={`text-position-ng-${m.id}`}>{m.position || "Team Member"}</p>
                      <p className="text-xs text-muted-foreground mt-1" data-testid={`text-fired-date-ng-${m.id}`}>
                        Fired: {m.firedAt ? new Date(m.firedAt).toLocaleDateString() : "Unknown"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 mt-3 flex-wrap">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => reinstateNigerianMutation.mutate(m.id)}
                      disabled={reinstateNigerianMutation.isPending}
                      data-testid={`button-reinstate-ng-${m.id}`}
                    >
                      <RotateCcw className="w-4 h-4 mr-1" />
                      Reinstate
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      <Dialog open={deleteConfirmId !== null} onOpenChange={(open) => { if (!open) setDeleteConfirmId(null); }}>
        <DialogContent data-testid="dialog-delete-confirm">
          <DialogHeader>
            <DialogTitle data-testid="text-delete-dialog-title">Permanently Delete Team Member?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This action is irreversible. The team member's account and all associated data will be permanently removed.
          </p>
          <div className="flex justify-end gap-2 mt-4">
            <Button
              variant="outline"
              onClick={() => setDeleteConfirmId(null)}
              data-testid="button-cancel-delete"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => { if (deleteConfirmId) deleteUserMutation.mutate(deleteConfirmId); }}
              disabled={deleteUserMutation.isPending}
              data-testid="button-confirm-delete"
            >
              {deleteUserMutation.isPending ? "Deleting..." : "Delete"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
