import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Users, Shield, User2, Key } from "lucide-react";
import type { User, Section, Permission } from "@shared/schema";

export default function AdminUsers() {
  const { toast } = useToast();
  const { data: users, isLoading } = useQuery<User[]>({
    queryKey: ["/api/admin/users"],
  });

  const { data: sections } = useQuery<Section[]>({
    queryKey: ["/api/sections"],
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

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Manage Team</h1>
        <p className="text-muted-foreground mt-1">View team members and manage their access permissions</p>
      </div>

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
                    <p className="text-sm text-muted-foreground truncate">{u.email}</p>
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
          </DialogHeader>

          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Set access level per section. EDIT allows creating/modifying rows. VIEW is read-only. NONE hides the section.
            </p>

            {sections?.map((section) => (
              <div key={section.id} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{section.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {section.sectionType === "DATA_SHEETS" ? "Data Sheets" : "Cleaning Ops"}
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
    </div>
  );
}
