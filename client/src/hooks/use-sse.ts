import { useEffect, useRef, useCallback } from "react";

type SSEEventHandler = (data: any) => void;

export function useSSE(handlers: Record<string, SSEEventHandler>) {
  const eventSourceRef = useRef<EventSource | null>(null);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    let cancelled = false;

    const eventTypes = [
      "typing",
      "typing_stop",
      "new_message",
      "messages_read",
      "notification",
      "unread_count",
      "rc_update",
    ];

    function connect() {
      if (cancelled) return;
      const es = new EventSource("/api/events", { withCredentials: true });
      eventSourceRef.current = es;

      for (const eventType of eventTypes) {
        es.addEventListener(eventType, (event) => {
          try {
            const data = JSON.parse(event.data);
            handlersRef.current[eventType]?.(data);
          } catch {}
        });
      }

      es.onerror = () => {
        es.close();
        eventSourceRef.current = null;
        if (!cancelled) {
          setTimeout(connect, 3000);
        }
      };
    }

    connect();

    return () => {
      cancelled = true;
      eventSourceRef.current?.close();
      eventSourceRef.current = null;
    };
  }, []);

  return eventSourceRef;
}
