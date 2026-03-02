import { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { useQuery } from "@tanstack/react-query";

interface WidgetCallState {
  telephonySessionId?: string;
  direction?: string;
  fromNumber?: string;
  toNumber?: string;
  telephonyStatus?: string;
  startTime?: number;
  recordingActive?: boolean;
  onHold?: boolean;
  muted?: boolean;
}

interface RcWidgetContextType {
  widgetReady: boolean;
  isLoggedIn: boolean;
  activeWidgetCall: WidgetCallState | null;
  callMode: "widget" | "ringout";
  setCallMode: (mode: "widget" | "ringout") => void;
  dial: (number: string) => boolean;
  hangup: () => void;
  mute: () => void;
  unmute: () => void;
  hold: () => void;
  unhold: () => void;
  widgetEvents: string[];
  widgetError: string | null;
  micPermission: "granted" | "denied" | "prompt" | "unknown";
  checkMicPermission: () => Promise<void>;
  rcConnected: boolean;
  webPhoneStatus: string;
  widgetAuthFailed: boolean;
}

const RcWidgetContext = createContext<RcWidgetContextType>({
  widgetReady: false,
  isLoggedIn: false,
  activeWidgetCall: null,
  callMode: "widget",
  setCallMode: () => {},
  dial: () => false,
  hangup: () => {},
  mute: () => {},
  unmute: () => {},
  hold: () => {},
  unhold: () => {},
  widgetEvents: [],
  widgetError: null,
  micPermission: "unknown",
  checkMicPermission: async () => {},
  rcConnected: false,
  webPhoneStatus: "unknown",
  widgetAuthFailed: false,
});

export function useRcWidget() {
  return useContext(RcWidgetContext);
}

export function RcWidgetProvider({ children }: { children: React.ReactNode }) {
  const [widgetReady, setWidgetReady] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [activeWidgetCall, setActiveWidgetCall] = useState<WidgetCallState | null>(null);
  const [callMode, setCallMode] = useState<"widget" | "ringout">("widget");
  const [widgetEvents, setWidgetEvents] = useState<string[]>([]);
  const [widgetError, setWidgetError] = useState<string | null>(null);
  const [micPermission, setMicPermission] = useState<"granted" | "denied" | "prompt" | "unknown">("unknown");
  const [webPhoneStatus, setWebPhoneStatus] = useState("unknown");
  const [widgetAuthFailed, setWidgetAuthFailed] = useState(false);
  const mediaTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tokenRefreshRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const widgetFrameRef = useRef<HTMLIFrameElement | null>(null);
  const loginAttemptedRef = useRef(false);
  const scriptLoadedRef = useRef(false);
  const activeCallRef = useRef<WidgetCallState | null>(null);

  const { data: rcStatus } = useQuery<{ connected: boolean }>({
    queryKey: ["/api/ringcentral/status"],
  });
  const rcConnected = rcStatus?.connected === true;

  const loginRetryRef = useRef(0);

  const { data: tokenData, refetch: refetchToken } = useQuery<{
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    refreshTokenExpiresIn: number;
    appServer: string;
    clientId: string;
    ownerId: string;
  }>({
    queryKey: ["/api/ringcentral/widget-token"],
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 5 * 60 * 1000,
    enabled: rcConnected,
  });

  const addEvent = useCallback((msg: string) => {
    const ts = new Date().toLocaleTimeString();
    console.log(`[RC WIDGET] ${msg}`);
    setWidgetEvents(prev => [`${ts}: ${msg}`, ...prev].slice(0, 30));
  }, []);

  const postToWidget = useCallback((message: any) => {
    const iframe = document.querySelector("#rc-widget-adapter-frame") as HTMLIFrameElement;
    if (iframe?.contentWindow) {
      iframe.contentWindow.postMessage(message, "https://apps.ringcentral.com");
    }
  }, []);

  const injectToken = useCallback((token: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    refreshTokenExpiresIn: number;
    ownerId: string;
  }) => {
    const tokenObj = {
      access_token: token.accessToken,
      token_type: "bearer",
      expires_in: token.expiresIn,
      refresh_token: token.refreshToken,
      refresh_token_expires_in: token.refreshTokenExpiresIn,
      owner_id: token.ownerId,
    };

    const rcAdapter = (window as any).RCAdapter;
    if (rcAdapter && typeof rcAdapter.login === "function") {
      addEvent("Injecting token via RCAdapter.login() (with refresh_token)...");
      rcAdapter.login(tokenObj);
    } else {
      addEvent("RCAdapter not available, using postMessage (with refresh_token)...");
      postToWidget({
        type: "rc-adapter-login",
        ...tokenObj,
      });
    }
  }, [addEvent, postToWidget]);

  const checkMicPermission = useCallback(async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setMicPermission("denied");
        return;
      }
      const result = await navigator.permissions.query({ name: "microphone" as PermissionName });
      setMicPermission(result.state as "granted" | "denied" | "prompt");
    } catch {
      setMicPermission("unknown");
    }
  }, []);

  const webPhoneReady = webPhoneStatus === "connected" || webPhoneStatus === "unknown";

  const dial = useCallback((number: string): boolean => {
    if (!widgetReady || !isLoggedIn) {
      addEvent("Widget not ready for browser call");
      return false;
    }
    if (webPhoneStatus === "disconnected" || webPhoneStatus === "failed") {
      addEvent(`WebPhone SIP not ready (status: ${webPhoneStatus}) — cannot place call`);
      return false;
    }
    addEvent(`Dialing ${number.replace(/(\d{3})\d{4}(\d+)/, "$1****$2")}`);
    const callState: WidgetCallState = { toNumber: number, telephonyStatus: "Dialing", startTime: Date.now() };
    setActiveWidgetCall(callState);
    activeCallRef.current = callState;
    setWidgetError(null);
    postToWidget({
      type: "rc-adapter-new-call",
      phoneNumber: number,
      toCall: true,
    });

    mediaTimeoutRef.current = setTimeout(() => {
      if (activeCallRef.current?.telephonyStatus !== "CallConnected") {
        addEvent("MEDIA TIMEOUT: No audio within 15s — auto-hanging up");
        hangup();
        setWidgetError("Audio could not connect within 15 seconds. This may happen if you called a company/queue number (hold music), or if your microphone is blocked.");
        setActiveWidgetCall(null);
        activeCallRef.current = null;
      }
    }, 15000);
    return true;
  }, [widgetReady, isLoggedIn, webPhoneStatus, addEvent, postToWidget]);

  const hangup = useCallback(() => {
    if (mediaTimeoutRef.current) {
      clearTimeout(mediaTimeoutRef.current);
      mediaTimeoutRef.current = null;
    }
    postToWidget({ type: "rc-adapter-control-call", callAction: "hangup" });
    addEvent("Hangup sent");
  }, [postToWidget, addEvent]);

  const mute = useCallback(() => {
    postToWidget({ type: "rc-adapter-control-call", callAction: "mute" });
    addEvent("Mute sent");
  }, [postToWidget, addEvent]);

  const unmute = useCallback(() => {
    postToWidget({ type: "rc-adapter-control-call", callAction: "unmute" });
    addEvent("Unmute sent");
  }, [postToWidget, addEvent]);

  const hold = useCallback(() => {
    postToWidget({ type: "rc-adapter-control-call", callAction: "hold" });
    addEvent("Hold sent");
  }, [postToWidget, addEvent]);

  const unhold = useCallback(() => {
    postToWidget({ type: "rc-adapter-control-call", callAction: "unhold" });
    addEvent("Unhold sent");
  }, [postToWidget, addEvent]);

  useEffect(() => {
    if (!tokenData?.accessToken || !tokenData?.clientId || scriptLoadedRef.current) return;
    scriptLoadedRef.current = true;

    addEvent("Loading RingCentral Embeddable Widget...");

    const script = document.createElement("script");
    script.src = `https://apps.ringcentral.com/integration/ringcentral-embeddable/latest/adapter.js?clientId=${tokenData.clientId}&appServer=${encodeURIComponent(tokenData.appServer)}&disableLoginPopup=1&defaultDirection=0&closed=1`;
    script.async = true;
    script.id = "rc-widget-adapter-script";
    document.body.appendChild(script);

    script.onload = () => {
      addEvent("Adapter script loaded");
    };

    return () => {
      const existing = document.getElementById("rc-widget-adapter-script");
      if (existing) existing.remove();
      const frame = document.getElementById("rc-widget-adapter-frame");
      if (frame) frame.remove();
      const toggle = document.querySelector(".rc-widget-toggle");
      if (toggle) toggle.remove();
    };
  }, [tokenData?.accessToken, tokenData?.clientId, addEvent]);

  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (!e.data || !e.data.type) return;
      const { type, ...payload } = e.data;

      switch (type) {
        case "rc-adapter-pushAdapterState": {
          addEvent("Widget adapter ready");
          setWidgetReady(true);
          break;
        }
        case "rc-login-status-notify": {
          const loggedIn = payload.loggedIn;
          setIsLoggedIn(loggedIn);
          addEvent(`Login status: ${loggedIn ? "logged in ✓" : "logged out"}`);

          if (loggedIn) {
            loginRetryRef.current = 0;
            loginAttemptedRef.current = true;
            setWidgetAuthFailed(false);
            setWidgetError(null);
          }

          if (!loggedIn && tokenData?.accessToken && loginRetryRef.current < 3) {
            loginRetryRef.current += 1;
            const attempt = loginRetryRef.current;
            const delay = attempt === 1 ? 2000 : 4000;
            addEvent(`Token injection attempt ${attempt}/3 (in ${delay}ms, with refresh_token)...`);
            setTimeout(() => {
              injectToken({
                accessToken: tokenData.accessToken,
                refreshToken: tokenData.refreshToken || "",
                expiresIn: tokenData.expiresIn,
                refreshTokenExpiresIn: tokenData.refreshTokenExpiresIn || 604800,
                ownerId: tokenData.ownerId || "",
              });
            }, delay);
          } else if (!loggedIn && loginRetryRef.current >= 3) {
            addEvent("Token injection failed after 3 attempts — browser calling unavailable");
            setWidgetAuthFailed(true);
            setWidgetError("Browser phone could not authenticate. Your numbers do not support RingOut as fallback. Please check RingCentral app settings.");
          }
          break;
        }
        case "rc-call-ring-notify": {
          addEvent(`Ring: ${payload.call?.direction || "?"} call`);
          setActiveWidgetCall(prev => {
            const updated = { ...prev, telephonyStatus: "Ringing", direction: payload.call?.direction };
            activeCallRef.current = updated;
            return updated;
          });
          break;
        }
        case "rc-call-start-notify": {
          addEvent(`Call started: ${payload.call?.telephonyStatus || "unknown"}`);
          setActiveWidgetCall(prev => {
            const updated = {
              ...prev,
              telephonySessionId: payload.call?.telephonySessionId,
              telephonyStatus: payload.call?.telephonyStatus || "Started",
              fromNumber: payload.call?.from?.phoneNumber,
              toNumber: payload.call?.to?.phoneNumber,
              startTime: Date.now(),
            };
            activeCallRef.current = updated;
            return updated;
          });
          break;
        }
        case "rc-active-call-notify": {
          const call = payload.call;
          if (call) {
            const status = call.telephonyStatus || "Unknown";
            addEvent(`Active call: status=${status}`);

            if (status === "CallConnected" && mediaTimeoutRef.current) {
              clearTimeout(mediaTimeoutRef.current);
              mediaTimeoutRef.current = null;
              addEvent("MEDIA ATTACHED — audio connected ✓");
            }

            setActiveWidgetCall(prev => {
              const updated = {
                ...prev,
                telephonySessionId: call.telephonySessionId,
                telephonyStatus: status,
                onHold: call.onHold || false,
                muted: call.muted || false,
                recordingActive: call.recordingActive || false,
              };
              activeCallRef.current = updated;
              return updated;
            });
          }
          break;
        }
        case "rc-call-end-notify": {
          addEvent("Call ended");
          if (mediaTimeoutRef.current) {
            clearTimeout(mediaTimeoutRef.current);
            mediaTimeoutRef.current = null;
          }
          setActiveWidgetCall(null);
          activeCallRef.current = null;
          break;
        }
        case "rc-webphone-connection-status-notify": {
          const connStatus = payload.connectionStatus || "unknown";
          addEvent(`WebPhone: ${connStatus}`);
          setWebPhoneStatus(connStatus);
          break;
        }
        case "rc-login-popup-notify": {
          addEvent("Widget requested login popup (blocked — injecting token instead)");
          break;
        }
        case "rc-route-changed-notify":
          break;
        default:
          if (type.startsWith("rc-")) {
            addEvent(`Event: ${type}`);
          }
          break;
      }
    };

    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [tokenData?.accessToken, tokenData?.refreshToken, tokenData?.expiresIn, tokenData?.refreshTokenExpiresIn, tokenData?.ownerId, addEvent, postToWidget, injectToken]);

  useEffect(() => {
    if (!tokenData?.expiresIn || !tokenData.accessToken) return;

    const refreshInMs = Math.max(0, (tokenData.expiresIn - 120)) * 1000;
    if (refreshInMs <= 0) return;

    tokenRefreshRef.current = setTimeout(async () => {
      addEvent("Refreshing widget token...");
      const { data } = await refetchToken();
      if (data?.accessToken) {
        injectToken({
          accessToken: data.accessToken,
          refreshToken: data.refreshToken || "",
          expiresIn: data.expiresIn,
          refreshTokenExpiresIn: data.refreshTokenExpiresIn || 604800,
          ownerId: data.ownerId || "",
        });
        addEvent("Token refreshed and re-injected");
      }
    }, refreshInMs);

    return () => {
      if (tokenRefreshRef.current) clearTimeout(tokenRefreshRef.current);
    };
  }, [tokenData?.expiresIn, tokenData?.accessToken, addEvent, refetchToken, injectToken]);

  useEffect(() => {
    checkMicPermission();
  }, [checkMicPermission]);

  useEffect(() => {
    const style = document.createElement("style");
    style.id = "rc-widget-hide-styles";
    style.textContent = `
      #rc-widget-adapter-frame {
        position: fixed !important;
        left: -9999px !important;
        top: -9999px !important;
        width: 1px !important;
        height: 1px !important;
        opacity: 0 !important;
        pointer-events: none !important;
        z-index: -9999 !important;
      }
      [id*="rc-widget"]:not(#rc-widget-adapter-frame),
      [class*="rc-widget"],
      .rc-widget-toggle,
      #rc-widget-adapter-frame-container {
        position: fixed !important;
        left: -9999px !important;
        top: -9999px !important;
        width: 0 !important;
        height: 0 !important;
        max-width: 0 !important;
        max-height: 0 !important;
        opacity: 0 !important;
        pointer-events: none !important;
        overflow: hidden !important;
        clip: rect(0, 0, 0, 0) !important;
        clip-path: inset(50%) !important;
        z-index: -9999 !important;
        visibility: hidden !important;
        display: none !important;
      }
    `;
    document.head.appendChild(style);
    return () => {
      const el = document.getElementById("rc-widget-hide-styles");
      if (el) el.remove();
    };
  }, []);

  return (
    <RcWidgetContext.Provider value={{
      widgetReady,
      isLoggedIn,
      activeWidgetCall,
      callMode,
      setCallMode,
      dial,
      hangup,
      mute,
      unmute,
      hold,
      unhold,
      widgetEvents,
      widgetError,
      micPermission,
      checkMicPermission,
      rcConnected,
      webPhoneStatus,
      widgetAuthFailed,
    }}>
      {children}
    </RcWidgetContext.Provider>
  );
}
