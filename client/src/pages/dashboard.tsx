import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { FolderOpen, Plus, Table2, FileUp, CheckCircle2, AlertTriangle } from "lucide-react";
import type { Project } from "@shared/schema";

export default function Dashboard() {
  const { user } = useAuth();
  const { data: projects, isLoading } = useQuery<Project[]>({
    queryKey: ["/api/projects"],
  });

  const { data: stats } = useQuery<{
    totalProjects: number;
    totalTables: number;
    totalRows: number;
    cleanRows: number;
    flaggedRows: number;
  }>({
    queryKey: ["/api/stats"],
  });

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
          <Link href="/projects/new">
            <Button data-testid="button-new-project">
              <Plus className="w-4 h-4 mr-2" />
              New Project
            </Button>
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Projects", value: stats?.totalProjects ?? 0, icon: FolderOpen, color: "text-primary" },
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

      <div>
        <h2 className="text-lg font-semibold mb-4">Projects</h2>
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <Card key={i}>
                <CardContent className="p-5 space-y-3">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-8 w-full" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : projects && projects.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {projects.map((project) => (
              <Link key={project.id} href={`/projects/${project.id}`}>
                <Card className="cursor-pointer hover-elevate h-full">
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-1">
                      <CardTitle className="text-base">{project.name}</CardTitle>
                      <Badge variant="secondary" className="text-[10px] shrink-0">
                        {project.duplicateMode}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="pb-5">
                    <p className="text-sm text-muted-foreground line-clamp-2">
                      {project.description || "No description"}
                    </p>
                    <div className="flex items-center gap-2 mt-3 text-xs text-muted-foreground">
                      <FileUp className="w-3.5 h-3.5" />
                      <span>Created {new Date(project.createdAt).toLocaleDateString()}</span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        ) : (
          <Card>
            <CardContent className="p-12 text-center">
              <FolderOpen className="w-12 h-12 mx-auto text-muted-foreground/40 mb-4" />
              <h3 className="text-lg font-medium mb-1">No projects yet</h3>
              <p className="text-sm text-muted-foreground mb-4">
                {user?.role === "admin"
                  ? "Create your first project to get started."
                  : "Contact your admin to create a project for your team."}
              </p>
              {user?.role === "admin" && (
                <Link href="/projects/new">
                  <Button>
                    <Plus className="w-4 h-4 mr-2" />
                    Create Project
                  </Button>
                </Link>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
