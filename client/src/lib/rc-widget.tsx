import { createContext, useContext } from "react";
import { useQuery } from "@tanstack/react-query";

interface RcWidgetContextType {
  rcConnected: boolean;
}

const RcWidgetContext = createContext<RcWidgetContextType>({
  rcConnected: false,
});

export function useRcWidget() {
  return useContext(RcWidgetContext);
}

export function RcWidgetProvider({ children }: { children: React.ReactNode }) {
  const { data: rcStatus } = useQuery<{ connected: boolean }>({
    queryKey: ["/api/ringcentral/status"],
  });
  const rcConnected = rcStatus?.connected === true;

  return (
    <RcWidgetContext.Provider value={{ rcConnected }}>
      {children}
    </RcWidgetContext.Provider>
  );
}
