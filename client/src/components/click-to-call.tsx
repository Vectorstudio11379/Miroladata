import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useRcSoftphone } from "@/lib/rc-softphone-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Phone, MessageSquare, Loader2, Globe } from "lucide-react";

type RCStatus = { connected: boolean };
type RCPhoneNumber = { phoneNumber: string; usageType: string; type: string };

interface ClickToCallProps {
  phoneNumber: string;
  contactName?: string;
}

export function ClickToCall({ phoneNumber, contactName }: ClickToCallProps) {
  const { toast } = useToast();
  const { isWidgetReady, isWidgetLoggedIn, dialNumber } = useRcSoftphone();
  const softphoneAvailable = isWidgetReady && isWidgetLoggedIn;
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

  const callMutation = useMutation({
    mutationFn: async () => {
      const from = fromNumber || phoneNumbers?.[0]?.phoneNumber;
      if (!from) throw new Error("No from number available");
      await apiRequest("POST", "/api/ringcentral/call", { fromNumber: from, toNumber: phoneNumber });
    },
    onSuccess: () => {
      toast({
        title: "Calling your phone now",
        description: `Answer your RingCentral phone to connect to ${contactName || phoneNumber}`,
      });
      setOpen(false);
    },
    onError: (err: Error) => toast({ title: "Call failed", description: err.message, variant: "destructive" }),
  });

  const smsMutation = useMutation({
    mutationFn: async () => {
      const from = fromNumber || phoneNumbers?.[0]?.phoneNumber;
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

  if (!status?.connected && !softphoneAvailable) {
    return null;
  }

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
              {softphoneAvailable ? (
                <>
                  <div className="text-xs text-muted-foreground bg-green-500/10 border border-green-500/20 rounded p-2 flex items-center gap-2">
                    <Globe className="w-3.5 h-3.5 text-green-500 shrink-0" />
                    Call will connect directly in your browser via the softphone.
                  </div>
                  <Button
                    className="w-full"
                    onClick={() => { dialNumber(phoneNumber); setOpen(false); toast({ title: "Dialing...", description: `Calling ${contactName || phoneNumber} via browser softphone` }); }}
                    data-testid="button-initiate-call"
                  >
                    <Phone className="w-4 h-4 mr-2" />
                    Call via Browser
                  </Button>
                </>
              ) : (
                <>
                  <div className="text-xs text-muted-foreground bg-muted/50 rounded p-2">
                    Your RingCentral phone will ring first. Answer it to connect to the destination.
                  </div>
                  {phoneNumbers && phoneNumbers.length > 1 && (
                    <div>
                      <label className="text-xs text-muted-foreground">From number</label>
                      <Select value={fromNumber || phoneNumbers[0]?.phoneNumber} onValueChange={setFromNumber}>
                        <SelectTrigger data-testid="select-from-number-call">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {phoneNumbers.map((pn) => (
                            <SelectItem key={pn.phoneNumber} value={pn.phoneNumber}>
                              {pn.phoneNumber}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  <Button
                    className="w-full"
                    onClick={() => callMutation.mutate()}
                    disabled={callMutation.isPending}
                    data-testid="button-initiate-call"
                  >
                    {callMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Phone className="w-4 h-4 mr-2" />}
                    Call via RingOut
                  </Button>
                </>
              )}
            </TabsContent>

            <TabsContent value="sms" className="space-y-4 mt-4">
              <div className="text-sm text-muted-foreground">
                To: <span className="font-mono font-medium text-foreground">{phoneNumber}</span>
              </div>
              {phoneNumbers && phoneNumbers.length > 1 && (
                <div>
                  <label className="text-xs text-muted-foreground">From number</label>
                  <Select value={fromNumber || phoneNumbers[0]?.phoneNumber} onValueChange={setFromNumber}>
                    <SelectTrigger data-testid="select-from-number-sms">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {phoneNumbers.map((pn) => (
                        <SelectItem key={pn.phoneNumber} value={pn.phoneNumber}>
                          {pn.phoneNumber}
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
