import { useState } from "react";
import { useRoute, useLocation, Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import {
  Plus, Table2, Upload, Shield, ArrowLeft, Settings,
  CheckCircle2, AlertTriangle, FileDown
} from "lucide-react";
import type { Project, Table as TableType, ScreeningRule } from "@shared/schema";

export default function ProjectView() {
  const [, params] = useRoute("/projects/:id");
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();
  const projectId = Number(params?.id);

  const [newTableName, setNewTableName] = useState("");
  const [showNewTable, setShowNewTable] = useState(false);
  const [activeTab, setActiveTab] = useState("tables");

  const { data: project, isLoading: projectLoading } = useQuery<Project>({
    queryKey: ["/api/projects", projectId],
    enabled: !!projectId,
  });

  const { data: projectTables, isLoading: tablesLoading } = useQuery<TableType[]>({
    queryKey: ["/api/projects", projectId, "tables"],
    enabled: !!projectId,
  });

  const { data: rules } = useQuery<ScreeningRule[]>({
    queryKey: ["/api/projects", projectId, "rules"],
    enabled: !!projectId,
  });

  const createTableMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/tables`, {
        name: newTableName,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "tables"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      setNewTableName("");
      setShowNewTable(false);
      toast({ title: "Table created" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  if (projectLoading) {
    return (
      <div className="p-6 max-w-7xl mx-auto space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-32" />
        <div className="grid grid-cols-3 gap-4 mt-6">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="p-6 max-w-7xl mx-auto text-center py-20">
        <h2 className="text-xl font-semibold mb-2">Project not found</h2>
        <Link href="/"><Button variant="secondary">Back to Dashboard</Button></Link>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/")} data-testid="button-back-dashboard">
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{project.name}</h1>
            <div className="flex items-center gap-2 mt-1">
              <Badge variant="secondary" className="text-xs">
                {project.duplicateMode} Mode
              </Badge>
              {project.description && (
                <span className="text-sm text-muted-foreground">{project.description}</span>
              )}
            </div>
          </div>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="tables" data-testid="tab-tables">
            <Table2 className="w-4 h-4 mr-1.5" />
            Tables
          </TabsTrigger>
          {user?.role === "admin" && (
            <TabsTrigger value="rules" data-testid="tab-rules">
              <Shield className="w-4 h-4 mr-1.5" />
              Screening Rules
            </TabsTrigger>
          )}
          <TabsTrigger value="settings" data-testid="tab-settings">
            <Settings className="w-4 h-4 mr-1.5" />
            Settings
          </TabsTrigger>
        </TabsList>

        <TabsContent value="tables" className="mt-6">
          <div className="flex items-center justify-between mb-4 gap-4 flex-wrap">
            <h2 className="text-lg font-semibold">Tables</h2>
            <Dialog open={showNewTable} onOpenChange={setShowNewTable}>
              <DialogTrigger asChild>
                <Button data-testid="button-new-table">
                  <Plus className="w-4 h-4 mr-2" />
                  New Table
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Create New Table</DialogTitle>
                </DialogHeader>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    createTableMutation.mutate();
                  }}
                  className="space-y-4"
                >
                  <div className="space-y-2">
                    <Label>Table Name</Label>
                    <Input
                      data-testid="input-table-name"
                      value={newTableName}
                      onChange={(e) => setNewTableName(e.target.value)}
                      placeholder="e.g., Daycare Leads"
                      required
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={createTableMutation.isPending || !newTableName.trim()}
                    data-testid="button-create-table"
                  >
                    {createTableMutation.isPending ? "Creating..." : "Create Table"}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          {tablesLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2].map((i) => <Skeleton key={i} className="h-36" />)}
            </div>
          ) : projectTables && projectTables.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {projectTables.map((table) => (
                <Link key={table.id} href={`/projects/${projectId}/tables/${table.id}`}>
                  <Card className="cursor-pointer hover-elevate h-full">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base flex items-center gap-2">
                        <Table2 className="w-4 h-4 text-primary" />
                        {table.name}
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-xs text-muted-foreground">
                        {(table.columns as string[])?.length || 0} columns
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Created {new Date(table.createdAt).toLocaleDateString()}
                      </p>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          ) : (
            <Card>
              <CardContent className="p-12 text-center">
                <Table2 className="w-12 h-12 mx-auto text-muted-foreground/40 mb-4" />
                <h3 className="text-lg font-medium mb-1">No tables yet</h3>
                <p className="text-sm text-muted-foreground mb-4">
                  Create a table to start managing leads in this project.
                </p>
                <Button onClick={() => setShowNewTable(true)}>
                  <Plus className="w-4 h-4 mr-2" />
                  Create Table
                </Button>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="rules" className="mt-6">
          <RulesManager projectId={projectId} rules={rules || []} />
        </TabsContent>

        <TabsContent value="settings" className="mt-6">
          <ProjectSettings project={project} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function RulesManager({ projectId, rules }: { projectId: number; rules: ScreeningRule[] }) {
  const { toast } = useToast();
  const [showAdd, setShowAdd] = useState(false);
  const [fieldName, setFieldName] = useState("state");
  const [ruleType, setRuleType] = useState("equals");
  const [ruleValue, setRuleValue] = useState("");
  const [message, setMessage] = useState("");

  const addRuleMutation = useMutation({
    mutationFn: async () => {
      const payload: any = {
        fieldName,
        ruleType,
        ruleValue: ruleType === "in_list" ? undefined : ruleValue,
        ruleValues: ruleType === "in_list" ? ruleValue.split(",").map((v: string) => v.trim()) : undefined,
        message: message || `${fieldName} failed ${ruleType} check`,
      };
      await apiRequest("POST", `/api/projects/${projectId}/rules`, payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "rules"] });
      setShowAdd(false);
      setFieldName("state");
      setRuleType("equals");
      setRuleValue("");
      setMessage("");
      toast({ title: "Rule added" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteRuleMutation = useMutation({
    mutationFn: async (ruleId: number) => {
      await apiRequest("DELETE", `/api/projects/${projectId}/rules/${ruleId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "rules"] });
      toast({ title: "Rule deleted" });
    },
  });

  const FIELDS = ["business_name", "phone", "town", "state", "zip_code", "email", "website", "dm_name"];
  const RULE_TYPES = [
    { value: "equals", label: "Equals" },
    { value: "in_list", label: "In List (comma separated)" },
    { value: "not_empty", label: "Not Empty" },
    { value: "regex_match", label: "Regex Match" },
    { value: "min_digits", label: "Min Digits" },
    { value: "contains", label: "Contains" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-lg font-semibold">Screening Rules</h2>
          <p className="text-sm text-muted-foreground">Rules are checked against every imported and edited row.</p>
        </div>
        <Dialog open={showAdd} onOpenChange={setShowAdd}>
          <DialogTrigger asChild>
            <Button data-testid="button-add-rule">
              <Plus className="w-4 h-4 mr-2" />
              Add Rule
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add Screening Rule</DialogTitle>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addRuleMutation.mutate();
              }}
              className="space-y-4"
            >
              <div className="space-y-2">
                <Label>Field</Label>
                <select
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
                  value={fieldName}
                  onChange={(e) => setFieldName(e.target.value)}
                  data-testid="select-field-name"
                >
                  {FIELDS.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label>Rule Type</Label>
                <select
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
                  value={ruleType}
                  onChange={(e) => setRuleType(e.target.value)}
                  data-testid="select-rule-type"
                >
                  {RULE_TYPES.map((rt) => (
                    <option key={rt.value} value={rt.value}>{rt.label}</option>
                  ))}
                </select>
              </div>
              {ruleType !== "not_empty" && (
                <div className="space-y-2">
                  <Label>Value(s)</Label>
                  <Input
                    data-testid="input-rule-value"
                    value={ruleValue}
                    onChange={(e) => setRuleValue(e.target.value)}
                    placeholder={ruleType === "in_list" ? "NJ, NY, PA" : ruleType === "regex_match" ? "^\\d{5}$" : "value"}
                    required
                  />
                </div>
              )}
              <div className="space-y-2">
                <Label>Flag Message</Label>
                <Input
                  data-testid="input-rule-message"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="e.g., State must be NJ"
                />
              </div>
              <Button
                type="submit"
                disabled={addRuleMutation.isPending}
                data-testid="button-save-rule"
              >
                {addRuleMutation.isPending ? "Saving..." : "Save Rule"}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {rules.length > 0 ? (
        <div className="space-y-2">
          {rules.map((rule) => (
            <Card key={rule.id}>
              <CardContent className="p-4 flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-3 min-w-0">
                  <Shield className="w-4 h-4 text-primary shrink-0" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="secondary" className="text-xs">{rule.fieldName}</Badge>
                      <span className="text-sm font-medium">{rule.ruleType}</span>
                      {rule.ruleValue && (
                        <span className="text-sm text-muted-foreground truncate max-w-[200px]">
                          = {rule.ruleValue}
                        </span>
                      )}
                      {rule.ruleValues && (
                        <span className="text-sm text-muted-foreground truncate max-w-[200px]">
                          in [{(rule.ruleValues as string[]).join(", ")}]
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{rule.message}</p>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive shrink-0"
                  onClick={() => deleteRuleMutation.mutate(rule.id)}
                  data-testid={`button-delete-rule-${rule.id}`}
                >
                  Delete
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="p-8 text-center">
            <Shield className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
            <h3 className="font-medium mb-1">No rules configured</h3>
            <p className="text-sm text-muted-foreground">
              Add screening rules to automatically validate imported leads.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ProjectSettings({ project }: { project: Project }) {
  const { toast } = useToast();
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description || "");

  const updateMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("PATCH", `/api/projects/${project.id}`, { name, description });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", project.id] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      toast({ title: "Project updated" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Project Settings</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label>Project Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} data-testid="input-edit-project-name" />
          </div>
          <div className="space-y-2">
            <Label>Description</Label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} data-testid="input-edit-project-desc" />
          </div>
          <Button type="submit" disabled={updateMutation.isPending} data-testid="button-update-project">
            {updateMutation.isPending ? "Saving..." : "Save Changes"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
