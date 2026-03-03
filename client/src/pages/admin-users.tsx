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
import { Input } from "@/components/ui/input";
import { AddressAutocomplete } from "@/components/address-autocomplete";
import { Users, Shield, User2, Key, UserPlus, Check, X, Clock, ChevronRight, Flame, Globe, Phone, Mail, Pencil, Trash2, Plus, FileText, Eye, CheckCircle2, XCircle, Handshake, Loader2, Copy } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/lib/auth";
import type { User, Section, Permission, PartnerQuestionnaire } from "@shared/schema";
import { PageError } from "@/components/page-error";
import { SUBSECTIONS, US_POSITIONS, NIGERIAN_POSITIONS, getPositionsForRegion } from "@shared/schema";
import NigerianTeamPage from "@/pages/nigerian-team";
import FiredMembersPage from "@/pages/fired-members";

type MyPermissions = { isAdmin: boolean; access: Record<string, Record<string, string>> };

type AccountRequest = {
  id: number;
  username: string;
  name: string;
  position?: string;
  teamType?: string;
  status: string;
  declineReason?: string;
  createdAt: string;
  reviewedAt?: string;
};

function buildPermListFromMap(permMap: Record<string, string>) {
  const permList: { sectionId?: number; accessLevel: string; subsection?: string }[] = [];
  for (const [key, level] of Object.entries(permMap)) {
    if (key.startsWith("virtual_")) {
      const rest = key.replace("virtual_", "");
      if (rest.includes("_sub_")) {
        const parts = rest.split("_sub_");
        const virtualType = parts[0];
        const subKey = parts[1];
        if (level !== "NONE") {
          permList.push({ accessLevel: level, subsection: `${virtualType}_${subKey}` });
        }
      }
      continue;
    }
    if (key.includes("_sub_") && key.startsWith("section_")) {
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
    if (p.sectionId && p.subsection) {
      map[`section_${p.sectionId}_sub_${p.subsection}`] = p.accessLevel;
    }
    if (!p.sectionId && !p.tableId && p.subsection) {
      for (const virtualType of ["tools", "admin"]) {
        if (p.subsection.startsWith(`${virtualType}_`) && p.subsection !== `${virtualType}_section`) {
          const subKey = p.subsection.replace(`${virtualType}_`, "");
          map[`virtual_${virtualType}_sub_${subKey}`] = p.accessLevel;
        }
      }
    }
  }
  return map;
}

type NigerianFieldsType = {
  salary: number;
  address: string;
  city: string;
  state: string;
  phone: string;
  email: string;
  birthday: string;
  startDate: string;
  notes: string;
  position?: string;
  hierarchyLevel?: string;
};

function NigerianFieldsForm({ fields, setFields, showPosition, requesterHierarchy }: {
  fields: NigerianFieldsType;
  setFields: (f: NigerianFieldsType) => void;
  showPosition?: boolean;
  requesterHierarchy?: string;
}) {
  const update = (key: keyof NigerianFieldsType, value: any) => {
    setFields({ ...fields, [key]: value });
  };
  const canAssignExecutive = !requesterHierarchy || requesterHierarchy === "admin" || requesterHierarchy === "executive";
  return (
    <div className="space-y-3">
      <h4 className="text-sm font-semibold">Nigerian Team Details</h4>
      {showPosition && (
        <div className="space-y-1">
          <Label className="text-xs">Position</Label>
          <Input value={fields.position || ""} onChange={(e) => update("position", e.target.value)} placeholder="e.g. Team Lead" data-testid="input-ng-position" />
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label className="text-xs">Monthly Salary (₦) *</Label>
          <Input type="number" value={fields.salary || ""} onChange={(e) => update("salary", Number(e.target.value))} placeholder="e.g. 150000" data-testid="input-ng-salary" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Hierarchy Level</Label>
          <select
            className="w-full rounded-md border bg-background px-3 py-2 text-sm h-9"
            value={fields.hierarchyLevel || "agent"}
            onChange={(e) => update("hierarchyLevel", e.target.value)}
            data-testid="select-ng-hierarchy"
          >
            <option value="agent">Agent</option>
            <option value="commander">Commander</option>
            {canAssignExecutive && <option value="executive">Executive</option>}
          </select>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label className="text-xs">Phone</Label>
          <Input value={fields.phone} onChange={(e) => update("phone", e.target.value)} placeholder="Phone number" data-testid="input-ng-phone" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Email</Label>
          <Input value={fields.email} onChange={(e) => update("email", e.target.value)} placeholder="Email address" data-testid="input-ng-email" />
        </div>
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Address</Label>
        <AddressAutocomplete
          data-testid="input-ng-address"
          value={fields.address}
          onChange={v => update("address", v)}
          onPlaceSelect={place => {
            update("address", place.address || place.fullAddress);
            if (place.city) update("city", place.city);
            if (place.state) update("state", place.state);
          }}
          placeholder="Street address"
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label className="text-xs">City</Label>
          <Input value={fields.city} onChange={(e) => update("city", e.target.value)} placeholder="City" data-testid="input-ng-city" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">State</Label>
          <Input value={fields.state} onChange={(e) => update("state", e.target.value)} placeholder="State" data-testid="input-ng-state" />
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label className="text-xs">Birthday</Label>
          <Input type="date" value={fields.birthday} onChange={(e) => update("birthday", e.target.value)} data-testid="input-ng-birthday" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Start Date</Label>
          <Input type="date" value={fields.startDate} onChange={(e) => update("startDate", e.target.value)} data-testid="input-ng-startdate" />
        </div>
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Notes</Label>
        <Textarea value={fields.notes} onChange={(e) => update("notes", e.target.value)} placeholder="Any additional notes..." rows={2} data-testid="input-ng-notes" />
      </div>
    </div>
  );
}

function PermissionEditor({ permMap, setPermMap, sections, myPerms }: {
  permMap: Record<string, string>;
  setPermMap: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  sections: Section[];
  myPerms?: MyPermissions;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const isUnrestricted = !myPerms || myPerms.isAdmin;

  const hasMyAccess = (sectionType: string, subKey?: string): boolean => {
    if (isUnrestricted) return true;
    const access = myPerms?.access?.[sectionType];
    if (!access) return false;
    if (subKey) {
      const subLevel = access[subKey];
      return !!subLevel && subLevel !== "NONE";
    }
    return Object.entries(access).some(([k, v]) => k !== "_section" && v !== "NONE");
  };

  const getMyMaxLevel = (sectionType: string, subKey?: string): string => {
    if (isUnrestricted) return "EDIT";
    const access = myPerms?.access?.[sectionType];
    if (!access) return "NONE";
    if (subKey) {
      const subLevel = access[subKey];
      if (subLevel && subLevel !== "NONE") return subLevel;
      return "NONE";
    }
    return "EDIT";
  };

  const getAllowedOptions = (sectionType: string, subKey?: string): string[] => {
    const maxLevel = getMyMaxLevel(sectionType, subKey);
    if (maxLevel === "EDIT") return ["NONE", "VIEW", "EDIT"];
    if (maxLevel === "VIEW") return ["NONE", "VIEW"];
    return ["NONE"];
  };

  const getSectionLabel = (st: string) => {
    if (st === "DATA_SHEETS") return "Data Sheets";
    if (st === "SALES") return "Sales";
    if (st === "TOOLS") return "Tools";
    if (st === "ADMIN") return "Administration";
    return "Cleaning Ops";
  };

  const virtualSections = [
    { type: "tools", label: "Tools", description: "Tools" },
    { type: "admin", label: "Admin", description: "Administration" },
  ];

  const filteredSections = sections?.filter(s => hasMyAccess(s.sectionType) && s.sectionType !== "ADMIN");

  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        EDIT allows creating/modifying. VIEW is read-only. NONE hides the item.
      </p>
      <p className="text-xs text-muted-foreground">
        Set access for each item individually. A section appears in the sidebar once at least one item has access.
      </p>
      {!isUnrestricted && (
        <p className="text-xs text-amber-500">
          You can only assign permissions for areas you have access to.
        </p>
      )}

      {filteredSections?.map((section) => {
        const allSubs = SUBSECTIONS[section.sectionType] || [];
        const subs = allSubs.filter(sub => hasMyAccess(section.sectionType, sub.key));
        const hasSubs = subs && subs.length > 0;
        if (!hasSubs) return null;
        const isOpen = expanded[`s_${section.id}`] || false;

        return (
          <div key={section.id} className="border rounded-lg overflow-hidden">
            <div
              className="flex items-center gap-2 p-3 bg-muted/20 cursor-pointer"
              onClick={() => setExpanded(prev => ({ ...prev, [`s_${section.id}`]: !isOpen }))}
              data-testid={`toggle-section-${section.id}`}
            >
              <ChevronRight className={`w-4 h-4 transition-transform ${isOpen ? "rotate-90" : ""}`} />
              <div className="min-w-0">
                <p className="text-sm font-medium">{section.name}</p>
                <p className="text-xs text-muted-foreground">{getSectionLabel(section.sectionType)}</p>
              </div>
            </div>

            {isOpen && (
              <div className="border-t">
                {subs.map((sub) => {
                  const subKey = `section_${section.id}_sub_${sub.key}`;
                  const subLevel = permMap[subKey] || "NONE";
                  const subOptions = getAllowedOptions(section.sectionType, sub.key);

                  return (
                    <div key={sub.key} className="flex items-center justify-between gap-3 px-3 py-2 pl-10 border-b last:border-b-0 bg-background">
                      <p className="text-sm text-muted-foreground">{sub.label}</p>
                      <Select
                        value={subLevel}
                        onValueChange={(v) => setPermMap(prev => ({ ...prev, [subKey]: v }))}
                      >
                        <SelectTrigger className="w-28" data-testid={`select-perm-sub-${sub.key}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {subOptions.map(opt => (
                            <SelectItem key={opt} value={opt}>{opt === "NONE" ? "None" : opt === "VIEW" ? "View" : "Edit"}</SelectItem>
                          ))}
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

      {virtualSections.filter(({ type }) => hasMyAccess(type.toUpperCase())).map(({ type, label, description }) => {
        const allSubs = SUBSECTIONS[type.toUpperCase()] || [];
        const subs = allSubs.filter(sub => hasMyAccess(type.toUpperCase(), sub.key));
        if (subs.length === 0) return null;
        const expandKey = `v_${type}`;
        const isOpen = expanded[expandKey] || false;

        return (
          <div key={type} className="border rounded-lg overflow-hidden">
            <div
              className="flex items-center gap-2 p-3 bg-muted/20 cursor-pointer"
              onClick={() => setExpanded(prev => ({ ...prev, [expandKey]: !isOpen }))}
              data-testid={`toggle-virtual-${type}`}
            >
              <ChevronRight className={`w-4 h-4 transition-transform ${isOpen ? "rotate-90" : ""}`} />
              <div className="min-w-0">
                <p className="text-sm font-medium">{label}</p>
                <p className="text-xs text-muted-foreground">{description}</p>
              </div>
            </div>

            {isOpen && (
              <div className="border-t">
                {subs.map((sub) => {
                  const subKey = `virtual_${type}_sub_${sub.key}`;
                  const subLevel = permMap[subKey] || "NONE";
                  const subOptions = getAllowedOptions(type.toUpperCase(), sub.key);

                  return (
                    <div key={sub.key} className="flex items-center justify-between gap-3 px-3 py-2 pl-10 border-b last:border-b-0 bg-background">
                      <p className="text-sm text-muted-foreground">{sub.label}</p>
                      <Select
                        value={subLevel}
                        onValueChange={(v) => setPermMap(prev => ({ ...prev, [subKey]: v }))}
                      >
                        <SelectTrigger className="w-28" data-testid={`select-perm-sub-virtual-${sub.key}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {subOptions.map(opt => (
                            <SelectItem key={opt} value={opt}>{opt === "NONE" ? "None" : opt === "VIEW" ? "View" : "Edit"}</SelectItem>
                          ))}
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

export default function AdminUsers({ defaultTab }: { defaultTab?: string } = {}) {
  const { toast } = useToast();
  const { user: currentUser } = useAuth();
  const [activeTab, setActiveTab] = useState(defaultTab || "requests");
  const [tabInitialized, setTabInitialized] = useState(!!defaultTab);

  const { data: myPerms } = useQuery<MyPermissions>({
    queryKey: ["/api/my-permissions"],
  });

  const isAdmin = currentUser?.role === "admin";
  const canManageTeam = isAdmin || (myPerms?.access?.ADMIN?.manage_team && myPerms.access.ADMIN.manage_team !== "NONE");
  const canSeeNigerianTeam = isAdmin || (myPerms?.access?.ADMIN?.nigerian_team && myPerms.access.ADMIN.nigerian_team !== "NONE");
  const canSeeFiredMembers = isAdmin || (myPerms?.access?.ADMIN?.fired_members && myPerms.access.ADMIN.fired_members !== "NONE");
  const canSeePartners = isAdmin || (myPerms?.access?.ADMIN?.manage_partners && myPerms.access.ADMIN.manage_partners !== "NONE");

  useEffect(() => {
    if (tabInitialized || !myPerms) return;
    const tabOrder = [
      { key: "requests", allowed: canManageTeam },
      { key: "team", allowed: canManageTeam },
      { key: "nigerian", allowed: canSeeNigerianTeam },
      { key: "fired", allowed: canSeeFiredMembers },
      { key: "partners", allowed: canSeePartners },
    ];
    const first = tabOrder.find(t => t.allowed);
    if (first) setActiveTab(first.key);
    setTabInitialized(true);
  }, [myPerms, tabInitialized, canManageTeam, canSeeNigerianTeam, canSeeFiredMembers, canSeePartners]);

  const { data: users, isLoading, isError, error, refetch } = useQuery<User[]>({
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

  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [editUsernameId, setEditUsernameId] = useState<number | null>(null);
  const [editUsernameValue, setEditUsernameValue] = useState("");

  const deleteUserMutation = useMutation({
    mutationFn: async (userId: number) => {
      await apiRequest("DELETE", `/api/admin/users/${userId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/credentials"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/partner-questionnaires"] });
      toast({ title: "Team member permanently deleted" });
      setDeleteConfirmId(null);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const changeUsernameMutation = useMutation({
    mutationFn: async ({ userId, username }: { userId: number; username: string }) => {
      const res = await apiRequest("PATCH", `/api/admin/users/${userId}/username`, { username });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/credentials"] });
      toast({ title: "Username updated" });
      setEditUsernameId(null);
      setEditUsernameValue("");
      setCredEditUsernameId(null);
      setCredEditUsernameValue("");
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const [editPositionId, setEditPositionId] = useState<number | null>(null);
  const [editPositionValue, setEditPositionValue] = useState("");
  const [editPositionCustom, setEditPositionCustom] = useState("");
  const [editPositionRegion, setEditPositionRegion] = useState<"us" | "nigerian">("us");

  const changePositionMutation = useMutation({
    mutationFn: async ({ userId, position, positionCustomTitle, teamRegion }: { userId: number; position: string; positionCustomTitle?: string; teamRegion: "us" | "nigerian" }) => {
      const res = await apiRequest("PATCH", `/api/admin/users/${userId}/position`, { position, positionCustomTitle: positionCustomTitle || null, teamRegion });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      toast({ title: "Position updated" });
      setEditPositionId(null);
      setEditPositionValue("");
      setEditPositionCustom("");
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const toggleSalesStaffMutation = useMutation({
    mutationFn: async ({ userId, isSalesStaff }: { userId: number; isSalesStaff: boolean }) => {
      const res = await apiRequest("PATCH", `/api/admin/users/${userId}/sales-staff`, { isSalesStaff });
      return res.json();
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sales/assignable-users"] });
      toast({ title: variables.isSalesStaff ? "Sales Staff enabled" : "Sales Staff disabled" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const [resetPasswordUserId, setResetPasswordUserId] = useState<number | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [credentialsSearch, setCredentialsSearch] = useState("");
  const [credEditUsernameId, setCredEditUsernameId] = useState<number | null>(null);
  const [credEditUsernameValue, setCredEditUsernameValue] = useState("");
  const [credDeleteConfirmId, setCredDeleteConfirmId] = useState<number | null>(null);

  const canSeeCredentialsEarly = currentUser?.role === "admin" || myPerms?.access?.ADMIN?.manage_team === "EDIT";
  const { data: credentials } = useQuery<{ id: number; username: string; name: string; role: string; createdAt: string }[]>({
    queryKey: ["/api/admin/credentials"],
    enabled: !!canSeeCredentialsEarly,
  });

  const resetPasswordMutation = useMutation({
    mutationFn: async ({ userId, password }: { userId: number; password: string }) => {
      await apiRequest("POST", `/api/admin/users/${userId}/reset-password`, { newPassword: password });
    },
    onSuccess: () => {
      toast({ title: "Password reset successfully" });
      setResetPasswordUserId(null);
      setNewPassword("");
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
  const [approveNigerianFields, setApproveNigerianFields] = useState({
    salary: 0, address: "", city: "", state: "", phone: "", email: "", birthday: "", startDate: "", notes: "", hierarchyLevel: "agent",
  });

  const approveRequest = pendingRequests?.find(r => r.id === approveId);

  const isPartnerRequest = (approveRequest?.position === "Partner" || approveRequest?.position === "Partner/Subcontractor") && approveRequest?.teamType === "us";

  const approveMutation = useMutation({
    mutationFn: async () => {
      if (!approveId) return;
      const permList = isPartnerRequest ? [] : buildPermListFromMap(approvePermMap);
      const body: any = { permissions: permList };
      if (approveRequest?.teamType === "nigerian") {
        body.nigerianFields = approveNigerianFields;
      }
      await apiRequest("POST", `/api/admin/account-requests/${approveId}/approve`, body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/account-requests"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-team"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      const desc = isPartnerRequest ? "Partner account created. They must complete the questionnaire." : approveRequest?.teamType === "nigerian" ? "Added to Nigerian team. They can now sign in." : "The team member can now sign in.";
      toast({ title: "Account approved", description: desc });
      setApproveId(null);
      setApprovePermMap({});
      setApproveNigerianFields({ salary: 0, address: "", city: "", state: "", phone: "", email: "", birthday: "", startDate: "", notes: "", hierarchyLevel: "agent" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const quickApproveMutation = useMutation({
    mutationFn: async (reqId: number) => {
      const req = pendingRequests?.find(r => r.id === reqId);
      const isPartner = req?.position === "Partner" && req?.teamType === "us";
      const body: any = { permissions: [] };
      if (req?.teamType === "nigerian") {
        body.nigerianFields = { salary: 0, address: "", city: "", state: "", phone: "", email: "", birthday: "", startDate: "", notes: "", hierarchyLevel: "agent" };
      }
      await apiRequest("POST", `/api/admin/account-requests/${reqId}/approve`, body);
      return req;
    },
    onSuccess: (_data, _reqId) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/account-requests"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-team"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      const req = _data;
      const isPartner = req?.position === "Partner" && req?.teamType === "us";
      const desc = isPartner ? "Partner account created. They must complete the questionnaire." : req?.teamType === "nigerian" ? "Added to Nigerian team. They can now sign in." : "The team member can now sign in.";
      toast({ title: "Account approved", description: desc });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const [switchToNigerianId, setSwitchToNigerianId] = useState<number | null>(null);
  const [switchFields, setSwitchFields] = useState<NigerianFieldsType>({
    salary: 0, position: "", address: "", city: "", state: "", phone: "", email: "", birthday: "", startDate: "", notes: "", hierarchyLevel: "agent",
  });

  const switchToNigerianUser = users?.find(u => u.id === switchToNigerianId);

  const switchToNigerianMutation = useMutation({
    mutationFn: async () => {
      if (!switchToNigerianId) return;
      await apiRequest("POST", `/api/admin/users/${switchToNigerianId}/switch-to-nigerian`, switchFields);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-team"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      toast({ title: "Added to Nigerian team", description: "Team member has been added to the Nigerian team roster." });
      setSwitchToNigerianId(null);
      setSwitchFields({ salary: 0, position: "", address: "", city: "", state: "", phone: "", email: "", birthday: "", startDate: "", notes: "" });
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

  const hasManageTeamEdit = myPerms?.access?.ADMIN?.manage_team === "EDIT";
  const canApproveRequests = isAdmin || hasManageTeamEdit;
  const canSeeCredentials = isAdmin || hasManageTeamEdit;

  type PartnerQuestionnaireWithUser = PartnerQuestionnaire & { userName: string; username: string };
  const { data: partnerApps } = useQuery<PartnerQuestionnaireWithUser[]>({
    queryKey: ["/api/admin/partner-questionnaires"],
  });

  type PartnerOverviewItem = {
    userId: number;
    name: string;
    username: string;
    category: "pending_questionnaire" | "awaiting_approval" | "approved" | "declined";
    questionnaire: {
      id: number;
      status: string;
      companyName: string | null;
      mainEmail: string | null;
      mainPhone: string | null;
      serviceType: string | null;
      submittedAt: string | null;
      createdAt: string | null;
    } | null;
    partner: {
      id: number;
      name: string;
      region: string | null;
      status: string;
      startDate: string | null;
      phone: string | null;
      email: string | null;
      accountCount: number;
    } | null;
    createdAt: string;
  };

  const { data: partnersOverview, isLoading: loadingPartnersOverview } = useQuery<PartnerOverviewItem[]>({
    queryKey: ["/api/admin/partners-overview"],
  });

  const pendingQuestionnaire = partnersOverview?.filter(p => p.category === "pending_questionnaire") || [];
  const awaitingApproval = partnersOverview?.filter(p => p.category === "awaiting_approval") || [];
  const approvedPartners = partnersOverview?.filter(p => p.category === "approved") || [];
  const declinedPartners = partnersOverview?.filter(p => p.category === "declined") || [];

  const [viewingPartnerApp, setViewingPartnerApp] = useState<PartnerQuestionnaireWithUser | null>(null);
  const [declinePartnerNotes, setDeclinePartnerNotes] = useState("");
  const [showPartnerDeclineDialog, setShowPartnerDeclineDialog] = useState<number | null>(null);

  const approvePartnerMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("POST", `/api/admin/partner-questionnaires/${id}/approve`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/partner-questionnaires"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/partners-overview"] });
      toast({ title: "Partner approved", description: "The partner now has full access." });
      setViewingPartnerApp(null);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const declinePartnerMutation = useMutation({
    mutationFn: async ({ id, notes }: { id: number; notes: string }) => {
      await apiRequest("POST", `/api/admin/partner-questionnaires/${id}/decline`, { notes });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/partner-questionnaires"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/partners-overview"] });
      toast({ title: "Partner declined", description: "The partner has been notified." });
      setShowPartnerDeclineDialog(null);
      setDeclinePartnerNotes("");
      setViewingPartnerApp(null);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const [discardPartnerConfirmId, setDiscardPartnerConfirmId] = useState<number | null>(null);
  const [reverseDeclineConfirmId, setReverseDeclineConfirmId] = useState<number | null>(null);

  const discardPartnerMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/admin/partner-questionnaires/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/partner-questionnaires"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/partners-overview"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      toast({ title: "Application discarded", description: "The partner application has been removed." });
      setDiscardPartnerConfirmId(null);
      setViewingPartnerApp(null);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const pendingPartnerCount = awaitingApproval.length + declinedPartners.length;

  const pendingCount = pendingRequests?.length || 0;

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Manage Team</h1>
        <p className="text-muted-foreground mt-1">Review account requests and manage team member permissions</p>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="flex-wrap h-auto gap-1">
          {canManageTeam && (
            <TabsTrigger value="requests" className="gap-2" data-testid="tab-requests">
              <UserPlus className="w-4 h-4" />
              Requests
              {pendingCount > 0 && (
                <Badge variant="destructive" className="ml-1 h-5 w-5 p-0 flex items-center justify-center text-xs">
                  {pendingCount}
                </Badge>
              )}
            </TabsTrigger>
          )}
          {canManageTeam && (
            <TabsTrigger value="team" className="gap-2" data-testid="tab-team">
              <Users className="w-4 h-4" />
              US Team Members
            </TabsTrigger>
          )}
          {canSeeNigerianTeam && (
            <TabsTrigger value="nigerian" className="gap-2" data-testid="tab-nigerian-team">
              <Globe className="w-4 h-4" />
              Nigerian Team
            </TabsTrigger>
          )}
          {canSeeFiredMembers && (
            <TabsTrigger value="fired" className="gap-2" data-testid="tab-fired-members">
              <Flame className="w-4 h-4" />
              Fired Members
            </TabsTrigger>
          )}
          {canSeePartners && (
            <TabsTrigger value="partners" className="gap-2" data-testid="tab-partners">
              <Handshake className="w-4 h-4" />
              Partners
              {pendingPartnerCount > 0 && (
                <Badge variant="destructive" className="ml-1 h-5 w-5 p-0 flex items-center justify-center text-xs">
                  {pendingPartnerCount}
                </Badge>
              )}
            </TabsTrigger>
          )}
          {canSeeCredentials && (
            <TabsTrigger value="credentials" className="gap-2" data-testid="tab-credentials">
              <Key className="w-4 h-4" />
              Credentials
            </TabsTrigger>
          )}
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
                        <div className="flex items-center gap-2">
                          <p className="font-medium truncate">{req.name}</p>
                          <Badge variant="outline" className={req.teamType === "nigerian" ? "bg-green-600/10 text-green-600 border-green-600/30" : "bg-blue-600/10 text-blue-600 border-blue-600/30"}>
                            {req.teamType === "nigerian" ? "🇳🇬 Nigerian" : "🇺🇸 US"}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground truncate">Username: {req.username}</p>
                        {req.position && (
                          <p className="text-sm text-muted-foreground truncate">Position: {req.position}</p>
                        )}
                        <p className="text-xs text-muted-foreground">
                          Requested {new Date(req.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    {canApproveRequests && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <Button
                        size="sm"
                        variant="default"
                        onClick={() => quickApproveMutation.mutate(req.id)}
                        disabled={quickApproveMutation.isPending}
                        data-testid={`button-approve-${req.id}`}
                      >
                        <Check className="w-4 h-4 mr-1" />
                        {quickApproveMutation.isPending ? "Approving..." : "Approve"}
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
                    )}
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
          {isError ? (
            <PageError message={error?.message} onRetry={refetch} />
          ) : isLoading ? (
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
                        <p className="text-sm text-muted-foreground truncate flex items-center gap-1">
                          @{u.username}
                          {u.role !== "admin" && (isAdmin || hasManageTeamEdit) && (
                            <button
                              className="inline-flex items-center justify-center hover:text-primary transition-colors"
                              onClick={() => { setEditUsernameId(u.id); setEditUsernameValue(u.username); }}
                              data-testid={`button-edit-username-${u.id}`}
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </p>
                        {u.role !== "admin" && (
                          <p className="text-xs text-muted-foreground truncate flex items-center gap-1">
                            {(u as any).position
                              ? ((u as any).position === "Retainer Staff" && (u as any).positionCustomTitle
                                ? `Retainer Staff — ${(u as any).positionCustomTitle}`
                                : (u as any).position)
                              : <span className="italic">No position set</span>}
                            {(isAdmin || hasManageTeamEdit) && (
                              <button
                                className="inline-flex items-center justify-center hover:text-primary transition-colors"
                                onClick={() => {
                                  setEditPositionId(u.id);
                                  const pos = (u as any).position || "";
                                  const allPositions = [...US_POSITIONS, ...NIGERIAN_POSITIONS] as string[];
                                  const isNigerianPos = (NIGERIAN_POSITIONS as readonly string[]).includes(pos);
                                  const region: "us" | "nigerian" = isNigerianPos ? "nigerian" : "us";
                                  setEditPositionRegion(region);
                                  if (allPositions.includes(pos) || pos === "") {
                                    setEditPositionValue(pos);
                                  } else {
                                    setEditPositionValue(pos);
                                  }
                                  setEditPositionCustom((u as any).positionCustomTitle || "");
                                }}
                                data-testid={`button-edit-position-${u.id}`}
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant={u.role === "admin" ? "default" : "secondary"} className={u.role === "partner" ? "bg-amber-600 hover:bg-amber-700 text-white border-amber-600" : ""} data-testid={`badge-role-${u.id}`}>
                        {u.role === "admin" ? (
                          <><Shield className="w-3 h-3 mr-1" />Admin</>
                        ) : u.role === "partner" ? (
                          <><Handshake className="w-3 h-3 mr-1" />Partner</>
                        ) : (
                          <><User2 className="w-3 h-3 mr-1" />Team Member</>
                        )}
                      </Badge>
                      {(u as any).isSalesStaff && (
                        <Badge className="bg-blue-600 hover:bg-blue-700 text-white border-blue-600" data-testid={`badge-sales-${u.id}`}>
                          Sales
                        </Badge>
                      )}
                      {u.role !== "admin" && (
                        <>
                          {(isAdmin || hasManageTeamEdit) && (
                            <div className="flex items-center gap-1.5" data-testid={`toggle-sales-staff-${u.id}`}>
                              <Switch
                                checked={(u as any).isSalesStaff || false}
                                onCheckedChange={(checked) => toggleSalesStaffMutation.mutate({ userId: u.id, isSalesStaff: checked })}
                              />
                              <span className="text-xs text-muted-foreground">Sales Staff</span>
                            </div>
                          )}
                          {(isAdmin || hasManageTeamEdit) && (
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
                          <Button
                            variant="outline"
                            size="sm"
                            className="border-green-600/30 text-green-600 hover:bg-green-600/10"
                            onClick={() => {
                              setSwitchToNigerianId(u.id);
                              setSwitchFields({ salary: 0, position: "", address: "", city: "", state: "", phone: "", email: "", birthday: "", startDate: "", notes: "" });
                            }}
                            data-testid={`button-switch-nigerian-${u.id}`}
                          >
                            <Globe className="w-3.5 h-3.5 mr-1" />
                            Switch to Nigerian
                          </Button>
                          <Button
                            size="sm"
                            className="bg-red-600 text-white font-bold"
                            onClick={() => setFireConfirmId(u.id)}
                            data-testid={`button-fire-${u.id}`}
                          >
                            <Flame className="w-3.5 h-3.5 mr-1" />
                            YOU'RE FIRED
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground"
                            onClick={() => setDeleteConfirmId(u.id)}
                            data-testid={`button-delete-user-${u.id}`}
                          >
                            <Trash2 className="w-4 h-4" />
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

        <TabsContent value="partners" className="space-y-6 mt-4">
          <h2 className="text-lg font-semibold">Partners</h2>

          {loadingPartnersOverview ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}
            </div>
          ) : !partnersOverview || partnersOverview.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center">
                <Handshake className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
                <p className="text-muted-foreground">No partners yet</p>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="space-y-3" data-testid="section-awaiting-approval">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-yellow-500" />
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-yellow-500">Awaiting Approval</h3>
                  <Badge variant="outline" className="border-yellow-500/40 text-yellow-500 text-xs">{awaitingApproval.length}</Badge>
                </div>
                {awaitingApproval.length === 0 ? (
                  <Card className="border-yellow-500/10">
                    <CardContent className="p-4 text-center text-sm text-muted-foreground">
                      No partners awaiting approval
                    </CardContent>
                  </Card>
                ) : (
                  awaitingApproval.map(p => {
                    const app = partnerApps?.find(a => a.userId === p.userId);
                    return (
                      <Card key={p.userId} className="border-yellow-500/30" data-testid={`card-partner-awaiting-${p.userId}`}>
                        <CardContent className="p-4">
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold">{p.name}</span>
                                <span className="text-xs text-muted-foreground">@{p.username}</span>
                              </div>
                              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                                {p.questionnaire?.companyName && <span>{p.questionnaire.companyName}</span>}
                                {p.questionnaire?.mainEmail && (
                                  <span className="flex items-center gap-1"><Mail className="w-3 h-3" />{p.questionnaire.mainEmail}</span>
                                )}
                              </div>
                              {p.questionnaire?.submittedAt && (
                                <p className="text-xs text-muted-foreground">Submitted {new Date(p.questionnaire.submittedAt).toLocaleDateString()}</p>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge className="bg-yellow-600">Submitted</Badge>
                              {app && (
                                <>
                                  <Button variant="ghost" size="sm" onClick={() => setViewingPartnerApp(app)} data-testid={`button-view-partner-${app.id}`}>
                                    <Eye className="h-4 w-4" />
                                  </Button>
                                  <Button variant="ghost" size="sm" onClick={() => approvePartnerMutation.mutate(app.id)} disabled={approvePartnerMutation.isPending} data-testid={`button-approve-partner-${app.id}`}>
                                    <CheckCircle2 className="h-4 w-4 text-green-500" />
                                  </Button>
                                  <Button variant="ghost" size="sm" onClick={() => { setShowPartnerDeclineDialog(app.id); setDeclinePartnerNotes(""); }} data-testid={`button-decline-partner-${app.id}`}>
                                    <XCircle className="h-4 w-4 text-red-500" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })
                )}
              </div>

              {declinedPartners.length > 0 && (
                <div className="space-y-3" data-testid="section-declined">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-red-500" />
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-red-500">Declined — Needs Revision</h3>
                    <Badge variant="outline" className="border-red-500/40 text-red-500 text-xs">{declinedPartners.length}</Badge>
                  </div>
                  {declinedPartners.map(p => {
                    const app = partnerApps?.find(a => a.userId === p.userId);
                    return (
                      <Card key={p.userId} className="border-red-500/30" data-testid={`card-partner-declined-${p.userId}`}>
                        <CardContent className="p-4">
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold">{p.name}</span>
                                <span className="text-xs text-muted-foreground">@{p.username}</span>
                              </div>
                              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                                {p.questionnaire?.companyName && <span>{p.questionnaire.companyName}</span>}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge variant="destructive">Declined</Badge>
                              {app && (
                                <>
                                  <Button variant="ghost" size="sm" className="text-green-500 hover:text-green-400 hover:bg-green-500/10" onClick={() => setReverseDeclineConfirmId(app.id)} data-testid={`button-reverse-decline-${app.id}`}>
                                    <Check className="h-4 w-4" />
                                  </Button>
                                  <Button variant="ghost" size="sm" onClick={() => setViewingPartnerApp(app)} data-testid={`button-view-partner-${app.id}`}>
                                    <Eye className="h-4 w-4" />
                                  </Button>
                                  <Button variant="ghost" size="sm" onClick={() => setDiscardPartnerConfirmId(app.id)} data-testid={`button-discard-partner-${app.id}`}>
                                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}

              <div className="space-y-3" data-testid="section-pending-questionnaire">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-amber-400" />
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-amber-400">Questionnaire Pending</h3>
                  <Badge variant="outline" className="border-amber-400/40 text-amber-400 text-xs">{pendingQuestionnaire.length}</Badge>
                </div>
                {pendingQuestionnaire.length === 0 ? (
                  <Card className="border-amber-400/10">
                    <CardContent className="p-4 text-center text-sm text-muted-foreground">
                      All partners have submitted their questionnaire
                    </CardContent>
                  </Card>
                ) : (
                  pendingQuestionnaire.map(p => (
                    <Card key={p.userId} className="border-amber-400/20" data-testid={`card-partner-pending-${p.userId}`}>
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold">{p.name}</span>
                              <span className="text-xs text-muted-foreground">@{p.username}</span>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              Account created {new Date(p.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="border-amber-400/40 text-amber-400">
                              <Clock className="w-3 h-3 mr-1" />
                              Not Submitted
                            </Badge>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))
                )}
              </div>

              <div className="space-y-3" data-testid="section-approved-partners">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-green-500" />
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-green-500">Approved</h3>
                  <Badge variant="outline" className="border-green-500/40 text-green-500 text-xs">{approvedPartners.length}</Badge>
                </div>
                {approvedPartners.length === 0 ? (
                  <Card className="border-green-500/10">
                    <CardContent className="p-4 text-center text-sm text-muted-foreground">
                      No approved partners yet
                    </CardContent>
                  </Card>
                ) : (
                  approvedPartners.map(p => (
                    <Card key={p.userId} className="border-green-500/20" data-testid={`card-partner-approved-${p.userId}`}>
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold">{p.partner?.name || p.name}</span>
                              <span className="text-xs text-muted-foreground">@{p.username}</span>
                            </div>
                            <div className="flex items-center gap-3 text-sm text-muted-foreground flex-wrap">
                              {p.partner?.region && (
                                <span className="flex items-center gap-1"><Globe className="w-3 h-3" />{p.partner.region}</span>
                              )}
                              {p.partner?.email && (
                                <span className="flex items-center gap-1"><Mail className="w-3 h-3" />{p.partner.email}</span>
                              )}
                              {p.partner?.phone && (
                                <span className="flex items-center gap-1"><Phone className="w-3 h-3" />{p.partner.phone}</span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {p.partner && p.partner.accountCount > 0 && (
                              <Badge variant="outline" className="text-xs">
                                {p.partner.accountCount} account{p.partner.accountCount !== 1 ? "s" : ""}
                              </Badge>
                            )}
                            <Badge className="bg-green-600">Approved</Badge>
                            {partnerApps?.find(a => a.userId === p.userId) && (
                              <Button variant="ghost" size="sm" onClick={() => {
                                const app = partnerApps.find(a => a.userId === p.userId);
                                if (app) setViewingPartnerApp(app);
                              }} data-testid={`button-view-partner-approved-${p.userId}`}>
                                <Eye className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))
                )}
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="credentials" className="space-y-4 mt-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">User Credentials</h2>
              <Input
                value={credentialsSearch}
                onChange={(e) => setCredentialsSearch(e.target.value)}
                placeholder="Search by name or username..."
                className="max-w-xs"
                data-testid="input-credentials-search"
              />
            </div>
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3">
              <p className="text-sm text-amber-400 font-medium">Security Notice</p>
              <p className="text-sm text-muted-foreground mt-1">
                Passwords are securely encrypted using one-way hashing and cannot be viewed by anyone — not even admins. You can only reset a user's password to a new one.
              </p>
            </div>
            <div className="space-y-2">
              {credentials
                ?.filter(c => {
                  if (!credentialsSearch.trim()) return true;
                  const q = credentialsSearch.toLowerCase();
                  return c.name.toLowerCase().includes(q) || c.username.toLowerCase().includes(q);
                })
                .map(cred => (
                  <Card key={cred.id} data-testid={`card-credential-${cred.id}`}>
                    <CardContent className="p-4">
                      <div className="flex flex-col gap-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                              <User2 className="w-5 h-5 text-primary" />
                            </div>
                            <div>
                              <p className="font-medium text-sm" data-testid={`text-cred-name-${cred.id}`}>{cred.name}</p>
                              <Badge variant="secondary" className="text-xs h-4 px-1.5 mt-0.5">
                                {cred.role === "admin" ? "Admin" : cred.role === "partner" ? "Partner" : "Team Member"}
                              </Badge>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => { setResetPasswordUserId(cred.id); setNewPassword(""); }}
                              data-testid={`button-reset-password-${cred.id}`}
                            >
                              <Key className="w-4 h-4 mr-1" />
                              Reset Password
                            </Button>
                            {cred.role !== "admin" && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-red-500 hover:text-red-400 hover:bg-red-500/10"
                                onClick={() => setCredDeleteConfirmId(cred.id)}
                                data-testid={`button-cred-delete-${cred.id}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 bg-muted/50 rounded-lg px-3 py-2">
                          <span className="text-xs text-muted-foreground">Username:</span>
                          {credEditUsernameId === cred.id ? (
                            <div className="flex items-center gap-2 flex-1">
                              <Input
                                value={credEditUsernameValue}
                                onChange={(e) => setCredEditUsernameValue(e.target.value)}
                                className="h-7 text-sm font-mono max-w-[200px]"
                                autoFocus
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" && credEditUsernameValue.trim().length >= 2) {
                                    changeUsernameMutation.mutate({ userId: cred.id, username: credEditUsernameValue.trim() });
                                  } else if (e.key === "Escape") {
                                    setCredEditUsernameId(null);
                                    setCredEditUsernameValue("");
                                  }
                                }}
                                data-testid={`input-cred-username-${cred.id}`}
                              />
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2"
                                onClick={() => {
                                  if (credEditUsernameValue.trim().length >= 2) {
                                    changeUsernameMutation.mutate({ userId: cred.id, username: credEditUsernameValue.trim() });
                                  }
                                }}
                                disabled={changeUsernameMutation.isPending || credEditUsernameValue.trim().length < 2}
                                data-testid={`button-cred-save-username-${cred.id}`}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2"
                                onClick={() => { setCredEditUsernameId(null); setCredEditUsernameValue(""); }}
                                data-testid={`button-cred-cancel-username-${cred.id}`}
                              >
                                <X className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          ) : (
                            <>
                              <span className="text-sm font-mono font-semibold flex-1" data-testid={`text-cred-username-${cred.id}`}>{cred.username}</span>
                              {cred.role !== "admin" && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => { setCredEditUsernameId(cred.id); setCredEditUsernameValue(cred.username); }}
                                  data-testid={`button-cred-edit-username-${cred.id}`}
                                >
                                  <Pencil className="w-3.5 h-3.5 mr-1" />
                                  Edit
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  try {
                                    navigator.clipboard.writeText(cred.username);
                                    toast({ title: "Username copied", description: `Copied "${cred.username}" to clipboard` });
                                  } catch {
                                    toast({ title: "Could not copy", description: "Please select and copy the username manually", variant: "destructive" });
                                  }
                                }}
                                data-testid={`button-copy-username-${cred.id}`}
                              >
                                <Copy className="w-3.5 h-3.5 mr-1" />
                                Copy
                              </Button>
                            </>
                          )}
                        </div>
                        {credDeleteConfirmId === cred.id && (
                          <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 space-y-2">
                            <p className="text-sm text-red-400 font-medium">Permanently delete this account?</p>
                            <p className="text-xs text-muted-foreground">This will remove {cred.name}'s account and all associated data. This action cannot be undone.</p>
                            <div className="flex gap-2">
                              <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => {
                                  deleteUserMutation.mutate(cred.id, {
                                    onSuccess: () => {
                                      queryClient.invalidateQueries({ queryKey: ["/api/admin/credentials"] });
                                      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-team"] });
                                      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
                                      setCredDeleteConfirmId(null);
                                    }
                                  });
                                }}
                                disabled={deleteUserMutation.isPending}
                                data-testid={`button-cred-confirm-delete-${cred.id}`}
                              >
                                {deleteUserMutation.isPending ? "Deleting..." : "Delete"}
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setCredDeleteConfirmId(null)}
                                data-testid={`button-cred-cancel-delete-${cred.id}`}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
            </div>
          </div>
        </TabsContent>

        {canSeeNigerianTeam && (
          <TabsContent value="nigerian" className="mt-4">
            <NigerianTeamPage />
          </TabsContent>
        )}

        {canSeeFiredMembers && (
          <TabsContent value="fired" className="mt-4">
            <FiredMembersPage />
          </TabsContent>
        )}
      </Tabs>

      <Dialog open={!!resetPasswordUserId} onOpenChange={(v) => { if (!v) { setResetPasswordUserId(null); setNewPassword(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Key className="w-5 h-5 text-primary" />
              Reset Password
            </DialogTitle>
            <DialogDescription>
              Set a new password for {credentials?.find(c => c.id === resetPasswordUserId)?.name}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>New Password</Label>
              <Input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new password (min 6 characters)"
                data-testid="input-new-password"
              />
            </div>
            <Button
              className="w-full"
              onClick={() => resetPasswordUserId && resetPasswordMutation.mutate({ userId: resetPasswordUserId, password: newPassword })}
              disabled={!newPassword || newPassword.length < 6 || resetPasswordMutation.isPending}
              data-testid="button-confirm-reset-password"
            >
              {resetPasswordMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Key className="w-4 h-4 mr-2" />}
              Reset Password
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewingPartnerApp} onOpenChange={(v) => { if (!v) setViewingPartnerApp(null); }}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Partner Application — {viewingPartnerApp?.userName}</DialogTitle>
            <DialogDescription>Review the partner's questionnaire details below</DialogDescription>
          </DialogHeader>
          {viewingPartnerApp && (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div><span className="text-muted-foreground">Status:</span> <Badge className={viewingPartnerApp.status === "approved" ? "bg-green-600" : viewingPartnerApp.status === "declined" ? "bg-red-600" : "bg-yellow-600"}>{viewingPartnerApp.status}</Badge></div>
                <div><span className="text-muted-foreground">Company/Individual:</span> {viewingPartnerApp.companyOrIndividual || "—"}</div>
                <div><span className="text-muted-foreground">Company Name:</span> {viewingPartnerApp.companyName || "—"}</div>
                <div><span className="text-muted-foreground">Service Type:</span> {viewingPartnerApp.serviceType || "—"}</div>
                <div><span className="text-muted-foreground">Main Email:</span> {viewingPartnerApp.mainEmail || "—"}</div>
                <div><span className="text-muted-foreground">Main Phone:</span> {viewingPartnerApp.mainPhone || "—"}</div>
                <div><span className="text-muted-foreground">Mailing Address:</span> {viewingPartnerApp.mailingAddress || "—"}</div>
                <div><span className="text-muted-foreground">Zip:</span> {viewingPartnerApp.mailingZip || "—"}</div>
                <div><span className="text-muted-foreground">Year Founded:</span> {viewingPartnerApp.yearOfFormation || "—"}</div>
                <div><span className="text-muted-foreground">Company Type:</span> {viewingPartnerApp.companyType || "—"}</div>
                <div><span className="text-muted-foreground">Staff Size:</span> {viewingPartnerApp.cleaningStaffSize || "—"}</div>
                <div><span className="text-muted-foreground">Employee Type:</span> {viewingPartnerApp.employeeType || "—"}</div>
                <div><span className="text-muted-foreground">Start Availability:</span> {viewingPartnerApp.startAvailability || "—"}</div>
                <div><span className="text-muted-foreground">Township:</span> {viewingPartnerApp.township || "—"}</div>
                <div><span className="text-muted-foreground">Available 24/7:</span> {viewingPartnerApp.available247 ? "Yes" : "No"}</div>
                <div><span className="text-muted-foreground">Operating Hours:</span> {viewingPartnerApp.operatingHours || "—"}</div>
              </div>
              <div>
                <span className="text-muted-foreground">Services Provided:</span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {viewingPartnerApp.servicesProvided?.length ? viewingPartnerApp.servicesProvided.map(s => <Badge key={s} variant="outline" className="text-xs">{s}</Badge>) : <span className="text-muted-foreground">—</span>}
                </div>
              </div>
              <div>
                <span className="text-muted-foreground">Facility Types:</span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {viewingPartnerApp.facilityTypes?.length ? viewingPartnerApp.facilityTypes.map(f => <Badge key={f} variant="outline" className="text-xs">{f}</Badge>) : <span className="text-muted-foreground">—</span>}
                </div>
              </div>
              <div>
                <span className="text-muted-foreground">Operating Days:</span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {viewingPartnerApp.operatingDays?.length ? viewingPartnerApp.operatingDays.map(d => <Badge key={d} variant="outline" className="text-xs">{d}</Badge>) : <span className="text-muted-foreground">—</span>}
                </div>
              </div>
              <div className="border-t pt-3">
                <h4 className="font-semibold mb-2">Main Contact</h4>
                <div className="grid grid-cols-2 gap-2">
                  <div><span className="text-muted-foreground">Name:</span> {viewingPartnerApp.mainContactName || "—"}</div>
                  <div><span className="text-muted-foreground">Position:</span> {viewingPartnerApp.mainContactPosition || "—"}</div>
                  <div><span className="text-muted-foreground">Phone:</span> {viewingPartnerApp.mainContactPhone || "—"}</div>
                  <div><span className="text-muted-foreground">Email:</span> {viewingPartnerApp.mainContactEmail || "—"}</div>
                </div>
              </div>
              <div className="border-t pt-3">
                <h4 className="font-semibold mb-2">Secondary Contact</h4>
                <div className="grid grid-cols-2 gap-2">
                  <div><span className="text-muted-foreground">Name:</span> {viewingPartnerApp.secondaryContactName || "—"}</div>
                  <div><span className="text-muted-foreground">Position:</span> {viewingPartnerApp.secondaryContactPosition || "—"}</div>
                  <div><span className="text-muted-foreground">Phone:</span> {viewingPartnerApp.secondaryContactPhone || "—"}</div>
                  <div><span className="text-muted-foreground">Email:</span> {viewingPartnerApp.secondaryContactEmail || "—"}</div>
                </div>
              </div>
              <div className="border-t pt-3">
                <h4 className="font-semibold mb-2">References</h4>
                <p className="whitespace-pre-wrap">{(viewingPartnerApp as any).references || "—"}</p>
                <p className="text-muted-foreground mt-1">Phone: {viewingPartnerApp.referencePhone || "—"}</p>
              </div>
              <div className="border-t pt-3">
                <h4 className="font-semibold mb-2">Documents</h4>
                <div className="flex gap-3">
                  {viewingPartnerApp.driverLicenseFile ? (
                    <a href={`/api/partner-questionnaire/download/driverLicenseFile?userId=${viewingPartnerApp.userId}`} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline text-xs">Driver's License</a>
                  ) : <span className="text-xs text-muted-foreground">No license</span>}
                  {viewingPartnerApp.w9File ? (
                    <a href={`/api/partner-questionnaire/download/w9File?userId=${viewingPartnerApp.userId}`} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline text-xs">W-9</a>
                  ) : <span className="text-xs text-muted-foreground">No W-9</span>}
                  {viewingPartnerApp.insuranceFile ? (
                    <a href={`/api/partner-questionnaire/download/insuranceFile?userId=${viewingPartnerApp.userId}`} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline text-xs">Insurance</a>
                  ) : <span className="text-xs text-muted-foreground">No insurance</span>}
                </div>
              </div>
              <div className="border-t pt-3">
                <h4 className="font-semibold mb-2">Partnership Expectations</h4>
                <p className="whitespace-pre-wrap">{viewingPartnerApp.partnershipExpectations || "—"}</p>
              </div>
              <div className="border-t pt-4 flex gap-3">
                {viewingPartnerApp.status === "submitted" && (
                  <>
                    <Button onClick={() => approvePartnerMutation.mutate(viewingPartnerApp.id)} disabled={approvePartnerMutation.isPending} className="bg-green-600 hover:bg-green-700" data-testid="button-approve-partner-detail">
                      <CheckCircle2 className="h-4 w-4 mr-2" /> Approve
                    </Button>
                    <Button variant="destructive" onClick={() => { setShowPartnerDeclineDialog(viewingPartnerApp.id); setDeclinePartnerNotes(""); }} data-testid="button-decline-partner-detail">
                      <XCircle className="h-4 w-4 mr-2" /> Decline
                    </Button>
                  </>
                )}
                <Button variant="outline" className="text-red-500 border-red-500/30 hover:bg-red-500/10" onClick={() => setDiscardPartnerConfirmId(viewingPartnerApp.id)} data-testid="button-discard-partner-detail">
                  <Trash2 className="h-4 w-4 mr-2" /> Discard
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={showPartnerDeclineDialog !== null} onOpenChange={(v) => { if (!v) setShowPartnerDeclineDialog(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Decline Partner Application</DialogTitle>
            <DialogDescription>Provide notes explaining what needs to be corrected.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Textarea value={declinePartnerNotes} onChange={e => setDeclinePartnerNotes(e.target.value)} placeholder="Explain what needs to be fixed..." rows={4} data-testid="input-decline-partner-notes" />
            <div className="flex gap-3 justify-end">
              <Button variant="outline" onClick={() => setShowPartnerDeclineDialog(null)}>Cancel</Button>
              <Button variant="destructive" onClick={() => { if (showPartnerDeclineDialog) declinePartnerMutation.mutate({ id: showPartnerDeclineDialog, notes: declinePartnerNotes }); }} disabled={declinePartnerMutation.isPending || !declinePartnerNotes.trim()} data-testid="button-confirm-decline-partner">
                Decline
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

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
        open={!!deleteConfirmId}
        onOpenChange={(v) => { if (!v) setDeleteConfirmId(null); }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-500">
              <Trash2 className="w-5 h-5" />
              Permanently Delete Member
            </DialogTitle>
            <DialogDescription>
              This will completely erase this team member and all their history. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {deleteConfirmId && (() => {
            const user = users?.find(u => u.id === deleteConfirmId);
            return user ? (
              <div className="space-y-4">
                <div className="bg-red-500/5 border border-red-500/20 rounded-lg p-4 space-y-1">
                  <p className="text-sm"><span className="font-medium">Name:</span> {user.name}</p>
                  <p className="text-sm"><span className="font-medium">Username:</span> {user.username}</p>
                </div>
                <Button
                  variant="destructive"
                  className="w-full font-bold"
                  onClick={() => deleteUserMutation.mutate(user.id)}
                  disabled={deleteUserMutation.isPending}
                  data-testid="button-confirm-delete-user"
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  {deleteUserMutation.isPending ? "Deleting..." : "Permanently Delete"}
                </Button>
              </div>
            ) : null;
          })()}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!editUsernameId}
        onOpenChange={(v) => { if (!v) { setEditUsernameId(null); setEditUsernameValue(""); } }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="w-5 h-5" />
              Change Username
            </DialogTitle>
            <DialogDescription>
              Enter the new username for this team member.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>New Username</Label>
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">@</span>
                <Input
                  value={editUsernameValue}
                  onChange={(e) => setEditUsernameValue(e.target.value.toLowerCase().replace(/\s+/g, ""))}
                  placeholder="username"
                  data-testid="input-edit-username"
                />
              </div>
            </div>
            <Button
              className="w-full"
              onClick={() => editUsernameId && changeUsernameMutation.mutate({ userId: editUsernameId, username: editUsernameValue })}
              disabled={changeUsernameMutation.isPending || !editUsernameValue.trim() || editUsernameValue.trim().length < 2}
              data-testid="button-confirm-username-change"
            >
              {changeUsernameMutation.isPending ? "Saving..." : "Save Username"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!editPositionId}
        onOpenChange={(v) => { if (!v) { setEditPositionId(null); setEditPositionValue(""); setEditPositionCustom(""); } }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="w-5 h-5" />
              Change Position
            </DialogTitle>
            <DialogDescription>
              Select the team region and position for this team member.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Team Region</Label>
              <select
                value={editPositionRegion}
                onChange={(e) => {
                  const newRegion = e.target.value as "us" | "nigerian";
                  setEditPositionRegion(newRegion);
                  setEditPositionValue("");
                  setEditPositionCustom("");
                }}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                data-testid="select-edit-position-region"
              >
                <option value="us">US Team</option>
                <option value="nigerian">Nigerian Team</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>Position</Label>
              <select
                value={editPositionValue}
                onChange={(e) => { setEditPositionValue(e.target.value); if (e.target.value !== "Retainer Staff") setEditPositionCustom(""); }}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                data-testid="select-edit-position"
              >
                <option value="">Select position...</option>
                {getPositionsForRegion(editPositionRegion).map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
              {editPositionValue === "Retainer Staff" && (
                <div className="space-y-1">
                  <Label className="text-xs">Custom Title (required)</Label>
                  <Input
                    value={editPositionCustom}
                    onChange={(e) => setEditPositionCustom(e.target.value)}
                    placeholder="Enter custom title..."
                    data-testid="input-edit-position-custom"
                  />
                </div>
              )}
            </div>
            <Button
              className="w-full"
              onClick={() => {
                if (!editPositionId) return;
                changePositionMutation.mutate({
                  userId: editPositionId,
                  position: editPositionValue,
                  positionCustomTitle: editPositionValue === "Retainer Staff" ? editPositionCustom.trim() : undefined,
                  teamRegion: editPositionRegion,
                });
              }}
              disabled={changePositionMutation.isPending || !editPositionValue || (editPositionValue === "Retainer Staff" && !editPositionCustom.trim())}
              data-testid="button-confirm-position-change"
            >
              {changePositionMutation.isPending ? "Saving..." : "Save Position"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!discardPartnerConfirmId} onOpenChange={(v) => { if (!v) setDiscardPartnerConfirmId(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-500">
              <Trash2 className="w-5 h-5" />
              Discard Partner Application
            </DialogTitle>
            <DialogDescription>
              This will permanently delete this partner application and all uploaded documents. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Button
              variant="destructive"
              className="w-full font-bold"
              onClick={() => discardPartnerConfirmId && discardPartnerMutation.mutate(discardPartnerConfirmId)}
              disabled={discardPartnerMutation.isPending}
              data-testid="button-confirm-discard-partner"
            >
              <Trash2 className="w-4 h-4 mr-2" />
              {discardPartnerMutation.isPending ? "Discarding..." : "Discard Application"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!reverseDeclineConfirmId} onOpenChange={(v) => { if (!v) setReverseDeclineConfirmId(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-green-500">
              <Check className="w-5 h-5" />
              Reverse Decline
            </DialogTitle>
            <DialogDescription>
              This questionnaire was previously declined. Are you sure you want to approve it? This will create a partner account and give the user full partner access.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-3">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => setReverseDeclineConfirmId(null)}
              data-testid="button-cancel-reverse-decline"
            >
              Cancel
            </Button>
            <Button
              className="flex-1 bg-green-600 hover:bg-green-700"
              onClick={() => {
                if (reverseDeclineConfirmId) {
                  approvePartnerMutation.mutate(reverseDeclineConfirmId);
                  setReverseDeclineConfirmId(null);
                }
              }}
              disabled={approvePartnerMutation.isPending}
              data-testid="button-confirm-reverse-decline"
            >
              <Check className="w-4 h-4 mr-2" />
              {approvePartnerMutation.isPending ? "Approving..." : "Approve Partner"}
            </Button>
          </div>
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
              <PermissionEditor permMap={permMap} setPermMap={setPermMap} sections={sections} myPerms={myPerms} />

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
                <p className="text-sm">
                  <span className="font-medium">Team:</span>{" "}
                  <Badge variant="outline" className={approveRequest.teamType === "nigerian" ? "bg-green-600/10 text-green-600 border-green-600/30" : "bg-blue-600/10 text-blue-600 border-blue-600/30"}>
                    {approveRequest.teamType === "nigerian" ? "🇳🇬 Nigerian" : "🇺🇸 US"}
                  </Badge>
                </p>
                <p className="text-sm"><span className="font-medium">Requested:</span> {new Date(approveRequest.createdAt).toLocaleDateString()}</p>
              </div>

              {approveRequest.teamType === "nigerian" && (
                <div className="space-y-3">
                  <h4 className="text-sm font-semibold">Nigerian Team Details</h4>
                  <p className="text-xs text-muted-foreground">The team member will fill in their personal details (phone, email, address, etc.) when they first log in.</p>
                  <div className="space-y-1">
                    <Label className="text-xs">Monthly Salary (₦) *</Label>
                    <Input type="number" value={approveNigerianFields.salary || ""} onChange={(e) => setApproveNigerianFields(f => ({ ...f, salary: Number(e.target.value) }))} placeholder="e.g. 150000" data-testid="input-ng-approve-salary" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Hierarchy Level</Label>
                    <Select value={approveNigerianFields.hierarchyLevel || "agent"} onValueChange={v => setApproveNigerianFields(f => ({ ...f, hierarchyLevel: v }))}>
                      <SelectTrigger data-testid="select-ng-approve-hierarchy">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="agent">Agent</SelectItem>
                        <SelectItem value="commander">Commander</SelectItem>
                        {isAdmin && <SelectItem value="executive">Executive</SelectItem>}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">Agent = basic, Commander = can manage team (no exec salary visibility), Executive = full access</p>
                  </div>
                </div>
              )}

              {isPartnerRequest ? (
                <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
                  <p className="text-sm text-blue-400 font-medium">Partner Account</p>
                  <p className="text-xs text-muted-foreground mt-1">Partners don't need section permissions. They'll complete a questionnaire after signing in, and once approved, they'll see only their assigned accounts.</p>
                </div>
              ) : (
                <div>
                  <h4 className="text-sm font-semibold mb-3">Assign Access</h4>
                  <PermissionEditor permMap={approvePermMap} setPermMap={setApprovePermMap} sections={sections} myPerms={myPerms} />
                </div>
              )}

              <Button
                onClick={() => approveMutation.mutate()}
                disabled={approveMutation.isPending}
                className="w-full"
                data-testid="button-confirm-approve"
              >
                {approveMutation.isPending ? "Approving..." : isPartnerRequest ? "Approve Partner Account" : approveRequest.teamType === "nigerian" ? "Approve & Add to Nigerian Team" : "Approve & Create Account"}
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

      <Dialog
        open={!!switchToNigerianId}
        onOpenChange={(v) => { if (!v) { setSwitchToNigerianId(null); } }}
      >
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Globe className="w-5 h-5 text-green-600" />
              Switch to Nigerian Team
            </DialogTitle>
            <DialogDescription>
              Add this team member to the Nigerian team roster. They will keep their login access and permissions.
            </DialogDescription>
          </DialogHeader>

          {switchToNigerianUser && (
            <div className="space-y-4">
              <div className="bg-muted/50 rounded-lg p-4 space-y-1">
                <p className="text-sm"><span className="font-medium">Name:</span> {switchToNigerianUser.name}</p>
                <p className="text-sm"><span className="font-medium">Username:</span> @{switchToNigerianUser.username}</p>
              </div>

              <NigerianFieldsForm
                fields={switchFields}
                setFields={setSwitchFields}
                showPosition
                requesterHierarchy={isAdmin ? "admin" : undefined}
              />

              <Button
                onClick={() => switchToNigerianMutation.mutate()}
                disabled={switchToNigerianMutation.isPending}
                className="w-full bg-green-600 hover:bg-green-700"
                data-testid="button-confirm-switch-nigerian"
              >
                {switchToNigerianMutation.isPending ? "Switching..." : "Switch to Nigerian Team"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
