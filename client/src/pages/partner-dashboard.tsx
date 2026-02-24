import { useState, useRef, useEffect, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LogOut, Building2, MapPin, Phone, Mail, Calendar, FileText, Clock, User2, Users, Video, Upload, Trash2, Play, Square, Loader2, MessageCircle, Send, Plus, ArrowLeft } from "lucide-react";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/queryClient";
import { PartnerPackageGate } from "@/components/partner-package-gate";
import { GeoDenialDialog } from "@/components/geo-denial";
import type { CleaningAccount, Partner, FinalWalkthrough, ActiveClean } from "@shared/schema";

type CleaningScheduleEntry = { day: string; cadence: string };

function formatCadence(cadence: string): string {
  const map: Record<string, string> = {
    every: "Every week",
    every_other: "Every other week",
    "1st_and_3rd": "1st & 3rd",
    "2nd_and_4th": "2nd & 4th",
    once_a_month: "Once a month",
  };
  return map[cadence] || cadence;
}

type EnrichedWalkthrough = FinalWalkthrough & { accountName: string };

export default function PartnerDashboard() {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const [showUploadDialog, setShowUploadDialog] = useState(false);
  const [uploadAccountId, setUploadAccountId] = useState("");
  const [uploadNotes, setUploadNotes] = useState("");
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showGeoDenial, setShowGeoDenial] = useState(false);
  const [geoDenialDistance, setGeoDenialDistance] = useState<number | undefined>();
  const [geoCheckingAccountId, setGeoCheckingAccountId] = useState<number | null>(null);
  const [showChatDialog, setShowChatDialog] = useState(false);
  const [selectedChatConvId, setSelectedChatConvId] = useState<number | null>(null);
  const [chatMessageInput, setChatMessageInput] = useState("");
  const [showNewChatDialog, setShowNewChatDialog] = useState(false);
  const [newChatTeamMemberId, setNewChatTeamMemberId] = useState("");
  const chatMessagesEndRef = useRef<HTMLDivElement>(null);

  const { data: partner, isLoading: partnerLoading } = useQuery<Partner | null>({
    queryKey: ["/api/partner/profile"],
  });

  const { data: accounts, isLoading: accountsLoading } = useQuery<CleaningAccount[]>({
    queryKey: ["/api/partner/my-accounts"],
  });

  const { data: myWalkthroughs } = useQuery<EnrichedWalkthrough[]>({
    queryKey: ["/api/partner/final-walkthroughs"],
  });

  const { data: activeCleans } = useQuery<ActiveClean[]>({
    queryKey: ["/api/partner/active-cleans"],
    refetchInterval: 30000,
  });

  type ChatConvEnriched = { id: number; partnerId: number; teamMemberId: number; partnerName: string; teamMemberName: string; teamMemberTitle: string; lastMessage: { content: string; senderId: number; createdAt: string } | null; unreadCount: number };
  type ChatDesignationEnriched = { id: number; userId: number; title: string; userName: string };
  type ChatMsg = { id: number; conversationId: number; senderId: number; content: string; readAt: string | null; createdAt: string };

  const { data: chatConversations } = useQuery<ChatConvEnriched[]>({
    queryKey: ["/api/chat/conversations"],
    refetchInterval: 5000,
  });

  const { data: chatDesignations } = useQuery<ChatDesignationEnriched[]>({
    queryKey: ["/api/chat/designations"],
  });

  const { data: chatMessages } = useQuery<ChatMsg[]>({
    queryKey: ["/api/chat/conversations", selectedChatConvId, "messages"],
    queryFn: async () => {
      if (!selectedChatConvId) return [];
      const res = await fetch(`/api/chat/conversations/${selectedChatConvId}/messages`);
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    enabled: !!selectedChatConvId,
    refetchInterval: 3000,
  });

  const sortedChatMessages = chatMessages ? [...chatMessages].reverse() : [];

  useEffect(() => {
    if (chatMessagesEndRef.current && selectedChatConvId) {
      chatMessagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [sortedChatMessages.length, selectedChatConvId]);

  const sendChatMutation = useMutation({
    mutationFn: async (content: string) => {
      const res = await apiRequest("POST", `/api/chat/conversations/${selectedChatConvId}/messages`, { content });
      return res.json();
    },
    onSuccess: () => {
      setChatMessageInput("");
      queryClient.invalidateQueries({ queryKey: ["/api/chat/conversations", selectedChatConvId, "messages"] });
      queryClient.invalidateQueries({ queryKey: ["/api/chat/conversations"] });
    },
  });

  const createChatMutation = useMutation({
    mutationFn: async (teamMemberId: number) => {
      const res = await apiRequest("POST", "/api/chat/conversations", { teamMemberId });
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/chat/conversations"] });
      setSelectedChatConvId(data.id);
      setShowNewChatDialog(false);
      setNewChatTeamMemberId("");
      setShowChatDialog(true);
    },
  });

  const totalChatUnread = chatConversations?.reduce((sum, c) => sum + c.unreadCount, 0) || 0;

  useEffect(() => {
    if (showUploadDialog && accounts && accounts.length === 1 && !uploadAccountId) {
      setUploadAccountId(String(accounts[0].id));
    }
  }, [showUploadDialog, accounts, uploadAccountId]);

  const getUserLocation = useCallback((): Promise<{ latitude: number; longitude: number }> => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error("Geolocation is not supported by your browser"));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        (err) => reject(new Error(err.code === 1 ? "Location access denied. Please enable location services." : "Could not get your location. Please try again.")),
        { enableHighAccuracy: true, timeout: 15000 }
      );
    });
  }, []);

  const startCleanMutation = useMutation({
    mutationFn: async (accountId: number) => {
      setGeoCheckingAccountId(accountId);
      const location = await getUserLocation();
      const res = await fetch("/api/partner/start-clean", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId, ...location }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.message === "geo_denied") {
          setGeoDenialDistance(data.distance);
          setShowGeoDenial(true);
          throw new Error("geo_denied");
        }
        throw new Error(data.message || "Failed to start clean");
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/partner/active-cleans"] });
      toast({ title: "Clean started!", description: "Timer is running. End the clean when you're done." });
      setGeoCheckingAccountId(null);
    },
    onError: (err: Error) => {
      setGeoCheckingAccountId(null);
      if (err.message !== "geo_denied") {
        toast({ title: "Cannot start clean", description: err.message, variant: "destructive" });
      }
    },
  });

  const endCleanMutation = useMutation({
    mutationFn: async (accountId: number) => {
      const res = await fetch("/api/partner/end-clean", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId }),
      });
      if (!res.ok) throw new Error("Failed to end clean");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/partner/active-cleans"] });
      toast({ title: "Clean completed!" });
    },
  });

  const getActiveCleanForAccount = (accountId: number) => {
    return activeCleans?.find(c => c.accountId === accountId);
  };

  const getCleanDuration = (startedAt: string | Date) => {
    const start = new Date(startedAt).getTime();
    const diff = Date.now() - start;
    const hours = Math.floor(diff / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    return hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
  };

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (uploadFiles.length === 0 || !uploadAccountId) throw new Error("Missing required fields");
      const location = await getUserLocation();
      const geoRes = await fetch("/api/partner/check-geo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: Number(uploadAccountId), ...location }),
      });
      const geoData = await geoRes.json();
      if (!geoRes.ok || !geoData.allowed) {
        setShowUploadDialog(false);
        setGeoDenialDistance(geoData.distance);
        setShowGeoDenial(true);
        throw new Error("geo_denied");
      }
      const formData = new FormData();
      uploadFiles.forEach(f => formData.append("files", f));
      formData.append("accountId", uploadAccountId);
      if (uploadNotes) formData.append("notes", uploadNotes);
      const res = await fetch("/api/partner/final-walkthroughs", {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Upload failed");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/partner/final-walkthroughs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/partner/active-cleans"] });
      toast({ title: "Walkthrough uploaded successfully" });
      setShowUploadDialog(false);
      setUploadAccountId("");
      setUploadNotes("");
      setUploadFiles([]);
    },
    onError: (err: Error) => {
      if (err.message !== "geo_denied") {
        toast({ title: "Upload failed", description: err.message, variant: "destructive" });
      }
    },
  });

  const deleteWalkthroughMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/partner/final-walkthroughs/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/partner/final-walkthroughs"] });
      toast({ title: "Walkthrough deleted" });
    },
  });

  const isLoading = partnerLoading || accountsLoading;

  const formatDate = (d: string | Date) => {
    const date = new Date(d);
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  };

  return (
    <PartnerPackageGate>
    <>
    <div className="min-h-screen bg-black text-white">
      <header className="border-b border-zinc-800 bg-zinc-950">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-red-600 rounded-md flex items-center justify-center font-bold text-sm">M</div>
            <div>
              <h1 className="text-sm font-bold tracking-tight">MIRODATA</h1>
              <p className="text-xs text-zinc-500">Partner Portal</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-zinc-400">{user?.name}</span>
            <Button variant="ghost" size="sm" onClick={() => logout()} data-testid="button-partner-logout">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-48 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : (
          <>
            <div className="space-y-1">
              <h2 className="text-xl font-bold">Welcome, {partner?.name || user?.name}</h2>
              <p className="text-zinc-400 text-sm">Here are the accounts assigned to you.</p>
            </div>

            {partner && (
              <Card className="bg-zinc-900 border-zinc-800">
                <CardContent className="p-4">
                  <div className="flex flex-wrap gap-4 text-sm">
                    {partner.email && (
                      <div className="flex items-center gap-2 text-zinc-400">
                        <Mail className="h-4 w-4" /> {partner.email}
                      </div>
                    )}
                    {partner.phone && (
                      <div className="flex items-center gap-2 text-zinc-400">
                        <Phone className="h-4 w-4" /> {partner.phone}
                      </div>
                    )}
                    {partner.region && (
                      <div className="flex items-center gap-2 text-zinc-400">
                        <MapPin className="h-4 w-4" /> {partner.region}
                      </div>
                    )}
                    <Badge variant="outline" className={partner.status === "active" ? "border-green-600 text-green-400" : "border-zinc-600 text-zinc-400"}>
                      {partner.status}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            )}

            {!accounts || accounts.length === 0 ? (
              <Card className="bg-zinc-900 border-zinc-800">
                <CardContent className="p-12 text-center">
                  <Building2 className="h-12 w-12 mx-auto text-zinc-600 mb-4" />
                  <h3 className="text-lg font-medium text-zinc-300">No Accounts Assigned Yet</h3>
                  <p className="text-zinc-500 text-sm mt-2">You'll see your assigned cleaning accounts here once the admin assigns them to you.</p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-zinc-300">Assigned Accounts ({accounts.length})</h3>
                </div>
                {accounts.map(account => (
                  <Card key={account.id} className="bg-zinc-900 border-zinc-800" data-testid={`card-partner-account-${account.id}`}>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-base flex items-center gap-2">
                          <Building2 className="h-4 w-4 text-red-500" />
                          {account.name}
                        </CardTitle>
                        <Badge variant="outline" className={account.status === "active" ? "border-green-600 text-green-400" : "border-zinc-600"}>
                          {account.status}
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                        {(account.address || account.city || account.state) && (
                          <div className="flex items-start gap-2 text-zinc-400">
                            <MapPin className="h-4 w-4 mt-0.5 shrink-0" />
                            <span>{[account.address, account.city, account.state, account.zip].filter(Boolean).join(", ")}</span>
                          </div>
                        )}
                        {account.contactName && (
                          <div className="flex items-center gap-2 text-zinc-400">
                            <User2 className="h-4 w-4 shrink-0" />
                            <span>{account.contactName}</span>
                          </div>
                        )}
                        {account.contactPhone && (
                          <div className="flex items-center gap-2 text-zinc-400">
                            <Phone className="h-4 w-4 shrink-0" />
                            <span>{account.contactPhone}</span>
                          </div>
                        )}
                        {account.contactEmail && (
                          <div className="flex items-center gap-2 text-zinc-400">
                            <Mail className="h-4 w-4 shrink-0" />
                            <span>{account.contactEmail}</span>
                          </div>
                        )}
                        {account.frequency && (
                          <div className="flex items-center gap-2 text-zinc-400">
                            <Clock className="h-4 w-4 shrink-0" />
                            <span>{account.frequency}</span>
                          </div>
                        )}
                        {account.buildingType && (
                          <div className="flex items-center gap-2 text-zinc-400">
                            <Building2 className="h-4 w-4 shrink-0" />
                            <span>{account.buildingType}</span>
                          </div>
                        )}
                      </div>

                      {account.cleaningSchedule && (account.cleaningSchedule as CleaningScheduleEntry[]).length > 0 && (
                        <div>
                          <p className="text-xs font-medium text-zinc-500 mb-1">Cleaning Schedule</p>
                          <div className="flex flex-wrap gap-1">
                            {(account.cleaningSchedule as CleaningScheduleEntry[]).map((entry, i) => (
                              <Badge key={i} variant="secondary" className="text-xs bg-zinc-800">
                                <Calendar className="h-3 w-3 mr-1" />
                                {entry.day} — {formatCadence(entry.cadence)}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}

                      {account.scopeNotes && (
                        <div>
                          <p className="text-xs font-medium text-zinc-500 mb-1">Scope Notes</p>
                          <p className="text-sm text-zinc-400">{account.scopeNotes}</p>
                        </div>
                      )}

                      {account.scopeOfWorkFile && (
                        <a
                          href={`/api/cleaning-accounts/${account.id}/scope-pdf`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-2 text-sm text-red-400 hover:text-red-300"
                          data-testid={`link-sow-${account.id}`}
                        >
                          <FileText className="h-4 w-4" />
                          View Scope of Work
                        </a>
                      )}

                      {(() => {
                        const activeClean = getActiveCleanForAccount(account.id);
                        const isChecking = geoCheckingAccountId === account.id;
                        if (activeClean) {
                          return (
                            <div className="flex items-center gap-3 pt-2 border-t border-zinc-800">
                              <div className="flex items-center gap-2 text-green-400 text-sm">
                                <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
                                Cleaning in progress — {getCleanDuration(activeClean.startedAt)}
                              </div>
                              <Button
                                size="sm"
                                variant="outline"
                                className="border-red-600 text-red-400 hover:bg-red-600/20 ml-auto"
                                onClick={() => endCleanMutation.mutate(account.id)}
                                disabled={endCleanMutation.isPending}
                                data-testid={`button-end-clean-${account.id}`}
                              >
                                <Square className="h-3 w-3 mr-1" />
                                {endCleanMutation.isPending ? "Ending..." : "End Clean"}
                              </Button>
                            </div>
                          );
                        }
                        return (
                          <div className="pt-2 border-t border-zinc-800">
                            <Button
                              className="w-full bg-green-600 hover:bg-green-700 text-white font-semibold"
                              onClick={() => startCleanMutation.mutate(account.id)}
                              disabled={isChecking || startCleanMutation.isPending}
                              data-testid={`button-start-clean-${account.id}`}
                            >
                              {isChecking ? (
                                <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Checking location...</>
                              ) : (
                                <><Play className="h-4 w-4 mr-2" /> START CLEAN</>
                              )}
                            </Button>
                          </div>
                        );
                      })()}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            <div className="space-y-4 pt-4 border-t border-zinc-800">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-zinc-300 flex items-center gap-2">
                  <MessageCircle className="h-4 w-4 text-red-500" />
                  Messages
                  {totalChatUnread > 0 && (
                    <Badge className="bg-red-600 text-white text-xs px-1.5 py-0" data-testid="badge-partner-chat-unread">{totalChatUnread}</Badge>
                  )}
                </h3>
                <Button
                  size="sm"
                  className="bg-red-600 hover:bg-red-700"
                  onClick={() => setShowNewChatDialog(true)}
                  data-testid="button-new-partner-chat"
                >
                  <Plus className="h-4 w-4 mr-1" />
                  New Message
                </Button>
              </div>

              {chatConversations && chatConversations.length > 0 ? (
                <div className="space-y-2">
                  {chatConversations.map(conv => (
                    <Card
                      key={conv.id}
                      className="bg-zinc-900 border-zinc-800 cursor-pointer hover:border-zinc-700 transition-colors"
                      onClick={() => { setSelectedChatConvId(conv.id); setShowChatDialog(true); }}
                      data-testid={`partner-conv-${conv.id}`}
                    >
                      <CardContent className="p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium text-zinc-200">{conv.teamMemberName}</span>
                              {conv.teamMemberTitle && (
                                <Badge variant="outline" className="text-xs border-zinc-700 text-zinc-400">{conv.teamMemberTitle}</Badge>
                              )}
                              {conv.unreadCount > 0 && (
                                <Badge className="bg-red-600 text-white text-xs px-1.5 py-0">{conv.unreadCount}</Badge>
                              )}
                            </div>
                            {conv.lastMessage && (
                              <p className="text-xs text-zinc-500 truncate mt-0.5">{conv.lastMessage.content}</p>
                            )}
                          </div>
                          {conv.lastMessage && (
                            <span className="text-xs text-zinc-600 whitespace-nowrap">{(() => { const d = new Date(conv.lastMessage.createdAt); const diff = Date.now() - d.getTime(); if (diff < 60000) return "Now"; if (diff < 3600000) return `${Math.floor(diff/60000)}m`; if (diff < 86400000) return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); return d.toLocaleDateString("en-US", { month: "short", day: "numeric" }); })()}</span>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : (
                <Card className="bg-zinc-900 border-zinc-800">
                  <CardContent className="p-6 text-center">
                    <MessageCircle className="h-8 w-8 mx-auto text-zinc-600 mb-2" />
                    <p className="text-sm text-zinc-500">No messages yet. Start a conversation with your team contacts.</p>
                  </CardContent>
                </Card>
              )}
            </div>

            {accounts && accounts.length > 0 && (
              <div className="space-y-4 pt-4 border-t border-zinc-800">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-zinc-300 flex items-center gap-2">
                    <Video className="h-4 w-4 text-red-500" />
                    Final Walkthroughs
                  </h3>
                  <Button
                    size="sm"
                    className="bg-red-600 hover:bg-red-700"
                    onClick={async () => {
                      const targetAccountId = uploadAccountId || (accounts && accounts.length === 1 ? String(accounts[0].id) : "");
                      if (targetAccountId) {
                        try {
                          const location = await getUserLocation();
                          const res = await fetch("/api/partner/check-geo", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ accountId: Number(targetAccountId), ...location }),
                          });
                          const data = await res.json();
                          if (!res.ok || !data.allowed) {
                            setGeoDenialDistance(data.distance);
                            setShowGeoDenial(true);
                            return;
                          }
                        } catch (err: any) {
                          toast({ title: "Location check failed", description: err.message, variant: "destructive" });
                          return;
                        }
                      }
                      if (accounts && accounts.length === 1) {
                        setUploadAccountId(String(accounts[0].id));
                      }
                      setShowUploadDialog(true);
                    }}
                    data-testid="button-upload-walkthrough"
                  >
                    <Upload className="h-4 w-4 mr-2" />
                    Upload Final Walkthrough
                  </Button>
                </div>

                {myWalkthroughs && myWalkthroughs.length > 0 ? (
                  <div className="space-y-3">
                    {myWalkthroughs.map(fw => (
                      <Card key={fw.id} className="bg-zinc-900 border-zinc-800" data-testid={`card-my-walkthrough-${fw.id}`}>
                        <CardContent className="p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <Badge variant="secondary" className="text-xs bg-zinc-800 flex items-center gap-1 w-fit">
                                <Building2 className="w-3 h-3" /> {fw.accountName}
                              </Badge>
                              <p className="text-xs text-zinc-500 mt-1 flex items-center gap-1">
                                <Calendar className="w-3 h-3" />
                                {formatDate(fw.createdAt)}
                              </p>
                              {fw.cleaningDurationMinutes != null && (
                                <p className="text-xs text-zinc-500 mt-0.5 flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  Cleaning time: {fw.cleaningDurationMinutes >= 60
                                    ? `${Math.floor(fw.cleaningDurationMinutes / 60)}h ${fw.cleaningDurationMinutes % 60}m`
                                    : `${fw.cleaningDurationMinutes}m`}
                                </p>
                              )}
                            </div>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-red-400 hover:text-red-300 shrink-0"
                              onClick={() => deleteWalkthroughMutation.mutate(fw.id)}
                              disabled={deleteWalkthroughMutation.isPending}
                              data-testid={`button-delete-walkthrough-${fw.id}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                          <video
                            controls
                            className="w-full rounded-md bg-black"
                            src={`/api/final-walkthroughs/${fw.id}/video`}
                            preload="metadata"
                            data-testid={`video-my-walkthrough-${fw.id}`}
                          />
                          {fw.notes && (
                            <p className="text-sm text-zinc-400 bg-zinc-800 rounded p-2">{fw.notes}</p>
                          )}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                ) : (
                  <Card className="bg-zinc-900 border-zinc-800">
                    <CardContent className="p-8 text-center">
                      <Video className="h-8 w-8 mx-auto text-zinc-600 mb-2" />
                      <p className="text-sm text-zinc-500">No walkthroughs uploaded yet. Upload one after completing a clean.</p>
                    </CardContent>
                  </Card>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {showUploadDialog && (
        <Dialog open onOpenChange={() => setShowUploadDialog(false)}>
          <DialogContent className="bg-zinc-900 border-zinc-800 text-white">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Upload className="w-5 h-5 text-red-500" />
                Upload Final Walkthrough
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="text-zinc-300">Partner</Label>
                <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-zinc-800 border border-zinc-700 text-zinc-300 text-sm">
                  <Users className="w-4 h-4 text-zinc-500" />
                  {partner?.name || "You"}
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-zinc-300">Account</Label>
                {accounts && accounts.length === 1 ? (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-zinc-800 border border-zinc-700 text-zinc-300 text-sm">
                    <Building2 className="w-4 h-4 text-zinc-500" />
                    {accounts[0].name}
                  </div>
                ) : (
                  <Select value={uploadAccountId} onValueChange={setUploadAccountId}>
                    <SelectTrigger className="bg-zinc-800 border-zinc-700" data-testid="select-upload-account">
                      <SelectValue placeholder="Select an account" />
                    </SelectTrigger>
                    <SelectContent>
                      {accounts?.map(a => (
                        <SelectItem key={a.id} value={String(a.id)}>{a.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
              <div className="space-y-2">
                <Label className="text-zinc-300">Video Files</Label>
                <p className="text-xs text-zinc-500">You can select multiple clips — they'll be automatically combined into one video.</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  multiple
                  className="block w-full text-sm text-zinc-400 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:bg-red-600 file:text-white hover:file:bg-red-700 cursor-pointer"
                  onChange={(e) => setUploadFiles(e.target.files ? Array.from(e.target.files) : [])}
                  data-testid="input-upload-video"
                />
                {uploadFiles.length > 0 && (
                  <div className="text-xs text-zinc-500 space-y-0.5">
                    {uploadFiles.map((f, i) => (
                      <p key={i}>{f.name} ({(f.size / 1024 / 1024).toFixed(1)} MB)</p>
                    ))}
                    {uploadFiles.length > 1 && (
                      <p className="text-amber-400">These {uploadFiles.length} clips will be combined into one video.</p>
                    )}
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <Label className="text-zinc-300">Notes (optional)</Label>
                <Textarea
                  value={uploadNotes}
                  onChange={(e) => setUploadNotes(e.target.value)}
                  placeholder="Any notes about this walkthrough..."
                  className="bg-zinc-800 border-zinc-700"
                  data-testid="input-upload-notes"
                />
              </div>
              <Button
                className="w-full bg-red-600 hover:bg-red-700"
                onClick={() => uploadMutation.mutate()}
                disabled={!uploadAccountId || uploadFiles.length === 0 || uploadMutation.isPending}
                data-testid="button-submit-walkthrough"
              >
                {uploadMutation.isPending ? (uploadFiles.length > 1 ? "Combining & Uploading..." : "Uploading...") : "Upload Walkthrough"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {showChatDialog && selectedChatConvId && (
        <Dialog open onOpenChange={() => { setShowChatDialog(false); setSelectedChatConvId(null); setChatMessageInput(""); }}>
          <DialogContent className="bg-zinc-900 border-zinc-800 text-white max-w-lg h-[70vh] flex flex-col p-0">
            <DialogHeader className="px-4 pt-4 pb-2 border-b border-zinc-800">
              <DialogTitle className="flex items-center gap-2 text-zinc-200">
                <MessageCircle className="w-5 h-5 text-red-500" />
                {chatConversations?.find(c => c.id === selectedChatConvId)?.teamMemberName}
                {chatConversations?.find(c => c.id === selectedChatConvId)?.teamMemberTitle && (
                  <Badge variant="outline" className="text-xs border-zinc-700 text-zinc-400 ml-1">
                    {chatConversations?.find(c => c.id === selectedChatConvId)?.teamMemberTitle}
                  </Badge>
                )}
              </DialogTitle>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto px-4 py-2 space-y-3">
              {sortedChatMessages.length === 0 ? (
                <div className="flex items-center justify-center h-full">
                  <p className="text-sm text-zinc-500">No messages yet. Say hello!</p>
                </div>
              ) : (
                sortedChatMessages.map(msg => {
                  const isMe = msg.senderId === user?.id;
                  return (
                    <div key={msg.id} className={`flex ${isMe ? "justify-end" : "justify-start"}`} data-testid={`partner-msg-${msg.id}`}>
                      <div className={`max-w-[75%] rounded-2xl px-4 py-2 ${isMe ? "bg-red-600 text-white rounded-br-md" : "bg-zinc-800 text-zinc-200 rounded-bl-md"}`}>
                        <p className="text-sm whitespace-pre-wrap break-words">{msg.content}</p>
                        <p className={`text-xs mt-1 ${isMe ? "text-red-200" : "text-zinc-500"}`}>
                          {(() => { const d = new Date(msg.createdAt); const diff = Date.now() - d.getTime(); if (diff < 60000) return "Now"; if (diff < 3600000) return `${Math.floor(diff/60000)}m ago`; return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); })()}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatMessagesEndRef} />
            </div>
            <div className="px-4 py-3 border-t border-zinc-800">
              <div className="flex items-center gap-2">
                <Input
                  value={chatMessageInput}
                  onChange={(e) => setChatMessageInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (chatMessageInput.trim()) sendChatMutation.mutate(chatMessageInput.trim()); } }}
                  placeholder="Type a message..."
                  className="flex-1 bg-zinc-800 border-zinc-700"
                  data-testid="input-partner-chat-message"
                />
                <Button
                  size="icon"
                  className="bg-red-600 hover:bg-red-700"
                  onClick={() => chatMessageInput.trim() && sendChatMutation.mutate(chatMessageInput.trim())}
                  disabled={!chatMessageInput.trim() || sendChatMutation.isPending}
                  data-testid="button-partner-send-message"
                >
                  {sendChatMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {showNewChatDialog && (
        <Dialog open onOpenChange={() => { setShowNewChatDialog(false); setNewChatTeamMemberId(""); }}>
          <DialogContent className="bg-zinc-900 border-zinc-800 text-white">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-zinc-200">
                <Plus className="w-5 h-5 text-red-500" />
                New Conversation
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              {chatDesignations && chatDesignations.length > 0 ? (
                <div className="space-y-2">
                  <Label className="text-zinc-300">Select a team contact</Label>
                  {chatDesignations.map(d => (
                    <Card
                      key={d.id}
                      className={`bg-zinc-800 border-zinc-700 cursor-pointer hover:border-red-500/50 transition-colors ${newChatTeamMemberId === String(d.userId) ? "border-red-500" : ""}`}
                      onClick={() => setNewChatTeamMemberId(String(d.userId))}
                      data-testid={`select-chat-contact-${d.userId}`}
                    >
                      <CardContent className="p-3">
                        <p className="text-sm font-medium text-zinc-200">{d.userName}</p>
                        <p className="text-xs text-zinc-400">{d.title}</p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : (
                <div className="text-center p-4">
                  <p className="text-sm text-zinc-500">No team contacts are available for chat yet.</p>
                </div>
              )}
              <Button
                className="w-full bg-red-600 hover:bg-red-700"
                onClick={() => newChatTeamMemberId && createChatMutation.mutate(Number(newChatTeamMemberId))}
                disabled={!newChatTeamMemberId || createChatMutation.isPending}
                data-testid="button-partner-create-conversation"
              >
                {createChatMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <MessageCircle className="w-4 h-4 mr-2" />}
                Start Conversation
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      <GeoDenialDialog
        open={showGeoDenial}
        onClose={() => setShowGeoDenial(false)}
        distance={geoDenialDistance}
      />
    </div>
    </>
    </PartnerPackageGate>
  );
}
