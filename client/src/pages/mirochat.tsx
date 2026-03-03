import { useState, useRef, useEffect, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { useSSE } from "@/hooks/use-sse";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  MessageCircle, Send, ArrowLeft, Users, User, Plus,
  Loader2, Settings, Trash2, Clock, Check, CheckCheck, EyeOff,
} from "lucide-react";
import { PageError } from "@/components/page-error";
import type { ChatMessage, ChatConversation } from "@shared/schema";

type EnrichedConversation = ChatConversation & {
  partnerName: string;
  teamMemberName: string;
  teamMemberTitle: string;
  lastMessage: { content: string; senderId: number; createdAt: string } | null;
  unreadCount: number;
};

type EnrichedDesignation = {
  id: number;
  userId: number;
  title: string;
  userName: string;
};

export default function MiroChatPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [selectedConvId, setSelectedConvId] = useState<number | null>(null);
  const [messageInput, setMessageInput] = useState("");
  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatPartnerId, setNewChatPartnerId] = useState("");
  const [showDesignations, setShowDesignations] = useState(false);
  const [designationUserId, setDesignationUserId] = useState("");
  const [designationTitle, setDesignationTitle] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const lastTypingSentRef = useRef<number>(0);
  const isAdmin = user?.role === "admin";

  const [typingUsers, setTypingUsers] = useState<Record<number, { userName: string; timeout: ReturnType<typeof setTimeout> }>>({});
  const [readConversations, setReadConversations] = useState<Record<number, string>>({});

  useSSE({
    typing: (data: { conversationId: number; userId: number; userName: string }) => {
      if (data.userId === user?.id) return;
      setTypingUsers(prev => {
        if (prev[data.conversationId]) clearTimeout(prev[data.conversationId].timeout);
        const timeout = setTimeout(() => {
          setTypingUsers(p => {
            const next = { ...p };
            delete next[data.conversationId];
            return next;
          });
        }, 3500);
        return { ...prev, [data.conversationId]: { userName: data.userName, timeout } };
      });
    },
    typing_stop: (data: { conversationId: number; userId: number }) => {
      setTypingUsers(prev => {
        if (prev[data.conversationId]) clearTimeout(prev[data.conversationId].timeout);
        const next = { ...prev };
        delete next[data.conversationId];
        return next;
      });
    },
    new_message: (data: { conversationId: number }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/chat/conversations"] });
      if (data.conversationId === selectedConvId) {
        queryClient.invalidateQueries({ queryKey: ["/api/chat/conversations", selectedConvId, "messages"] });
      }
    },
    messages_read: (data: { conversationId: number; readAt: string }) => {
      setReadConversations(prev => ({ ...prev, [data.conversationId]: data.readAt }));
    },
  });

  const { data: conversations, isLoading: convsLoading, isError: convsError, error: convsErrorObj, refetch: convsRefetch } = useQuery<EnrichedConversation[]>({
    queryKey: ["/api/chat/conversations"],
    refetchInterval: 5000,
  });

  const { data: designations } = useQuery<EnrichedDesignation[]>({
    queryKey: ["/api/chat/designations"],
  });

  const { data: allUsers } = useQuery<any[]>({
    queryKey: ["/api/admin/users"],
    enabled: isAdmin,
  });

  const { data: partners } = useQuery<any[]>({
    queryKey: ["/api/partners"],
    enabled: isAdmin || (user?.role === "team_member"),
  });

  const { data: readReceiptSetting } = useQuery<{ hideReadReceipts: boolean }>({
    queryKey: ["/api/user/read-receipts"],
  });

  const selectedConv = conversations?.find(c => c.id === selectedConvId);

  const { data: messages, isLoading: msgsLoading } = useQuery<ChatMessage[]>({
    queryKey: ["/api/chat/conversations", selectedConvId, "messages"],
    queryFn: async () => {
      if (!selectedConvId) return [];
      const res = await fetch(`/api/chat/conversations/${selectedConvId}/messages`);
      if (!res.ok) throw new Error("Failed to fetch messages");
      return res.json();
    },
    enabled: !!selectedConvId,
    refetchInterval: 3000,
  });

  const sortedMessages = messages ? [...messages].reverse() : [];

  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [sortedMessages.length]);

  useEffect(() => {
    if (selectedConvId) {
      apiRequest("POST", `/api/chat/conversations/${selectedConvId}/read`).catch(() => {});
    }
  }, [selectedConvId, sortedMessages.length]);

  const sendMutation = useMutation({
    mutationFn: async (content: string) => {
      const res = await apiRequest("POST", `/api/chat/conversations/${selectedConvId}/messages`, { content });
      return res.json();
    },
    onSuccess: () => {
      setMessageInput("");
      queryClient.invalidateQueries({ queryKey: ["/api/chat/conversations", selectedConvId, "messages"] });
      queryClient.invalidateQueries({ queryKey: ["/api/chat/conversations"] });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to send", description: err.message, variant: "destructive" });
    },
  });

  const createConvMutation = useMutation({
    mutationFn: async (partnerId: number) => {
      const res = await apiRequest("POST", "/api/chat/conversations", { partnerId });
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/chat/conversations"] });
      setSelectedConvId(data.id);
      setShowNewChat(false);
      setNewChatPartnerId("");
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const addDesignationMutation = useMutation({
    mutationFn: async (data: { userId: number; title: string }) => {
      const res = await apiRequest("POST", "/api/chat/designations", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/chat/designations"] });
      toast({ title: "Chat designation added" });
      setDesignationUserId("");
      setDesignationTitle("");
    },
  });

  const removeDesignationMutation = useMutation({
    mutationFn: async (userId: number) => {
      await apiRequest("DELETE", `/api/chat/designations/${userId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/chat/designations"] });
      toast({ title: "Designation removed" });
    },
  });

  const toggleReadReceiptsMutation = useMutation({
    mutationFn: async (hide: boolean) => {
      await apiRequest("PATCH", "/api/user/read-receipts", { hideReadReceipts: hide });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user/read-receipts"] });
      toast({ title: "Read receipt setting updated" });
    },
  });

  const handleSend = useCallback(() => {
    if (!messageInput.trim() || !selectedConvId) return;
    sendMutation.mutate(messageInput.trim());
  }, [messageInput, selectedConvId]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setMessageInput(e.target.value);
    if (selectedConvId && e.target.value.trim()) {
      const now = Date.now();
      if (now - lastTypingSentRef.current > 2000) {
        lastTypingSentRef.current = now;
        fetch(`/api/chat/conversations/${selectedConvId}/typing`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
        }).catch(() => {});
      }
    }
  };

  const formatTime = (d: string | Date) => {
    const date = new Date(d);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    if (diff < 60000) return "Just now";
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  const partnerUsers = allUsers?.filter(u => u.role === "partner") || [];
  const teamMembers = allUsers?.filter(u => u.role !== "partner" && !u.firedAt) || [];
  const designatedIds = new Set((designations || []).map(d => d.userId));

  const isTypingInConv = selectedConvId ? typingUsers[selectedConvId] : null;

  const getReadStatus = (msg: ChatMessage) => {
    if (msg.senderId !== user?.id) return null;
    if (msg.readAt) return "read";
    const convReadAt = selectedConvId ? readConversations[selectedConvId] : null;
    if (convReadAt && new Date(convReadAt) >= new Date(msg.createdAt)) return "read";
    return "sent";
  };

  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col" data-testid="page-mirochat">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2">
          {selectedConvId && (
            <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setSelectedConvId(null)} data-testid="button-back-conversations">
              <ArrowLeft className="w-4 h-4" />
            </Button>
          )}
          <h1 className="text-xl font-bold flex items-center gap-2" data-testid="heading-mirochat">
            <MessageCircle className="w-5 h-5 text-primary" />
            MiroChat
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <>
              <Button variant="outline" size="sm" onClick={() => setShowSettings(true)} data-testid="button-chat-settings">
                <EyeOff className="w-4 h-4 mr-1" />
                Settings
              </Button>
              <Button variant="outline" size="sm" onClick={() => setShowDesignations(true)} data-testid="button-manage-designations">
                <Settings className="w-4 h-4 mr-1" />
                Designations
              </Button>
            </>
          )}
          <Button size="sm" onClick={() => setShowNewChat(true)} data-testid="button-new-chat">
            <Plus className="w-4 h-4 mr-1" />
            New Chat
          </Button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <div className={`w-full md:w-80 border-r border-border flex flex-col overflow-y-auto ${selectedConvId ? "hidden md:flex" : "flex"}`}>
          {convsLoading ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3].map(i => <Skeleton key={i} className="h-16" />)}
            </div>
          ) : convsError ? (
            <div className="p-4">
              <PageError message={convsErrorObj?.message} onRetry={convsRefetch} />
            </div>
          ) : !conversations || conversations.length === 0 ? (
            <div className="p-8 text-center">
              <MessageCircle className="w-10 h-10 mx-auto text-muted-foreground mb-3" />
              <p className="text-sm text-muted-foreground">No conversations yet</p>
              <Button size="sm" className="mt-3" onClick={() => setShowNewChat(true)} data-testid="button-start-first-chat">
                <Plus className="w-4 h-4 mr-1" /> Start a Chat
              </Button>
            </div>
          ) : (
            conversations.map(conv => (
              <button
                key={conv.id}
                onClick={() => setSelectedConvId(conv.id)}
                className={`w-full text-left px-4 py-3 border-b border-border hover:bg-muted/50 transition-colors ${selectedConvId === conv.id ? "bg-muted/50" : ""}`}
                data-testid={`conv-item-${conv.id}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm truncate">{conv.partnerName}</span>
                      {conv.unreadCount > 0 && (
                        <Badge className="bg-primary text-primary-foreground text-xs px-1.5 py-0" data-testid={`badge-unread-${conv.id}`}>
                          {conv.unreadCount}
                        </Badge>
                      )}
                    </div>
                    {conv.teamMemberTitle && (
                      <p className="text-xs text-muted-foreground">{conv.teamMemberName} · {conv.teamMemberTitle}</p>
                    )}
                    {typingUsers[conv.id] ? (
                      <p className="text-xs text-primary italic mt-0.5 animate-pulse" data-testid={`typing-indicator-list-${conv.id}`}>
                        {typingUsers[conv.id].userName} is typing...
                      </p>
                    ) : conv.lastMessage ? (
                      <p className="text-xs text-muted-foreground truncate mt-0.5">
                        {conv.lastMessage.content}
                      </p>
                    ) : null}
                  </div>
                  {conv.lastMessage && (
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {formatTime(conv.lastMessage.createdAt)}
                    </span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>

        <div className={`flex-1 flex flex-col ${!selectedConvId ? "hidden md:flex" : "flex"}`}>
          {!selectedConvId ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center">
                <MessageCircle className="w-16 h-16 mx-auto text-muted-foreground/30 mb-4" />
                <p className="text-muted-foreground">Select a conversation or start a new one</p>
              </div>
            </div>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-border flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center">
                  <User className="w-4 h-4 text-primary" />
                </div>
                <div>
                  <p className="font-medium text-sm" data-testid="text-conv-partner-name">{selectedConv?.partnerName}</p>
                  {selectedConv?.teamMemberTitle && (
                    <p className="text-xs text-muted-foreground">with {selectedConv.teamMemberName} · {selectedConv.teamMemberTitle}</p>
                  )}
                </div>
              </div>

              <div ref={messagesContainerRef} className="flex-1 overflow-y-auto p-4 space-y-3">
                {msgsLoading ? (
                  <div className="flex items-center justify-center h-full">
                    <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                  </div>
                ) : sortedMessages.length === 0 ? (
                  <div className="flex items-center justify-center h-full">
                    <p className="text-sm text-muted-foreground">No messages yet. Say hello!</p>
                  </div>
                ) : (
                  sortedMessages.map(msg => {
                    const isMe = msg.senderId === user?.id;
                    const readStatus = getReadStatus(msg);
                    return (
                      <div key={msg.id} className={`flex ${isMe ? "justify-end" : "justify-start"}`} data-testid={`message-${msg.id}`}>
                        <div className={`max-w-[75%] rounded-2xl px-4 py-2 ${isMe ? "bg-primary text-primary-foreground rounded-br-md" : "bg-muted rounded-bl-md"}`}>
                          <p className="text-sm whitespace-pre-wrap break-words">{msg.content}</p>
                          <div className={`flex items-center gap-1 mt-1 ${isMe ? "justify-end" : ""}`}>
                            <span className={`text-xs ${isMe ? "text-primary-foreground/70" : "text-muted-foreground"}`}>
                              {formatTime(msg.createdAt)}
                            </span>
                            {isMe && readStatus && (
                              <span data-testid={`read-status-${msg.id}`}>
                                {readStatus === "read" ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-blue-400" />
                                ) : (
                                  <Check className="w-3.5 h-3.5 text-primary-foreground/60" />
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                {isTypingInConv && (
                  <div className="flex justify-start" data-testid="typing-indicator-chat">
                    <div className="bg-muted rounded-2xl rounded-bl-md px-4 py-2">
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-muted-foreground italic">{isTypingInConv.userName} is typing</span>
                        <span className="flex gap-0.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/50 animate-bounce" style={{ animationDelay: "0ms" }} />
                          <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/50 animate-bounce" style={{ animationDelay: "150ms" }} />
                          <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/50 animate-bounce" style={{ animationDelay: "300ms" }} />
                        </span>
                      </div>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              <div className="px-4 py-3 border-t border-border">
                <div className="flex items-center gap-2">
                  <Input
                    value={messageInput}
                    onChange={handleInputChange}
                    onKeyDown={handleKeyDown}
                    placeholder="Type a message..."
                    className="flex-1"
                    data-testid="input-chat-message"
                  />
                  <Button
                    size="icon"
                    onClick={handleSend}
                    disabled={!messageInput.trim() || sendMutation.isPending}
                    data-testid="button-send-message"
                  >
                    {sendMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {showNewChat && (
        <Dialog open onOpenChange={() => { setShowNewChat(false); setNewChatPartnerId(""); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Plus className="w-5 h-5 text-primary" />
                New Conversation
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Select Partner</Label>
                <Select value={newChatPartnerId} onValueChange={setNewChatPartnerId}>
                  <SelectTrigger data-testid="select-new-chat-partner">
                    <SelectValue placeholder="Choose a partner to message" />
                  </SelectTrigger>
                  <SelectContent>
                    {partnerUsers.map(p => (
                      <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                className="w-full"
                onClick={() => newChatPartnerId && createConvMutation.mutate(Number(newChatPartnerId))}
                disabled={!newChatPartnerId || createConvMutation.isPending}
                data-testid="button-create-conversation"
              >
                {createConvMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <MessageCircle className="w-4 h-4 mr-2" />}
                Start Conversation
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {showDesignations && isAdmin && (
        <Dialog open onOpenChange={() => setShowDesignations(false)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Settings className="w-5 h-5 text-primary" />
                Manage Chat Designations
              </DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              Designated team members appear as contacts that partners can message directly.
            </p>
            <div className="space-y-4">
              {designations && designations.length > 0 && (
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">Current Designations</Label>
                  {designations.map(d => (
                    <div key={d.id} className="flex items-center justify-between p-2 bg-muted/50 rounded-lg" data-testid={`designation-${d.userId}`}>
                      <div>
                        <p className="text-sm font-medium">{d.userName}</p>
                        <p className="text-xs text-muted-foreground">{d.title}</p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive"
                        onClick={() => removeDesignationMutation.mutate(d.userId)}
                        data-testid={`button-remove-designation-${d.userId}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              <div className="border-t border-border pt-4 space-y-3">
                <Label className="text-xs text-muted-foreground">Add New Designation</Label>
                <Select value={designationUserId} onValueChange={setDesignationUserId}>
                  <SelectTrigger data-testid="select-designation-user">
                    <SelectValue placeholder="Select a team member" />
                  </SelectTrigger>
                  <SelectContent>
                    {teamMembers.filter(u => !designatedIds.has(u.id)).map(u => (
                      <SelectItem key={u.id} value={String(u.id)}>{u.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  value={designationTitle}
                  onChange={(e) => setDesignationTitle(e.target.value)}
                  placeholder="Title (e.g. Operations Manager)"
                  data-testid="input-designation-title"
                />
                <Button
                  className="w-full"
                  onClick={() => addDesignationMutation.mutate({ userId: Number(designationUserId), title: designationTitle })}
                  disabled={!designationUserId || !designationTitle.trim() || addDesignationMutation.isPending}
                  data-testid="button-add-designation"
                >
                  Add Designation
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {showSettings && isAdmin && (
        <Dialog open onOpenChange={() => setShowSettings(false)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <EyeOff className="w-5 h-5 text-primary" />
                Chat Settings
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium">Hide Read Receipts</Label>
                  <p className="text-xs text-muted-foreground">
                    When enabled, other users won't see when you've read their messages
                  </p>
                </div>
                <Switch
                  checked={readReceiptSetting?.hideReadReceipts || false}
                  onCheckedChange={(checked) => toggleReadReceiptsMutation.mutate(checked)}
                  disabled={toggleReadReceiptsMutation.isPending}
                  data-testid="switch-hide-read-receipts"
                />
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
