import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { LogOut, Building2, MapPin, Phone, Mail, Calendar, FileText, Clock, User2 } from "lucide-react";
import type { CleaningAccount, Partner } from "@shared/schema";

type CleaningScheduleEntry = { day: string; cadence: string };

function formatCadence(cadence: string): string {
  const map: Record<string, string> = {
    every: "Every week",
    every_other: "Every other week",
    "1st_and_3rd": "1st & 3rd",
    "2nd_and_4th": "2nd & 4th",
    once_a_month: "Once a month",
  };
  return map[cadence] || cadence;
}

export default function PartnerDashboard() {
  const { user, logout } = useAuth();

  const { data: partner, isLoading: partnerLoading } = useQuery<Partner | null>({
    queryKey: ["/api/partner/profile"],
  });

  const { data: accounts, isLoading: accountsLoading } = useQuery<CleaningAccount[]>({
    queryKey: ["/api/partner/my-accounts"],
  });

  const isLoading = partnerLoading || accountsLoading;

  return (
    <div className="min-h-screen bg-black text-white">
      <header className="border-b border-zinc-800 bg-zinc-950">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-red-600 rounded-md flex items-center justify-center font-bold text-sm">M</div>
            <div>
              <h1 className="text-sm font-bold tracking-tight">MIRODATA</h1>
              <p className="text-xs text-zinc-500">Partner Portal</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-zinc-400">{user?.name}</span>
            <Button variant="ghost" size="sm" onClick={() => logout()} data-testid="button-partner-logout">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-48 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : (
          <>
            <div className="space-y-1">
              <h2 className="text-xl font-bold">Welcome, {partner?.name || user?.name}</h2>
              <p className="text-zinc-400 text-sm">Here are the accounts assigned to you.</p>
            </div>

            {partner && (
              <Card className="bg-zinc-900 border-zinc-800">
                <CardContent className="p-4">
                  <div className="flex flex-wrap gap-4 text-sm">
                    {partner.email && (
                      <div className="flex items-center gap-2 text-zinc-400">
                        <Mail className="h-4 w-4" /> {partner.email}
                      </div>
                    )}
                    {partner.phone && (
                      <div className="flex items-center gap-2 text-zinc-400">
                        <Phone className="h-4 w-4" /> {partner.phone}
                      </div>
                    )}
                    {partner.region && (
                      <div className="flex items-center gap-2 text-zinc-400">
                        <MapPin className="h-4 w-4" /> {partner.region}
                      </div>
                    )}
                    <Badge variant="outline" className={partner.status === "active" ? "border-green-600 text-green-400" : "border-zinc-600 text-zinc-400"}>
                      {partner.status}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            )}

            {!accounts || accounts.length === 0 ? (
              <Card className="bg-zinc-900 border-zinc-800">
                <CardContent className="p-12 text-center">
                  <Building2 className="h-12 w-12 mx-auto text-zinc-600 mb-4" />
                  <h3 className="text-lg font-medium text-zinc-300">No Accounts Assigned Yet</h3>
                  <p className="text-zinc-500 text-sm mt-2">You'll see your assigned cleaning accounts here once the admin assigns them to you.</p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-zinc-300">Assigned Accounts ({accounts.length})</h3>
                </div>
                {accounts.map(account => (
                  <Card key={account.id} className="bg-zinc-900 border-zinc-800" data-testid={`card-partner-account-${account.id}`}>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-base flex items-center gap-2">
                          <Building2 className="h-4 w-4 text-red-500" />
                          {account.name}
                        </CardTitle>
                        <Badge variant="outline" className={account.status === "active" ? "border-green-600 text-green-400" : "border-zinc-600"}>
                          {account.status}
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                        {(account.address || account.city || account.state) && (
                          <div className="flex items-start gap-2 text-zinc-400">
                            <MapPin className="h-4 w-4 mt-0.5 shrink-0" />
                            <span>{[account.address, account.city, account.state, account.zip].filter(Boolean).join(", ")}</span>
                          </div>
                        )}
                        {account.contactName && (
                          <div className="flex items-center gap-2 text-zinc-400">
                            <User2 className="h-4 w-4 shrink-0" />
                            <span>{account.contactName}</span>
                          </div>
                        )}
                        {account.contactPhone && (
                          <div className="flex items-center gap-2 text-zinc-400">
                            <Phone className="h-4 w-4 shrink-0" />
                            <span>{account.contactPhone}</span>
                          </div>
                        )}
                        {account.contactEmail && (
                          <div className="flex items-center gap-2 text-zinc-400">
                            <Mail className="h-4 w-4 shrink-0" />
                            <span>{account.contactEmail}</span>
                          </div>
                        )}
                        {account.frequency && (
                          <div className="flex items-center gap-2 text-zinc-400">
                            <Clock className="h-4 w-4 shrink-0" />
                            <span>{account.frequency}</span>
                          </div>
                        )}
                        {account.buildingType && (
                          <div className="flex items-center gap-2 text-zinc-400">
                            <Building2 className="h-4 w-4 shrink-0" />
                            <span>{account.buildingType}</span>
                          </div>
                        )}
                      </div>

                      {account.cleaningSchedule && (account.cleaningSchedule as CleaningScheduleEntry[]).length > 0 && (
                        <div>
                          <p className="text-xs font-medium text-zinc-500 mb-1">Cleaning Schedule</p>
                          <div className="flex flex-wrap gap-1">
                            {(account.cleaningSchedule as CleaningScheduleEntry[]).map((entry, i) => (
                              <Badge key={i} variant="secondary" className="text-xs bg-zinc-800">
                                <Calendar className="h-3 w-3 mr-1" />
                                {entry.day} — {formatCadence(entry.cadence)}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}

                      {account.scopeNotes && (
                        <div>
                          <p className="text-xs font-medium text-zinc-500 mb-1">Scope Notes</p>
                          <p className="text-sm text-zinc-400">{account.scopeNotes}</p>
                        </div>
                      )}

                      {account.scopeOfWorkFile && (
                        <a
                          href={`/api/cleaning-accounts/${account.id}/scope-pdf`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-2 text-sm text-red-400 hover:text-red-300"
                          data-testid={`link-sow-${account.id}`}
                        >
                          <FileText className="h-4 w-4" />
                          View Scope of Work
                        </a>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
