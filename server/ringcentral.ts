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
const RC_REDIRECT_URI = process.env.RINGCENTRAL_REDIRECT_URI || "";

function getBasicAuth(): string {
  return Buffer.from(`${RC_CLIENT_ID}:${RC_CLIENT_SECRET}`).toString("base64");
}

export function getAuthUrl(userId: number): string {
  const state = JSON.stringify({ userId });
  const params = new URLSearchParams({
    response_type: "code",
    client_id: RC_CLIENT_ID,
    redirect_uri: RC_REDIRECT_URI,
    state,
    scope: "RingOut ReadCallLog SMS ReadMessages ReadAccounts CallControl ReadCallRecording Fax",
  });
  return `${RC_SERVER}/restapi/oauth/authorize?${params.toString()}`;
}

export async function handleCallback(code: string, state: string): Promise<RingcentralToken> {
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
      redirect_uri: RC_REDIRECT_URI,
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
  const tokens = await db.select({ userId: ringcentralTokens.userId }).from(ringcentralTokens);
  return tokens.map(t => t.userId);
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

export async function makeApiCall(
  userId: number,
  method: string,
  endpoint: string,
  body?: any
): Promise<any> {
  const accessToken = await getValidToken(userId);
  const url = `${RC_SERVER}/restapi/v1.0${endpoint}`;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  };

  const options: RequestInit = { method, headers };
  if (body && (method === "POST" || method === "PUT" || method === "PATCH")) {
    options.body = JSON.stringify(body);
  }

  const response = await fetch(url, options);

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`RingCentral API error: ${response.status} ${errorText}`);
  }

  if (response.status === 204) return null;

  return response.json();
}

export async function makeCall(
  userId: number,
  fromNumber: string,
  toNumber: string
): Promise<any> {
  return makeApiCall(userId, "POST", "/account/~/extension/~/ring-out", {
    from: { phoneNumber: fromNumber },
    to: { phoneNumber: toNumber },
    playPrompt: true,
    record: true,
  });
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
    } catch (e) {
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
  const response = await fetch(recordingUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    throw new Error(`Failed to download recording: ${response.status}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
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
  const dateFrom = new Date();
  dateFrom.setDate(dateFrom.getDate() - daysBack);

  const params = new URLSearchParams({
    dateFrom: dateFrom.toISOString(),
    perPage: "250",
    view: "Detailed",
  });

  const data = await makeApiCall(
    userId,
    "GET",
    `/account/~/extension/~/call-log?${params.toString()}`
  );

  if (!data || !data.records) return 0;

  const [allSetters, allAccounts, allPartners] = await Promise.all([
    db.select({ id: salesAppointmentMembers.id, phone: salesAppointmentMembers.phone }).from(salesAppointmentMembers),
    db.select({ id: cleaningAccounts.id, facilityPhone: cleaningAccounts.facilityPhone }).from(cleaningAccounts),
    db.select({ id: partners.id, phone: partners.phone }).from(partners),
  ]);

  const setterPhoneMap = new Map<string, number>();
  for (const s of allSetters) {
    const norm = normalizePhone(s.phone);
    if (norm) setterPhoneMap.set(norm, s.id);
  }
  const accountPhoneMap = new Map<string, number>();
  for (const a of allAccounts) {
    const norm = normalizePhone(a.facilityPhone);
    if (norm) accountPhoneMap.set(norm, a.id);
  }
  const partnerPhoneMap = new Map<string, number>();
  for (const p of allPartners) {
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

  for (const record of data.records) {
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
        processCallTranscription(inserted.id, userId, recordingUrl).catch(() => {});
        notifyRecordingAvailable({
          id: inserted.id,
          direction: inserted.direction,
          fromNumber: inserted.fromNumber,
          toNumber: inserted.toNumber,
          contactName: inserted.contactName,
          duration: inserted.duration,
        }).catch(() => {});
      }

      synced++;
    } catch (e) {
    }
  }

  return synced;
}

export async function syncSmsMessages(userId: number, daysBack: number = 7): Promise<number> {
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
  } catch {
    return 0;
  }

  if (!data || !data.records) return 0;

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
    } catch {}
  }

  return synced;
}

export async function syncVoicemails(userId: number, daysBack: number = 7): Promise<number> {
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
  } catch {
    return 0;
  }

  if (!data || !data.records) return 0;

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
    } catch {}
  }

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
  } catch {
    return 0;
  }

  if (!data || !data.records) return 0;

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
    } catch {}
  }

  return synced;
}
