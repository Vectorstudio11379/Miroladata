import { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";

type WidgetCallInfo = {
  telephonySessionId?: string;
  direction: string;
  fromNumber: string;
  toNumber: string;
  status: string;
  startTime?: number;
  isOnHold?: boolean;
  isMuted?: boolean;
};

type RcSoftphoneContextType = {
  isWidgetReady: boolean;
  isWidgetLoggedIn: boolean;
  activeWidgetCall: WidgetCallInfo | null;
  dialNumber: (number: string) => void;
  hangupWidgetCall: () => void;
  holdWidgetCall: (hold: boolean) => void;
  muteWidgetCall: (mute: boolean) => void;
};

const RcSoftphoneContext = createContext<RcSoftphoneContextType>({
  isWidgetReady: false,
  isWidgetLoggedIn: false,
  activeWidgetCall: null,
  dialNumber: () => {},
  hangupWidgetCall: () => {},
  holdWidgetCall: () => {},
  muteWidgetCall: () => {},
});

export function useRcSoftphone() {
  return useContext(RcSoftphoneContext);
}

const TRUSTED_ORIGINS = new Set([
  window.location.origin,
  "https://ringcentral.github.io",
  "https://apps.ringcentral.com",
]);

function isTrustedOrigin(origin: string): boolean {
  return TRUSTED_ORIGINS.has(origin) || origin.endsWith(".ringcentral.com");
}

export function RcSoftphoneProvider({ children }: { children: React.ReactNode }) {
  const [isWidgetReady, setIsWidgetReady] = useState(false);
  const [isWidgetLoggedIn, setIsWidgetLoggedIn] = useState(false);
  const [activeWidgetCall, setActiveWidgetCall] = useState<WidgetCallInfo | null>(null);

  useEffect(() => {
    function handleMessage(e: MessageEvent) {
      if (!e.data || !e.data.type) return;
      if (!isTrustedOrigin(e.origin)) return;

      switch (e.data.type) {
        case "rc-adapter-pushAdapterState":
          setIsWidgetReady(true);
          break;

        case "rc-login-status-notify":
          setIsWidgetLoggedIn(e.data.loggedIn === true);
          break;

        case "rc-active-call-notify":
        case "rc-call-start-notify":
          if (e.data.call) {
            setActiveWidgetCall({
              telephonySessionId: e.data.call.telephonySessionId || e.data.call.sessionId,
              direction: e.data.call.direction || "Outbound",
              fromNumber: e.data.call.from?.phoneNumber || e.data.call.from || "",
              toNumber: e.data.call.to?.phoneNumber || e.data.call.to || "",
              status: mapWidgetCallStatus(e.data.call.telephonyStatus || e.data.call.callStatus),
              startTime: e.data.call.startTime ? new Date(e.data.call.startTime).getTime() : Date.now(),
              isOnHold: e.data.call.isOnHold || false,
              isMuted: e.data.call.isOnMute || false,
            });
          }
          break;

        case "rc-call-ring-notify":
          if (e.data.call) {
            setActiveWidgetCall({
              telephonySessionId: e.data.call.telephonySessionId || e.data.call.sessionId,
              direction: e.data.call.direction || "Inbound",
              fromNumber: e.data.call.from?.phoneNumber || e.data.call.from || "",
              toNumber: e.data.call.to?.phoneNumber || e.data.call.to || "",
              status: "Ringing",
              startTime: Date.now(),
              isOnHold: false,
              isMuted: false,
            });
          }
          break;

        case "rc-call-end-notify":
          setActiveWidgetCall(null);
          break;

        case "rc-call-hold-notify":
          setActiveWidgetCall(prev => {
            if (!prev) return null;
            const hold = e.data.call?.isOnHold ?? !prev.isOnHold;
            return { ...prev, isOnHold: hold, status: hold ? "Hold" : "Connected" };
          });
          break;

        case "rc-call-mute-notify":
          setActiveWidgetCall(prev => {
            if (!prev) return null;
            const mute = e.data.call?.isOnMute ?? !prev.isMuted;
            return { ...prev, isMuted: mute };
          });
          break;
      }
    }

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  const getWidgetFrame = useCallback(() => {
    return document.querySelector<HTMLIFrameElement>("#rc-widget-adapter-frame");
  }, []);

  const postToWidget = useCallback((message: any) => {
    const iframe = getWidgetFrame();
    if (iframe?.contentWindow) {
      const targetOrigin = iframe.src ? new URL(iframe.src).origin : "*";
      iframe.contentWindow.postMessage(message, targetOrigin);
    }
  }, [getWidgetFrame]);

  const dialNumber = useCallback((number: string) => {
    postToWidget({
      type: "rc-adapter-new-call",
      phoneNumber: number,
      toCall: true,
    });
    postToWidget({
      type: "rc-adapter-navigate-to",
      path: "/dialer",
    });
  }, [postToWidget]);

  const hangupWidgetCall = useCallback(() => {
    postToWidget({
      type: "rc-adapter-control-call",
      callAction: "hangup",
      telephonySessionId: activeWidgetCall?.telephonySessionId,
    });
  }, [postToWidget, activeWidgetCall]);

  const holdWidgetCall = useCallback((hold: boolean) => {
    postToWidget({
      type: "rc-adapter-control-call",
      callAction: hold ? "hold" : "unhold",
      telephonySessionId: activeWidgetCall?.telephonySessionId,
    });
  }, [postToWidget, activeWidgetCall]);

  const muteWidgetCall = useCallback((mute: boolean) => {
    postToWidget({
      type: "rc-adapter-control-call",
      callAction: mute ? "mute" : "unmute",
      telephonySessionId: activeWidgetCall?.telephonySessionId,
    });
  }, [postToWidget, activeWidgetCall]);

  return (
    <RcSoftphoneContext.Provider
      value={{
        isWidgetReady,
        isWidgetLoggedIn,
        activeWidgetCall,
        dialNumber,
        hangupWidgetCall,
        holdWidgetCall,
        muteWidgetCall,
      }}
    >
      {children}
    </RcSoftphoneContext.Provider>
  );
}

function mapWidgetCallStatus(status: string | undefined): string {
  if (!status) return "Unknown";
  const map: Record<string, string> = {
    "Ringing": "Ringing",
    "CallConnected": "Connected",
    "OnHold": "Hold",
    "NoCall": "Disconnected",
    "Setup": "Setting up...",
    "Proceeding": "Ringing...",
    "Answered": "Connected",
    "Disconnected": "Disconnected",
    "Hold": "Hold",
  };
  return map[status] || status;
}
