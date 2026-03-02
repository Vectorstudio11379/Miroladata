import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  CalendarDays, Clock, Loader2, CheckCircle2, Phone,
  Mail, User, Building2, FileText,
} from "lucide-react";
import type { RingcentralCallLog } from "@shared/schema";

type Props = {
  callLog: RingcentralCallLog;
  open: boolean;
  onComplete: () => void;
};

export default function CallDispositionDialog({ callLog, open, onComplete }: Props) {
  const { toast } = useToast();

  const [booking, setBooking] = useState(false);
  const [dm, setDm] = useState(false);
  const [email, setEmail] = useState(false);
  const [emailAddress, setEmailAddress] = useState("");
  const [sp, setSp] = useState(false);
  const [dmName, setDmName] = useState(false);
  const [dmNameValue, setDmNameValue] = useState("");
  const [callback, setCallback] = useState(false);
  const [callbackDate, setCallbackDate] = useState("");
  const [callbackTime, setCallbackTime] = useState("");

  const [facilityName, setFacilityName] = useState("");
  const [facilityPhone, setFacilityPhone] = useState(callLog.toNumber || callLog.fromNumber || "");
  const [contactName, setContactName] = useState(callLog.contactName || "");
  const [walkthroughDate, setWalkthroughDate] = useState("");
  const [walkthroughTime, setWalkthroughTime] = useState("");
  const [bookingNotes, setBookingNotes] = useState("");

  const submitMutation = useMutation({
    mutationFn: async () => {
      let callbackDateTime: string | null = null;
      if (callback && callbackDate) {
        const time = callbackTime || "09:00";
        callbackDateTime = new Date(`${callbackDate}T${time}`).toISOString();
      }

      const payload: any = {
        callLogId: callLog.id,
        booking,
        dm,
        email,
        emailAddress: email ? emailAddress : null,
        sp,
        dmName,
        dmNameValue: dmName ? dmNameValue : null,
        callback,
        callbackDate: callbackDateTime,
      };

      if (booking) {
        payload.bookingData = {
          facilityName,
          facilityPhone,
          contactName,
          walkthroughDate,
          walkthroughTime,
          notes: bookingNotes,
        };
      }

      await apiRequest("POST", "/api/ringcentral/dispositions", payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/call-logs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/undisposed"] });
      queryClient.invalidateQueries({ queryKey: ["/api/ringcentral/dispositions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      toast({ title: "Disposition saved successfully" });
      onComplete();
    },
    onError: (err: Error) => {
      toast({ title: "Failed to save disposition", description: err.message, variant: "destructive" });
    },
  });

  const canSubmit = () => {
    if (email && !emailAddress.trim()) return false;
    if (dmName && !dmNameValue.trim()) return false;
    if (callback && !callbackDate) return false;
    if (booking && !facilityName.trim()) return false;
    return true;
  };

  const contactDisplay = callLog.contactName || callLog.toNumber || callLog.fromNumber || "Unknown";

  return (
    <Dialog open={open} onOpenChange={() => onComplete()}>
      <DialogContent
        className="max-w-lg max-h-[90vh] overflow-y-auto"
        onPointerDownOutside={(e) => e.preventDefault()}
        data-testid="dialog-call-disposition"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base" data-testid="title-disposition">
            <Phone className="w-4 h-4 text-red-500" />
            Post-Call Disposition
          </DialogTitle>
          <div className="flex items-center gap-2 text-xs text-muted-foreground mt-1">
            <Badge variant="outline" className="text-xs">{callLog.direction}</Badge>
            <span>{contactDisplay}</span>
            <span>·</span>
            <span>{callLog.startTime ? new Date(callLog.startTime).toLocaleString() : "-"}</span>
          </div>
        </DialogHeader>

        <div className="space-y-4 mt-2">
          <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30 border" data-testid="checkbox-booking">
            <Checkbox
              id="booking"
              checked={booking}
              onCheckedChange={(c) => setBooking(c === true)}
              data-testid="input-booking"
            />
            <Label htmlFor="booking" className="flex-1 cursor-pointer font-semibold text-sm">
              BOOKING
            </Label>
            {booking && <Badge className="bg-green-500/20 text-green-400 text-xs">Active</Badge>}
          </div>

          {booking && (
            <div className="ml-6 space-y-3 p-3 rounded-lg bg-muted/20 border border-dashed" data-testid="section-booking-details">
              <div className="space-y-2">
                <Label className="text-xs flex items-center gap-1"><Building2 className="w-3 h-3" /> Facility Name *</Label>
                <Input
                  value={facilityName}
                  onChange={(e) => setFacilityName(e.target.value)}
                  placeholder="Enter facility name"
                  data-testid="input-facility-name"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs flex items-center gap-1"><Phone className="w-3 h-3" /> Phone</Label>
                  <Input
                    value={facilityPhone}
                    onChange={(e) => setFacilityPhone(e.target.value)}
                    placeholder="Phone number"
                    data-testid="input-facility-phone"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs flex items-center gap-1"><User className="w-3 h-3" /> Contact</Label>
                  <Input
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Contact name"
                    data-testid="input-contact-name"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs flex items-center gap-1"><CalendarDays className="w-3 h-3" /> Walkthrough Date</Label>
                  <Input
                    type="date"
                    value={walkthroughDate}
                    onChange={(e) => setWalkthroughDate(e.target.value)}
                    data-testid="input-walkthrough-date"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs flex items-center gap-1"><Clock className="w-3 h-3" /> Time</Label>
                  <Input
                    type="time"
                    value={walkthroughTime}
                    onChange={(e) => setWalkthroughTime(e.target.value)}
                    data-testid="input-walkthrough-time"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs flex items-center gap-1"><FileText className="w-3 h-3" /> Notes</Label>
                <Textarea
                  value={bookingNotes}
                  onChange={(e) => setBookingNotes(e.target.value)}
                  placeholder="Additional booking notes..."
                  className="h-16"
                  data-testid="input-booking-notes"
                />
              </div>
            </div>
          )}

          <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30 border" data-testid="checkbox-dm">
            <Checkbox
              id="dm"
              checked={dm}
              onCheckedChange={(c) => setDm(c === true)}
              data-testid="input-dm"
            />
            <Label htmlFor="dm" className="flex-1 cursor-pointer font-semibold text-sm">
              DM
            </Label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30 border" data-testid="checkbox-email">
              <Checkbox
                id="email"
                checked={email}
                onCheckedChange={(c) => setEmail(c === true)}
                data-testid="input-email-check"
              />
              <Label htmlFor="email" className="flex-1 cursor-pointer font-semibold text-sm">
                EMAIL
              </Label>
            </div>
            {email && (
              <div className="ml-6">
                <div className="flex items-center gap-2">
                  <Mail className="w-3 h-3 text-muted-foreground" />
                  <Input
                    type="email"
                    value={emailAddress}
                    onChange={(e) => setEmailAddress(e.target.value)}
                    placeholder="Enter email address"
                    className="flex-1"
                    data-testid="input-email-address"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30 border" data-testid="checkbox-sp">
            <Checkbox
              id="sp"
              checked={sp}
              onCheckedChange={(c) => setSp(c === true)}
              data-testid="input-sp"
            />
            <Label htmlFor="sp" className="flex-1 cursor-pointer font-semibold text-sm">
              SP
            </Label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30 border" data-testid="checkbox-dm-name">
              <Checkbox
                id="dm-name"
                checked={dmName}
                onCheckedChange={(c) => setDmName(c === true)}
                data-testid="input-dm-name-check"
              />
              <Label htmlFor="dm-name" className="flex-1 cursor-pointer font-semibold text-sm">
                DM NAME
              </Label>
            </div>
            {dmName && (
              <div className="ml-6">
                <div className="flex items-center gap-2">
                  <User className="w-3 h-3 text-muted-foreground" />
                  <Input
                    value={dmNameValue}
                    onChange={(e) => setDmNameValue(e.target.value)}
                    placeholder="Enter DM name"
                    className="flex-1"
                    data-testid="input-dm-name-value"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30 border" data-testid="checkbox-callback">
              <Checkbox
                id="callback"
                checked={callback}
                onCheckedChange={(c) => setCallback(c === true)}
                data-testid="input-callback-check"
              />
              <Label htmlFor="callback" className="flex-1 cursor-pointer font-semibold text-sm">
                CALL BACK
              </Label>
            </div>
            {callback && (
              <div className="ml-6 grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs flex items-center gap-1"><CalendarDays className="w-3 h-3" /> Date *</Label>
                  <Input
                    type="date"
                    value={callbackDate}
                    onChange={(e) => setCallbackDate(e.target.value)}
                    data-testid="input-callback-date"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs flex items-center gap-1"><Clock className="w-3 h-3" /> Time</Label>
                  <Input
                    type="time"
                    value={callbackTime}
                    onChange={(e) => setCallbackTime(e.target.value)}
                    data-testid="input-callback-time"
                  />
                </div>
              </div>
            )}
          </div>

          <Button
            className="w-full"
            onClick={() => submitMutation.mutate()}
            disabled={submitMutation.isPending || !canSubmit()}
            data-testid="button-submit-disposition"
          >
            {submitMutation.isPending ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4 mr-2" />
            )}
            Submit Disposition
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
