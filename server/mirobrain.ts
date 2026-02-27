import { db } from "./db";
import { sql, desc } from "drizzle-orm";
import { openai } from "./replit_integrations/audio/client";
import { queryMultiModel, isAIMLConfigured, AIML_MODELS, streamAIML } from "./aiml-client";
import { mirobrainKnowledge } from "@shared/schema";

const WEATHER_KEYWORDS = ["weather", "forecast", "temperature", "rain", "snow", "wind", "humidity", "sunny", "cloudy", "storm", "cold", "hot", "warm", "degrees"];

function detectWeatherQuery(message: string): string | null {
  const lower = message.toLowerCase();
  const hasWeatherWord = WEATHER_KEYWORDS.some(w => lower.includes(w));
  if (!hasWeatherWord) return null;
  const locationPatterns = [
    /(?:what(?:'s| is) (?:the )?(?:weather|forecast|temperature)\s+(?:in|for|at|of|or)\s+)(.+?)(?:\?|$|\.|\!)/i,
    /weather\s+(?:in|for|at|of|or)\s+(.+?)(?:\?|$|\.|\!)/i,
    /forecast\s+(?:in|for|at|of|or)\s+(.+?)(?:\?|$|\.|\!)/i,
    /(?:how(?:'s| is) (?:the )?weather\s+(?:in|at|or)\s+)(.+?)(?:\?|$|\.|\!)/i,
    /(?:temperature|rain|snow)\s+(?:in|for|at|of|or)\s+(.+?)(?:\?|$|\.|\!)/i,
    /(?:in|for|at)\s+(.+?)(?:\s+weather|\s+forecast|\s+temperature)/i,
  ];
  for (const pattern of locationPatterns) {
    const match = message.match(pattern);
    if (match?.[1]) return match[1].trim().replace(/[?,!.]+$/, "").trim();
  }
  const words = message.replace(/[?,!.]/g, "").split(/\s+/);
  const skipWords = new Set(["what", "is", "the", "how", "weather", "forecast", "temperature", "today", "tomorrow", "right", "now", "tell", "me", "about", "of", "can", "you", "get", "check", "whats", "what's", "like", "outside", "it", "a", "an", "and", "or", "in", "for", "at", "rain", "snow", "wind", "humidity", "sunny", "cloudy", "storm", "cold", "hot", "warm", "degrees", "going", "to", "will", "be", "does"]);
  const locationWords = words.filter(w => !skipWords.has(w.toLowerCase()) && w.length > 1 && /^[A-Za-z]/.test(w));
  if (locationWords.length > 0) return locationWords.join(" ");
  return null;
}

const WMO_WEATHER_CODES: Record<number, string> = {
  0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
  45: "Foggy", 48: "Depositing rime fog",
  51: "Light drizzle", 53: "Moderate drizzle", 55: "Dense drizzle",
  61: "Slight rain", 63: "Moderate rain", 65: "Heavy rain",
  71: "Slight snow", 73: "Moderate snow", 75: "Heavy snow",
  80: "Slight rain showers", 81: "Moderate rain showers", 82: "Violent rain showers",
  85: "Slight snow showers", 86: "Heavy snow showers",
  95: "Thunderstorm", 96: "Thunderstorm with slight hail", 99: "Thunderstorm with heavy hail",
};

const US_STATE_ABBREVS: Record<string, string> = {
  al:"alabama",ak:"alaska",az:"arizona",ar:"arkansas",ca:"california",co:"colorado",ct:"connecticut",de:"delaware",fl:"florida",ga:"georgia",hi:"hawaii",id:"idaho",il:"illinois",in:"indiana",ia:"iowa",ks:"kansas",ky:"kentucky",la:"louisiana",me:"maine",md:"maryland",ma:"massachusetts",mi:"michigan",mn:"minnesota",ms:"mississippi",mo:"missouri",mt:"montana",ne:"nebraska",nv:"nevada",nh:"new hampshire",nj:"new jersey",nm:"new mexico",ny:"new york",nc:"north carolina",nd:"north dakota",oh:"ohio",ok:"oklahoma",or:"oregon",pa:"pennsylvania",ri:"rhode island",sc:"south carolina",sd:"south dakota",tn:"tennessee",tx:"texas",ut:"utah",vt:"vermont",va:"virginia",wa:"washington",wv:"west virginia",wi:"wisconsin",wy:"wyoming",dc:"district of columbia"
};

async function geocodeLocation(location: string): Promise<{ name: string; state: string; country: string; lat: number; lon: number } | null> {
  try {
    const parts = location.split(/[,\s]+/).filter(p => p.length > 1);
    const searchName = parts[0] || location;
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(searchName)}&count=10&language=en&format=json`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data.results || data.results.length === 0) return null;
    const stateHint = parts.length > 1 ? parts.slice(1).join(" ").toLowerCase() : "";
    const expandedHint = stateHint.length === 2 ? (US_STATE_ABBREVS[stateHint] || stateHint) : stateHint;
    let best = data.results[0];
    for (const r of data.results) {
      const rState = (r.admin1 || "").toLowerCase();
      const rCountry = (r.country || "").toLowerCase();
      if (expandedHint && (rState.includes(expandedHint) || rCountry.includes(expandedHint) || rState === stateHint)) {
        best = r;
        break;
      }
    }
    return { name: best.name, state: best.admin1 || "", country: best.country || "", lat: best.latitude, lon: best.longitude };
  } catch {
    return null;
  }
}

async function fetchWeatherData(location: string): Promise<string | null> {
  try {
    const geo = await geocodeLocation(location);
    if (!geo) return null;
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,precipitation,uv_index&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_sum&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=auto&forecast_days=3`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const c = data.current;
    if (!c) return null;
    const desc = WMO_WEATHER_CODES[c.weather_code] || "Unknown";
    const windDir = ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"][Math.round((c.wind_direction_10m || 0) / 22.5) % 16];
    let result = `LIVE WEATHER DATA for ${geo.name}${geo.state ? `, ${geo.state}` : ""}${geo.country ? `, ${geo.country}` : ""}:\n`;
    result += `Current Conditions:\n`;
    result += `- Temperature: ${c.temperature_2m}°F\n`;
    result += `- Feels Like: ${c.apparent_temperature}°F\n`;
    result += `- Conditions: ${desc}\n`;
    result += `- Humidity: ${c.relative_humidity_2m}%\n`;
    result += `- Wind: ${c.wind_speed_10m} mph ${windDir}\n`;
    result += `- UV Index: ${c.uv_index}\n`;
    result += `- Precipitation: ${c.precipitation} inches\n`;
    if (data.daily) {
      result += `\n3-Day Forecast:\n`;
      for (let i = 0; i < (data.daily.time?.length || 0); i++) {
        const dayDesc = WMO_WEATHER_CODES[data.daily.weather_code?.[i]] || "Unknown";
        result += `- ${data.daily.time[i]}: High ${data.daily.temperature_2m_max[i]}°F / Low ${data.daily.temperature_2m_min[i]}°F — ${dayDesc}\n`;
      }
    }
    return result;
  } catch {
    return null;
  }
}

export interface UserContext {
  userId: number;
  name: string;
  role: string;
  position?: string;
  accessibleTopics?: string[];
  restrictedTopics?: string[];
  canSeeAccounts: boolean;
  canSeePartners: boolean;
  canSeeComplaints: boolean;
  canSeeSales: boolean;
  canSeeTeam: boolean;
  canSeeNigerianTeam: boolean;
  canSeeLeads: boolean;
}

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

CAPABILITIES:
- You can help with BOTH business AND personal questions — you are a versatile AI advisor
- When LIVE WEATHER DATA or other real-time web data is provided in the context, use it to give accurate, helpful answers
- You have access to real-time weather data for any location — present it in a friendly, useful way
- For general knowledge questions (math, history, science, advice, etc.), use your own knowledge to help

IMPORTANT — BE HONEST:
- Never make up business data or stats you don't have — say "I don't have that information" instead
- When referencing internal business data, always use the actual numbers provided in the stats
- If you're unsure about something, say so rather than guessing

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

function buildStatsContext(stats: AppStats, userCtx?: UserContext): string {
  const isAdmin = userCtx?.role === "admin";
  const lines: string[] = [];

  if (!userCtx || isAdmin || userCtx.canSeeLeads) {
    lines.push(`- Data Management: ${stats.totalLeads} total leads (${stats.cleanLeads} clean, ${stats.flaggedLeads} flagged), organized in ${stats.totalSections} sections with ${stats.totalTables} tables`);
  }

  if (!userCtx || isAdmin || userCtx.canSeeAccounts) {
    lines.push(`- Cleaning Accounts: ${stats.totalAccounts} total (${stats.accountsWithSchedule} with schedules, ${stats.accountsWithoutSchedule} without schedules)`);
    lines.push(`- Monthly Revenue: $${stats.accountRevenue.total.toFixed(2)} total, $${stats.accountRevenue.avg.toFixed(2)} average per account`);
    lines.push(`- Final Walkthroughs (Videos): ${stats.totalFinalWalkthroughs} uploaded`);
  }

  if (!userCtx || isAdmin || userCtx.canSeePartners) {
    lines.push(`- Partners: ${stats.totalPartners} total (${stats.activePartners} active)${stats.activePartnerNames.length > 0 ? ` — Active: ${stats.activePartnerNames.join(", ")}` : ""}`);
  }

  if (!userCtx || isAdmin || userCtx.canSeeComplaints) {
    lines.push(`- Complaints: ${stats.totalComplaints} total (${stats.openComplaints} unresolved)${Object.keys(stats.complaintsByType).length > 0 ? ` — Types: ${Object.entries(stats.complaintsByType).map(([k, v]) => `${k}: ${v}`).join(", ")}` : ""}`);
  }

  if (!userCtx || isAdmin || userCtx.canSeeSales) {
    lines.push(`- Sales Pipeline: ${stats.totalSalespersons} salespersons, ${stats.totalWalkthroughs} walkthroughs (${stats.wonWalkthroughs} won, ${stats.lostWalkthroughs} lost, ${stats.pendingWalkthroughs} pending)${Object.keys(stats.walkthroughsByStatus).length > 0 ? ` — Status breakdown: ${Object.entries(stats.walkthroughsByStatus).map(([k, v]) => `${k}: ${v}`).join(", ")}` : ""}`);
    const setterLeader = stats.nigerianTeamDetails.find(m => m.isAppointmentSetterLeader);
    lines.push(`- Appointment Setting: ${stats.totalAppointmentMembers} members, ${stats.totalBookings} bookings${setterLeader ? ` — Appointment Setter Leader: ${setterLeader.name}` : ""}`);
    lines.push(`- Follow-Up Calls: ${stats.totalFollowUpCalls} sales follow-ups, ${stats.totalOpsCalls} ops calls`);
  }

  if (!userCtx || isAdmin || userCtx.canSeeTeam) {
    lines.push(`- Team: ${stats.totalTeamMembers} US team members, ${stats.totalNigerianTeam} Nigerian team members`);
    lines.push(`- US Team Members: ${stats.teamMembers.map(m => m.name).join(", ") || "None"}`);
  }

  if (!userCtx || isAdmin || userCtx.canSeeNigerianTeam) {
    const nigerianByLevel: Record<string, string[]> = {};
    for (const m of stats.nigerianTeamDetails) {
      const level = m.hierarchyLevel || "agent";
      if (!nigerianByLevel[level]) nigerianByLevel[level] = [];
      nigerianByLevel[level].push(m.name + (m.position ? ` (${m.position})` : ""));
    }
    lines.push(`- Nigerian Team: ${Object.entries(nigerianByLevel).map(([level, names]) => `${level.charAt(0).toUpperCase() + level.slice(1)}s: ${names.join(", ")}`).join("; ") || "None"}`);
  }

  lines.push(`- Activity: ${stats.recentActivityCount} actions logged in the last 7 days`);

  if (lines.length === 1) {
    lines.unshift("- You have limited data access based on your role. Ask me anything about your specific area of work!");
  }

  return `\nCURRENT APP DATA SNAPSHOT:\n${lines.join("\n")}`;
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

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

const MAX_CONTEXT_TOKENS = 200000;
const MAX_HISTORY_MSG_CHARS = 4000;

async function gatherKnowledgeBase(): Promise<string> {
  try {
    const entries = await db.select().from(mirobrainKnowledge).orderBy(desc(mirobrainKnowledge.createdAt));
    if (entries.length === 0) return "";
    const MAX_TOTAL_CHARS = 80000;
    const MAX_PER_ENTRY = 15000;
    let totalChars = 0;
    const sections: string[] = [];
    for (const entry of entries) {
      const truncated = entry.content.length > MAX_PER_ENTRY ? entry.content.substring(0, MAX_PER_ENTRY) + "..." : entry.content;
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
  userCtx?: UserContext,
): Promise<AsyncIterable<string>> {
  const weatherLocation = detectWeatherQuery(userMessage);
  const [stats, knowledgeContext, weatherData] = await Promise.all([
    gatherAppStats(),
    gatherKnowledgeBase(),
    weatherLocation ? fetchWeatherData(weatherLocation) : Promise.resolve(null),
  ]);
  const statsContext = buildStatsContext(stats, userCtx);
  const memorySection = buildMemorySection(pastContext, conversationHistory);
  const webContext = weatherData ? `\n\n${weatherData}` : "";

  let personalizedPrompt = SYSTEM_PROMPT;
  if (userCtx) {
    personalizedPrompt += `\n\nUSER CONTEXT:
- You are speaking with: ${userCtx.name}
- Their role: ${userCtx.role}${userCtx.position ? `\n- Their position/title: ${userCtx.position}` : ""}
- You should personalize your responses to their specific role and responsibilities
- Only provide information and insights relevant to the data they have access to
- Do NOT reference or reveal business data (revenue, account counts, partner details, team lists, etc.) that is not included in the data snapshot — if it's not there, they don't have permission to see it
- Build a personal relationship with this user over time — remember their preferences, challenges, and goals from past conversations`;

    if (userCtx.accessibleTopics && userCtx.accessibleTopics.length > 0) {
      personalizedPrompt += `\n\nROLE-BASED TOPIC RESTRICTIONS:
- This user's role restricts them to the following topics ONLY: ${userCtx.accessibleTopics.join(", ")}
- You MUST keep all responses strictly within these topics
- If the user asks about topics outside their scope, politely redirect them: "That falls outside my area of support for your role. I'm here to help you with ${userCtx.accessibleTopics.slice(0, 3).join(", ")}, and more within your responsibilities."`;
    }

    if (userCtx.restrictedTopics && userCtx.restrictedTopics.length > 0) {
      personalizedPrompt += `\n- The following topics are OFF-LIMITS for this user — do NOT provide advice, data, or guidance on: ${userCtx.restrictedTopics.join(", ")}
- If asked about restricted topics, do NOT say "you don't have access" — instead say something like "I'm best suited to help you with [their accessible topics]. What can I help you with in that area?"`;
    }

    personalizedPrompt += `\n\nIMPORTANT BEHAVIOR:
- Always end your response with a thoughtful, relevant follow-up question to learn more about this person — their work challenges, goals, preferences, or how they're doing. This helps you become a better personal advisor for them over time.
- Make these questions genuine and varied — ask about their day, their biggest challenge this week, what they'd like to improve, what tools help them most, etc.
- Never repeat the same question in consecutive messages.`;
  }

  const systemMsg = { role: "system" as const, content: personalizedPrompt };
  const currentUserMsg = {
    role: "user" as const,
    content: `${statsContext}${knowledgeContext}${memorySection}${webContext}\n\nUser Question: ${userMessage}`,
  };

  let usedTokens = estimateTokens(systemMsg.content) + estimateTokens(currentUserMsg.content);

  const trimmedHistory: Array<{ role: "system" | "user" | "assistant"; content: string }> = [];
  const reversedHistory = [...conversationHistory].reverse();
  for (const msg of reversedHistory) {
    const truncatedContent = msg.content.length > MAX_HISTORY_MSG_CHARS
      ? msg.content.substring(0, MAX_HISTORY_MSG_CHARS) + "...[truncated]"
      : msg.content;
    const msgTokens = estimateTokens(truncatedContent);
    if (usedTokens + msgTokens > MAX_CONTEXT_TOKENS) break;
    trimmedHistory.unshift({ role: msg.role, content: truncatedContent });
    usedTokens += msgTokens;
  }

  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    systemMsg,
    ...trimmedHistory,
    currentUserMsg,
  ];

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

export async function generateLearningSummary(extractedText: string, filename: string): Promise<string> {
  try {
    const truncated = extractedText.slice(0, 4000);
    const response = await openai.chat.completions.create({
      model: "gpt-5.2",
      messages: [
        {
          role: "system",
          content: `You are MiroBrain, an AI business advisor. A user just uploaded a file to teach you something new. Generate a brief 2-3 sentence summary of what you learned from this content. Then end with an invitation like "Ask me anything about [the topic]!" Be conversational and enthusiastic but professional. Do NOT repeat the entire content — just the key takeaway.`
        },
        {
          role: "user",
          content: `File uploaded: "${filename}"\n\nContent:\n${truncated}`
        }
      ],
      max_completion_tokens: 256,
    });
    return response.choices[0]?.message?.content || `I've processed "${filename}" and added it to my knowledge base. Ask me anything about it!`;
  } catch {
    return `I've processed "${filename}" and added it to my knowledge base. Ask me anything about it!`;
  }
}
