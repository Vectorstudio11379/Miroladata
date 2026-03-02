import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useRcWidget } from "@/lib/rc-widget";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Phone, MessageSquare, Loader2 } from "lucide-react";

type RCStatus = { connected: boolean };
type RCPhoneNumber = { phoneNumber: string; usageType: string; type: string };

interface ClickToCallProps {
  phoneNumber: string;
  contactName?: string;
}

export function ClickToCall({ phoneNumber, contactName }: ClickToCallProps) {
  const { toast } = useToast();
  const widget = useRcWidget();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("call");
  const [smsText, setSmsText] = useState("");
  const [fromNumber, setFromNumber] = useState("");

  const { data: status } = useQuery<RCStatus>({
    queryKey: ["/api/ringcentral/status"],
  });

  const { data: phoneNumbers } = useQuery<RCPhoneNumber[]>({
    queryKey: ["/api/ringcentral/phone-numbers"],
    enabled: status?.connected === true,
  });

  const smsMutation = useMutation({
    mutationFn: async () => {
      const directNum = phoneNumbers?.find(p => p.usageType === "DirectNumber")?.phoneNumber;
      const from = fromNumber || directNum || phoneNumbers?.[0]?.phoneNumber;
      if (!from) throw new Error("No from number available");
      if (!smsText.trim()) throw new Error("Message is empty");
      await apiRequest("POST", "/api/ringcentral/sms", { fromNumber: from, toNumber: phoneNumber, text: smsText });
    },
    onSuccess: () => {
      toast({ title: "SMS sent", description: `Message sent to ${contactName || phoneNumber}` });
      setSmsText("");
      setOpen(false);
    },
    onError: (err: Error) => toast({ title: "SMS failed", description: err.message, variant: "destructive" }),
  });

  const handleCall = () => {
    if (!widget.isLoggedIn || !widget.widgetReady) {
      toast({
        title: "Browser phone not ready",
        description: widget.widgetAuthFailed
          ? "Browser calling could not authenticate. Please check the RingCentral page for details."
          : "Browser phone is still connecting. Please try again in a moment.",
        variant: "destructive",
      });
      return;
    }
    const success = widget.dial(phoneNumber);
    if (success) {
      toast({ title: "Browser call initiated", description: `Calling ${contactName || phoneNumber} via browser` });
      setOpen(false);
    } else {
      toast({ title: "Call failed", description: "Could not initiate browser call. Please try from the RingCentral page.", variant: "destructive" });
    }
  };

  if (!status?.connected) {
    return null;
  }

  const browserReady = widget.isLoggedIn && widget.widgetReady;

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="h-6 w-6 text-muted-foreground hover:text-primary"
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        data-testid="button-click-to-call"
        title={`Call or text ${contactName || phoneNumber}`}
      >
        <Phone className="w-3.5 h-3.5" />
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Phone className="w-5 h-5 text-primary" />
              {contactName || phoneNumber}
            </DialogTitle>
          </DialogHeader>

          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="w-full">
              <TabsTrigger value="call" className="flex-1 gap-1" data-testid="tab-call">
                <Phone className="w-3.5 h-3.5" /> Call
              </TabsTrigger>
              <TabsTrigger value="sms" className="flex-1 gap-1" data-testid="tab-sms">
                <MessageSquare className="w-3.5 h-3.5" /> SMS
              </TabsTrigger>
            </TabsList>

            <TabsContent value="call" className="space-y-4 mt-4">
              <div className="text-sm text-muted-foreground">
                Calling: <span className="font-mono font-medium text-foreground">{phoneNumber}</span>
              </div>
              <div className="text-xs text-muted-foreground bg-muted/50 rounded p-2">
                {browserReady
                  ? "Audio will connect through your browser — no phone needed."
                  : widget.widgetAuthFailed
                    ? "Browser phone could not authenticate. Please check the RingCentral page."
                    : "Browser phone is connecting... Please wait a moment."}
              </div>
              {widget.micPermission === "denied" && (
                <p className="text-xs text-red-500 font-medium">⚠ Microphone access denied. Please allow mic access in your browser settings.</p>
              )}
              <Button
                className="w-full"
                onClick={handleCall}
                disabled={!browserReady}
                data-testid="button-initiate-call"
              >
                <Phone className="w-4 h-4 mr-2" />
                {browserReady ? "Browser Call" : widget.widgetAuthFailed ? "Browser Call Unavailable" : "Connecting..."}
              </Button>
            </TabsContent>

            <TabsContent value="sms" className="space-y-4 mt-4">
              <div className="text-sm text-muted-foreground">
                To: <span className="font-mono font-medium text-foreground">{phoneNumber}</span>
              </div>
              {phoneNumbers && phoneNumbers.length > 1 && (
                <div>
                  <label className="text-xs text-muted-foreground">From number</label>
                  <Select value={fromNumber || phoneNumbers.find(p => p.usageType === "DirectNumber")?.phoneNumber || phoneNumbers[0]?.phoneNumber} onValueChange={setFromNumber}>
                    <SelectTrigger data-testid="select-from-number-sms">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {phoneNumbers.map((pn) => (
                        <SelectItem key={pn.phoneNumber} value={pn.phoneNumber}>
                          {pn.phoneNumber} {pn.usageType === "MainCompanyNumber" ? "(Main)" : pn.usageType === "DirectNumber" ? "(Direct)" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <Textarea
                placeholder="Type your message..."
                value={smsText}
                onChange={(e) => setSmsText(e.target.value)}
                rows={3}
                data-testid="input-sms-text"
              />
              <Button
                className="w-full"
                onClick={() => smsMutation.mutate()}
                disabled={smsMutation.isPending || !smsText.trim()}
                data-testid="button-send-sms"
              >
                {smsMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <MessageSquare className="w-4 h-4 mr-2" />}
                Send SMS
              </Button>
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
    </>
  );
}
