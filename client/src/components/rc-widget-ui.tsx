import { useState } from "react";
import { useRcWidget } from "@/lib/rc-widget";
import { Phone, PhoneOff, Mic, MicOff, Pause, Play, ChevronUp, ChevronDown } from "lucide-react";

export function RcWidgetFloatingIndicator() {
  const { widgetReady, isLoggedIn, activeWidgetCall } = useRcWidget();
  const [expanded, setExpanded] = useState(false);

  if (!widgetReady && !isLoggedIn) return null;

  const hasCall = !!activeWidgetCall;
  const isConnected = activeWidgetCall?.telephonyStatus === "CallConnected";

  return (
    <div
      className="fixed bottom-4 right-4 z-50"
      data-testid="rc-widget-indicator"
    >
      <button
        onClick={() => setExpanded(!expanded)}
        className={`rounded-full w-10 h-10 flex items-center justify-center shadow-lg transition-colors ${
          hasCall
            ? isConnected
              ? "bg-green-600 hover:bg-green-700"
              : "bg-yellow-600 hover:bg-yellow-700 animate-pulse"
            : isLoggedIn
              ? "bg-zinc-800 hover:bg-zinc-700 border border-green-500/50"
              : "bg-zinc-800 hover:bg-zinc-700 border border-zinc-600"
        }`}
        data-testid="button-widget-toggle"
      >
        <Phone className="w-4 h-4 text-white" />
      </button>

      {isLoggedIn && (
        <span className="absolute top-0 right-0 w-2.5 h-2.5 rounded-full bg-green-500 border border-zinc-900" />
      )}

      {expanded && (
        <div className="absolute bottom-12 right-0 bg-zinc-950 border border-zinc-800 rounded-lg p-3 w-56 shadow-xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-foreground">Browser Phone</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded ${isLoggedIn ? "bg-green-500/20 text-green-500" : "bg-zinc-700 text-zinc-400"}`}>
              {isLoggedIn ? "Ready" : "Loading..."}
            </span>
          </div>
          {hasCall && <WidgetCallControls />}
          {!hasCall && (
            <p className="text-[11px] text-muted-foreground">
              Use the Dialer tab to make browser calls. Audio flows through your computer.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function WidgetCallControls() {
  const { activeWidgetCall, hangup, mute, unmute, hold, unhold } = useRcWidget();
  if (!activeWidgetCall) return null;

  const status = activeWidgetCall.telephonyStatus || "Unknown";

  return (
    <div className="space-y-2">
      <div className="text-xs">
        <span className="text-muted-foreground">Status: </span>
        <span className={
          status === "CallConnected" ? "text-green-500" :
          status === "Ringing" ? "text-yellow-500" :
          "text-foreground"
        }>
          {status === "CallConnected" ? "Connected" : status}
        </span>
      </div>
      {activeWidgetCall.toNumber && (
        <div className="text-[11px] text-muted-foreground truncate">
          To: {activeWidgetCall.toNumber}
        </div>
      )}
      <div className="flex gap-1">
        <button
          onClick={() => activeWidgetCall.muted ? unmute() : mute()}
          className="flex-1 rounded bg-zinc-800 hover:bg-zinc-700 p-1.5 text-xs flex items-center justify-center gap-1"
          data-testid="button-widget-mute"
        >
          {activeWidgetCall.muted ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
        </button>
        <button
          onClick={() => activeWidgetCall.onHold ? unhold() : hold()}
          className="flex-1 rounded bg-zinc-800 hover:bg-zinc-700 p-1.5 text-xs flex items-center justify-center gap-1"
          data-testid="button-widget-hold"
        >
          {activeWidgetCall.onHold ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
        </button>
        <button
          onClick={hangup}
          className="flex-1 rounded bg-red-600 hover:bg-red-700 p-1.5 text-xs flex items-center justify-center gap-1"
          data-testid="button-widget-hangup"
        >
          <PhoneOff className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}
