import { db } from "./db";
import { sql, desc } from "drizzle-orm";
import { openai } from "./replit_integrations/audio/client";
import { queryMultiModel, isAIMLConfigured, AIML_MODELS, streamAIML } from "./aiml-client";
import { mirobrainKnowledge } from "@shared/schema";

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
  teamMembers: Array<{ name: string; role: string; username: string }>;
  nigerianTeamDetails: Array<{ name: string; hierarchyLevel: string; position: string | null; isAppointmentSetterLeader: boolean }>;
  activePartnerNames: string[];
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
    db.execute(sql`SELECT COALESCE(SUM(NULLIF(gross_revenue, '')::numeric), 0) as total, COALESCE(AVG(NULLIF(gross_revenue, '')::numeric), 0) as avg FROM cleaning_accounts WHERE gross_revenue IS NOT NULL AND gross_revenue != '0' AND gross_revenue != ''`),
    db.execute(sql`SELECT complaint_type, COUNT(*) as count FROM complaints GROUP BY complaint_type`),
    db.execute(sql`SELECT status, COUNT(*) as count FROM physical_sales_walkthroughs GROUP BY status`),
    db.execute(sql`SELECT name, role, username FROM users WHERE role != 'admin' AND fired_at IS NULL ORDER BY name`),
    db.execute(sql`SELECT ntm.name, ntm.hierarchy_level, ntm.position, ntm.is_appointment_setter_leader FROM nigerian_team_members ntm WHERE ntm.fired_at IS NULL ORDER BY ntm.name`),
    db.execute(sql`SELECT name FROM partners WHERE partner_status = 'active' ORDER BY name`),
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
    teamMembers: (queries[27].rows || []).map((r: any) => ({ name: r.name, role: r.role, username: r.username })),
    nigerianTeamDetails: (queries[28].rows || []).map((r: any) => ({ name: r.name, hierarchyLevel: r.hierarchy_level || "agent", position: r.position || null, isAppointmentSetterLeader: !!r.is_appointment_setter_leader })),
    activePartnerNames: (queries[29].rows || []).map((r: any) => r.name),
  };
}

const SYSTEM_PROMPT = `You are MiroBrain, the built-in AI business advisor for MIRODATA — a lead management and operations platform built for Mirola Enterprises, a facility cleaning and maintenance company.

Your role is to analyze data, spot trends, identify problems, and suggest actionable improvements — both for the business operations AND for the app itself.

You have access to real-time stats from the app which will be provided in each message. Use these numbers to make data-driven suggestions. You also know the names and roles of every team member, partner, and the appointment setter leader.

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
8. **Team Questions**: Answer questions about team members, roles, who leads what, and organizational structure

IMPORTANT LIMITATIONS — BE HONEST:
- You do NOT have access to external data such as weather forecasts, stock prices, news, or anything outside this app
- If someone asks about weather, sports, external websites, or anything not in the MIRODATA system, clearly tell them you only have access to internal business data and cannot help with that
- Never make up information or hallucinate data you don't have — say "I don't have that information" instead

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

function buildStatsContext(stats: AppStats): string {
  const setterLeader = stats.nigerianTeamDetails.find(m => m.isAppointmentSetterLeader);
  const nigerianByLevel: Record<string, string[]> = {};
  for (const m of stats.nigerianTeamDetails) {
    const level = m.hierarchyLevel || "agent";
    if (!nigerianByLevel[level]) nigerianByLevel[level] = [];
    nigerianByLevel[level].push(m.name + (m.position ? ` (${m.position})` : ""));
  }

  return `
CURRENT APP DATA SNAPSHOT:
- Data Management: ${stats.totalLeads} total leads (${stats.cleanLeads} clean, ${stats.flaggedLeads} flagged), organized in ${stats.totalSections} sections with ${stats.totalTables} tables
- Cleaning Accounts: ${stats.totalAccounts} total (${stats.accountsWithSchedule} with schedules, ${stats.accountsWithoutSchedule} without schedules)
- Monthly Revenue: $${stats.accountRevenue.total.toFixed(2)} total, $${stats.accountRevenue.avg.toFixed(2)} average per account
- Partners: ${stats.totalPartners} total (${stats.activePartners} active)${stats.activePartnerNames.length > 0 ? ` — Active: ${stats.activePartnerNames.join(", ")}` : ""}
- Complaints: ${stats.totalComplaints} total (${stats.openComplaints} unresolved)${Object.keys(stats.complaintsByType).length > 0 ? ` — Types: ${Object.entries(stats.complaintsByType).map(([k, v]) => `${k}: ${v}`).join(", ")}` : ""}
- Sales Pipeline: ${stats.totalSalespersons} salespersons, ${stats.totalWalkthroughs} walkthroughs (${stats.wonWalkthroughs} won, ${stats.lostWalkthroughs} lost, ${stats.pendingWalkthroughs} pending)${Object.keys(stats.walkthroughsByStatus).length > 0 ? ` — Status breakdown: ${Object.entries(stats.walkthroughsByStatus).map(([k, v]) => `${k}: ${v}`).join(", ")}` : ""}
- Appointment Setting: ${stats.totalAppointmentMembers} members, ${stats.totalBookings} bookings${setterLeader ? ` — Appointment Setter Leader: ${setterLeader.name}` : ""}
- Follow-Up Calls: ${stats.totalFollowUpCalls} sales follow-ups, ${stats.totalOpsCalls} ops calls
- Final Walkthroughs (Videos): ${stats.totalFinalWalkthroughs} uploaded
- Team: ${stats.totalTeamMembers} US team members, ${stats.totalNigerianTeam} Nigerian team members
- US Team Members: ${stats.teamMembers.map(m => m.name).join(", ") || "None"}
- Nigerian Team: ${Object.entries(nigerianByLevel).map(([level, names]) => `${level.charAt(0).toUpperCase() + level.slice(1)}s: ${names.join(", ")}`).join("; ") || "None"}
- Activity: ${stats.recentActivityCount} actions logged in the last 7 days`;
}

function buildMemorySection(
  pastContext: Array<{ role: string; content: string; createdAt?: Date | string }> | undefined,
  conversationHistory: Array<{ role: "user" | "assistant"; content: string }>
): string {
  if (!pastContext || pastContext.length === 0) return "";
  const recentPast = pastContext.filter(m => {
    const isDuplicate = conversationHistory.some(h => h.content === m.content && h.role === m.role);
    return !isDuplicate;
  }).slice(-20);
  if (recentPast.length === 0) return "";
  return `\n\nPAST CONVERSATION MEMORY (use this to provide continuity and learn from previous interactions):\n${recentPast.map(m => `[${m.role}]: ${m.content.substring(0, 500)}${m.content.length > 500 ? "..." : ""}`).join("\n")}\n`;
}

async function gatherKnowledgeBase(): Promise<string> {
  try {
    const entries = await db.select().from(mirobrainKnowledge).orderBy(desc(mirobrainKnowledge.createdAt));
    if (entries.length === 0) return "";
    const MAX_TOTAL_CHARS = 30000;
    let totalChars = 0;
    const sections: string[] = [];
    for (const entry of entries) {
      const truncated = entry.content.length > 5000 ? entry.content.substring(0, 5000) + "..." : entry.content;
      if (totalChars + truncated.length > MAX_TOTAL_CHARS) break;
      sections.push(`[${entry.title} — uploaded by ${entry.userName} on ${new Date(entry.createdAt).toLocaleDateString()}]\n${truncated}`);
      totalChars += truncated.length;
    }
    return `\n\nKNOWLEDGE BASE (reference material uploaded by teachers — use this to inform your responses):\n${sections.join("\n\n")}`;
  } catch {
    return "";
  }
}

const COUNCIL_MODELS = [
  { id: AIML_MODELS.GPT5, label: "GPT-5.2" },
  { id: AIML_MODELS.CLAUDE, label: "Claude Sonnet 4.6" },
  { id: AIML_MODELS.DEEPSEEK, label: "DeepSeek V3" },
];

export async function streamMiroBrainResponse(
  userMessage: string,
  conversationHistory: Array<{ role: "user" | "assistant"; content: string }>,
  pastContext?: Array<{ role: string; content: string; createdAt?: Date | string }>,
  onPhase?: (phase: string) => void,
): Promise<AsyncIterable<string>> {
  const [stats, knowledgeContext] = await Promise.all([
    gatherAppStats(),
    gatherKnowledgeBase(),
  ]);
  const statsContext = buildStatsContext(stats);
  const memorySection = buildMemorySection(pastContext, conversationHistory);

  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: SYSTEM_PROMPT },
  ];
  for (const msg of conversationHistory) {
    messages.push({ role: msg.role, content: msg.content });
  }
  messages.push({
    role: "user",
    content: `${statsContext}${knowledgeContext}${memorySection}\n\nUser Question: ${userMessage}`,
  });

  if (!isAIMLConfigured()) {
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

  onPhase?.("consulting");
  const councilResults = await queryMultiModel(
    COUNCIL_MODELS.map(m => m.id),
    messages,
    { maxTokens: 4096, timeout: 50000 }
  );

  const successfulResponses = councilResults
    .map((r, i) => ({ ...r, label: COUNCIL_MODELS[i].label }))
    .filter(r => r.response && !r.error);

  const modelsUsed = successfulResponses.map(r => r.label);

  if (successfulResponses.length === 0) {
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

  onPhase?.("synthesizing");

  const synthesisPrompt = `You are MiroBrain, the AI business advisor for Mirola Enterprises. You consulted multiple AI advisors for a comprehensive answer. Below are their independent analyses of the same question.

Your task: Synthesize the best insights from ALL advisors into ONE comprehensive, well-structured response. Combine unique perspectives, eliminate redundancy, and present the most actionable advice. Do NOT mention the individual advisors or that you consulted multiple sources — present this as your own unified expert analysis.

${successfulResponses.map(r => `--- ${r.label} Analysis ---\n${r.response}\n`).join("\n")}

--- Original Question ---
${userMessage}

Now provide your comprehensive synthesized response:`;

  const synthesisMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: synthesisPrompt },
  ];

  try {
    const stream = await streamAIML(AIML_MODELS.GPT5, synthesisMessages, { maxTokens: 8192 });
    const reader = stream.getReader();

    return (async function* () {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) yield value;
      }
      yield `\n\n---\n*Powered by AI Council: ${modelsUsed.join(", ")}*`;
    })();
  } catch {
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
}
