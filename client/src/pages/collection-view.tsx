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
  Plus, Table2, ArrowLeft, Search, FolderOpen, Trash2
} from "lucide-react";
import type { Collection, Table as TableType, Section } from "@shared/schema";
import { PageError } from "@/components/page-error";

export default function CollectionView() {
  const [, params] = useRoute("/collections/:id");
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();
  const collectionId = Number(params?.id);

  const [searchFilter, setSearchFilter] = useState("");
  const [showAddSheet, setShowAddSheet] = useState(false);
  const [selectedTableId, setSelectedTableId] = useState<string>("");

  const { data: collection, isLoading: collectionLoading, isError: collectionError, error: collectionErr, refetch: refetchCollection } = useQuery<Collection>({
    queryKey: ["/api/collections", collectionId],
    enabled: !!collectionId,
  });

  const { data: sheets, isLoading: sheetsLoading, isError: sheetsError, error: sheetsErr, refetch: refetchSheets } = useQuery<TableType[]>({
    queryKey: ["/api/collections", collectionId, "sheets"],
    enabled: !!collectionId,
  });

  const { data: allDataTables } = useQuery<TableType[]>({
    queryKey: ["/api/data-sheets/tables"],
  });

  const { data: sections } = useQuery<Section[]>({
    queryKey: ["/api/sections"],
  });

  const addSheetMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/collections/${collectionId}/sheets`, {
        tableId: Number(selectedTableId),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/collections", collectionId, "sheets"] });
      setSelectedTableId("");
      setShowAddSheet(false);
      toast({ title: "Sheet added to collection" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const removeSheetMutation = useMutation({
    mutationFn: async (tableId: number) => {
      await apiRequest("DELETE", `/api/collections/${collectionId}/sheets/${tableId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/collections", collectionId, "sheets"] });
      toast({ title: "Sheet removed from collection" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const anyIsError = collectionError || sheetsError;
  const anyError = collectionErr || sheetsErr;

  if (anyIsError) {
    return <PageError message={anyError?.message} onRetry={() => { refetchCollection(); refetchSheets(); }} />;
  }

  if (collectionLoading) {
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

  if (!collection) {
    return (
      <div className="p-3 sm:p-4 md:p-6 max-w-7xl mx-auto text-center py-20">
        <h2 className="text-xl font-semibold mb-2">Collection not found</h2>
        <Link href="/"><Button variant="secondary">Back to Dashboard</Button></Link>
      </div>
    );
  }

  const sheetIds = new Set(sheets?.map(s => s.id) || []);
  const availableTables = allDataTables?.filter(t => !sheetIds.has(t.id)) || [];

  const filteredSheets = sheets?.filter(t => {
    if (!searchFilter) return true;
    const q = searchFilter.toLowerCase();
    return (
      t.name.toLowerCase().includes(q) ||
      (t.state && t.state.toLowerCase().includes(q)) ||
      (t.businessType && t.businessType.toLowerCase().includes(q))
    );
  }) || [];

  const getSectionForTable = (table: TableType) => {
    return sections?.find(s => s.id === table.sectionId);
  };

  const typeLabel = collection.collectionType === "STATE_DATA_SHEETS" ? "State Data Sheets" : "Business Data Sheets";

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/")} data-testid="button-back-dashboard">
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <FolderOpen className="w-5 h-5 text-primary" />
              {collection.name}
            </h1>
            <div className="flex items-center gap-2 mt-1">
              <Badge variant="secondary" className="text-xs">{typeLabel}</Badge>
              <span className="text-sm text-muted-foreground">
                {sheets?.length || 0} sheet{sheets?.length !== 1 ? "s" : ""}
              </span>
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
              placeholder="Search sheets..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              data-testid="input-search-collection-sheets"
            />
          </div>
        </div>
        {user?.role === "admin" && (
          <Dialog open={showAddSheet} onOpenChange={setShowAddSheet}>
            <DialogTrigger asChild>
              <Button data-testid="button-add-sheet-to-collection">
                <Plus className="w-4 h-4 mr-2" />
                Add Sheet
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add Sheet to Collection</DialogTitle>
              </DialogHeader>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addSheetMutation.mutate();
                }}
                className="space-y-4"
              >
                <div className="space-y-2">
                  <Label>Select Sheet</Label>
                  <Select value={selectedTableId} onValueChange={setSelectedTableId}>
                    <SelectTrigger data-testid="select-sheet-to-add">
                      <SelectValue placeholder="Choose a data sheet..." />
                    </SelectTrigger>
                    <SelectContent>
                      {availableTables.map((t) => (
                        <SelectItem key={t.id} value={String(t.id)}>
                          {t.name}
                          {t.state ? ` (${t.state})` : ""}
                          {t.businessType ? ` - ${t.businessType}` : ""}
                        </SelectItem>
                      ))}
                      {availableTables.length === 0 && (
                        <SelectItem value="__none" disabled>No available sheets</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  type="submit"
                  disabled={addSheetMutation.isPending || !selectedTableId || selectedTableId === "__none"}
                  data-testid="button-confirm-add-sheet"
                >
                  {addSheetMutation.isPending ? "Adding..." : "Add Sheet"}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {sheetsLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2].map((i) => <Skeleton key={i} className="h-36" />)}
        </div>
      ) : filteredSheets.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredSheets.map((table) => {
            const section = getSectionForTable(table);
            return (
              <Card key={table.id} className="hover-elevate h-full relative group" data-testid={`card-collection-sheet-${table.id}`}>
                <Link href={`/sections/${table.sectionId}/tables/${table.id}`}>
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
                    </div>
                    {section && (
                      <p className="text-xs text-muted-foreground">
                        Section: {section.name}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground mt-1">
                      {(table.columns as string[])?.length || 0} columns
                    </p>
                  </CardContent>
                </Link>
                {user?.role === "admin" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity h-7 w-7"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      removeSheetMutation.mutate(table.id);
                    }}
                    data-testid={`button-remove-sheet-${table.id}`}
                  >
                    <Trash2 className="w-3.5 h-3.5 text-destructive" />
                  </Button>
                )}
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <CardContent className="p-12 text-center">
            <FolderOpen className="w-12 h-12 mx-auto text-muted-foreground/40 mb-4" />
            <h3 className="text-lg font-medium mb-1">No sheets in this collection</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Add existing data sheets to organize them in this collection.
            </p>
            {user?.role === "admin" && (
              <Button onClick={() => setShowAddSheet(true)} data-testid="button-add-first-sheet">
                <Plus className="w-4 h-4 mr-2" />
                Add Sheet
              </Button>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
