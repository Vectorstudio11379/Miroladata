import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Phone, Minimize2, Maximize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type WidgetConfig = {
  clientId: string;
  appServer: string;
};

export function RcSoftphone() {
  const [minimized, setMinimized] = useState(true);
  const [hidden, setHidden] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const adapterInjected = useRef(false);

  const { data: config } = useQuery<WidgetConfig>({
    queryKey: ["/api/ringcentral/widget-config"],
  });

  useEffect(() => {
    if (!config?.clientId || adapterInjected.current) return;
    adapterInjected.current = true;

    const redirectUri = `${window.location.origin}/ringcentral-widget-redirect.html`;
    const script = document.createElement("script");
    script.src = "https://ringcentral.github.io/ringcentral-embeddable/adapter.js?zIndex=2147483647&fromPopup=true";
    script.setAttribute("data-client-id", config.clientId);
    script.setAttribute("data-app-server", config.appServer);
    script.setAttribute("data-redirect-uri", redirectUri);
    script.setAttribute("data-prefix", "/rc-widget");
    script.async = true;

    script.onload = () => {
      setLoaded(true);
    };

    document.body.appendChild(script);

    return () => {};
  }, [config?.clientId, config?.appServer]);

  useEffect(() => {
    const style = document.getElementById("rc-widget-style-override");
    if (style) {
      style.textContent = getWidgetStyles(minimized, hidden);
      return;
    }
    const newStyle = document.createElement("style");
    newStyle.id = "rc-widget-style-override";
    newStyle.textContent = getWidgetStyles(minimized, hidden);
    document.head.appendChild(newStyle);
  }, [minimized, hidden]);

  if (!config?.clientId) return null;

  if (hidden) {
    return (
      <Button
        variant="default"
        size="icon"
        className="fixed bottom-4 right-4 z-[999999] rounded-full w-12 h-12 bg-orange-600 hover:bg-orange-700 shadow-lg"
        onClick={() => setHidden(false)}
        data-testid="button-show-softphone"
        title="Show Softphone"
      >
        <Phone className="w-5 h-5 text-white" />
      </Button>
    );
  }

  return (
    <div className="fixed bottom-4 right-4 z-[999998] flex flex-col items-end gap-1" data-testid="softphone-controls">
      <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1 shadow-lg">
        <span className="text-xs text-zinc-400 mr-1">Softphone</span>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 text-zinc-400 hover:text-white"
          onClick={() => setMinimized(!minimized)}
          data-testid="button-toggle-softphone"
          title={minimized ? "Expand softphone" : "Minimize softphone"}
        >
          {minimized ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 text-zinc-400 hover:text-white"
          onClick={() => { setHidden(true); setMinimized(true); }}
          data-testid="button-hide-softphone"
          title="Hide softphone"
        >
          <X className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  );
}

function getWidgetStyles(minimized: boolean, hidden: boolean): string {
  if (hidden) {
    return `
      #rc-widget-adapter-frame {
        display: none !important;
      }
    `;
  }
  if (minimized) {
    return `
      #rc-widget-adapter-frame {
        width: 60px !important;
        height: 60px !important;
        right: 10px !important;
        bottom: 50px !important;
        border-radius: 50% !important;
        box-shadow: 0 4px 20px rgba(0,0,0,0.4) !important;
      }
    `;
  }
  return `
    #rc-widget-adapter-frame {
      width: 300px !important;
      height: 500px !important;
      right: 10px !important;
      bottom: 50px !important;
      border-radius: 12px !important;
      box-shadow: 0 8px 32px rgba(0,0,0,0.5) !important;
    }
  `;
}
