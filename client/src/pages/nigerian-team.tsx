import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { AddressAutocomplete } from "@/components/address-autocomplete";
import { Globe, Plus, MapPin, Phone, Mail, Calendar, Pencil, Trash2, Flame, Key, Users, ChevronRight, Crown, Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth";
import type { User, Section, Permission, NigerianTeamMember } from "@shared/schema";
import { SUBSECTIONS } from "@shared/schema";

type MyPermissions = { isAdmin: boolean; access: Record<string, Record<string, string>> };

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
          <Label className="text-xs">Monthly Salary (N) *</Label>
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

const HIERARCHY_RANK: Record<string, number> = { agent: 0, commander: 1, executive: 2 };

export default function NigerianTeamPage() {
  const { toast } = useToast();
  const { user: currentUser } = useAuth();

  const { data: myPerms } = useQuery<MyPermissions>({
    queryKey: ["/api/my-permissions"],
  });

  const { data: nigerianTeamData, isLoading: loadingTeam } = useQuery<{ members: NigerianTeamMember[]; requesterHierarchy: string }>({
    queryKey: ["/api/nigerian-team"],
  });

  const { data: exchangeRate } = useQuery<{ rate: number }>({
    queryKey: ["/api/exchange-rate/ngn-usd"],
  });

  const { data: sections } = useQuery<Section[]>({
    queryKey: ["/api/sections"],
  });

  const nigerianTeam = nigerianTeamData?.members;
  const requesterHierarchy = nigerianTeamData?.requesterHierarchy || "agent";
  const canSeeSalaryTotals = requesterHierarchy === "admin" || requesterHierarchy === "executive";
  const isAdmin = currentUser?.role === "admin";
  const canManagePermissions = isAdmin || requesterHierarchy === "executive";
  const canAddMembers = isAdmin || requesterHierarchy === "executive" || requesterHierarchy === "commander";
  const requesterRank = requesterHierarchy === "admin" ? 999 : (HIERARCHY_RANK[requesterHierarchy] ?? 0);
  const canActOnMember = (memberLevel?: string | null) => isAdmin || requesterRank > (HIERARCHY_RANK[memberLevel || "agent"] ?? 0);

  const activeMembers = nigerianTeam?.filter(m => m.status === "active") || [];
  const totalNairaSalary = activeMembers.reduce((sum, m) => sum + (m.salary || 0), 0);
  const ngnToUsd = exchangeRate?.rate || 0;

  const [showNigerianForm, setShowNigerianForm] = useState(false);
  const [editingNigerianId, setEditingNigerianId] = useState<number | null>(null);
  const [nigerianForm, setNigerianForm] = useState({
    name: "",
    birthday: "",
    address: "",
    city: "",
    state: "",
    phone: "",
    email: "",
    position: "",
    salary: 0,
    startDate: "",
    status: "active",
    notes: "",
    hierarchyLevel: "agent",
  });

  const resetNigerianForm = () => {
    setNigerianForm({
      name: "", birthday: "", address: "", city: "", state: "",
      phone: "", email: "", position: "", salary: 0, startDate: "",
      status: "active", notes: "", hierarchyLevel: "agent",
    });
    setEditingNigerianId(null);
  };

  const openEditNigerian = (m: NigerianTeamMember) => {
    setEditingNigerianId(m.id);
    setNigerianForm({
      name: m.name || "",
      birthday: m.birthday || "",
      address: m.address || "",
      city: m.city || "",
      state: m.state || "",
      phone: m.phone || "",
      email: m.email || "",
      position: m.position || "",
      salary: m.salary || 0,
      startDate: m.startDate || "",
      status: m.status || "active",
      notes: m.notes || "",
      hierarchyLevel: m.hierarchyLevel || "agent",
    });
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
      setShowNigerianForm(false);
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
      toast({ title: "Member deleted" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const [fireNigerianConfirmId, setFireNigerianConfirmId] = useState<number | null>(null);
  const fireNigerianMember = nigerianTeam?.find(m => m.id === fireNigerianConfirmId);

  const fireNigerianMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("POST", `/api/nigerian-team/${id}/fire`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-team"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-team/fired"] });
      toast({ title: "Member fired", description: "Access has been removed." });
      setFireNigerianConfirmId(null);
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

  const openPermissions = (member: NigerianTeamMember) => {
    if (!member.userId) {
      toast({ title: "No linked user", description: "This member doesn't have a linked user account.", variant: "destructive" });
      return;
    }
    setPermUserId(member.userId);
  };

  useEffect(() => {
    if (userPerms && sections) {
      setPermMap(initMapFromPerms(userPerms, sections));
    }
  }, [userPerms, sections]);

  const savePermsMutation = useMutation({
    mutationFn: async () => {
      const permList = buildPermListFromMap(permMap);
      await apiRequest("PUT", `/api/admin/users/${permUserId}/permissions`, { permissions: permList });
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

  const toggleSetterLeaderMutation = useMutation({
    mutationFn: async ({ memberId, value }: { memberId: number; value: boolean }) => {
      await apiRequest("PATCH", `/api/nigerian-team/${memberId}/appointment-setter-leader`, { isAppointmentSetterLeader: value });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nigerian-team"] });
      toast({ title: "Appointment Setter Leader updated" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  if (loadingTeam) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map(i => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-nigerian-team-heading">
            <Globe className="w-6 h-6 text-green-600" />
            Nigerian Team Members
          </h1>
          <p className="text-sm text-muted-foreground" data-testid="text-nigerian-active-count">
            {activeMembers.length} active member{activeMembers.length !== 1 ? "s" : ""}
          </p>
        </div>
        {canAddMembers && (
          <Button
            onClick={() => { resetNigerianForm(); setShowNigerianForm(true); }}
            className="bg-green-600 hover:bg-green-700 text-white"
            data-testid="button-add-nigerian"
          >
            <Plus className="w-4 h-4 mr-1" />
            Add Member
          </Button>
        )}
      </div>

      {isAdmin && (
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
                  const currentLeader = activeMembers.find(m => m.isAppointmentSetterLeader);
                  return (
                    <Select
                      value={currentLeader ? String(currentLeader.id) : "none"}
                      onValueChange={(val) => {
                        if (val === "none") {
                          if (currentLeader) {
                            toggleSetterLeaderMutation.mutate({ memberId: currentLeader.id, value: false });
                          }
                        } else {
                          toggleSetterLeaderMutation.mutate({ memberId: Number(val), value: true });
                        }
                      }}
                    >
                      <SelectTrigger className="w-[220px]" data-testid="select-setter-leader">
                        <SelectValue placeholder="Select a team member" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No one assigned</SelectItem>
                        {activeMembers.map(m => (
                          <SelectItem key={m.id} value={String(m.id)} data-testid={`option-setter-leader-${m.id}`}>
                            {m.name}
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

      {canSeeSalaryTotals && (
        <Card className="border-green-600/30" data-testid="card-salary-totals">
          <CardContent className="p-4">
            <div className="flex items-center gap-4 flex-wrap">
              <div>
                <p className="text-xs text-muted-foreground">Total Monthly Salary</p>
                <p className="text-lg font-bold text-green-600" data-testid="text-total-salary-ngn">
                  NGN {totalNairaSalary.toLocaleString()}
                </p>
              </div>
              {ngnToUsd > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground">USD Equivalent</p>
                  <p className="text-lg font-bold text-green-600" data-testid="text-total-salary-usd">
                    ${(totalNairaSalary * ngnToUsd).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {nigerianTeam?.map(member => (
          <Card key={member.id} className="border-green-600/20" data-testid={`card-nigerian-${member.id}`}>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-md bg-green-600/10 flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5 text-green-600" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold truncate" data-testid={`text-nigerian-name-${member.id}`}>{member.name}</p>
                    {member.position && (
                      <p className="text-xs text-muted-foreground" data-testid={`text-nigerian-position-${member.id}`}>{member.position}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Badge
                    variant={member.status === "active" ? "default" : "secondary"}
                    className={member.status === "active" ? "bg-green-600 text-white" : ""}
                    data-testid={`badge-nigerian-status-${member.id}`}
                  >
                    {member.status}
                  </Badge>
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {member.hierarchyLevel && member.hierarchyLevel !== "agent" && (
                  <Badge variant="outline" className="border-green-600/50 text-green-700 dark:text-green-400" data-testid={`badge-nigerian-hierarchy-${member.id}`}>
                    {member.hierarchyLevel}
                  </Badge>
                )}
                {member.isAppointmentSetterLeader && (
                  <Badge variant="secondary" className="bg-amber-500/10 text-amber-600 border-amber-500/30" data-testid={`badge-setter-leader-${member.id}`}>
                    <Crown className="w-3 h-3 mr-1" />
                    Setter Leader
                  </Badge>
                )}
              </div>

              <div className="space-y-1 text-sm">
                {member.phone && (
                  <div className="flex items-center gap-2 text-muted-foreground" data-testid={`text-nigerian-phone-${member.id}`}>
                    <Phone className="w-3 h-3 shrink-0" />
                    <span className="truncate">{member.phone}</span>
                  </div>
                )}
                {member.email && (
                  <div className="flex items-center gap-2 text-muted-foreground" data-testid={`text-nigerian-email-${member.id}`}>
                    <Mail className="w-3 h-3 shrink-0" />
                    <span className="truncate">{member.email}</span>
                  </div>
                )}
                {(member.address || member.city || member.state) && (
                  <div className="flex items-center gap-2 text-muted-foreground" data-testid={`text-nigerian-address-${member.id}`}>
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span className="truncate">{[member.address, member.city, member.state].filter(Boolean).join(", ")}</span>
                  </div>
                )}
                {member.startDate && (
                  <div className="flex items-center gap-2 text-muted-foreground" data-testid={`text-nigerian-startdate-${member.id}`}>
                    <Calendar className="w-3 h-3 shrink-0" />
                    <span>Started {member.startDate}</span>
                  </div>
                )}
              </div>

              {canSeeSalaryTotals && (
                <div className="pt-1 border-t">
                  <p className="text-sm font-medium text-green-600" data-testid={`text-nigerian-salary-${member.id}`}>
                    NGN {(member.salary || 0).toLocaleString()}/mo
                    {ngnToUsd > 0 && (
                      <span className="text-muted-foreground text-xs ml-1">
                        (${((member.salary || 0) * ngnToUsd).toFixed(2)})
                      </span>
                    )}
                  </p>
                </div>
              )}

              {member.notes && (
                <p className="text-xs text-muted-foreground italic" data-testid={`text-nigerian-notes-${member.id}`}>
                  {member.notes}
                </p>
              )}

              {canActOnMember(member.hierarchyLevel) && (
                <div className="flex items-center gap-1 pt-2 border-t flex-wrap">
                  {canManagePermissions && member.userId && (
                    <Button size="sm" variant="outline" onClick={() => openPermissions(member)} data-testid={`button-permissions-nigerian-${member.id}`}>
                      <Key className="w-3 h-3 mr-1" />
                      Permissions
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => openEditNigerian(member)} data-testid={`button-edit-nigerian-${member.id}`}>
                    <Pencil className="w-3 h-3 mr-1" />
                    Edit
                  </Button>
                  <Button size="sm" variant="outline" className="text-destructive" onClick={() => deleteNigerianMutation.mutate(member.id)} data-testid={`button-delete-nigerian-${member.id}`}>
                    <Trash2 className="w-3 h-3 mr-1" />
                    Delete
                  </Button>
                  {member.status === "active" && (
                    <Button size="sm" variant="outline" className="text-orange-600" onClick={() => setFireNigerianConfirmId(member.id)} data-testid={`button-fire-nigerian-${member.id}`}>
                      <Flame className="w-3 h-3 mr-1" />
                      Fire
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {nigerianTeam && nigerianTeam.length === 0 && (
        <div className="text-center py-12 text-muted-foreground" data-testid="text-no-members">
          <Users className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p>No Nigerian team members found.</p>
        </div>
      )}

      <Dialog open={showNigerianForm} onOpenChange={(open) => { if (!open) { setShowNigerianForm(false); resetNigerianForm(); } }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto" data-testid="dialog-nigerian-form">
          <DialogHeader>
            <DialogTitle data-testid="text-nigerian-form-title">
              {editingNigerianId ? "Edit Member" : "Add Nigerian Team Member"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Full Name *</Label>
              <Input
                value={nigerianForm.name}
                onChange={(e) => setNigerianForm(f => ({ ...f, name: e.target.value }))}
                placeholder="Full name"
                data-testid="input-nigerian-name"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Status</Label>
              <Select
                value={nigerianForm.status}
                onValueChange={(v) => setNigerianForm(f => ({ ...f, status: v }))}
              >
                <SelectTrigger data-testid="select-nigerian-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                  <SelectItem value="fired">Fired</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <NigerianFieldsForm
              fields={{
                salary: nigerianForm.salary,
                address: nigerianForm.address,
                city: nigerianForm.city,
                state: nigerianForm.state,
                phone: nigerianForm.phone,
                email: nigerianForm.email,
                birthday: nigerianForm.birthday,
                startDate: nigerianForm.startDate,
                notes: nigerianForm.notes,
                position: nigerianForm.position,
                hierarchyLevel: nigerianForm.hierarchyLevel,
              }}
              setFields={(f) => setNigerianForm(prev => ({ ...prev, ...f }))}
              showPosition
              requesterHierarchy={requesterHierarchy}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => { setShowNigerianForm(false); resetNigerianForm(); }} data-testid="button-cancel-nigerian">
                Cancel
              </Button>
              <Button
                onClick={() => saveNigerianMutation.mutate()}
                disabled={!nigerianForm.name || saveNigerianMutation.isPending}
                className="bg-green-600 hover:bg-green-700 text-white"
                data-testid="button-save-nigerian"
              >
                {saveNigerianMutation.isPending ? "Saving..." : editingNigerianId ? "Update" : "Add Member"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!permUserId} onOpenChange={(open) => { if (!open) setPermUserId(null); }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto" data-testid="dialog-permissions">
          <DialogHeader>
            <DialogTitle data-testid="text-permissions-title">Edit Permissions</DialogTitle>
          </DialogHeader>
          {sections && (
            <PermissionEditor
              permMap={permMap}
              setPermMap={setPermMap}
              sections={sections}
              myPerms={myPerms}
            />
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setPermUserId(null)} data-testid="button-cancel-permissions">
              Cancel
            </Button>
            <Button
              onClick={() => savePermsMutation.mutate()}
              disabled={savePermsMutation.isPending}
              className="bg-green-600 hover:bg-green-700 text-white"
              data-testid="button-save-permissions"
            >
              {savePermsMutation.isPending ? "Saving..." : "Save Permissions"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!fireNigerianConfirmId} onOpenChange={(open) => { if (!open) setFireNigerianConfirmId(null); }}>
        <DialogContent data-testid="dialog-fire-confirm">
          <DialogHeader>
            <DialogTitle data-testid="text-fire-confirm-title">Confirm Fire</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground" data-testid="text-fire-confirm-message">
            Are you sure you want to fire <strong>{fireNigerianMember?.name}</strong>? This will remove all their access.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setFireNigerianConfirmId(null)} data-testid="button-cancel-fire">
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => fireNigerianConfirmId && fireNigerianMutation.mutate(fireNigerianConfirmId)}
              disabled={fireNigerianMutation.isPending}
              data-testid="button-confirm-fire"
            >
              {fireNigerianMutation.isPending ? "Firing..." : "Fire Member"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}