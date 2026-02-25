import { db } from "./db";
import { eq } from "drizzle-orm";
import {
  ringcentralTokens,
  ringcentralCallLogs,
  ringcentralSmsLogs,
  salesAppointmentMembers,
  type RingcentralToken,
} from "@shared/schema";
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
    throw new Error(`RingCentral token refresh failed: ${response.status} ${errorText}`);
  }

  const data = await response.json();
  const expiresAt = new Date(Date.now() + data.expires_in * 1000);

  const [updated] = await db
    .update(ringcentralTokens)
    .set({
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt,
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

      const linkedSetterId = await findSetterByPhone(fromNumber, toNumber);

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
      }).returning();

      if (recordingUrl && inserted) {
        processCallTranscription(inserted.id, userId, recordingUrl).catch(() => {});
      }

      synced++;
    } catch (e) {
    }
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

export async function getRcConnectionStatus(userId: number): Promise<{ connected: boolean; rcUserId?: string }> {
  const [token] = await db
    .select()
    .from(ringcentralTokens)
    .where(eq(ringcentralTokens.userId, userId));

  if (!token) {
    return { connected: false };
  }

  return { connected: true, rcUserId: token.rcUserId || undefined };
}

export async function disconnectRc(userId: number): Promise<void> {
  await db.delete(ringcentralTokens).where(eq(ringcentralTokens.userId, userId));
}
