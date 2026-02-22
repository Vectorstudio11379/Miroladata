import { useState } from "react";
import { useLocation } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, FolderPlus } from "lucide-react";

export default function NewProject() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [duplicateMode, setDuplicateMode] = useState("STANDARD");

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/projects", {
        name,
        description,
        duplicateMode,
      });
      return res.json();
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      toast({ title: "Project created successfully" });
      navigate(`/projects/${data.id}`);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <Button variant="ghost" className="mb-4" onClick={() => navigate("/")} data-testid="button-back">
        <ArrowLeft className="w-4 h-4 mr-2" />
        Back to Dashboard
      </Button>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FolderPlus className="w-5 h-5" />
            Create New Project
          </CardTitle>
          <CardDescription>
            A project represents a campaign. You can create tables inside it for different lead lists.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
            className="space-y-5"
          >
            <div className="space-y-2">
              <Label htmlFor="project-name">Project Name</Label>
              <Input
                id="project-name"
                data-testid="input-project-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., NJ Daycares"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="project-desc">Description (optional)</Label>
              <Textarea
                id="project-desc"
                data-testid="input-project-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief description of this campaign..."
                className="resize-none"
              />
            </div>
            <div className="space-y-2">
              <Label>Duplicate Detection Mode</Label>
              <Select value={duplicateMode} onValueChange={setDuplicateMode}>
                <SelectTrigger data-testid="select-duplicate-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="STANDARD">Standard (True + Possible Duplicates)</SelectItem>
                  <SelectItem value="STRICT">Strict (True Duplicates Only)</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Standard mode flags both confirmed and possible duplicates. Strict mode only flags confirmed duplicates.
              </p>
            </div>
            <div className="flex gap-3 pt-2">
              <Button
                type="submit"
                disabled={createMutation.isPending || !name.trim()}
                data-testid="button-create-project"
              >
                {createMutation.isPending ? "Creating..." : "Create Project"}
              </Button>
              <Button type="button" variant="secondary" onClick={() => navigate("/")}>
                Cancel
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
