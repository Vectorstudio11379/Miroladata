import type { Response } from "express";

type SSEClient = {
  userId: number;
  res: Response;
};

const clients: SSEClient[] = [];
const typingState: Map<string, { userId: number; userName: string; timestamp: number }> = new Map();

export function addSSEClient(userId: number, res: Response) {
  const client: SSEClient = { userId, res };
  clients.push(client);

  res.on("close", () => {
    const idx = clients.indexOf(client);
    if (idx !== -1) clients.splice(idx, 1);
  });
}

function sendToUser(userId: number, event: string, data: any) {
  for (const client of clients) {
    if (client.userId === userId) {
      try {
        client.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        if (typeof (client.res as any).flush === "function") {
          (client.res as any).flush();
        }
      } catch {}
    }
  }
}

export function broadcastTyping(conversationId: number, senderId: number, senderName: string, recipientId: number) {
  const key = `${conversationId}-${senderId}`;
  typingState.set(key, { userId: senderId, userName: senderName, timestamp: Date.now() });
  sendToUser(recipientId, "typing", { conversationId, userId: senderId, userName: senderName });

  setTimeout(() => {
    const entry = typingState.get(key);
    if (entry && Date.now() - entry.timestamp >= 3000) {
      typingState.delete(key);
      sendToUser(recipientId, "typing_stop", { conversationId, userId: senderId });
    }
  }, 3500);
}

export function broadcastNewMessage(recipientId: number, data: {
  conversationId: number;
  messageId: number;
  senderId: number;
  senderName: string;
  content: string;
}) {
  sendToUser(recipientId, "new_message", data);
}

export function broadcastMessageRead(recipientId: number, data: {
  conversationId: number;
  readBy: number;
  readAt: string;
}) {
  sendToUser(recipientId, "messages_read", data);
}

export function broadcastNotification(userId: number, data: {
  id: number;
  type: string;
  title: string;
  message: string;
  link?: string;
}) {
  sendToUser(userId, "notification", data);
}

export function broadcastUnreadCount(userId: number, count: number) {
  sendToUser(userId, "unread_count", { count });
}

export function broadcastRcUpdate(userId: number, data: { type: string; synced?: number }) {
  sendToUser(userId, "rc_update", data);
}

export function broadcastCallState(userId: number, data: any) {
  sendToUser(userId, "rc_call_state", data);
}

export function broadcastRcStatusChange(userId: number, data: { connected: boolean }) {
  sendToUser(userId, "rc_status_change", data);
}

export function broadcastCleanerProgress(userId: number, data: { jobId: number; processed: number; total: number; cleanCount: number; flaggedCount: number; status: string }) {
  sendToUser(userId, "cleaner_job_progress", data);
}

setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of typingState.entries()) {
    if (now - entry.timestamp > 5000) {
      typingState.delete(key);
    }
  }
}, 10000);
