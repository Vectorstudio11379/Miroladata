import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Users } from "lucide-react";
import { US_POSITIONS, NIGERIAN_POSITIONS, ALL_POSITIONS } from "@shared/schema";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";

type PositionUser = {
  id: number;
  username: string;
  name: string;
  role: string;
  position: string;
  positionCustomTitle: string | null;
  positionAssignedBy: number | null;
  positionAssignedAt: string | null;
  teamRegion: "us" | "nigerian";
  assignerName: string | null;
};

export default function AdminPositionsPage() {
  const { toast } = useToast();
  const [regionFilter, setRegionFilter] = useState("all");
  const [positionFilter, setPositionFilter] = useState("all");
  const [editStates, setEditStates] = useState<Record<number, { position: string; customTitle: string }>>({});

  const { data: users, isLoading } = useQuery<PositionUser[]>({
    queryKey: ["/api/admin/users/positions"],
  });

  const updateMutation = useMutation({
    mutationFn: async ({ userId, position, positionCustomTitle, teamRegion }: { userId: number; position: string; positionCustomTitle: string; teamRegion: string }) => {
      await apiRequest("PATCH", `/api/admin/users/${userId}/position`, { position, positionCustomTitle, teamRegion });
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users/positions"] });
      setEditStates((prev) => {
        const next = { ...prev };
        delete next[variables.userId];
        return next;
      });
      toast({ title: "Position updated successfully" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const getEditState = (user: PositionUser) => {
    return editStates[user.id] || { position: user.position, customTitle: user.positionCustomTitle || "" };
  };

  const setEditState = (userId: number, updates: Partial<{ position: string; customTitle: string }>) => {
    setEditStates((prev) => ({
      ...prev,
      [userId]: { ...getEditStateById(userId, users || []), ...prev[userId], ...updates },
    }));
  };

  const getEditStateById = (userId: number, allUsers: PositionUser[]) => {
    const u = allUsers.find((x) => x.id === userId);
    return { position: u?.position || "", customTitle: u?.positionCustomTitle || "" };
  };

  const filteredUsers = (users || []).filter((u) => {
    if (regionFilter !== "all" && u.teamRegion !== regionFilter) return false;
    if (positionFilter === "unassigned" && u.position) return false;
    if (positionFilter !== "all" && positionFilter !== "unassigned" && u.position !== positionFilter) return false;
    return true;
  });

  const positionsForFilter = regionFilter === "us" ? US_POSITIONS : regionFilter === "nigerian" ? NIGERIAN_POSITIONS : ALL_POSITIONS;

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex items-center gap-2">
        <Users className="w-6 h-6" />
        <h1 className="text-2xl font-bold" data-testid="text-page-title">Position Management</h1>
      </div>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-lg">Filters</CardTitle>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">Team Region</label>
              <Select value={regionFilter} onValueChange={setRegionFilter} data-testid="select-region-filter">
                <SelectTrigger className="w-36" data-testid="select-region-filter">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="us">US</SelectItem>
                  <SelectItem value="nigerian">Nigeria</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">Position</label>
              <Select value={positionFilter} onValueChange={setPositionFilter} data-testid="select-position-filter">
                <SelectTrigger className="w-48" data-testid="select-position-filter">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  {positionsForFilter.map((p) => (
                    <SelectItem key={p} value={p}>{p}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Username</TableHead>
                    <TableHead>Team Region</TableHead>
                    <TableHead>Current Position</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredUsers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                        No users found
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredUsers.map((user) => {
                      const edit = getEditState(user);
                      const positionsForRegion = user.teamRegion === "us" ? US_POSITIONS : NIGERIAN_POSITIONS;
                      const hasChanges = edit.position !== user.position || edit.customTitle !== (user.positionCustomTitle || "");

                      return (
                        <TableRow key={user.id} data-testid={`row-user-${user.id}`}>
                          <TableCell className="font-medium" data-testid={`text-name-${user.id}`}>{user.name}</TableCell>
                          <TableCell data-testid={`text-username-${user.id}`}>{user.username}</TableCell>
                          <TableCell>
                            <Badge
                              variant="secondary"
                              className={user.teamRegion === "us" ? "bg-blue-500/15 text-blue-600 dark:text-blue-400" : "bg-green-500/15 text-green-600 dark:text-green-400"}
                              data-testid={`badge-region-${user.id}`}
                            >
                              {user.teamRegion === "us" ? "US" : "Nigeria"}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {user.position ? (
                              <div>
                                <span data-testid={`text-position-${user.id}`}>
                                  {user.position === "Retainer Staff" && user.positionCustomTitle
                                    ? `Retainer Staff — ${user.positionCustomTitle}`
                                    : user.position}
                                </span>
                                {user.assignerName && user.positionAssignedAt && (
                                  <p className="text-xs text-muted-foreground mt-0.5" data-testid={`text-assigned-info-${user.id}`}>
                                    Assigned by {user.assignerName} on {new Date(user.positionAssignedAt).toLocaleDateString()}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <Badge variant="destructive" data-testid={`badge-unassigned-${user.id}`}>Unassigned</Badge>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-2">
                              <Select
                                value={edit.position}
                                onValueChange={(val) => setEditState(user.id, { position: val, customTitle: val === "Retainer Staff" ? edit.customTitle : "" })}
                              >
                                <SelectTrigger className="w-44" data-testid={`select-position-${user.id}`}>
                                  <SelectValue placeholder="Select position" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="__unassign__">Unassign</SelectItem>
                                  {positionsForRegion.map((p) => (
                                    <SelectItem key={p} value={p}>{p}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              {edit.position === "Retainer Staff" && (
                                <Input
                                  placeholder="Custom title"
                                  value={edit.customTitle}
                                  onChange={(e) => setEditState(user.id, { customTitle: e.target.value })}
                                  className="w-40"
                                  data-testid={`input-custom-title-${user.id}`}
                                />
                              )}
                              <Button
                                size="sm"
                                disabled={!hasChanges || updateMutation.isPending}
                                onClick={() =>
                                  updateMutation.mutate({
                                    userId: user.id,
                                    position: edit.position === "__unassign__" ? "" : edit.position,
                                    positionCustomTitle: edit.position === "Retainer Staff" ? edit.customTitle : "",
                                    teamRegion: user.teamRegion,
                                  })
                                }
                                data-testid={`button-save-${user.id}`}
                              >
                                Save
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
