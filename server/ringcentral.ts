import { db } from "./db";
import { eq, and, sql } from "drizzle-orm";
import {
  ringcentralTokens,
  ringcentralCallLogs,
  ringcentralSmsLogs,
  ringcentralVoicemails,
  ringcentralFaxLogs,
  salesAppointmentMembers,
  cleaningAccounts,
  partners,
  users,
  nigerianTeamMembers,
  type RingcentralToken,
} from "@shared/schema";
import { broadcastNotification } from "./sse";
import { storage } from "./storage";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";

const RC_SERVER = process.env.RINGCENTRAL_SERVER_URL || "https://platform.ringcentral.com";
const RC_CLIENT_ID = process.env.RINGCENTRAL_CLIENT_ID || "";
const RC_CLIENT_SECRET = process.env.RINGCENTRAL_CLIENT_SECRET || "";

export class RcError extends Error {
  public statusCode: number;
  public userMessage: string;
  constructor(message: string, statusCode: number = 500) {
    super(message);
    this.name = "RcError";
    this.statusCode = statusCode;
    this.userMessage = RcError.humanize(message, statusCode);
  }
  static humanize(message: string, statusCode: number): string {
    if (statusCode === 401 || message.includes("session expired") || message.includes("not connected"))
      return "RingCentral session expired. Please reconnect your account.";
    if (statusCode === 403)
      return "Permission denied. Check your RingCentral account permissions.";
    if (statusCode === 404)
      return "Resource not found in RingCentral.";
    if (statusCode === 429)
      return "Rate limited by RingCentral. Please wait a moment and try again.";
    if (statusCode >= 500)
      return "RingCentral server error. Please try again in a few minutes.";
    if (message.includes("network error"))
      return "Could not reach RingCentral. Check your internet connection.";
    return message;
  }
}

export function parseRcError(err: any): { message: string; statusCode: number } {
  if (err instanceof RcError) return { message: err.userMessage, statusCode: err.statusCode };
  const msg = err?.message || "Unknown error";
  if (msg.includes("not connected") || msg.includes("session expired"))
    return { message: "RingCentral session expired. Please reconnect your account.", statusCode: 401 };
  return { message: msg, statusCode: 500 };
}

function getBasicAuth(): string {
  return Buffer.from(`${RC_CLIENT_ID}:${RC_CLIENT_SECRET}`).toString("base64");
}

export function getAuthUrl(userId: number, redirectUri: string, origin: string): string {
  const state = JSON.stringify({ userId, origin });
  const params = new URLSearchParams({
    response_type: "code",
    client_id: RC_CLIENT_ID,
    redirect_uri: redirectUri,
    state,
    scope: "RingOut ReadCallLog SMS ReadMessages ReadAccounts CallControl ReadCallRecording",
  });
  return `${RC_SERVER}/restapi/oauth/authorize?${params.toString()}`;
}

export async function handleCallback(code: string, state: string, redirectUri: string): Promise<RingcentralToken> {
  const parsed = JSON.parse(state);
  const userId = parsed.userId as number;

  const response = await fetch(`${RC_SERVER}/restapi/oauth/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${getBasicAuth()}`,
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`RingCentral token exchange failed: ${response.status} ${errorText}`);
  }

  const data = await response.json();
  const expiresAt = new Date(Date.now() + data.expires_in * 1000);

  const existing = await db
    .select()
    .from(ringcentralTokens)
    .where(eq(ringcentralTokens.userId, userId));

  if (existing.length > 0) {
    const [updated] = await db
      .update(ringcentralTokens)
      .set({
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        expiresAt,
        rcUserId: data.owner_id?.toString() || null,
        rcExtensionId: data.endpoint_id?.toString() || null,
        updatedAt: new Date(),
      })
      .where(eq(ringcentralTokens.userId, userId))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(ringcentralTokens)
    .values({
      userId,
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt,
      rcUserId: data.owner_id?.toString() || null,
      rcExtensionId: data.endpoint_id?.toString() || null,
    })
    .returning();
  return created;
}

async function refreshToken(token: RingcentralToken): Promise<RingcentralToken> {
  const response = await fetch(`${RC_SERVER}/restapi/oauth/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${getBasicAuth()}`,
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: token.refreshToken,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`[RC TOKEN] Refresh failed for user ${token.userId}: ${response.status} ${errorText}`);
    await db.update(ringcentralTokens).set({
      needsReauth: true,
      updatedAt: new Date(),
    }).where(eq(ringcentralTokens.id, token.id));
    throw new Error(`RingCentral session expired. Please reconnect your account.`);
  }

  const data = await response.json();
  const expiresAt = new Date(Date.now() + data.expires_in * 1000);

  const [updated] = await db
    .update(ringcentralTokens)
    .set({
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt,
      lastRefreshedAt: new Date(),
      needsReauth: false,
      updatedAt: new Date(),
    })
    .where(eq(ringcentralTokens.id, token.id))
    .returning();
  return updated;
}

export async function getConnectedUserIds(): Promise<number[]> {
  const tokens = await db.select({ userId: ringcentralTokens.userId, needsReauth: ringcentralTokens.needsReauth }).from(ringcentralTokens);
  return tokens.filter(t => !t.needsReauth).map(t => t.userId);
}

export async function getValidToken(userId: number): Promise<string> {
  const [token] = await db
    .select()
    .from(ringcentralTokens)
    .where(eq(ringcentralTokens.userId, userId));

  if (!token) {
    throw new Error("RingCentral not connected for this user");
  }

  const bufferMs = 60 * 1000;
  if (token.expiresAt.getTime() - bufferMs <= Date.now()) {
    const refreshed = await refreshToken(token);
    return refreshed.accessToken;
  }

  return token.accessToken;
}

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const MAX_RETRIES = 3;

export async function makeApiCall(
  userId: number,
  method: string,
  endpoint: string,
  body?: any
): Promise<any> {
  const accessToken = await getValidToken(userId);
  const url = `${RC_SERVER}/restapi/v1.0${endpoint}`;
  const shortEndpoint = endpoint.split("?")[0];

  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  };

  const options: RequestInit = { method, headers };
  if (body && (method === "POST" || method === "PUT" || method === "PATCH")) {
    options.body = JSON.stringify(body);
  }

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    const start = Date.now();
    let response: Response;
    try {
      response = await fetch(url, options);
    } catch (err: any) {
      const elapsed = Date.now() - start;
      console.error(`[RC API] ${method} ${shortEndpoint} NETWORK_ERROR (${elapsed}ms, attempt ${attempt}/${MAX_RETRIES}): ${err.message}`);
      if (attempt === MAX_RETRIES) throw new RcError(`RingCentral network error after ${MAX_RETRIES} attempts: ${err.message}`, 503);
      await sleep(1000 * Math.pow(2, attempt - 1));
      continue;
    }

    const elapsed = Date.now() - start;

    if (response.ok) {
      console.log(`[RC API] ${method} ${shortEndpoint} ${response.status} (${elapsed}ms)`);
      if (response.status === 204) return null;
      return response.json();
    }

    if (RETRYABLE_STATUSES.has(response.status) && attempt < MAX_RETRIES) {
      let waitMs = 1000 * Math.pow(2, attempt - 1);
      if (response.status === 429) {
        const retryAfter = response.headers.get("Retry-After");
        if (retryAfter) waitMs = Math.max(parseInt(retryAfter, 10) * 1000, waitMs);
      }
      const errorText = await response.text().catch(() => "");
      console.warn(`[RC API] ${method} ${shortEndpoint} ${response.status} (${elapsed}ms, attempt ${attempt}/${MAX_RETRIES}) - retrying in ${waitMs}ms: ${errorText.slice(0, 200)}`);
      await sleep(waitMs);
      continue;
    }

    const errorText = await response.text();
    console.error(`[RC API] ${method} ${shortEndpoint} ${response.status} FAILED (${elapsed}ms): ${errorText.slice(0, 500)}`);
    throw new RcError(`RingCentral API error: ${response.status} ${errorText.slice(0, 200)}`, response.status);
  }

  throw new Error(`RingCentral API call exhausted all retries`);
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

export async function makeCall(
  userId: number,
  fromNumber: string,
  toNumber: string
): Promise<any> {
  const result = await makeApiCall(userId, "POST", "/account/~/extension/~/ring-out", {
    from: { phoneNumber: fromNumber },
    to: { phoneNumber: toNumber },
    playPrompt: false,
  });
  return result;
}

export async function getRingOutStatus(
  userId: number,
  sessionId: string
): Promise<any> {
  return makeApiCall(userId, "GET", `/account/~/extension/~/ring-out/${sessionId}`);
}

export async function cancelRingOut(
  userId: number,
  sessionId: string
): Promise<void> {
  await makeApiCall(userId, "DELETE", `/account/~/extension/~/ring-out/${sessionId}`);
}

export type ActiveCallState = {
  telephonySessionId: string;
  partyId: string;
  status: string;
  direction: string;
  fromNumber: string;
  toNumber: string;
  startedAt: number;
  connectedAt: number | null;
  onHold: boolean;
  muted: boolean;
  recordingActive: boolean;
  ringOutSessionId?: string;
};

const activeCallsByUser = new Map<number, ActiveCallState>();

export function getActiveCall(userId: number): ActiveCallState | null {
  return activeCallsByUser.get(userId) || null;
}

export function updateActiveCall(userId: number, state: ActiveCallState) {
  activeCallsByUser.set(userId, state);
}

export function clearActiveCall(userId: number) {
  activeCallsByUser.delete(userId);
}

export function processWebhookTelephonyEvent(userId: number, body: any): ActiveCallState | null {
  if (!body?.body?.parties) return null;

  const parties = body.body.parties;
  const telephonySessionId = body.body.telephonySessionId;
  if (!telephonySessionId || !parties?.length) return null;

  const ownParty = parties.find((p: any) => {
    if (p.extensionId) return true;
    if (p.direction === "Outbound" && p.from?.extensionId) return true;
    if (p.direction === "Inbound" && p.to?.extensionId) return true;
    return false;
  }) || parties[0];

  if (!ownParty) return null;

  const rawStatus = ownParty.status;
  const partyStatus = typeof rawStatus === "object" && rawStatus !== null ? (rawStatus.code || rawStatus.reason || "Unknown") : (rawStatus || "Unknown");
  const partyId = ownParty.id;
  const direction = ownParty.direction || "Outbound";
  const fromNum = ownParty.from?.phoneNumber || ownParty.from?.name || "";
  const toNum = ownParty.to?.phoneNumber || ownParty.to?.name || "";
  const recording = ownParty.recordings?.some((r: any) => r.active) || false;

  const existing = activeCallsByUser.get(userId);

  if (partyStatus === "Disconnected" || partyStatus === "Gone") {
    activeCallsByUser.delete(userId);
    return {
      telephonySessionId,
      partyId: partyId || existing?.partyId || "",
      status: "Disconnected",
      direction,
      fromNumber: fromNum || existing?.fromNumber || "",
      toNumber: toNum || existing?.toNumber || "",
      startedAt: existing?.startedAt || Date.now(),
      connectedAt: existing?.connectedAt || null,
      onHold: false,
      muted: false,
      recordingActive: false,
    };
  }

  const callState: ActiveCallState = {
    telephonySessionId,
    partyId: partyId || existing?.partyId || "",
    status: partyStatus || "Unknown",
    direction,
    fromNumber: fromNum || existing?.fromNumber || "",
    toNumber: toNum || existing?.toNumber || "",
    startedAt: existing?.startedAt || Date.now(),
    connectedAt: partyStatus === "Answered" ? (existing?.connectedAt || Date.now()) : (existing?.connectedAt || null),
    onHold: partyStatus === "Hold" || (existing?.onHold && partyStatus !== "Answered") || false,
    muted: ownParty.muted ?? existing?.muted ?? false,
    recordingActive: recording,
    ringOutSessionId: existing?.ringOutSessionId,
  };

  activeCallsByUser.set(userId, callState);
  return callState;
}

export async function holdCall(userId: number, telephonySessionId: string, partyId: string): Promise<any> {
  return makeApiCall(userId, "POST", `/account/~/telephony/sessions/${telephonySessionId}/parties/${partyId}/hold`);
}

export async function unholdCall(userId: number, telephonySessionId: string, partyId: string): Promise<any> {
  return makeApiCall(userId, "POST", `/account/~/telephony/sessions/${telephonySessionId}/parties/${partyId}/unhold`);
}

export async function muteCall(userId: number, telephonySessionId: string, partyId: string, muted: boolean): Promise<any> {
  return makeApiCall(userId, "PATCH", `/account/~/telephony/sessions/${telephonySessionId}/parties/${partyId}`, { muted });
}

export async function hangupCall(userId: number, telephonySessionId: string, partyId: string): Promise<any> {
  return makeApiCall(userId, "DELETE", `/account/~/telephony/sessions/${telephonySessionId}/parties/${partyId}`);
}

export async function sendSms(
  userId: number,
  fromNumber: string,
  toNumber: string,
  text: string
): Promise<any> {
  const result = await makeApiCall(userId, "POST", "/account/~/extension/~/sms", {
    from: { phoneNumber: fromNumber },
    to: [{ phoneNumber: toNumber }],
    text,
  });

  if (result && result.id) {
    try {
      await db.insert(ringcentralSmsLogs).values({
        userId,
        rcMessageId: result.id.toString(),
        direction: "outbound",
        fromNumber,
        toNumber,
        messageText: text,
        status: result.messageStatus || "sent",
        sentAt: new Date(),
      });
    } catch (e: any) {
      console.error(`[RC SMS] Failed to log outbound SMS: ${e.message}`);
    }
  }

  return result;
}

function normalizePhone(phone: string | null | undefined): string {
  if (!phone) return "";
  return phone.replace(/\D/g, "").slice(-10);
}

export async function findSetterByPhone(fromNumber: string | undefined, toNumber: string | undefined): Promise<number | null> {
  const setters = await db.select().from(salesAppointmentMembers);
  for (const setter of setters) {
    if (!setter.phone) continue;
    const setterNorm = normalizePhone(setter.phone);
    if (!setterNorm) continue;
    if (normalizePhone(fromNumber) === setterNorm || normalizePhone(toNumber) === setterNorm) {
      return setter.id;
    }
  }
  return null;
}

export async function findAccountByPhone(fromNumber: string | undefined, toNumber: string | undefined): Promise<number | null> {
  const accounts = await db.select({ id: cleaningAccounts.id, facilityPhone: cleaningAccounts.facilityPhone }).from(cleaningAccounts);
  for (const account of accounts) {
    if (!account.facilityPhone) continue;
    const accNorm = normalizePhone(account.facilityPhone);
    if (!accNorm) continue;
    if (normalizePhone(fromNumber) === accNorm || normalizePhone(toNumber) === accNorm) {
      return account.id;
    }
  }
  return null;
}

export async function findPartnerByPhone(fromNumber: string | undefined, toNumber: string | undefined): Promise<number | null> {
  const allPartners = await db.select({ id: partners.id, phone: partners.phone }).from(partners);
  for (const partner of allPartners) {
    if (!partner.phone) continue;
    const partnerNorm = normalizePhone(partner.phone);
    if (!partnerNorm) continue;
    if (normalizePhone(fromNumber) === partnerNorm || normalizePhone(toNumber) === partnerNorm) {
      return partner.id;
    }
  }
  return null;
}

export async function downloadRecording(userId: number, recordingUrl: string): Promise<Buffer> {
  const accessToken = await getValidToken(userId);
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    const start = Date.now();
    try {
      const response = await fetch(recordingUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const elapsed = Date.now() - start;
      if (!response.ok) {
        if (RETRYABLE_STATUSES.has(response.status) && attempt < MAX_RETRIES) {
          console.warn(`[RC API] GET recording ${response.status} (${elapsed}ms, attempt ${attempt}/${MAX_RETRIES}) - retrying`);
          await sleep(1000 * Math.pow(2, attempt - 1));
          continue;
        }
        throw new Error(`Failed to download recording: ${response.status}`);
      }
      console.log(`[RC API] GET recording ${response.status} (${elapsed}ms)`);
      const arrayBuffer = await response.arrayBuffer();
      return Buffer.from(arrayBuffer);
    } catch (err: any) {
      if (attempt === MAX_RETRIES) throw err;
      console.warn(`[RC API] GET recording attempt ${attempt} failed: ${err.message} - retrying`);
      await sleep(1000 * Math.pow(2, attempt - 1));
    }
  }
  throw new Error(`Failed to download recording after ${MAX_RETRIES} attempts`);
}

async function processCallTranscription(callLogId: number, userId: number, recordingUrl: string): Promise<void> {
  try {
    await db.update(ringcentralCallLogs).set({ aiProcessing: true }).where(eq(ringcentralCallLogs.id, callLogId));

    const audioBuffer = await downloadRecording(userId, recordingUrl);
    const tmpFile = path.join(os.tmpdir(), `rc_recording_${callLogId}.mp3`);
    fs.writeFileSync(tmpFile, audioBuffer);

    const { transcribeAudioFile, summarizeTranscription } = await import("./transcribe");
    const transcription = await transcribeAudioFile(tmpFile);

    let aiNotes = "";
    let aiNextSteps = "";
    if (transcription && transcription.trim().length > 20) {
      const summary = await summarizeTranscription(transcription);
      aiNotes = summary.aiNotes;
      aiNextSteps = summary.aiNextSteps;
    }

    await db.update(ringcentralCallLogs).set({
      transcription,
      aiNotes,
      aiNextSteps,
      aiProcessing: false,
    }).where(eq(ringcentralCallLogs.id, callLogId));

    try { fs.unlinkSync(tmpFile); } catch {}
  } catch (err) {
    console.error(`Transcription failed for call log ${callLogId}:`, err);
    await db.update(ringcentralCallLogs).set({ aiProcessing: false }).where(eq(ringcentralCallLogs.id, callLogId));
  }
}

export async function syncCallLogs(userId: number, daysBack: number = 7): Promise<number> {
  const start = Date.now();
  console.log(`[RC SYNC] syncCallLogs started for user ${userId} (${daysBack} days back)`);

  const dateFrom = new Date();
  dateFrom.setDate(dateFrom.getDate() - daysBack);

  const params = new URLSearchParams({
    dateFrom: dateFrom.toISOString(),
    perPage: "250",
    view: "Detailed",
  });

  let data: any;
  try {
    data = await makeApiCall(
      userId,
      "GET",
      `/account/~/extension/~/call-log?${params.toString()}`
    );
  } catch (err: any) {
    console.error(`[RC SYNC] syncCallLogs API call failed for user ${userId}: ${err.message}`);
    throw err;
  }

  if (!data || !data.records || !Array.isArray(data.records)) {
    console.log(`[RC SYNC] syncCallLogs: no records returned for user ${userId} (${Date.now() - start}ms)`);
    return 0;
  }

  const records = data.records.filter((r: any) => r != null);
  if (records.length === 0) {
    console.log(`[RC SYNC] syncCallLogs: all records were null for user ${userId} (${Date.now() - start}ms)`);
    return 0;
  }

  let allSetters: any[] = [], allAccounts: any[] = [], allPartners: any[] = [];
  try {
    [allSetters, allAccounts, allPartners] = await Promise.all([
      db.select({ id: salesAppointmentMembers.id, phone: salesAppointmentMembers.phone }).from(salesAppointmentMembers),
      db.select({ id: cleaningAccounts.id, facilityPhone: cleaningAccounts.facilityPhone }).from(cleaningAccounts),
      db.select({ id: partners.id, phone: partners.phone }).from(partners),
    ]);
  } catch (dbErr: any) {
    console.error(`[RC SYNC] syncCallLogs: DB lookup failed for user ${userId}: ${dbErr.message}`);
  }

  const setterPhoneMap = new Map<string, number>();
  for (const s of (allSetters || [])) {
    if (!s?.phone) continue;
    const norm = normalizePhone(s.phone);
    if (norm) setterPhoneMap.set(norm, s.id);
  }
  const accountPhoneMap = new Map<string, number>();
  for (const a of (allAccounts || [])) {
    if (!a?.facilityPhone) continue;
    const norm = normalizePhone(a.facilityPhone);
    if (norm) accountPhoneMap.set(norm, a.id);
  }
  const partnerPhoneMap = new Map<string, number>();
  for (const p of (allPartners || [])) {
    if (!p?.phone) continue;
    const norm = normalizePhone(p.phone);
    if (norm) partnerPhoneMap.set(norm, p.id);
  }

  function matchPhone(phoneMap: Map<string, number>, from: string | undefined, to: string | undefined): number | null {
    const fromNorm = normalizePhone(from);
    const toNorm = normalizePhone(to);
    if (fromNorm && phoneMap.has(fromNorm)) return phoneMap.get(fromNorm)!;
    if (toNorm && phoneMap.has(toNorm)) return phoneMap.get(toNorm)!;
    return null;
  }

  let synced = 0;

  for (const record of records) {
    const rcCallId = record.id?.toString();
    if (!rcCallId) continue;

    const existing = await db
      .select()
      .from(ringcentralCallLogs)
      .where(eq(ringcentralCallLogs.rcCallId, rcCallId));

    if (existing.length > 0) continue;

    try {
      const fromNumber = record.from?.phoneNumber || record.from?.name || undefined;
      const toNumber = record.to?.phoneNumber || record.to?.name || undefined;
      const recordingUrl = record.recording?.contentUri || undefined;

      const linkedSetterId = matchPhone(setterPhoneMap, fromNumber, toNumber);
      const linkedAccountId = matchPhone(accountPhoneMap, fromNumber, toNumber);
      const linkedPartnerId = matchPhone(partnerPhoneMap, fromNumber, toNumber);

      const [inserted] = await db.insert(ringcentralCallLogs).values({
        userId,
        rcCallId,
        direction: record.direction || "Unknown",
        callType: record.type || undefined,
        fromNumber,
        toNumber,
        contactName: record.from?.name || record.to?.name || undefined,
        duration: record.duration || 0,
        result: record.result || undefined,
        recordingUrl,
        recordingId: record.recording?.id?.toString() || undefined,
        startTime: record.startTime ? new Date(record.startTime) : undefined,
        linkedSetterId,
        linkedAccountId,
        linkedPartnerId,
      }).returning();

      if (recordingUrl && inserted) {
        processCallTranscription(inserted.id, userId, recordingUrl).catch((e) =>
          console.error(`[RC SYNC] Transcription queue failed for call ${inserted.id}: ${e.message}`)
        );
        notifyRecordingAvailable({
          id: inserted.id,
          direction: inserted.direction,
          fromNumber: inserted.fromNumber,
          toNumber: inserted.toNumber,
          contactName: inserted.contactName,
          duration: inserted.duration,
        }).catch((e) => console.error(`[RC SYNC] Recording notification failed for call ${inserted.id}: ${e.message}`));
      }

      synced++;
    } catch (e: any) {
      console.error(`[RC SYNC] Failed to insert call record ${rcCallId}: ${e.message}`);
    }
  }

  console.log(`[RC SYNC] syncCallLogs completed for user ${userId}: ${synced} new records from ${records.length} total (${Date.now() - start}ms)`);
  return synced;
}

export async function syncSmsMessages(userId: number, daysBack: number = 7): Promise<number> {
  const start = Date.now();
  console.log(`[RC SYNC] syncSmsMessages started for user ${userId} (${daysBack} days back)`);

  const dateFrom = new Date();
  dateFrom.setDate(dateFrom.getDate() - daysBack);

  const params = new URLSearchParams({
    dateFrom: dateFrom.toISOString(),
    messageType: "SMS",
    perPage: "250",
  });

  let data: any;
  try {
    data = await makeApiCall(userId, "GET", `/account/~/extension/~/message-store?${params.toString()}`);
  } catch (err: any) {
    console.error(`[RC SYNC] syncSmsMessages API call failed for user ${userId}: ${err.message}`);
    throw err;
  }

  if (!data || !Array.isArray(data.records)) {
    console.log(`[RC SYNC] syncSmsMessages: no records returned for user ${userId} (${Date.now() - start}ms)`);
    return 0;
  }

  let synced = 0;

  for (const record of data.records) {
    const rcMessageId = record.id?.toString();
    if (!rcMessageId) continue;

    const existing = await db
      .select()
      .from(ringcentralSmsLogs)
      .where(eq(ringcentralSmsLogs.rcMessageId, rcMessageId));

    if (existing.length > 0) continue;

    try {
      const direction = record.direction === "Inbound" ? "Inbound" : "Outbound";
      const fromNumber = record.from?.phoneNumber || record.from?.name || undefined;
      const toNumber = record.to?.[0]?.phoneNumber || record.to?.[0]?.name || undefined;

      await db.insert(ringcentralSmsLogs).values({
        userId,
        rcMessageId,
        direction,
        fromNumber,
        toNumber,
        contactName: record.from?.name || record.to?.[0]?.name || undefined,
        messageText: record.subject || undefined,
        status: record.messageStatus || record.readStatus || "received",
        sentAt: record.creationTime ? new Date(record.creationTime) : undefined,
      });

      synced++;
    } catch (e: any) {
      console.error(`[RC SYNC] Failed to insert SMS record ${rcMessageId}: ${e.message}`);
    }
  }

  console.log(`[RC SYNC] syncSmsMessages completed for user ${userId}: ${synced} new records from ${data.records.length} total (${Date.now() - start}ms)`);
  return synced;
}

export async function syncVoicemails(userId: number, daysBack: number = 7): Promise<number> {
  const start = Date.now();
  console.log(`[RC SYNC] syncVoicemails started for user ${userId} (${daysBack} days back)`);

  const dateFrom = new Date();
  dateFrom.setDate(dateFrom.getDate() - daysBack);

  const params = new URLSearchParams({
    dateFrom: dateFrom.toISOString(),
    messageType: "VoiceMail",
    perPage: "100",
  });

  let data: any;
  try {
    data = await makeApiCall(userId, "GET", `/account/~/extension/~/message-store?${params.toString()}`);
  } catch (err: any) {
    console.error(`[RC SYNC] syncVoicemails API call failed for user ${userId}: ${err.message}`);
    throw err;
  }

  if (!data || !Array.isArray(data.records)) {
    console.log(`[RC SYNC] syncVoicemails: no records returned for user ${userId} (${Date.now() - start}ms)`);
    return 0;
  }

  let synced = 0;

  for (const record of data.records) {
    const rcMessageId = record.id?.toString();
    if (!rcMessageId) continue;

    const existing = await db
      .select()
      .from(ringcentralVoicemails)
      .where(eq(ringcentralVoicemails.rcMessageId, rcMessageId));

    if (existing.length > 0) continue;

    try {
      await db.insert(ringcentralVoicemails).values({
        userId,
        rcMessageId,
        fromNumber: record.from?.phoneNumber || undefined,
        fromName: record.from?.name || undefined,
        toNumber: record.to?.[0]?.phoneNumber || undefined,
        duration: record.vmDuration || record.attachments?.[0]?.vmDuration || 0,
        vmTranscription: record.vmTranscriptionStatus === "Completed"
          ? (record.attachments?.find((a: any) => a.type === "AudioTranscription")?.vmTranscriptionText
            || record.subject
            || undefined)
          : undefined,
        readStatus: record.readStatus || "Unread",
        receivedAt: record.creationTime ? new Date(record.creationTime) : undefined,
      });
      synced++;
    } catch (e: any) {
      console.error(`[RC SYNC] Failed to insert voicemail record ${rcMessageId}: ${e.message}`);
    }
  }

  console.log(`[RC SYNC] syncVoicemails completed for user ${userId}: ${synced} new records from ${data.records.length} total (${Date.now() - start}ms)`);
  return synced;
}

export async function getPhoneNumbers(userId: number): Promise<any[]> {
  const data = await makeApiCall(
    userId,
    "GET",
    "/account/~/extension/~/phone-number"
  );

  if (!data || !data.records) return [];

  return data.records.map((r: any) => ({
    id: r.id,
    phoneNumber: r.phoneNumber,
    usageType: r.usageType,
    type: r.type,
    features: r.features,
  }));
}

export async function getRcConnectionStatus(userId: number): Promise<{ connected: boolean; rcUserId?: string; needsReauth?: boolean }> {
  const [token] = await db
    .select()
    .from(ringcentralTokens)
    .where(eq(ringcentralTokens.userId, userId));

  if (!token) {
    return { connected: false };
  }

  return {
    connected: !token.needsReauth,
    rcUserId: token.rcUserId || undefined,
    needsReauth: token.needsReauth || false,
  };
}

export async function disconnectRc(userId: number): Promise<void> {
  await db.delete(ringcentralTokens).where(eq(ringcentralTokens.userId, userId));
}

export async function proactiveTokenRefresh(): Promise<void> {
  const oneHourFromNow = new Date(Date.now() + 60 * 60 * 1000);
  const tokens = await db.select().from(ringcentralTokens).where(
    and(
      sql`${ringcentralTokens.expiresAt} <= ${oneHourFromNow}`,
      sql`${ringcentralTokens.needsReauth} = false OR ${ringcentralTokens.needsReauth} IS NULL`
    )
  );

  for (const token of tokens) {
    try {
      await refreshToken(token);
      console.log(`[RC TOKEN] Proactively refreshed token for user ${token.userId}`);
    } catch (err: any) {
      console.error(`[RC TOKEN] Proactive refresh failed for user ${token.userId}:`, err.message);
      const n = await storage.createNotification({
        userId: token.userId,
        type: "rc_session_expired",
        title: "RingCentral Session Expired",
        message: "Your RingCentral connection has expired. Please reconnect your account to continue syncing calls and messages.",
        link: "/ringcentral",
      });
      broadcastNotification(token.userId, {
        id: n.id,
        type: n.type,
        title: n.title,
        message: n.message,
        link: n.link || undefined,
      });
    }
  }
}

export async function notifyRecordingAvailable(callLog: {
  id: number;
  direction: string;
  fromNumber: string | null;
  toNumber: string | null;
  contactName: string | null;
  duration: number | null;
}): Promise<void> {
  const adminUsers = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
  const commanders = await db.select({ userId: nigerianTeamMembers.userId }).from(nigerianTeamMembers).where(
    sql`${nigerianTeamMembers.role} IN ('executive', 'commander')`
  );

  const notifyUserIds = new Set<number>();
  for (const u of adminUsers) notifyUserIds.add(u.id);
  for (const c of commanders) {
    if (c.userId) notifyUserIds.add(c.userId);
  }

  const contactDisplay = callLog.contactName || callLog.fromNumber || callLog.toNumber || "Unknown";
  const durationMin = callLog.duration ? Math.round(callLog.duration / 60) : 0;
  const dirLabel = callLog.direction === "Inbound" ? "Inbound" : "Outbound";

  for (const uid of notifyUserIds) {
    try {
      const n = await storage.createNotification({
        userId: uid,
        type: "rc_call_recording",
        title: "New Call Recording",
        message: `${dirLabel} call with ${contactDisplay} (${durationMin}m) - recording available`,
        link: "/ringcentral",
      });
      broadcastNotification(uid, {
        id: n.id,
        type: n.type,
        title: n.title,
        message: n.message,
        link: n.link || undefined,
      });
    } catch {}
  }

  await db.update(ringcentralCallLogs).set({ notificationSent: true }).where(eq(ringcentralCallLogs.id, callLog.id));
}

export async function sendFax(
  userId: number,
  toNumber: string,
  coverPageText: string,
  fileBuffer: Buffer,
  fileName: string
): Promise<any> {
  const accessToken = await getValidToken(userId);
  const url = `${RC_SERVER}/restapi/v1.0/account/~/extension/~/fax`;

  const boundary = `----FormBoundary${Date.now()}`;
  const jsonPart = JSON.stringify({
    to: [{ phoneNumber: toNumber }],
    faxResolution: "High",
    coverPageText,
  });

  const ext = path.extname(fileName).toLowerCase();
  const mimeTypes: Record<string, string> = {
    ".pdf": "application/pdf",
    ".tiff": "image/tiff",
    ".tif": "image/tiff",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
  };
  const contentType = mimeTypes[ext] || "application/octet-stream";

  const parts: Buffer[] = [];
  parts.push(Buffer.from(`--${boundary}\r\nContent-Type: application/json\r\n\r\n${jsonPart}\r\n`));
  parts.push(Buffer.from(`--${boundary}\r\nContent-Type: ${contentType}\r\nContent-Disposition: form-data; name="attachment"; filename="${fileName}"\r\n\r\n`));
  parts.push(fileBuffer);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));

  const body = Buffer.concat(parts);

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": `multipart/mixed; boundary=${boundary}`,
    },
    body,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Fax send failed: ${response.status} ${errorText}`);
  }

  const result = await response.json();

  if (result && result.id) {
    try {
      await db.insert(ringcentralFaxLogs).values({
        userId,
        rcMessageId: result.id.toString(),
        direction: "Outbound",
        toNumber,
        coverPageText,
        pageCount: result.pgCnt || result.attachments?.length || 0,
        status: result.messageStatus || "Queued",
        sentAt: new Date(),
      });
    } catch {}
  }

  return result;
}

export async function syncFaxLogs(userId: number, daysBack: number = 7): Promise<number> {
  const start = Date.now();
  console.log(`[RC SYNC] syncFaxLogs started for user ${userId} (${daysBack} days back)`);

  const dateFrom = new Date();
  dateFrom.setDate(dateFrom.getDate() - daysBack);

  const params = new URLSearchParams({
    dateFrom: dateFrom.toISOString(),
    messageType: "Fax",
    perPage: "100",
  });

  let data: any;
  try {
    data = await makeApiCall(userId, "GET", `/account/~/extension/~/message-store?${params.toString()}`);
  } catch (err: any) {
    console.error(`[RC SYNC] syncFaxLogs API call failed for user ${userId}: ${err.message}`);
    throw err;
  }

  if (!data || !Array.isArray(data.records)) {
    console.log(`[RC SYNC] syncFaxLogs: no records returned for user ${userId} (${Date.now() - start}ms)`);
    return 0;
  }

  let synced = 0;

  for (const record of data.records) {
    const rcMessageId = record.id?.toString();
    if (!rcMessageId) continue;

    const existing = await db
      .select()
      .from(ringcentralFaxLogs)
      .where(eq(ringcentralFaxLogs.rcMessageId, rcMessageId));

    if (existing.length > 0) continue;

    try {
      const direction = record.direction === "Inbound" ? "Inbound" : "Outbound";
      await db.insert(ringcentralFaxLogs).values({
        userId,
        rcMessageId,
        direction,
        fromNumber: record.from?.phoneNumber || undefined,
        toNumber: record.to?.[0]?.phoneNumber || undefined,
        contactName: record.from?.name || record.to?.[0]?.name || undefined,
        pageCount: record.pgCnt || 0,
        coverPageText: record.coverPageText || undefined,
        status: record.messageStatus || record.faxResolution || "Unknown",
        resolution: record.faxResolution || undefined,
        sentAt: record.creationTime ? new Date(record.creationTime) : undefined,
      });
      synced++;
    } catch (e: any) {
      console.error(`[RC SYNC] Failed to insert fax record ${rcMessageId}: ${e.message}`);
    }
  }

  console.log(`[RC SYNC] syncFaxLogs completed for user ${userId}: ${synced} new records from ${data.records.length} total (${Date.now() - start}ms)`);
  return synced;
}

export async function verifyRecordingStatus(userId: number, rcCallId: string): Promise<{
  hasRecording: boolean;
  recordingUrl?: string;
  recordingStatus?: string;
  reason?: string;
  callResult?: string;
  duration?: number;
}> {
  try {
    const data = await makeApiCall(userId, "GET", `/account/~/extension/~/call-log/${rcCallId}?view=Detailed`);
    if (!data) return { hasRecording: false, reason: "Call log not found in RingCentral" };

    const duration = data.duration || 0;
    const result = data.result || "Unknown";
    const recording = data.recording;

    if (recording && recording.contentUri) {
      return {
        hasRecording: true,
        recordingUrl: recording.contentUri,
        recordingStatus: recording.type || "Automatic",
        callResult: result,
        duration,
      };
    }

    let reason = "No recording available";
    if (duration < 1) reason = "Call was too short to record (< 1 second)";
    else if (result === "Missed") reason = "Call was missed — no recording generated";
    else if (result === "Busy") reason = "Call was busy — no recording generated";
    else if (result === "No Answer") reason = "Call was not answered — no recording generated";
    else if (result === "Rejected") reason = "Call was rejected — no recording generated";
    else if (result === "Voicemail") reason = "Call went to voicemail — check voicemail recordings instead";
    else if (duration > 0 && !recording) reason = "Call was answered but automatic recording may not be enabled on this extension";

    return { hasRecording: false, reason, callResult: result, duration };
  } catch (err: any) {
    return { hasRecording: false, reason: `Error checking recording: ${err.message}` };
  }
}

const REQUIRED_SCOPES = ["RingOut", "ReadCallLog", "SMS", "ReadMessages", "ReadAccounts", "CallControl", "ReadCallRecording"];

export async function validateScopes(userId: number): Promise<{
  valid: boolean;
  granted: string[];
  missing: string[];
  extensionName?: string;
  extensionType?: string;
}> {
  try {
    const data = await makeApiCall(userId, "GET", "/account/~/extension/~");
    const serviceFeatures = data?.serviceFeatures || [];

    const featureMap = new Map<string, boolean>();
    for (const f of serviceFeatures) {
      featureMap.set(f.featureName, f.enabled);
    }

    const granted: string[] = [];
    const missing: string[] = [];

    const scopeToFeature: Record<string, string> = {
      RingOut: "RingOut",
      ReadCallLog: "CallLog",
      SMS: "SMS",
      ReadMessages: "SMS",
      ReadAccounts: "AccountAdministration",
      CallControl: "RingOut",
      ReadCallRecording: "CallRecording",
    };

    for (const scope of REQUIRED_SCOPES) {
      const feature = scopeToFeature[scope];
      if (feature && featureMap.has(feature)) {
        if (featureMap.get(feature)) granted.push(scope);
        else missing.push(scope);
      } else {
        granted.push(scope);
      }
    }

    return {
      valid: missing.length === 0,
      granted,
      missing,
      extensionName: data?.name || undefined,
      extensionType: data?.type || undefined,
    };
  } catch (err: any) {
    return { valid: false, granted: [], missing: REQUIRED_SCOPES };
  }
}

export async function createWebhookSubscription(userId: number, webhookUrl: string): Promise<any> {
  const eventFilters = [
    "/restapi/v1.0/account/~/extension/~/telephony/sessions",
    "/restapi/v1.0/account/~/extension/~/message-store",
  ];

  console.log(`[RC WEBHOOK] Creating subscription for user ${userId} -> ${webhookUrl}`);

  const result = await makeApiCall(userId, "POST", "/subscription", {
    eventFilters,
    deliveryMode: {
      transportType: "WebHook",
      address: webhookUrl,
    },
    expiresIn: 86400 * 365,
  });

  console.log(`[RC WEBHOOK] Subscription created: ${result?.id}`);
  return result;
}

export async function getWebhookSubscriptions(userId: number): Promise<any[]> {
  try {
    const data = await makeApiCall(userId, "GET", "/subscription");
    if (!data?.records) return [];
    return data.records.filter((s: any) =>
      s.deliveryMode?.transportType === "WebHook"
    );
  } catch {
    return [];
  }
}

export async function deleteWebhookSubscription(userId: number, subscriptionId: string): Promise<void> {
  try {
    await makeApiCall(userId, "DELETE", `/subscription/${subscriptionId}`);
    console.log(`[RC WEBHOOK] Deleted subscription ${subscriptionId}`);
  } catch (err: any) {
    console.error(`[RC WEBHOOK] Failed to delete subscription ${subscriptionId}: ${err.message}`);
  }
}

export async function checkWebhookHealth(userId: number, expectedWebhookUrl: string): Promise<{
  healthy: boolean;
  activeCount: number;
  expiringSoon: boolean;
  details: string;
}> {
  try {
    const subs = await getWebhookSubscriptions(userId);
    const matching = subs.filter((s: any) => s.deliveryMode?.address === expectedWebhookUrl);
    const active = matching.filter((s: any) => s.status === "Active");
    const expiringSoon = active.some((s: any) => {
      if (!s.expirationTime) return false;
      const exp = new Date(s.expirationTime).getTime();
      return exp - Date.now() < 24 * 60 * 60 * 1000;
    });

    if (active.length === 0) {
      return { healthy: false, activeCount: 0, expiringSoon: false, details: "No active webhook subscriptions found" };
    }
    if (expiringSoon) {
      return { healthy: true, activeCount: active.length, expiringSoon: true, details: "Webhook active but expiring within 24 hours" };
    }
    return { healthy: true, activeCount: active.length, expiringSoon: false, details: "Webhook healthy" };
  } catch (err: any) {
    return { healthy: false, activeCount: 0, expiringSoon: false, details: `Failed to check webhooks: ${err.message}` };
  }
}

export async function getHealthStatus(userId: number): Promise<{
  connection: { connected: boolean; needsReauth: boolean; rcUserId?: string };
  token: { valid: boolean; expiresIn?: number };
  permissions: { valid: boolean; missing: string[] };
  diagnostics: string[];
}> {
  const diagnostics: string[] = [];

  const connection = await getRcConnectionStatus(userId);
  if (!connection.connected) {
    diagnostics.push("RingCentral is not connected");
    return {
      connection: { connected: false, needsReauth: connection.needsReauth || false },
      token: { valid: false },
      permissions: { valid: false, missing: [] },
      diagnostics,
    };
  }
  if (connection.needsReauth) {
    diagnostics.push("RingCentral session expired — reconnection required");
  }

  let tokenValid = false;
  let expiresIn: number | undefined;
  try {
    const [token] = await db.select().from(ringcentralTokens).where(eq(ringcentralTokens.userId, userId));
    if (token) {
      expiresIn = Math.max(0, Math.round((token.expiresAt.getTime() - Date.now()) / 1000));
      tokenValid = expiresIn > 60 && !token.needsReauth;
      if (expiresIn < 300) diagnostics.push(`Token expiring soon (${expiresIn}s remaining)`);
    }
  } catch {
    diagnostics.push("Could not check token status");
  }

  let permissionsValid = false;
  let missingPerms: string[] = [];
  try {
    const perms = await validateScopes(userId);
    permissionsValid = perms.valid;
    missingPerms = perms.missing;
    if (perms.missing.length > 0) {
      diagnostics.push(`Missing permissions: ${perms.missing.join(", ")}`);
    }
  } catch {
    diagnostics.push("Could not validate permissions");
  }

  if (diagnostics.length === 0) diagnostics.push("All systems operational");

  return {
    connection: { connected: connection.connected, needsReauth: connection.needsReauth || false, rcUserId: connection.rcUserId },
    token: { valid: tokenValid, expiresIn },
    permissions: { valid: permissionsValid, missing: missingPerms },
    diagnostics,
  };
}
