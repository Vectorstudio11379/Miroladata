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
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  Plus, Table2, ArrowLeft, Settings, Shield,
  Search, FileSpreadsheet, Wrench, Filter
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import type { Section, Table as TableType, ScreeningRule, Collection } from "@shared/schema";
import { PageError } from "@/components/page-error";

export default function SectionView() {
  const [, params] = useRoute("/sections/:id");
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();
  const sectionId = Number(params?.id);

  const [newTableName, setNewTableName] = useState("");
  const [newTableCategory, setNewTableCategory] = useState<string>("");
  const [newTableState, setNewTableState] = useState("");
  const [newTableBusinessType, setNewTableBusinessType] = useState("");
  const [newTableDuplicateMode, setNewTableDuplicateMode] = useState("STANDARD");
  const [selectedCollectionIds, setSelectedCollectionIds] = useState<number[]>([]);
  const [showNewTable, setShowNewTable] = useState(false);
  const [searchFilter, setSearchFilter] = useState("");

  const { data: section, isLoading: sectionLoading, isError: sectionError, error: sectionErr, refetch: refetchSection } = useQuery<Section>({
    queryKey: ["/api/sections", sectionId],
    enabled: !!sectionId,
  });

  const { data: sectionTables, isLoading: tablesLoading, isError: tablesError, error: tablesErr, refetch: refetchTables } = useQuery<TableType[]>({
    queryKey: ["/api/sections", sectionId, "tables"],
    enabled: !!sectionId,
  });

  const { data: allCollections } = useQuery<Collection[]>({
    queryKey: ["/api/collections"],
  });

  type MyPermissions = { isAdmin: boolean; access: Record<string, Record<string, string>> };
  const { data: myPerms } = useQuery<MyPermissions>({ queryKey: ["/api/my-permissions"] });

  const canDo = (sectionType: string, subsection: string): boolean => {
    if (!myPerms) return false;
    if (myPerms.isAdmin) return true;
    const sAccess = myPerms.access[sectionType];
    if (!sAccess) return false;
    const level = sAccess[subsection] || sAccess._section || "NONE";
    return level === "EDIT";
  };

  const createTableMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/sections/${sectionId}/tables`, {
        name: newTableName,
        sheetCategory: newTableCategory || null,
        state: newTableState || null,
        businessType: newTableBusinessType || null,
        duplicateMode: newTableDuplicateMode,
        collectionIds: selectedCollectionIds.length > 0 ? selectedCollectionIds : undefined,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sections", sectionId, "tables"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/collections"] });
      setNewTableName("");
      setNewTableCategory("");
      setNewTableState("");
      setNewTableBusinessType("");
      setNewTableDuplicateMode("STANDARD");
      setSelectedCollectionIds([]);
      setShowNewTable(false);
      toast({ title: "Table created" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const anyIsError = sectionError || tablesError;
  const anyError = sectionErr || tablesErr;

  if (anyIsError) {
    return <PageError message={anyError?.message} onRetry={() => { refetchSection(); refetchTables(); }} />;
  }

  if (sectionLoading) {
    return (
      <div className="p-3 sm:p-4 md:p-6 max-w-7xl mx-auto space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-32" />
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 mt-6">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}
        </div>
      </div>
    );
  }

  if (!section) {
    return (
      <div className="p-3 sm:p-4 md:p-6 max-w-7xl mx-auto text-center py-20">
        <h2 className="text-xl font-semibold mb-2">Section not found</h2>
        <Link href="/"><Button variant="secondary">Back to Dashboard</Button></Link>
      </div>
    );
  }

  const isDataSheets = section.sectionType === "DATA_SHEETS";
  const SectionIcon = isDataSheets ? FileSpreadsheet : Wrench;

  const filteredTables = sectionTables?.filter(t => {
    if (!searchFilter) return true;
    const q = searchFilter.toLowerCase();
    return (
      t.name.toLowerCase().includes(q) ||
      (t.state && t.state.toLowerCase().includes(q)) ||
      (t.businessType && t.businessType.toLowerCase().includes(q)) ||
      (t.sheetCategory && t.sheetCategory.toLowerCase().includes(q))
    );
  }) || [];

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/")} data-testid="button-back-dashboard">
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <SectionIcon className="w-5 h-5 text-primary" />
              {section.name}
            </h1>
            <div className="flex items-center gap-2 mt-1">
              <Badge variant="secondary" className="text-xs">
                {isDataSheets ? "Data Sheets" : "Cleaning Ops"}
              </Badge>
              {section.description && (
                <span className="text-sm text-muted-foreground">{section.description}</span>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex-1 max-w-sm">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search tables..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              data-testid="input-search-tables"
            />
          </div>
        </div>
        {(canDo("DATA_SHEETS", "create_sheets") || canDo("DATA_SHEETS", "upload_sheets")) && (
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
                    placeholder="e.g., NJ Daycares"
                    required
                  />
                </div>
                {isDataSheets && (
                  <>
                    <div className="space-y-2">
                      <Label>Category</Label>
                      <Select value={newTableCategory} onValueChange={setNewTableCategory}>
                        <SelectTrigger data-testid="select-table-category">
                          <SelectValue placeholder="Select category" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="STATE_SHEET">State Sheet</SelectItem>
                          <SelectItem value="BUSINESS_SHEET">Business Sheet</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>State (optional)</Label>
                      <Input
                        data-testid="input-table-state"
                        value={newTableState}
                        onChange={(e) => setNewTableState(e.target.value)}
                        placeholder="e.g., NJ"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Business Type (optional)</Label>
                      <Input
                        data-testid="input-table-business-type"
                        value={newTableBusinessType}
                        onChange={(e) => setNewTableBusinessType(e.target.value)}
                        placeholder="e.g., Daycare"
                      />
                    </div>
                  </>
                )}
                <div className="space-y-2">
                  <Label>Duplicate Detection Mode</Label>
                  <Select value={newTableDuplicateMode} onValueChange={setNewTableDuplicateMode}>
                    <SelectTrigger data-testid="select-duplicate-mode">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="STANDARD">Standard (True + Possible)</SelectItem>
                      <SelectItem value="STRICT">Strict (True Only)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {isDataSheets && allCollections && allCollections.length > 0 && (
                  <div className="space-y-2">
                    <Label>Add to Collections (optional)</Label>
                    <div className="space-y-2 max-h-32 overflow-y-auto border rounded-md p-2">
                      {allCollections.map((col) => (
                        <div key={col.id} className="flex items-center gap-2">
                          <Checkbox
                            id={`col-${col.id}`}
                            checked={selectedCollectionIds.includes(col.id)}
                            onCheckedChange={(checked) => {
                              if (checked) {
                                setSelectedCollectionIds([...selectedCollectionIds, col.id]);
                              } else {
                                setSelectedCollectionIds(selectedCollectionIds.filter(id => id !== col.id));
                              }
                            }}
                            data-testid={`checkbox-collection-${col.id}`}
                          />
                          <label htmlFor={`col-${col.id}`} className="text-sm cursor-pointer">
                            {col.name}
                            <span className="text-xs text-muted-foreground ml-1">
                              ({col.collectionType === "STATE_DATA_SHEETS" ? "State" : "Business"})
                            </span>
                          </label>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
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
        )}
      </div>

      {tablesLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2].map((i) => <Skeleton key={i} className="h-36" />)}
        </div>
      ) : filteredTables.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTables.map((table) => (
            <Link key={table.id} href={`/sections/${sectionId}/tables/${table.id}`}>
              <Card className="cursor-pointer hover-elevate h-full" data-testid={`card-table-${table.id}`}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Table2 className="w-4 h-4 text-primary" />
                    {table.name}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-1.5 flex-wrap mb-2">
                    {table.sheetCategory && (
                      <Badge variant="secondary" className="text-[10px]">
                        {table.sheetCategory === "STATE_SHEET" ? "State" : "Business"}
                      </Badge>
                    )}
                    {table.state && (
                      <Badge variant="outline" className="text-[10px]">{table.state}</Badge>
                    )}
                    {table.businessType && (
                      <Badge variant="outline" className="text-[10px]">{table.businessType}</Badge>
                    )}
                    <Badge variant="secondary" className="text-[10px]">{table.duplicateMode}</Badge>
                  </div>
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
              Create a table to start managing data in this section.
            </p>
            {(canDo("DATA_SHEETS", "create_sheets") || canDo("DATA_SHEETS", "upload_sheets")) && (
              <Button onClick={() => setShowNewTable(true)}>
                <Plus className="w-4 h-4 mr-2" />
                Create Table
              </Button>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
