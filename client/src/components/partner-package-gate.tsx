import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SignaturePad } from "@/components/signature-pad";
import {
  Package, Video, FileText, Image, CheckCircle2, Circle, ChevronRight,
  ArrowLeft, Building2, PenLine,
} from "lucide-react";

type PackageStatus = {
  accountId: number;
  accountName: string;
  hasVideoTour: boolean;
  hasPartnerAgreement: boolean;
  hasKeyHolderAgreement: boolean;
  hasAccountGraphic: boolean;
  videoWatched: boolean;
  graphicAcknowledged: boolean;
  partnerAgreementSigned: boolean;
  keyHolderAgreementSigned: boolean;
  completedAt: string | null;
};

type PackageStatusResponse = {
  packages: PackageStatus[];
  allComplete: boolean;
};

export function PartnerPackageGate({ children }: { children: React.ReactNode }) {
  const { data: status, isLoading } = useQuery<PackageStatusResponse>({
    queryKey: ["/api/partner/package-status"],
    refetchInterval: 30000,
  });

  if (isLoading) return null;
  if (!status || status.allComplete) return <>{children}</>;

  const incompletePackages = status.packages.filter(p => !p.completedAt);
  if (incompletePackages.length === 0) return <>{children}</>;

  return <PackageCompletionFlow packages={incompletePackages} />;
}

function PackageCompletionFlow({ packages }: { packages: PackageStatus[] }) {
  const [selectedPackage, setSelectedPackage] = useState<PackageStatus | null>(null);

  if (selectedPackage) {
    return (
      <PackageReview
        pkg={selectedPackage}
        onBack={() => setSelectedPackage(null)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-black text-white">
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-red-600/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <Package className="w-8 h-8 text-red-500" />
          </div>
          <h1 className="text-2xl font-bold mb-2">Partner Package Review</h1>
          <p className="text-zinc-400">
            You have {packages.length} account {packages.length === 1 ? "package" : "packages"} that {packages.length === 1 ? "needs" : "need"} to be completed before you can access your dashboard.
          </p>
        </div>

        <div className="space-y-3">
          {packages.map(pkg => {
            const totalItems = [pkg.hasVideoTour, pkg.hasPartnerAgreement, pkg.hasKeyHolderAgreement, pkg.hasAccountGraphic].filter(Boolean).length;
            const completedItems = [
              pkg.hasVideoTour && pkg.videoWatched,
              pkg.hasPartnerAgreement && pkg.partnerAgreementSigned,
              pkg.hasKeyHolderAgreement && pkg.keyHolderAgreementSigned,
              pkg.hasAccountGraphic && pkg.graphicAcknowledged,
            ].filter(Boolean).length;

            return (
              <Card
                key={pkg.accountId}
                className="bg-zinc-900 border-zinc-800 cursor-pointer hover:border-zinc-700 transition-colors"
                onClick={() => setSelectedPackage(pkg)}
                data-testid={`card-package-${pkg.accountId}`}
              >
                <CardContent className="p-4 flex items-center gap-4">
                  <div className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center shrink-0">
                    <Building2 className="w-5 h-5 text-red-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-medium truncate">{pkg.accountName}</h3>
                    <p className="text-xs text-zinc-500">{completedItems}/{totalItems} items completed</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className={completedItems === totalItems ? "border-green-600 text-green-400" : "border-amber-600 text-amber-400"}>
                      {completedItems === totalItems ? "Complete" : "In Progress"}
                    </Badge>
                    <ChevronRight className="w-4 h-4 text-zinc-600" />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PackageReview({ pkg, onBack }: { pkg: PackageStatus; onBack: () => void }) {
  const { toast } = useToast();
  const [activeStep, setActiveStep] = useState<string | null>(null);
  const [signName, setSignName] = useState("");
  const [signatureData, setSignatureData] = useState<string | null>(null);

  const steps = [
    ...(pkg.hasVideoTour ? [{
      id: "video",
      label: "Video Tour",
      icon: <Video className="w-4 h-4" />,
      completed: pkg.videoWatched,
    }] : []),
    ...(pkg.hasAccountGraphic ? [{
      id: "graphic",
      label: "Account Info Graphic",
      icon: <Image className="w-4 h-4" />,
      completed: pkg.graphicAcknowledged,
    }] : []),
    ...(pkg.hasPartnerAgreement ? [{
      id: "partner_agreement",
      label: "Partner Agreement",
      icon: <FileText className="w-4 h-4" />,
      completed: pkg.partnerAgreementSigned,
    }] : []),
    ...(pkg.hasKeyHolderAgreement ? [{
      id: "key_holder_agreement",
      label: "Key Holder Agreement",
      icon: <FileText className="w-4 h-4" />,
      completed: pkg.keyHolderAgreementSigned,
    }] : []),
  ];

  const videoWatchedMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/partner/accounts/${pkg.accountId}/package/video-watched`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/partner/package-status"] });
      toast({ title: "Video tour marked as watched" });
      setActiveStep(null);
    },
  });

  const graphicAckMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/partner/accounts/${pkg.accountId}/package/graphic-ack`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/partner/package-status"] });
      toast({ title: "Graphic acknowledged" });
      setActiveStep(null);
    },
  });

  const signMutation = useMutation({
    mutationFn: async ({ docType }: { docType: string }) => {
      const res = await fetch(`/api/partner/accounts/${pkg.accountId}/package/sign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          docType,
          name: signName,
          signatureBase64: signatureData,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Sign failed");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/partner/package-status"] });
      toast({ title: "Document signed successfully" });
      setActiveStep(null);
      setSignName("");
      setSignatureData(null);
    },
    onError: (err: Error) => {
      toast({ title: "Signing failed", description: err.message, variant: "destructive" });
    },
  });

  if (activeStep) {
    return (
      <div className="min-h-screen bg-black text-white">
        <div className="max-w-3xl mx-auto px-4 py-6">
          <Button variant="ghost" size="sm" onClick={() => setActiveStep(null)} className="text-zinc-400 mb-4" data-testid="button-back-step">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to checklist
          </Button>

          {activeStep === "video" && (
            <div className="space-y-4">
              <h2 className="text-xl font-bold flex items-center gap-2">
                <Video className="w-5 h-5 text-blue-400" />
                Video Tour — {pkg.accountName}
              </h2>
              <p className="text-zinc-400 text-sm">Watch the full video tour of this account, then confirm below.</p>
              <div className="rounded-lg overflow-hidden bg-zinc-900 border border-zinc-800">
                <video
                  controls
                  playsInline
                  className="w-full"
                  src={`/api/cleaning-accounts/${pkg.accountId}/partner-package/video`}
                  preload="metadata"
                  data-testid="video-tour-player"
                />
              </div>
              <Button
                className="w-full bg-red-600 hover:bg-red-700"
                onClick={() => videoWatchedMutation.mutate()}
                disabled={videoWatchedMutation.isPending}
                data-testid="button-confirm-video"
              >
                {videoWatchedMutation.isPending ? "Confirming..." : "I Have Watched This Video Tour"}
              </Button>
            </div>
          )}

          {activeStep === "graphic" && (
            <div className="space-y-4">
              <h2 className="text-xl font-bold flex items-center gap-2">
                <Image className="w-5 h-5 text-green-400" />
                Account Information — {pkg.accountName}
              </h2>
              <p className="text-zinc-400 text-sm">Review the account information graphic below, then acknowledge.</p>
              <div className="rounded-lg overflow-hidden bg-zinc-900 border border-zinc-800 p-2">
                <img
                  src={`/api/cleaning-accounts/${pkg.accountId}/partner-package/document/account-graphic`}
                  alt="Account Information"
                  className="w-full rounded"
                  data-testid="img-account-graphic"
                />
              </div>
              <Button
                className="w-full bg-red-600 hover:bg-red-700"
                onClick={() => graphicAckMutation.mutate()}
                disabled={graphicAckMutation.isPending}
                data-testid="button-ack-graphic"
              >
                {graphicAckMutation.isPending ? "Confirming..." : "I Have Reviewed This Information"}
              </Button>
            </div>
          )}

          {(activeStep === "partner_agreement" || activeStep === "key_holder_agreement") && (
            <div className="space-y-4">
              <h2 className="text-xl font-bold flex items-center gap-2">
                <PenLine className="w-5 h-5 text-amber-400" />
                {activeStep === "partner_agreement" ? "Partner Agreement" : "Key Holder Agreement"} — {pkg.accountName}
              </h2>
              <p className="text-zinc-400 text-sm">Review the document below, then sign it electronically.</p>
              <div className="rounded-lg overflow-hidden bg-white">
                <iframe
                  src={`/api/cleaning-accounts/${pkg.accountId}/partner-package/document/${activeStep === "partner_agreement" ? "partner-agreement" : "key-holder-agreement"}`}
                  className="w-full"
                  style={{ height: "500px" }}
                  title={activeStep === "partner_agreement" ? "Partner Agreement" : "Key Holder Agreement"}
                  data-testid="iframe-document"
                />
              </div>

              <Card className="bg-zinc-900 border-zinc-800">
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <PenLine className="w-4 h-4 text-amber-400" />
                    Electronic Signature
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-zinc-300">Full Legal Name</Label>
                    <Input
                      value={signName}
                      onChange={(e) => setSignName(e.target.value)}
                      placeholder="Enter your full name"
                      className="bg-zinc-800 border-zinc-700"
                      data-testid="input-sign-name"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-zinc-300">Signature</Label>
                    <SignaturePad onSignatureChange={setSignatureData} />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-zinc-300">Date</Label>
                    <div className="px-3 py-2 rounded-md bg-zinc-800 border border-zinc-700 text-zinc-300 text-sm">
                      {new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
                    </div>
                  </div>

                  <Button
                    className="w-full bg-red-600 hover:bg-red-700"
                    onClick={() => signMutation.mutate({ docType: activeStep })}
                    disabled={!signName.trim() || !signatureData || signMutation.isPending}
                    data-testid="button-submit-signature"
                  >
                    {signMutation.isPending ? "Submitting Signature..." : "Sign & Submit"}
                  </Button>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-white">
      <div className="max-w-2xl mx-auto px-4 py-6">
        <Button variant="ghost" size="sm" onClick={onBack} className="text-zinc-400 mb-4" data-testid="button-back-packages">
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to all packages
        </Button>

        <div className="mb-6">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Building2 className="w-5 h-5 text-red-500" />
            {pkg.accountName}
          </h2>
          <p className="text-zinc-400 text-sm mt-1">Complete all items below to proceed</p>
        </div>

        <div className="space-y-2">
          {steps.map(step => (
            <Card
              key={step.id}
              className={`bg-zinc-900 border-zinc-800 ${step.completed ? "opacity-75" : "cursor-pointer hover:border-zinc-700"} transition-colors`}
              onClick={() => !step.completed && setActiveStep(step.id)}
              data-testid={`step-${step.id}`}
            >
              <CardContent className="p-4 flex items-center gap-3">
                {step.completed ? (
                  <CheckCircle2 className="w-5 h-5 text-green-500 shrink-0" />
                ) : (
                  <Circle className="w-5 h-5 text-zinc-600 shrink-0" />
                )}
                <div className="flex items-center gap-2 flex-1">
                  {step.icon}
                  <span className={step.completed ? "text-zinc-500 line-through" : ""}>{step.label}</span>
                </div>
                {step.completed ? (
                  <Badge variant="outline" className="border-green-600 text-green-400 text-xs">Done</Badge>
                ) : (
                  <ChevronRight className="w-4 h-4 text-zinc-600" />
                )}
              </CardContent>
            </Card>
          ))}
        </div>

        {steps.every(s => s.completed) && (
          <div className="mt-6 text-center">
            <div className="w-12 h-12 bg-green-600/20 rounded-full flex items-center justify-center mx-auto mb-3">
              <CheckCircle2 className="w-6 h-6 text-green-500" />
            </div>
            <p className="text-green-400 font-medium">All items completed for this account!</p>
            <Button className="mt-3 bg-red-600 hover:bg-red-700" onClick={onBack} data-testid="button-back-after-complete">
              Back to Packages
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
