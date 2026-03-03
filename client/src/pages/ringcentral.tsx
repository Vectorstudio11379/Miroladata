import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useSSE } from "@/hooks/use-sse";
import { useAuth } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Phone, PhoneIncoming, PhoneOutgoing, PhoneOff,
  MessageSquare, RefreshCw, Loader2, Link2, Link2Off,
  Send, Clock, BarChart3, Hash, Voicemail, Search, Building2, Users,
  AlertTriangle, FileText, Upload, Plus, ArrowLeft,
  Pause, Play, Timer, SendHorizontal,
  CheckCircle2, XCircle, ChevronDown, ChevronUp, Bug, Info,
  Headphones, User,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import { PageError } from "@/components/page-error";
import type { RingcentralCallLog, RingcentralSmsLog, RingcentralVoicemail, RingcentralFaxLog, CallDisposition } from "@shared/schema";
import CallDispositionDialog from "@/components/call-disposition-dialog";

type RCStatus = {
  connected: boolean;
  rcUserId?: string;
  rcExtensionId?: string;
  needsReauth?: boolean;
};

type RCPhoneNumber = {
  phoneNumber: string;
  usageType: string;
  type: string;
  label?: string;
};

type AnalyticsData = {
  summary: {
    totalCalls: number;
    inbound: number;
    outbound: number;
    avgDuration: number;
    completionRate: number;
    totalSms: number;
    totalDuration: number;
  };
  dailyVolume: { date: string; calls: number; sms: number; totalDuration: number }[];
  resultDistribution: { name: string; value: number }[];
  hourlyDistribution: { hour: number; calls: number }[];
  directionBreakdown: { name: string; value: number }[];
};

export default function RingCentralPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const isLeader = user?.isAppointmentSetterLeader === true;
  const canViewAllRecordings = isAdmin || isLeader;
  const hasRcAccess = isAdmin || user?.position === "Appointment Setter" || user?.position === "Lead Appointment Setter";
  const [activeTab, setActiveTab] = useState("call-logs");

  if (!hasRcAccess) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <Phone className="w-10 h-10 text-muted-foreground mx-auto" />
            <p className="text-lg font-medium">Access Restricted</p>
            <p className="text-sm text-muted-foreground">
              RingCentral is only available to Appointment Setters, Lead Appointment Setters, and Admins.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const handleRcUpdate = useCallback((data: any) => {
    const typeToKeys: Record<string, string[]> = {
      calls: ["/api/ringcentral/call-logs", "/api/ringcentral/analytics"],
      sms: ["/api/ringcentral/sms-logs"],
      voicemail: ["/api/ringcentral/voicemails"],
      fax: ["/api/ringcentral/fax-logs"],
    };
    const keys = typeToKeys[data.type] || [];
    for (const key of keys) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }
  }, []);

  const handleRcStatusChange = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/status"] });
    queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/phone-numbers"] });
  }, []);

  useSSE({ rc_update: handleRcUpdate, rc_status_change: handleRcStatusChange });

  const { data: status, isLoading: statusLoading, isError: statusError, error: statusErrorObj, refetch: statusRefetch } = useQuery<RCStatus>({
    queryKey: ["/api/ringcentral/status"],
  });

  const { data: phoneNumbers, isLoading: phonesLoading } = useQuery<RCPhoneNumber[]>({
    queryKey: ["/api/ringcentral/phone-numbers"],
    enabled: status?.connected === true,
  });

  const [connecting, setConnecting] = useState(false);

  const connectMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("GET", `/api/ringcentral/auth-url?origin=${encodeURIComponent(window.location.origin)}`);
      const data = await res.json();
      const authUrl = data.url;

      return new Promise<void>((resolve, reject) => {
        const popup = window.open(authUrl, "RingCentral Auth", "width=600,height=700");
        if (!popup) {
          reject(new Error("Popup blocked. Please allow popups for this site."));
          return;
        }

        setConnecting(true);

        const onMessage = (event: MessageEvent) => {
          if (event.data?.type === "rc-auth-success" && event.source === popup) {
            cleanup();
            resolve();
          }
        };

        const closedCheck = setInterval(() => {
          if (popup.closed) {
            cleanup();
            reject(new Error("Auth window was closed"));
          }
        }, 1000);

        const timeout = setTimeout(() => {
          cleanup();
          if (!popup.closed) popup.close();
          reject(new Error("Connection timed out"));
        }, 120000);

        function cleanup() {
          window.removeEventListener("message", onMessage);
          clearInterval(closedCheck);
          clearTimeout(timeout);
          setConnecting(false);
        }

        window.addEventListener("message", onMessage);
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/status"] });
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/phone-numbers"] });
      toast({ title: "Connected to RingCentral" });
    },
    onError: (err: Error) => toast({ title: "Connection failed", description: err.message, variant: "destructive" }),
  });

  const disconnectMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", "/api/ringcentral/disconnect");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/status"] });
      toast({ title: "Disconnected from RingCentral" });
    },
    onError: (err: Error) => toast({ title: "Disconnect failed", description: err.message, variant: "destructive" }),
  });

  const [reconnecting, setReconnecting] = useState(false);
  const handleReconnect = async () => {
    setReconnecting(true);
    try {
      await apiRequest("DELETE", "/api/ringcentral/disconnect");
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/status"] });
      connectMutation.mutate();
    } catch {
    } finally {
      setReconnecting(false);
    }
  };

  if (statusError) {
    return <PageError message={statusErrorObj?.message} onRetry={statusRefetch} />;
  }

  const defaultNumber = phoneNumbers?.[0]?.phoneNumber || "";
  const showTabs = status?.connected || status?.needsReauth;

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-ringcentral-title">
            <Phone className="w-6 h-6 text-primary" />
            RingCentral
          </h1>
          <p className="text-muted-foreground text-sm mt-1">Manage calls, SMS, fax, and phone integrations</p>
        </div>
      </div>

      <ConnectionPanel
        status={status}
        statusLoading={statusLoading}
        phoneNumbers={phoneNumbers}
        phonesLoading={phonesLoading}
        onConnect={() => connectMutation.mutate()}
        onDisconnect={() => disconnectMutation.mutate()}
        onReconnect={handleReconnect}
        connectPending={connectMutation.isPending || connecting}
        disconnectPending={disconnectMutation.isPending}
        reconnectPending={reconnecting || connectMutation.isPending}
      />

      {status?.connected && (
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList data-testid="tabs-ringcentral" className="flex-wrap h-auto gap-1">
            <TabsTrigger value="call-logs" data-testid="tab-call-logs">
              <Phone className="w-4 h-4 mr-1" />
              Call Logs
            </TabsTrigger>
            <TabsTrigger value="sms" data-testid="tab-sms">
              <MessageSquare className="w-4 h-4 mr-1" />
              SMS
            </TabsTrigger>
            <TabsTrigger value="fax" data-testid="tab-fax">
              <FileText className="w-4 h-4 mr-1" />
              Fax
            </TabsTrigger>
            <TabsTrigger value="voicemail" data-testid="tab-voicemail">
              <Voicemail className="w-4 h-4 mr-1" />
              Voicemail
            </TabsTrigger>
            <TabsTrigger value="stats" data-testid="tab-stats">
              <BarChart3 className="w-4 h-4 mr-1" />
              Analytics
            </TabsTrigger>
            {canViewAllRecordings && (
              <TabsTrigger value="all-recordings" data-testid="tab-all-recordings">
                <Headphones className="w-4 h-4 mr-1" />
                All Recordings
              </TabsTrigger>
            )}
            {canViewAllRecordings && (
              <TabsTrigger value="dispositions" data-testid="tab-dispositions">
                <CheckCircle2 className="w-4 h-4 mr-1" />
                Dispositions
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="call-logs">
            <CallLogsTab />
          </TabsContent>

          <TabsContent value="sms">
            <SmsTab defaultNumber={defaultNumber} phoneNumbers={phoneNumbers || []} />
          </TabsContent>

          <TabsContent value="fax">
            <FaxTab defaultNumber={defaultNumber} phoneNumbers={phoneNumbers || []} />
          </TabsContent>

          <TabsContent value="voicemail">
            <VoicemailTab />
          </TabsContent>

          <TabsContent value="stats">
            <StatsTab />
          </TabsContent>

          {canViewAllRecordings && (
            <TabsContent value="all-recordings">
              <AllRecordingsTab />
            </TabsContent>
          )}
          {canViewAllRecordings && (
            <TabsContent value="dispositions">
              <DispositionsTab />
            </TabsContent>
          )}
        </Tabs>
      )}
    </div>
  );
}

function PermissionsPanel() {
  const { data: permissions, isLoading } = useQuery<{
    valid: boolean;
    granted: string[];
    missing: string[];
    extensionName?: string;
    extensionType?: string;
  }>({
    queryKey: ["/api/ringcentral/permissions"],
  });

  if (isLoading) return <Skeleton className="h-8 w-full" />;
  if (!permissions) return null;

  return (
    <div className="space-y-1.5" data-testid="panel-permissions">
      <Label className="text-xs text-muted-foreground">Permissions</Label>
      {permissions.extensionName && (
        <p className="text-xs text-muted-foreground">Extension: {permissions.extensionName} ({permissions.extensionType})</p>
      )}
      <div className="flex flex-wrap gap-1.5">
        {permissions.granted.map(scope => (
          <Badge key={scope} variant="outline" className="text-xs border-green-500/50 text-green-400" data-testid={`badge-scope-${scope}`}>
            {scope}
          </Badge>
        ))}
        {permissions.missing.map(scope => (
          <Badge key={scope} variant="destructive" className="text-xs" data-testid={`badge-scope-missing-${scope}`}>
            {scope} (missing)
          </Badge>
        ))}
      </div>
      {permissions.missing.length > 0 && (
        <p className="text-xs text-yellow-500">
          Missing scopes may limit functionality. Re-authorize or update your RingCentral app permissions to include: {permissions.missing.join(", ")}
        </p>
      )}
    </div>
  );
}

function WebhookPanel() {
  const { toast } = useToast();
  const { data: webhookData, isLoading } = useQuery<{ subscriptions: any[] }>({
    queryKey: ["/api/ringcentral/webhook-status"],
  });

  const subscribeMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/ringcentral/webhook-subscribe");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/webhook-status"] });
      toast({ title: "Webhook subscription created" });
    },
    onError: (err: Error) => toast({ title: "Failed to create webhook", description: err.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiRequest("DELETE", `/api/ringcentral/webhook-subscription/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/webhook-status"] });
      toast({ title: "Webhook subscription removed" });
    },
    onError: (err: Error) => toast({ title: "Failed to remove webhook", description: err.message, variant: "destructive" }),
  });

  if (isLoading) return <Skeleton className="h-8 w-full" />;

  const subs = webhookData?.subscriptions || [];

  return (
    <div className="space-y-1.5" data-testid="panel-webhooks">
      <Label className="text-xs text-muted-foreground">Webhooks (Real-time Events)</Label>
      {subs.length > 0 ? (
        <div className="space-y-1">
          {subs.map((sub: any) => (
            <div key={sub.id} className="flex items-center gap-2 text-xs">
              <Badge variant="outline" className="text-xs border-green-500/50 text-green-400">Active</Badge>
              <span className="text-muted-foreground truncate max-w-[200px]">{sub.deliveryMode?.address || "Webhook"}</span>
              <span className="text-muted-foreground">expires: {sub.expirationTime ? new Date(sub.expirationTime).toLocaleDateString() : "N/A"}</span>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs"
                onClick={() => deleteMutation.mutate(sub.id)}
                disabled={deleteMutation.isPending}
                data-testid={`button-delete-webhook-${sub.id}`}
              >
                Remove
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">No active webhooks. Enable for real-time call & message notifications.</span>
          <Button
            variant="outline"
            size="sm"
            className="h-7 text-xs"
            onClick={() => subscribeMutation.mutate()}
            disabled={subscribeMutation.isPending}
            data-testid="button-create-webhook"
          >
            {subscribeMutation.isPending ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <Plus className="w-3 h-3 mr-1" />}
            Enable Webhooks
          </Button>
        </div>
      )}
      <p className="text-xs text-muted-foreground">Note: Webhooks only work when the app is published with a public URL.</p>
    </div>
  );
}

function AuthDebugPanel() {
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/ringcentral/debug/auth"],
    enabled: open,
  });

  return (
    <div className="border border-zinc-800 rounded-md" data-testid="panel-auth-debug">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors w-full p-2"
        data-testid="button-toggle-auth-debug"
      >
        <Bug className="w-3 h-3" />
        Auth Debug {open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
      </button>
      {open && (
        <div className="border-t border-zinc-800 p-3 text-xs font-mono space-y-1">
          {isLoading ? (
            <Skeleton className="h-16 w-full" />
          ) : data ? (
            <>
              <div><span className="text-muted-foreground">Redirect URI: </span><span className="break-all">{data.configuredRedirectUri}</span></div>
              <div><span className="text-muted-foreground">App Server: </span>{data.appServer}</div>
              <div><span className="text-muted-foreground">Client ID: </span>{data.clientIdConfigured ? <span className="text-green-500">Configured</span> : <span className="text-red-500">Missing</span>}</div>
              <div><span className="text-muted-foreground">Client Secret: </span>{data.clientSecretConfigured ? <span className="text-green-500">Configured</span> : <span className="text-red-500">Missing</span>}</div>
              <div><span className="text-muted-foreground">Token: </span>{data.tokenExists ? <span className="text-green-500">Present</span> : <span className="text-yellow-500">None</span>}</div>
              {data.tokenExpiry && <div><span className="text-muted-foreground">Expires: </span>{new Date(data.tokenExpiry).toLocaleString()} {data.tokenExpired ? <span className="text-red-500">(expired)</span> : <span className="text-green-500">(valid)</span>}</div>}
              {data.lastRefreshedAt && <div><span className="text-muted-foreground">Last Refresh: </span>{new Date(data.lastRefreshedAt).toLocaleString()}</div>}
              <div><span className="text-muted-foreground">Needs Reauth: </span>{data.needsReauth ? <span className="text-red-500">Yes</span> : <span className="text-green-500">No</span>}</div>
              {data.rcUserId && <div><span className="text-muted-foreground">RC User: </span>{data.rcUserId}</div>}
              {data.rcExtensionId && <div><span className="text-muted-foreground">RC Extension: </span>{data.rcExtensionId}</div>}
            </>
          ) : (
            <span className="text-muted-foreground">Admin access required</span>
          )}
        </div>
      )}
    </div>
  );
}

function ConnectionPanel({
  status,
  statusLoading,
  phoneNumbers,
  phonesLoading,
  onConnect,
  onDisconnect,
  onReconnect,
  connectPending,
  disconnectPending,
  reconnectPending,
}: {
  status: RCStatus | undefined;
  statusLoading: boolean;
  phoneNumbers: RCPhoneNumber[] | undefined;
  phonesLoading: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onReconnect: () => void;
  connectPending: boolean;
  disconnectPending: boolean;
  reconnectPending: boolean;
}) {
  if (statusLoading) {
    return (
      <Card>
        <CardContent className="p-4">
          <Skeleton className="h-10 w-full" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-testid="card-connection-status">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          {status?.connected ? (
            <Link2 className="w-4 h-4 text-green-500" />
          ) : status?.needsReauth ? (
            <AlertTriangle className="w-4 h-4 text-yellow-500" />
          ) : (
            <Link2Off className="w-4 h-4 text-muted-foreground" />
          )}
          Connection Status
        </CardTitle>
      </CardHeader>
      <CardContent>
        {status?.needsReauth ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3 flex-wrap">
              <Badge variant="destructive" data-testid="badge-session-expired">Session Expired</Badge>
            </div>
            <p className="text-sm text-yellow-500/90">
              Your RingCentral session has expired. Please reconnect to resume syncing calls, SMS, and fax.
            </p>
            <Button
              onClick={onReconnect}
              disabled={reconnectPending}
              data-testid="button-reconnect-expired"
            >
              {reconnectPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2" />}
              Reconnect Account
            </Button>
          </div>
        ) : status?.connected ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3 flex-wrap">
              <Badge variant="default" data-testid="badge-connected">Connected</Badge>
              {status.rcUserId && (
                <span className="text-sm text-muted-foreground" data-testid="text-rc-user-id">
                  RC User: {status.rcUserId}
                </span>
              )}
            </div>

            {phonesLoading ? (
              <Skeleton className="h-8 w-48" />
            ) : phoneNumbers && phoneNumbers.length > 0 ? (
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">Available Phone Numbers</Label>
                <div className="flex flex-wrap gap-2">
                  {phoneNumbers.map((pn, idx) => (
                    <Badge key={idx} variant="outline" data-testid={`badge-phone-${idx}`}>
                      {pn.phoneNumber}
                      {pn.label && <span className="ml-1 text-muted-foreground">({pn.label})</span>}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No phone numbers found</p>
            )}

            <PermissionsPanel />
            <WebhookPanel />
            <AuthDebugPanel />

            <div className="flex gap-2">
              <Button
                variant="default"
                onClick={onReconnect}
                disabled={reconnectPending || disconnectPending}
                data-testid="button-reconnect"
              >
                {reconnectPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2" />}
                Reconnect
              </Button>
              <Button
                variant="outline"
                onClick={onDisconnect}
                disabled={disconnectPending || reconnectPending}
                data-testid="button-disconnect"
              >
                {disconnectPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <PhoneOff className="w-4 h-4 mr-2" />}
                Disconnect
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Connect your RingCentral account to automatically record and log your calls, send SMS, fax, and sync call history.
            </p>
            <Button
              onClick={onConnect}
              disabled={connectPending}
              data-testid="button-connect"
            >
              {connectPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Link2 className="w-4 h-4 mr-2" />}
              {connectPending ? "Connecting..." : "Connect RingCentral"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function CallLogsTab() {
  const { toast } = useToast();
  const [searchQuery, setSearchQuery] = useState("");
  const [dispositionLog, setDispositionLog] = useState<RingcentralCallLog | null>(null);

  const { data: callLogs, isLoading } = useQuery<RingcentralCallLog[]>({
    queryKey: ["/api/ringcentral/call-logs"],
    refetchInterval: 30000,
  });

  const { data: undisposedLogs } = useQuery<RingcentralCallLog[]>({
    queryKey: ["/api/ringcentral/undisposed"],
    refetchInterval: 30000,
  });

  const undisposedIds = useMemo(() => new Set((undisposedLogs || []).map(l => l.id)), [undisposedLogs]);

  const syncMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/ringcentral/sync-calls");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/call-logs"] });
      toast({ title: "Call logs synced" });
    },
    onError: (err: Error) => toast({ title: "Sync failed", description: err.message, variant: "destructive" }),
  });

  const filteredLogs = useMemo(() => {
    if (!callLogs) return [];
    if (!searchQuery) return callLogs;
    const q = searchQuery.toLowerCase();
    return callLogs.filter(c =>
      c.contactName?.toLowerCase().includes(q) ||
      c.fromNumber?.toLowerCase().includes(q) ||
      c.toNumber?.toLowerCase().includes(q) ||
      c.result?.toLowerCase().includes(q)
    );
  }, [callLogs, searchQuery]);

  function formatDate(dateStr: string | Date | null | undefined): string {
    if (!dateStr) return "-";
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  }

  function formatDuration(seconds: number | null | undefined): string {
    if (!seconds) return "-";
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  }

  return (
    <Card data-testid="card-call-logs">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-base flex items-center gap-2">
            <Phone className="w-4 h-4" />
            Call Logs
          </CardTitle>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3 w-3 text-muted-foreground" />
              <Input
                placeholder="Search..."
                className="pl-8 h-8 w-40"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                data-testid="input-search-calls"
              />
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => syncMutation.mutate()}
              disabled={syncMutation.isPending}
              data-testid="button-sync-calls"
            >
              {syncMutation.isPending ? (
                <Loader2 className="w-3 h-3 mr-1 animate-spin" />
              ) : (
                <RefreshCw className="w-3 h-3 mr-1" />
              )}
              Sync
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        ) : !filteredLogs?.length ? (
          <div className="text-center py-12">
            <Phone className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">No call logs found</p>
            <Button
              variant="outline"
              className="mt-3"
              onClick={() => syncMutation.mutate()}
              disabled={syncMutation.isPending}
              data-testid="button-sync-first"
            >
              <RefreshCw className="w-4 h-4 mr-2" />
              Sync Call Logs
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Direction</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead>Time</TableHead>
                  <TableHead>AI</TableHead>
                  <TableHead>Disposition</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLogs.map(log => {
                  const needsDisposition = undisposedIds.has(log.id);
                  return (
                    <TableRow key={log.id} data-testid={`row-call-${log.id}`} className={needsDisposition ? "bg-amber-500/5" : ""}>
                      <TableCell>
                        <Badge variant={log.direction === "Inbound" ? "default" : "secondary"}>
                          {log.direction === "Inbound" ? (
                            <PhoneIncoming className="w-3 h-3 mr-1" />
                          ) : (
                            <PhoneOutgoing className="w-3 h-3 mr-1" />
                          )}
                          {log.direction}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-medium">{log.contactName || "-"}</TableCell>
                      <TableCell className="text-xs">{log.fromNumber || "-"}</TableCell>
                      <TableCell className="text-xs">{log.toNumber || "-"}</TableCell>
                      <TableCell>{formatDuration(log.duration)}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-xs">
                          {log.result || "-"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDate(log.startTime)}
                      </TableCell>
                      <TableCell>
                        {log.aiProcessing ? (
                          <Loader2 className="w-3 h-3 animate-spin text-primary" />
                        ) : log.aiNotes ? (
                          <Badge variant="outline" className="text-xs text-green-500">Ready</Badge>
                        ) : log.recordingUrl ? (
                          <Badge variant="outline" className="text-xs">Has Recording</Badge>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        {needsDisposition ? (
                          <Button
                            variant="destructive"
                            size="sm"
                            className="text-xs h-7"
                            onClick={() => setDispositionLog(log)}
                            data-testid={`button-disposition-${log.id}`}
                          >
                            <AlertTriangle className="w-3 h-3 mr-1" />
                            Required
                          </Button>
                        ) : (
                          <Badge variant="outline" className="text-xs text-green-500" data-testid={`badge-disposed-${log.id}`}>
                            <CheckCircle2 className="w-3 h-3 mr-1" />
                            Done
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        {dispositionLog && (
          <CallDispositionDialog
            callLog={dispositionLog}
            open={!!dispositionLog}
            onComplete={() => setDispositionLog(null)}
          />
        )}
      </CardContent>
    </Card>
  );
}

type EnrichedCallLog = RingcentralCallLog & { userName: string };

function AllRecordingsTab() {
  const { toast } = useToast();
  const [searchQuery, setSearchQuery] = useState("");
  const [userFilter, setUserFilter] = useState("all");
  const [directionFilter, setDirectionFilter] = useState("all");
  const [recordingOnly, setRecordingOnly] = useState(false);
  const [expandedLog, setExpandedLog] = useState<number | null>(null);

  const { data: allLogs, isLoading } = useQuery<EnrichedCallLog[]>({
    queryKey: ["/api/ringcentral/all-call-logs"],
    refetchInterval: 30000,
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/ringcentral/sync-calls");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/all-call-logs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/call-logs"] });
      toast({ title: "Call logs synced" });
    },
    onError: (err: Error) => toast({ title: "Sync failed", description: err.message, variant: "destructive" }),
  });

  const uniqueUsers = useMemo(() => {
    if (!allLogs) return [];
    const map = new Map<number, string>();
    for (const log of allLogs) {
      if (!map.has(log.userId)) map.set(log.userId, log.userName);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [allLogs]);

  const filteredLogs = useMemo(() => {
    if (!allLogs) return [];
    let result = allLogs;
    if (userFilter !== "all") {
      result = result.filter(l => l.userId === Number(userFilter));
    }
    if (directionFilter !== "all") {
      result = result.filter(l => l.direction === directionFilter);
    }
    if (recordingOnly) {
      result = result.filter(l => !!l.recordingUrl);
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter(l =>
        l.contactName?.toLowerCase().includes(q) ||
        l.fromNumber?.toLowerCase().includes(q) ||
        l.toNumber?.toLowerCase().includes(q) ||
        l.userName.toLowerCase().includes(q)
      );
    }
    return result;
  }, [allLogs, userFilter, directionFilter, recordingOnly, searchQuery]);

  function formatDate(dateStr: string | Date | null | undefined): string {
    if (!dateStr) return "-";
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  }

  function formatCallDuration(seconds: number | null | undefined): string {
    if (!seconds) return "-";
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  }

  return (
    <Card data-testid="card-all-recordings">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-base flex items-center gap-2">
            <Headphones className="w-4 h-4" />
            All User Call Recordings
          </CardTitle>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => syncMutation.mutate()}
              disabled={syncMutation.isPending}
              data-testid="button-sync-all-calls"
            >
              {syncMutation.isPending ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <RefreshCw className="w-3 h-3 mr-1" />}
              Sync
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mt-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3 w-3 text-muted-foreground" />
            <Input
              placeholder="Search..."
              className="pl-8 h-8 w-40"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              data-testid="input-search-all-recordings"
            />
          </div>
          <Select value={userFilter} onValueChange={setUserFilter}>
            <SelectTrigger className="h-8 w-[160px]" data-testid="select-user-filter">
              <SelectValue placeholder="All Users" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Users</SelectItem>
              {uniqueUsers.map(u => (
                <SelectItem key={u.id} value={String(u.id)}>{u.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={directionFilter} onValueChange={setDirectionFilter}>
            <SelectTrigger className="h-8 w-[130px]" data-testid="select-direction-filter">
              <SelectValue placeholder="All Directions" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Directions</SelectItem>
              <SelectItem value="Inbound">Inbound</SelectItem>
              <SelectItem value="Outbound">Outbound</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant={recordingOnly ? "default" : "outline"}
            size="sm"
            className="h-8"
            onClick={() => setRecordingOnly(!recordingOnly)}
            data-testid="button-recording-only"
          >
            <Headphones className="w-3 h-3 mr-1" />
            {recordingOnly ? "Recordings Only" : "All Calls"}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        ) : !filteredLogs.length ? (
          <div className="text-center py-12">
            <Headphones className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">No call recordings found</p>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground mb-2">{filteredLogs.length} call{filteredLogs.length !== 1 ? "s" : ""} found</p>
            {filteredLogs.map(log => (
              <div
                key={log.id}
                className="border rounded-md p-3 hover:border-primary/30 transition-colors cursor-pointer"
                onClick={() => setExpandedLog(expandedLog === log.id ? null : log.id)}
                data-testid={`card-recording-${log.id}`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-xs flex items-center gap-1">
                      <User className="w-3 h-3" />
                      {log.userName}
                    </Badge>
                    <Badge variant={log.direction === "Inbound" ? "default" : "secondary"} className="text-xs">
                      {log.direction === "Inbound" ? <PhoneIncoming className="w-3 h-3 mr-1" /> : <PhoneOutgoing className="w-3 h-3 mr-1" />}
                      {log.direction}
                    </Badge>
                    {log.recordingUrl && (
                      <Badge variant="outline" className="text-xs text-green-500 border-green-500/30">
                        <Headphones className="w-3 h-3 mr-1" /> Recording
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span>{formatCallDuration(log.duration)}</span>
                    <span>{formatDate(log.startTime)}</span>
                  </div>
                </div>
                <div className="mt-1 text-sm">
                  <span className="text-muted-foreground">
                    {log.direction === "Outbound" ? "To: " : "From: "}
                  </span>
                  <span className="font-medium">{log.contactName || (log.direction === "Outbound" ? log.toNumber : log.fromNumber) || "Unknown"}</span>
                  {log.contactName && (
                    <span className="text-xs text-muted-foreground ml-2">
                      ({log.direction === "Outbound" ? log.toNumber : log.fromNumber})
                    </span>
                  )}
                </div>

                {expandedLog === log.id && (
                  <div className="mt-3 space-y-3 border-t pt-3">
                    {log.recordingUrl && (
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">Recording</p>
                        <audio
                          controls
                          src={`/api/ringcentral/recordings/${log.id}/audio`}
                          className="w-full h-8"
                          preload="none"
                          data-testid={`audio-recording-${log.id}`}
                        />
                      </div>
                    )}
                    {log.aiNotes && (
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">AI Summary</p>
                        <div className="text-sm bg-muted/30 rounded p-2 whitespace-pre-wrap">{log.aiNotes}</div>
                      </div>
                    )}
                    {log.transcription && (
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">Transcription</p>
                        <div className="text-sm bg-muted/30 rounded p-2 whitespace-pre-wrap max-h-40 overflow-y-auto">{log.transcription}</div>
                      </div>
                    )}
                    {log.aiNextSteps && (
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">Next Steps</p>
                        <div className="text-sm bg-muted/30 rounded p-2 whitespace-pre-wrap">{log.aiNextSteps}</div>
                      </div>
                    )}
                    <div className="flex gap-4 text-xs text-muted-foreground">
                      <span>From: {log.fromNumber || "-"}</span>
                      <span>To: {log.toNumber || "-"}</span>
                      <span>Result: {log.result || "-"}</span>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

type DispositionWithMeta = CallDisposition & { userName: string };
type PendingCallback = CallDisposition & {
  userName: string;
  callLog: RingcentralCallLog | null;
};
type DispositionBookingItem = {
  id: number;
  dispositionId: number;
  callLogId: number;
  userId: number;
  facilityName: string;
  facilityPhone: string | null;
  contactName: string | null;
  walkthroughDate: string | null;
  walkthroughTime: string | null;
  notes: string | null;
  salesBookingId: number | null;
  createdAt: string;
  userName: string;
};

function DispositionsTab() {
  const { toast } = useToast();
  const [filterUser, setFilterUser] = useState<string>("all");
  const [subTab, setSubTab] = useState<"dispositions" | "callbacks" | "bookings">("dispositions");

  const { data: dispositions, isLoading: loadingDisps } = useQuery<DispositionWithMeta[]>({
    queryKey: ["/api/ringcentral/dispositions"],
  });

  const { data: pendingCallbacks, isLoading: loadingCb } = useQuery<PendingCallback[]>({
    queryKey: ["/api/ringcentral/callbacks/pending"],
  });

  const { data: bookings, isLoading: loadingBookings } = useQuery<DispositionBookingItem[]>({
    queryKey: ["/api/ringcentral/disposition-bookings"],
  });

  const completeCallbackMutation = useMutation({
    mutationFn: async (dispositionId: number) => {
      await apiRequest("PATCH", `/api/ringcentral/callbacks/${dispositionId}/complete`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/callbacks/pending"] });
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/dispositions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      toast({ title: "Callback marked completed" });
    },
    onError: (err: Error) => toast({ title: "Failed", description: err.message, variant: "destructive" }),
  });

  const userNames = useMemo(() => {
    const names = new Set<string>();
    dispositions?.forEach(d => names.add(d.userName));
    return Array.from(names).sort();
  }, [dispositions]);

  const filteredDispositions = useMemo(() => {
    if (!dispositions) return [];
    if (filterUser === "all") return dispositions;
    return dispositions.filter(d => d.userName === filterUser);
  }, [dispositions, filterUser]);

  const filteredCallbacks = useMemo(() => {
    if (!pendingCallbacks) return [];
    if (filterUser === "all") return pendingCallbacks;
    return pendingCallbacks.filter(c => c.userName === filterUser);
  }, [pendingCallbacks, filterUser]);

  const filteredBookings = useMemo(() => {
    if (!bookings) return [];
    if (filterUser === "all") return bookings;
    return bookings.filter(b => b.userName === filterUser);
  }, [bookings, filterUser]);

  return (
    <Card data-testid="card-dispositions-overview">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-base flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            Dispositions Overview
          </CardTitle>
          <div className="flex items-center gap-2">
            <Select value={filterUser} onValueChange={setFilterUser}>
              <SelectTrigger className="w-40 h-8" data-testid="select-filter-user">
                <SelectValue placeholder="All Users" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Users</SelectItem>
                {userNames.map(name => (
                  <SelectItem key={name} value={name}>{name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex gap-2 mt-2">
          <Button
            variant={subTab === "dispositions" ? "default" : "outline"}
            size="sm"
            onClick={() => setSubTab("dispositions")}
            data-testid="button-subtab-dispositions"
          >
            All Dispositions ({filteredDispositions.length})
          </Button>
          <Button
            variant={subTab === "callbacks" ? "default" : "outline"}
            size="sm"
            onClick={() => setSubTab("callbacks")}
            data-testid="button-subtab-callbacks"
          >
            Pending Callbacks ({filteredCallbacks.length})
          </Button>
          <Button
            variant={subTab === "bookings" ? "default" : "outline"}
            size="sm"
            onClick={() => setSubTab("bookings")}
            data-testid="button-subtab-bookings"
          >
            Bookings ({filteredBookings.length})
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {subTab === "dispositions" && (
          loadingDisps ? (
            <div className="space-y-2">{[1,2,3].map(i => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : !filteredDispositions.length ? (
            <div className="text-center py-8 text-muted-foreground">No dispositions found</div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Booking</TableHead>
                    <TableHead>DM</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>SP</TableHead>
                    <TableHead>DM Name</TableHead>
                    <TableHead>Callback</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredDispositions.map(d => (
                    <TableRow key={d.id} data-testid={`row-disp-${d.id}`}>
                      <TableCell className="text-sm font-medium">{d.userName}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {d.createdAt ? new Date(d.createdAt).toLocaleDateString() : "-"}
                      </TableCell>
                      <TableCell>{d.booking ? <CheckCircle2 className="w-4 h-4 text-green-500" /> : <XCircle className="w-4 h-4 text-muted-foreground/30" />}</TableCell>
                      <TableCell>{d.dm ? <CheckCircle2 className="w-4 h-4 text-green-500" /> : <XCircle className="w-4 h-4 text-muted-foreground/30" />}</TableCell>
                      <TableCell>
                        {d.email ? (
                          <div className="flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4 text-green-500" />
                            <span className="text-xs text-muted-foreground">{d.emailAddress}</span>
                          </div>
                        ) : <XCircle className="w-4 h-4 text-muted-foreground/30" />}
                      </TableCell>
                      <TableCell>{d.sp ? <CheckCircle2 className="w-4 h-4 text-green-500" /> : <XCircle className="w-4 h-4 text-muted-foreground/30" />}</TableCell>
                      <TableCell>
                        {d.dmName ? (
                          <div className="flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4 text-green-500" />
                            <span className="text-xs text-muted-foreground">{d.dmNameValue}</span>
                          </div>
                        ) : <XCircle className="w-4 h-4 text-muted-foreground/30" />}
                      </TableCell>
                      <TableCell>
                        {d.callback ? (
                          <div className="flex items-center gap-1">
                            <Clock className="w-4 h-4 text-blue-500" />
                            <span className="text-xs">{d.callbackDate ? new Date(d.callbackDate).toLocaleDateString() : "-"}</span>
                          </div>
                        ) : <XCircle className="w-4 h-4 text-muted-foreground/30" />}
                      </TableCell>
                      <TableCell>
                        {d.callback && !d.callbackCompleted ? (
                          <Badge variant="outline" className="text-xs text-amber-500">Pending Callback</Badge>
                        ) : d.callbackCompleted ? (
                          <Badge variant="outline" className="text-xs text-green-500">Callback Done</Badge>
                        ) : (
                          <Badge variant="outline" className="text-xs text-green-500">Complete</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )
        )}

        {subTab === "callbacks" && (
          loadingCb ? (
            <div className="space-y-2">{[1,2,3].map(i => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : !filteredCallbacks.length ? (
            <div className="text-center py-8 text-muted-foreground">No pending callbacks</div>
          ) : (
            <div className="space-y-2">
              {filteredCallbacks.map(cb => {
                const isOverdue = cb.callbackDate && new Date(cb.callbackDate) < new Date();
                const contact = cb.callLog?.contactName || cb.callLog?.toNumber || cb.callLog?.fromNumber || "Unknown";
                return (
                  <div
                    key={cb.id}
                    className={`flex items-center gap-3 p-3 rounded-lg border ${isOverdue ? "bg-red-500/10 border-red-500/30" : "bg-muted/30"}`}
                    data-testid={`callback-overview-${cb.id}`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">{cb.userName}</span>
                        <span className="text-xs text-muted-foreground">→</span>
                        <span className="text-sm">{contact}</span>
                        {isOverdue && <Badge variant="destructive" className="text-[10px]">OVERDUE</Badge>}
                      </div>
                      <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3" />
                        {cb.callbackDate ? new Date(cb.callbackDate).toLocaleString() : "-"}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={completeCallbackMutation.isPending}
                      onClick={() => completeCallbackMutation.mutate(cb.id)}
                      data-testid={`button-complete-cb-${cb.id}`}
                    >
                      <CheckCircle2 className="w-3 h-3 mr-1" />
                      Mark Done
                    </Button>
                  </div>
                );
              })}
            </div>
          )
        )}

        {subTab === "bookings" && (
          loadingBookings ? (
            <div className="space-y-2">{[1,2,3].map(i => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : !filteredBookings.length ? (
            <div className="text-center py-8 text-muted-foreground">No disposition bookings found</div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Facility</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Walkthrough</TableHead>
                    <TableHead>Created</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredBookings.map(b => (
                    <TableRow key={b.id} data-testid={`row-disp-booking-${b.id}`}>
                      <TableCell className="text-sm font-medium">{b.userName}</TableCell>
                      <TableCell className="text-sm">{b.facilityName}</TableCell>
                      <TableCell className="text-sm">{b.contactName || "-"}</TableCell>
                      <TableCell className="text-xs">{b.facilityPhone || "-"}</TableCell>
                      <TableCell className="text-xs">
                        {b.walkthroughDate || "-"} {b.walkthroughTime || ""}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {b.createdAt ? new Date(b.createdAt).toLocaleDateString() : "-"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )
        )}
      </CardContent>
    </Card>
  );
}

function validatePhoneNumber(phone: string): { valid: boolean; error?: string } {
  if (!phone || typeof phone !== "string") return { valid: false, error: "Phone number is required" };
  const cleaned = phone.trim().replace(/[\s\-\(\)\.]/g, "");
  const digitsOnly = cleaned.replace(/\D/g, "");
  if (cleaned.startsWith("+1") && cleaned.length === 12 && /^\+1\d{10}$/.test(cleaned)) return { valid: true };
  if (cleaned.startsWith("1") && cleaned.length === 11 && /^1\d{10}$/.test(cleaned)) return { valid: true };
  if (digitsOnly.length === 10 && /^\d{10}$/.test(digitsOnly)) return { valid: true };
  if (digitsOnly.length === 11 && digitsOnly.startsWith("1")) return { valid: true };
  if (cleaned.startsWith("+") && /^\+\d{10,15}$/.test(cleaned)) return { valid: true };
  return { valid: false, error: "Invalid format. Use +1XXXXXXXXXX or 10-digit US number." };
}

function SmsTab({ defaultNumber, phoneNumbers }: { defaultNumber: string; phoneNumbers: RCPhoneNumber[] }) {
  const { toast } = useToast();
  const [fromNumber, setFromNumber] = useState(defaultNumber);

  useEffect(() => {
    if (!defaultNumber) return;
    if (!fromNumber) {
      setFromNumber(defaultNumber);
    } else if (phoneNumbers.length > 0 && !phoneNumbers.some(p => p.phoneNumber === fromNumber)) {
      setFromNumber(defaultNumber);
    }
  }, [defaultNumber, phoneNumbers]);

  const [selectedContact, setSelectedContact] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [showCompose, setShowCompose] = useState(false);
  const [composeToNumber, setComposeToNumber] = useState("");
  const [composeMessage, setComposeMessage] = useState("");
  const [toNumberError, setToNumberError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [showBulkSms, setShowBulkSms] = useState(false);
  const [bulkRecipients, setBulkRecipients] = useState("");
  const [bulkMessage, setBulkMessage] = useState("");
  const [bulkSending, setBulkSending] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ total: number; sent: number; failed: number } | null>(null);
  const [bulkResults, setBulkResults] = useState<{ toNumber: string; success: boolean; error?: string }[] | null>(null);

  const { data: smsLogs, isLoading } = useQuery<RingcentralSmsLog[]>({
    queryKey: ["/api/ringcentral/sms-logs"],
    refetchInterval: 30000,
  });

  const sendMutation = useMutation({
    mutationFn: async (params: { toNumber: string; text: string }) => {
      await apiRequest("POST", "/api/ringcentral/sms", { fromNumber, toNumber: params.toNumber, text: params.text });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/sms-logs"] });
      toast({ title: "SMS sent" });
      setReplyText("");
      setComposeMessage("");
      setComposeToNumber("");
      setShowCompose(false);
    },
    onError: (err: Error) => toast({ title: "SMS failed", description: err.message, variant: "destructive" }),
  });

  const conversations = useMemo(() => {
    if (!smsLogs) return [];
    const grouped: Record<string, RingcentralSmsLog[]> = {};
    for (const sms of smsLogs) {
      const contactPhone = sms.direction === "Inbound" ? (sms.fromNumber || "Unknown") : (sms.toNumber || "Unknown");
      if (!grouped[contactPhone]) grouped[contactPhone] = [];
      grouped[contactPhone].push(sms);
    }
    return Object.entries(grouped)
      .map(([phone, messages]) => {
        const sorted = [...messages].sort((a, b) => {
          const ta = a.sentAt ? new Date(a.sentAt).getTime() : 0;
          const tb = b.sentAt ? new Date(b.sentAt).getTime() : 0;
          return ta - tb;
        });
        const lastMsg = sorted[sorted.length - 1];
        const contactName = messages.find(m => m.contactName)?.contactName || null;
        return { phone, contactName, messages: sorted, lastMessage: lastMsg };
      })
      .sort((a, b) => {
        const ta = a.lastMessage?.sentAt ? new Date(a.lastMessage.sentAt).getTime() : 0;
        const tb = b.lastMessage?.sentAt ? new Date(b.lastMessage.sentAt).getTime() : 0;
        return tb - ta;
      });
  }, [smsLogs]);

  const activeConversation = useMemo(() => {
    return conversations.find(c => c.phone === selectedContact) || null;
  }, [conversations, selectedContact]);

  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [activeConversation?.messages.length]);

  function formatDate(dateStr: string | Date | null | undefined): string {
    if (!dateStr) return "-";
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  }

  function formatTime(dateStr: string | Date | null | undefined): string {
    if (!dateStr) return "";
    return new Date(dateStr).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }

  if (isLoading) {
    return (
      <div className="space-y-2">
        {[1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full" />)}
      </div>
    );
  }

  return (
    <Card data-testid="card-sms-threaded">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <MessageSquare className="w-4 h-4" />
            SMS Messages
          </CardTitle>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowBulkSms(true)} data-testid="button-bulk-sms">
              <SendHorizontal className="w-3 h-3 mr-1" /> Bulk SMS
            </Button>
            <Button variant="outline" size="sm" onClick={() => setShowCompose(true)} data-testid="button-new-sms">
              <Plus className="w-3 h-3 mr-1" /> New
            </Button>
            <SyncSmsButton />
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {showCompose && (
          <div className="border rounded-md p-4 mb-4 space-y-3" data-testid="card-sms-compose">
            <div className="flex items-center justify-between">
              <Label className="font-medium">New Conversation</Label>
              <Button variant="ghost" size="sm" onClick={() => setShowCompose(false)}>Cancel</Button>
            </div>
            <div>
              <Label className="text-xs">From</Label>
              {phoneNumbers.length > 0 ? (
                <Select value={fromNumber} onValueChange={setFromNumber}>
                  <SelectTrigger data-testid="select-compose-from"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {phoneNumbers.map((pn, idx) => (
                      <SelectItem key={idx} value={pn.phoneNumber}>{pn.phoneNumber}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input value={fromNumber} onChange={(e) => setFromNumber(e.target.value)} data-testid="input-compose-from" />
              )}
            </div>
            <div>
              <Label className="text-xs">To</Label>
              <Input
                value={composeToNumber}
                onChange={(e) => {
                  const val = e.target.value;
                  setComposeToNumber(val);
                  if (val.trim()) {
                    const validation = validatePhoneNumber(val);
                    setToNumberError(validation.valid ? null : (validation.error || null));
                  } else {
                    setToNumberError(null);
                  }
                }}
                placeholder="Recipient phone number (e.g. +12125551234)"
                data-testid="input-compose-to"
                className={toNumberError ? "border-destructive" : ""}
              />
              {toNumberError && (
                <p className="text-xs text-destructive mt-1" data-testid="text-to-number-error">
                  <AlertTriangle className="w-3 h-3 inline mr-1" />
                  {toNumberError}
                </p>
              )}
            </div>
            <div>
              <Label className="text-xs">Message</Label>
              <Textarea
                value={composeMessage}
                onChange={(e) => setComposeMessage(e.target.value)}
                placeholder="Type your message..."
                rows={3}
                data-testid="textarea-compose-message"
              />
            </div>
            <Button
              className="w-full"
              onClick={() => {
                const validation = validatePhoneNumber(composeToNumber);
                if (!validation.valid) {
                  setToNumberError(validation.error || "Invalid phone number");
                  return;
                }
                sendMutation.mutate({ toNumber: composeToNumber, text: composeMessage });
              }}
              disabled={!composeToNumber || !composeMessage || sendMutation.isPending || !!toNumberError}
              data-testid="button-send-compose"
            >
              {sendMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
              Send
            </Button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-0 md:gap-4 min-h-[400px]">
          <div className="md:col-span-1 border-r md:border-r md:pr-4 space-y-1 max-h-[500px] overflow-y-auto" data-testid="sms-conversation-list">
            {conversations.length === 0 ? (
              <div className="text-center py-8">
                <MessageSquare className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">No conversations</p>
              </div>
            ) : (
              conversations.map(conv => (
                <div
                  key={conv.phone}
                  className={`p-3 rounded-md cursor-pointer hover:bg-muted/50 transition-colors ${selectedContact === conv.phone ? "bg-muted" : ""}`}
                  onClick={() => setSelectedContact(conv.phone)}
                  data-testid={`conv-${conv.phone}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sm truncate">
                      {conv.contactName || conv.phone}
                    </span>
                    <span className="text-[10px] text-muted-foreground">{formatDate(conv.lastMessage?.sentAt)}</span>
                  </div>
                  {conv.contactName && (
                    <span className="text-[10px] text-muted-foreground">{conv.phone}</span>
                  )}
                  <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {conv.lastMessage?.direction === "Outbound" ? "You: " : ""}
                    {conv.lastMessage?.messageText || ""}
                  </p>
                </div>
              ))
            )}
          </div>

          <div className="md:col-span-2 flex flex-col" data-testid="sms-message-pane">
            {!selectedContact ? (
              <div className="flex-1 flex items-center justify-center text-muted-foreground text-sm">
                Select a conversation to view messages
              </div>
            ) : activeConversation ? (
              <>
                <div className="flex items-center gap-2 pb-3 border-b mb-3">
                  <Button variant="ghost" size="sm" className="md:hidden" onClick={() => setSelectedContact(null)}>
                    <ArrowLeft className="w-4 h-4" />
                  </Button>
                  <div>
                    <p className="font-medium text-sm">{activeConversation.contactName || activeConversation.phone}</p>
                    {activeConversation.contactName && (
                      <p className="text-xs text-muted-foreground">{activeConversation.phone}</p>
                    )}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto max-h-[350px] space-y-2 pr-2" data-testid="sms-messages">
                  {activeConversation.messages.map(msg => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.direction === "Outbound" ? "justify-end" : "justify-start"}`}
                      data-testid={`msg-${msg.id}`}
                    >
                      <div
                        className={`max-w-[80%] rounded-lg px-3 py-2 ${
                          msg.direction === "Outbound"
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted"
                        }`}
                      >
                        <p className="text-sm">{msg.messageText}</p>
                        <div className={`flex items-center gap-1 mt-1 ${msg.direction === "Outbound" ? "justify-end" : ""}`}>
                          <span className="text-[10px] opacity-70">{formatTime(msg.sentAt)}</span>
                          {msg.direction === "Outbound" && msg.status && (
                            <span className="text-[10px] opacity-70">{msg.status}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                  <div ref={messagesEndRef} />
                </div>

                <div className="flex items-center gap-2 pt-3 border-t mt-3">
                  <Input
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Type a reply..."
                    className="flex-1"
                    data-testid="input-reply"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && replyText.trim()) {
                        e.preventDefault();
                        sendMutation.mutate({ toNumber: activeConversation.phone, text: replyText });
                      }
                    }}
                  />
                  <Button
                    size="sm"
                    onClick={() => sendMutation.mutate({ toNumber: activeConversation.phone, text: replyText })}
                    disabled={!replyText.trim() || sendMutation.isPending}
                    data-testid="button-send-reply"
                  >
                    {sendMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </CardContent>

      <Dialog open={showBulkSms} onOpenChange={(v) => {
        if (!bulkSending) {
          setShowBulkSms(v);
          if (!v) { setBulkResults(null); setBulkProgress(null); }
        }
      }}>
        <DialogContent className="sm:max-w-lg max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <SendHorizontal className="w-5 h-5 text-primary" />
              Bulk SMS
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label className="text-xs text-muted-foreground">From Number</Label>
              {phoneNumbers.length > 0 ? (
                <Select value={fromNumber} onValueChange={setFromNumber}>
                  <SelectTrigger data-testid="select-bulk-sms-from">
                    <SelectValue placeholder="Select number" />
                  </SelectTrigger>
                  <SelectContent>
                    {phoneNumbers.map((pn) => (
                      <SelectItem key={pn.phoneNumber} value={pn.phoneNumber}>
                        {pn.phoneNumber}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input value={fromNumber} onChange={(e) => setFromNumber(e.target.value)} placeholder="Your phone number" />
              )}
            </div>
            <div>
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">Recipients (one per line or comma-separated)</Label>
                <span className="text-xs text-muted-foreground">
                  {bulkRecipients.split(/[\n,]+/).filter(n => n.trim()).length} numbers
                </span>
              </div>
              <Textarea
                placeholder={"+12125551234\n+12125555678\n+12125559012"}
                value={bulkRecipients}
                onChange={(e) => setBulkRecipients(e.target.value)}
                rows={5}
                className="font-mono text-xs"
                disabled={bulkSending}
                data-testid="input-bulk-recipients"
              />
            </div>
            <div>
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">Message</Label>
                <span className="text-xs text-muted-foreground">{bulkMessage.length}/160</span>
              </div>
              <Textarea
                placeholder="Type your message..."
                value={bulkMessage}
                onChange={(e) => setBulkMessage(e.target.value)}
                rows={3}
                disabled={bulkSending}
                data-testid="input-bulk-message"
              />
            </div>

            {bulkProgress && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Progress</span>
                  <span>{bulkProgress.sent + bulkProgress.failed} / {bulkProgress.total}</span>
                </div>
                <div className="w-full bg-zinc-800 rounded-full h-2">
                  <div
                    className="bg-red-600 h-2 rounded-full transition-all"
                    style={{ width: `${((bulkProgress.sent + bulkProgress.failed) / bulkProgress.total) * 100}%` }}
                  />
                </div>
                <div className="flex gap-4 text-xs">
                  <span className="text-green-500">{bulkProgress.sent} sent</span>
                  {bulkProgress.failed > 0 && <span className="text-red-500">{bulkProgress.failed} failed</span>}
                </div>
              </div>
            )}

            {bulkResults && (
              <div className="border rounded-md max-h-48 overflow-y-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Number</TableHead>
                      <TableHead className="text-xs">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bulkResults.map((r, i) => (
                      <TableRow key={i}>
                        <TableCell className="text-xs font-mono py-1.5">{r.toNumber}</TableCell>
                        <TableCell className="py-1.5">
                          {r.success ? (
                            <span className="text-green-500 text-xs flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Sent
                            </span>
                          ) : (
                            <span className="text-red-500 text-xs flex items-center gap-1" title={r.error}>
                              <XCircle className="w-3 h-3" /> {r.error?.slice(0, 40) || "Failed"}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            <div className="flex gap-2">
              <Button
                className="flex-1"
                disabled={bulkSending || !bulkMessage.trim() || !bulkRecipients.trim() || !fromNumber}
                onClick={async () => {
                  const recipients = bulkRecipients
                    .split(/[\n,]+/)
                    .map(n => n.trim())
                    .filter(Boolean);
                  if (!fromNumber) {
                    toast({ title: "No sender number", description: "Select a From Number before sending", variant: "destructive" });
                    return;
                  }
                  if (recipients.length === 0) {
                    toast({ title: "No recipients", description: "Enter at least one phone number", variant: "destructive" });
                    return;
                  }
                  if (recipients.length > 100) {
                    toast({ title: "Too many recipients", description: "Maximum 100 recipients per batch", variant: "destructive" });
                    return;
                  }
                  setBulkSending(true);
                  setBulkResults(null);
                  setBulkProgress({ total: recipients.length, sent: 0, failed: 0 });
                  try {
                    const res = await apiRequest("POST", "/api/ringcentral/sms/bulk", {
                      fromNumber,
                      recipients,
                      text: bulkMessage,
                    });
                    const data = await res.json();
                    setBulkResults(data.results);
                    setBulkProgress({ total: data.total, sent: data.sent, failed: data.failed });
                    toast({
                      title: "Bulk SMS complete",
                      description: `${data.sent} sent, ${data.failed} failed out of ${data.total}`,
                    });
                    queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/sms-logs"] });
                  } catch (err: any) {
                    toast({ title: "Bulk SMS failed", description: err.message, variant: "destructive" });
                  } finally {
                    setBulkSending(false);
                  }
                }}
                data-testid="button-send-bulk-sms"
              >
                {bulkSending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <SendHorizontal className="w-4 h-4 mr-2" />
                )}
                {bulkSending ? "Sending..." : `Send to ${bulkRecipients.split(/[\n,]+/).filter(n => n.trim()).length} recipients`}
              </Button>
              {bulkResults && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setBulkRecipients("");
                    setBulkMessage("");
                    setBulkResults(null);
                    setBulkProgress(null);
                  }}
                  data-testid="button-reset-bulk-sms"
                >
                  Reset
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function SyncSmsButton() {
  const { toast } = useToast();
  const syncMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/ringcentral/sync-sms");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/sms-logs"] });
      toast({ title: "SMS synced" });
    },
    onError: (err: Error) => toast({ title: "Sync failed", description: err.message, variant: "destructive" }),
  });

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => syncMutation.mutate()}
      disabled={syncMutation.isPending}
      data-testid="button-sync-sms"
    >
      {syncMutation.isPending ? (
        <Loader2 className="w-3 h-3 mr-1 animate-spin" />
      ) : (
        <RefreshCw className="w-3 h-3 mr-1" />
      )}
      Sync
    </Button>
  );
}

function FaxTab({ defaultNumber, phoneNumbers }: { defaultNumber: string; phoneNumbers: RCPhoneNumber[] }) {
  const { toast } = useToast();
  const [toNumber, setToNumber] = useState("");
  const [coverPageText, setCoverPageText] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: faxLogs, isLoading } = useQuery<RingcentralFaxLog[]>({
    queryKey: ["/api/ringcentral/fax-logs"],
    refetchInterval: 30000,
  });

  const sendMutation = useMutation({
    mutationFn: async () => {
      if (!selectedFile) throw new Error("File is required");
      const formData = new FormData();
      formData.append("toNumber", toNumber);
      formData.append("coverPageText", coverPageText);
      formData.append("file", selectedFile);
      const res = await fetch("/api/ringcentral/fax", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Fax send failed");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/fax-logs"] });
      toast({ title: "Fax queued for sending" });
      setToNumber("");
      setCoverPageText("");
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    onError: (err: Error) => toast({ title: "Fax failed", description: err.message, variant: "destructive" }),
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/ringcentral/sync-fax");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/fax-logs"] });
      toast({ title: "Fax logs synced" });
    },
    onError: (err: Error) => toast({ title: "Sync failed", description: err.message, variant: "destructive" }),
  });

  function formatDate(dateStr: string | Date | null | undefined): string {
    if (!dateStr) return "-";
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Card data-testid="card-fax-compose">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <FileText className="w-4 h-4" />
            Send Fax
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label>To Fax Number</Label>
            <Input
              value={toNumber}
              onChange={(e) => setToNumber(e.target.value)}
              placeholder="Recipient fax number"
              data-testid="input-fax-to"
            />
          </div>

          <div>
            <Label>Cover Page Text</Label>
            <Textarea
              value={coverPageText}
              onChange={(e) => setCoverPageText(e.target.value)}
              placeholder="Cover page text (optional)"
              className="resize-none"
              rows={3}
              data-testid="textarea-fax-cover"
            />
          </div>

          <div>
            <Label>Attachment</Label>
            <div className="mt-1">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.tiff,.tif,.doc,.docx,.png,.jpg,.jpeg"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="text-sm file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-sm file:bg-primary file:text-primary-foreground hover:file:bg-primary/90 cursor-pointer"
                data-testid="input-fax-file"
              />
            </div>
            {selectedFile && (
              <p className="text-xs text-muted-foreground mt-1">
                {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
              </p>
            )}
          </div>

          <Button
            className="w-full"
            onClick={() => sendMutation.mutate()}
            disabled={!toNumber || !selectedFile || sendMutation.isPending}
            data-testid="button-send-fax"
          >
            {sendMutation.isPending ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Send className="w-4 h-4 mr-2" />
            )}
            Send Fax
          </Button>
        </CardContent>
      </Card>

      <Card data-testid="card-fax-history">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base flex items-center gap-2">
              <FileText className="w-4 h-4" />
              Fax History
            </CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={() => syncMutation.mutate()}
              disabled={syncMutation.isPending}
              data-testid="button-sync-fax"
            >
              {syncMutation.isPending ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <RefreshCw className="w-3 h-3 mr-1" />}
              Sync
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full" />)}
            </div>
          ) : !faxLogs?.length ? (
            <div className="text-center py-8">
              <FileText className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">No fax history</p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[500px] overflow-y-auto">
              {faxLogs.map(fax => (
                <div
                  key={fax.id}
                  className="border rounded-md p-3 space-y-1"
                  data-testid={`card-fax-${fax.id}`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <Badge
                      variant={fax.direction === "Inbound" ? "default" : "secondary"}
                      data-testid={`badge-fax-direction-${fax.id}`}
                    >
                      {fax.direction === "Inbound" ? (
                        <PhoneIncoming className="w-3 h-3 mr-1" />
                      ) : (
                        <PhoneOutgoing className="w-3 h-3 mr-1" />
                      )}
                      {fax.direction}
                    </Badge>
                    <span className="text-xs text-muted-foreground">{formatDate(fax.sentAt)}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {fax.fromNumber && <span>From: {fax.fromNumber}</span>}
                    {fax.fromNumber && fax.toNumber && <span> &rarr; </span>}
                    {fax.toNumber && <span>To: {fax.toNumber}</span>}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {fax.pageCount !== null && fax.pageCount !== undefined && (
                      <Badge variant="outline" className="text-xs">{fax.pageCount} page{fax.pageCount !== 1 ? "s" : ""}</Badge>
                    )}
                    {fax.status && (
                      <Badge variant="outline" className="text-xs">{fax.status}</Badge>
                    )}
                    {fax.resolution && (
                      <Badge variant="outline" className="text-xs">{fax.resolution}</Badge>
                    )}
                  </div>
                  {fax.coverPageText && (
                    <p className="text-xs text-muted-foreground mt-1 truncate">Cover: {fax.coverPageText}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function VoicemailTab() {
  const { toast } = useToast();

  const { data: voicemails, isLoading } = useQuery<RingcentralVoicemail[]>({
    queryKey: ["/api/ringcentral/voicemails"],
    refetchInterval: 30000,
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/ringcentral/sync-voicemails");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/voicemails"] });
      toast({ title: "Voicemails synced" });
    },
    onError: (err: Error) => toast({ title: "Sync failed", description: err.message, variant: "destructive" }),
  });

  function formatDate(dateStr: string | Date | null | undefined): string {
    if (!dateStr) return "-";
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  }

  function formatDuration(seconds: number | null | undefined): string {
    if (!seconds) return "-";
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  }

  return (
    <Card data-testid="card-voicemails">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <Voicemail className="w-4 h-4" />
            Voicemails
          </CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={() => syncMutation.mutate()}
            disabled={syncMutation.isPending}
            data-testid="button-sync-voicemails"
          >
            {syncMutation.isPending ? (
              <Loader2 className="w-3 h-3 mr-1 animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3 mr-1" />
            )}
            Sync
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full" />)}
          </div>
        ) : !voicemails?.length ? (
          <div className="text-center py-12">
            <Voicemail className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">No voicemails found</p>
            <Button
              variant="outline"
              className="mt-3"
              onClick={() => syncMutation.mutate()}
              disabled={syncMutation.isPending}
              data-testid="button-sync-vm-first"
            >
              <RefreshCw className="w-4 h-4 mr-2" />
              Sync Voicemails
            </Button>
          </div>
        ) : (
          <div className="space-y-3 max-h-[600px] overflow-y-auto">
            {voicemails.map(vm => (
              <div
                key={vm.id}
                className={`border rounded-md p-4 space-y-2 ${vm.readStatus === "Unread" ? "border-primary/50 bg-primary/5" : ""}`}
                data-testid={`card-voicemail-${vm.id}`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <PhoneIncoming className="w-4 h-4 text-muted-foreground" />
                    <span className="text-sm font-medium" data-testid={`text-vm-from-${vm.id}`}>
                      {vm.fromName || vm.fromNumber || "Unknown"}
                    </span>
                    {vm.fromName && vm.fromNumber && (
                      <span className="text-xs text-muted-foreground">({vm.fromNumber})</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {vm.readStatus === "Unread" && (
                      <Badge variant="default" className="text-xs" data-testid={`badge-vm-unread-${vm.id}`}>New</Badge>
                    )}
                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDuration(vm.duration)}
                    </span>
                  </div>
                </div>
                <div className="text-xs text-muted-foreground">
                  {formatDate(vm.receivedAt)}
                </div>
                {vm.vmTranscription && (
                  <div className="bg-muted/50 rounded p-2 text-sm" data-testid={`text-vm-transcription-${vm.id}`}>
                    {vm.vmTranscription}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const CHART_COLORS = ["hsl(0, 78%, 50%)", "hsl(220, 70%, 50%)", "hsl(140, 60%, 45%)", "hsl(45, 90%, 50%)", "hsl(280, 60%, 50%)", "hsl(30, 80%, 50%)", "hsl(190, 70%, 45%)", "hsl(340, 70%, 50%)"];

function StatsTab() {
  const [dateRange, setDateRange] = useState<{ from: string; to: string }>(() => {
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - 30);
    return {
      from: from.toISOString().split("T")[0],
      to: to.toISOString().split("T")[0],
    };
  });

  const { data: analytics, isLoading } = useQuery<AnalyticsData>({
    queryKey: ["/api/ringcentral/analytics", dateRange.from, dateRange.to],
    queryFn: async () => {
      const res = await fetch(`/api/ringcentral/analytics?from=${dateRange.from}&to=${dateRange.to}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load analytics");
      return res.json();
    },
  });

  function formatDuration(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
          {[1, 2, 3, 4, 5, 6].map(i => <Skeleton key={i} className="h-24" />)}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  if (!analytics) return null;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-3 flex-wrap">
            <Label className="text-sm">Date Range:</Label>
            <Input
              type="date"
              value={dateRange.from}
              onChange={(e) => setDateRange(prev => ({ ...prev, from: e.target.value }))}
              className="w-auto h-8"
              data-testid="input-analytics-from"
            />
            <span className="text-muted-foreground">to</span>
            <Input
              type="date"
              value={dateRange.to}
              onChange={(e) => setDateRange(prev => ({ ...prev, to: e.target.value }))}
              className="w-auto h-8"
              data-testid="input-analytics-to"
            />
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
        <Card data-testid="stat-total-calls">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <Phone className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground font-medium">Total Calls</span>
            </div>
            <p className="text-2xl font-bold">{analytics.summary.totalCalls}</p>
          </CardContent>
        </Card>
        <Card data-testid="stat-inbound">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <PhoneIncoming className="w-4 h-4 text-green-500" />
              <span className="text-xs text-muted-foreground font-medium">Inbound</span>
            </div>
            <p className="text-2xl font-bold text-green-500">{analytics.summary.inbound}</p>
          </CardContent>
        </Card>
        <Card data-testid="stat-outbound">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <PhoneOutgoing className="w-4 h-4 text-blue-500" />
              <span className="text-xs text-muted-foreground font-medium">Outbound</span>
            </div>
            <p className="text-2xl font-bold text-blue-500">{analytics.summary.outbound}</p>
          </CardContent>
        </Card>
        <Card data-testid="stat-avg-duration">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <Clock className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground font-medium">Avg Duration</span>
            </div>
            <p className="text-2xl font-bold">{formatDuration(analytics.summary.avgDuration)}</p>
          </CardContent>
        </Card>
        <Card data-testid="stat-completion-rate">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <BarChart3 className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground font-medium">Completion</span>
            </div>
            <p className="text-2xl font-bold">{analytics.summary.completionRate}%</p>
          </CardContent>
        </Card>
        <Card data-testid="stat-total-sms">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <MessageSquare className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground font-medium">Total SMS</span>
            </div>
            <p className="text-2xl font-bold">{analytics.summary.totalSms}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card data-testid="chart-daily-volume">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Daily Call & SMS Volume</CardTitle>
          </CardHeader>
          <CardContent>
            {analytics.dailyVolume.length === 0 ? (
              <div className="h-48 flex items-center justify-center text-sm text-muted-foreground">No data for selected period</div>
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <LineChart data={analytics.dailyVolume}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} stroke="hsl(var(--muted-foreground))" tickFormatter={(v) => v.slice(5)} />
                  <YAxis tick={{ fontSize: 10 }} stroke="hsl(var(--muted-foreground))" />
                  <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "6px", color: "hsl(var(--foreground))" }} />
                  <Legend />
                  <Line type="monotone" dataKey="calls" stroke="hsl(0, 78%, 50%)" strokeWidth={2} name="Calls" dot={false} />
                  <Line type="monotone" dataKey="sms" stroke="hsl(220, 70%, 50%)" strokeWidth={2} name="SMS" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card data-testid="chart-direction-breakdown">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Call Direction Breakdown</CardTitle>
          </CardHeader>
          <CardContent>
            {analytics.summary.totalCalls === 0 ? (
              <div className="h-48 flex items-center justify-center text-sm text-muted-foreground">No calls in selected period</div>
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                  <Pie
                    data={analytics.directionBreakdown}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={80}
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  >
                    <Cell fill="hsl(140, 60%, 45%)" />
                    <Cell fill="hsl(220, 70%, 50%)" />
                  </Pie>
                  <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "6px", color: "hsl(var(--foreground))" }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card data-testid="chart-results">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Call Results Distribution</CardTitle>
          </CardHeader>
          <CardContent>
            {analytics.resultDistribution.length === 0 ? (
              <div className="h-48 flex items-center justify-center text-sm text-muted-foreground">No data</div>
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={analytics.resultDistribution} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis type="number" tick={{ fontSize: 10 }} stroke="hsl(var(--muted-foreground))" />
                  <YAxis dataKey="name" type="category" width={100} tick={{ fontSize: 10 }} stroke="hsl(var(--muted-foreground))" />
                  <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "6px", color: "hsl(var(--foreground))" }} />
                  <Bar dataKey="value" fill="hsl(0, 78%, 50%)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card data-testid="chart-hourly">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Calls by Hour of Day</CardTitle>
          </CardHeader>
          <CardContent>
            {analytics.hourlyDistribution.every(h => h.calls === 0) ? (
              <div className="h-48 flex items-center justify-center text-sm text-muted-foreground">No data</div>
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={analytics.hourlyDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="hour"
                    tick={{ fontSize: 10 }}
                    stroke="hsl(var(--muted-foreground))"
                    tickFormatter={(h) => {
                      if (h === 0) return "12a";
                      if (h < 12) return `${h}a`;
                      if (h === 12) return "12p";
                      return `${h - 12}p`;
                    }}
                  />
                  <YAxis tick={{ fontSize: 10 }} stroke="hsl(var(--muted-foreground))" />
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "6px", color: "hsl(var(--foreground))" }}
                    labelFormatter={(h: number) => {
                      if (h === 0) return "12:00 AM";
                      if (h < 12) return `${h}:00 AM`;
                      if (h === 12) return "12:00 PM";
                      return `${h - 12}:00 PM`;
                    }}
                  />
                  <Bar dataKey="calls" fill="hsl(220, 70%, 50%)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
