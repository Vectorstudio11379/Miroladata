import { createContext, useContext, useState, useCallback, useEffect } from "react";

export interface WidgetCallInfo {
  telephonySessionId?: string;
  direction?: string;
  fromNumber?: string;
  toNumber?: string;
  startTime?: number;
  status: "ringing" | "connected" | "ended" | "idle";
}

interface RcSoftphoneContextType {
  isWidgetReady: boolean;
  isLoggedIn: boolean;
  activeWidgetCall: WidgetCallInfo | null;
  dialNumber: (phoneNumber: string) => void;
  hangupWidgetCall: () => void;
  muteWidgetCall: (muted: boolean) => void;
  holdWidgetCall: (held: boolean) => void;
  minimized: boolean;
  setMinimized: (v: boolean) => void;
}

const RcSoftphoneContext = createContext<RcSoftphoneContextType>({
  isWidgetReady: false,
  isLoggedIn: false,
  activeWidgetCall: null,
  dialNumber: () => {},
  hangupWidgetCall: () => {},
  muteWidgetCall: () => {},
  holdWidgetCall: () => {},
  minimized: true,
  setMinimized: () => {},
});

export function useRcSoftphone() {
  return useContext(RcSoftphoneContext);
}

function postToWidget(message: any) {
  const iframe = document.querySelector<HTMLIFrameElement>("#rc-widget-adapter-frame");
  if (iframe?.contentWindow) {
    iframe.contentWindow.postMessage(message, "*");
  }
}

export function RcSoftphoneProvider({ children }: { children: React.ReactNode }) {
  const [isWidgetReady, setIsWidgetReady] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [activeWidgetCall, setActiveWidgetCall] = useState<WidgetCallInfo | null>(null);
  const [minimized, setMinimized] = useState(true);

  const dialNumber = useCallback((phoneNumber: string) => {
    const iframe = document.querySelector<HTMLIFrameElement>("#rc-widget-adapter-frame");
    if (!iframe?.contentWindow) {
      console.warn("[RC Softphone] Widget iframe not found, cannot dial");
      return;
    }
    setMinimized(false);
    postToWidget({
      type: "rc-adapter-new-call",
      phoneNumber,
      toCall: true,
    });
  }, []);

  const hangupWidgetCall = useCallback(() => {
    postToWidget({ type: "rc-adapter-control-call", callAction: "hangup" });
  }, []);

  const muteWidgetCall = useCallback((muted: boolean) => {
    postToWidget({ type: "rc-adapter-control-call", callAction: muted ? "mute" : "unmute" });
  }, []);

  const holdWidgetCall = useCallback((held: boolean) => {
    postToWidget({ type: "rc-adapter-control-call", callAction: held ? "hold" : "unhold" });
  }, []);

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (!event.data || typeof event.data !== "object") return;
      const { type, ...data } = event.data;

      switch (type) {
        case "rc-adapter-pushAdapterState":
        case "rc-adapter-syncAdapterState": {
          setIsWidgetReady(true);
          break;
        }
        case "rc-login-status-notify": {
          setIsLoggedIn(data.loggedIn === true);
          break;
        }
        case "rc-active-call-notify": {
          if (data.call) {
            const call = data.call;
            let status: WidgetCallInfo["status"] = "idle";
            if (call.telephonyStatus === "Ringing" || (call.telephonyStatus === "CallConnected" && !call.startTime)) {
              status = "ringing";
            } else if (call.telephonyStatus === "CallConnected") {
              status = "connected";
            } else if (call.telephonyStatus === "NoCall") {
              status = "ended";
            }
            setActiveWidgetCall({
              telephonySessionId: call.telephonySessionId,
              direction: call.direction,
              fromNumber: call.from?.phoneNumber || call.from?.extensionNumber,
              toNumber: call.to?.phoneNumber || call.to?.extensionNumber,
              startTime: call.startTime,
              status,
            });
            if (status === "ended") {
              setTimeout(() => setActiveWidgetCall(null), 3000);
            }
          }
          break;
        }
        case "rc-call-ring-notify": {
          if (data.call) {
            setActiveWidgetCall({
              telephonySessionId: data.call.telephonySessionId,
              direction: data.call.direction,
              fromNumber: data.call.from?.phoneNumber,
              toNumber: data.call.to?.phoneNumber,
              status: "ringing",
            });
          }
          break;
        }
        case "rc-call-start-notify": {
          setActiveWidgetCall(prev => prev ? { ...prev, status: "connected", startTime: Date.now() } : null);
          break;
        }
        case "rc-call-end-notify": {
          setActiveWidgetCall(prev => prev ? { ...prev, status: "ended" } : null);
          setTimeout(() => setActiveWidgetCall(null), 3000);
          break;
        }
        case "rc-call-init-notify": {
          if (data.call) {
            setActiveWidgetCall({
              telephonySessionId: data.call.telephonySessionId,
              direction: data.call.direction,
              fromNumber: data.call.from?.phoneNumber,
              toNumber: data.call.to?.phoneNumber,
              status: "ringing",
            });
          }
          break;
        }
      }
    }

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  return (
    <RcSoftphoneContext.Provider value={{
      isWidgetReady,
      isLoggedIn,
      activeWidgetCall,
      dialNumber,
      hangupWidgetCall,
      muteWidgetCall,
      holdWidgetCall,
      minimized,
      setMinimized,
    }}>
      {children}
    </RcSoftphoneContext.Provider>
  );
}
