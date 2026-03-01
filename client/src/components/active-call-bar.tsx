import { useState, useEffect, useCallback, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useSSE } from "@/hooks/use-sse";
import { useToast } from "@/hooks/use-toast";
import { useRcSoftphone } from "@/lib/rc-softphone-context";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Phone, PhoneOff, Pause, Play, MicOff, Mic, Loader2, Timer, Circle, AlertTriangle, Wrench, Globe } from "lucide-react";

type ActiveCallState = {
  telephonySessionId: string;
  partyId: string;
  status: string;
  direction: string;
  fromNumber: string;
  toNumber: string;
  startedAt: number;
  connectedAt: number | null;
  onHold: boolean;
  muted: boolean;
  recordingActive: boolean;
  otherPartyStatus?: string;
  mediaWarning?: string;
};

function formatDuration(ms: number): string {
  const totalSecs = Math.floor(ms / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function ActiveCallBar() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { activeWidgetCall, hangupWidgetCall, holdWidgetCall, muteWidgetCall } = useRcSoftphone();
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [callDuration, setCallDuration] = useState(0);
  const [holdPending, setHoldPending] = useState(false);
  const [mutePending, setMutePending] = useState(false);
  const [recoverPending, setRecoverPending] = useState(false);
  const [widgetDuration, setWidgetDuration] = useState(0);
  const durationRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const widgetDurationRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const { data: status } = useQuery<{ connected: boolean }>({
    queryKey: ["/api/ringcentral/status"],
  });

  useEffect(() => {
    if (!status?.connected) return;
    fetch("/api/ringcentral/active-call", { credentials: "include" })
      .then(r => r.json())
      .then(data => {
        if (data && data.status && data.status !== "Disconnected") {
          setActiveCall(data);
        }
      })
      .catch(() => {});
  }, [status?.connected]);

  useEffect(() => {
    const isWidgetConnected = activeWidgetCall && (activeWidgetCall.status === "Connected" || activeWidgetCall.status === "Hold");
    if (isWidgetConnected) {
      if (widgetDurationRef.current) clearInterval(widgetDurationRef.current);
      const start = activeWidgetCall.startTime || Date.now();
      widgetDurationRef.current = setInterval(() => {
        setWidgetDuration(Date.now() - start);
      }, 1000);
    } else {
      if (widgetDurationRef.current) clearInterval(widgetDurationRef.current);
      setWidgetDuration(0);
    }
    return () => { if (widgetDurationRef.current) clearInterval(widgetDurationRef.current); };
  }, [activeWidgetCall?.status, activeWidgetCall?.startTime]);

  useEffect(() => {
    if (activeCall?.connectedAt) {
      if (durationRef.current) clearInterval(durationRef.current);
      durationRef.current = setInterval(() => {
        setCallDuration(Date.now() - activeCall.connectedAt!);
      }, 1000);
    } else {
      if (durationRef.current) clearInterval(durationRef.current);
      setCallDuration(0);
    }
    return () => { if (durationRef.current) clearInterval(durationRef.current); };
  }, [activeCall?.connectedAt]);

  const handleCallState = useCallback((data: any) => {
    if (!data?.telephonySessionId) return;
    if (data.status === "Disconnected" || data.status === "Gone") {
      setActiveCall(null);
      return;
    }
    setActiveCall(data);
  }, []);

  useSSE({ rc_call_state: handleCallState });

  const hasWidgetCall = activeWidgetCall && activeWidgetCall.status !== "Disconnected";

  if (hasWidgetCall) {
    const wHold = activeWidgetCall.isOnHold || activeWidgetCall.status === "Hold";
    const wMute = activeWidgetCall.isMuted || false;
    const wStatus = wHold ? "On Hold" : activeWidgetCall.status;
    const wConnected = activeWidgetCall.status === "Connected" || activeWidgetCall.status === "Hold";
    const wDisplayNumber = activeWidgetCall.direction === "Outbound" ? activeWidgetCall.toNumber : activeWidgetCall.fromNumber;

    return (
      <div
        className="w-full bg-green-600 text-white px-4 py-2 flex items-center justify-between cursor-pointer shrink-0"
        onClick={() => setLocation("/ringcentral")}
        data-testid="active-call-bar"
      >
        <div className="flex items-center gap-3">
          <Globe className="w-4 h-4 animate-pulse" />
          <span className="text-sm font-medium">
            {wStatus} · {wDisplayNumber || "Unknown"}
          </span>
          <span className="text-xs bg-green-500/30 px-1.5 py-0.5 rounded">Browser</span>
          {wMute && <span className="text-xs bg-white/20 px-1.5 py-0.5 rounded">Muted</span>}
          {wConnected && widgetDuration > 0 && (
            <span className="text-xs flex items-center gap-1 opacity-80">
              <Timer className="w-3 h-3" />
              {formatDuration(widgetDuration)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          {wConnected && (
            <>
              <Button
                variant="ghost"
                size="icon"
                className="text-white"
                onClick={() => holdWidgetCall(!wHold)}
                data-testid="callbar-hold"
              >
                {wHold ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="text-white"
                onClick={() => muteWidgetCall(!wMute)}
                data-testid="callbar-mute"
              >
                {wMute ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
              </Button>
            </>
          )}
          <Button
            variant="destructive"
            size="icon"
            onClick={() => hangupWidgetCall()}
            data-testid="callbar-hangup"
          >
            <PhoneOff className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>
    );
  }

  if (!activeCall) return null;

  const isConnected = activeCall.status === "Answered" || activeCall.status === "Hold";
  const displayNumber = activeCall.direction === "Outbound" ? activeCall.toNumber : activeCall.fromNumber;
  const hasMediaWarning = !!activeCall.mediaWarning;
  const statusText = activeCall.onHold ? "On Hold" :
    activeCall.status === "Answered" ? "Connected" :
    activeCall.status === "Proceeding" ? "Ringing..." :
    activeCall.status === "Setup" ? "Setting up..." :
    activeCall.status;

  const barBg = hasMediaWarning ? "bg-yellow-600" : "bg-green-600";

  return (
    <div
      className={`w-full ${barBg} text-white px-4 py-2 flex items-center justify-between cursor-pointer shrink-0`}
      onClick={() => setLocation("/admin/ringcentral")}
      data-testid="active-call-bar"
    >
      <div className="flex items-center gap-3">
        {activeCall.onHold ? (
          <Pause className="w-4 h-4 animate-pulse" />
        ) : hasMediaWarning ? (
          <AlertTriangle className="w-4 h-4 animate-pulse" />
        ) : (
          <Phone className="w-4 h-4 animate-pulse" />
        )}
        <span className="text-sm font-medium">
          {statusText} · {displayNumber || "Unknown"}
        </span>
        {activeCall.recordingActive && (
          <span className="text-xs flex items-center gap-1 bg-red-500/30 px-1.5 py-0.5 rounded" data-testid="callbar-recording-indicator">
            <Circle className="w-2 h-2 fill-red-400 text-red-400" />
            REC
          </span>
        )}
        {activeCall.muted && (
          <span className="text-xs bg-white/20 px-1.5 py-0.5 rounded">Muted</span>
        )}
        {isConnected && callDuration > 0 && (
          <span className="text-xs flex items-center gap-1 opacity-80">
            <Timer className="w-3 h-3" />
            {formatDuration(callDuration)}
          </span>
        )}
        {hasMediaWarning && (
          <span className="text-xs bg-yellow-800/50 px-1.5 py-0.5 rounded max-w-[200px] truncate" data-testid="callbar-media-warning">
            {activeCall.mediaWarning}
          </span>
        )}
      </div>
      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
        {hasMediaWarning && (
          <Button
            variant="ghost"
            size="icon"
            className="text-white"
            onClick={async () => {
              setRecoverPending(true);
              try {
                const res = await apiRequest("POST", `/api/ringcentral/call-control/${activeCall.telephonySessionId}/recover`);
                const result = await res.json();
                toast({
                  title: result.success ? "Recovery attempted" : "Recovery failed",
                  description: result.message,
                  variant: result.success ? "default" : "destructive",
                });
                if (result.success) {
                  setActiveCall(prev => prev ? { ...prev, mediaWarning: undefined, onHold: false } : null);
                }
              } catch (err: any) {
                toast({ title: "Recovery failed", description: err.message, variant: "destructive" });
              } finally {
                setRecoverPending(false);
              }
            }}
            disabled={recoverPending}
            data-testid="callbar-fix-audio"
          >
            {recoverPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> :
              <Wrench className="w-3.5 h-3.5" />}
          </Button>
        )}
        {isConnected && (
          <>
            <Button
              variant="ghost"
              size="icon"
              className="text-white"
              onClick={async () => {
                setHoldPending(true);
                try {
                  const action = activeCall.onHold ? "unhold" : "hold";
                  await apiRequest("POST", `/api/ringcentral/call-control/${activeCall.telephonySessionId}/${action}`);
                  setActiveCall(prev => prev ? { ...prev, onHold: !prev.onHold } : null);
                } catch (err: any) {
                  toast({ title: "Hold failed", description: err.message, variant: "destructive" });
                } finally {
                  setHoldPending(false);
                }
              }}
              disabled={holdPending}
              data-testid="callbar-hold"
            >
              {holdPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> :
                activeCall.onHold ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="text-white"
              onClick={async () => {
                setMutePending(true);
                try {
                  const action = activeCall.muted ? "unmute" : "mute";
                  await apiRequest("POST", `/api/ringcentral/call-control/${activeCall.telephonySessionId}/${action}`);
                  setActiveCall(prev => prev ? { ...prev, muted: !prev.muted } : null);
                } catch (err: any) {
                  toast({ title: "Mute failed", description: err.message, variant: "destructive" });
                } finally {
                  setMutePending(false);
                }
              }}
              disabled={mutePending}
              data-testid="callbar-mute"
            >
              {mutePending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> :
                activeCall.muted ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
            </Button>
          </>
        )}
        <Button
          variant="destructive"
          size="icon"
          onClick={async () => {
            try {
              await apiRequest("POST", `/api/ringcentral/call-control/${activeCall.telephonySessionId}/hangup`);
              setActiveCall(null);
            } catch (err: any) {
              toast({ title: "Hangup failed", description: err.message, variant: "destructive" });
            }
          }}
          data-testid="callbar-hangup"
        >
          <PhoneOff className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  );
}
