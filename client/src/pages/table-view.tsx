import { useState, useCallback, useRef, useEffect } from "react";
import { useRoute, useLocation, Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft, Upload, Download, CheckCircle2, AlertTriangle,
  Search, ChevronLeft, ChevronRight, RefreshCw, X, Info, Loader2, Shield, Plus, Trash2,
  StickyNote, Send, Clock
} from "lucide-react";
import type { Table as TableType, Row, ScreeningRule, RowNote } from "@shared/schema";
import { PageError } from "@/components/page-error";

type RowNoteWithAuthor = RowNote & { authorName: string };

type RowsResponse = {
  rows: Row[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

type ImportResult = {
  totalRows: number;
  cleanCount: number;
  flaggedCount: number;
  duplicateCount: number;
};

export default function TableView() {
  const [, params] = useRoute("/sections/:sectionId/tables/:tableId");
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();

  const sectionId = Number(params?.sectionId);
  const tableId = Number(params?.tableId);

  const [statusFilter, setStatusFilter] = useState<"all" | "clean" | "flagged">("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(50);
  const [showUpload, setShowUpload] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showRequestDeletion, setShowRequestDeletion] = useState(false);
  const [deletionReason, setDeletionReason] = useState("");
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  const { data: table, isLoading: tableLoading, isError: tableError, error: tableErr, refetch: refetchTable } = useQuery<TableType>({
    queryKey: ["/api/tables", tableId],
    enabled: !!tableId,
  });

  const { data: accessLevel } = useQuery<{ level: string }>({
    queryKey: ["/api/tables", tableId, "access-level"],
    enabled: !!tableId,
  });

  const { data: noteCounts } = useQuery<Record<string, number>>({
    queryKey: ["/api/tables", tableId, "note-counts"],
    enabled: !!tableId,
  });

  const { data: deletionStatus } = useQuery<{ hasPendingRequest: boolean }>({
    queryKey: ["/api/tables", tableId, "deletion-status"],
    enabled: !!tableId && user?.role !== "admin",
  });

  const requestDeletionMutation = useMutation({
    mutationFn: async (reason: string) => {
      await apiRequest("POST", `/api/tables/${tableId}/request-deletion`, { reason: reason || undefined });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tables", tableId, "deletion-status"] });
      toast({ title: "Deletion request submitted", description: "An admin will review your request." });
      setShowRequestDeletion(false);
      setDeletionReason("");
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const { data: rowsData, isLoading: rowsLoading } = useQuery<RowsResponse>({
    queryKey: ["/api/tables", tableId, "rows", { page, pageSize, status: statusFilter, search: searchTerm }],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        status: statusFilter,
        search: searchTerm,
      });
      const res = await fetch(`/api/tables/${tableId}/rows?${params}`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    enabled: !!tableId,
  });

  const deleteTableMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", `/api/tables/${tableId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/data-sheets/tables"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sections", sectionId, "tables"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      toast({ title: "Sheet deleted" });
      navigate(`/`);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const columns = (table?.columns as string[]) || [];
  const rows = rowsData?.rows || [];
  const totalPages = rowsData?.totalPages || 1;

  if (tableError) {
    return <PageError message={tableErr?.message} onRetry={refetchTable} />;
  }

  if (tableLoading) {
    return (
      <div className="p-3 sm:p-4 md:p-6 space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-[500px] w-full" />
      </div>
    );
  }

  if (!table) {
    return (
      <div className="p-3 sm:p-4 md:p-6 text-center py-20">
        <h2 className="text-xl font-semibold mb-2">Table not found</h2>
        <Button variant="secondary" onClick={() => navigate(`/sections/${sectionId}`)}>Back to Section</Button>
      </div>
    );
  }

  const cleanCount = statusFilter === "all"
    ? rows.filter((r) => r.status === "clean").length
    : statusFilter === "clean" ? rows.length : 0;
  const flaggedCount = statusFilter === "all"
    ? rows.filter((r) => r.status === "flagged").length
    : statusFilter === "flagged" ? rows.length : 0;

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between gap-4 p-4 border-b flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <Button variant="ghost" size="icon" onClick={() => navigate(`/sections/${sectionId}`)} data-testid="button-back-section">
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold truncate" data-testid="text-table-name">{table.name}</h1>
            <p className="text-xs text-muted-foreground">
              {rowsData?.total ?? 0} rows total
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {user?.role === "admin" && (
            <Button variant="secondary" onClick={() => setShowRules(true)} data-testid="button-manage-rules">
              <Shield className="w-4 h-4 mr-2" />
              Rules
            </Button>
          )}
          <Button variant="secondary" onClick={() => setShowUpload(true)} data-testid="button-upload-csv">
            <Upload className="w-4 h-4 mr-2" />
            Upload CSV
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              window.open(`/api/tables/${tableId}/export?status=${statusFilter}`, "_blank");
            }}
            data-testid="button-export"
          >
            <Download className="w-4 h-4 mr-2" />
            Export
          </Button>
          {user?.role === "admin" ? (
            <Button
              variant="destructive"
              onClick={() => setShowDeleteConfirm(true)}
              data-testid="button-delete-table"
            >
              <Trash2 className="w-4 h-4 mr-2" />
              Delete
            </Button>
          ) : accessLevel?.level === "EDIT" && (
            deletionStatus?.hasPendingRequest ? (
              <Button variant="secondary" disabled data-testid="button-deletion-pending">
                <Clock className="w-4 h-4 mr-2" />
                Deletion Requested
              </Button>
            ) : (
              <Button
                variant="destructive"
                onClick={() => setShowRequestDeletion(true)}
                data-testid="button-request-deletion"
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Request Deletion
              </Button>
            )
          )}
        </div>
      </div>

      {importResult && (
        <div className="mx-4 mt-4">
          <Card className="bg-primary/5 border-primary/20">
            <CardContent className="p-4">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-6">
                  <div className="text-center">
                    <p className="text-2xl font-bold">{importResult.totalRows}</p>
                    <p className="text-xs text-muted-foreground">Total</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-chart-2">{importResult.cleanCount}</p>
                    <p className="text-xs text-muted-foreground">Clean</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-chart-4">{importResult.flaggedCount}</p>
                    <p className="text-xs text-muted-foreground">Flagged</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-chart-5">{importResult.duplicateCount}</p>
                    <p className="text-xs text-muted-foreground">Duplicates</p>
                  </div>
                </div>
                <Button variant="ghost" size="icon" onClick={() => setImportResult(null)}>
                  <X className="w-4 h-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="flex items-center gap-3 p-4 border-b flex-wrap">
        <Tabs value={statusFilter} onValueChange={(v) => { setStatusFilter(v as any); setPage(1); }}>
          <TabsList>
            <TabsTrigger value="all" data-testid="tab-all">All</TabsTrigger>
            <TabsTrigger value="clean" data-testid="tab-clean">
              <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
              Clean
            </TabsTrigger>
            <TabsTrigger value="flagged" data-testid="tab-flagged">
              <AlertTriangle className="w-3.5 h-3.5 mr-1" />
              Flagged
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex-1 max-w-sm">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search rows..."
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
              data-testid="input-search-rows"
            />
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-hidden">
        <SpreadsheetGrid
          columns={columns}
          rows={rows}
          tableId={tableId}
          isLoading={rowsLoading}
          statusFilter={statusFilter}
          canEdit={accessLevel?.level === "EDIT"}
          noteCounts={noteCounts || {}}
        />
      </div>

      <div className="flex items-center justify-between gap-4 px-4 py-3 border-t flex-wrap">
        <p className="text-sm text-muted-foreground">
          Page {page} of {totalPages} ({rowsData?.total ?? 0} rows)
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
            data-testid="button-prev-page"
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage(page + 1)}
            data-testid="button-next-page"
          >
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <Dialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Sheet</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete <strong>{table.name}</strong>? This will permanently remove all rows, rules, and data in this sheet. This action cannot be undone.
          </p>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="secondary" onClick={() => setShowDeleteConfirm(false)} data-testid="button-cancel-delete">
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteTableMutation.mutate()}
              disabled={deleteTableMutation.isPending}
              data-testid="button-confirm-delete"
            >
              {deleteTableMutation.isPending ? "Deleting..." : "Delete Sheet"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showRequestDeletion} onOpenChange={(v) => { if (!v) { setShowRequestDeletion(false); setDeletionReason(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Request Sheet Deletion</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Submit a request to delete <strong>{table.name}</strong>. An admin will review and approve or deny your request.
          </p>
          <div className="space-y-2 mt-2">
            <Label className="text-sm">Reason (optional)</Label>
            <textarea
              className="w-full min-h-[80px] px-3 py-2 text-sm bg-background border rounded-md outline-none resize-none focus:ring-2 focus:ring-primary/30"
              placeholder="Why should this sheet be deleted?"
              value={deletionReason}
              onChange={(e) => setDeletionReason(e.target.value)}
              data-testid="input-deletion-reason"
            />
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="secondary" onClick={() => { setShowRequestDeletion(false); setDeletionReason(""); }} data-testid="button-cancel-request-deletion">
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => requestDeletionMutation.mutate(deletionReason)}
              disabled={requestDeletionMutation.isPending}
              data-testid="button-submit-deletion-request"
            >
              {requestDeletionMutation.isPending ? "Submitting..." : "Submit Request"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <RulesDialog
        open={showRules}
        onClose={() => setShowRules(false)}
        tableId={tableId}
      />

      <CSVUploadDialog
        open={showUpload}
        onClose={() => setShowUpload(false)}
        tableId={tableId}
        sectionId={sectionId}
        columns={columns}
        onImportComplete={(result) => {
          setImportResult(result);
          setShowUpload(false);
          queryClient.invalidateQueries({ queryKey: ["/api/tables", tableId, "rows"] });
          queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
        }}
      />
    </div>
  );
}

function SpreadsheetGrid({
  columns,
  rows,
  tableId,
  isLoading,
  statusFilter,
  canEdit,
  noteCounts,
}: {
  columns: string[];
  rows: Row[];
  tableId: number;
  isLoading: boolean;
  statusFilter: string;
  canEdit: boolean;
  noteCounts: Record<string, number>;
}) {
  const { toast } = useToast();
  const [editingCell, setEditingCell] = useState<{ rowId: number; col: string } | null>(null);
  const [editValue, setEditValue] = useState("");
  const [notesRowId, setNotesRowId] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const topScrollRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const tableContentRef = useRef<HTMLTableElement>(null);
  const syncing = useRef(false);

  useEffect(() => {
    if (editingCell && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingCell]);

  useEffect(() => {
    const top = topScrollRef.current;
    const main = tableScrollRef.current;
    if (!top || !main) return;

    let ticking = false;

    const onTopScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        if (main.scrollLeft !== top.scrollLeft) {
          main.scrollLeft = top.scrollLeft;
        }
        ticking = false;
      });
    };
    const onMainScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        if (top.scrollLeft !== main.scrollLeft) {
          top.scrollLeft = main.scrollLeft;
        }
        ticking = false;
      });
    };

    top.addEventListener("scroll", onTopScroll);
    main.addEventListener("scroll", onMainScroll);
    return () => {
      top.removeEventListener("scroll", onTopScroll);
      main.removeEventListener("scroll", onMainScroll);
    };
  }, []);

  const [topScrollWidth, setTopScrollWidth] = useState(0);
  useEffect(() => {
    const top = topScrollRef.current;
    const main = tableScrollRef.current;
    const table = tableContentRef.current;
    if (!table || !main || !top) return;
    const sync = () => {
      const w = table.scrollWidth;
      setTopScrollWidth(w);
      top.scrollLeft = main.scrollLeft;
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(table);
    return () => observer.disconnect();
  }, [rows.length, columns.length]);

  const isEmailField = (col: string) => /email/i.test(col);
  const validateEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

  const updateCellMutation = useMutation({
    mutationFn: async ({ rowId, field, value }: { rowId: number; field: string; value: string }) => {
      await apiRequest("PATCH", `/api/rows/${rowId}`, { field, value });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tables", tableId, "rows"] });
    },
    onError: (err: any) => {
      toast({ title: "Error saving", description: err.message, variant: "destructive" });
    },
  });

  const recheckMutation = useMutation({
    mutationFn: async (rowId: number) => {
      await apiRequest("POST", `/api/rows/${rowId}/recheck`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tables", tableId, "rows"] });
      toast({ title: "Row re-checked" });
    },
  });

  const startEditing = (rowId: number, col: string, currentValue: string) => {
    if (!canEdit) return;
    setEditingCell({ rowId, col });
    setEditValue(currentValue || "");
  };

  const commitEdit = () => {
    if (editingCell) {
      const row = rows.find((r) => r.id === editingCell.rowId);
      const currentValue = (row?.data as Record<string, string>)?.[editingCell.col] || "";
      if (editValue !== currentValue) {
        if (isEmailField(editingCell.col) && editValue && !validateEmail(editValue)) {
          toast({ title: "Invalid email", description: "Please enter a valid email address", variant: "destructive" });
          return;
        }
        updateCellMutation.mutate({
          rowId: editingCell.rowId,
          field: editingCell.col,
          value: editValue,
        });
      }
      setEditingCell(null);
    }
  };

  const cancelEdit = () => {
    setEditingCell(null);
  };

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="p-12 text-center">
        <p className="text-muted-foreground">No rows to display. Upload a CSV to get started.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div
        ref={topScrollRef}
        className="overflow-x-auto overflow-y-hidden border-b shrink-0"
        data-testid="top-scrollbar"
      >
        <div style={{ width: topScrollWidth, height: 12 }} />
      </div>

      <div ref={tableScrollRef} className="overflow-auto flex-1">
        <table ref={tableContentRef} className="w-full text-sm border-collapse min-w-[800px]">
          <thead className="sticky top-0 z-10 bg-muted/80 backdrop-blur-sm">
            <tr>
              <th className="px-3 py-2.5 text-left text-xs font-medium text-muted-foreground border-b w-10">#</th>
              <th className="px-3 py-2.5 text-left text-xs font-medium text-muted-foreground border-b w-20">Status</th>
              {columns.map((col) => (
                <th
                  key={col}
                  className="px-3 py-2.5 text-left text-xs font-medium text-muted-foreground border-b whitespace-nowrap"
                >
                  {col.replace(/_/g, " ")}
                </th>
              ))}
              <th className="px-3 py-2.5 text-center text-xs font-medium text-muted-foreground border-b w-10">
                <StickyNote className="w-3.5 h-3.5 mx-auto" />
              </th>
              <th className="px-3 py-2.5 text-left text-xs font-medium text-muted-foreground border-b w-20">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => {
              const data = (row.data as Record<string, string>) || {};
              const flags = (row.flagReasons as string[]) || [];
              const isFlagged = row.status === "flagged";
              const noteCount = noteCounts[String(row.id)] || 0;

              return (
                <tr
                  key={row.id}
                  className={`border-b transition-colors ${
                    isFlagged ? "bg-destructive/3" : ""
                  } hover:bg-muted/30`}
                  data-testid={`row-${row.id}`}
                >
                  <td className="px-3 py-1.5 text-xs text-muted-foreground tabular-nums">{row.id}</td>
                  <td className="px-3 py-1.5">
                    {isFlagged ? (
                      <Tooltip>
                        <TooltipTrigger>
                          <Badge variant="destructive" className="text-[10px] gap-1 cursor-help">
                            <AlertTriangle className="w-3 h-3" />
                            Flagged
                          </Badge>
                        </TooltipTrigger>
                        <TooltipContent side="right" className="max-w-xs">
                          <div className="space-y-1">
                            {flags.map((f, i) => (
                              <p key={i} className="text-xs">{f}</p>
                            ))}
                            {row.duplicateType && (
                              <p className="text-xs font-medium">
                                {row.duplicateType} — matches row #{row.matchedRowId}
                              </p>
                            )}
                          </div>
                        </TooltipContent>
                      </Tooltip>
                    ) : (
                      <Badge variant="secondary" className="text-[10px] gap-1 bg-chart-2/10 text-chart-2">
                        <CheckCircle2 className="w-3 h-3" />
                        Clean
                      </Badge>
                    )}
                  </td>
                  {columns.map((col) => {
                    const isEditing = editingCell?.rowId === row.id && editingCell?.col === col;
                    const cellValue = data[col] || "";

                    return (
                      <td
                        key={col}
                        className="px-1 py-0.5 border-b"
                        onDoubleClick={() => startEditing(row.id, col, cellValue)}
                      >
                        {isEditing ? (
                          <input
                            ref={inputRef}
                            className="w-full px-2 py-1 text-sm bg-background border rounded outline-none ring-2 ring-primary/30"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={commitEdit}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commitEdit();
                              if (e.key === "Escape") cancelEdit();
                            }}
                            data-testid={`input-cell-${row.id}-${col}`}
                          />
                        ) : (
                          <div
                            className={`px-2 py-1 min-h-[28px] truncate max-w-[180px] text-sm rounded-sm transition-colors ${
                              canEdit
                                ? "cursor-text hover:bg-muted/40"
                                : "cursor-default"
                            }`}
                            title={canEdit ? (cellValue || "Double-click to edit") : cellValue}
                            data-testid={`cell-${row.id}-${col}`}
                          >
                            {cellValue || <span className="text-muted-foreground/40">—</span>}
                          </div>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-1 py-1.5 text-center">
                    <button
                      className="relative inline-flex items-center justify-center w-7 h-7 rounded-md hover:bg-muted/60 transition-colors"
                      onClick={() => setNotesRowId(row.id)}
                      title="View notes"
                      data-testid={`button-notes-${row.id}`}
                    >
                      <StickyNote className="w-3.5 h-3.5 text-muted-foreground" />
                      {noteCount > 0 && (
                        <span className="absolute -top-1 -right-1 flex items-center justify-center w-4 h-4 text-[9px] font-bold rounded-full bg-primary text-primary-foreground">
                          {noteCount > 9 ? "9+" : noteCount}
                        </span>
                      )}
                    </button>
                  </td>
                  <td className="px-3 py-1.5">
                    {isFlagged && canEdit && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => recheckMutation.mutate(row.id)}
                        disabled={recheckMutation.isPending}
                        data-testid={`button-recheck-${row.id}`}
                      >
                        <RefreshCw className="w-3 h-3 mr-1" />
                        Re-check
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {notesRowId && (
        <RowNotesPanel
          rowId={notesRowId}
          tableId={tableId}
          canEdit={canEdit}
          onClose={() => setNotesRowId(null)}
        />
      )}
    </div>
  );
}

function RowNotesPanel({
  rowId,
  tableId,
  canEdit,
  onClose,
}: {
  rowId: number;
  tableId: number;
  canEdit: boolean;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const { user } = useAuth();
  const [newNote, setNewNote] = useState("");

  const { data: notes, isLoading } = useQuery<RowNoteWithAuthor[]>({
    queryKey: ["/api/rows", rowId, "notes"],
  });

  const addNoteMutation = useMutation({
    mutationFn: async (noteText: string) => {
      await apiRequest("POST", `/api/rows/${rowId}/notes`, { noteText });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/rows", rowId, "notes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/tables", tableId, "note-counts"] });
      setNewNote("");
      toast({ title: "Note added" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteNoteMutation = useMutation({
    mutationFn: async (noteId: number) => {
      await apiRequest("DELETE", `/api/row-notes/${noteId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/rows", rowId, "notes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/tables", tableId, "note-counts"] });
      toast({ title: "Note deleted" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const formatTime = (d: string | Date) => {
    const date = new Date(d);
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" }) +
      " " + date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <StickyNote className="w-5 h-5" />
            Notes for Row #{rowId}
          </DialogTitle>
        </DialogHeader>

        {canEdit && (
          <div className="flex gap-2">
            <textarea
              className="flex-1 min-h-[60px] px-3 py-2 text-sm bg-background border rounded-md outline-none resize-none focus:ring-2 focus:ring-primary/30"
              placeholder="Add a note..."
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && newNote.trim()) {
                  addNoteMutation.mutate(newNote.trim());
                }
              }}
              data-testid="input-new-note"
            />
            <Button
              size="icon"
              className="shrink-0 self-end"
              disabled={!newNote.trim() || addNoteMutation.isPending}
              onClick={() => newNote.trim() && addNoteMutation.mutate(newNote.trim())}
              data-testid="button-add-note"
            >
              {addNoteMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </Button>
          </div>
        )}

        <div className="flex-1 overflow-auto space-y-3 pt-2">
          {isLoading ? (
            <div className="py-6 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : notes && notes.length > 0 ? (
            notes.map((note) => (
              <div key={note.id} className="p-3 rounded-md border bg-muted/30 space-y-1.5" data-testid={`note-${note.id}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{note.authorName}</span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatTime(note.createdAt)}
                    </span>
                  </div>
                  {(user?.role === "admin" || note.authorUserId === user?.id) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 w-6 p-0 text-destructive/60 hover:text-destructive"
                      onClick={() => deleteNoteMutation.mutate(note.id)}
                      data-testid={`button-delete-note-${note.id}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  )}
                </div>
                <p className="text-sm whitespace-pre-wrap">{note.noteText}</p>
              </div>
            ))
          ) : (
            <div className="py-8 text-center">
              <StickyNote className="w-8 h-8 mx-auto text-muted-foreground/40 mb-2" />
              <p className="text-sm text-muted-foreground">No notes yet</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RulesDialog({ open, onClose, tableId }: { open: boolean; onClose: () => void; tableId: number }) {
  const { toast } = useToast();
  const [showAdd, setShowAdd] = useState(false);
  const [fieldName, setFieldName] = useState("state");
  const [ruleType, setRuleType] = useState("equals");
  const [ruleValue, setRuleValue] = useState("");
  const [message, setMessage] = useState("");

  const { data: rules } = useQuery<ScreeningRule[]>({
    queryKey: ["/api/tables", tableId, "rules"],
    enabled: open,
  });

  const addRuleMutation = useMutation({
    mutationFn: async () => {
      const payload: any = {
        fieldName,
        ruleType,
        ruleValue: ruleType === "in_list" ? undefined : ruleValue,
        ruleValues: ruleType === "in_list" ? ruleValue.split(",").map((v: string) => v.trim()) : undefined,
        message: message || `${fieldName} failed ${ruleType} check`,
      };
      await apiRequest("POST", `/api/tables/${tableId}/rules`, payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tables", tableId, "rules"] });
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
      await apiRequest("DELETE", `/api/tables/${tableId}/rules/${ruleId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tables", tableId, "rules"] });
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
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shield className="w-5 h-5" />
            Screening Rules
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground">Rules are checked against every imported and edited row.</p>
            <Button size="sm" onClick={() => setShowAdd(!showAdd)} data-testid="button-add-rule">
              <Plus className="w-4 h-4 mr-1" />
              Add Rule
            </Button>
          </div>

          {showAdd && (
            <Card>
              <CardContent className="p-4">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    addRuleMutation.mutate();
                  }}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Field</Label>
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
                    <div className="space-y-1.5">
                      <Label className="text-xs">Rule Type</Label>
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
                  </div>
                  {ruleType !== "not_empty" && (
                    <div className="space-y-1.5">
                      <Label className="text-xs">Value(s)</Label>
                      <Input
                        data-testid="input-rule-value"
                        value={ruleValue}
                        onChange={(e) => setRuleValue(e.target.value)}
                        placeholder={ruleType === "in_list" ? "NJ, NY, PA" : ruleType === "regex_match" ? "^\\d{5}$" : "value"}
                        required
                      />
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <Label className="text-xs">Flag Message</Label>
                    <Input
                      data-testid="input-rule-message"
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="e.g., State must be NJ"
                    />
                  </div>
                  <Button type="submit" size="sm" disabled={addRuleMutation.isPending} data-testid="button-save-rule">
                    {addRuleMutation.isPending ? "Saving..." : "Save Rule"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {rules && rules.length > 0 ? (
            <div className="space-y-2">
              {rules.map((rule) => (
                <div key={rule.id} className="flex items-center justify-between gap-3 p-3 rounded-md border bg-muted/30">
                  <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    <Badge variant="secondary" className="text-[10px]">{rule.fieldName}</Badge>
                    <span className="text-xs font-medium">{rule.ruleType}</span>
                    {rule.ruleValue && (
                      <span className="text-xs text-muted-foreground truncate max-w-[150px]">= {rule.ruleValue}</span>
                    )}
                    {rule.ruleValues && (
                      <span className="text-xs text-muted-foreground truncate max-w-[150px]">
                        in [{(rule.ruleValues as string[]).join(", ")}]
                      </span>
                    )}
                    <span className="text-xs text-muted-foreground">— {rule.message}</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive shrink-0 h-7 text-xs"
                    onClick={() => deleteRuleMutation.mutate(rule.id)}
                    data-testid={`button-delete-rule-${rule.id}`}
                  >
                    Delete
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-6 text-sm text-muted-foreground">
              <Shield className="w-8 h-8 mx-auto text-muted-foreground/40 mb-2" />
              No rules configured yet.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CSVUploadDialog({
  open,
  onClose,
  tableId,
  sectionId,
  columns,
  onImportComplete,
}: {
  open: boolean;
  onClose: () => void;
  tableId: number;
  sectionId: number;
  columns: string[];
  onImportComplete: (result: ImportResult) => void;
}) {
  const { toast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [step, setStep] = useState<"upload" | "map" | "importing">("upload");
  const [importing, setImporting] = useState(false);

  const { data: savedMapping } = useQuery<{ mapping: Record<string, string> } | null>({
    queryKey: ["/api/tables", tableId, "mapping"],
    enabled: open,
  });

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);

    const text = await f.text();
    const firstLine = text.split("\n")[0];
    const headers = firstLine.split(",").map((h) => h.trim().replace(/"/g, ""));
    setCsvHeaders(headers);

    if (savedMapping?.mapping) {
      setMapping(savedMapping.mapping);
      setStep("map");
    } else {
      const autoMap: Record<string, string> = {};
      headers.forEach((h) => {
        const normalized = h.toLowerCase().replace(/\s+/g, "_");
        if (columns.includes(normalized)) {
          autoMap[h] = normalized;
        }
      });
      setMapping(autoMap);
      setStep("map");
    }
  };

  const handleImport = async () => {
    if (!file) return;
    setImporting(true);
    setStep("importing");

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mapping", JSON.stringify(mapping));

      const res = await fetch(`/api/tables/${tableId}/import`, {
        method: "POST",
        body: formData,
        credentials: "include",
      });

      if (!res.ok) {
        const err = await res.text();
        throw new Error(err);
      }

      const result = await res.json();
      onImportComplete(result);
      toast({ title: `Imported ${result.totalRows} rows` });
      setFile(null);
      setCsvHeaders([]);
      setMapping({});
      setStep("upload");
    } catch (err: any) {
      toast({ title: "Import failed", description: err.message, variant: "destructive" });
      setStep("map");
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) { onClose(); setStep("upload"); } }}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-auto">
        <DialogHeader>
          <DialogTitle>
            {step === "upload" && "Upload CSV"}
            {step === "map" && "Map Columns"}
            {step === "importing" && "Importing..."}
          </DialogTitle>
        </DialogHeader>

        {step === "upload" && (
          <div className="space-y-4">
            <div className="border-2 border-dashed rounded-md p-8 text-center">
              <Upload className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
              <p className="text-sm text-muted-foreground mb-3">
                Select a CSV file to upload
              </p>
              <input
                type="file"
                accept=".csv"
                onChange={handleFileSelect}
                className="hidden"
                id="csv-upload"
                data-testid="input-csv-file"
              />
              <label htmlFor="csv-upload">
                <Button variant="secondary" asChild>
                  <span>Choose File</span>
                </Button>
              </label>
            </div>
          </div>
        )}

        {step === "map" && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Map your CSV columns to the table columns. Unmapped columns will be ignored.
            </p>
            <div className="space-y-3 max-h-[400px] overflow-auto">
              {csvHeaders.map((header) => (
                <div key={header} className="flex items-center gap-3">
                  <div className="flex-1 text-sm font-medium truncate bg-muted px-3 py-2 rounded-md">
                    {header}
                  </div>
                  <span className="text-muted-foreground text-sm">→</span>
                  <div className="flex-1">
                    <Select
                      value={mapping[header] || "__skip__"}
                      onValueChange={(v) =>
                        setMapping((prev) => ({
                          ...prev,
                          [header]: v === "__skip__" ? "" : v,
                        }))
                      }
                    >
                      <SelectTrigger data-testid={`select-mapping-${header}`}>
                        <SelectValue placeholder="Skip" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__skip__">— Skip —</SelectItem>
                        {columns.map((col) => (
                          <SelectItem key={col} value={col}>
                            {col.replace(/_/g, " ")}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex gap-3 pt-2">
              <Button
                onClick={handleImport}
                disabled={importing}
                data-testid="button-start-import"
              >
                {importing ? "Importing..." : "Import"}
              </Button>
              <Button variant="secondary" onClick={() => { setStep("upload"); setFile(null); }}>
                Back
              </Button>
            </div>
          </div>
        )}

        {step === "importing" && (
          <div className="py-8 text-center">
            <Loader2 className="w-8 h-8 animate-spin mx-auto text-primary mb-4" />
            <p className="text-sm text-muted-foreground">
              Processing your CSV and running screening rules...
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
