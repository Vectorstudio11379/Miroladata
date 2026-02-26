import { useState, useRef, useEffect, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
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
  Phone, PhoneCall, PhoneIncoming, PhoneOutgoing, PhoneOff,
  MessageSquare, RefreshCw, Loader2, Link2, Link2Off,
  Send, Clock, BarChart3, Hash, Voicemail, Search, Building2, Users,
} from "lucide-react";
import type { RingcentralCallLog, RingcentralSmsLog, RingcentralVoicemail } from "@shared/schema";

type RCStatus = {
  connected: boolean;
  rcUserId?: string;
  rcExtensionId?: string;
};

type RCPhoneNumber = {
  phoneNumber: string;
  usageType: string;
  type: string;
  label?: string;
};

export default function RingCentralPage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState("dialer");

  const { data: status, isLoading: statusLoading } = useQuery<RCStatus>({
    queryKey: ["/api/ringcentral/status"],
  });

  const { data: phoneNumbers, isLoading: phonesLoading } = useQuery<RCPhoneNumber[]>({
    queryKey: ["/api/ringcentral/phone-numbers"],
    enabled: status?.connected === true,
  });

  const [connecting, setConnecting] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      if (popupRef.current && !popupRef.current.closed) popupRef.current.close();
    };
  }, []);

  const connectMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("GET", "/api/ringcentral/auth-url");
      const data = await res.json();

      const w = 600, h = 700;
      const left = window.screenX + (window.outerWidth - w) / 2;
      const top = window.screenY + (window.outerHeight - h) / 2;
      const popup = window.open(data.url, "rc_auth", `width=${w},height=${h},left=${left},top=${top},toolbar=no,menubar=no`);
      if (!popup) throw new Error("Popup blocked. Please allow popups for this site.");

      popupRef.current = popup;
      setConnecting(true);

      return new Promise<void>((resolve, reject) => {
        pollRef.current = setInterval(async () => {
          try {
            if (popup.closed) {
              if (pollRef.current) clearInterval(pollRef.current);
              setConnecting(false);
              reject(new Error("Authorization window was closed"));
              return;
            }
            const popupUrl = popup.location.href;
            if (popupUrl && popupUrl.includes("code=")) {
              if (pollRef.current) clearInterval(pollRef.current);
              const params = new URLSearchParams(new URL(popupUrl).search);
              const code = params.get("code");
              const state = params.get("state");
              popup.close();

              if (code && state) {
                const cbRes = await fetch(`/api/ringcentral/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`);
                if (!cbRes.ok) throw new Error("Failed to complete authorization");
                queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/status"] });
                queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/phone-numbers"] });
                toast({ title: "RingCentral connected successfully" });
              }
              setConnecting(false);
              resolve();
            }
          } catch (e: any) {
            if (e.name === "SecurityError") return;
          }
        }, 500);
      });
    },
    onError: (err: Error) => {
      setConnecting(false);
      if (err.message !== "Authorization window was closed") {
        toast({ title: "Error", description: err.message, variant: "destructive" });
      }
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", "/api/ringcentral/disconnect");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/status"] });
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/phone-numbers"] });
      toast({ title: "RingCentral disconnected" });
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const [reconnecting, setReconnecting] = useState(false);
  const handleReconnect = async () => {
    setReconnecting(true);
    try {
      await apiRequest("DELETE", "/api/ringcentral/disconnect");
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/status"] });
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/phone-numbers"] });
      connectMutation.mutate();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setReconnecting(false);
    }
  };

  const defaultNumber = phoneNumbers?.[0]?.phoneNumber || "";

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-ringcentral-title">
            <Phone className="w-6 h-6 text-primary" />
            RingCentral
          </h1>
          <p className="text-muted-foreground text-sm mt-1">Manage calls, SMS, and phone integrations</p>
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
          <TabsList data-testid="tabs-ringcentral">
            <TabsTrigger value="dialer" data-testid="tab-dialer">
              <PhoneCall className="w-4 h-4 mr-1" />
              Dialer
            </TabsTrigger>
            <TabsTrigger value="call-logs" data-testid="tab-call-logs">
              <Phone className="w-4 h-4 mr-1" />
              Call Logs
            </TabsTrigger>
            <TabsTrigger value="sms" data-testid="tab-sms">
              <MessageSquare className="w-4 h-4 mr-1" />
              SMS
            </TabsTrigger>
            <TabsTrigger value="voicemail" data-testid="tab-voicemail">
              <Voicemail className="w-4 h-4 mr-1" />
              Voicemail
            </TabsTrigger>
            <TabsTrigger value="stats" data-testid="tab-stats">
              <BarChart3 className="w-4 h-4 mr-1" />
              Stats
            </TabsTrigger>
          </TabsList>

          <TabsContent value="dialer">
            <DialerTab defaultNumber={defaultNumber} phoneNumbers={phoneNumbers || []} />
          </TabsContent>

          <TabsContent value="call-logs">
            <CallLogsTab />
          </TabsContent>

          <TabsContent value="sms">
            <SmsTab defaultNumber={defaultNumber} phoneNumbers={phoneNumbers || []} />
          </TabsContent>

          <TabsContent value="voicemail">
            <VoicemailTab />
          </TabsContent>

          <TabsContent value="stats">
            <StatsTab />
          </TabsContent>
        </Tabs>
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
          ) : (
            <Link2Off className="w-4 h-4 text-muted-foreground" />
          )}
          Connection Status
        </CardTitle>
      </CardHeader>
      <CardContent>
        {status?.connected ? (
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
              Connect your RingCentral account to make calls, send SMS, and sync call logs.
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

function DialerTab({ defaultNumber, phoneNumbers }: { defaultNumber: string; phoneNumbers: RCPhoneNumber[] }) {
  const { toast } = useToast();
  const [fromNumber, setFromNumber] = useState(defaultNumber);
  const [toNumber, setToNumber] = useState("");

  const callMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/ringcentral/call", { fromNumber, toNumber });
    },
    onSuccess: () => {
      toast({ title: "Call initiated", description: `Calling ${toNumber}...` });
    },
    onError: (err: Error) => toast({ title: "Call failed", description: err.message, variant: "destructive" }),
  });

  const dialPad = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

  const appendDigit = (digit: string) => {
    setToNumber(prev => prev + digit);
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Card data-testid="card-dialer">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <PhoneCall className="w-4 h-4" />
            Make a Call
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label>From Number</Label>
            {phoneNumbers.length > 0 ? (
              <Select value={fromNumber} onValueChange={setFromNumber}>
                <SelectTrigger data-testid="select-from-number">
                  <SelectValue placeholder="Select number" />
                </SelectTrigger>
                <SelectContent>
                  {phoneNumbers.map((pn, idx) => (
                    <SelectItem key={idx} value={pn.phoneNumber}>
                      {pn.phoneNumber} {pn.label ? `(${pn.label})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                value={fromNumber}
                onChange={(e) => setFromNumber(e.target.value)}
                placeholder="Your phone number"
                data-testid="input-from-number"
              />
            )}
          </div>

          <div>
            <Label>To Number</Label>
            <Input
              value={toNumber}
              onChange={(e) => setToNumber(e.target.value)}
              placeholder="Enter phone number"
              data-testid="input-to-number"
            />
          </div>

          <div className="grid grid-cols-3 gap-2 max-w-[240px] mx-auto">
            {dialPad.map(digit => (
              <Button
                key={digit}
                variant="outline"
                size="lg"
                onClick={() => appendDigit(digit)}
                data-testid={`button-dial-${digit}`}
              >
                {digit}
              </Button>
            ))}
          </div>

          <div className="flex gap-2">
            <Button
              className="flex-1"
              onClick={() => callMutation.mutate()}
              disabled={!toNumber || callMutation.isPending}
              data-testid="button-call"
            >
              {callMutation.isPending ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <PhoneCall className="w-4 h-4 mr-2" />
              )}
              Call
            </Button>
            <Button
              variant="outline"
              onClick={() => setToNumber("")}
              data-testid="button-clear"
            >
              Clear
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card data-testid="card-quick-info">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Phone className="w-4 h-4" />
            How It Works
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="text-sm text-muted-foreground space-y-2">
            <p>RingOut calls work in two steps:</p>
            <ol className="list-decimal list-inside space-y-1">
              <li>RingCentral calls your <strong>From Number</strong></li>
              <li>Once you answer, it connects you to the <strong>To Number</strong></li>
            </ol>
            <p className="mt-3">You can also enter numbers manually or use the dial pad.</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function CallLogsTab() {
  const { toast } = useToast();
  const [filterDirection, setFilterDirection] = useState("all");
  const [filterDateRange, setFilterDateRange] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const { data: callLogs, isLoading } = useQuery<RingcentralCallLog[]>({
    queryKey: ["/api/ringcentral/call-logs"],
  });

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
    let filtered = callLogs;

    if (filterDirection !== "all") {
      filtered = filtered.filter(l => l.direction === filterDirection);
    }

    if (filterDateRange !== "all") {
      const now = new Date();
      let cutoff: Date;
      if (filterDateRange === "today") {
        cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      } else if (filterDateRange === "7days") {
        cutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      } else {
        cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      }
      filtered = filtered.filter(l => l.startTime && new Date(l.startTime) >= cutoff);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(l =>
        (l.fromNumber && l.fromNumber.toLowerCase().includes(q)) ||
        (l.toNumber && l.toNumber.toLowerCase().includes(q)) ||
        (l.contactName && l.contactName.toLowerCase().includes(q))
      );
    }

    return filtered;
  }, [callLogs, filterDirection, filterDateRange, searchQuery]);

  function formatDuration(seconds: number | null | undefined): string {
    if (!seconds) return "-";
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  }

  function formatDate(dateStr: string | Date | null | undefined): string {
    if (!dateStr) return "-";
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  }

  function resultBadgeVariant(result: string | null | undefined): "default" | "secondary" | "destructive" | "outline" {
    if (!result) return "outline";
    if (result.toLowerCase().includes("missed") || result.toLowerCase().includes("no answer")) return "destructive";
    if (result.toLowerCase().includes("voicemail")) return "secondary";
    return "outline";
  }

  return (
    <Card data-testid="card-call-logs">
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <CardTitle className="text-base">Call Log</CardTitle>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search phone or contact..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 w-[200px]"
                data-testid="input-rc-search"
              />
            </div>
            <Select value={filterDirection} onValueChange={setFilterDirection}>
              <SelectTrigger className="w-[130px]" data-testid="filter-rc-direction">
                <SelectValue placeholder="Direction" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Directions</SelectItem>
                <SelectItem value="Inbound">Inbound</SelectItem>
                <SelectItem value="Outbound">Outbound</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filterDateRange} onValueChange={setFilterDateRange}>
              <SelectTrigger className="w-[130px]" data-testid="filter-rc-date-range">
                <SelectValue placeholder="Date Range" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Time</SelectItem>
                <SelectItem value="today">Today</SelectItem>
                <SelectItem value="7days">Last 7 Days</SelectItem>
                <SelectItem value="30days">Last 30 Days</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              onClick={() => syncMutation.mutate()}
              disabled={syncMutation.isPending}
              data-testid="button-sync-calls"
            >
              {syncMutation.isPending ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4 mr-2" />
              )}
              Sync Now
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        ) : !filteredLogs.length ? (
          <div className="text-center py-12">
            <Phone className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">{searchQuery || filterDirection !== "all" || filterDateRange !== "all" ? "No matching calls found" : "No call logs found"}</p>
            {!searchQuery && filterDirection === "all" && filterDateRange === "all" && (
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
            )}
          </div>
        ) : (
          <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Direction</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Linked</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead>Recording</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLogs.map(log => (
                  <TableRow key={log.id} data-testid={`row-rc-call-${log.id}`}>
                    <TableCell className="text-sm whitespace-nowrap" data-testid={`text-rc-call-date-${log.id}`}>
                      {formatDate(log.startTime)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={log.direction === "Inbound" ? "default" : "secondary"}
                        data-testid={`badge-rc-direction-${log.id}`}
                      >
                        {log.direction === "Inbound" ? (
                          <PhoneIncoming className="w-3 h-3 mr-1" />
                        ) : (
                          <PhoneOutgoing className="w-3 h-3 mr-1" />
                        )}
                        {log.direction}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm" data-testid={`text-rc-from-${log.id}`}>
                      {log.fromNumber || "-"}
                    </TableCell>
                    <TableCell className="text-sm" data-testid={`text-rc-to-${log.id}`}>
                      {log.toNumber || "-"}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {log.contactName || "-"}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-0.5">
                        {log.linkedSetterId && (
                          <Badge variant="outline" className="text-xs whitespace-nowrap" data-testid={`badge-linked-setter-${log.id}`}>
                            <Users className="w-3 h-3 mr-1" />
                            Setter #{log.linkedSetterId}
                          </Badge>
                        )}
                        {log.linkedAccountId && (
                          <Badge variant="outline" className="text-xs whitespace-nowrap" data-testid={`badge-linked-account-${log.id}`}>
                            <Building2 className="w-3 h-3 mr-1" />
                            Account #{log.linkedAccountId}
                          </Badge>
                        )}
                        {log.linkedPartnerId && (
                          <Badge variant="outline" className="text-xs whitespace-nowrap" data-testid={`badge-linked-partner-${log.id}`}>
                            <Link2 className="w-3 h-3 mr-1" />
                            Partner #{log.linkedPartnerId}
                          </Badge>
                        )}
                        {!log.linkedSetterId && !log.linkedAccountId && !log.linkedPartnerId && (
                          <span className="text-xs text-muted-foreground">-</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm" data-testid={`text-rc-duration-${log.id}`}>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-muted-foreground" />
                        {formatDuration(log.duration)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Badge variant={resultBadgeVariant(log.result)} data-testid={`badge-rc-result-${log.id}`}>
                        {log.result || "Unknown"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {log.recordingUrl ? (
                        <audio controls preload="none" className="h-8 max-w-[180px]" data-testid={`audio-recording-${log.id}`}>
                          <source src={`/api/ringcentral/recordings/${log.id}/audio`} />
                        </audio>
                      ) : (
                        <span className="text-xs text-muted-foreground">-</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SmsTab({ defaultNumber, phoneNumbers }: { defaultNumber: string; phoneNumbers: RCPhoneNumber[] }) {
  const { toast } = useToast();
  const [fromNumber, setFromNumber] = useState(defaultNumber);
  const [toNumber, setToNumber] = useState("");
  const [messageText, setMessageText] = useState("");

  const { data: smsLogs, isLoading } = useQuery<RingcentralSmsLog[]>({
    queryKey: ["/api/ringcentral/sms-logs"],
  });

  const sendMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/ringcentral/sms", { fromNumber, toNumber, text: messageText });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/sms-logs"] });
      toast({ title: "SMS sent" });
      setMessageText("");
      setToNumber("");
    },
    onError: (err: Error) => toast({ title: "SMS failed", description: err.message, variant: "destructive" }),
  });

  function formatDate(dateStr: string | Date | null | undefined): string {
    if (!dateStr) return "-";
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Card data-testid="card-sms-compose">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Send className="w-4 h-4" />
            Send SMS
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label>From Number</Label>
            {phoneNumbers.length > 0 ? (
              <Select value={fromNumber} onValueChange={setFromNumber}>
                <SelectTrigger data-testid="select-sms-from">
                  <SelectValue placeholder="Select number" />
                </SelectTrigger>
                <SelectContent>
                  {phoneNumbers.map((pn, idx) => (
                    <SelectItem key={idx} value={pn.phoneNumber}>
                      {pn.phoneNumber} {pn.label ? `(${pn.label})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                value={fromNumber}
                onChange={(e) => setFromNumber(e.target.value)}
                placeholder="Your phone number"
                data-testid="input-sms-from"
              />
            )}
          </div>

          <div>
            <Label>To Number</Label>
            <Input
              value={toNumber}
              onChange={(e) => setToNumber(e.target.value)}
              placeholder="Recipient phone number"
              data-testid="input-sms-to"
            />
          </div>

          <div>
            <Label>Message</Label>
            <Textarea
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder="Type your message..."
              className="resize-none"
              rows={4}
              data-testid="textarea-sms-message"
            />
          </div>

          <Button
            className="w-full"
            onClick={() => sendMutation.mutate()}
            disabled={!toNumber || !messageText || sendMutation.isPending}
            data-testid="button-send-sms"
          >
            {sendMutation.isPending ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Send className="w-4 h-4 mr-2" />
            )}
            Send SMS
          </Button>
        </CardContent>
      </Card>

      <Card data-testid="card-sms-history">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base flex items-center gap-2">
              <MessageSquare className="w-4 h-4" />
              SMS History
            </CardTitle>
            <SyncSmsButton />
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full" />)}
            </div>
          ) : !smsLogs?.length ? (
            <div className="text-center py-8">
              <MessageSquare className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">No SMS history</p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[500px] overflow-y-auto">
              {smsLogs.map(sms => (
                <div
                  key={sms.id}
                  className="border rounded-md p-3 space-y-1"
                  data-testid={`card-sms-${sms.id}`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <Badge
                      variant={sms.direction === "Inbound" ? "default" : "secondary"}
                      data-testid={`badge-sms-direction-${sms.id}`}
                    >
                      {sms.direction === "Inbound" ? (
                        <PhoneIncoming className="w-3 h-3 mr-1" />
                      ) : (
                        <PhoneOutgoing className="w-3 h-3 mr-1" />
                      )}
                      {sms.direction}
                    </Badge>
                    <span className="text-xs text-muted-foreground">{formatDate(sms.sentAt)}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {sms.fromNumber} &rarr; {sms.toNumber}
                    {sms.contactName && <span className="ml-2">({sms.contactName})</span>}
                  </div>
                  <p className="text-sm" data-testid={`text-sms-content-${sms.id}`}>{sms.messageText}</p>
                  {sms.status && (
                    <Badge variant="outline" className="text-xs" data-testid={`badge-sms-status-${sms.id}`}>
                      {sms.status}
                    </Badge>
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

function VoicemailTab() {
  const { toast } = useToast();

  const { data: voicemails, isLoading } = useQuery<RingcentralVoicemail[]>({
    queryKey: ["/api/ringcentral/voicemails"],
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

function StatsTab() {
  const { data: callLogs, isLoading: callsLoading } = useQuery<RingcentralCallLog[]>({
    queryKey: ["/api/ringcentral/call-logs"],
  });

  const { data: smsLogs, isLoading: smsLoading } = useQuery<RingcentralSmsLog[]>({
    queryKey: ["/api/ringcentral/sms-logs"],
  });

  const stats = useMemo(() => {
    if (!callLogs) return null;

    const totalCalls = callLogs.length;
    const inbound = callLogs.filter(c => c.direction === "Inbound").length;
    const outbound = callLogs.filter(c => c.direction === "Outbound").length;
    const totalDuration = callLogs.reduce((sum, c) => sum + (c.duration || 0), 0);
    const avgDuration = totalCalls > 0 ? Math.round(totalDuration / totalCalls) : 0;
    const completed = callLogs.filter(c => c.result?.toLowerCase().includes("accept") || c.result?.toLowerCase().includes("call connected")).length;
    const missed = callLogs.filter(c => c.result?.toLowerCase().includes("missed") || c.result?.toLowerCase().includes("no answer")).length;
    const voicemail = callLogs.filter(c => c.result?.toLowerCase().includes("voicemail")).length;

    const resultBreakdown: Record<string, number> = {};
    callLogs.forEach(c => {
      const r = c.result || "Unknown";
      resultBreakdown[r] = (resultBreakdown[r] || 0) + 1;
    });

    return {
      totalCalls,
      inbound,
      outbound,
      totalDuration,
      avgDuration,
      completed,
      missed,
      voicemail,
      totalSms: smsLogs?.length || 0,
      resultBreakdown,
    };
  }, [callLogs, smsLogs]);

  function formatDuration(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  }

  if (callsLoading || smsLoading) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
        {[1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-24" />)}
      </div>
    );
  }

  if (!stats) return null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
        <Card data-testid="stat-rc-total-calls">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <Phone className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground font-medium">Total Calls</span>
            </div>
            <p className="text-2xl font-bold">{stats.totalCalls}</p>
          </CardContent>
        </Card>
        <Card data-testid="stat-rc-inbound">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <PhoneIncoming className="w-4 h-4 text-green-500" />
              <span className="text-xs text-muted-foreground font-medium">Inbound</span>
            </div>
            <p className="text-2xl font-bold text-green-500">{stats.inbound}</p>
          </CardContent>
        </Card>
        <Card data-testid="stat-rc-outbound">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <PhoneOutgoing className="w-4 h-4 text-blue-500" />
              <span className="text-xs text-muted-foreground font-medium">Outbound</span>
            </div>
            <p className="text-2xl font-bold text-blue-500">{stats.outbound}</p>
          </CardContent>
        </Card>
        <Card data-testid="stat-rc-avg-duration">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <Clock className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground font-medium">Avg Duration</span>
            </div>
            <p className="text-2xl font-bold">{formatDuration(stats.avgDuration)}</p>
          </CardContent>
        </Card>
        <Card data-testid="stat-rc-total-sms">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <MessageSquare className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground font-medium">Total SMS</span>
            </div>
            <p className="text-2xl font-bold">{stats.totalSms}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card data-testid="stat-rc-call-results">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Hash className="w-4 h-4" />
              Call Results
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(stats.resultBreakdown).map(([result, count]) => (
                <Badge key={result} variant="secondary" className="text-xs" data-testid={`badge-result-${result}`}>
                  {result}: {count}
                </Badge>
              ))}
              {Object.keys(stats.resultBreakdown).length === 0 && (
                <span className="text-xs text-muted-foreground">No data</span>
              )}
            </div>
          </CardContent>
        </Card>

        <Card data-testid="stat-rc-summary">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <BarChart3 className="w-4 h-4" />
              Summary
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Completed Calls</span>
              <Badge variant="outline">{stats.completed}</Badge>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Missed Calls</span>
              <Badge variant="outline">{stats.missed}</Badge>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Voicemail</span>
              <Badge variant="outline">{stats.voicemail}</Badge>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Total Call Time</span>
              <Badge variant="outline">{formatDuration(stats.totalDuration)}</Badge>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
