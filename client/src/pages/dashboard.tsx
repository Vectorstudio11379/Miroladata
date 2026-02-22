import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { FileSpreadsheet, Plus, Table2, CheckCircle2, AlertTriangle, Wrench, Layers } from "lucide-react";
import type { Section } from "@shared/schema";

export default function Dashboard() {
  const { user } = useAuth();
  const { data: sections, isLoading } = useQuery<Section[]>({
    queryKey: ["/api/sections"],
  });

  const { data: stats } = useQuery<{
    totalSections: number;
    totalTables: number;
    totalRows: number;
    cleanRows: number;
    flaggedRows: number;
  }>({
    queryKey: ["/api/stats"],
  });

  const dataSections = sections?.filter(s => s.sectionType === "DATA_SHEETS") || [];
  const cleaningSections = sections?.filter(s => s.sectionType === "CLEANING_OPS") || [];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-8">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground mt-1">
            Welcome back, {user?.name}
          </p>
        </div>
        {user?.role === "admin" && (
          <Link href="/sections/new">
            <Button data-testid="button-new-section">
              <Plus className="w-4 h-4 mr-2" />
              New Section
            </Button>
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Sections", value: stats?.totalSections ?? 0, icon: Layers, color: "text-primary" },
          { label: "Tables", value: stats?.totalTables ?? 0, icon: Table2, color: "text-chart-2" },
          { label: "Clean Rows", value: stats?.cleanRows ?? 0, icon: CheckCircle2, color: "text-chart-2" },
          { label: "Flagged Rows", value: stats?.flaggedRows ?? 0, icon: AlertTriangle, color: "text-chart-4" },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-5">
              <div className="flex items-center justify-between gap-1">
                <div>
                  <p className="text-sm text-muted-foreground">{stat.label}</p>
                  {isLoading ? (
                    <Skeleton className="h-8 w-16 mt-1" />
                  ) : (
                    <p className="text-2xl font-bold mt-1">{stat.value.toLocaleString()}</p>
                  )}
                </div>
                <stat.icon className={`w-5 h-5 ${stat.color} opacity-80`} />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {dataSections.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-primary" />
            Data Sheets
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {dataSections.map((section) => (
              <Link key={section.id} href={`/sections/${section.id}`}>
                <Card className="cursor-pointer hover-elevate h-full" data-testid={`card-section-${section.id}`}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4 text-primary" />
                      {section.name}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pb-5">
                    <p className="text-sm text-muted-foreground line-clamp-2">
                      {section.description || "No description"}
                    </p>
                    <p className="text-xs text-muted-foreground mt-2">
                      Created {new Date(section.createdAt).toLocaleDateString()}
                    </p>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      )}

      {cleaningSections.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
            <Wrench className="w-5 h-5 text-primary" />
            Cleaning Ops
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {cleaningSections.map((section) => (
              <Link key={section.id} href={`/sections/${section.id}`}>
                <Card className="cursor-pointer hover-elevate h-full" data-testid={`card-section-${section.id}`}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base flex items-center gap-2">
                      <Wrench className="w-4 h-4 text-primary" />
                      {section.name}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pb-5">
                    <p className="text-sm text-muted-foreground line-clamp-2">
                      {section.description || "No description"}
                    </p>
                    <p className="text-xs text-muted-foreground mt-2">
                      Created {new Date(section.createdAt).toLocaleDateString()}
                    </p>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      )}

      {(!sections || sections.length === 0) && !isLoading && (
        <Card>
          <CardContent className="p-12 text-center">
            <Layers className="w-12 h-12 mx-auto text-muted-foreground/40 mb-4" />
            <h3 className="text-lg font-medium mb-1">No sections yet</h3>
            <p className="text-sm text-muted-foreground mb-4">
              {user?.role === "admin"
                ? "Create your first section to get started."
                : "Contact your admin to set up sections for your team."}
            </p>
            {user?.role === "admin" && (
              <Link href="/sections/new">
                <Button>
                  <Plus className="w-4 h-4 mr-2" />
                  Create Section
                </Button>
              </Link>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
