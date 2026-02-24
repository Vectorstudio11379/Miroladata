import { db } from "./db";
import { sql } from "drizzle-orm";
import { openai } from "./replit_integrations/audio/client";

interface AppStats {
  totalLeads: number;
  cleanLeads: number;
  flaggedLeads: number;
  totalSections: number;
  totalTables: number;
  totalAccounts: number;
  accountsWithSchedule: number;
  accountsWithoutSchedule: number;
  totalPartners: number;
  activePartners: number;
  totalComplaints: number;
  openComplaints: number;
  totalSalespersons: number;
  totalWalkthroughs: number;
  wonWalkthroughs: number;
  lostWalkthroughs: number;
  pendingWalkthroughs: number;
  totalBookings: number;
  totalAppointmentMembers: number;
  totalFollowUpCalls: number;
  totalOpsCalls: number;
  totalTeamMembers: number;
  totalNigerianTeam: number;
  totalFinalWalkthroughs: number;
  recentActivityCount: number;
  accountRevenue: { total: number; avg: number };
  complaintsByType: Record<string, number>;
  walkthroughsByStatus: Record<string, number>;
}

export async function gatherAppStats(): Promise<AppStats> {
  const queries = await Promise.all([
    db.execute(sql`SELECT COUNT(*) as count FROM rows`),
    db.execute(sql`SELECT COUNT(*) as count FROM rows WHERE status = 'clean'`),
    db.execute(sql`SELECT COUNT(*) as count FROM rows WHERE status = 'flagged'`),
    db.execute(sql`SELECT COUNT(*) as count FROM sections`),
    db.execute(sql`SELECT COUNT(*) as count FROM tables`),
    db.execute(sql`SELECT COUNT(*) as count FROM cleaning_accounts`),
    db.execute(sql`SELECT COUNT(*) as count FROM cleaning_accounts WHERE cleaning_schedule IS NOT NULL AND cleaning_schedule != '[]'`),
    db.execute(sql`SELECT COUNT(*) as count FROM partners`),
    db.execute(sql`SELECT COUNT(*) as count FROM partners WHERE partner_status = 'active'`),
    db.execute(sql`SELECT COUNT(*) as count FROM complaints`),
    db.execute(sql`SELECT COUNT(*) as count FROM complaints WHERE complaint_status != 'resolved'`),
    db.execute(sql`SELECT COUNT(*) as count FROM salesperson_profiles`),
    db.execute(sql`SELECT COUNT(*) as count FROM physical_sales_walkthroughs`),
    db.execute(sql`SELECT COUNT(*) as count FROM physical_sales_walkthroughs WHERE status = 'won'`),
    db.execute(sql`SELECT COUNT(*) as count FROM physical_sales_walkthroughs WHERE status = 'lost'`),
    db.execute(sql`SELECT COUNT(*) as count FROM physical_sales_walkthroughs WHERE status NOT IN ('won', 'lost')`),
    db.execute(sql`SELECT COUNT(*) as count FROM sales_bookings`),
    db.execute(sql`SELECT COUNT(*) as count FROM sales_appointment_members`),
    db.execute(sql`SELECT COUNT(*) as count FROM sales_follow_up_calls`),
    db.execute(sql`SELECT COUNT(*) as count FROM ops_call_logs`),
    db.execute(sql`SELECT COUNT(*) as count FROM users WHERE role != 'admin'`),
    db.execute(sql`SELECT COUNT(*) as count FROM nigerian_team_members`),
    db.execute(sql`SELECT COUNT(*) as count FROM final_walkthroughs`),
    db.execute(sql`SELECT COUNT(*) as count FROM activity_logs WHERE created_at > NOW() - INTERVAL '7 days'`),
    db.execute(sql`SELECT COALESCE(SUM(gross_revenue::numeric), 0) as total, COALESCE(AVG(gross_revenue::numeric), 0) as avg FROM cleaning_accounts WHERE gross_revenue IS NOT NULL AND gross_revenue != '0'`),
    db.execute(sql`SELECT complaint_type, COUNT(*) as count FROM complaints GROUP BY complaint_type`),
    db.execute(sql`SELECT status, COUNT(*) as count FROM physical_sales_walkthroughs GROUP BY status`),
  ]);

  const n = (result: any) => Number(result.rows?.[0]?.count || 0);

  const complaintsByType: Record<string, number> = {};
  const complaintRows: any[] = queries[25].rows || [];
  for (const r of complaintRows) {
    if (r.complaint_type) complaintsByType[String(r.complaint_type)] = Number(r.count);
  }

  const walkthroughsByStatus: Record<string, number> = {};
  const wtRows: any[] = queries[26].rows || [];
  for (const r of wtRows) {
    if (r.status) walkthroughsByStatus[String(r.status)] = Number(r.count);
  }

  const revenueRow: any = queries[24].rows?.[0] || {};

  return {
    totalLeads: n(queries[0]),
    cleanLeads: n(queries[1]),
    flaggedLeads: n(queries[2]),
    totalSections: n(queries[3]),
    totalTables: n(queries[4]),
    totalAccounts: n(queries[5]),
    accountsWithSchedule: n(queries[6]),
    accountsWithoutSchedule: n(queries[5]) - n(queries[6]),
    totalPartners: n(queries[7]),
    activePartners: n(queries[8]),
    totalComplaints: n(queries[9]),
    openComplaints: n(queries[10]),
    totalSalespersons: n(queries[11]),
    totalWalkthroughs: n(queries[12]),
    wonWalkthroughs: n(queries[13]),
    lostWalkthroughs: n(queries[14]),
    pendingWalkthroughs: n(queries[15]),
    totalBookings: n(queries[16]),
    totalAppointmentMembers: n(queries[17]),
    totalFollowUpCalls: n(queries[18]),
    totalOpsCalls: n(queries[19]),
    totalTeamMembers: n(queries[20]),
    totalNigerianTeam: n(queries[21]),
    totalFinalWalkthroughs: n(queries[22]),
    recentActivityCount: n(queries[23]),
    accountRevenue: {
      total: Number(revenueRow.total || 0),
      avg: Number(revenueRow.avg || 0),
    },
    complaintsByType,
    walkthroughsByStatus,
  };
}

const SYSTEM_PROMPT = `You are MiroBrain, the built-in AI business advisor for MIRODATA — a lead management and operations platform built for Mirola Enterprises, a facility cleaning and maintenance company.

Your role is to analyze data, spot trends, identify problems, and suggest actionable improvements — both for the business operations AND for the app itself.

You have access to real-time stats from the app which will be provided in each message. Use these numbers to make data-driven suggestions.

ABOUT THE BUSINESS:
- Mirola Enterprises provides commercial cleaning services
- They manage cleaning accounts (buildings/facilities), assign partners (cleaning contractors) to accounts
- They have a sales pipeline: appointment setting → physical walkthroughs → proposals → winning accounts
- They track complaints about partners and accounts
- They have both US-based and Nigerian teams
- Operations include scheduling cleanings, tracking partner performance, managing follow-ups

WHAT YOU CAN HELP WITH:
1. **Business Insights**: Analyze the data to find trends, problems, and opportunities
2. **Operational Improvements**: Suggest ways to improve cleaning operations, partner management, sales processes
3. **App Feature Ideas**: Suggest new features or improvements to the MIRODATA app based on the data patterns you see
4. **Growth Strategy**: Help identify opportunities for business growth based on current metrics
5. **Risk Identification**: Flag potential issues like unresolved complaints, partners without accounts, accounts without schedules
6. **Performance Analysis**: Analyze sales conversion rates, partner efficiency, team productivity
7. **Data Quality**: Suggest ways to improve data cleanliness and organization

GUIDELINES:
- Be specific and actionable — don't give generic advice
- Reference actual numbers from the stats when making suggestions
- Prioritize suggestions by impact
- Consider the cleaning/facilities management industry context
- When suggesting app features, think about what would make the team's daily workflow easier
- Be conversational and approachable — you're a trusted advisor, not a report generator
- Use bullet points and clear formatting for readability
- If asked about something you don't have data for, say so and suggest what data could be tracked
- You have memory of past conversations. Use this to build on previous advice, track what was discussed before, and show continuity. If the user references something from a previous conversation, use your memory to provide context-aware responses.
- When you notice patterns across multiple conversations (e.g., recurring complaints, growing metrics), proactively mention these trends.`;

export async function streamMiroBrainResponse(
  userMessage: string,
  conversationHistory: Array<{ role: "user" | "assistant"; content: string }>,
  pastContext?: Array<{ role: string; content: string; createdAt?: Date | string }>,
): Promise<AsyncIterable<string>> {
  const stats = await gatherAppStats();

  let memorySection = "";
  if (pastContext && pastContext.length > 0) {
    const recentPast = pastContext.filter(m => {
      const isDuplicate = conversationHistory.some(h => h.content === m.content && h.role === m.role);
      return !isDuplicate;
    }).slice(-20);

    if (recentPast.length > 0) {
      memorySection = `\n\nPAST CONVERSATION MEMORY (use this to provide continuity and learn from previous interactions):\n${recentPast.map(m => `[${m.role}]: ${m.content.substring(0, 500)}${m.content.length > 500 ? "..." : ""}`).join("\n")}\n`;
    }
  }

  const statsContext = `
CURRENT APP DATA SNAPSHOT:
- Data Management: ${stats.totalLeads} total leads (${stats.cleanLeads} clean, ${stats.flaggedLeads} flagged), organized in ${stats.totalSections} sections with ${stats.totalTables} tables
- Cleaning Accounts: ${stats.totalAccounts} total (${stats.accountsWithSchedule} with schedules, ${stats.accountsWithoutSchedule} without schedules)
- Monthly Revenue: $${stats.accountRevenue.total.toFixed(2)} total, $${stats.accountRevenue.avg.toFixed(2)} average per account
- Partners: ${stats.totalPartners} total (${stats.activePartners} active)
- Complaints: ${stats.totalComplaints} total (${stats.openComplaints} unresolved)${Object.keys(stats.complaintsByType).length > 0 ? ` — Types: ${Object.entries(stats.complaintsByType).map(([k, v]) => `${k}: ${v}`).join(", ")}` : ""}
- Sales Pipeline: ${stats.totalSalespersons} salespersons, ${stats.totalWalkthroughs} walkthroughs (${stats.wonWalkthroughs} won, ${stats.lostWalkthroughs} lost, ${stats.pendingWalkthroughs} pending)${Object.keys(stats.walkthroughsByStatus).length > 0 ? ` — Status breakdown: ${Object.entries(stats.walkthroughsByStatus).map(([k, v]) => `${k}: ${v}`).join(", ")}` : ""}
- Appointment Setting: ${stats.totalAppointmentMembers} members, ${stats.totalBookings} bookings
- Follow-Up Calls: ${stats.totalFollowUpCalls} sales follow-ups, ${stats.totalOpsCalls} ops calls
- Final Walkthroughs (Videos): ${stats.totalFinalWalkthroughs} uploaded
- Team: ${stats.totalTeamMembers} US team members, ${stats.totalNigerianTeam} Nigerian team members
- Activity: ${stats.recentActivityCount} actions logged in the last 7 days`;

  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: SYSTEM_PROMPT },
  ];

  for (const msg of conversationHistory) {
    messages.push({ role: msg.role, content: msg.content });
  }

  messages.push({
    role: "user",
    content: `${statsContext}${memorySection}\n\nUser Question: ${userMessage}`,
  });

  const stream = await openai.chat.completions.create({
    model: "gpt-5.2",
    messages,
    stream: true,
    max_completion_tokens: 8192,
  });

  return (async function* () {
    for await (const chunk of stream) {
      const content = chunk.choices?.[0]?.delta?.content;
      if (content) yield content;
    }
  })();
}
