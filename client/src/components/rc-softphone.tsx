import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRcSoftphone } from "@/lib/rc-softphone-context";
import { Phone, X, Minimize2, Maximize2 } from "lucide-react";

export function RcSoftphone() {
  const { minimized, setMinimized, isWidgetReady, isLoggedIn, activeWidgetCall } = useRcSoftphone();
  const scriptLoadedRef = useRef(false);
  const [widgetLoaded, setWidgetLoaded] = useState(false);

  const { data: widgetConfig } = useQuery<{ clientId: string; appServer: string }>({
    queryKey: ["/api/ringcentral/widget-config"],
  });

  useEffect(() => {
    if (scriptLoadedRef.current || !widgetConfig?.clientId) return;
    scriptLoadedRef.current = true;

    const redirectUri = `${window.location.origin}/ringcentral-widget-redirect.html`;
    const stylesUri = `${window.location.origin}/rc-widget-styles.css`;

    const script = document.createElement("script");
    script.src = "https://ringcentral.github.io/ringcentral-embeddable/adapter.js?clientId=" +
      encodeURIComponent(widgetConfig.clientId) +
      "&appServer=" + encodeURIComponent(widgetConfig.appServer) +
      "&redirectUri=" + encodeURIComponent(redirectUri) +
      "&stylesUri=" + encodeURIComponent(stylesUri) +
      "&disableMinimize=true" +
      "&disableMessages=true" +
      "&disableContacts=true" +
      "&disableMeeting=true" +
      "&disableGlip=true" +
      "&disableConferenceInvite=true" +
      "&disableConferenceCall=true";
    script.async = true;
    script.onload = () => {
      setWidgetLoaded(true);
    };
    document.body.appendChild(script);

    return () => {};
  }, [widgetConfig]);

  useEffect(() => {
    if (!widgetLoaded) return;
    const interval = setInterval(() => {
      const iframe = document.querySelector<HTMLIFrameElement>("#rc-widget-adapter-frame");
      if (iframe) {
        iframe.style.position = "fixed";
        iframe.style.bottom = "0";
        iframe.style.right = "0";
        iframe.style.width = minimized ? "0px" : "300px";
        iframe.style.height = minimized ? "0px" : "500px";
        iframe.style.border = minimized ? "none" : "1px solid #27272a";
        iframe.style.borderRadius = "0.75rem 0 0 0";
        iframe.style.zIndex = "9998";
        iframe.style.transition = "all 0.3s ease";
        iframe.style.boxShadow = minimized ? "none" : "0 -4px 24px rgba(0,0,0,0.5)";
        iframe.style.overflow = "hidden";
      }
    }, 200);

    return () => clearInterval(interval);
  }, [widgetLoaded, minimized]);

  const hasActiveCall = activeWidgetCall && activeWidgetCall.status !== "ended";
  const callStatusLabel = activeWidgetCall?.status === "ringing" ? "Ringing..." :
    activeWidgetCall?.status === "connected" ? "Connected" :
    activeWidgetCall?.status === "ended" ? "Ended" : "";

  return (
    <>
      <div
        className="fixed bottom-4 right-4 z-[9999] flex flex-col items-end gap-2"
        data-testid="rc-softphone-controls"
      >
        {hasActiveCall && minimized && (
          <div
            className="bg-green-600 text-white px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 cursor-pointer shadow-lg animate-pulse"
            onClick={() => setMinimized(false)}
            data-testid="rc-softphone-call-badge"
          >
            <Phone className="w-3 h-3" />
            {callStatusLabel} · {activeWidgetCall?.toNumber || activeWidgetCall?.fromNumber || "Call"}
          </div>
        )}

        <button
          onClick={() => setMinimized(!minimized)}
          className={`w-12 h-12 rounded-full flex items-center justify-center shadow-lg transition-all ${
            hasActiveCall
              ? "bg-green-600 hover:bg-green-700"
              : isLoggedIn
                ? "bg-red-600 hover:bg-red-700"
                : "bg-zinc-700 hover:bg-zinc-600"
          } text-white`}
          data-testid="rc-softphone-toggle"
          title={minimized ? "Open Softphone" : "Minimize Softphone"}
        >
          {minimized ? (
            <Phone className="w-5 h-5" />
          ) : (
            <Minimize2 className="w-5 h-5" />
          )}
        </button>
      </div>

      {!minimized && (
        <div
          className="fixed bottom-0 right-0 z-[9997] w-[300px]"
          style={{ height: "500px" }}
        >
          <div className="absolute top-0 left-0 right-0 h-8 bg-zinc-950 border-b border-zinc-800 flex items-center justify-between px-3 rounded-tl-xl z-[10000]">
            <span className="text-[10px] font-bold tracking-wider text-red-500 uppercase">
              MIRODATA Phone
            </span>
            <div className="flex items-center gap-1">
              {!isLoggedIn && isWidgetReady && (
                <span className="text-[9px] text-yellow-500">Sign in required</span>
              )}
              {isLoggedIn && (
                <span className="text-[9px] text-green-500 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" />
                  Connected
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
