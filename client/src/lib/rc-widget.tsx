import { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { useQuery } from "@tanstack/react-query";

interface RcWidgetContextType {
  rcConnected: boolean;
  callMode: "rcapp" | "ringout";
  setCallMode: (mode: "rcapp" | "ringout") => void;
  dial: (number: string) => boolean;
  widgetEvents: string[];
}

const RcWidgetContext = createContext<RcWidgetContextType>({
  rcConnected: false,
  callMode: "rcapp",
  setCallMode: () => {},
  dial: () => false,
  widgetEvents: [],
});

export function useRcWidget() {
  return useContext(RcWidgetContext);
}

export function RcWidgetProvider({ children }: { children: React.ReactNode }) {
  const [callMode, setCallMode] = useState<"rcapp" | "ringout">("rcapp");
  const [widgetEvents, setWidgetEvents] = useState<string[]>([]);

  const { data: rcStatus } = useQuery<{ connected: boolean }>({
    queryKey: ["/api/ringcentral/status"],
  });
  const rcConnected = rcStatus?.connected === true;

  const addEvent = useCallback((msg: string) => {
    const ts = new Date().toLocaleTimeString();
    console.log(`[RC APP] ${msg}`);
    setWidgetEvents(prev => [`${ts}: ${msg}`, ...prev].slice(0, 30));
  }, []);

  const dial = useCallback((number: string): boolean => {
    if (!number) {
      addEvent("No number provided");
      return false;
    }
    const cleaned = number.replace(/[^\d+]/g, "");
    addEvent(`Opening RingCentral app for ${cleaned.replace(/(\d{3})\d{4}(\d+)/, "$1****$2")}`);

    const rcAppUrl = `rcapp://r/call?number=${encodeURIComponent(cleaned)}`;

    const link = document.createElement("a");
    link.href = rcAppUrl;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    return true;
  }, [addEvent]);

  return (
    <RcWidgetContext.Provider value={{
      rcConnected,
      callMode,
      setCallMode,
      dial,
      widgetEvents,
    }}>
      {children}
    </RcWidgetContext.Provider>
  );
}
