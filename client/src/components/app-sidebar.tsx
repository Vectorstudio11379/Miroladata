import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useLocation, Link } from "wouter";
import { NotificationBell } from "@/components/notification-bell";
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
  useSidebar,
} from "@/components/ui/sidebar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  FileSpreadsheet, Settings, LogOut, LayoutDashboard,
  ChevronRight, Plus, Upload, Table2, Sparkles, Building2, Users, AlertTriangle,
  TrendingUp, CalendarCheck, ShoppingBag, Calendar, Eye, Map, PhoneForwarded, PhoneCall, PhoneOutgoing, Phone, Video, Brain, ClipboardCheck, ClipboardList, Globe, MessageCircle, Wallet, ListTodo, BarChart3, FileText,
  Sun, Moon, UserSearch
} from "lucide-react";
import logoImage from "@assets/photo_2026-02-21_22-27-22_1771730876547.jpg";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import type { Section, Table as TableType } from "@shared/schema";

type MyPermissions = {
  isAdmin: boolean;
  access: Record<string, Record<string, string>>;
};

export function AppSidebar() {
  const { user, logout } = useAuth();
  const [location, setLocation] = useLocation();
  const { toast } = useToast();
  const { theme, toggleTheme } = useTheme();
  const { setOpenMobile } = useSidebar();

  const closeMobileSidebar = () => setOpenMobile(false);

  const [showNewSheet, setShowNewSheet] = useState(false);
  const [newSheetCategory, setNewSheetCategory] = useState<string>("STATE_SHEET");
  const [newSheetName, setNewSheetName] = useState("");
  const [newSheetState, setNewSheetState] = useState<string>("");
  const [newSheetBusinessType, setNewSheetBusinessType] = useState<string>("");
  const [addedStateGroups, setAddedStateGroups] = useState<string[]>([]);
  const [addedBizGroups, setAddedBizGroups] = useState<string[]>([]);
  const [addingState, setAddingState] = useState(false);
  const [addingBiz, setAddingBiz] = useState(false);
  const [addGroupValue, setAddGroupValue] = useState("");

  const { data: sections } = useQuery<Section[]>({
    queryKey: ["/api/sections"],
  });

  const { data: myPerms } = useQuery<MyPermissions>({
    queryKey: ["/api/my-permissions"],
  });

  const canSee = (sectionType: string, subsection?: string): boolean => {
    if (!myPerms) return false;
    if (myPerms.isAdmin) return true;
    const sAccess = myPerms.access[sectionType];
    if (!sAccess) return false;
    if (subsection) {
      const level = sAccess[subsection] || "NONE";
      return level !== "NONE";
    }
    return Object.values(sAccess).some(v => v !== "NONE");
  };

  const { data: stats } = useQuery<{ pendingRequests?: number }>({
    queryKey: ["/api/stats"],
  });

  const { data: chatUnread } = useQuery<{ total: number }>({
    queryKey: ["/api/chat/unread"],
    refetchInterval: 10000,
  });

  const { data: pendingTasksData } = useQuery<{ length: number }[]>({
    queryKey: ["/api/tasks/my-pending"],
    refetchInterval: 60000,
  });
  const pendingTaskCount = Array.isArray(pendingTasksData) ? pendingTasksData.length : 0;

  const { data: ngFollowUpAccess } = useQuery<boolean>({
    queryKey: ["/api/nigerian-follow-ups/access"],
    queryFn: async () => {
      if (myPerms?.isAdmin) return true;
      if (canSee("SALES", "nigerian_follow_up_log")) return true;
      try {
        const res = await fetch("/api/nigerian-follow-ups/stats", { credentials: "include" });
        return res.ok;
      } catch { return false; }
    },
    enabled: !!myPerms,
  });

  const { data: allSheets } = useQuery<TableType[]>({
    queryKey: ["/api/data-sheets/tables"],
  });

  const { data: stateAbbreviations } = useQuery<Record<string, string>>({
    queryKey: ["/api/state-abbreviations"],
  });

  const stateNameToAbbr: Record<string, string> = {};
  if (stateAbbreviations) {
    Object.entries(stateAbbreviations).forEach(([abbr, name]) => {
      stateNameToAbbr[name.toLowerCase()] = abbr;
    });
  }

  const normalizeStateKey = (s: string | null | undefined): string => {
    if (!s) return "";
    const trimmed = s.trim();
    const upper = trimmed.toUpperCase();
    if (stateAbbreviations && stateAbbreviations[upper]) return upper;
    const lower = trimmed.toLowerCase();
    if (stateNameToAbbr[lower]) return stateNameToAbbr[lower];
    return upper;
  };

  const sheetsByState: Record<string, TableType[]> = {};
  const sheetsByBusiness: Record<string, TableType[]> = {};
  (allSheets || []).forEach((sheet) => {
    const stKey = normalizeStateKey(sheet.state);
    if (stKey) {
      if (!sheetsByState[stKey]) sheetsByState[stKey] = [];
      sheetsByState[stKey].push(sheet);
    }

    const bt = sheet.businessType?.trim();
    if (bt) {
      const bizKey = bt.charAt(0).toUpperCase() + bt.slice(1).toLowerCase();
      if (!sheetsByBusiness[bizKey]) sheetsByBusiness[bizKey] = [];
      sheetsByBusiness[bizKey].push(sheet);
    }
  });

  for (const g of addedStateGroups) {
    if (!sheetsByState[g]) sheetsByState[g] = [];
  }
  for (const g of addedBizGroups) {
    if (!sheetsByBusiness[g]) sheetsByBusiness[g] = [];
  }

  const sortedStateKeys = Object.keys(sheetsByState).sort((a, b) => a.localeCompare(b));
  const sortedBizKeys = Object.keys(sheetsByBusiness).sort((a, b) => a.localeCompare(b));

  const dataSectionId = sections?.find(s => s.sectionType === "DATA_SHEETS")?.id;

  const createSheetMutation = useMutation({
    mutationFn: async () => {
      if (!dataSectionId) throw new Error("No data sheets section found");
      const res = await apiRequest("POST", `/api/sections/${dataSectionId}/tables`, {
        name: newSheetName,
        sheetCategory: newSheetCategory,
        state: newSheetState || null,
        businessType: newSheetBusinessType || null,
      });
      return res.json();
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/data-sheets/tables"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      setNewSheetName("");
      setNewSheetState("");
      setNewSheetBusinessType("");
      setShowNewSheet(false);
      toast({ title: "Sheet created" });
      setLocation(`/sections/${data.sectionId}/tables/${data.id}`);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const handleNewSheet = (category: string, contextState?: string, contextBizType?: string) => {
    setNewSheetCategory(category);
    setNewSheetName("");
    setNewSheetState(contextState || "");
    setNewSheetBusinessType(contextBizType || "");
    setShowNewSheet(true);
  };

  const handleUploadSheet = (category: string) => {
    if (!dataSectionId) return;
    setLocation(`/sections/${dataSectionId}?upload=true&category=${category}`);
  };

  return (
    <Sidebar>
      <SidebarHeader className="p-4 group-data-[collapsible=icon]:p-2">
        <div className="flex items-center justify-between">
          <Link href="/" onClick={closeMobileSidebar}>
            <div className="flex items-center gap-2.5 cursor-pointer">
              <img src={logoImage} alt="Mirola Enterprises" className="w-8 h-8 rounded-md object-cover shrink-0" />
              <div className="group-data-[collapsible=icon]:hidden">
                <h2 className="text-sm font-semibold leading-none">MIRODATA</h2>
                <p className="text-xs text-muted-foreground mt-0.5">Mirola Enterprises</p>
              </div>
            </div>
          </Link>
          <div className="group-data-[collapsible=icon]:hidden">
            <NotificationBell />
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Dashboard" data-active={location === "/"}>
                  <Link href="/" onClick={closeMobileSidebar}>
                    <LayoutDashboard className="w-4 h-4" />
                    <span>Dashboard</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {canSee("CLEANING_OPS") && (
        <SidebarGroup>
          <SidebarGroupLabel>
            <Building2 className="w-3.5 h-3.5 mr-1.5" />
            Operations
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {canSee("CLEANING_OPS", "accounts") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Accounts" data-active={location === "/accounts" || location.startsWith("/accounts")}>
                  <Link href="/accounts" data-testid="link-accounts" onClick={closeMobileSidebar}>
                    <Building2 className="w-4 h-4" />
                    <span>Accounts / Buildings</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("CLEANING_OPS", "complaints") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Complaints" data-active={location === "/complaints" || location.startsWith("/complaints")}>
                  <Link href="/complaints" data-testid="link-complaints" onClick={closeMobileSidebar}>
                    <AlertTriangle className="w-4 h-4" />
                    <span>Complaints</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("CLEANING_OPS", "partners") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Partners" data-active={location === "/partners" || location.startsWith("/partners")}>
                  <Link href="/partners" data-testid="link-partners" onClick={closeMobileSidebar}>
                    <Users className="w-4 h-4" />
                    <span>Partners</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("CLEANING_OPS", "cleaning_calendar") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Cleaning Calendar" data-active={location === "/cleaning-calendar"}>
                  <Link href="/cleaning-calendar" data-testid="link-cleaning-calendar" onClick={closeMobileSidebar}>
                    <Calendar className="w-4 h-4" />
                    <span>Cleaning Calendar</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("CLEANING_OPS", "ops_call_log") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Ops Call Log" data-active={location === "/ops/call-log"}>
                  <Link href="/ops/call-log" data-testid="link-ops-call-log" onClick={closeMobileSidebar}>
                    <PhoneForwarded className="w-4 h-4" />
                    <span>Ops Call Log</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("CLEANING_OPS", "final_walkthroughs") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Final Walkthroughs" data-active={location === "/ops/final-walkthroughs"}>
                  <Link href="/ops/final-walkthroughs" data-testid="link-final-walkthroughs" onClick={closeMobileSidebar}>
                    <Video className="w-4 h-4" />
                    <span>Final Walkthroughs</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("CLEANING_OPS", "quality_checks") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Quality Checks" data-active={location === "/ops/quality-checks"}>
                  <Link href="/ops/quality-checks" data-testid="link-quality-checks" onClick={closeMobileSidebar}>
                    <ClipboardCheck className="w-4 h-4" />
                    <span>Quality Checks</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("CLEANING_OPS", "break_in_checklist") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Break-In Checklist" data-active={location === "/ops/break-in-checklist"}>
                  <Link href="/ops/break-in-checklist" data-testid="link-break-in-checklist" onClick={closeMobileSidebar}>
                    <ClipboardList className="w-4 h-4" />
                    <span>Break-In Checklist</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        )}

        {canSee("SALES") && (
        <SidebarGroup>
          <SidebarGroupLabel>
            <TrendingUp className="w-3.5 h-3.5 mr-1.5" />
            Sales
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {canSee("SALES", "appointment_setting") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Appointment Setting" data-active={location === "/sales/appointments" || location.startsWith("/sales/appointments")}>
                  <Link href="/sales/appointments" data-testid="link-appointment-setting" onClick={closeMobileSidebar}>
                    <CalendarCheck className="w-4 h-4" />
                    <span>Appointment Setting</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("SALES", "physical_sales") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Physical Sales" data-active={location === "/sales/physical" || location.startsWith("/sales/physical")}>
                  <Link href="/sales/physical" data-testid="link-physical-sales" onClick={closeMobileSidebar}>
                    <ShoppingBag className="w-4 h-4" />
                    <span>Physical Sales</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("SALES", "sales_calendar") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Sales Calendar" data-active={location === "/sales/calendar"}>
                  <Link href="/sales/calendar" data-testid="link-sales-calendar" onClick={closeMobileSidebar}>
                    <Calendar className="w-4 h-4" />
                    <span>Sales Calendar</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("SALES", "follow_up_log") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Follow-Up Log" data-active={location === "/sales/follow-ups" || location.startsWith("/sales/follow-ups")}>
                  <Link href="/sales/follow-ups" data-testid="link-follow-up-log" onClick={closeMobileSidebar}>
                    <PhoneCall className="w-4 h-4" />
                    <span>Follow-Up Log</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {ngFollowUpAccess && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="NG Follow-Up Log" data-active={location === "/sales/ng-follow-ups"}>
                  <Link href="/sales/ng-follow-ups" data-testid="link-ng-follow-up-log" onClick={closeMobileSidebar}>
                    <PhoneOutgoing className="w-4 h-4" />
                    <span>NG Follow-Up Log</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("SALES", "setter_command_center") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Command Center" data-active={location === "/sales/command-center"}>
                  <Link href="/sales/command-center" data-testid="link-setter-command-center" onClick={closeMobileSidebar}>
                    <BarChart3 className="w-4 h-4" />
                    <span>Command Center</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("SALES", "sales_team") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Sales Team" data-active={location === "/sales/team"}>
                  <Link href="/sales/team" data-testid="link-sales-team" onClick={closeMobileSidebar}>
                    <Users className="w-4 h-4" />
                    <span>Sales Team</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        )}

        {canSee("DATA_SHEETS") && (
        <SidebarGroup>
          <SidebarGroupLabel>
            <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
            Data Sheets
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <Collapsible className="group/states">
                <SidebarMenuItem>
                  <CollapsibleTrigger asChild>
                    <SidebarMenuButton tooltip="States" data-testid="button-toggle-states">
                      <Map className="w-4 h-4" />
                      <span>States</span>
                      <ChevronRight className="ml-auto w-4 h-4 transition-transform group-data-[state=open]/states:rotate-90" />
                    </SidebarMenuButton>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <SidebarMenuSub>
                      {sortedStateKeys.map((stateKey) => (
                        <Collapsible key={stateKey}>
                          <SidebarMenuSubItem>
                            <CollapsibleTrigger asChild>
                              <SidebarMenuSubButton className="cursor-pointer" data-testid={`button-state-${stateKey.toLowerCase()}`}>
                                <span className="font-medium">{stateKey}</span>
                                {sheetsByState[stateKey].length > 0 && (
                                  <Badge variant="outline" className="ml-auto text-[10px] px-1.5 py-0">{sheetsByState[stateKey].length}</Badge>
                                )}
                                <ChevronRight className="w-3 h-3 ml-1 transition-transform group-data-[state=open]:rotate-90" />
                              </SidebarMenuSubButton>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                              <SidebarMenuSub>
                                {sheetsByState[stateKey].map((sheet) => (
                                  <SidebarMenuSubItem key={sheet.id}>
                                    <SidebarMenuSubButton asChild data-active={location === `/sections/${sheet.sectionId}/tables/${sheet.id}`}>
                                      <Link href={`/sections/${sheet.sectionId}/tables/${sheet.id}`} data-testid={`link-sheet-${sheet.id}`} onClick={closeMobileSidebar}>
                                        <Table2 className="w-3 h-3" />
                                        <span className="truncate text-xs">{sheet.name}</span>
                                      </Link>
                                    </SidebarMenuSubButton>
                                  </SidebarMenuSubItem>
                                ))}
                                {canSee("DATA_SHEETS", "create_sheets") && (
                                  <SidebarMenuSubItem>
                                    <SidebarMenuSubButton
                                      onClick={() => handleNewSheet("STATE_SHEET", stateKey)}
                                      data-testid={`button-new-sheet-state-${stateKey.toLowerCase()}`}
                                      className="text-muted-foreground hover:text-foreground cursor-pointer"
                                    >
                                      <Plus className="w-3 h-3" />
                                      <span className="text-xs">New Sheet</span>
                                    </SidebarMenuSubButton>
                                  </SidebarMenuSubItem>
                                )}
                                {sheetsByState[stateKey].length === 0 && !canSee("DATA_SHEETS", "create_sheets") && (
                                  <p className="text-xs text-muted-foreground px-3 py-1">No sheets yet</p>
                                )}
                              </SidebarMenuSub>
                            </CollapsibleContent>
                          </SidebarMenuSubItem>
                        </Collapsible>
                      ))}
                      {canSee("DATA_SHEETS", "create_sheets") && (
                        <>
                          {addingState ? (
                            <SidebarMenuSubItem>
                              <form className="flex items-center gap-1 px-2 py-1" onSubmit={(e) => {
                                e.preventDefault();
                                const val = normalizeStateKey(addGroupValue);
                                if (val && !sheetsByState[val]) {
                                  setAddedStateGroups(prev => [...prev, val]);
                                }
                                setAddGroupValue("");
                                setAddingState(false);
                              }}>
                                <Input
                                  autoFocus
                                  value={addGroupValue}
                                  onChange={(e) => setAddGroupValue(e.target.value)}
                                  placeholder="e.g. NJ"
                                  className="h-6 text-xs w-20"
                                  data-testid="input-add-state"
                                  onBlur={() => { setAddingState(false); setAddGroupValue(""); }}
                                  onKeyDown={(e) => { if (e.key === "Escape") { setAddingState(false); setAddGroupValue(""); } }}
                                />
                              </form>
                            </SidebarMenuSubItem>
                          ) : (
                            <SidebarMenuSubItem>
                              <SidebarMenuSubButton
                                onClick={() => { setAddingState(true); setAddGroupValue(""); }}
                                data-testid="button-add-state"
                                className="text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Add State</span>
                              </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                          )}
                        </>
                      )}
                      {sortedStateKeys.length === 0 && !canSee("DATA_SHEETS", "create_sheets") && (
                        <p className="text-xs text-muted-foreground px-3 py-1.5">No states added</p>
                      )}
                    </SidebarMenuSub>
                  </CollapsibleContent>
                </SidebarMenuItem>
              </Collapsible>

              <Collapsible className="group/businesses">
                <SidebarMenuItem>
                  <CollapsibleTrigger asChild>
                    <SidebarMenuButton tooltip="Businesses" data-testid="button-toggle-businesses">
                      <Building2 className="w-4 h-4" />
                      <span>Businesses</span>
                      <ChevronRight className="ml-auto w-4 h-4 transition-transform group-data-[state=open]/businesses:rotate-90" />
                    </SidebarMenuButton>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <SidebarMenuSub>
                      {sortedBizKeys.map((bizKey) => (
                        <Collapsible key={bizKey}>
                          <SidebarMenuSubItem>
                            <CollapsibleTrigger asChild>
                              <SidebarMenuSubButton className="cursor-pointer" data-testid={`button-biz-${bizKey.toLowerCase().replace(/\s+/g, "-")}`}>
                                <span className="font-medium truncate">{bizKey}</span>
                                {sheetsByBusiness[bizKey].length > 0 && (
                                  <Badge variant="outline" className="ml-auto text-[10px] px-1.5 py-0 shrink-0">{sheetsByBusiness[bizKey].length}</Badge>
                                )}
                                <ChevronRight className="w-3 h-3 ml-1 transition-transform group-data-[state=open]:rotate-90 shrink-0" />
                              </SidebarMenuSubButton>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                              <SidebarMenuSub>
                                {sheetsByBusiness[bizKey].map((sheet) => (
                                  <SidebarMenuSubItem key={sheet.id}>
                                    <SidebarMenuSubButton asChild data-active={location === `/sections/${sheet.sectionId}/tables/${sheet.id}`}>
                                      <Link href={`/sections/${sheet.sectionId}/tables/${sheet.id}`} data-testid={`link-sheet-${sheet.id}`} onClick={closeMobileSidebar}>
                                        <Table2 className="w-3 h-3" />
                                        <span className="truncate text-xs">{sheet.name}</span>
                                      </Link>
                                    </SidebarMenuSubButton>
                                  </SidebarMenuSubItem>
                                ))}
                                {canSee("DATA_SHEETS", "create_sheets") && (
                                  <SidebarMenuSubItem>
                                    <SidebarMenuSubButton
                                      onClick={() => handleNewSheet("BUSINESS_SHEET", undefined, bizKey.toLowerCase())}
                                      data-testid={`button-new-sheet-biz-${bizKey.toLowerCase().replace(/\s+/g, "-")}`}
                                      className="text-muted-foreground hover:text-foreground cursor-pointer"
                                    >
                                      <Plus className="w-3 h-3" />
                                      <span className="text-xs">New Sheet</span>
                                    </SidebarMenuSubButton>
                                  </SidebarMenuSubItem>
                                )}
                                {sheetsByBusiness[bizKey].length === 0 && !canSee("DATA_SHEETS", "create_sheets") && (
                                  <p className="text-xs text-muted-foreground px-3 py-1">No sheets yet</p>
                                )}
                              </SidebarMenuSub>
                            </CollapsibleContent>
                          </SidebarMenuSubItem>
                        </Collapsible>
                      ))}
                      {canSee("DATA_SHEETS", "create_sheets") && (
                        <>
                          {addingBiz ? (
                            <SidebarMenuSubItem>
                              <form className="flex items-center gap-1 px-2 py-1" onSubmit={(e) => {
                                e.preventDefault();
                                const val = addGroupValue.trim();
                                if (val) {
                                  const displayKey = val.charAt(0).toUpperCase() + val.slice(1).toLowerCase();
                                  if (!sheetsByBusiness[displayKey]) {
                                    setAddedBizGroups(prev => [...prev, displayKey]);
                                  }
                                }
                                setAddGroupValue("");
                                setAddingBiz(false);
                              }}>
                                <Input
                                  autoFocus
                                  value={addGroupValue}
                                  onChange={(e) => setAddGroupValue(e.target.value)}
                                  placeholder="e.g. Daycare"
                                  className="h-6 text-xs w-24"
                                  data-testid="input-add-business"
                                  onBlur={() => { setAddingBiz(false); setAddGroupValue(""); }}
                                  onKeyDown={(e) => { if (e.key === "Escape") { setAddingBiz(false); setAddGroupValue(""); } }}
                                />
                              </form>
                            </SidebarMenuSubItem>
                          ) : (
                            <SidebarMenuSubItem>
                              <SidebarMenuSubButton
                                onClick={() => { setAddingBiz(true); setAddGroupValue(""); }}
                                data-testid="button-add-business"
                                className="text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Add Business Type</span>
                              </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                          )}
                        </>
                      )}
                      {sortedBizKeys.length === 0 && !canSee("DATA_SHEETS", "create_sheets") && (
                        <p className="text-xs text-muted-foreground px-3 py-1.5">No business types added</p>
                      )}
                    </SidebarMenuSub>
                  </CollapsibleContent>
                </SidebarMenuItem>
              </Collapsible>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        )}

        <SidebarGroup>
          <SidebarGroupLabel>
            <Sparkles className="w-3.5 h-3.5 mr-1.5" />
            Tools
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {canSee("TOOLS", "sheet_cleaner") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="MiroClean" data-active={location.startsWith("/cleaner")}>
                  <Link href="/cleaner" data-testid="link-sheet-cleaner" onClick={closeMobileSidebar}>
                    <Sparkles className="w-4 h-4" />
                    <span>MiroClean</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("TOOLS", "miroscrape") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="MiroScrape" data-active={location.startsWith("/miroscrape")}>
                  <Link href="/miroscrape" data-testid="link-miroscrape" onClick={closeMobileSidebar}>
                    <Globe className="w-4 h-4" />
                    <span>MiroScrape</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("TOOLS", "mirowatch") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="MiroWatch" data-active={location.startsWith("/mirowatch")}>
                  <Link href="/mirowatch" data-testid="link-mirowatch" onClick={closeMobileSidebar}>
                    <Eye className="w-4 h-4" />
                    <span>MiroWatch</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("TOOLS", "mirobrain") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="MiroBrain" data-active={location.startsWith("/mirobrain")}>
                  <Link href="/mirobrain" data-testid="link-mirobrain" onClick={closeMobileSidebar}>
                    <Brain className="w-4 h-4" />
                    <span>MiroBrain</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("TOOLS", "miromap") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="MiroMap" data-active={location === "/miro-map"}>
                  <Link href="/miro-map" data-testid="link-miro-map" onClick={closeMobileSidebar}>
                    <Map className="w-4 h-4" />
                    <span>MiroMap</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("TOOLS", "mirochat") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="MiroChat" data-active={location === "/chat"}>
                  <Link href="/chat" data-testid="link-mirochat" onClick={closeMobileSidebar}>
                    <MessageCircle className="w-4 h-4" />
                    <span>MiroChat</span>
                    {chatUnread && chatUnread.total > 0 && (
                      <Badge className="ml-auto bg-primary text-primary-foreground text-xs px-1.5 py-0" data-testid="badge-chat-unread">
                        {chatUnread.total}
                      </Badge>
                    )}
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {canSee("TOOLS", "tasks") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Tasks" data-active={location === "/tasks"}>
                  <Link href="/tasks" data-testid="link-tasks" onClick={closeMobileSidebar}>
                    <ListTodo className="w-4 h-4" />
                    <span>Tasks</span>
                    {(pendingTaskCount ?? 0) > 0 && (
                      <Badge variant="destructive" className="ml-auto h-5 min-w-5 p-0 flex items-center justify-center text-xs" data-testid="badge-sidebar-task-count">
                        {pendingTaskCount}
                      </Badge>
                    )}
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
              {canSee("TOOLS", "ringcentral") && (
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="RingCentral" data-active={location.startsWith("/ringcentral")}>
                  <Link href="/ringcentral" data-testid="link-ringcentral" onClick={closeMobileSidebar}>
                    <Phone className="w-4 h-4" />
                    <span>RingCentral</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {canSee("ADMIN") && (
          <SidebarGroup>
            <SidebarGroupLabel>Admin</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {(canSee("ADMIN", "manage_team") || canSee("ADMIN", "nigerian_team") || canSee("ADMIN", "fired_members")) && (
                <SidebarMenuItem>
                  <SidebarMenuButton asChild tooltip="Manage Team" data-active={location === "/admin/users"}>
                    <Link href="/admin/users" onClick={closeMobileSidebar}>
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
                )}
                {canSee("ADMIN", "misconduct") && (
                <SidebarMenuItem>
                  <SidebarMenuButton asChild tooltip="Misconduct" data-active={location === "/admin/misconduct"}>
                    <Link href="/admin/misconduct" data-testid="link-misconduct-tracker" onClick={closeMobileSidebar}>
                      <AlertTriangle className="w-4 h-4" />
                      <span>Misconduct Tracker</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                )}
                {canSee("ADMIN", "nigerian_payments") && (
                <SidebarMenuItem>
                  <SidebarMenuButton asChild tooltip="Payments" data-active={location === "/admin/payment-tracker"}>
                    <Link href="/admin/payment-tracker" data-testid="link-payment-tracker" onClick={closeMobileSidebar}>
                      <Wallet className="w-4 h-4" />
                      <span>Payment Tracker</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                )}
                {canSee("ADMIN", "daily_reports") && (
                <SidebarMenuItem>
                  <SidebarMenuButton asChild tooltip="Daily Reports" data-active={location === "/admin/daily-reports"}>
                    <Link href="/admin/daily-reports" data-testid="link-daily-reports" onClick={closeMobileSidebar}>
                      <FileText className="w-4 h-4" />
                      <span>Daily Reports</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                )}
                {(canSee("ADMIN", "hr_interviews") || canSee("ADMIN", "application_screener")) && (
                <Collapsible defaultOpen={location.startsWith("/admin/hr-interviews") || location.startsWith("/admin/application-screener")}>
                  <SidebarMenuItem>
                    <CollapsibleTrigger asChild>
                      <SidebarMenuButton tooltip="HR" data-testid="button-hr-section">
                        <UserSearch className="w-4 h-4" />
                        <span>HR</span>
                        <ChevronRight className="ml-auto h-4 w-4 transition-transform group-data-[state=open]/collapsible:rotate-90" />
                      </SidebarMenuButton>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <SidebarMenuSub>
                        {canSee("ADMIN", "hr_interviews") && (
                        <SidebarMenuSubItem>
                          <SidebarMenuSubButton asChild data-active={location === "/admin/hr-interviews"}>
                            <Link href="/admin/hr-interviews" data-testid="link-hr-interviews" onClick={closeMobileSidebar}>
                              <span>Interviews</span>
                            </Link>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                        )}
                        {canSee("ADMIN", "application_screener") && (
                        <SidebarMenuSubItem>
                          <SidebarMenuSubButton asChild data-active={location === "/admin/application-screener"}>
                            <Link href="/admin/application-screener" data-testid="link-application-screener" onClick={closeMobileSidebar}>
                              <span>Application Screener</span>
                            </Link>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                        )}
                      </SidebarMenuSub>
                    </CollapsibleContent>
                  </SidebarMenuItem>
                </Collapsible>
                )}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter className="p-3 group-data-[collapsible=icon]:p-2">
        <div className="flex items-center gap-2 px-2 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:gap-1">
          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-sm font-medium text-primary shrink-0">
            {user?.name?.charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0 group-data-[collapsible=icon]:hidden">
            <p className="text-sm font-medium truncate">{user?.name}</p>
            <div className="flex items-center gap-1.5">
              <Badge variant="secondary" className="text-[10px] h-4 px-1.5">
                {user?.role === "admin" ? "Admin" : "Team Member"}
              </Badge>
            </div>
          </div>
          <Link href="/preferences" onClick={closeMobileSidebar}>
            <Button
              size="icon"
              variant="ghost"
              data-testid="button-preferences"
              className="group-data-[collapsible=icon]:w-8 group-data-[collapsible=icon]:h-8"
              title="Preferences"
            >
              <Settings className="w-4 h-4" />
            </Button>
          </Link>
          <Button
            size="icon"
            variant="ghost"
            onClick={toggleTheme}
            data-testid="button-toggle-theme"
            className="group-data-[collapsible=icon]:w-8 group-data-[collapsible=icon]:h-8"
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => logout()}
            data-testid="button-logout"
            className="group-data-[collapsible=icon]:w-8 group-data-[collapsible=icon]:h-8"
            title="Log out"
          >
            <LogOut className="w-4 h-4" />
          </Button>
        </div>
      </SidebarFooter>

      <Dialog open={showNewSheet} onOpenChange={setShowNewSheet}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New Sheet</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createSheetMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label>Sheet Name</Label>
              <Input
                data-testid="input-sheet-name"
                value={newSheetName}
                onChange={(e) => setNewSheetName(e.target.value)}
                placeholder="e.g., NJ Daycare Leads"
                required
              />
            </div>
            <div className="space-y-2">
              <Label>State</Label>
              <Input
                data-testid="input-sheet-state"
                value={newSheetState}
                onChange={(e) => setNewSheetState(e.target.value)}
                placeholder="e.g., NJ"
              />
            </div>
            <div className="space-y-2">
              <Label>Business Type</Label>
              <Input
                data-testid="input-sheet-business-type"
                value={newSheetBusinessType}
                onChange={(e) => setNewSheetBusinessType(e.target.value)}
                placeholder="e.g., daycare"
              />
            </div>
            <Button
              type="submit"
              disabled={createSheetMutation.isPending || !newSheetName.trim()}
              data-testid="button-create-sheet"
            >
              {createSheetMutation.isPending ? "Creating..." : "Create Sheet"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </Sidebar>
  );
}
