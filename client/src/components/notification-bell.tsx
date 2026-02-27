import { useState, useEffect, useCallback, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useSSE } from "@/hooks/use-sse";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Bell, MessageCircle, CheckCheck, X, ListTodo } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import type { Task } from "@shared/schema";

type NotificationItem = {
  id: number;
  type: string;
  title: string;
  message: string;
  link?: string;
  readAt?: string | null;
  createdAt: string;
};

export function playNotificationSound(soundType: string) {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    switch (soundType) {
      case "chime": {
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(880, ctx.currentTime);
        oscillator.frequency.setValueAtTime(1108, ctx.currentTime + 0.1);
        oscillator.frequency.setValueAtTime(1320, ctx.currentTime + 0.2);
        gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);
        oscillator.start(ctx.currentTime);
        oscillator.stop(ctx.currentTime + 0.4);
        break;
      }
      case "ping": {
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(1200, ctx.currentTime);
        gainNode.gain.setValueAtTime(0.4, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
        oscillator.start(ctx.currentTime);
        oscillator.stop(ctx.currentTime + 0.15);
        break;
      }
      case "bell":
      default: {
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(830, ctx.currentTime);
        gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.1);
        gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.6);
        oscillator.start(ctx.currentTime);
        oscillator.stop(ctx.currentTime + 0.6);
        const osc2 = ctx.createOscillator();
        const gain2 = ctx.createGain();
        osc2.connect(gain2);
        gain2.connect(ctx.destination);
        osc2.type = "sine";
        osc2.frequency.setValueAtTime(1245, ctx.currentTime);
        gain2.gain.setValueAtTime(0.15, ctx.currentTime);
        gain2.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
        osc2.start(ctx.currentTime);
        osc2.stop(ctx.currentTime + 0.5);
        break;
      }
    }
  } catch {}
}

export function NotificationBell() {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [liveCount, setLiveCount] = useState<number | null>(null);

  const { data: userPrefs } = useQuery<{ notificationSoundEnabled: boolean; notificationSoundType: string }>({
    queryKey: ["/api/user/preferences"],
    staleTime: 60000,
  });

  const prefsRef = useRef(userPrefs);
  useEffect(() => { prefsRef.current = userPrefs; }, [userPrefs]);

  const { data } = useQuery<{ notifications: NotificationItem[]; unreadCount: number }>({
    queryKey: ["/api/notifications"],
    refetchInterval: 30000,
  });

  const { data: pendingTasks } = useQuery<(Task & { createdByName: string; assignedToName: string })[]>({
    queryKey: ["/api/tasks/my-pending"],
    refetchInterval: 60000,
  });

  const taskCount = pendingTasks?.length ?? 0;

  const handleNotificationSound = useCallback(() => {
    const prefs = prefsRef.current;
    if (prefs?.notificationSoundEnabled !== false) {
      playNotificationSound(prefs?.notificationSoundType || "bell");
    }
  }, []);

  useSSE({
    notification: (notifData: { id: number; type: string; title: string; message: string }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
      queryClient.invalidateQueries({ queryKey: ["/api/chat/unread"] });
      handleNotificationSound();
      toast({
        title: notifData.title,
        description: notifData.message,
      });
    },
    unread_count: (countData: { count: number }) => {
      setLiveCount(countData.count);
      queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
    },
    new_message: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/chat/unread"] });
      queryClient.invalidateQueries({ queryKey: ["/api/chat/conversations"] });
    },
  });

  const unreadCount = liveCount ?? data?.unreadCount ?? 0;

  useEffect(() => {
    if (data?.unreadCount !== undefined) {
      setLiveCount(null);
    }
  }, [data?.unreadCount]);

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/notifications/read-all");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
      setLiveCount(0);
    },
  });

  const markReadMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("POST", `/api/notifications/${id}/read`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
    },
  });

  const formatTime = (d: string) => {
    const date = new Date(d);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    if (diff < 60000) return "Just now";
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  const getIcon = (type: string) => {
    switch (type) {
      case "chat_message": return <MessageCircle className="w-4 h-4 text-primary" />;
      default: return <Bell className="w-4 h-4 text-muted-foreground" />;
    }
  };

  return (
    <div className="flex items-center gap-1">
      {taskCount > 0 && (
        <div className="flex items-center gap-1 px-2 py-1 rounded-md bg-orange-500/10" data-testid="indicator-pending-tasks">
          <ListTodo className="w-3.5 h-3.5 text-orange-500" />
          <span className="text-xs font-semibold text-orange-500" data-testid="text-pending-task-count">{taskCount}</span>
        </div>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" className="relative" data-testid="button-notification-bell">
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <Badge className="absolute -top-1 -right-1 h-5 min-w-5 p-0 flex items-center justify-center text-xs bg-primary text-primary-foreground" data-testid="badge-notification-count">
                {unreadCount > 99 ? "99+" : unreadCount}
              </Badge>
            )}
          </Button>
        </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="end">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <h3 className="font-semibold text-sm">Notifications</h3>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="text-xs h-7"
              onClick={() => markAllReadMutation.mutate()}
              disabled={markAllReadMutation.isPending}
              data-testid="button-mark-all-read"
            >
              <CheckCheck className="w-3.5 h-3.5 mr-1" />
              Mark all read
            </Button>
          )}
        </div>
        <div className="max-h-80 overflow-y-auto">
          {!data?.notifications || data.notifications.length === 0 ? (
            <div className="p-6 text-center">
              <Bell className="w-8 h-8 mx-auto text-muted-foreground/30 mb-2" />
              <p className="text-xs text-muted-foreground">No notifications yet</p>
            </div>
          ) : (
            data.notifications.slice(0, 20).map(notif => (
              <div
                key={notif.id}
                className={`flex items-start gap-3 px-4 py-3 border-b border-border/50 hover:bg-muted/30 transition-colors cursor-pointer ${!notif.readAt ? "bg-primary/5" : ""}`}
                onClick={() => {
                  if (!notif.readAt) markReadMutation.mutate(notif.id);
                  if (notif.link) {
                    setOpen(false);
                    window.location.href = notif.link;
                  }
                }}
                data-testid={`notification-item-${notif.id}`}
              >
                <div className="mt-0.5 shrink-0">{getIcon(notif.type)}</div>
                <div className="flex-1 min-w-0">
                  <p className={`text-sm ${!notif.readAt ? "font-medium" : ""}`}>{notif.title}</p>
                  <p className="text-xs text-muted-foreground truncate">{notif.message}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{formatTime(notif.createdAt)}</p>
                </div>
                {!notif.readAt && (
                  <div className="w-2 h-2 rounded-full bg-primary shrink-0 mt-1.5" />
                )}
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
    </div>
  );
}
