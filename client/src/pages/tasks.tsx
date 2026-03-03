import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  ListTodo, Plus, Search, Calendar, User, Flag,
  CheckCircle, Clock, PlayCircle, Trash2, Pencil, ArrowLeft, Eye
} from "lucide-react";
import { PageError } from "@/components/page-error";
import type { Task } from "@shared/schema";

type EnrichedTask = Task & { createdByName: string; assignedToName: string };
type UserInfo = { id: number; username: string; name: string; role: string; firedAt?: string | null; teamType?: string };

const PRIORITY_CONFIG: Record<string, { label: string; className: string }> = {
  low: { label: "Low", className: "bg-muted text-muted-foreground" },
  medium: { label: "Medium", className: "bg-blue-500/15 text-blue-600 dark:text-blue-400" },
  high: { label: "High", className: "bg-orange-500/15 text-orange-600 dark:text-orange-400" },
  urgent: { label: "Urgent", className: "bg-red-500/15 text-red-600 dark:text-red-400" },
};

const STATUS_CONFIG: Record<string, { label: string; icon: typeof Clock }> = {
  pending: { label: "Pending", icon: Clock },
  in_progress: { label: "In Progress", icon: PlayCircle },
  completed: { label: "Completed", icon: CheckCircle },
};

export default function TasksPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [editingTask, setEditingTask] = useState<EnrichedTask | null>(null);
  const [viewingTask, setViewingTask] = useState<EnrichedTask | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [teamFilter, setTeamFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const { toast } = useToast();

  const { data: tasks, isLoading, isError, error, refetch } = useQuery<EnrichedTask[]>({
    queryKey: ["/api/tasks"],
  });

  const filteredTasks = useMemo(() => {
    if (!tasks) return [];
    return tasks.filter(t => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (teamFilter !== "all" && t.teamType !== teamFilter) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        if (!t.title.toLowerCase().includes(q) && !t.assignedToName.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [tasks, statusFilter, teamFilter, searchQuery]);

  const statusCounts = useMemo(() => {
    if (!tasks) return { pending: 0, in_progress: 0, completed: 0, total: 0 };
    return {
      pending: tasks.filter(t => t.status === "pending").length,
      in_progress: tasks.filter(t => t.status === "in_progress").length,
      completed: tasks.filter(t => t.status === "completed").length,
      total: tasks.length,
    };
  }, [tasks]);

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      await apiRequest("PATCH", `/api/tasks/${id}`, { status });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      queryClient.invalidateQueries({ queryKey: ["/api/tasks/my-pending"] });
      toast({ title: "Task updated" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/tasks/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      queryClient.invalidateQueries({ queryKey: ["/api/tasks/my-pending"] });
      toast({ title: "Task deleted" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  if (isLoading) {
    return (
      <div className="p-3 sm:p-4 md:p-6 max-w-6xl mx-auto space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (isError) {
    return <PageError message={error?.message} onRetry={refetch} />;
  }

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-tasks-title">
            <ListTodo className="w-6 h-6 text-primary" />
            Task Management
          </h1>
          <p className="text-muted-foreground mt-1">
            {isAdmin ? "Assign and manage tasks across your team" : "View and complete your assigned tasks"}
          </p>
        </div>
        {isAdmin && (
          <Button onClick={() => setShowCreateDialog(true)} data-testid="button-create-task">
            <Plus className="w-4 h-4 mr-2" />
            New Task
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-md bg-orange-500/10 flex items-center justify-center">
              <Clock className="w-5 h-5 text-orange-500" />
            </div>
            <div>
              <p className="text-2xl font-bold" data-testid="text-pending-count">{statusCounts.pending}</p>
              <p className="text-xs text-muted-foreground">Pending</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-md bg-blue-500/10 flex items-center justify-center">
              <PlayCircle className="w-5 h-5 text-blue-500" />
            </div>
            <div>
              <p className="text-2xl font-bold" data-testid="text-inprogress-count">{statusCounts.in_progress}</p>
              <p className="text-xs text-muted-foreground">In Progress</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-md bg-green-500/10 flex items-center justify-center">
              <CheckCircle className="w-5 h-5 text-green-500" />
            </div>
            <div>
              <p className="text-2xl font-bold" data-testid="text-completed-count">{statusCounts.completed}</p>
              <p className="text-xs text-muted-foreground">Completed</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            data-testid="input-search-tasks"
            placeholder="Search tasks..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[150px]" data-testid="select-status-filter">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="in_progress">In Progress</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
          </SelectContent>
        </Select>
        {isAdmin && (
          <Select value={teamFilter} onValueChange={setTeamFilter}>
            <SelectTrigger className="w-[150px]" data-testid="select-team-filter">
              <SelectValue placeholder="Team" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Teams</SelectItem>
              <SelectItem value="us">US Team</SelectItem>
              <SelectItem value="nigerian">Nigerian Team</SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>

      {filteredTasks.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center">
            <ListTodo className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground" data-testid="text-no-tasks">No tasks found</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredTasks.map(task => {
            const priorityConf = PRIORITY_CONFIG[task.priority] || PRIORITY_CONFIG.medium;
            const statusConf = STATUS_CONFIG[task.status] || STATUS_CONFIG.pending;
            const StatusIcon = statusConf.icon;
            const isMyTask = task.assignedToId === user?.id;

            return (
              <Card
                key={task.id}
                data-testid={`card-task-${task.id}`}
                className="cursor-pointer hover:border-primary/40 transition-colors"
                onClick={() => setViewingTask(task)}
              >
                <CardContent className="p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <StatusIcon className={`w-4 h-4 shrink-0 ${task.status === "completed" ? "text-green-500" : task.status === "in_progress" ? "text-blue-500" : "text-orange-500"}`} />
                        <h3 className="font-semibold truncate" data-testid={`text-task-title-${task.id}`}>{task.title}</h3>
                        <Badge className={priorityConf.className} data-testid={`badge-priority-${task.id}`}>
                          {priorityConf.label}
                        </Badge>
                        <Badge variant="outline" className="text-xs">
                          {task.teamType === "nigerian" ? "Nigerian" : "US"}
                        </Badge>
                      </div>
                      {task.description && (
                        <p className="text-sm text-muted-foreground line-clamp-1">{task.description}</p>
                      )}
                      <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
                        <span className="flex items-center gap-1">
                          <User className="w-3 h-3" />
                          <span data-testid={`text-assignee-${task.id}`}>{task.assignedToName}</span>
                        </span>
                        {task.dueDate && (
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            <span data-testid={`text-due-date-${task.id}`}>{task.dueDate}</span>
                          </span>
                        )}
                        <span className="flex items-center gap-1">
                          Created by {task.createdByName}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 flex-wrap" onClick={(e) => e.stopPropagation()}>
                      {isMyTask && task.status === "pending" && (
                        <Button
                          size="sm"
                          variant="outline"
                          data-testid={`button-start-task-${task.id}`}
                          onClick={() => updateStatusMutation.mutate({ id: task.id, status: "in_progress" })}
                          disabled={updateStatusMutation.isPending}
                        >
                          <PlayCircle className="w-3.5 h-3.5 mr-1" />
                          Start
                        </Button>
                      )}
                      {isMyTask && (task.status === "pending" || task.status === "in_progress") && (
                        <Button
                          size="sm"
                          data-testid={`button-complete-task-${task.id}`}
                          onClick={() => updateStatusMutation.mutate({ id: task.id, status: "completed" })}
                          disabled={updateStatusMutation.isPending}
                        >
                          <CheckCircle className="w-3.5 h-3.5 mr-1" />
                          Complete
                        </Button>
                      )}
                      {isAdmin && (
                        <>
                          <Button
                            size="icon"
                            variant="ghost"
                            data-testid={`button-edit-task-${task.id}`}
                            onClick={() => setEditingTask(task)}
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            data-testid={`button-delete-task-${task.id}`}
                            onClick={() => {
                              if (confirm("Delete this task?")) {
                                deleteMutation.mutate(task.id);
                              }
                            }}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </>
                      )}
                      <Eye className="w-4 h-4 text-muted-foreground" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <TaskFormDialog
        open={showCreateDialog}
        onOpenChange={setShowCreateDialog}
        mode="create"
      />

      {editingTask && (
        <TaskFormDialog
          open={true}
          onOpenChange={(open) => { if (!open) setEditingTask(null); }}
          mode="edit"
          task={editingTask}
        />
      )}

      {viewingTask && (
        <TaskDetailDialog
          task={viewingTask}
          onClose={() => setViewingTask(null)}
          onEdit={isAdmin ? (t) => { setViewingTask(null); setEditingTask(t); } : undefined}
          onDelete={isAdmin ? (id) => { setViewingTask(null); deleteMutation.mutate(id); } : undefined}
          onStatusChange={(viewingTask.status !== "completed" && viewingTask.assignedToId === user?.id)
            ? (id, status) => { updateStatusMutation.mutate({ id, status }); setViewingTask(null); }
            : undefined
          }
          currentUserId={user?.id}
        />
      )}
    </div>
  );
}

function TaskFormDialog({
  open,
  onOpenChange,
  mode,
  task,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  task?: EnrichedTask;
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState(task?.title || "");
  const [description, setDescription] = useState(task?.description || "");
  const [teamType, setTeamType] = useState(task?.teamType || "us");
  const [assignedToId, setAssignedToId] = useState<string>(task?.assignedToId?.toString() || "");
  const [priority, setPriority] = useState(task?.priority || "medium");
  const [dueDate, setDueDate] = useState(task?.dueDate || "");
  const [watcherIds, setWatcherIds] = useState<number[]>([]);
  const [watchersLoaded, setWatchersLoaded] = useState(false);

  const { data: allUsers } = useQuery<UserInfo[]>({
    queryKey: ["/api/tasks/assignable-users"],
  });

  const { data: existingWatchers } = useQuery<{ id: number; taskId: number; userId: number }[]>({
    queryKey: ["/api/tasks", task?.id, "watchers"],
    enabled: mode === "edit" && !!task?.id,
    queryFn: async () => {
      if (!task?.id) return [];
      const res = await fetch(`/api/tasks/${task.id}/watchers`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
  });

  if (existingWatchers && !watchersLoaded && mode === "edit") {
    setWatcherIds(existingWatchers.map(w => w.userId));
    setWatchersLoaded(true);
  }

  const filteredUsers = useMemo(() => {
    if (!allUsers) return [];
    return allUsers;
  }, [allUsers]);

  const teamFilteredUsers = useMemo(() => {
    if (!teamType) return filteredUsers;
    return filteredUsers.filter(u => u.teamType === teamType);
  }, [filteredUsers, teamType]);

  const createMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/tasks", {
        title,
        description: description || null,
        assignedToId: parseInt(assignedToId),
        teamType,
        priority,
        dueDate: dueDate || null,
        watcherIds: watcherIds,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      queryClient.invalidateQueries({ queryKey: ["/api/tasks/my-pending"] });
      onOpenChange(false);
      toast({ title: "Task created" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const editMutation = useMutation({
    mutationFn: async () => {
      if (!task) return;
      await apiRequest("PATCH", `/api/tasks/${task.id}`, {
        title,
        description: description || null,
        assignedToId: parseInt(assignedToId),
        teamType,
        priority,
        dueDate: dueDate || null,
      });
      await apiRequest("POST", `/api/tasks/${task.id}/watchers`, {
        userIds: watcherIds,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      queryClient.invalidateQueries({ queryKey: ["/api/tasks/my-pending"] });
      onOpenChange(false);
      toast({ title: "Task updated" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const toggleWatcher = (userId: number) => {
    setWatcherIds(prev =>
      prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]
    );
  };

  const isPending = createMutation.isPending || editMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle data-testid="text-task-form-title">
            {mode === "create" ? "Create New Task" : "Edit Task"}
          </DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (mode === "create") createMutation.mutate();
            else editMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label>Title</Label>
            <Input
              data-testid="input-task-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Task title"
              required
            />
          </div>

          <div className="space-y-2">
            <Label>Description</Label>
            <Textarea
              data-testid="input-task-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description..."
              className="resize-none"
              rows={3}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Team</Label>
              <Select value={teamType} onValueChange={(v) => { setTeamType(v); setAssignedToId(""); }}>
                <SelectTrigger data-testid="select-team-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="us">US Team</SelectItem>
                  <SelectItem value="nigerian">Nigerian Team</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Priority</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger data-testid="select-priority">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="urgent">Urgent</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Assignee</Label>
            <Select value={assignedToId} onValueChange={setAssignedToId}>
              <SelectTrigger data-testid="select-assignee">
                <SelectValue placeholder="Select team member" />
              </SelectTrigger>
              <SelectContent>
                {teamFilteredUsers.map(u => (
                  <SelectItem key={u.id} value={u.id.toString()}>
                    {u.name} ({u.username})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Due Date</Label>
            <Input
              data-testid="input-due-date"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label>Watchers (notified on completion)</Label>
            <div className="border rounded-md p-2 max-h-32 overflow-y-auto space-y-1">
              {filteredUsers.length === 0 ? (
                <p className="text-xs text-muted-foreground p-1">Loading users...</p>
              ) : (
                filteredUsers.map(u => (
                    <label
                      key={u.id}
                      className="flex items-center gap-2 text-sm cursor-pointer p-1 rounded hover:bg-muted/50"
                      data-testid={`checkbox-watcher-${u.id}`}
                    >
                      <input
                        type="checkbox"
                        checked={watcherIds.includes(u.id)}
                        onChange={() => toggleWatcher(u.id)}
                        className="rounded"
                      />
                      <span>{u.name}</span>
                    </label>
                  ))
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isPending || !title.trim() || !assignedToId}
              data-testid="button-submit-task"
            >
              {isPending ? "Saving..." : mode === "create" ? "Create Task" : "Save Changes"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TaskDetailDialog({
  task,
  onClose,
  onEdit,
  onDelete,
  onStatusChange,
  currentUserId,
}: {
  task: EnrichedTask;
  onClose: () => void;
  onEdit?: (task: EnrichedTask) => void;
  onDelete?: (id: number) => void;
  onStatusChange?: (id: number, status: string) => void;
  currentUserId?: number;
}) {
  const priorityConf = PRIORITY_CONFIG[task.priority] || PRIORITY_CONFIG.medium;
  const statusConf = STATUS_CONFIG[task.status] || STATUS_CONFIG.pending;
  const StatusIcon = statusConf.icon;
  const isMyTask = task.assignedToId === currentUserId;

  return (
    <Dialog open={true} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-start gap-2 pr-6" data-testid="text-task-detail-title">
            <StatusIcon className={`w-5 h-5 shrink-0 mt-0.5 ${task.status === "completed" ? "text-green-500" : task.status === "in_progress" ? "text-blue-500" : "text-orange-500"}`} />
            <span>{task.title}</span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge className={priorityConf.className}>
              {priorityConf.label} Priority
            </Badge>
            <Badge variant="outline">
              {task.teamType === "nigerian" ? "Nigerian" : "US"} Team
            </Badge>
            <Badge variant={task.status === "completed" ? "default" : "secondary"} className={task.status === "completed" ? "bg-green-500/15 text-green-500" : task.status === "in_progress" ? "bg-blue-500/15 text-blue-500" : ""}>
              {statusConf.label}
            </Badge>
          </div>

          {task.description && (
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Description</p>
              <div className="bg-muted/30 rounded-lg p-3 text-sm whitespace-pre-wrap" data-testid="text-task-detail-description">
                {task.description}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Assigned To</p>
              <p className="flex items-center gap-1.5" data-testid="text-task-detail-assignee">
                <User className="w-3.5 h-3.5 text-muted-foreground" />
                {task.assignedToName}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Created By</p>
              <p className="flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-muted-foreground" />
                {task.createdByName}
              </p>
            </div>
            {task.dueDate && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Due Date</p>
                <p className="flex items-center gap-1.5" data-testid="text-task-detail-due-date">
                  <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                  {task.dueDate}
                </p>
              </div>
            )}
            {task.createdAt && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Created</p>
                <p className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                  {new Date(task.createdAt).toLocaleDateString()}
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 pt-2 border-t flex-wrap">
            {onStatusChange && isMyTask && task.status === "pending" && (
              <Button
                size="sm"
                variant="outline"
                data-testid="button-detail-start-task"
                onClick={() => onStatusChange(task.id, "in_progress")}
              >
                <PlayCircle className="w-3.5 h-3.5 mr-1" />
                Start Task
              </Button>
            )}
            {onStatusChange && isMyTask && (task.status === "pending" || task.status === "in_progress") && (
              <Button
                size="sm"
                data-testid="button-detail-complete-task"
                onClick={() => onStatusChange(task.id, "completed")}
              >
                <CheckCircle className="w-3.5 h-3.5 mr-1" />
                Complete Task
              </Button>
            )}
            {onEdit && (
              <Button
                size="sm"
                variant="outline"
                data-testid="button-detail-edit-task"
                onClick={() => onEdit(task)}
              >
                <Pencil className="w-3.5 h-3.5 mr-1" />
                Edit
              </Button>
            )}
            {onDelete && (
              <Button
                size="sm"
                variant="destructive"
                data-testid="button-detail-delete-task"
                onClick={() => {
                  if (confirm("Delete this task?")) {
                    onDelete(task.id);
                  }
                }}
              >
                <Trash2 className="w-3.5 h-3.5 mr-1" />
                Delete
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
