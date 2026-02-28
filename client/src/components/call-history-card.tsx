import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  PhoneIncoming, PhoneOutgoing, PhoneCall, Mic, ChevronDown, ChevronRight,
  Clock, Loader2, Sparkles
} from "lucide-react";
import type { RingcentralCallLog } from "@shared/schema";

export function CallHistoryCard({ entityType, entityId }: { entityType: "account" | "partner"; entityId: number }) {
  const [expandedCall, setExpandedCall] = useState<number | null>(null);
  const endpoint = entityType === "account"
    ? `/api/cleaning-accounts/${entityId}/call-logs`
    : `/api/partners/${entityId}/call-logs`;

  const { data: calls = [], isLoading } = useQuery<RingcentralCallLog[]>({
    queryKey: [endpoint],
    refetchInterval: (query) => {
      const data = query.state.data as RingcentralCallLog[] | undefined;
      if (data?.some(c => c.aiProcessing)) return 3000;
      return false;
    },
  });

  const formatDate = (d: string | Date | null) => {
    if (!d) return "Unknown";
    return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };
  const formatTime = (d: string | Date | null) => {
    if (!d) return "";
    return new Date(d).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  };
  const formatDuration = (secs: number | null) => {
    if (!secs) return "0s";
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  };

  return (
    <Card data-testid="card-call-history">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Mic className="w-4 h-4" />
          Call History
          {calls.length > 0 && (
            <Badge variant="secondary" data-testid="badge-call-count">{calls.length}</Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : calls.length === 0 ? (
          <div className="py-8 text-center">
            <PhoneCall className="w-8 h-8 mx-auto text-muted-foreground mb-2" />
            <p className="text-sm text-muted-foreground">No calls logged</p>
            <p className="text-xs text-muted-foreground mt-1">Calls will appear here after syncing with RingCentral</p>
          </div>
        ) : (
          <div className="space-y-2">
            {calls.map(call => (
              <Collapsible
                key={call.id}
                open={expandedCall === call.id}
                onOpenChange={(open) => setExpandedCall(open ? call.id : null)}
              >
                <div className="border rounded-lg" data-testid={`card-call-${call.id}`}>
                  <CollapsibleTrigger className="w-full p-3 flex items-center gap-3 hover:bg-muted/50 transition-colors" data-testid={`trigger-call-${call.id}`}>
                    <div className="shrink-0">
                      {call.direction === "Inbound" ? (
                        <PhoneIncoming className="w-4 h-4 text-green-500" />
                      ) : (
                        <PhoneOutgoing className="w-4 h-4 text-blue-500" />
                      )}
                    </div>
                    <div className="flex-1 text-left min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium" data-testid={`text-call-number-${call.id}`}>
                          {call.contactName || (call.direction === "Inbound" ? call.fromNumber : call.toNumber) || "Unknown"}
                        </span>
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">{call.direction}</Badge>
                        {call.result && (
                          <Badge
                            variant="outline"
                            className={`text-[10px] px-1.5 py-0 ${call.result === "Accepted" ? "border-green-500/40 text-green-500" : call.result === "Missed" ? "border-red-500/40 text-red-500" : ""}`}
                          >
                            {call.result}
                          </Badge>
                        )}
                        {call.aiProcessing && (
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 gap-1">
                            <Loader2 className="w-2.5 h-2.5 animate-spin" />
                            Transcribing...
                          </Badge>
                        )}
                        {call.aiNotes && !call.aiProcessing && (
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 gap-1 bg-purple-500/10 text-purple-500 border-purple-500/30">
                            <Sparkles className="w-2.5 h-2.5" />
                            AI Notes
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
                        <span>{formatDate(call.startTime)}</span>
                        <span>{formatTime(call.startTime)}</span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatDuration(call.duration)}
                        </span>
                      </div>
                    </div>
                    {expandedCall === call.id ? (
                      <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                    )}
                  </CollapsibleTrigger>

                  <CollapsibleContent>
                    <div className="px-3 pb-3 space-y-3 border-t pt-3">
                      {call.recordingUrl && (
                        <div>
                          <Label className="text-xs text-muted-foreground mb-1 block">Recording</Label>
                          <audio controls preload="metadata" className="w-full h-8" data-testid={`audio-call-${call.id}`}>
                            <source src={`/api/ringcentral/recordings/${call.id}/audio`} />
                          </audio>
                        </div>
                      )}
                      {call.aiProcessing && (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>AI is transcribing and analyzing this call...</span>
                        </div>
                      )}
                      {call.transcription && !call.aiProcessing && (
                        <div>
                          <Label className="text-xs text-muted-foreground mb-1 block">Transcription</Label>
                          <div className="text-xs bg-muted/50 rounded p-2 max-h-32 overflow-y-auto whitespace-pre-wrap" data-testid={`text-transcription-${call.id}`}>
                            {call.transcription}
                          </div>
                        </div>
                      )}
                      {call.aiNotes && !call.aiProcessing && (
                        <div>
                          <Label className="text-xs text-muted-foreground mb-1 flex items-center gap-1">
                            <Sparkles className="w-3 h-3 text-purple-500" /> Key Points
                          </Label>
                          <div className="text-xs bg-purple-500/5 border border-purple-500/20 rounded p-2 whitespace-pre-wrap" data-testid={`text-ai-notes-${call.id}`}>
                            {call.aiNotes}
                          </div>
                        </div>
                      )}
                      {call.aiNextSteps && !call.aiProcessing && (
                        <div>
                          <Label className="text-xs text-muted-foreground mb-1 flex items-center gap-1">
                            <Sparkles className="w-3 h-3 text-purple-500" /> Next Steps
                          </Label>
                          <div className="text-xs bg-purple-500/5 border border-purple-500/20 rounded p-2 whitespace-pre-wrap" data-testid={`text-ai-next-steps-${call.id}`}>
                            {call.aiNextSteps}
                          </div>
                        </div>
                      )}
                      {!call.recordingUrl && !call.transcription && !call.aiProcessing && (
                        <p className="text-xs text-muted-foreground py-1">No recording available for this call</p>
                      )}
                    </div>
                  </CollapsibleContent>
                </div>
              </Collapsible>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
