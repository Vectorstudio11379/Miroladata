import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Settings, Bell, Volume2, Play } from "lucide-react";
import { PageError } from "@/components/page-error";
import { playNotificationSound } from "@/components/notification-bell";

const SOUND_OPTIONS = [
  { value: "bell", label: "Bell" },
  { value: "chime", label: "Chime" },
  { value: "ping", label: "Ping" },
];

export default function PreferencesPage() {
  const { toast } = useToast();

  const { data: prefs, isLoading, isError, error, refetch } = useQuery<{
    notificationSoundEnabled: boolean;
    notificationSoundType: string;
  }>({
    queryKey: ["/api/user/preferences"],
  });

  const updateMutation = useMutation({
    mutationFn: async (data: { notificationSoundEnabled?: boolean; notificationSoundType?: string }) => {
      const res = await apiRequest("PATCH", "/api/user/preferences", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user/preferences"] });
      toast({ title: "Preferences saved" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  if (isLoading) {
    return (
      <div className="p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-muted rounded w-48" />
          <div className="h-32 bg-muted rounded" />
        </div>
      </div>
    );
  }

  if (isError) {
    return <PageError message={error?.message} onRetry={refetch} />;
  }

  const soundEnabled = prefs?.notificationSoundEnabled ?? true;
  const soundType = prefs?.notificationSoundType ?? "bell";

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6 max-w-2xl">
      <div className="flex items-center gap-3">
        <Settings className="w-6 h-6 text-primary" />
        <h1 className="text-2xl font-bold" data-testid="text-preferences-title">Preferences</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Bell className="w-5 h-5" /> Notification Settings
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label className="text-sm font-medium">Notification Sound</Label>
              <p className="text-xs text-muted-foreground">Play a sound when you receive a notification</p>
            </div>
            <Switch
              checked={soundEnabled}
              onCheckedChange={(checked) => updateMutation.mutate({ notificationSoundEnabled: checked })}
              data-testid="switch-notification-sound"
            />
          </div>

          {soundEnabled && (
            <div className="space-y-3 pl-1">
              <div className="flex items-center gap-3">
                <div className="flex-1 space-y-1">
                  <Label className="text-sm flex items-center gap-1.5">
                    <Volume2 className="w-4 h-4" /> Sound Type
                  </Label>
                  <Select
                    value={soundType}
                    onValueChange={(v) => updateMutation.mutate({ notificationSoundType: v })}
                  >
                    <SelectTrigger className="w-full" data-testid="select-sound-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SOUND_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-5"
                  onClick={() => playNotificationSound(soundType)}
                  data-testid="button-preview-sound"
                >
                  <Play className="w-4 h-4 mr-1" /> Preview
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
