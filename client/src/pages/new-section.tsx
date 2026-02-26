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
import { ArrowLeft, Layers } from "lucide-react";

export default function NewSection() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sectionType, setSectionType] = useState("DATA_SHEETS");

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/sections", {
        name,
        description,
        sectionType,
      });
      return res.json();
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/sections"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      toast({ title: "Section created successfully" });
      navigate(`/sections/${data.id}`);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-2xl mx-auto">
      <Button variant="ghost" className="mb-4" onClick={() => navigate("/")} data-testid="button-back">
        <ArrowLeft className="w-4 h-4 mr-2" />
        Back to Dashboard
      </Button>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Layers className="w-5 h-5" />
            Create New Section
          </CardTitle>
          <CardDescription>
            Sections organize your tables. Use Data Sheets for lead lists and Cleaning Ops for operations management.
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
              <Label htmlFor="section-name">Section Name</Label>
              <Input
                id="section-name"
                data-testid="input-section-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., NJ Leads"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="section-desc">Description (optional)</Label>
              <Textarea
                id="section-desc"
                data-testid="input-section-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief description of this section..."
                className="resize-none"
              />
            </div>
            <div className="space-y-2">
              <Label>Section Type</Label>
              <Select value={sectionType} onValueChange={setSectionType}>
                <SelectTrigger data-testid="select-section-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="DATA_SHEETS">Data Sheets</SelectItem>
                  <SelectItem value="CLEANING_OPS">Cleaning Ops</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-3 pt-2">
              <Button
                type="submit"
                disabled={createMutation.isPending || !name.trim()}
                data-testid="button-create-section"
              >
                {createMutation.isPending ? "Creating..." : "Create Section"}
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
