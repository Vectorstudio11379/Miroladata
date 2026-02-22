import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useLocation, Link } from "wouter";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
  SidebarHeader,
  SidebarFooter,
} from "@/components/ui/sidebar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  FileSpreadsheet, Settings, LogOut, LayoutDashboard, Wrench,
  Table2, FolderOpen, ChevronRight, Plus, FolderPlus
} from "lucide-react";
import logoImage from "@assets/photo_2026-02-21_22-27-22_1771730876547.jpg";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import type { Section, Collection } from "@shared/schema";

export function AppSidebar() {
  const { user, logout } = useAuth();
  const [location] = useLocation();
  const { toast } = useToast();

  const [showNewCollection, setShowNewCollection] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState("");
  const [newCollectionType, setNewCollectionType] = useState<string>("STATE_DATA_SHEETS");

  const { data: sections } = useQuery<Section[]>({
    queryKey: ["/api/sections"],
  });

  const { data: stats } = useQuery<{ pendingRequests?: number }>({
    queryKey: ["/api/stats"],
  });

  const { data: stateCollections } = useQuery<Collection[]>({
    queryKey: ["/api/collections", { type: "STATE_DATA_SHEETS" }],
    queryFn: async () => {
      const res = await fetch("/api/collections?type=STATE_DATA_SHEETS");
      if (!res.ok) throw new Error("Failed to fetch collections");
      return res.json();
    },
  });

  const { data: businessCollections } = useQuery<Collection[]>({
    queryKey: ["/api/collections", { type: "BUSINESS_DATA_SHEETS" }],
    queryFn: async () => {
      const res = await fetch("/api/collections?type=BUSINESS_DATA_SHEETS");
      if (!res.ok) throw new Error("Failed to fetch collections");
      return res.json();
    },
  });

  const createCollectionMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/collections", {
        name: newCollectionName,
        collectionType: newCollectionType,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/collections"] });
      setNewCollectionName("");
      setNewCollectionType("STATE_DATA_SHEETS");
      setShowNewCollection(false);
      toast({ title: "Collection created" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const dataSections = sections?.filter(s => s.sectionType === "DATA_SHEETS") || [];
  const cleaningSections = sections?.filter(s => s.sectionType === "CLEANING_OPS") || [];

  return (
    <Sidebar>
      <SidebarHeader className="p-4">
        <Link href="/">
          <div className="flex items-center gap-2.5 cursor-pointer">
            <img src={logoImage} alt="Mirola Enterprises" className="w-8 h-8 rounded-md object-cover" />
            <div>
              <h2 className="text-sm font-semibold leading-none">MIRODATA</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Mirola Enterprises</p>
            </div>
          </div>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild data-active={location === "/"}>
                  <Link href="/">
                    <LayoutDashboard className="w-4 h-4" />
                    <span>Dashboard</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>
            <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
            Data Sheets
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <Collapsible defaultOpen className="group/state">
                <SidebarMenuItem>
                  <CollapsibleTrigger asChild>
                    <SidebarMenuButton data-testid="button-toggle-state-collections">
                      <FolderOpen className="w-4 h-4" />
                      <span>State Data Sheets</span>
                      <ChevronRight className="ml-auto w-4 h-4 transition-transform group-data-[state=open]/state:rotate-90" />
                    </SidebarMenuButton>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <SidebarMenuSub>
                      {(stateCollections || []).map((col) => (
                        <SidebarMenuSubItem key={col.id}>
                          <SidebarMenuSubButton asChild data-active={location === `/collections/${col.id}`}>
                            <Link href={`/collections/${col.id}`}>
                              <FolderOpen className="w-3.5 h-3.5" />
                              <span className="truncate">{col.name}</span>
                            </Link>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      ))}
                      {(stateCollections || []).length === 0 && (
                        <p className="text-xs text-muted-foreground px-3 py-1.5">No collections</p>
                      )}
                    </SidebarMenuSub>
                  </CollapsibleContent>
                </SidebarMenuItem>
              </Collapsible>

              <Collapsible defaultOpen className="group/business">
                <SidebarMenuItem>
                  <CollapsibleTrigger asChild>
                    <SidebarMenuButton data-testid="button-toggle-business-collections">
                      <FolderOpen className="w-4 h-4" />
                      <span>Business Data Sheets</span>
                      <ChevronRight className="ml-auto w-4 h-4 transition-transform group-data-[state=open]/business:rotate-90" />
                    </SidebarMenuButton>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <SidebarMenuSub>
                      {(businessCollections || []).map((col) => (
                        <SidebarMenuSubItem key={col.id}>
                          <SidebarMenuSubButton asChild data-active={location === `/collections/${col.id}`}>
                            <Link href={`/collections/${col.id}`}>
                              <FolderOpen className="w-3.5 h-3.5" />
                              <span className="truncate">{col.name}</span>
                            </Link>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      ))}
                      {(businessCollections || []).length === 0 && (
                        <p className="text-xs text-muted-foreground px-3 py-1.5">No collections</p>
                      )}
                    </SidebarMenuSub>
                  </CollapsibleContent>
                </SidebarMenuItem>
              </Collapsible>

              {user?.role === "admin" && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    onClick={() => setShowNewCollection(true)}
                    data-testid="button-new-collection"
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <FolderPlus className="w-4 h-4" />
                    <span>New Collection</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}

              {dataSections.map((section) => (
                <SidebarMenuItem key={section.id}>
                  <SidebarMenuButton asChild data-active={location === `/sections/${section.id}`}>
                    <Link href={`/sections/${section.id}`}>
                      <Table2 className="w-4 h-4" />
                      <span className="truncate">{section.name}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>
            <Wrench className="w-3.5 h-3.5 mr-1.5" />
            Cleaning Ops
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {cleaningSections.map((section) => (
                <SidebarMenuItem key={section.id}>
                  <SidebarMenuButton asChild data-active={location === `/sections/${section.id}`}>
                    <Link href={`/sections/${section.id}`}>
                      <Wrench className="w-4 h-4" />
                      <span className="truncate">{section.name}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
              {cleaningSections.length === 0 && (
                <p className="text-xs text-muted-foreground px-3 py-2">No cleaning ops</p>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {user?.role === "admin" && (
          <SidebarGroup>
            <SidebarGroupLabel>Admin</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild data-active={location === "/admin/users"}>
                    <Link href="/admin/users">
                      <Settings className="w-4 h-4" />
                      <span>Manage Team</span>
                      {(stats?.pendingRequests ?? 0) > 0 && (
                        <Badge variant="destructive" className="ml-auto h-5 min-w-5 p-0 flex items-center justify-center text-xs">
                          {stats?.pendingRequests}
                        </Badge>
                      )}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter className="p-3">
        <div className="flex items-center gap-2 px-2">
          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-sm font-medium text-primary">
            {user?.name?.charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{user?.name}</p>
            <div className="flex items-center gap-1.5">
              <Badge variant="secondary" className="text-[10px] h-4 px-1.5">
                {user?.role === "admin" ? "Admin" : "Team Member"}
              </Badge>
            </div>
          </div>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => logout()}
            data-testid="button-logout"
          >
            <LogOut className="w-4 h-4" />
          </Button>
        </div>
      </SidebarFooter>

      <Dialog open={showNewCollection} onOpenChange={setShowNewCollection}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New Collection</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createCollectionMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label>Collection Name</Label>
              <Input
                data-testid="input-collection-name"
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                placeholder="e.g., New Jersey"
                required
              />
            </div>
            <div className="space-y-2">
              <Label>Type</Label>
              <Select value={newCollectionType} onValueChange={setNewCollectionType}>
                <SelectTrigger data-testid="select-collection-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="STATE_DATA_SHEETS">State Data Sheets</SelectItem>
                  <SelectItem value="BUSINESS_DATA_SHEETS">Business Data Sheets</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button
              type="submit"
              disabled={createCollectionMutation.isPending || !newCollectionName.trim()}
              data-testid="button-create-collection"
            >
              {createCollectionMutation.isPending ? "Creating..." : "Create Collection"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </Sidebar>
  );
}
