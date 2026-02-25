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
import { Users, Shield, User2, Key, UserPlus, Check, X, Clock, ChevronRight, Flame, RotateCcw, Globe, DollarSign, MapPin, Phone, Mail, Calendar as CalendarIcon, Pencil, Trash2, Plus, FileText, Eye, CheckCircle2, XCircle, Handshake, Loader2, Copy, Crown } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/lib/auth";
import type { User, Section, Permission, NigerianTeamMember, PartnerQuestionnaire } from "@shared/schema";
import { SUBSECTIONS } from "@shared/schema";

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
      if (!rest.includes("_sub_")) {
        if (level !== "NONE") {
          permList.push({ accessLevel: level, subsection: `${rest}_section` });
        }
      } else {
        const parts = rest.split("_sub_");
        const virtualType = parts[0];
        const subKey = parts[1];
        if (level !== "NONE") {
          permList.push({ accessLevel: level, subsection: `${virtualType}_${subKey}` });
        }
      }
      continue;
    }
    if (key.startsWith("section_") && !key.includes("_sub_")) {
      const sectionId = Number(key.replace("section_", ""));
      if (level !== "NONE") {
        permList.push({ sectionId, accessLevel: level });
      }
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
    if (p.sectionId && !p.tableId && !p.subsection) {
      map[`section_${p.sectionId}`] = p.accessLevel;
    }
    if (p.sectionId && p.subsection) {
      map[`section_${p.sectionId}_sub_${p.subsection}`] = p.accessLevel;
    }
    if (!p.sectionId && !p.tableId && p.subsection) {
      for (const virtualType of ["tools", "admin"]) {
        if (p.subsection === `${virtualType}_section`) {
          map[`virtual_${virtualType}`] = p.accessLevel;
        } else if (p.subsection.startsWith(`${virtualType}_`) && p.subsection !== `${virtualType}_section`) {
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
      if (subLevel && subLevel !== "NONE") return true;
      const sectionLevel = access["_section"];
      return !!sectionLevel && sectionLevel !== "NONE";
    }
    const sectionLevel = access["_section"];
    return !!sectionLevel && sectionLevel !== "NONE";
  };

  const getMyMaxLevel = (sectionType: string, subKey?: string): string => {
    if (isUnrestricted) return "EDIT";
    const access = myPerms?.access?.[sectionType];
    if (!access) return "NONE";
    if (subKey) {
      const subLevel = access[subKey];
      if (subLevel && subLevel !== "NONE") return subLevel;
      return access["_section"] || "NONE";
    }
    return access["_section"] || "NONE";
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

  const handleVirtualSectionChange = (virtualType: string, value: string) => {
    setPermMap(prev => ({ ...prev, [`virtual_${virtualType}`]: value }));
  };

  const virtualSections = [
    { type: "tools", label: "Tools", description: "Tools" },
    { type: "admin", label: "Admin", description: "Administration" },
  ];

  const filteredSections = sections?.filter(s => hasMyAccess(s.sectionType));

  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        EDIT allows creating/modifying. VIEW is read-only. NONE hides the section.
      </p>
      <p className="text-xs text-muted-foreground">
        Expand a section to set access per subsection. Subsections without an explicit setting inherit the section level.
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
        const isOpen = expanded[`s_${section.id}`] || false;
        const sectionLevel = permMap[`section_${section.id}`] || "NONE";
        const sectionOptions = getAllowedOptions(section.sectionType);

        return (
          <div key={section.id} className="border rounded-lg overflow-hidden">
            <div className="flex items-center justify-between gap-3 p-3 bg-muted/20">
              <div className="flex items-center gap-2 min-w-0">
                {hasSubs && (
                  <button
                    type="button"
                    onClick={() => setExpanded(prev => ({ ...prev, [`s_${section.id}`]: !isOpen }))}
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
                  {sectionOptions.map(opt => (
                    <SelectItem key={opt} value={opt}>{opt === "NONE" ? "None" : opt === "VIEW" ? "View" : "Edit"}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {hasSubs && isOpen && (
              <div className="border-t">
                {subs.map((sub) => {
                  const subKey = `section_${section.id}_sub_${sub.key}`;
                  const subLevel = permMap[subKey] || "";
                  const inheritLabel = sectionLevel === "NONE" ? "None" : sectionLevel === "VIEW" ? "View" : "Edit";
                  const subOptions = getAllowedOptions(section.sectionType, sub.key);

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
        const hasSubs = subs.length > 0;
        const expandKey = `v_${type}`;
        const isOpen = expanded[expandKey] || false;
        const sectionLevel = permMap[`virtual_${type}`] || "NONE";
        const sectionOptions = getAllowedOptions(type.toUpperCase());

        return (
          <div key={type} className="border rounded-lg overflow-hidden">
            <div className="flex items-center justify-between gap-3 p-3 bg-muted/20">
              <div className="flex items-center gap-2 min-w-0">
                {hasSubs && (
                  <button
                    type="button"
                    onClick={() => setExpanded(prev => ({ ...prev, [expandKey]: !isOpen }))}
                    className="p-0.5 rounded hover:bg-muted transition-colors"
                    data-testid={`toggle-virtual-${type}`}
                  >
                    <ChevronRight className={`w-4 h-4 transition-transform ${isOpen ? "rotate-90" : ""}`} />
                  </button>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium">{label}</p>
                  <p className="text-xs text-muted-foreground">{description}</p>
                </div>
              </div>
              <Select
                value={sectionLevel}
                onValueChange={(v) => handleVirtualSectionChange(type, v)}
              >
                <SelectTrigger className="w-28" data-testid={`select-perm-virtual-${type}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {sectionOptions.map(opt => (
                    <SelectItem key={opt} value={opt}>{opt === "NONE" ? "None" : opt === "VIEW" ? "View" : "Edit"}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {hasSubs && isOpen && (
              <div className="border-t">
                {subs.map((sub) => {
                  const subKey = `virtual_${type}_sub_${sub.key}`;
                  const subLevel = permMap[subKey] || "";
                  const inheritLabel = sectionLevel === "NONE" ? "None" : sectionLevel === "VIEW" ? "View" : "Edit";
                  const subOptions = getAllowedOptions(type.toUpperCase(), sub.key);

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
                        <SelectTrigger className="w-28" data-testid={`select-perm-sub-virtual-${sub.key}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="INHERIT">Inherit ({inheritLabel})</SelectItem>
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

export default function AdminUsers() {
  const { toast } = useToast();
  const { user: currentUser } = useAuth();
  const [activeTab, setActiveTab] = useState("requests");

  const { data: myPerms } = useQuery<MyPermissions>({
    queryKey: ["/api/my-permissions"],
  });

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

  const hasFiredMembersAccess = currentUser?.role === "admin" || (myPerms?.access?.ADMIN?.fired_members && myPerms.access.ADMIN.fired_members !== "NONE");

  const { data: firedUsers, isLoading: loadingFired } = useQuery<FiredUser[]>({
    queryKey: ["/api/admin/fired-users"],
    enabled: !!hasFiredMembersAccess,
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

  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);

  const deleteUserMutation = useMutation({
    mutationFn: async (userId: number) => {
      await apiRequest("DELETE", `/api/admin/users/${userId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/fired-users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/partner-questionnaires"] });
      toast({ title: "Team member permanently deleted" });
      setDeleteConfirmId(null);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const [resetPasswordUserId, setResetPasswordUserId] = useState<number | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [credentialsSearch, setCredentialsSearch] = useState("");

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

  const toggleSetterLeaderMutation = useMutation({
    mutationFn: async ({ userId, value }: { userId: number; value: boolean }) => {
      await apiRequest("PATCH", `/api/admin/users/${userId}/appointment-setter-leader`, { isAppointmentSetterLeader: value });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      toast({ title: "Appointment Setter Leader updated" });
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

  const isPartnerRequest = approveRequest?.position === "Partner" && approveRequest?.teamType === "us";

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

  const { data: nigerianTeamData, isLoading: loadingNigerian } = useQuery<{ members: NigerianTeamMember[]; requesterHierarchy: string }>({
    queryKey: ["/api/nigerian-team"],
  });
  const nigerianTeam = nigerianTeamData?.members;
  const requesterHierarchy = nigerianTeamData?.requesterHierarchy || "agent";
  const canSeeSalaryTotals = requesterHierarchy === "admin" || requesterHierarchy === "executive";
  const isAdmin = currentUser?.role === "admin";
  const canManagePermissions = isAdmin || requesterHierarchy === "executive";
  const hasManageTeamEdit = myPerms?.access?.ADMIN?.manage_team === "EDIT";
  const canApproveRequests = isAdmin || requesterHierarchy === "executive" || requesterHierarchy === "commander" || hasManageTeamEdit;
  const canSeeFiredMembers = !!hasFiredMembersAccess;
  const canSeeCredentials = isAdmin || hasManageTeamEdit;

  const HIERARCHY_RANK: Record<string, number> = { agent: 0, commander: 1, executive: 2 };
  const requesterRank = requesterHierarchy === "admin" ? 999 : (HIERARCHY_RANK[requesterHierarchy] ?? 0);
  const canActOnMember = (memberLevel: string) => {
    if (isAdmin) return true;
    const memberRank = HIERARCHY_RANK[memberLevel || "agent"] ?? 0;
    return requesterRank > memberRank;
  };
  const canAddMembers = isAdmin || requesterHierarchy === "executive" || requesterHierarchy === "commander";

  const { data: firedNigerianTeam } = useQuery<NigerianTeamMember[]>({
    queryKey: ["/api/nigerian-team/fired"],
    enabled: canSeeFiredMembers,
  });

  const { data: exchangeRate } = useQuery<{ rate: number }>({
    queryKey: ["/api/exchange-rate/ngn-usd"],
  });

  type PartnerQuestionnaireWithUser = PartnerQuestionnaire & { userName: string; username: string };
  const { data: partnerApps } = useQuery<PartnerQuestionnaireWithUser[]>({
    queryKey: ["/api/admin/partner-questionnaires"],
  });
  const [viewingPartnerApp, setViewingPartnerApp] = useState<PartnerQuestionnaireWithUser | null>(null);
  const [declinePartnerNotes, setDeclinePartnerNotes] = useState("");
  const [showPartnerDeclineDialog, setShowPartnerDeclineDialog] = useState<number | null>(null);

  const approvePartnerMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("POST", `/api/admin/partner-questionnaires/${id}/approve`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/partner-questionnaires"] });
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

  const discardPartnerMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/admin/partner-questionnaires/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/partner-questionnaires"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      toast({ title: "Application discarded", description: "The partner application has been removed." });
      setDiscardPartnerConfirmId(null);
      setViewingPartnerApp(null);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const pendingPartnerCount = partnerApps?.filter(p => p.status === "submitted").length || 0;

  const [showNigerianForm, setShowNigerianForm] = useState(false);
  const [editingNigerianId, setEditingNigerianId] = useState<number | null>(null);
  const [nigerianForm, setNigerianForm] = useState({
    name: "", birthday: "", address: "", city: "", state: "", phone: "", email: "", position: "", salary: 0, startDate: "", status: "active", notes: "", hierarchyLevel: "agent",
  });

  const resetNigerianForm = () => {
    setNigerianForm({ name: "", birthday: "", address: "", city: "", state: "", phone: "", email: "", position: "", salary: 0, startDate: "", status: "active", notes: "", hierarchyLevel: "agent" });
    setEditingNigerianId(null);
    setShowNigerianForm(false);
  };

  const openEditNigerian = (m: NigerianTeamMember) => {
    setNigerianForm({
      name: m.name, birthday: m.birthday || "", address: m.address || "", city: m.city || "", state: m.state || "",
      phone: m.phone || "", email: m.email || "", position: m.position || "",
      salary: m.salary, startDate: m.startDate || "", status: m.status, notes: m.notes || "",
      hierarchyLevel: m.hierarchyLevel || "agent",
    });
    setEditingNigerianId(m.id);
    setShowNigerianForm(true);
  };

  const saveNigerianMutation = useMutation({
    mutationFn: async () => {
      if (editingNigerianId) {
        await apiRequest("PATCH", `/api/nigerian-team/${editingNigerianId}`, nigerianForm);
      } else {
        await apiRequest("POST", "/api/nigerian-team", nigerianForm);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-team"] });
      toast({ title: editingNigerianId ? "Member updated" : "Member added" });
      resetNigerianForm();
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteNigerianMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/nigerian-team/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-team"] });
      toast({ title: "Member removed" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const [fireNigerianConfirmId, setFireNigerianConfirmId] = useState<number | null>(null);

  const fireNigerianMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("POST", `/api/nigerian-team/${id}/fire`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-team"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-team/fired"] });
      toast({ title: "Team member has been fired" });
      setFireNigerianConfirmId(null);
    },
    onError: (err: any) => {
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
      toast({ title: "Team member has been reinstated" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const totalNairaSalary = (nigerianTeam || []).filter(m => m.status === "active").reduce((sum, m) => sum + (m.salary || 0), 0);
  const ngnToUsd = exchangeRate?.rate || 0;

  const pendingCount = pendingRequests?.length || 0;

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Manage Team</h1>
        <p className="text-muted-foreground mt-1">Review account requests and manage team member permissions</p>
      </div>

      {currentUser?.role === "admin" && (
        <Card className="border-amber-500/40 bg-amber-500/5" data-testid="card-setter-leader-assignment">
          <CardContent className="p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-10 w-10 rounded-lg bg-amber-500/15 flex items-center justify-center shrink-0">
                  <Crown className="w-5 h-5 text-amber-500" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold text-sm">Appointment Setter Leader</h3>
                  <p className="text-xs text-muted-foreground">Receives zero-booking alerts and login notifications</p>
                </div>
              </div>
              <div className="sm:ml-auto flex items-center gap-3">
                {(() => {
                  const currentLeader = users?.find(u => u.isAppointmentSetterLeader);
                  const teamMembers = users?.filter(u => u.role !== "admin" && !u.firedAt) || [];
                  return (
                    <Select
                      value={currentLeader ? String(currentLeader.id) : "none"}
                      onValueChange={(val) => {
                        if (val === "none") {
                          if (currentLeader) {
                            toggleSetterLeaderMutation.mutate({ userId: currentLeader.id, value: false });
                          }
                        } else {
                          toggleSetterLeaderMutation.mutate({ userId: Number(val), value: true });
                        }
                      }}
                    >
                      <SelectTrigger className="w-[220px]" data-testid="select-setter-leader">
                        <SelectValue placeholder="Select a team member" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No one assigned</SelectItem>
                        {teamMembers.map(u => (
                          <SelectItem key={u.id} value={String(u.id)} data-testid={`option-setter-leader-${u.id}`}>
                            {u.name || u.username}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  );
                })()}
                {toggleSetterLeaderMutation.isPending && (
                  <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="flex-wrap h-auto gap-1">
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
            US Team Members
          </TabsTrigger>
          <TabsTrigger value="nigerian" className="gap-2" data-testid="tab-nigerian">
            <Globe className="w-4 h-4" />
            Nigerian Team
            {(nigerianTeam?.length ?? 0) > 0 && (
              <Badge className="ml-1 h-5 min-w-5 p-0 flex items-center justify-center text-xs bg-green-600 text-white">
                {nigerianTeam?.length}
              </Badge>
            )}
          </TabsTrigger>
          {canSeeFiredMembers && (
            <TabsTrigger value="fired" className="gap-2" data-testid="tab-fired">
              <Flame className="w-4 h-4" />
              Fired Members
              {((firedUsers?.length ?? 0) + (firedNigerianTeam?.length ?? 0)) > 0 && (
                <Badge variant="secondary" className="ml-1 h-5 min-w-5 p-0 flex items-center justify-center text-xs">
                  {(firedUsers?.length ?? 0) + (firedNigerianTeam?.length ?? 0)}
                </Badge>
              )}
            </TabsTrigger>
          )}
          <TabsTrigger value="partners" className="gap-2" data-testid="tab-partners">
            <FileText className="w-4 h-4" />
            Partner Applications
            {pendingPartnerCount > 0 && (
              <Badge variant="destructive" className="ml-1 h-5 w-5 p-0 flex items-center justify-center text-xs">
                {pendingPartnerCount}
              </Badge>
            )}
          </TabsTrigger>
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
                      {u.isAppointmentSetterLeader && (
                        <Badge variant="secondary" className="bg-amber-500/10 text-amber-600 border-amber-500/30" data-testid={`badge-setter-leader-${u.id}`}>
                          <Crown className="w-3 h-3 mr-1" />
                          Setter Leader
                        </Badge>
                      )}
                      {currentUser?.role === "admin" && u.role !== "admin" && (
                        <div className="flex items-center gap-1.5" data-testid={`toggle-setter-leader-${u.id}`}>
                          <Switch
                            checked={!!u.isAppointmentSetterLeader}
                            onCheckedChange={(checked) => toggleSetterLeaderMutation.mutate({ userId: u.id, value: checked })}
                            disabled={toggleSetterLeaderMutation.isPending}
                          />
                          <Label className="text-xs text-muted-foreground cursor-pointer">Setter Leader</Label>
                        </div>
                      )}
                      {u.role !== "admin" && (
                        <>
                          {canManagePermissions && (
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

        <TabsContent value="fired" className="space-y-4 mt-4">
          {loadingFired ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}
            </div>
          ) : ((firedUsers?.length ?? 0) + (firedNigerianTeam?.length ?? 0)) > 0 ? (
            <div className="space-y-4">
              {firedUsers && firedUsers.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                    <Users className="w-4 h-4" /> US Team Members
                  </h3>
                  {firedUsers.map((u) => (
                    <Card key={`us-${u.id}`} className="border-red-500/20" data-testid={`card-fired-us-${u.id}`}>
                      <CardContent className="p-4 flex items-center justify-between gap-4 flex-wrap">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-red-500/10 flex items-center justify-center text-sm font-medium text-red-500 shrink-0">
                            <Flame className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium truncate" data-testid={`text-fired-us-name-${u.id}`}>{u.name}</p>
                            <p className="text-sm text-muted-foreground truncate">@{u.username}</p>
                            <p className="text-xs text-red-400">
                              Fired on {new Date(u.firedAt).toLocaleDateString()}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => reinstateMutation.mutate(u.id)}
                            disabled={reinstateMutation.isPending}
                            data-testid={`button-reinstate-us-${u.id}`}
                          >
                            <RotateCcw className="w-3.5 h-3.5 mr-1" />
                            Reinstate to US Team
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground"
                            onClick={() => setDeleteConfirmId(u.id)}
                            data-testid={`button-delete-fired-us-${u.id}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}

              {firedNigerianTeam && firedNigerianTeam.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                    <Globe className="w-4 h-4" /> Nigerian Team Members
                  </h3>
                  {firedNigerianTeam.map((m) => (
                    <Card key={`ng-${m.id}`} className="border-red-500/20" data-testid={`card-fired-ng-${m.id}`}>
                      <CardContent className="p-4 flex items-center justify-between gap-4 flex-wrap">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-red-500/10 flex items-center justify-center text-sm font-medium text-red-500 shrink-0">
                            <Flame className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium truncate" data-testid={`text-fired-ng-name-${m.id}`}>{m.name}</p>
                            {m.position && <p className="text-sm text-muted-foreground truncate">{m.position}</p>}
                            <p className="text-xs text-red-400">
                              Fired on {m.firedAt ? new Date(m.firedAt).toLocaleDateString() : "Unknown"}
                            </p>
                          </div>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => reinstateNigerianMutation.mutate(m.id)}
                          disabled={reinstateNigerianMutation.isPending}
                          data-testid={`button-reinstate-ng-${m.id}`}
                        >
                          <RotateCcw className="w-3.5 h-3.5 mr-1" />
                          Reinstate to Nigerian Team
                        </Button>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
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

        <TabsContent value="nigerian" className="space-y-4 mt-4">
          <div className="rounded-xl border-2 border-green-600/30 overflow-hidden">
            <div className="bg-gradient-to-r from-green-700 via-white to-green-700 p-4 flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="text-lg font-bold text-green-900">Nigerian Team Members</h2>
                <p className="text-sm text-green-800/70">{(nigerianTeam || []).filter(m => m.status === "active").length} active staff</p>
              </div>
              {canAddMembers && (
                <Button
                  className="bg-green-700 text-white border border-green-800"
                  onClick={() => { resetNigerianForm(); setShowNigerianForm(true); }}
                  data-testid="button-add-nigerian"
                >
                  <Plus className="w-4 h-4 mr-1" />
                  Add Member
                </Button>
              )}
            </div>

            {canSeeSalaryTotals && (
              <div className="bg-green-50 dark:bg-green-950/20 border-b border-green-600/20 p-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-white dark:bg-green-900/30 rounded-lg p-4 border border-green-200 dark:border-green-800">
                    <p className="text-xs text-green-600 dark:text-green-400 font-medium uppercase tracking-wider">Total Monthly Cost (NGN)</p>
                    <p className="text-2xl font-bold text-green-800 dark:text-green-200 mt-1" data-testid="text-total-naira">
                      ₦{totalNairaSalary.toLocaleString()}
                    </p>
                  </div>
                  <div className="bg-white dark:bg-green-900/30 rounded-lg p-4 border border-green-200 dark:border-green-800">
                    <p className="text-xs text-green-600 dark:text-green-400 font-medium uppercase tracking-wider">Converted to USD</p>
                    <p className="text-2xl font-bold text-green-800 dark:text-green-200 mt-1" data-testid="text-total-usd">
                      {ngnToUsd > 0 ? `$${(totalNairaSalary * ngnToUsd).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "Loading rate..."}
                    </p>
                    {ngnToUsd > 0 && (
                      <p className="text-xs text-muted-foreground mt-1">Rate: 1 NGN = ${ngnToUsd.toFixed(6)} USD</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="p-4 space-y-3">
              {loadingNigerian ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}
                </div>
              ) : nigerianTeam && nigerianTeam.length > 0 ? (
                nigerianTeam.map((m) => (
                  <Card key={m.id} className={`border-green-500/20 ${m.status !== "active" ? "opacity-60" : ""}`} data-testid={`card-nigerian-${m.id}`}>
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-4 flex-wrap">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div className="w-10 h-10 rounded-full bg-green-600/10 flex items-center justify-center text-sm font-bold text-green-600 shrink-0">
                            {m.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2">
                              <p className="font-semibold" data-testid={`text-nigerian-name-${m.id}`}>{m.name}</p>
                              <Badge className={m.status === "active" ? "bg-green-600 text-white" : "bg-gray-500 text-white"} data-testid={`text-nigerian-status-${m.id}`}>
                                {m.status}
                              </Badge>
                            </div>
                            {m.position && <p className="text-sm text-muted-foreground" data-testid={`text-nigerian-position-${m.id}`}>{m.position}</p>}
                            {m.hierarchyLevel && (
                              <Badge
                                className={
                                  m.hierarchyLevel === "executive" ? "bg-amber-600 text-white" :
                                  m.hierarchyLevel === "commander" ? "bg-blue-600 text-white" :
                                  "bg-gray-500 text-white"
                                }
                                data-testid={`badge-hierarchy-${m.id}`}
                              >
                                {m.hierarchyLevel.charAt(0).toUpperCase() + m.hierarchyLevel.slice(1)}
                              </Badge>
                            )}
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                              {(m.address || m.city || m.state) && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{[m.address, m.city, m.state].filter(Boolean).join(", ")}</span>}
                              {m.phone && <span className="flex items-center gap-1"><Phone className="w-3 h-3" />{m.phone}</span>}
                              {m.email && <span className="flex items-center gap-1"><Mail className="w-3 h-3" />{m.email}</span>}
                              {m.birthday && <span className="flex items-center gap-1"><CalendarIcon className="w-3 h-3" />Born: {m.birthday}</span>}
                              {m.startDate && <span className="flex items-center gap-1"><CalendarIcon className="w-3 h-3" />Started: {m.startDate}</span>}
                            </div>
                            {m.salary != null ? (
                              <p className="text-sm font-semibold text-green-700 dark:text-green-400" data-testid={`text-nigerian-salary-${m.id}`}>
                                ₦{(m.salary || 0).toLocaleString()}/mo
                                {ngnToUsd > 0 && <span className="text-muted-foreground font-normal ml-2">(${((m.salary || 0) * ngnToUsd).toFixed(2)} USD)</span>}
                              </p>
                            ) : (
                              <p className="text-sm text-muted-foreground italic" data-testid={`text-nigerian-salary-${m.id}`}>
                                Salary hidden
                              </p>
                            )}
                            {m.notes && <p className="text-xs text-muted-foreground italic">{m.notes}</p>}
                          </div>
                        </div>
                        {canActOnMember(m.hierarchyLevel || "agent") && (
                          <div className="flex items-center gap-1 flex-wrap">
                            {canManagePermissions && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  if (m.userId) {
                                    openPermissions(m.userId);
                                  } else {
                                    toast({ title: "No linked account", description: "This member doesn't have a user account yet. They need one to manage permissions.", variant: "destructive" });
                                  }
                                }}
                                data-testid={`button-permissions-nigerian-${m.id}`}
                              >
                                <Key className="w-3.5 h-3.5 mr-1" />
                                Permissions
                              </Button>
                            )}
                            <Button variant="ghost" size="icon" onClick={() => openEditNigerian(m)} data-testid={`button-edit-nigerian-${m.id}`}>
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button variant="ghost" size="icon" className="text-red-500" onClick={() => deleteNigerianMutation.mutate(m.id)} data-testid={`button-delete-nigerian-${m.id}`}>
                              <Trash2 className="w-4 h-4" />
                            </Button>
                            {canSeeFiredMembers && (
                              <Button
                                variant="destructive"
                                size="sm"
                                className="ml-1"
                                onClick={() => setFireNigerianConfirmId(m.id)}
                                data-testid={`button-fire-nigerian-${m.id}`}
                              >
                                <Flame className="w-3.5 h-3.5 mr-1" />
                                <span className="font-black">YOU'RE FIRED</span>
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))
              ) : (
                <Card className="border-green-500/20">
                  <CardContent className="p-8 text-center">
                    <Globe className="w-10 h-10 mx-auto text-green-500/40 mb-3" />
                    <p className="text-muted-foreground">No Nigerian team members added yet</p>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="partners" className="space-y-4 mt-4">
          <h2 className="text-lg font-semibold">Partner Applications</h2>
          {!partnerApps || partnerApps.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center">
                <FileText className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
                <p className="text-muted-foreground">No partner applications yet</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {partnerApps.map(app => (
                <Card key={app.id} className={app.status === "submitted" ? "border-yellow-500/30" : app.status === "approved" ? "border-green-500/30" : app.status === "declined" ? "border-red-500/30" : "border-zinc-700"} data-testid={`card-partner-app-${app.id}`}>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">{app.userName}</span>
                          <span className="text-xs text-muted-foreground">@{app.username}</span>
                        </div>
                        <div className="flex items-center gap-3 text-sm text-muted-foreground">
                          {app.companyName && <span>{app.companyName}</span>}
                          {app.mainEmail && <span>{app.mainEmail}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={app.status === "submitted" ? "default" : app.status === "approved" ? "default" : app.status === "declined" ? "destructive" : "secondary"} className={app.status === "approved" ? "bg-green-600" : app.status === "submitted" ? "bg-yellow-600" : ""}>
                          {app.status}
                        </Badge>
                        <Button variant="ghost" size="sm" onClick={() => setViewingPartnerApp(app)} data-testid={`button-view-partner-${app.id}`}>
                          <Eye className="h-4 w-4" />
                        </Button>
                        {app.status === "submitted" && (
                          <>
                            <Button variant="ghost" size="sm" onClick={() => approvePartnerMutation.mutate(app.id)} disabled={approvePartnerMutation.isPending} data-testid={`button-approve-partner-${app.id}`}>
                              <CheckCircle2 className="h-4 w-4 text-green-500" />
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => { setShowPartnerDeclineDialog(app.id); setDeclinePartnerNotes(""); }} data-testid={`button-decline-partner-${app.id}`}>
                              <XCircle className="h-4 w-4 text-red-500" />
                            </Button>
                          </>
                        )}
                        <Button variant="ghost" size="sm" onClick={() => setDiscardPartnerConfirmId(app.id)} data-testid={`button-discard-partner-${app.id}`}>
                          <Trash2 className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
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
            <p className="text-sm text-muted-foreground">
              View all user accounts and manage passwords. Passwords are securely encrypted and cannot be viewed — only reset to a new one.
            </p>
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
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => { setResetPasswordUserId(cred.id); setNewPassword(""); }}
                            data-testid={`button-reset-password-${cred.id}`}
                          >
                            <Key className="w-4 h-4 mr-1" />
                            Reset Password
                          </Button>
                        </div>
                        <div className="flex items-center gap-2 bg-muted/50 rounded-lg px-3 py-2">
                          <span className="text-xs text-muted-foreground">Username:</span>
                          <span className="text-sm font-mono font-semibold flex-1" data-testid={`text-cred-username-${cred.id}`}>{cred.username}</span>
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
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
            </div>
          </div>
        </TabsContent>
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

      <Dialog open={showNigerianForm} onOpenChange={(v) => { if (!v) resetNigerianForm(); }}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-green-700">
              <Globe className="w-5 h-5" />
              {editingNigerianId ? "Edit" : "Add"} Nigerian Team Member
            </DialogTitle>
            <DialogDescription>
              Enter the team member's details below.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); saveNigerianMutation.mutate(); }} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="col-span-1 sm:col-span-2 space-y-1">
                <Label>Full Name *</Label>
                <Input value={nigerianForm.name} onChange={e => setNigerianForm(p => ({ ...p, name: e.target.value }))} required data-testid="input-nigerian-name" />
              </div>
              <div className="space-y-1">
                <Label>Position</Label>
                <Input value={nigerianForm.position} onChange={e => setNigerianForm(p => ({ ...p, position: e.target.value }))} data-testid="input-nigerian-position" />
              </div>
              <div className="space-y-1">
                <Label>Monthly Salary (₦) *</Label>
                <Input type="number" min={0} value={nigerianForm.salary || ""} onChange={e => setNigerianForm(p => ({ ...p, salary: Number(e.target.value) }))} required data-testid="input-nigerian-salary" />
              </div>
              <div className="space-y-1">
                <Label>Hierarchy Level</Label>
                <Select value={nigerianForm.hierarchyLevel || "agent"} onValueChange={v => setNigerianForm(p => ({ ...p, hierarchyLevel: v }))}>
                  <SelectTrigger data-testid="select-nigerian-hierarchy">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="agent">Agent</SelectItem>
                    <SelectItem value="commander">Commander</SelectItem>
                    {(isAdmin || requesterHierarchy === "executive") && <SelectItem value="executive">Executive</SelectItem>}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Phone</Label>
                <Input value={nigerianForm.phone} onChange={e => setNigerianForm(p => ({ ...p, phone: e.target.value }))} data-testid="input-nigerian-phone" />
              </div>
              <div className="space-y-1">
                <Label>Email</Label>
                <Input type="email" value={nigerianForm.email} onChange={e => setNigerianForm(p => ({ ...p, email: e.target.value }))} data-testid="input-nigerian-email" />
              </div>
              <div className="col-span-1 sm:col-span-2 space-y-1">
                <Label>Full Address</Label>
                <Input value={nigerianForm.address} onChange={e => setNigerianForm(p => ({ ...p, address: e.target.value }))} placeholder="Street address" data-testid="input-nigerian-address" />
              </div>
              <div className="space-y-1">
                <Label>State</Label>
                <Input value={nigerianForm.state} onChange={e => setNigerianForm(p => ({ ...p, state: e.target.value }))} data-testid="input-nigerian-state" />
              </div>
              <div className="space-y-1">
                <Label>Birthday</Label>
                <Input type="date" value={nigerianForm.birthday} onChange={e => setNigerianForm(p => ({ ...p, birthday: e.target.value }))} data-testid="input-nigerian-birthday" />
              </div>
              <div className="space-y-1">
                <Label>Start Date</Label>
                <Input type="date" value={nigerianForm.startDate} onChange={e => setNigerianForm(p => ({ ...p, startDate: e.target.value }))} data-testid="input-nigerian-startdate" />
              </div>
              <div className="col-span-1 sm:col-span-2 space-y-1">
                <Label>Status</Label>
                <Select value={nigerianForm.status} onValueChange={v => setNigerianForm(p => ({ ...p, status: v }))}>
                  <SelectTrigger data-testid="select-nigerian-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-1 sm:col-span-2 space-y-1">
                <Label>Notes</Label>
                <Textarea value={nigerianForm.notes} onChange={e => setNigerianForm(p => ({ ...p, notes: e.target.value }))} data-testid="input-nigerian-notes" />
              </div>
            </div>
            <Button type="submit" className="w-full bg-green-700 text-white border border-green-800" disabled={saveNigerianMutation.isPending || !nigerianForm.name.trim()} data-testid="button-save-nigerian">
              {saveNigerianMutation.isPending ? "Saving..." : editingNigerianId ? "Update Member" : "Add Member"}
            </Button>
          </form>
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
        open={!!fireNigerianConfirmId}
        onOpenChange={(v) => { if (!v) setFireNigerianConfirmId(null); }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-500">
              <Flame className="w-5 h-5" />
              Confirm Termination
            </DialogTitle>
            <DialogDescription>
              This will fire this Nigerian team member. They will appear in the Fired Members tab and can be reinstated later.
            </DialogDescription>
          </DialogHeader>
          {fireNigerianConfirmId && (() => {
            const member = nigerianTeam?.find(m => m.id === fireNigerianConfirmId);
            return member ? (
              <div className="space-y-4">
                <div className="bg-red-500/5 border border-red-500/20 rounded-lg p-4 space-y-1">
                  <p className="text-sm"><span className="font-medium">Name:</span> {member.name}</p>
                  {member.position && <p className="text-sm"><span className="font-medium">Position:</span> {member.position}</p>}
                </div>
                <Button
                  variant="destructive"
                  className="w-full font-bold text-base py-5"
                  onClick={() => fireNigerianMutation.mutate(member.id)}
                  disabled={fireNigerianMutation.isPending}
                  data-testid="button-confirm-fire-nigerian"
                >
                  <Flame className="w-4 h-4 mr-2" />
                  {fireNigerianMutation.isPending ? "Processing..." : "YOU'RE FIRED"}
                </Button>
              </div>
            ) : null;
          })()}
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
            const user = users?.find(u => u.id === deleteConfirmId) || firedUsers?.find(u => u.id === deleteConfirmId);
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
                        {(isAdmin || requesterHierarchy === "executive") && <SelectItem value="executive">Executive</SelectItem>}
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
                requesterHierarchy={isAdmin ? "admin" : requesterHierarchy}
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
