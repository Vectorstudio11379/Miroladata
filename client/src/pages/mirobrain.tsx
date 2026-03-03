import { useState, useRef, useEffect, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Brain, Send, Sparkles, Loader2, BarChart3, Users, Building2,
  TrendingUp, AlertTriangle, Lightbulb, RotateCcw, History, Trash2,
  Paperclip, X, FileAudio, FileVideo, FileText, File, FileImage, FileSpreadsheet, FileCode, Presentation,
  BookOpen, ChevronDown, ChevronUp, Link, Globe, Youtube,
  PanelLeftClose, PanelLeftOpen, MessageSquare, Plus, Search,
} from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { PageError } from "@/components/page-error";

type MyPermissions = { isAdmin: boolean; access: Record<string, Record<string, string>> };

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface SessionItem {
  sessionId: string;
  title: string;
  lastMessageAt: string;
  messageCount: number;
}

interface AppStats {
  totalLeads: number;
  cleanLeads: number;
  flaggedLeads: number;
  totalAccounts: number;
  accountsWithSchedule: number;
  accountsWithoutSchedule: number;
  totalPartners: number;
  activePartners: number;
  totalComplaints: number;
  openComplaints: number;
  totalSalespersons: number;
  totalWalkthroughs: number;
  wonWalkthroughs: number;
  lostWalkthroughs: number;
  totalBookings: number;
  totalFollowUpCalls: number;
  totalOpsCalls: number;
  totalTeamMembers: number;
  totalNigerianTeam: number;
  totalFinalWalkthroughs: number;
  recentActivityCount: number;
  accountRevenue: { total: number; avg: number };
}

const SUGGESTION_PROMPTS = [
  { icon: Lightbulb, text: "What improvements should I make to this app?", color: "text-amber-400" },
  { icon: TrendingUp, text: "Analyze my sales pipeline and suggest improvements", color: "text-green-400" },
  { icon: AlertTriangle, text: "What risks or problems should I be aware of?", color: "text-red-400" },
  { icon: Building2, text: "How can I improve my cleaning operations?", color: "text-blue-400" },
  { icon: Users, text: "How can I better manage my partners?", color: "text-purple-400" },
  { icon: BarChart3, text: "Give me a full business health overview", color: "text-cyan-400" },
];

export default function MiroBrainPage() {
  const { toast } = useToast();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [aiPhase, setAiPhase] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState(() => `session_${Date.now()}`);
  const [attachments, setAttachments] = useState<{ filename: string; type: string; extractedText: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sessionSearch, setSessionSearch] = useState("");

  const { data: myPerms } = useQuery<MyPermissions>({ queryKey: ["/api/my-permissions"] });
  const canTeach = useMemo(() => {
    if (!myPerms) return false;
    if (myPerms.isAdmin) return true;
    const toolsAccess = myPerms.access["TOOLS"];
    if (!toolsAccess) return false;
    const level = toolsAccess["mirobrain_teach"] || "NONE";
    return level === "EDIT";
  }, [myPerms]);

  const [showKnowledge, setShowKnowledge] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [urlLoading, setUrlLoading] = useState(false);

  const { data: knowledgeEntries, refetch: refetchKnowledge } = useQuery<Array<{
    id: number; title: string; userName: string; fileType: string; createdAt: string; content: string;
  }>>({
    queryKey: ["/api/mirobrain/knowledge"],
    enabled: canTeach,
  });

  const deleteKnowledgeMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/mirobrain/knowledge/${id}`);
    },
    onSuccess: () => {
      refetchKnowledge();
      toast({ title: "Knowledge removed", description: "The entry has been deleted from the knowledge base." });
    },
  });

  const { data: stats, isLoading: statsLoading, isError: isErrorStats, error: errorStats, refetch: refetchStats } = useQuery<AppStats>({
    queryKey: ["/api/mirobrain/stats"],
  });

  const { data: sessions, refetch: refetchSessions } = useQuery<SessionItem[]>({
    queryKey: ["/api/mirobrain/sessions"],
  });

  const filteredSessions = useMemo(() => {
    if (!sessions) return [];
    if (!sessionSearch.trim()) return sessions;
    const q = sessionSearch.toLowerCase();
    return sessions.filter(s => s.title.toLowerCase().includes(q));
  }, [sessions, sessionSearch]);

  const clearMemoryMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", "/api/mirobrain/history");
    },
    onSuccess: () => {
      setMessages([]);
      queryClient.invalidateQueries({ queryKey: ["/api/mirobrain/history"] });
      queryClient.invalidateQueries({ queryKey: ["/api/mirobrain/sessions"] });
      toast({ title: "Memory cleared", description: "MiroBrain's conversation history has been reset." });
    },
  });

  const deleteSessionMutation = useMutation({
    mutationFn: async (sid: string) => {
      await apiRequest("DELETE", `/api/mirobrain/sessions/${sid}`);
    },
    onSuccess: (_data, deletedSid) => {
      refetchSessions();
      if (sessionId === deletedSid) {
        setMessages([]);
        setSessionId(`session_${Date.now()}`);
      }
      toast({ title: "Chat deleted" });
    },
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    setUploading(true);
    const audioVideoExts = ["mp3", "mp4", "wav", "m4a", "ogg", "aac", "webm", "mov", "avi"];
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (audioVideoExts.includes(ext)) {
      setUploadStatus("Transcribing audio... this may take a minute");
    } else {
      setUploadStatus("Processing file...");
    }
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/mirobrain/upload", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error("Upload failed — the server returned an unexpected response. The file may be too large or in an unsupported format.");
      }
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Upload failed");
      }
      const data = await res.json();
      setAttachments(prev => [...prev, data]);
      refetchKnowledge();
      if (data.summary) {
        setMessages(prev => [...prev, {
          role: "assistant" as const,
          content: data.summary,
        }]);
      }
      toast({ title: "File processed", description: `"${data.filename}" has been added to the knowledge base` });
    } catch (err: any) {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    } finally {
      setUploading(false);
      setUploadStatus("");
    }
  };

  const handleUrlSubmit = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    setUrlLoading(true);
    try {
      const res = await fetch("/api/mirobrain/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed }),
        credentials: "include",
      });
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error("Server returned an unexpected response. The URL may be inaccessible.");
      }
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "URL processing failed");
      }
      const data = await res.json();
      setAttachments(prev => [...prev, data]);
      refetchKnowledge();
      if (data.summary) {
        setMessages(prev => [...prev, { role: "assistant" as const, content: data.summary }]);
      }
      toast({ title: "URL processed", description: `"${data.filename}" has been added to the knowledge base` });
      setUrlInput("");
      setShowUrlInput(false);
    } catch (err: any) {
      toast({ title: "URL processing failed", description: err.message, variant: "destructive" });
    } finally {
      setUrlLoading(false);
    }
  };

  const removeAttachment = (idx: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== idx));
  };

  const getFileIcon = (type: string) => {
    if (["mp3", "wav", "m4a", "ogg", "aac"].includes(type)) return FileAudio;
    if (["mp4", "webm", "mov", "avi"].includes(type)) return FileVideo;
    if (["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(type)) return FileImage;
    if (["xlsx", "xls", "csv"].includes(type)) return FileSpreadsheet;
    if (["pptx", "ppt"].includes(type)) return Presentation;
    if (["js", "ts", "py", "java", "cpp", "c", "go", "rb", "php", "sql"].includes(type)) return FileCode;
    if (["pdf", "doc", "docx", "txt", "rtf"].includes(type)) return FileText;
    return File;
  };

  const sendMessage = async (text: string) => {
    if (!text.trim() || isStreaming) return;
    setInput("");

    const attachmentNames = attachments.map(a => a.filename);
    const newMessages: ChatMessage[] = [...messages, { role: "user", content: text.trim() }];
    setMessages(newMessages);
    setIsStreaming(true);

    const attachmentContext = attachments.map(a => a.extractedText).join("\n\n");
    const currentAttachments = [...attachments];
    setAttachments([]);

    const assistantMsg: ChatMessage = { role: "assistant", content: "" };
    setMessages([...newMessages, assistantMsg]);

    try {
      const res = await fetch("/api/mirobrain/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text.trim(),
          history: messages.filter(m => m.content).slice(-20).map(m => ({
            ...m,
            content: m.content.length > 4000 ? m.content.substring(0, 4000) + "...[truncated]" : m.content,
          })),
          sessionId,
          attachmentContext: attachmentContext || undefined,
          attachmentFileNames: attachmentNames.length > 0 ? attachmentNames : undefined,
        }),
      });

      if (!res.ok) {
        let errText = "Failed to get response";
        try {
          const errData = await res.json();
          if (errData?.message) errText = errData.message;
        } catch {}
        throw new Error(errText);
      }

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let accumulated = "";
      let buffer = "";

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data: ")) continue;
            const data = trimmed.slice(6);
            if (data === "[DONE]") continue;
            try {
              const parsed = JSON.parse(data);
              if (parsed.phase) {
                setAiPhase(parsed.phase);
              }
              if (parsed.content) {
                setAiPhase(null);
                accumulated += parsed.content;
                setMessages(prev => {
                  const updated = [...prev];
                  updated[updated.length - 1] = { role: "assistant", content: accumulated };
                  return updated;
                });
              }
              if (parsed.error) {
                accumulated += `\n\n Error: ${parsed.error}`;
                setMessages(prev => {
                  const updated = [...prev];
                  updated[updated.length - 1] = { role: "assistant", content: accumulated };
                  return updated;
                });
              }
            } catch {
            }
          }
        }
      }
    } catch (err: any) {
      setMessages(prev => {
        const updated = [...prev];
        updated[updated.length - 1] = {
          role: "assistant",
          content: "Sorry, I encountered an error trying to analyze your data. Please try again.",
        };
        return updated;
      });
    } finally {
      setIsStreaming(false);
      setAiPhase(null);
      queryClient.invalidateQueries({ queryKey: ["/api/mirobrain/history"] });
      queryClient.invalidateQueries({ queryKey: ["/api/mirobrain/sessions"] });
    }
  };

  const loadSession = async (sid: string) => {
    if (sid === sessionId) return;
    try {
      const res = await fetch(`/api/mirobrain/sessions/${sid}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load session");
      const sessionMessages = await res.json();
      setMessages(sessionMessages.map((m: any) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      })));
      setSessionId(sid);
      setAttachments([]);
    } catch {
      toast({ title: "Failed to load chat", variant: "destructive" });
    }
  };

  const startNewChat = () => {
    setMessages([]);
    setSessionId(`session_${Date.now()}`);
    setAttachments([]);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const formatMarkdown = (text: string) => {
    const lines = text.split("\n");
    const elements: JSX.Element[] = [];
    let key = 0;

    for (const line of lines) {
      if (line.startsWith("### ")) {
        elements.push(<h3 key={key++} className="font-bold text-base mt-3 mb-1">{line.slice(4)}</h3>);
      } else if (line.startsWith("## ")) {
        elements.push(<h2 key={key++} className="font-bold text-lg mt-4 mb-1">{line.slice(3)}</h2>);
      } else if (line.startsWith("# ")) {
        elements.push(<h1 key={key++} className="font-bold text-xl mt-4 mb-2">{line.slice(2)}</h1>);
      } else if (line.match(/^[•\-\*]\s/)) {
        elements.push(
          <div key={key++} className="flex gap-2 ml-2 my-0.5">
            <span className="text-primary shrink-0">•</span>
            <span>{formatInlineMarkdown(line.replace(/^[•\-\*]\s/, ""))}</span>
          </div>
        );
      } else if (line.match(/^\d+\.\s/)) {
        const num = line.match(/^(\d+)\.\s/)?.[1];
        elements.push(
          <div key={key++} className="flex gap-2 ml-2 my-0.5">
            <span className="text-primary font-medium shrink-0">{num}.</span>
            <span>{formatInlineMarkdown(line.replace(/^\d+\.\s/, ""))}</span>
          </div>
        );
      } else if (line.trim() === "") {
        elements.push(<div key={key++} className="h-2" />);
      } else {
        elements.push(<p key={key++} className="my-0.5">{formatInlineMarkdown(line)}</p>);
      }
    }

    return elements;
  };

  const formatInlineMarkdown = (text: string) => {
    const parts = text.split(/(\*\*.*?\*\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return <strong key={i} className="font-semibold text-foreground">{part.slice(2, -2)}</strong>;
      }
      return <span key={i}>{part}</span>;
    });
  };

  const formatSessionDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    if (days === 0) return "Today";
    if (days === 1) return "Yesterday";
    if (days < 7) return `${days} days ago`;
    return date.toLocaleDateString();
  };

  if (isErrorStats) {
    return <PageError message={errorStats?.message} onRetry={refetchStats} />;
  }

  return (
    <div className="flex h-[calc(100vh-4rem)]">
      <div
        className={`${sidebarOpen ? "w-72" : "w-0"} transition-all duration-200 overflow-hidden border-r border-border flex flex-col bg-card/30 shrink-0`}
      >
        <div className="p-3 border-b border-border space-y-2">
          <Button
            variant="outline"
            className="w-full justify-start gap-2"
            onClick={startNewChat}
            disabled={isStreaming}
            data-testid="button-new-chat-sidebar"
          >
            <Plus className="w-4 h-4" />
            New Chat
          </Button>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <input
              type="text"
              value={sessionSearch}
              onChange={e => setSessionSearch(e.target.value)}
              placeholder="Search chats..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-muted/50 border border-border rounded-md focus:outline-none focus:ring-1 focus:ring-primary"
              data-testid="input-search-sessions"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {!sessions || sessions.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-muted-foreground">
              No chat history yet
            </div>
          ) : filteredSessions.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-muted-foreground">
              No chats match your search
            </div>
          ) : (
            <div className="py-1">
              {filteredSessions.map(session => (
                <div
                  key={session.sessionId}
                  className={`group flex items-center gap-2 px-3 py-2.5 cursor-pointer hover:bg-muted/50 transition-colors ${
                    session.sessionId === sessionId ? "bg-muted/70 border-l-2 border-primary" : ""
                  }`}
                  onClick={() => loadSession(session.sessionId)}
                  data-testid={`session-item-${session.sessionId}`}
                >
                  <MessageSquare className="w-4 h-4 text-muted-foreground shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm truncate">{session.title}</p>
                    <p className="text-xs text-muted-foreground">{formatSessionDate(session.lastMessageAt)}</p>
                  </div>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <button
                        className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-destructive/20 transition-opacity shrink-0"
                        onClick={e => e.stopPropagation()}
                        data-testid={`button-delete-session-${session.sessionId}`}
                      >
                        <Trash2 className="w-3 h-3 text-muted-foreground hover:text-destructive" />
                      </button>
                    </AlertDialogTrigger>
                    <AlertDialogContent onClick={e => e.stopPropagation()}>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete Chat</AlertDialogTitle>
                        <AlertDialogDescription>
                          This will permanently delete this chat and all its messages.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() => deleteSessionMutation.mutate(session.sessionId)}
                          className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                          Delete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              ))}
            </div>
          )}
        </div>
        {sessions && sessions.length > 0 && (
          <div className="p-3 border-t border-border">
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start gap-2 text-muted-foreground hover:text-destructive text-xs"
              onClick={() => clearMemoryMutation.mutate()}
              disabled={isStreaming || clearMemoryMutation.isPending}
              data-testid="button-clear-memory"
            >
              <Trash2 className="w-3 h-3" />
              Clear All Chats
            </Button>
          </div>
        )}
      </div>

      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="shrink-0"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              data-testid="button-toggle-sidebar"
            >
              {sidebarOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
            </Button>
            <div className="p-2 rounded-lg bg-gradient-to-br from-primary/20 to-purple-500/20 border border-primary/30">
              <Brain className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h1 className="text-lg font-bold flex items-center gap-2" data-testid="heading-mirobrain">
                MiroBrain
                <Badge variant="outline" className="text-xs font-normal">AI</Badge>
              </h1>
              <p className="text-xs text-muted-foreground">Your intelligent business advisor</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {messages.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={startNewChat}
                disabled={isStreaming}
                data-testid="button-new-chat"
              >
                <Plus className="w-4 h-4 mr-1.5" />
                New Chat
              </Button>
            )}
          </div>
        </div>

        <div className="flex-1 flex flex-col min-h-0 px-4">
          {canTeach && (
            <div className="border border-border rounded-lg mt-3">
              <div className="flex items-center justify-between px-4 py-2.5">
                <button
                  className="flex items-center gap-2 hover:bg-muted/30 transition-colors rounded px-2 py-1 -ml-2"
                  onClick={() => setShowKnowledge(!showKnowledge)}
                  data-testid="button-toggle-knowledge"
                >
                  <BookOpen className="w-4 h-4 text-purple-400" />
                  <span className="text-sm font-medium">Knowledge Base</span>
                  {knowledgeEntries && knowledgeEntries.length > 0 && (
                    <Badge variant="secondary" className="text-xs">{knowledgeEntries.length}</Badge>
                  )}
                  {showKnowledge ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
                </button>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5 text-purple-400 border-purple-400/30 hover:bg-purple-400/10"
                    onClick={() => setShowUrlInput(!showUrlInput)}
                    disabled={isStreaming || urlLoading}
                    data-testid="button-teach-url"
                  >
                    {urlLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link className="w-3.5 h-3.5" />}
                    URL
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5 text-purple-400 border-purple-400/30 hover:bg-purple-400/10"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isStreaming || uploading}
                    data-testid="button-teach-mirobrain"
                  >
                    {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookOpen className="w-3.5 h-3.5" />}
                    Teach
                  </Button>
                  {(uploading && uploadStatus) && (
                    <span className="text-xs text-purple-400 animate-pulse" data-testid="text-upload-status">{uploadStatus}</span>
                  )}
                  {urlLoading && (
                    <span className="text-xs text-purple-400 animate-pulse" data-testid="text-url-status">Processing URL... this may take a minute</span>
                  )}
                </div>
              </div>
              {showUrlInput && (
                <div className="border-t border-border px-4 py-3">
                  <div className="flex gap-2 items-center">
                    <div className="relative flex-1">
                      <Globe className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <input
                        type="url"
                        value={urlInput}
                        onChange={e => setUrlInput(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter" && !urlLoading) handleUrlSubmit(); }}
                        placeholder="Paste a YouTube, Google Drive, or any URL..."
                        className="w-full pl-9 pr-3 py-2 text-sm bg-muted/50 border border-border rounded-md focus:outline-none focus:ring-1 focus:ring-purple-400"
                        disabled={urlLoading}
                        data-testid="input-teach-url"
                      />
                    </div>
                    <Button
                      size="sm"
                      onClick={handleUrlSubmit}
                      disabled={!urlInput.trim() || urlLoading}
                      className="gap-1.5 bg-purple-600 hover:bg-purple-700 text-white"
                      data-testid="button-submit-url"
                    >
                      {urlLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                      Learn
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => { setShowUrlInput(false); setUrlInput(""); }}
                      data-testid="button-cancel-url"
                    >
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground mt-2">
                    YouTube videos will be transcribed. Google Drive files will be downloaded and processed. Other URLs will have their page content extracted.
                  </p>
                </div>
              )}
              {showKnowledge && (
                <div className="border-t border-border divide-y divide-border max-h-[300px] overflow-auto">
                  {(!knowledgeEntries || knowledgeEntries.length === 0) && (
                    <div className="px-4 py-6 text-center text-sm text-muted-foreground">
                      No knowledge entries yet. Click "Teach" to upload files or use "URL" to learn from links. Supports YouTube, Google Drive, web pages, images, audio, video, PDFs, spreadsheets, presentations, documents, code, and data files.
                    </div>
                  )}
                  {knowledgeEntries?.map(entry => (
                    <div key={entry.id} className="px-4 py-2.5 flex items-center justify-between gap-3" data-testid={`knowledge-entry-${entry.id}`}>
                      <div className="flex items-center gap-2.5 min-w-0">
                        {entry.fileType === "youtube" ? <Youtube className="w-4 h-4 text-red-400 shrink-0" /> :
                         entry.fileType === "gdrive" ? <FileText className="w-4 h-4 text-blue-400 shrink-0" /> :
                         entry.fileType === "webpage" ? <Globe className="w-4 h-4 text-green-400 shrink-0" /> :
                         <FileText className="w-4 h-4 text-muted-foreground shrink-0" />}
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{entry.title}</p>
                          {entry.summary && (
                            <p className="text-xs text-foreground/70 mt-0.5 line-clamp-2">{entry.summary}</p>
                          )}
                          <p className="text-xs text-muted-foreground">
                            {entry.fileType.toUpperCase()} — uploaded by {entry.userName} on {new Date(entry.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" size="sm" className="shrink-0 text-muted-foreground hover:text-destructive" data-testid={`button-delete-knowledge-${entry.id}`}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Remove Knowledge Entry</AlertDialogTitle>
                            <AlertDialogDescription>
                              This will permanently remove "{entry.title}" from the knowledge base. MiroBrain will no longer reference this content in any conversations.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => deleteKnowledgeMutation.mutate(entry.id)}
                              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            >
                              Remove
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {stats && !statsLoading && messages.length === 0 && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 py-4">
              <Card className="bg-card/50 border-border/50">
                <CardContent className="p-3 text-center">
                  <p className="text-2xl font-bold text-primary" data-testid="stat-leads">{stats.totalLeads.toLocaleString()}</p>
                  <p className="text-xs text-muted-foreground">Total Leads</p>
                </CardContent>
              </Card>
              <Card className="bg-card/50 border-border/50">
                <CardContent className="p-3 text-center">
                  <p className="text-2xl font-bold text-green-400" data-testid="stat-accounts">{stats.totalAccounts}</p>
                  <p className="text-xs text-muted-foreground">Accounts</p>
                </CardContent>
              </Card>
              <Card className="bg-card/50 border-border/50">
                <CardContent className="p-3 text-center">
                  <p className="text-2xl font-bold text-blue-400" data-testid="stat-partners">{stats.totalPartners}</p>
                  <p className="text-xs text-muted-foreground">Partners</p>
                </CardContent>
              </Card>
              <Card className="bg-card/50 border-border/50">
                <CardContent className="p-3 text-center">
                  <p className="text-2xl font-bold text-amber-400" data-testid="stat-complaints">{stats.openComplaints}</p>
                  <p className="text-xs text-muted-foreground">Open Complaints</p>
                </CardContent>
              </Card>
            </div>
          )}

          <div className="flex-1 overflow-y-auto py-4 space-y-4 min-h-0">
            {messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full space-y-6">
                <div className="text-center space-y-2">
                  <div className="p-4 rounded-full bg-gradient-to-br from-primary/20 to-purple-500/20 border border-primary/30 w-fit mx-auto">
                    <Sparkles className="w-8 h-8 text-primary" />
                  </div>
                  <h2 className="text-xl font-semibold">What can I help you with?</h2>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto">
                    I can analyze your business data, suggest improvements, identify risks, and recommend new features for MIRODATA.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-2xl w-full">
                  {SUGGESTION_PROMPTS.map((prompt, i) => (
                    <button
                      key={i}
                      onClick={() => sendMessage(prompt.text)}
                      className="flex items-center gap-3 p-3 rounded-lg border border-border/50 bg-card/30 hover:bg-card/60 hover:border-primary/30 transition-all text-left text-sm"
                      disabled={isStreaming}
                      data-testid={`suggestion-${i}`}
                    >
                      <prompt.icon className={`w-4 h-4 shrink-0 ${prompt.color}`} />
                      <span className="text-muted-foreground">{prompt.text}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, i) => (
                <div
                  key={i}
                  className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                  data-testid={`message-${msg.role}-${i}`}
                >
                  {msg.role === "assistant" && (
                    <div className="shrink-0 mt-1">
                      <div className="p-1.5 rounded-md bg-gradient-to-br from-primary/20 to-purple-500/20 border border-primary/30">
                        <Brain className="w-4 h-4 text-primary" />
                      </div>
                    </div>
                  )}
                  <div
                    className={`rounded-lg px-4 py-3 max-w-[80%] ${
                      msg.role === "user"
                        ? "bg-primary text-primary-foreground"
                        : "bg-card border border-border"
                    }`}
                  >
                    {msg.role === "assistant" ? (
                      <div className="text-sm leading-relaxed">
                        {msg.content ? formatMarkdown(msg.content) : (
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>
                              {aiPhase === "consulting"
                                ? "Consulting AI council (GPT-5.2, Claude, DeepSeek)..."
                                : aiPhase === "synthesizing"
                                ? "Synthesizing insights..."
                                : "Analyzing your data..."}
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-sm">{msg.content}</p>
                    )}
                  </div>
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="border-t border-border pt-4 pb-2">
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2">
                {attachments.map((att, idx) => {
                  const Icon = getFileIcon(att.type);
                  return (
                    <Badge key={idx} variant="secondary" className="gap-1.5 pr-1 py-1" data-testid={`badge-attachment-${idx}`}>
                      <Icon className="w-3 h-3" />
                      <span className="text-xs max-w-[150px] truncate">{att.filename}</span>
                      <button
                        onClick={() => removeAttachment(idx)}
                        className="ml-1 hover:bg-muted rounded p-0.5"
                        data-testid={`button-remove-attachment-${idx}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </Badge>
                  );
                })}
              </div>
            )}
            <div className="flex gap-2">
              {canTeach && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    accept=".mp3,.mp4,.wav,.m4a,.ogg,.aac,.webm,.mov,.avi,.pdf,.txt,.doc,.docx,.csv,.rtf,.xlsx,.xls,.pptx,.ppt,.json,.xml,.yaml,.yml,.md,.html,.htm,.png,.jpg,.jpeg,.gif,.webp,.svg,.js,.ts,.py,.java,.cpp,.c,.go,.rb,.php,.sql"
                    onChange={handleFileUpload}
                    data-testid="input-file-upload"
                  />
                  <Button
                    variant="outline"
                    size="icon"
                    className="shrink-0 h-[44px] w-[44px]"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isStreaming || uploading}
                    title="Attach a file (MP3, MP4, PDF, TXT)"
                    data-testid="button-attach-file"
                  >
                    {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
                  </Button>
                </>
              )}
              <Textarea
                ref={textareaRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={attachments.length > 0 ? "Ask about the attached files..." : "Ask MiroBrain anything about your business..."}
                className="resize-none min-h-[44px] max-h-32"
                rows={1}
                disabled={isStreaming}
                data-testid="input-mirobrain-message"
              />
              <Button
                onClick={() => sendMessage(input)}
                disabled={!input.trim() || isStreaming}
                className="px-3 shrink-0"
                data-testid="button-send-message"
              >
                {isStreaming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground mt-2 text-center">
              MiroBrain analyzes your live app data to provide personalized insights and suggestions. Attach files or paste URLs (YouTube, Google Drive, web pages) for the AI to learn from.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
