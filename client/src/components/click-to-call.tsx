import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MessageSquare, Loader2, Copy, Check } from "lucide-react";

type RCStatus = { connected: boolean };
type RCPhoneNumber = { phoneNumber: string; usageType: string; type: string };

interface ClickToCallProps {
  phoneNumber: string;
  contactName?: string;
}

export function ClickToCall({ phoneNumber, contactName }: ClickToCallProps) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [smsText, setSmsText] = useState("");
  const [fromNumber, setFromNumber] = useState("");
  const [copied, setCopied] = useState(false);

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

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(phoneNumber);
      setCopied(true);
      toast({ title: "Phone number copied" });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "Copy failed", variant: "destructive" });
    }
  };

  if (!status?.connected) {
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
        title={`Contact ${contactName || phoneNumber}`}
      >
        <MessageSquare className="w-3.5 h-3.5" />
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-primary" />
              {contactName || phoneNumber}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex items-center justify-between bg-muted/50 rounded-md p-3">
              <span className="font-mono text-sm">{phoneNumber}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={handleCopy}
                data-testid="button-copy-phone"
              >
                {copied ? <Check className="w-3.5 h-3.5 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>

            <div className="border-t pt-4 space-y-3">
              <p className="text-sm font-medium">Send SMS</p>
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
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
