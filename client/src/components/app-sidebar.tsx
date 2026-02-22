import { useAuth } from "@/lib/auth";
import { useQuery } from "@tanstack/react-query";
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
  SidebarHeader,
  SidebarFooter,
} from "@/components/ui/sidebar";
import { FileSpreadsheet, Settings, LogOut, LayoutDashboard, Wrench, Table2, UserPlus } from "lucide-react";
import logoImage from "@assets/photo_2026-02-21_22-27-22_1771730876547.jpg";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { Section } from "@shared/schema";

export function AppSidebar() {
  const { user, logout } = useAuth();
  const [location] = useLocation();

  const { data: sections } = useQuery<Section[]>({
    queryKey: ["/api/sections"],
  });

  const { data: stats } = useQuery<{ pendingRequests?: number }>({
    queryKey: ["/api/stats"],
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
              {dataSections.length === 0 && (
                <p className="text-xs text-muted-foreground px-3 py-2">No data sheets</p>
              )}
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
    </Sidebar>
  );
}
