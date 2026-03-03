import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { storage } from "./storage";
import bcrypt from "bcryptjs";
import multer from "multer";
import Papa from "papaparse";
import { screenRow, checkDuplicates } from "./rules-engine";
import { STATE_ABBREVIATIONS, STATE_NAME_TO_ABBR } from "./us-geo-data";
import { DEFAULT_LEAD_COLUMNS, insertCleaningAccountSchema, insertPartnerSchema, insertComplaintSchema, insertSalesAppointmentMemberSchema, insertSalesAppointmentDailyStatsSchema, insertWalkthroughSchema, insertSalespersonProfileSchema, insertSowAreaSchema, insertSowTaskSchema, ringcentralCallLogs, ringcentralVoicemails, mirobrainUsageLogs, mirobrainKnowledge, isValidPosition, getPositionsForRegion } from "@shared/schema";
import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import { activityLoggerMiddleware, logLogout } from "./activity-logger";
import { transcribeAudioFile, summarizeTranscription } from "./transcribe";
import { openai } from "./replit_integrations/audio/client";
import { body, validationResult } from "express-validator";
import { createStripeCustomer, attachPaymentMethod, getPaymentMethods, removePaymentMethod, chargeAccount, getNextBillingDate, createSetupIntent } from "./billing";
import { billingSchedules, billingHistory } from "@shared/schema";
import { addSSEClient, broadcastTyping, broadcastNewMessage, broadcastMessageRead, broadcastNotification, broadcastUnreadCount, broadcastRcUpdate, broadcastCallState, broadcastRcStatusChange } from "./sse";
import * as rcModule from "./ringcentral";
import * as videoStorage from "./videoStorage";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });
const chunkUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const dir = path.join(process.cwd(), "uploads", "chunks");
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (req, file, cb) => {
      cb(null, `chunk_${Date.now()}_${Math.random().toString(36).slice(2)}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
});

interface ChunkedUploadSession {
  userId: number;
  accountId: number;
  partnerId: number | null;
  assignedUserId: number | null;
  notes: string | null;
  fileName: string;
  fileSize: number;
  totalChunks: number;
  receivedChunks: Map<number, string>;
  createdAt: number;
}
const chunkedUploads = new Map<string, ChunkedUploadSession>();

interface HrChunkedUploadSession {
  userId: number;
  candidateName: string;
  candidateAge: string;
  candidateGender: string;
  candidateCountry: string;
  candidateCity: string;
  candidateState: string;
  candidatePhone: string;
  candidateEmail: string;
  position: string;
  notes: string;
  fileName: string;
  fileSize: number;
  totalChunks: number;
  receivedChunks: Map<number, string>;
  createdAt: number;
}
const hrChunkedUploads = new Map<string, HrChunkedUploadSession>();

setInterval(() => {
  const oneHourAgo = Date.now() - 3600000;
  for (const [id, session] of chunkedUploads) {
    if (session.createdAt < oneHourAgo) {
      for (const chunkPath of session.receivedChunks.values()) {
        try { fs.unlinkSync(chunkPath); } catch {}
      }
      chunkedUploads.delete(id);
    }
  }
  for (const [id, session] of hrChunkedUploads) {
    if (session.createdAt < oneHourAgo) {
      for (const chunkPath of session.receivedChunks.values()) {
        try { fs.unlinkSync(chunkPath); } catch {}
      }
      hrChunkedUploads.delete(id);
    }
  }
}, 600000);

const largeVideoUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const dir = path.join(process.cwd(), "uploads", "walkthroughs");
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (req, file, cb) => {
      const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
      cb(null, `temp_upload_${Date.now()}_${safe}`);
    },
  }),
  limits: { fileSize: 1024 * 1024 * 1024 },
});

const hrVideoUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const dir = path.join(process.cwd(), "uploads", "hr-interviews");
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (req, file, cb) => {
      const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
      cb(null, `hr_${Date.now()}_${safe}`);
    },
  }),
  limits: { fileSize: 1024 * 1024 * 1024 },
});

function getDistanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function calculateDrivingDistanceMiles(origin: string, destination: string): Promise<number | null> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) return null;
  try {
    const url = `https://maps.googleapis.com/maps/api/distancematrix/json?origins=${encodeURIComponent(origin)}&destinations=${encodeURIComponent(destination)}&units=imperial&key=${apiKey}`;
    const response = await fetch(url);
    const data = await response.json();
    if (data.status === "OK" && data.rows?.[0]?.elements?.[0]?.status === "OK") {
      const distanceMeters = data.rows[0].elements[0].distance.value;
      return distanceMeters / 1609.344;
    }
    return null;
  } catch (err) {
    console.error("Distance Matrix API error:", err);
    return null;
  }
}

async function autoCalculateMileage(salespersonUserId: number, facilityAddress?: string | null, facilityCity?: string | null, facilityState?: string | null, facilityZip?: string | null): Promise<{ distanceMiles: number; mileagePay: number } | null> {
  const destinationParts = [facilityAddress, facilityCity, facilityState, facilityZip].filter(Boolean);
  if (destinationParts.length === 0) return null;
  const destination = destinationParts.join(", ");

  const profile = await storage.getSalespersonProfile(salespersonUserId);
  if (!profile?.homeAddress) return null;

  const distanceMiles = await calculateDrivingDistanceMiles(profile.homeAddress, destination);
  if (distanceMiles === null) return null;

  const payRate = profile.payRatePerMile ?? 1.5;
  const mileagePay = Math.round(distanceMiles * payRate * 100) / 100;
  return { distanceMiles: Math.round(distanceMiles * 10) / 10, mileagePay };
}

declare module "express-session" {
  interface SessionData {
    userId: number;
  }
}

async function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Unauthorized" });
  }
  const user = await storage.getUser(req.session.userId);
  if (user?.firedAt) {
    req.session.destroy(() => {});
    return res.status(403).json({ message: "Your account has been terminated." });
  }
  next();
}

async function requireRcAccess(req: Request, res: Response, next: NextFunction) {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Unauthorized" });
  }
  const user = await storage.getUser(req.session.userId);
  if (!user) return res.status(401).json({ message: "User not found" });
  if (user.firedAt) {
    req.session.destroy(() => {});
    return res.status(403).json({ message: "Your account has been terminated." });
  }
  if (user.role === "admin" || user.position === "Appointment Setter" || user.isAppointmentSetterLeader) {
    return next();
  }
  return res.status(403).json({ message: "RingCentral access is restricted to Appointment Setters, Appointment Setter Leaders, and Admins." });
}

async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Unauthorized" });
  }
  const user = await storage.getUser(req.session.userId);
  if (!user || user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }
  next();
}

async function requireAdminOrPartnerManager(req: Request, res: Response, next: NextFunction) {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Unauthorized" });
  }
  const user = await storage.getUser(req.session.userId);
  if (user?.role === "admin") return next();
  const hasAccess = await checkVirtualSectionAccess(req.session.userId, "ADMIN", "manage_partners", "EDIT");
  if (hasAccess) return next();
  return res.status(403).json({ message: "Access denied" });
}

async function checkTableAccess(userId: number, tableId: number, requiredLevel: "VIEW" | "EDIT"): Promise<boolean> {
  const user = await storage.getUser(userId);
  if (!user) return false;
  if (user.role === "admin") return true;

  const table = await storage.getTable(tableId);
  if (!table) return false;

  const tablePerm = await storage.getPermission(userId, undefined, tableId);
  if (tablePerm) {
    if (requiredLevel === "VIEW") return tablePerm.accessLevel === "VIEW" || tablePerm.accessLevel === "EDIT";
    return tablePerm.accessLevel === "EDIT";
  }

  const sectionPerm = await storage.getPermission(userId, table.sectionId);
  if (sectionPerm) {
    if (requiredLevel === "VIEW") return sectionPerm.accessLevel === "VIEW" || sectionPerm.accessLevel === "EDIT";
    return sectionPerm.accessLevel === "EDIT";
  }

  const userPerms = await storage.getPermissionsByUser(userId);
  const tableAny = table as any;
  const sheetCategory = tableAny.sheetCategory as string | null;
  const relevantSubsections: string[] = [];
  if (sheetCategory === "STATE_SHEET") relevantSubsections.push("state_sheets");
  else if (sheetCategory === "BUSINESS_SHEET") relevantSubsections.push("business_sheets");
  if (relevantSubsections.length === 0) {
    relevantSubsections.push("state_sheets", "business_sheets");
  }
  const subsectionPerm = userPerms.find(p =>
    p.sectionId === table.sectionId &&
    p.subsection &&
    relevantSubsections.includes(p.subsection) &&
    p.accessLevel !== "NONE"
  );
  if (subsectionPerm) {
    if (requiredLevel === "VIEW") return subsectionPerm.accessLevel === "VIEW" || subsectionPerm.accessLevel === "EDIT";
    return subsectionPerm.accessLevel === "EDIT";
  }

  return false;
}

async function checkSectionAccess(userId: number, sectionId: number): Promise<boolean> {
  const user = await storage.getUser(userId);
  if (!user) return false;
  if (user.role === "admin") return true;

  const sectionPerm = await storage.getPermission(userId, sectionId);
  if (sectionPerm && sectionPerm.accessLevel !== "NONE") return true;

  const userPerms = await storage.getPermissionsByUser(userId);
  const hasSubsectionAccess = userPerms.some(p => p.sectionId === sectionId && p.subsection && p.accessLevel !== "NONE");
  if (hasSubsectionAccess) return true;

  const sectionTables = await storage.getTablesBySection(sectionId);
  for (const t of sectionTables) {
    const tablePerm = await storage.getPermission(userId, undefined, t.id);
    if (tablePerm && tablePerm.accessLevel !== "NONE") return true;
  }

  return false;
}

async function checkSubsectionAccess(userId: number, sectionType: string, subsectionKey: string, requiredLevel: "VIEW" | "EDIT"): Promise<boolean> {
  const user = await storage.getUser(userId);
  if (!user) return false;
  if (user.role === "admin") return true;

  const allSections = await storage.getSections();
  const section = allSections.find(s => s.sectionType === sectionType);
  if (!section) return false;

  const subPerm = await storage.getPermission(userId, section.id, undefined, subsectionKey);
  if (subPerm) {
    if (subPerm.accessLevel === "NONE") return false;
    if (requiredLevel === "VIEW") return subPerm.accessLevel === "VIEW" || subPerm.accessLevel === "EDIT";
    return subPerm.accessLevel === "EDIT";
  }
  return false;
}

async function checkVirtualSectionAccess(userId: number, virtualType: string, subsectionKey: string | null, requiredLevel: "VIEW" | "EDIT"): Promise<boolean> {
  const user = await storage.getUser(userId);
  if (!user) return false;
  if (user.role === "admin") return true;

  const userPerms = await storage.getPermissionsByUser(userId);
  const prefix = virtualType.toLowerCase();

  if (subsectionKey) {
    const subPerm = userPerms.find(p => !p.sectionId && !p.tableId && p.subsection === `${prefix}_${subsectionKey}`);
    if (subPerm) {
      if (subPerm.accessLevel === "NONE") return false;
      if (requiredLevel === "VIEW") return subPerm.accessLevel === "VIEW" || subPerm.accessLevel === "EDIT";
      return subPerm.accessLevel === "EDIT";
    }
    return false;
  }

  const allSubPerms = userPerms.filter(p => !p.sectionId && !p.tableId && p.subsection?.startsWith(`${prefix}_`) && p.subsection !== `${prefix}_section`);
  if (allSubPerms.some(p => p.accessLevel !== "NONE")) {
    if (requiredLevel === "VIEW") return true;
    return allSubPerms.some(p => p.accessLevel === "EDIT");
  }

  return false;
}

function requireVirtualAccess(virtualType: string, subsectionKey: string | null, requiredLevel: "VIEW" | "EDIT") {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    const hasAccess = await checkVirtualSectionAccess(req.session.userId, virtualType, subsectionKey, requiredLevel);
    if (!hasAccess) {
      return res.status(403).json({ message: "Access denied" });
    }
    next();
  };
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  const PgStore = connectPgSimple(session);
  app.use(
    session({
      store: new PgStore({
        pool,
        createTableIfMissing: true,
      }),
      secret: process.env.SESSION_SECRET || "mirodata-secret-key",
      resave: false,
      saveUninitialized: false,
      cookie: {
        secure: false,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      },
    })
  );

  app.use(activityLoggerMiddleware);

  // One-time migration: convert old section-level permissions to individual subsection permissions
  try {
    const { SUBSECTIONS } = await import("@shared/schema");

    // Migrate regular section-level permissions (subsection IS NULL, table_id IS NULL, section_id IS NOT NULL)
    const sectionLevelPerms = await db.execute(sql`
      SELECT p.id, p.user_id, p.section_id, p.access_level, s.section_type
      FROM permissions p
      JOIN sections s ON s.id = p.section_id
      WHERE p.subsection IS NULL AND p.table_id IS NULL AND p.section_id IS NOT NULL
    `);
    for (const perm of sectionLevelPerms.rows as any[]) {
      const subs = SUBSECTIONS[perm.section_type] || [];
      for (const sub of subs) {
        const existing = await db.execute(sql`
          SELECT id FROM permissions WHERE user_id = ${perm.user_id} AND section_id = ${perm.section_id} AND subsection = ${sub.key}
        `);
        if (existing.rows.length === 0) {
          await db.execute(sql`
            INSERT INTO permissions (user_id, section_id, subsection, access_level) VALUES (${perm.user_id}, ${perm.section_id}, ${sub.key}, ${perm.access_level})
          `);
        }
      }
      await db.execute(sql`DELETE FROM permissions WHERE id = ${perm.id}`);
    }

    // Migrate virtual section-level permissions (*_section entries)
    const virtualSectionPerms = await db.execute(sql`
      SELECT id, user_id, subsection, access_level FROM permissions
      WHERE section_id IS NULL AND table_id IS NULL AND subsection LIKE '%\_section'
    `);
    for (const perm of virtualSectionPerms.rows as any[]) {
      const prefix = perm.subsection.replace("_section", "");
      const virtualType = prefix.toUpperCase();
      const subs = SUBSECTIONS[virtualType] || [];
      for (const sub of subs) {
        const subKey = `${prefix}_${sub.key}`;
        const existing = await db.execute(sql`
          SELECT id FROM permissions WHERE user_id = ${perm.user_id} AND section_id IS NULL AND table_id IS NULL AND subsection = ${subKey}
        `);
        if (existing.rows.length === 0) {
          await db.execute(sql`
            INSERT INTO permissions (user_id, subsection, access_level) VALUES (${perm.user_id}, ${subKey}, ${perm.access_level})
          `);
        }
      }
      await db.execute(sql`DELETE FROM permissions WHERE id = ${perm.id}`);
    }

    if ((sectionLevelPerms.rows as any[]).length > 0 || (virtualSectionPerms.rows as any[]).length > 0) {
      console.log(`[migration] Expanded ${sectionLevelPerms.rows.length} section-level + ${virtualSectionPerms.rows.length} virtual section-level permissions to individual subsections`);
    }
  } catch (err: any) {
    console.error("[migration] Permission migration error:", err.message);
  }

  app.post("/api/auth/login",
    body("username").trim().notEmpty().withMessage("Username is required"),
    body("password").notEmpty().withMessage("Password is required"),
    async (req: Request, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ message: errors.array()[0].msg });
      }
      const { username, password } = req.body;
      const user = await storage.getUserByUsername(username.trim());
      if (!user) {
        return res.status(401).json({ message: "Invalid credentials" });
      }
      const valid = await bcrypt.compare(password, user.password);
      if (!valid) {
        return res.status(401).json({ message: "Invalid credentials" });
      }
      if (user.firedAt) {
        return res.status(403).json({ message: "Your account has been terminated. Contact an administrator." });
      }
      req.session.userId = user.id;
      res.json({ id: user.id, username: user.username, name: user.name, role: user.role });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  const otpVerifyAttempts = new Map<string, { count: number; resetAt: number }>();

  app.post("/api/auth/send-otp",
    body("phoneNumber").trim().notEmpty().withMessage("Phone number is required"),
    async (req: Request, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ message: errors.array()[0].msg });
      }
      let { phoneNumber } = req.body;
      phoneNumber = phoneNumber.trim().replace(/[\s\-\(\)]/g, "");
      if (!phoneNumber.startsWith("+1")) {
        phoneNumber = "+1" + phoneNumber.replace(/^\+/, "");
      }
      const digitsAfterCountryCode = phoneNumber.slice(2);
      if (!/^\d{10}$/.test(digitsAfterCountryCode)) {
        return res.status(400).json({ message: "Invalid US phone number. Must be 10 digits after country code." });
      }
      const recentCount = await storage.countRecentOtps(phoneNumber, 60);
      if (recentCount >= 3) {
        return res.status(429).json({ message: "Too many OTP requests. Please try again later." });
      }
      const apiKey = process.env.FRAUDLABS_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ message: "SMS verification service not configured" });
      }
      const params = new URLSearchParams({
        key: apiKey,
        tel: phoneNumber,
        mesg: "Your MIRODATA verification code is <otp>. It expires in 5 minutes.",
        country_code: "US",
        format: "json",
      });
      const response = await fetch(`https://api.fraudlabspro.com/v2/verification/send?${params.toString()}`);
      const data = await response.json() as any;
      if (data.error) {
        console.error("FraudLabsPro send error:", data);
        return res.status(400).json({ message: data.error.error_message || "Failed to send verification code" });
      }
      if (!data.tran_id) {
        console.error("FraudLabsPro unexpected response:", data);
        return res.status(500).json({ message: "Failed to send verification code" });
      }
      await storage.invalidatePreviousOtps(phoneNumber);
      await storage.createOtpVerification({
        phoneNumber,
        transactionId: data.tran_id,
      });
      res.json({ success: true });
    } catch (err: any) {
      console.error("Send OTP error:", err);
      res.status(500).json({ message: "Failed to send verification code" });
    }
  });

  app.post("/api/auth/verify-otp",
    body("phoneNumber").trim().notEmpty().withMessage("Phone number is required"),
    body("code").trim().notEmpty().withMessage("Verification code is required"),
    async (req: Request, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ message: errors.array()[0].msg });
      }
      let { phoneNumber, code } = req.body;
      phoneNumber = phoneNumber.trim().replace(/[\s\-\(\)]/g, "");
      if (!phoneNumber.startsWith("+1")) {
        phoneNumber = "+1" + phoneNumber.replace(/^\+/, "");
      }
      const now = Date.now();
      const attempts = otpVerifyAttempts.get(phoneNumber);
      if (attempts && now < attempts.resetAt && attempts.count >= 5) {
        return res.status(429).json({ message: "Too many verification attempts. Please request a new code." });
      }
      if (!attempts || now >= attempts.resetAt) {
        otpVerifyAttempts.set(phoneNumber, { count: 1, resetAt: now + 10 * 60 * 1000 });
      } else {
        attempts.count++;
      }
      const otp = await storage.getLatestOtp(phoneNumber);
      if (!otp) {
        return res.status(400).json({ message: "No verification code found. Please request a new one." });
      }
      const otpAge = Date.now() - new Date(otp.createdAt).getTime();
      if (otpAge > 5 * 60 * 1000) {
        return res.status(400).json({ message: "Verification code has expired. Please request a new one." });
      }
      const apiKey = process.env.FRAUDLABS_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ message: "SMS verification service not configured" });
      }
      const params = new URLSearchParams({
        key: apiKey,
        tran_id: otp.transactionId,
        otp: code.trim(),
        format: "json",
      });
      const response = await fetch(`https://api.fraudlabspro.com/v2/verification/result?${params.toString()}`);
      const data = await response.json() as any;
      if (data.error) {
        console.error("FraudLabsPro verify error:", data);
        return res.status(400).json({ message: data.error.error_message || "Verification failed" });
      }
      if (data.result !== "Y") {
        return res.status(400).json({ message: "Invalid verification code" });
      }
      await storage.markOtpVerified(otp.id);
      otpVerifyAttempts.delete(phoneNumber);
      let user = await storage.getUserByPhone(phoneNumber);
      if (!user) {
        const digits = phoneNumber.replace(/\D/g, "");
        const username = `user_${digits}`;
        const randomPw = randomUUID();
        const existingUsername = await storage.getUserByUsername(username);
        const finalUsername = existingUsername ? `user_${digits}_${Date.now()}` : username;
        user = await storage.createUser({
          username: finalUsername,
          password: randomPw,
          name: `Phone User ${phoneNumber.slice(-4)}`,
          role: "team_member",
          phoneNumber,
        });
      }
      if (user.firedAt) {
        return res.status(403).json({ message: "Your account has been terminated. Contact an administrator." });
      }
      req.session.userId = user.id;
      res.json({ id: user.id, username: user.username, name: user.name, role: user.role });
    } catch (err: any) {
      console.error("Verify OTP error:", err);
      res.status(500).json({ message: "Verification failed" });
    }
  });

  app.get("/api/auth/me", async (req: Request, res: Response) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }
    const user = await storage.getUser(req.session.userId);
    if (!user) {
      return res.status(401).json({ message: "User not found" });
    }
    let needsOnboarding = false;
    const nigerianMember = await storage.getNigerianTeamMemberByUserId(user.id);
    if (nigerianMember && !nigerianMember.onboardingCompleted) {
      needsOnboarding = true;
    }
    let partnerQuestionnaireStatus: string | null = null;
    if (user.role === "partner") {
      const pq = await storage.getPartnerQuestionnaireByUserId(user.id);
      partnerQuestionnaireStatus = pq?.status || "not_started";
    } else {
      const requests = await storage.getAccountRequests("approved");
      const userRequest = requests.find(r => r.username === user.username);
      if (userRequest && (userRequest.position === "Partner" || userRequest.position === "Partner/Subcontractor") && userRequest.teamType === "us") {
        const pq = await storage.getPartnerQuestionnaireByUserId(user.id);
        partnerQuestionnaireStatus = pq?.status || "not_started";
      }
    }
    const needsUsernameChange = /\s/.test(user.username);
    res.json({ id: user.id, username: user.username, name: user.name, role: user.role, createdAt: user.createdAt, needsOnboarding, partnerQuestionnaireStatus, needsUsernameChange, isAppointmentSetterLeader: user.isAppointmentSetterLeader, position: user.position, isSalesStaff: user.isSalesStaff });
  });

  app.get("/api/me/permissions", requireAuth, async (req: Request, res: Response) => {
    const perms = await storage.getPermissionsByUser(req.session.userId!);
    res.json(perms);
  });

  app.get("/api/me/check-subsection-access", requireAuth, async (req: Request, res: Response) => {
    const { section, subsection, level } = req.query;
    if (!section || !subsection) return res.status(400).json({ message: "section and subsection required" });
    const requiredLevel = (level === "EDIT" ? "EDIT" : "VIEW") as "VIEW" | "EDIT";
    const hasAccess = await checkSubsectionAccess(req.session.userId!, String(section), String(subsection), requiredLevel);
    res.json({ hasAccess });
  });

  app.post("/api/auth/logout", async (req: Request, res: Response) => {
    const userId = req.session.userId;
    if (userId) {
      const user = await storage.getUser(userId);
      const ip = (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress || undefined;
      await logLogout(userId, user?.name || user?.username || "Unknown", ip);
    }
    req.session.destroy(() => {});
    res.json({ ok: true });
  });

  app.post("/api/auth/change-username", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const { username } = req.body;
      if (!username || typeof username !== "string" || username.trim().length < 3) {
        return res.status(400).json({ message: "Username must be at least 3 characters" });
      }
      const newUsername = username.trim();
      if (/\s/.test(newUsername)) {
        return res.status(400).json({ message: "Username cannot contain spaces" });
      }
      const existing = await storage.getUserByUsername(newUsername);
      if (existing && existing.id !== userId) {
        return res.status(400).json({ message: "Username is already taken" });
      }
      await db.update(users).set({ username: newUsername }).where(eq(users.id, userId));
      res.json({ ok: true, username: newUsername });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/nigerian-onboarding/complete", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const member = await storage.getNigerianTeamMemberByUserId(userId);
      if (!member) return res.status(404).json({ message: "Nigerian team member record not found" });
      if (member.onboardingCompleted) return res.status(400).json({ message: "Onboarding already completed" });

      const { phone, email, address, city, state, birthday, startDate, notes, name, position } = req.body;
      const updatedName = name || member.name;
      await storage.updateNigerianTeamMember(member.id, {
        phone: phone || null,
        email: email || null,
        address: address || null,
        city: city || null,
        state: state || null,
        birthday: birthday || null,
        startDate: startDate || null,
        notes: notes || null,
        name: updatedName,
        position: position || member.position,
        onboardingCompleted: true,
      });
      if (updatedName !== member.name) {
        await db.update(users).set({ name: updatedName }).where(eq(users.id, userId));
      }
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/nigerian-onboarding/profile", requireAuth, async (req: Request, res: Response) => {
    const member = await storage.getNigerianTeamMemberByUserId(req.session.userId!);
    if (!member) return res.status(404).json({ message: "Not a Nigerian team member" });
    res.json({ name: member.name, position: member.position || "" });
  });

  app.post("/api/account-requests",
    body("username").trim().notEmpty().withMessage("Username is required")
      .matches(/^\S+$/).withMessage("Username cannot contain spaces"),
    body("name").trim().notEmpty().withMessage("Name is required"),
    body("password").isLength({ min: 6 }).withMessage("Password must be at least 6 characters"),
    body("position").optional().trim(),
    body("teamType").optional().trim().isIn(["us", "nigerian"]).withMessage("Invalid team type"),
    async (req: Request, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ message: errors.array()[0].msg });
      }
      const { username, name, password, position, positionCustomTitle, teamType } = req.body;
      const existingUser = await storage.getUserByUsername(username);
      if (existingUser) {
        return res.status(400).json({ message: "Username is already taken" });
      }
      const existingRequests = await storage.getAccountRequests("pending");
      const alreadyRequested = existingRequests.find(r => r.username.toLowerCase() === username.toLowerCase());
      if (alreadyRequested) {
        return res.status(400).json({ message: "An account request with this username is already pending" });
      }
      const validTeamType = teamType === "nigerian" ? "nigerian" : "us";
      if (position && !isValidPosition(position, validTeamType as "us" | "nigerian")) {
        return res.status(400).json({ message: `Invalid position "${position}" for team type "${validTeamType}"` });
      }
      if (position === "Retainer Staff" && (!positionCustomTitle || !positionCustomTitle.trim())) {
        return res.status(400).json({ message: "Custom title is required for Retainer Staff position" });
      }
      const request = await storage.createAccountRequest({
        username, name, password,
        position: position || "",
        positionCustomTitle: position === "Retainer Staff" ? positionCustomTitle?.trim() : null,
        teamType: validTeamType,
        status: "pending",
      });
      res.json({ id: request.id, username: request.username, name: request.name, position: request.position, teamType: request.teamType, status: request.status, createdAt: request.createdAt });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/admin/account-requests", requireAuth, async (req: Request, res: Response) => {
    const user = await storage.getUser(req.session.userId!);
    let partnerOnly = false;
    if (user?.role !== "admin") {
      const hasManageTeam = await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "manage_team", "VIEW");
      const hasManagePartners = await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "manage_partners", "VIEW");
      if (!hasManageTeam && !hasManagePartners) {
        const requesterNigerian = await storage.getNigerianTeamMemberByUserId(req.session.userId!);
        if (!requesterNigerian || (requesterNigerian.hierarchyLevel !== "executive" && requesterNigerian.hierarchyLevel !== "commander")) {
          return res.status(403).json({ message: "Access denied" });
        }
      }
      if (!hasManageTeam && hasManagePartners) {
        partnerOnly = true;
      }
    }
    const status = req.query.status as string | undefined;
    let requests = await storage.getAccountRequests(status);
    if (partnerOnly) {
      requests = requests.filter(r => r.teamType === "us" && r.position === "Partner/Subcontractor");
    }
    res.json(requests.map(r => ({
      id: r.id,
      username: r.username,
      name: r.name,
      position: r.position,
      teamType: r.teamType,
      status: r.status,
      declineReason: r.declineReason,
      createdAt: r.createdAt,
      reviewedAt: r.reviewedAt,
    })));
  });

  app.post("/api/admin/account-requests/:id/approve", requireAuth, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      let approverPartnerOnly = false;
      if (user?.role !== "admin") {
        const hasManageTeam = await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "manage_team", "EDIT");
        const hasManagePartners = await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "manage_partners", "EDIT");
        if (!hasManageTeam && !hasManagePartners) {
          const requesterNigerian = await storage.getNigerianTeamMemberByUserId(req.session.userId!);
          if (!requesterNigerian || (requesterNigerian.hierarchyLevel !== "executive" && requesterNigerian.hierarchyLevel !== "commander")) {
            return res.status(403).json({ message: "Only admins, executives, and commanders can approve account requests" });
          }
        }
        if (!hasManageTeam && hasManagePartners) {
          approverPartnerOnly = true;
        }
      }

      const request = await storage.getAccountRequest(Number(req.params.id));
      if (!request) return res.status(404).json({ message: "Request not found" });
      if (request.status !== "pending") return res.status(400).json({ message: "Request already reviewed" });

      const isPartnerRequest = request.position === "Partner/Subcontractor" && request.teamType === "us";
      if (approverPartnerOnly && !isPartnerRequest) {
        return res.status(403).json({ message: "You can only approve partner account requests" });
      }

      const existingUser = await storage.getUserByUsername(request.username);
      if (existingUser) {
        return res.status(400).json({ message: "Username is already taken by another user" });
      }

      const newUser = await db_createUserWithHashedPassword(request.username, request.password, request.name, isPartnerRequest ? "partner" : "team_member", request.position || "", request.positionCustomTitle || null);

      const { permissions: permList } = req.body;
      if (permList && Array.isArray(permList)) {
        for (const p of permList) {
          await storage.setPermission({
            userId: newUser.id,
            sectionId: p.sectionId || null,
            tableId: p.tableId || null,
            subsection: p.subsection || null,
            accessLevel: p.accessLevel,
          });
        }
      }

      let nigerianMember = null;
      if (request.teamType === "nigerian") {
        const { nigerianFields } = req.body;
        const requestedLevel = nigerianFields?.hierarchyLevel || "agent";
        if (user?.role !== "admin") {
          const approverNigerian = await storage.getNigerianTeamMemberByUserId(req.session.userId!);
          if (approverNigerian?.hierarchyLevel === "commander" && requestedLevel === "executive") {
            return res.status(403).json({ message: "Commanders cannot assign executive level" });
          }
        }
        nigerianMember = await storage.createNigerianTeamMember({
          userId: newUser.id,
          name: request.name,
          position: request.position || nigerianFields?.position || "",
          salary: nigerianFields?.salary ?? 0,
          hierarchyLevel: requestedLevel,
          address: nigerianFields?.address || null,
          city: nigerianFields?.city || null,
          state: nigerianFields?.state || null,
          phone: nigerianFields?.phone || null,
          email: nigerianFields?.email || null,
          birthday: nigerianFields?.birthday || null,
          startDate: nigerianFields?.startDate || null,
          notes: nigerianFields?.notes || null,
        });
      }

      await storage.updateAccountRequest(request.id, {
        status: "approved" as any,
        reviewedBy: req.session.userId!,
        reviewedAt: new Date(),
      });

      res.json({
        user: { id: newUser.id, username: newUser.username, name: newUser.name, role: newUser.role },
        ...(nigerianMember ? { nigerianMember: { id: nigerianMember.id, name: nigerianMember.name } } : {}),
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/admin/account-requests/:id/decline", requireAuth, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      let declinePartnerOnly = false;
      if (user?.role !== "admin") {
        const hasManageTeam = await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "manage_team", "EDIT");
        const hasManagePartners = await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "manage_partners", "EDIT");
        if (!hasManageTeam && !hasManagePartners) {
          const requesterNigerian = await storage.getNigerianTeamMemberByUserId(req.session.userId!);
          if (!requesterNigerian || (requesterNigerian.hierarchyLevel !== "executive" && requesterNigerian.hierarchyLevel !== "commander")) {
            return res.status(403).json({ message: "Only admins, executives, and commanders can decline account requests" });
          }
        }
        if (!hasManageTeam && hasManagePartners) {
          declinePartnerOnly = true;
        }
      }

      const request = await storage.getAccountRequest(Number(req.params.id));
      if (!request) return res.status(404).json({ message: "Request not found" });
      if (request.status !== "pending") return res.status(400).json({ message: "Request already reviewed" });

      if (declinePartnerOnly && !(request.position === "Partner/Subcontractor" && request.teamType === "us")) {
        return res.status(403).json({ message: "You can only decline partner account requests" });
      }

      await storage.updateAccountRequest(request.id, {
        status: "declined" as any,
        declineReason: req.body.reason || null,
        reviewedBy: req.session.userId!,
        reviewedAt: new Date(),
      });

      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/my-permissions", requireAuth, async (req: Request, res: Response) => {
    const user = await storage.getUser(req.session.userId!);
    if (!user) return res.status(401).json({ message: "Unauthorized" });
    if (user.role === "admin") {
      return res.json({ isAdmin: true, access: {} });
    }
    const allSections = await storage.getSections();
    const userPerms = await storage.getPermissionsByUser(user.id);

    const { SUBSECTIONS } = await import("@shared/schema");
    const access: Record<string, Record<string, string>> = {};
    for (const section of allSections) {
      const subs = SUBSECTIONS[section.sectionType] || [];
      const subsMap: Record<string, string> = {};
      for (const sub of subs) {
        const subPerm = userPerms.find(p => p.sectionId === section.id && p.subsection === sub.key);
        subsMap[sub.key] = subPerm ? subPerm.accessLevel : "NONE";
      }
      access[section.sectionType] = subsMap;
    }

    for (const virtualSection of ["TOOLS", "ADMIN"] as const) {
      const subs = SUBSECTIONS[virtualSection] || [];
      const subsMap: Record<string, string> = {};
      for (const sub of subs) {
        const subPerm = userPerms.find(p => !p.sectionId && !p.tableId && p.subsection === `${virtualSection.toLowerCase()}_${sub.key}`);
        subsMap[sub.key] = subPerm ? subPerm.accessLevel : "NONE";
      }
      access[virtualSection] = subsMap;
    }

    res.json({ isAdmin: false, access });
  });

  app.get("/api/stats", requireAuth, async (req: Request, res: Response) => {
    const user = await storage.getUser(req.session.userId!);
    const stats = await storage.getStats(req.session.userId!, user?.role === "admin");
    const hasAdminAccess = user?.role === "admin" || await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "manage_team", "VIEW");
    if (hasAdminAccess) {
      const pendingRequests = await storage.getAccountRequests("pending");
      (stats as any).pendingRequests = pendingRequests.length;
    }
    res.json(stats);
  });

  app.get("/api/dashboard", requireAuth, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user) return res.status(401).json({ message: "Unauthorized" });
      const isAdmin = user.role === "admin";

      const allSections = await storage.getSections();
      const checkAccess = async (sectionType: string) => {
        if (isAdmin) return true;
        const section = allSections.find(s => s.sectionType === sectionType);
        if (!section) return false;
        return await checkSectionAccess(user.id, section.id);
      };
      const hasCleaningOps = await checkAccess("CLEANING_OPS");
      const hasSales = await checkAccess("SALES");
      const hasDataSheets = await checkAccess("DATA_SHEETS");

      const now = new Date();
      const todayStr = now.toISOString().slice(0, 10);
      const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      const todayDay = dayNames[now.getDay()];
      const dayOfMonth = now.getDate();
      const weekOfMonth = Math.ceil(dayOfMonth / 7);
      const startOfYear = new Date(now.getFullYear(), 0, 1);
      const weekOfYear = Math.ceil(((now.getTime() - startOfYear.getTime()) / 86400000 + startOfYear.getDay() + 1) / 7);
      const isOddWeek = weekOfYear % 2 === 1;

      const isDueToday = (schedule: Array<{day: string; cadence: string}> | null): boolean => {
        if (!schedule || schedule.length === 0) return false;
        return schedule.some(entry => {
          if (entry.day !== todayDay) return false;
          switch (entry.cadence) {
            case "every": return true;
            case "every_other": return isOddWeek;
            case "1st_and_3rd": return weekOfMonth === 1 || weekOfMonth === 3;
            case "2nd_and_4th": return weekOfMonth === 2 || weekOfMonth === 4;
            case "once_a_month": return weekOfMonth === 1;
            default: return false;
          }
        });
      }

      let operationsPanel: any = null;
      let complaintsRecent: any[] = [];
      if (hasCleaningOps) {
        const allAccounts = await storage.getCleaningAccounts();
        const activeAccounts = allAccounts.filter(a => a.status === "active");
        const dueToday: any[] = [];
        const needsScheduleFix: any[] = [];
        for (const acc of activeAccounts) {
          const sched = acc.cleaningSchedule as Array<{day: string; cadence: string}> | null;
          if (!sched || sched.length === 0) {
            needsScheduleFix.push({ id: acc.id, name: acc.name, city: acc.city, state: acc.state });
          } else if (isDueToday(sched)) {
            dueToday.push({ id: acc.id, name: acc.name, city: acc.city, state: acc.state, buildingType: acc.buildingType });
          }
        }
        const allComplaints = await storage.getComplaints();
        const sevenDaysAgo = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);
        complaintsRecent = allComplaints.filter(c => c.dateOfComplaint >= sevenDaysAgo);
        const unresolvedComplaints = allComplaints.filter(c => c.status === "open").slice(0, 10);
        operationsPanel = {
          dueToday: dueToday.slice(0, 10),
          dueTodayCount: dueToday.length,
          needsScheduleFix: needsScheduleFix.slice(0, 10),
          needsScheduleFixCount: needsScheduleFix.length,
          totalActiveAccounts: activeAccounts.length,
          recentComplaintsCount: complaintsRecent.length,
          unresolvedComplaints: unresolvedComplaints.map(c => ({ id: c.id, accountName: c.accountName, complaintType: c.complaintType, dateOfComplaint: c.dateOfComplaint, severity: c.severity })),
        };
      }

      let appointmentPanel: any = null;
      if (hasSales) {
        const yesterday = new Date(now.getTime() - 86400000);
        const yesterdayStr = yesterday.toISOString().slice(0, 10);
        const stats = await storage.getSalesAppointmentDailyStats(yesterdayStr, yesterdayStr);
        const members = await storage.getSalesAppointmentMembers();
        const memberMap = new Map(members.map(m => [m.id, m.name]));
        let totalBookings = 0, totalDeliverables = 0, totalPeopleSpoken = 0, totalDials = 0;
        const memberStats: Array<{name: string; bookings: number; deliverables: number}> = [];
        for (const s of stats) {
          const deliverables = s.bookings + s.emails + s.dmNames + s.callbacks;
          totalBookings += s.bookings;
          totalDeliverables += deliverables;
          totalPeopleSpoken += s.peopleSpokenTo;
          totalDials += s.dials;
          memberStats.push({ name: memberMap.get(s.memberId) || "Unknown", bookings: s.bookings, deliverables });
        }
        memberStats.sort((a, b) => b.bookings - a.bookings || b.deliverables - a.deliverables);
        appointmentPanel = {
          yesterdayDate: yesterdayStr,
          totalBookings,
          totalDeliverables,
          totalPeopleSpoken,
          totalDials,
          topPerformers: memberStats.slice(0, 3),
        };
      }

      let salesPanel: any = null;
      let meetingsToday: any[] = [];
      if (hasSales) {
        const allWalkthroughs = await storage.getWalkthroughs();
        const weekFromNow = new Date(now.getTime() + 7 * 86400000).toISOString().slice(0, 10);
        const scheduledThisWeek = allWalkthroughs.filter(w => w.meetingDate && w.meetingDate >= todayStr && w.meetingDate <= weekFromNow);
        const proposalNotSent = allWalkthroughs.filter(w => w.status === "proposal_generated");
        const sentAwaiting = allWalkthroughs.filter(w => w.status === "sent");
        const drafts = allWalkthroughs.filter(w => w.status === "draft");

        const allBookings = await storage.getSalesBookings();
        meetingsToday = allBookings.filter(b => b.walkthroughDate === todayStr && b.status === "scheduled");
        const meetingsThisWeek = allBookings.filter(b => b.walkthroughDate >= todayStr && b.walkthroughDate <= weekFromNow);
        const pendingOutcome = allBookings.filter(b => b.walkthroughDate < todayStr && !b.meetingOutcome);

        salesPanel = {
          scheduledThisWeek: scheduledThisWeek.slice(0, 5).map(w => ({ id: w.id, facilityName: w.facilityName, meetingDate: w.meetingDate, status: w.status })),
          scheduledThisWeekCount: scheduledThisWeek.length,
          proposalNotSent: proposalNotSent.slice(0, 5).map(w => ({ id: w.id, facilityName: w.facilityName, status: w.status })),
          proposalNotSentCount: proposalNotSent.length,
          sentAwaitingCount: sentAwaiting.length,
          draftsCount: drafts.length,
          totalWalkthroughs: allWalkthroughs.length,
          meetingsToday: meetingsToday.slice(0, 5).map(b => ({ id: b.id, facilityName: b.facilityName, walkthroughTime: b.walkthroughTime, appSetterName: b.appSetterName })),
          meetingsTodayCount: meetingsToday.length,
          meetingsThisWeekCount: meetingsThisWeek.length,
          pendingOutcome: pendingOutcome.slice(0, 10).map(b => ({ id: b.id, facilityName: b.facilityName, walkthroughDate: b.walkthroughDate, appSetterName: b.appSetterName })),
          pendingOutcomeCount: pendingOutcome.length,
        };
      }

      let dataPanel: any = null;

      let setterLeaderAlerts: Array<{memberName: string; date: string}> | null = null;
      let leaderHasTodayBookings = false;
      const nigerianMember = user.id ? await storage.getNigerianTeamMemberByUserId(user.id) : null;
      const isSetterLeader = user.isAppointmentSetterLeader || nigerianMember?.isAppointmentSetterLeader;
      if (isSetterLeader && hasSales) {
        const yesterday = new Date(now.getTime() - 86400000);
        const yesterdayStr2 = yesterday.toISOString().slice(0, 10);
        const todayStr = now.toISOString().slice(0, 10);
        const [allYesterdayStats, allTodayStats, allMembers] = await Promise.all([
          storage.getSalesAppointmentDailyStats(yesterdayStr2, yesterdayStr2),
          storage.getSalesAppointmentDailyStats(todayStr, todayStr),
          storage.getSalesAppointmentMembers(),
        ]);
        const activeMembers = allMembers.filter(m => !m.terminatedAt);
        const zeroBookingMembers: Array<{memberName: string; date: string}> = [];
        for (const member of activeMembers) {
          const stat = allYesterdayStats.find(s => s.memberId === member.id);
          if (!stat || stat.bookings === 0) {
            zeroBookingMembers.push({ memberName: member.name, date: yesterdayStr2 });
          }
        }
        if (zeroBookingMembers.length > 0) {
          setterLeaderAlerts = zeroBookingMembers;
        }
        const totalTodayBookings = allTodayStats.reduce((sum, s) => sum + (s.bookings || 0), 0);
        leaderHasTodayBookings = totalTodayBookings > 0;
      }

      let setterZeroBookingAlert: { hadZeroYesterday: boolean; hasTodayBooking: boolean; memberName: string } | null = null;
      if (!isSetterLeader) {
        const allMembers = await storage.getSalesAppointmentMembers();
        const mySetterProfile = allMembers.find(m => m.userId === user.id && !m.terminatedAt);
        if (mySetterProfile) {
          const yesterday = new Date(now.getTime() - 86400000);
          const yesterdayStr2 = yesterday.toISOString().slice(0, 10);
          const todayStr = now.toISOString().slice(0, 10);
          const [yesterdayStats, todayStats] = await Promise.all([
            storage.getSalesAppointmentDailyStats(yesterdayStr2, yesterdayStr2),
            storage.getSalesAppointmentDailyStats(todayStr, todayStr),
          ]);
          const myStat = yesterdayStats.find(s => s.memberId === mySetterProfile.id);
          const myTodayStat = todayStats.find(s => s.memberId === mySetterProfile.id);
          const hadZeroYesterday = !myStat || myStat.bookings === 0;
          const hasTodayBooking = (myTodayStat?.bookings || 0) > 0;
          if (hadZeroYesterday) {
            setterZeroBookingAlert = { hadZeroYesterday: true, hasTodayBooking, memberName: mySetterProfile.name };
          }
        }
      }

      let pendingCallbacks: any[] = [];
      let pendingCallbackCount = 0;
      let undisposedCallCount = 0;
      const userPosition = user.position || "";
      const hasRcAccess = isAdmin || userPosition === "Appointment Setter" || user.isAppointmentSetterLeader;
      if (hasRcAccess) {
        const isLeader = user.isAppointmentSetterLeader;
        const callbacks = isAdmin || isLeader
          ? await storage.getPendingCallbacks()
          : await storage.getPendingCallbacks(user.id);
        const dueCallbacks = callbacks.filter(cb => cb.callbackDate && new Date(cb.callbackDate) <= now);
        const callLogIds = dueCallbacks.map(c => c.callLogId);
        const callLogs = await Promise.all(callLogIds.map(id => storage.getRcCallLog(id)));
        const callLogMap = new Map(callLogs.filter(Boolean).map(cl => [cl!.id, cl!]));
        const allUsersForCb = await storage.getAllUsers();
        const userMapCb = new Map(allUsersForCb.map(u => [u.id, u.name || u.username]));
        pendingCallbacks = dueCallbacks.map(cb => ({
          ...cb,
          callLog: callLogMap.get(cb.callLogId) || null,
          userName: userMapCb.get(cb.userId) || "Unknown",
        }));
        pendingCallbackCount = callbacks.length;
        if (!isAdmin && !isLeader) {
          const undisposed = await storage.getUndisposedCallLogs(user.id);
          undisposedCallCount = undisposed.length;
        }
      }

      const alerts: Array<{type: string; message: string; link: string; severity: string}> = [];
      if (operationsPanel) {
        if (operationsPanel.needsScheduleFixCount > 0) {
          alerts.push({ type: "schedule", message: `${operationsPanel.needsScheduleFixCount} account(s) need schedule configuration`, link: "/accounts", severity: "warning" });
        }
        for (const c of (operationsPanel.unresolvedComplaints || []).slice(0, 3)) {
          alerts.push({ type: "complaint", message: `Open complaint: ${c.accountName} - ${c.complaintType}`, link: "/complaints", severity: c.severity === "high" ? "high" : "medium" });
        }
      }
      if (salesPanel) {
        if (salesPanel.proposalNotSentCount > 0) {
          alerts.push({ type: "proposal", message: `${salesPanel.proposalNotSentCount} proposal(s) generated but not sent`, link: "/sales/physical", severity: "warning" });
        }
      }

      res.json({
        permissions: { hasCleaningOps, hasSales, hasDataSheets },
        kpis: {
          accountsDueToday: operationsPanel?.dueTodayCount ?? 0,
          recentComplaints: operationsPanel?.recentComplaintsCount ?? 0,
          bookingsYesterday: appointmentPanel?.totalBookings ?? 0,
          walkthroughsThisWeek: salesPanel?.scheduledThisWeekCount ?? 0,
          meetingsThisWeek: salesPanel?.meetingsThisWeekCount ?? 0,
          meetingsToday: salesPanel?.meetingsTodayCount ?? 0,
          flaggedRows7d: dataPanel?.flaggedBreakdown?.totalFlagged ?? 0,
          activeAccounts: operationsPanel?.totalActiveAccounts ?? 0,
        },
        operationsPanel,
        appointmentPanel,
        salesPanel,
        dataPanel,
        alerts,
        setterLeaderAlerts,
        leaderHasTodayBookings,
        setterZeroBookingAlert,
        pendingCallbacks,
        pendingCallbackCount,
        undisposedCallCount,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/sections", requireAuth, async (req: Request, res: Response) => {
    const user = await storage.getUser(req.session.userId!);
    const allSections = await storage.getSections();
    const nonAdminSections = allSections.filter(s => s.sectionType !== "ADMIN");

    if (user?.role === "admin") {
      return res.json(nonAdminSections);
    }

    const accessible = [];
    for (const s of nonAdminSections) {
      if (await checkSectionAccess(req.session.userId!, s.id)) {
        accessible.push(s);
      }
    }
    res.json(accessible);
  });

  app.get("/api/sections/by-type/:type", requireAuth, async (req: Request, res: Response) => {
    const sectionList = await storage.getSectionsByType(req.params.type);
    const user = await storage.getUser(req.session.userId!);

    if (user?.role === "admin") {
      return res.json(sectionList);
    }

    const accessible = [];
    for (const s of sectionList) {
      if (await checkSectionAccess(req.session.userId!, s.id)) {
        accessible.push(s);
      }
    }
    res.json(accessible);
  });

  app.get("/api/sections/:id", requireAuth, async (req: Request, res: Response) => {
    const section = await storage.getSection(Number(req.params.id));
    if (!section) return res.status(404).json({ message: "Section not found" });
    res.json(section);
  });

  app.post("/api/sections", requireAdmin, async (req: Request, res: Response) => {
    try {
      const section = await storage.createSection({
        name: req.body.name,
        description: req.body.description || null,
        sectionType: req.body.sectionType,
        createdById: req.session.userId,
      });
      res.json(section);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/sections/:id", requireAdmin, async (req: Request, res: Response) => {
    const updated = await storage.updateSection(Number(req.params.id), req.body);
    if (!updated) return res.status(404).json({ message: "Section not found" });
    res.json(updated);
  });

  app.get("/api/sections/:sectionId/tables", requireAuth, async (req: Request, res: Response) => {
    const sectionId = Number(req.params.sectionId);
    const user = await storage.getUser(req.session.userId!);
    const tableList = await storage.getTablesBySection(sectionId);

    if (user?.role === "admin") {
      return res.json(tableList);
    }

    const accessible = [];
    for (const t of tableList) {
      if (await checkTableAccess(req.session.userId!, t.id, "VIEW")) {
        accessible.push(t);
      }
    }
    res.json(accessible);
  });

  app.get("/api/state-abbreviations", requireAuth, (_req: Request, res: Response) => {
    res.json(STATE_ABBREVIATIONS);
  });

  app.get("/api/data-sheets/tables", requireAuth, async (req: Request, res: Response) => {
    const user = await storage.getUser(req.session.userId!);
    let allTables = await storage.getAllDataSheetTables();

    if (user?.role !== "admin") {
      const accessible = [];
      for (const t of allTables) {
        if (await checkTableAccess(req.session.userId!, t.id, "VIEW")) {
          accessible.push(t);
        }
      }
      allTables = accessible;
    }

    const { state, businessType, category } = req.query;
    if (state) allTables = allTables.filter(t => t.state?.toLowerCase() === (state as string).toLowerCase());
    if (businessType) allTables = allTables.filter(t => t.businessType?.toLowerCase() === (businessType as string).toLowerCase());
    if (category) allTables = allTables.filter(t => t.sheetCategory === category);

    res.json(allTables);
  });

  app.get("/api/tables/:id", requireAuth, async (req: Request, res: Response) => {
    const table = await storage.getTable(Number(req.params.id));
    if (!table) return res.status(404).json({ message: "Table not found" });

    const user = await storage.getUser(req.session.userId!);
    if (user?.role !== "admin") {
      const hasAccess = await checkTableAccess(req.session.userId!, table.id, "VIEW");
      if (!hasAccess) return res.status(403).json({ message: "Access denied" });
    }

    res.json(table);
  });

  app.post("/api/sections/:sectionId/tables", requireAuth, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      const section = await storage.getSection(Number(req.params.sectionId));
      if (!section) return res.status(404).json({ message: "Section not found" });

      const isAdmin = user?.role === "admin";
      if (!isAdmin) {
        if (section.sectionType === "DATA_SHEETS") {
          const createPerm = await storage.getPermission(req.session.userId!, section.id, undefined, "create_sheets");
          const uploadPerm = await storage.getPermission(req.session.userId!, section.id, undefined, "upload_sheets");
          const hasCreate = createPerm?.accessLevel === "EDIT";
          const hasUpload = uploadPerm?.accessLevel === "EDIT";
          if (!hasCreate && !hasUpload) {
            return res.status(403).json({ message: "You need Create or Upload Sheets permission" });
          }
        } else {
          return res.status(403).json({ message: "Admin access required" });
        }
      }

      const table = await storage.createTable({
        sectionId: Number(req.params.sectionId),
        name: req.body.name,
        columns: req.body.columns || DEFAULT_LEAD_COLUMNS,
        sheetCategory: req.body.sheetCategory || null,
        state: req.body.state || null,
        businessType: req.body.businessType || null,
        supportedStates: req.body.supportedStates || null,
        supportedBusinessTypes: req.body.supportedBusinessTypes || null,
        tags: req.body.tags || null,
        duplicateMode: req.body.duplicateMode || "STANDARD",
      });

      if (isAdmin && section.sectionType === "DATA_SHEETS" && req.body.collectionIds && Array.isArray(req.body.collectionIds)) {
        const failedCollections: number[] = [];
        for (const colId of req.body.collectionIds) {
          const col = await storage.getCollection(colId);
          if (!col) {
            failedCollections.push(colId);
            continue;
          }
          try {
            await storage.addSheetToCollection(colId, table.id);
          } catch (e) {
            failedCollections.push(colId);
          }
        }
        if (failedCollections.length > 0) {
          return res.json({ ...table, warning: `Table created but could not add to ${failedCollections.length} collection(s)` });
        }
      }

      res.json(table);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/tables/:id", requireAdmin, async (req: Request, res: Response) => {
    const updated = await storage.updateTable(Number(req.params.id), req.body);
    if (!updated) return res.status(404).json({ message: "Table not found" });
    res.json(updated);
  });

  app.delete("/api/tables/:id", requireAdmin, async (req: Request, res: Response) => {
    const table = await storage.getTable(Number(req.params.id));
    if (!table) return res.status(404).json({ message: "Table not found" });
    await storage.deleteTable(Number(req.params.id));
    res.json({ ok: true });
  });

  app.post("/api/tables/:tableId/request-deletion", requireAuth, async (req: Request, res: Response) => {
    try {
      const tableId = Number(req.params.tableId);
      const table = await storage.getTable(tableId);
      if (!table) return res.status(404).json({ message: "Table not found" });

      const user = await storage.getUser(req.session.userId!);
      if (user?.role !== "admin") {
        const hasAccess = await checkTableAccess(req.session.userId!, tableId, "EDIT");
        if (!hasAccess) return res.status(403).json({ message: "Edit access required" });
      }

      const existing = await storage.getPendingDeletionRequestForTable(tableId);
      if (existing) return res.status(409).json({ message: "A deletion request is already pending for this sheet" });

      const request = await storage.createDeletionRequest({
        tableId,
        requestedBy: req.session.userId!,
        reason: req.body.reason || null,
        status: "pending",
      });
      res.json(request);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/deletion-requests", requireAdmin, async (req: Request, res: Response) => {
    try {
      const status = (req.query.status as string) || undefined;
      const requests = await storage.getDeletionRequests(status);
      const enriched = await Promise.all(requests.map(async (r) => {
        const table = await storage.getTable(r.tableId);
        const requester = await storage.getUser(r.requestedBy);
        const reviewer = r.reviewedBy ? await storage.getUser(r.reviewedBy) : null;
        return {
          ...r,
          tableName: table?.name || "Deleted Sheet",
          requesterName: requester?.fullName || requester?.username || "Unknown",
          reviewerName: reviewer?.fullName || reviewer?.username || null,
        };
      }));
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/deletion-requests/:id/approve", requireAdmin, async (req: Request, res: Response) => {
    try {
      const request = await storage.getDeletionRequest(Number(req.params.id));
      if (!request) return res.status(404).json({ message: "Request not found" });
      if (request.status !== "pending") return res.status(400).json({ message: "Request already processed" });

      await storage.deleteTable(request.tableId);

      await storage.updateDeletionRequest(request.id, {
        status: "approved",
        reviewedBy: req.session.userId!,
        reviewedAt: new Date(),
      });

      res.json({ ok: true, message: "Sheet deleted successfully" });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/deletion-requests/:id/deny", requireAdmin, async (req: Request, res: Response) => {
    try {
      const request = await storage.getDeletionRequest(Number(req.params.id));
      if (!request) return res.status(404).json({ message: "Request not found" });
      if (request.status !== "pending") return res.status(400).json({ message: "Request already processed" });

      const updated = await storage.updateDeletionRequest(request.id, {
        status: "denied",
        reviewedBy: req.session.userId!,
        reviewedAt: new Date(),
      });

      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/tables/:tableId/deletion-status", requireAuth, async (req: Request, res: Response) => {
    try {
      const tableId = Number(req.params.tableId);
      const user = await storage.getUser(req.session.userId!);
      if (user?.role !== "admin") {
        const hasAccess = await checkTableAccess(req.session.userId!, tableId, "VIEW");
        if (!hasAccess) return res.status(403).json({ message: "Forbidden" });
      }
      const pending = await storage.getPendingDeletionRequestForTable(tableId);
      res.json({ hasPendingRequest: !!pending });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/tables/:tableId/rows", requireAuth, async (req: Request, res: Response) => {
    const tableId = Number(req.params.tableId);

    const user = await storage.getUser(req.session.userId!);
    if (user?.role !== "admin") {
      const hasAccess = await checkTableAccess(req.session.userId!, tableId, "VIEW");
      if (!hasAccess) return res.status(403).json({ message: "Access denied" });
    }

    const page = Number(req.query.page) || 1;
    const pageSize = Number(req.query.pageSize) || 50;
    const status = (req.query.status as string) || "all";
    const search = (req.query.search as string) || "";

    const result = await storage.getRows(tableId, { page, pageSize, status, search });
    res.json({
      rows: result.rows,
      total: result.total,
      page,
      pageSize,
      totalPages: Math.ceil(result.total / pageSize),
    });
  });

  app.patch("/api/rows/:id", requireAuth, async (req: Request, res: Response) => {
    try {
      const row = await storage.getRow(Number(req.params.id));
      if (!row) return res.status(404).json({ message: "Row not found" });

      const user = await storage.getUser(req.session.userId!);
      if (user?.role !== "admin") {
        const hasAccess = await checkTableAccess(req.session.userId!, row.tableId, "EDIT");
        if (!hasAccess) return res.status(403).json({ message: "Edit access required" });
      }

      const { field, value } = req.body;
      const updatedData = { ...(row.data as Record<string, string>), [field]: value };

      const table = await storage.getTable(row.tableId);
      if (!table) return res.status(404).json({ message: "Table not found" });

      const rules = await storage.getRulesByTable(table.id);
      const screenResult = screenRow(updatedData, rules);

      const allRows = await storage.getAllRowsForTable(row.tableId);
      const otherRows = allRows.filter((r) => r.id !== row.id).map((r) => ({ id: r.id, data: r.data as Record<string, string> }));
      const dupResult = checkDuplicates(updatedData, otherRows, table.duplicateMode as any);

      const flagReasons = [...screenResult.flagReasons];
      let status = screenResult.status;
      let duplicateType = null;
      let matchedRowId = null;

      if (dupResult.isDuplicate) {
        flagReasons.push(dupResult.message!);
        status = "flagged";
        duplicateType = dupResult.duplicateType!;
        matchedRowId = dupResult.matchedRowId!;
      }

      const updated = await storage.updateRow(row.id, {
        data: updatedData,
        status,
        flagReasons,
        duplicateType,
        matchedRowId,
        updatedBy: req.session.userId!,
      });
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/rows/:id/notes", requireAuth, async (req: Request, res: Response) => {
    try {
      const row = await storage.getRow(Number(req.params.id));
      if (!row) return res.status(404).json({ message: "Row not found" });

      const user = await storage.getUser(req.session.userId!);
      if (user?.role !== "admin") {
        const hasAccess = await checkTableAccess(req.session.userId!, row.tableId, "VIEW");
        if (!hasAccess) return res.status(403).json({ message: "View access required" });
      }

      const notes = await storage.getNotesForRow(row.id);
      const notesWithAuthor = await Promise.all(notes.map(async (note) => {
        const author = await storage.getUser(note.authorUserId);
        return { ...note, authorName: author?.fullName || author?.username || "Unknown" };
      }));
      res.json(notesWithAuthor);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/rows/:id/notes", requireAuth, async (req: Request, res: Response) => {
    try {
      const row = await storage.getRow(Number(req.params.id));
      if (!row) return res.status(404).json({ message: "Row not found" });

      const user = await storage.getUser(req.session.userId!);
      if (user?.role !== "admin") {
        const hasAccess = await checkTableAccess(req.session.userId!, row.tableId, "EDIT");
        if (!hasAccess) return res.status(403).json({ message: "Edit access required" });
      }

      const { noteText } = req.body;
      if (!noteText || typeof noteText !== "string" || !noteText.trim()) {
        return res.status(400).json({ message: "Note text is required" });
      }

      const note = await storage.createRowNote({
        rowId: row.id,
        authorUserId: req.session.userId!,
        noteText: noteText.trim(),
      });

      const author = await storage.getUser(note.authorUserId);
      res.json({ ...note, authorName: author?.fullName || author?.username || "Unknown" });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/row-notes/:id", requireAuth, async (req: Request, res: Response) => {
    try {
      const note = await storage.getRowNote(Number(req.params.id));
      if (!note) return res.status(404).json({ message: "Note not found" });

      const row = await storage.getRow(note.rowId);
      if (!row) return res.status(404).json({ message: "Row not found" });

      const user = await storage.getUser(req.session.userId!);
      if (user?.role !== "admin" && note.authorUserId !== req.session.userId!) {
        return res.status(403).json({ message: "Only the author or admin can delete this note" });
      }

      await storage.deleteRowNote(note.id);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/tables/:tableId/note-counts", requireAuth, async (req: Request, res: Response) => {
    try {
      const tableId = Number(req.params.tableId);
      const user = await storage.getUser(req.session.userId!);
      if (user?.role !== "admin") {
        const hasAccess = await checkTableAccess(req.session.userId!, tableId, "VIEW");
        if (!hasAccess) return res.status(403).json({ message: "View access required" });
      }
      const counts = await storage.getNoteCountsForTable(tableId);
      res.json(counts);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/tables/:tableId/access-level", requireAuth, async (req: Request, res: Response) => {
    try {
      const tableId = Number(req.params.tableId);
      const user = await storage.getUser(req.session.userId!);
      if (user?.role === "admin") return res.json({ level: "EDIT" });

      const hasEdit = await checkTableAccess(req.session.userId!, tableId, "EDIT");
      if (hasEdit) return res.json({ level: "EDIT" });

      const hasView = await checkTableAccess(req.session.userId!, tableId, "VIEW");
      if (hasView) return res.json({ level: "VIEW" });

      return res.json({ level: "NONE" });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/rows/:id/recheck", requireAuth, async (req: Request, res: Response) => {
    try {
      const row = await storage.getRow(Number(req.params.id));
      if (!row) return res.status(404).json({ message: "Row not found" });

      const user = await storage.getUser(req.session.userId!);
      if (user?.role !== "admin") {
        const hasAccess = await checkTableAccess(req.session.userId!, row.tableId, "EDIT");
        if (!hasAccess) return res.status(403).json({ message: "Edit access required" });
      }

      const table = await storage.getTable(row.tableId);
      if (!table) return res.status(404).json({ message: "Table not found" });

      const data = row.data as Record<string, string>;
      const rules = await storage.getRulesByTable(table.id);
      const screenResult = screenRow(data, rules);

      const allRows = await storage.getAllRowsForTable(row.tableId);
      const otherRows = allRows.filter((r) => r.id !== row.id).map((r) => ({ id: r.id, data: r.data as Record<string, string> }));
      const dupResult = checkDuplicates(data, otherRows, table.duplicateMode as any);

      const flagReasons = [...screenResult.flagReasons];
      let status = screenResult.status;
      let duplicateType = null;
      let matchedRowId = null;

      if (dupResult.isDuplicate) {
        flagReasons.push(dupResult.message!);
        status = "flagged";
        duplicateType = dupResult.duplicateType!;
        matchedRowId = dupResult.matchedRowId!;
      }

      const updated = await storage.updateRow(row.id, {
        status,
        flagReasons,
        duplicateType,
        matchedRowId,
        updatedBy: req.session.userId!,
      });
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/tables/:tableId/import", requireAuth, upload.single("file"), async (req: Request, res: Response) => {
    try {
      const tableId = Number(req.params.tableId);
      const file = req.file;
      if (!file) return res.status(400).json({ message: "No file uploaded" });

      const user = await storage.getUser(req.session.userId!);
      if (user?.role !== "admin") {
        const hasAccess = await checkTableAccess(req.session.userId!, tableId, "EDIT");
        if (!hasAccess) return res.status(403).json({ message: "Edit access required" });
      }

      const table = await storage.getTable(tableId);
      if (!table) return res.status(404).json({ message: "Table not found" });

      const mappingStr = req.body.mapping;
      const mapping: Record<string, string> = JSON.parse(mappingStr || "{}");

      await storage.saveColumnMapping({ tableId, mapping });

      const csvText = file.buffer.toString("utf-8");
      const parsed = Papa.parse(csvText, { header: true, skipEmptyLines: true });
      const csvRows = parsed.data as Record<string, string>[];

      const rules = await storage.getRulesByTable(tableId);
      const existingRows = await storage.getAllRowsForTable(tableId);
      const existingRowData = existingRows.map((r) => ({ id: r.id, data: r.data as Record<string, string> }));

      const batchId = randomUUID();
      const curatorName = user?.name || "";

      let cleanCount = 0;
      let flaggedCount = 0;
      let duplicateCount = 0;

      const rowsToInsert: any[] = [];
      const allInsertedData: { id: number; data: Record<string, string> }[] = [...existingRowData];

      for (const csvRow of csvRows) {
        const data: Record<string, string> = {};
        for (const [csvHeader, tableCol] of Object.entries(mapping)) {
          if (tableCol && tableCol !== "__skip__") {
            data[tableCol] = (csvRow[csvHeader] || "").trim();
          }
        }
        data.curator_name = curatorName;

        const screenResult = screenRow(data, rules);
        const dupResult = checkDuplicates(data, allInsertedData, table.duplicateMode as any);

        const flagReasons = [...screenResult.flagReasons];
        let status = screenResult.status;
        let duplicateType: string | null = null;
        let matchedRowId: number | null = null;

        if (dupResult.isDuplicate) {
          flagReasons.push(dupResult.message!);
          status = "flagged";
          duplicateType = dupResult.duplicateType!;
          matchedRowId = dupResult.matchedRowId!;
          duplicateCount++;
        }

        if (status === "clean") cleanCount++;
        else flaggedCount++;

        rowsToInsert.push({
          tableId,
          data,
          status,
          flagReasons,
          duplicateType,
          matchedRowId,
          importBatchId: batchId,
          curatorName,
        });

        allInsertedData.push({ id: -(rowsToInsert.length), data });
      }

      const BATCH_SIZE = 100;
      for (let i = 0; i < rowsToInsert.length; i += BATCH_SIZE) {
        const batch = rowsToInsert.slice(i, i + BATCH_SIZE);
        const inserted = await storage.createRowsBatch(batch);
        for (let j = 0; j < inserted.length; j++) {
          const origIdx = i + j;
          if (origIdx < allInsertedData.length - existingRowData.length) {
            allInsertedData[existingRowData.length + origIdx].id = inserted[j].id;
          }
        }
      }

      res.json({
        totalRows: csvRows.length,
        cleanCount,
        flaggedCount,
        duplicateCount,
      });
    } catch (err: any) {
      console.error("Import error:", err);
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/tables/:tableId/mapping", requireAuth, async (req: Request, res: Response) => {
    const mapping = await storage.getColumnMapping(Number(req.params.tableId));
    res.json(mapping || null);
  });

  app.get("/api/tables/:tableId/export", requireAuth, async (req: Request, res: Response) => {
    try {
      const tableId = Number(req.params.tableId);
      const status = (req.query.status as string) || "clean";

      const table = await storage.getTable(tableId);
      if (!table) return res.status(404).json({ message: "Table not found" });

      const allRows = await storage.getAllRowsForTable(tableId);
      const filteredRows = status === "all" ? allRows : allRows.filter((r) => r.status === status);
      const columns = (table.columns as string[]) || DEFAULT_LEAD_COLUMNS;

      const csvData = filteredRows.map((row) => {
        const data = row.data as Record<string, string>;
        const csvRow: Record<string, string> = {};
        columns.forEach((col) => {
          csvRow[col] = data[col] || "";
        });
        return csvRow;
      });

      const csv = Papa.unparse(csvData, { columns });
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename="${table.name}-${status}.csv"`);
      res.send(csv);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/tables/:tableId/rules", requireAuth, async (req: Request, res: Response) => {
    const rules = await storage.getRulesByTable(Number(req.params.tableId));
    res.json(rules);
  });

  app.post("/api/tables/:tableId/rules", requireAdmin, async (req: Request, res: Response) => {
    try {
      const rule = await storage.createRule({
        tableId: Number(req.params.tableId),
        fieldName: req.body.fieldName,
        ruleType: req.body.ruleType,
        ruleValue: req.body.ruleValue || null,
        ruleValues: req.body.ruleValues || null,
        action: "FLAG",
        message: req.body.message,
        isActive: true,
      });
      res.json(rule);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/tables/:tableId/rules/:ruleId", requireAdmin, async (req: Request, res: Response) => {
    await storage.deleteRule(Number(req.params.ruleId));
    res.json({ ok: true });
  });

  app.get("/api/admin/users", requireVirtualAccess("ADMIN", "manage_team", "VIEW"), async (_req: Request, res: Response) => {
    const userList = await storage.getAllUsers();
    const nigerianMembers = await storage.getNigerianTeamMembers();
    const firedNigerianMembers = await storage.getFiredNigerianTeamMembers();
    const allNigerianMembers = [...nigerianMembers, ...firedNigerianMembers];
    const nigerianUserIds = new Set(allNigerianMembers.map(m => m.userId).filter(Boolean));
    const filtered = userList.filter(u => !nigerianUserIds.has(u.id));
    res.json(filtered.map((u) => ({ id: u.id, username: u.username, name: u.name, role: u.role, createdAt: u.createdAt, isAppointmentSetterLeader: u.isAppointmentSetterLeader, position: u.position, isSalesStaff: u.isSalesStaff })));
  });

  app.get("/api/us-team-members", requireAuth, async (_req: Request, res: Response) => {
    try {
      const allUsers = await storage.getAllUsers();
      const nigerianMembers = await storage.getNigerianTeamMembers();
      const nigerianUserIds = new Set(nigerianMembers.map(m => m.userId).filter(Boolean));
      const usTeam = allUsers.filter(u => !nigerianUserIds.has(u.id) && u.role !== "partner" && !u.firedAt);
      res.json(usTeam.map(u => ({ id: u.id, name: u.name, role: u.role })));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/admin/users/:userId/permissions", requireVirtualAccess("ADMIN", "manage_team", "VIEW"), async (req: Request, res: Response) => {
    const requestingUser = await storage.getUser(req.session.userId!);
    if (!requestingUser) return res.status(401).json({ message: "Unauthorized" });
    if (requestingUser.role !== "admin") {
      const requesterNigerian = await storage.getNigerianTeamMemberByUserId(req.session.userId!);
      if (!requesterNigerian || requesterNigerian.hierarchyLevel !== "executive") {
        return res.status(403).json({ message: "Only admins and executives can manage permissions" });
      }
    }
    const perms = await storage.getPermissionsByUser(Number(req.params.userId));
    res.json(perms);
  });

  app.post("/api/admin/users/:userId/permissions", requireVirtualAccess("ADMIN", "manage_team", "EDIT"), async (req: Request, res: Response) => {
    try {
      const requestingUser = await storage.getUser(req.session.userId!);
      if (!requestingUser) return res.status(401).json({ message: "Unauthorized" });

      const isAdmin = requestingUser.role === "admin";
      if (!isAdmin) {
        const requesterNigerian = await storage.getNigerianTeamMemberByUserId(req.session.userId!);
        if (!requesterNigerian || requesterNigerian.hierarchyLevel !== "executive") {
          return res.status(403).json({ message: "Only admins and executives can manage permissions" });
        }
      }

      const userId = Number(req.params.userId);
      let { permissions: permList } = req.body;

      if (!isAdmin) {
        const requesterPerms = await storage.getPermissionsByUser(req.session.userId!);
        const allSections = await storage.getSections();
        const { SUBSECTIONS: SUB_DEFS } = await import("@shared/schema");

        const requesterAccessMap = new Map<string, string>();
        for (const rp of requesterPerms) {
          if (rp.sectionId && !rp.subsection && !rp.tableId) {
            requesterAccessMap.set(`section_${rp.sectionId}`, rp.accessLevel);
          } else if (rp.sectionId && rp.subsection) {
            requesterAccessMap.set(`section_${rp.sectionId}_sub_${rp.subsection}`, rp.accessLevel);
          } else if (!rp.sectionId && rp.subsection) {
            requesterAccessMap.set(`virtual_${rp.subsection}`, rp.accessLevel);
          }
        }

        const hasAccess = (key: string): boolean => {
          const level = requesterAccessMap.get(key);
          return !!level && level !== "NONE";
        };

        const getEffectiveLevel = (key: string): string => {
          return requesterAccessMap.get(key) || "NONE";
        };

        const capLevel = (requested: string, maxLevel: string): string => {
          if (maxLevel === "NONE") return "NONE";
          if (maxLevel === "VIEW" && requested === "EDIT") return "VIEW";
          return requested;
        };

        permList = permList.filter((p: any) => {
          if (p.sectionId && p.subsection) {
            const subKey = `section_${p.sectionId}_sub_${p.subsection}`;
            const effectiveSub = getEffectiveLevel(subKey);
            if (effectiveSub === "NONE") return false;
            p.accessLevel = capLevel(p.accessLevel, effectiveSub);
            return true;
          } else if (!p.sectionId && p.subsection) {
            const virtualKey = `virtual_${p.subsection}`;
            const directLevel = getEffectiveLevel(virtualKey);
            if (directLevel === "NONE") return false;
            p.accessLevel = capLevel(p.accessLevel, directLevel);
            return true;
          }
          return false;
        });
      }

      await storage.deletePermissionsByUser(userId);

      const results = [];
      for (const p of permList) {
        const perm = await storage.setPermission({
          userId,
          sectionId: p.sectionId || null,
          tableId: p.tableId || null,
          subsection: p.subsection || null,
          accessLevel: p.accessLevel,
        });
        results.push(perm);
      }

      res.json(results);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/admin/users/:userId/username", requireVirtualAccess("ADMIN", "manage_team", "EDIT"), async (req: Request, res: Response) => {
    try {
      const userId = Number(req.params.userId);
      const { username } = req.body;
      if (!username || typeof username !== "string" || !username.trim()) {
        return res.status(400).json({ message: "Username is required" });
      }
      const cleaned = username.trim().toLowerCase().replace(/\s+/g, "");
      if (cleaned.length < 2) {
        return res.status(400).json({ message: "Username must be at least 2 characters" });
      }
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });
      if (user.role === "admin") return res.status(400).json({ message: "Cannot change admin username" });
      const existing = await storage.getUserByUsername(cleaned);
      if (existing && existing.id !== userId) {
        return res.status(409).json({ message: "Username already taken" });
      }
      await db.update(users).set({ username: cleaned }).where(eq(users.id, userId));
      res.json({ id: userId, username: cleaned });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/admin/users/:userId/sales-staff", requireVirtualAccess("ADMIN", "manage_team", "EDIT"), async (req: Request, res: Response) => {
    try {
      const userId = Number(req.params.userId);
      const { isSalesStaff } = req.body;
      if (typeof isSalesStaff !== "boolean") {
        return res.status(400).json({ message: "isSalesStaff must be a boolean" });
      }
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });
      await db.update(users).set({ isSalesStaff }).where(eq(users.id, userId));
      res.json({ id: userId, isSalesStaff });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/admin/users/:userId/position", requireVirtualAccess("ADMIN", "manage_team", "EDIT"), async (req: Request, res: Response) => {
    try {
      const userId = Number(req.params.userId);
      const { position, positionCustomTitle, teamRegion } = req.body;
      if (typeof position !== "string") {
        return res.status(400).json({ message: "Position is required" });
      }
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });

      if (position === "") {
        await db.update(users).set({
          position: "",
          positionCustomTitle: null,
          positionAssignedBy: req.session.userId!,
          positionAssignedAt: new Date(),
        }).where(eq(users.id, userId));
        const nigerianMember = await storage.getNigerianTeamMemberByUserId(userId);
        if (nigerianMember) {
          await db.update(nigerianTeamMembers).set({ position: "" }).where(eq(nigerianTeamMembers.userId, userId));
        }
        return res.json({ id: userId, position: "", positionCustomTitle: null });
      }

      const region = teamRegion === "nigerian" ? "nigerian" : "us" as "us" | "nigerian";
      if (!isValidPosition(position, region)) {
        return res.status(400).json({ message: `Invalid position "${position}" for region "${region}"` });
      }

      if (position === "Retainer Staff" && (!positionCustomTitle || !positionCustomTitle.trim())) {
        return res.status(400).json({ message: "Custom title is required for Retainer Staff position" });
      }

      const updateData: any = {
        position,
        positionCustomTitle: position === "Retainer Staff" ? positionCustomTitle.trim() : null,
        positionAssignedBy: req.session.userId!,
        positionAssignedAt: new Date(),
      };
      await db.update(users).set(updateData).where(eq(users.id, userId));

      const nigerianMember = await storage.getNigerianTeamMemberByUserId(userId);
      if (nigerianMember) {
        await db.update(nigerianTeamMembers).set({ position }).where(eq(nigerianTeamMembers.userId, userId));
      }

      res.json({ id: userId, position, positionCustomTitle: updateData.positionCustomTitle });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/admin/users/positions", requireAdmin, async (req: Request, res: Response) => {
    try {
      const allUsers = await storage.getAllUsers();
      const nonAdminUsers = allUsers.filter(u => u.role !== "admin");
      const result = [];
      for (const u of nonAdminUsers) {
        const nigerianMember = await storage.getNigerianTeamMemberByUserId(u.id);
        const teamRegion = nigerianMember ? "nigerian" : "us";
        let assignerName: string | null = null;
        if (u.positionAssignedBy) {
          const assigner = await storage.getUser(u.positionAssignedBy);
          assignerName = assigner?.name || null;
        }
        result.push({
          id: u.id,
          username: u.username,
          name: u.name,
          role: u.role,
          position: u.position,
          positionCustomTitle: u.positionCustomTitle || null,
          positionAssignedBy: u.positionAssignedBy || null,
          positionAssignedByName: assignerName,
          positionAssignedAt: u.positionAssignedAt || null,
          teamRegion,
        });
      }
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/admin/users/:userId/role", requireVirtualAccess("ADMIN", "manage_team", "EDIT"), async (req: Request, res: Response) => {
    try {
      const updated = await storage.updateUserRole(Number(req.params.userId), req.body.role);
      if (!updated) return res.status(404).json({ message: "User not found" });
      res.json({ id: updated.id, username: updated.username, name: updated.name, role: updated.role });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/admin/users/:userId/appointment-setter-leader", requireAdmin, async (req: Request, res: Response) => {
    try {
      const userId = Number(req.params.userId);
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });
      const { isAppointmentSetterLeader } = req.body;
      if (typeof isAppointmentSetterLeader !== "boolean") {
        return res.status(400).json({ message: "isAppointmentSetterLeader must be a boolean" });
      }
      if (isAppointmentSetterLeader) {
        await db.update(users).set({ isAppointmentSetterLeader: false }).where(eq(users.isAppointmentSetterLeader, true));
      }
      await db.update(users).set({ isAppointmentSetterLeader }).where(eq(users.id, userId));
      const updated = await storage.getUser(userId);
      res.json({ id: updated!.id, username: updated!.username, name: updated!.name, isAppointmentSetterLeader: updated!.isAppointmentSetterLeader });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/nigerian-team/:memberId/appointment-setter-leader", requireAdmin, async (req: Request, res: Response) => {
    try {
      const memberId = Number(req.params.memberId);
      const member = await storage.getNigerianTeamMember(memberId);
      if (!member) return res.status(404).json({ message: "Nigerian team member not found" });
      const { isAppointmentSetterLeader } = req.body;
      if (typeof isAppointmentSetterLeader !== "boolean") {
        return res.status(400).json({ message: "isAppointmentSetterLeader must be a boolean" });
      }
      if (isAppointmentSetterLeader) {
        await db.update(nigerianTeamMembers).set({ isAppointmentSetterLeader: false }).where(eq(nigerianTeamMembers.isAppointmentSetterLeader, true));
      }
      const [updated] = await db.update(nigerianTeamMembers).set({ isAppointmentSetterLeader }).where(eq(nigerianTeamMembers.id, memberId)).returning();
      res.json({ id: updated.id, name: updated.name, isAppointmentSetterLeader: updated.isAppointmentSetterLeader });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/admin/users/:userId", requireVirtualAccess("ADMIN", "manage_team", "EDIT"), async (req: Request, res: Response) => {
    try {
      const userId = Number(req.params.userId);
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });
      if (user.role === "admin") return res.status(400).json({ message: "Cannot delete an admin" });
      await storage.deleteUser(userId);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/admin/users/:userId/switch-to-nigerian", requireVirtualAccess("ADMIN", "manage_team", "EDIT"), async (req: Request, res: Response) => {
    try {
      const userId = Number(req.params.userId);
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });
      if (user.role === "admin") return res.status(400).json({ message: "Cannot switch an admin" });
      if (user.firedAt) return res.status(400).json({ message: "User is already fired" });

      const { salary, address, city, state, phone, email, birthday, startDate, notes, position } = req.body;
      const member = await storage.createNigerianTeamMember({
        userId,
        name: user.name,
        position: position || "",
        salary: salary ?? 0,
        address: address || null,
        city: city || null,
        state: state || null,
        phone: phone || null,
        email: email || null,
        birthday: birthday || null,
        startDate: startDate || null,
        notes: notes || null,
      });

      res.json({ nigerianMember: { id: member.id, name: member.name }, userId });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/admin/users/:userId/fire", requireVirtualAccess("ADMIN", "manage_team", "EDIT"), async (req: Request, res: Response) => {
    try {
      const userId = Number(req.params.userId);
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });
      if (user.role === "admin") return res.status(400).json({ message: "Cannot fire an admin" });
      if (user.firedAt) return res.status(400).json({ message: "User is already fired" });
      const perms = await storage.getPermissionsByUser(userId);
      const snapshot = perms.map(p => ({ sectionId: p.sectionId, tableId: p.tableId, accessLevel: p.accessLevel, subsection: p.subsection }));
      const fired = await storage.fireUser(userId, snapshot);
      res.json({ id: fired!.id, username: fired!.username, name: fired!.name, firedAt: fired!.firedAt });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/admin/users/:userId/reinstate", requireVirtualAccess("ADMIN", "manage_team", "EDIT"), async (req: Request, res: Response) => {
    try {
      const userId = Number(req.params.userId);
      const result = await storage.reinstateUser(userId);
      if (!result) return res.status(404).json({ message: "User not found or not fired" });
      if (result.permissions && Array.isArray(result.permissions)) {
        for (const p of result.permissions) {
          await storage.setPermission({ userId, sectionId: p.sectionId, tableId: p.tableId, accessLevel: p.accessLevel, subsection: p.subsection });
        }
      }
      res.json({ id: result.user.id, username: result.user.username, name: result.user.name, role: result.user.role });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/admin/fired-users", requireVirtualAccess("ADMIN", "fired_members", "VIEW"), async (_req: Request, res: Response) => {
    const fired = await storage.getFiredUsers();
    res.json(fired.map(u => ({ id: u.id, username: u.username, name: u.name, role: u.role, createdAt: u.createdAt, firedAt: u.firedAt })));
  });

  app.get("/api/nigerian-team/fired", requireVirtualAccess("ADMIN", "fired_members", "VIEW"), async (_req: Request, res: Response) => {
    const fired = await storage.getFiredNigerianTeamMembers();
    res.json(fired);
  });

  app.post("/api/nigerian-team/:id/fire", requireVirtualAccess("ADMIN", "nigerian_team", "EDIT"), async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const member = await storage.getNigerianTeamMember(id);
      if (!member) return res.status(404).json({ message: "Member not found" });
      if (member.firedAt) return res.status(400).json({ message: "Member is already fired" });
      const requestingUser = await storage.getUser(req.session.userId!);
      if (requestingUser?.role !== "admin") {
        const requesterNg = await storage.getNigerianTeamMemberByUserId(req.session.userId!);
        const HR: Record<string, number> = { agent: 0, commander: 1, executive: 2 };
        if ((HR[requesterNg?.hierarchyLevel || "agent"] ?? 0) <= (HR[member.hierarchyLevel || "agent"] ?? 0)) {
          return res.status(403).json({ message: "You can only fire members below your hierarchy level" });
        }
      }
      const fired = await storage.fireNigerianTeamMember(id);
      res.json(fired);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/nigerian-team/:id/reinstate", requireVirtualAccess("ADMIN", "nigerian_team", "EDIT"), async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const reinstated = await storage.reinstateNigerianTeamMember(id);
      if (!reinstated) return res.status(404).json({ message: "Member not found" });
      res.json(reinstated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // =================== NIGERIAN TEAM ROUTES ===================

  let cachedRate: { rate: number; fetchedAt: number } | null = null;

  app.get("/api/exchange-rate/ngn-usd", requireAuth, async (_req: Request, res: Response) => {
    try {
      if (cachedRate && Date.now() - cachedRate.fetchedAt < 3600000) {
        return res.json({ rate: cachedRate.rate, cached: true });
      }
      const resp = await fetch("https://open.er-api.com/v6/latest/NGN");
      if (!resp.ok) throw new Error("Failed to fetch exchange rate");
      const data = await resp.json() as any;
      const rate = data.rates?.USD;
      if (!rate) throw new Error("USD rate not found");
      cachedRate = { rate, fetchedAt: Date.now() };
      res.json({ rate, cached: false });
    } catch (err: any) {
      if (cachedRate) {
        return res.json({ rate: cachedRate.rate, cached: true, error: err.message });
      }
      res.status(500).json({ message: "Unable to fetch exchange rate: " + err.message });
    }
  });

  app.get("/api/nigerian-team", requireVirtualAccess("ADMIN", "nigerian_team", "VIEW"), async (req: Request, res: Response) => {
    const members = await storage.getNigerianTeamMembers();
    const requestingUser = await storage.getUser(req.session.userId!);
    if (requestingUser?.role === "admin") {
      return res.json({ members, requesterHierarchy: "admin" });
    }
    const requesterNigerian = await storage.getNigerianTeamMemberByUserId(req.session.userId!);
    const requesterLevel = requesterNigerian?.hierarchyLevel || "agent";

    const HIERARCHY_RANK: Record<string, number> = { agent: 0, commander: 1, executive: 2 };
    const requesterRank = HIERARCHY_RANK[requesterLevel] ?? 0;

    const filtered = members.map(m => {
      const memberRank = HIERARCHY_RANK[m.hierarchyLevel || "agent"] ?? 0;
      const isSelf = requesterNigerian && m.id === requesterNigerian.id;
      if (isSelf) return m;
      if (memberRank > requesterRank) {
        return {
          ...m,
          salary: null,
          address: null,
          city: null,
          state: null,
          phone: null,
          email: null,
          position: null,
          notes: null,
          startDate: null,
          birthday: null,
        };
      }
      if (memberRank === requesterRank) {
        return {
          ...m,
          salary: null,
          address: null,
          city: null,
          state: null,
          notes: null,
        };
      }
      return m;
    });
    res.json({ members: filtered, requesterHierarchy: requesterLevel });
  });

  app.get("/api/nigerian-team/:id", requireVirtualAccess("ADMIN", "nigerian_team", "VIEW"), async (req: Request, res: Response) => {
    const member = await storage.getNigerianTeamMember(Number(req.params.id));
    if (!member) return res.status(404).json({ message: "Member not found" });
    const requestingUser = await storage.getUser(req.session.userId!);
    if (requestingUser?.role === "admin") {
      return res.json(member);
    }
    const requesterNigerian = await storage.getNigerianTeamMemberByUserId(req.session.userId!);
    const requesterLevel = requesterNigerian?.hierarchyLevel || "agent";
    const HIERARCHY_RANK: Record<string, number> = { agent: 0, commander: 1, executive: 2 };
    const requesterRank = HIERARCHY_RANK[requesterLevel] ?? 0;
    const memberRank = HIERARCHY_RANK[member.hierarchyLevel || "agent"] ?? 0;
    const isSelf = requesterNigerian && member.id === requesterNigerian.id;
    if (!isSelf && memberRank > requesterRank) {
      return res.json({
        ...member,
        salary: null,
        address: null,
        city: null,
        state: null,
        phone: null,
        email: null,
        position: null,
        notes: null,
        startDate: null,
        birthday: null,
      });
    }
    if (!isSelf && memberRank === requesterRank) {
      return res.json({
        ...member,
        salary: null,
        address: null,
        city: null,
        state: null,
        notes: null,
      });
    }
    res.json(member);
  });

  app.post("/api/nigerian-team", requireVirtualAccess("ADMIN", "nigerian_team", "EDIT"), async (req: Request, res: Response) => {
    try {
      if (req.body.position) {
        if (!isValidPosition(req.body.position, "nigerian")) {
          return res.status(400).json({ message: `Invalid position "${req.body.position}" for Nigerian team` });
        }
        if (req.body.position === "Retainer Staff" && (!req.body.positionCustomTitle || !req.body.positionCustomTitle.trim())) {
          return res.status(400).json({ message: "Retainer Staff requires a custom position title" });
        }
      }
      const { positionCustomTitle: _pct, ...nigerianData } = req.body;
      const member = await storage.createNigerianTeamMember(nigerianData);
      res.json(member);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/nigerian-team/:id", requireVirtualAccess("ADMIN", "nigerian_team", "EDIT"), async (req: Request, res: Response) => {
    try {
      const target = await storage.getNigerianTeamMember(Number(req.params.id));
      if (!target) return res.status(404).json({ message: "Member not found" });
      const requestingUser = await storage.getUser(req.session.userId!);
      if (requestingUser?.role !== "admin") {
        const requesterNg = await storage.getNigerianTeamMemberByUserId(req.session.userId!);
        const HR: Record<string, number> = { agent: 0, commander: 1, executive: 2 };
        if ((HR[requesterNg?.hierarchyLevel || "agent"] ?? 0) <= (HR[target.hierarchyLevel || "agent"] ?? 0)) {
          return res.status(403).json({ message: "You can only edit members below your hierarchy level" });
        }
      }
      if (req.body.position !== undefined) {
        const pos = req.body.position;
        if (pos !== "" && !isValidPosition(pos, "nigerian")) {
          return res.status(400).json({ message: `Invalid position "${pos}" for Nigerian team` });
        }
        if (pos === "Retainer Staff" && (!req.body.positionCustomTitle || !req.body.positionCustomTitle.trim())) {
          return res.status(400).json({ message: "Retainer Staff requires a custom position title" });
        }
      }
      const { positionCustomTitle: _pct, ...nigerianData } = req.body;
      const updated = await storage.updateNigerianTeamMember(Number(req.params.id), nigerianData);
      if (!updated) return res.status(404).json({ message: "Member not found" });
      if (req.body.name && updated.userId) {
        await db.update(users).set({ name: req.body.name }).where(eq(users.id, updated.userId));
      }
      if (req.body.position !== undefined && updated.userId) {
        const positionUpdate: any = { position: req.body.position };
        positionUpdate.positionCustomTitle = req.body.position === "Retainer Staff"
          ? (req.body.positionCustomTitle || null)
          : null;
        await db.update(users).set(positionUpdate).where(eq(users.id, updated.userId));
      }
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/nigerian-team/:id", requireVirtualAccess("ADMIN", "nigerian_team", "EDIT"), async (req: Request, res: Response) => {
    try {
      const target = await storage.getNigerianTeamMember(Number(req.params.id));
      if (!target) return res.json({ success: true });
      const requestingUser = await storage.getUser(req.session.userId!);
      if (requestingUser?.role !== "admin") {
        const requesterNg = await storage.getNigerianTeamMemberByUserId(req.session.userId!);
        const HR: Record<string, number> = { agent: 0, commander: 1, executive: 2 };
        if ((HR[requesterNg?.hierarchyLevel || "agent"] ?? 0) <= (HR[target.hierarchyLevel || "agent"] ?? 0)) {
          return res.status(403).json({ message: "You can only delete members below your hierarchy level" });
        }
      }
      await storage.deleteNigerianTeamMember(Number(req.params.id));
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // =================== SETTER FEEDBACK & COMMAND CENTER ROUTES ===================

  app.post("/api/setter-feedback", requireAuth, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user) return res.status(401).json({ message: "Unauthorized" });
      const isAdmin = user.role === "admin";
      const ngMember = await storage.getNigerianTeamMemberByUserId(user.id);
      const isLeader = ngMember?.isAppointmentSetterLeader || false;
      if (!isAdmin && !isLeader) {
        return res.status(403).json({ message: "Only the appointment setter leader or admin can give feedback" });
      }
      const { targetType, targetId, toUserId, feedback: feedbackText } = req.body;
      if (!targetType || !targetId || !toUserId || !feedbackText?.trim()) {
        return res.status(400).json({ message: "targetType, targetId, toUserId, and feedback are required" });
      }
      const [created] = await db.insert(setterFeedback).values({
        fromUserId: user.id,
        toUserId,
        targetType,
        targetId,
        feedback: feedbackText.trim(),
      }).returning();

      const notification = await storage.createNotification({
        userId: toUserId,
        type: "setter_feedback",
        title: "New Feedback from Leader",
        message: `${user.name} left feedback on your ${targetType === "booking" ? "booking" : "daily stats"}`,
        link: "/sales/appointments",
      });
      broadcastNotification(toUserId, {
        id: notification.id,
        type: notification.type,
        title: notification.title,
        message: notification.message,
        link: notification.link || undefined,
      });

      res.json(created);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/setter-feedback/mine", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const feedbackList = await db.select().from(setterFeedback)
        .where(eq(setterFeedback.toUserId, userId))
        .orderBy(desc(setterFeedback.createdAt));
      const userIds = [...new Set(feedbackList.map(f => f.fromUserId))];
      const allUsers = await storage.getAllUsers();
      const userMap = new Map(allUsers.map(u => [u.id, u.name]));
      res.json(feedbackList.map(f => ({
        ...f,
        fromUserName: userMap.get(f.fromUserId) || "Unknown",
      })));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/setter-feedback/by-target/:targetType/:targetId", requireAuth, async (req: Request, res: Response) => {
    try {
      const { targetType, targetId } = req.params;
      const feedbackList = await db.select().from(setterFeedback)
        .where(and(
          eq(setterFeedback.targetType, targetType),
          eq(setterFeedback.targetId, Number(targetId))
        ))
        .orderBy(desc(setterFeedback.createdAt));
      const allUsers = await storage.getAllUsers();
      const userMap = new Map(allUsers.map(u => [u.id, u.name]));
      res.json(feedbackList.map(f => ({
        ...f,
        fromUserName: userMap.get(f.fromUserId) || "Unknown",
      })));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/setter-feedback/:id/read", requireAuth, async (req: Request, res: Response) => {
    try {
      const [updated] = await db.update(setterFeedback)
        .set({ readAt: new Date() })
        .where(and(
          eq(setterFeedback.id, Number(req.params.id)),
          eq(setterFeedback.toUserId, req.session.userId!)
        ))
        .returning();
      if (!updated) return res.status(404).json({ message: "Feedback not found" });
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/setter-command-center", requireAuth, async (req: Request, res: Response) => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const [statsResult, bookingsResult, membersResult] = await Promise.all([
        db.execute(sql`
          SELECT 
            COALESCE(SUM(bookings), 0) as total_bookings,
            COALESCE(SUM(dials), 0) as total_dials,
            COALESCE(SUM(people_spoken_to), 0) as total_people_spoken_to,
            COALESCE(SUM(emails), 0) as total_emails,
            COALESCE(SUM(dm_names), 0) as total_dm_names,
            COALESCE(SUM(callbacks), 0) as total_callbacks,
            COALESCE(SUM(dms), 0) as total_dms,
            COALESCE(SUM(bookings + emails + dm_names + callbacks), 0) as total_deliverables
          FROM sales_appointment_daily_stats WHERE date = ${today}
        `),
        db.execute(sql`
          SELECT sb.*, u.name as created_by_name
          FROM sales_bookings sb
          LEFT JOIN users u ON sb.created_by_id = u.id
          WHERE DATE(sb.created_at) = ${today}
          ORDER BY sb.created_at DESC
        `),
        db.execute(sql`
          SELECT sam.id, sam.name, sam.active,
            COALESCE(sds.bookings, 0) as bookings,
            COALESCE(sds.dials, 0) as dials,
            COALESCE(sds.people_spoken_to, 0) as people_spoken_to,
            COALESCE(sds.emails, 0) as emails,
            COALESCE(sds.dm_names, 0) as dm_names,
            COALESCE(sds.callbacks, 0) as callbacks,
            COALESCE(sds.dms, 0) as dms,
            COALESCE(sds.bookings + sds.emails + sds.dm_names + sds.callbacks, 0) as deliverables
          FROM sales_appointment_members sam
          LEFT JOIN sales_appointment_daily_stats sds ON sds.member_id = sam.id AND sds.date = ${today}
          WHERE sam.active = true
          ORDER BY COALESCE(sds.bookings, 0) DESC, sam.name ASC
        `),
      ]);

      const totals = statsResult.rows?.[0] || {};
      res.json({
        totals: {
          bookings: Number(totals.total_bookings || 0),
          dials: Number(totals.total_dials || 0),
          peopleSpokenTo: Number(totals.total_people_spoken_to || 0),
          emails: Number(totals.total_emails || 0),
          dmNames: Number(totals.total_dm_names || 0),
          callbacks: Number(totals.total_callbacks || 0),
          dms: Number(totals.total_dms || 0),
          deliverables: Number(totals.total_deliverables || 0),
        },
        todayBookings: (bookingsResult.rows || []).map((b: any) => ({
          id: b.id,
          facilityName: b.facility_name,
          appSetterName: b.app_setter_name,
          walkthroughDate: b.walkthrough_date,
          walkthroughTime: b.walkthrough_time,
          status: b.status || "scheduled",
          createdAt: b.created_at,
          createdByName: b.created_by_name || "Unknown",
        })),
        members: (membersResult.rows || []).map((m: any) => ({
          id: m.id,
          name: m.name,
          bookings: Number(m.bookings || 0),
          dials: Number(m.dials || 0),
          peopleSpokenTo: Number(m.people_spoken_to || 0),
          emails: Number(m.emails || 0),
          dmNames: Number(m.dm_names || 0),
          callbacks: Number(m.callbacks || 0),
          dms: Number(m.dms || 0),
          deliverables: Number(m.deliverables || 0),
        })),
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // =================== COLLECTIONS ROUTES ===================

  app.get("/api/collections", requireAuth, async (req: Request, res: Response) => {
    const type = req.query.type as string | undefined;
    if (type) {
      const cols = await storage.getCollectionsByType(type);
      return res.json(cols);
    }
    const cols = await storage.getCollections();
    res.json(cols);
  });

  app.get("/api/collections/:id", requireAuth, async (req: Request, res: Response) => {
    const collection = await storage.getCollection(Number(req.params.id));
    if (!collection) return res.status(404).json({ message: "Collection not found" });
    res.json(collection);
  });

  app.post("/api/collections", requireAdmin, async (req: Request, res: Response) => {
    try {
      const { name, collectionType } = req.body;
      if (!name || !collectionType) {
        return res.status(400).json({ message: "Name and collection type are required" });
      }
      const collection = await storage.createCollection({
        name,
        collectionType,
        createdById: req.session.userId,
      });
      res.json(collection);
    } catch (err: any) {
      if (err.message?.includes("unique") || err.code === "23505") {
        return res.status(400).json({ message: "A collection with this name and type already exists" });
      }
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/collections/:id", requireAdmin, async (req: Request, res: Response) => {
    const updated = await storage.updateCollection(Number(req.params.id), req.body);
    if (!updated) return res.status(404).json({ message: "Collection not found" });
    res.json(updated);
  });

  app.delete("/api/collections/:id", requireAdmin, async (req: Request, res: Response) => {
    await storage.deleteCollection(Number(req.params.id));
    res.json({ ok: true });
  });

  app.get("/api/collections/:id/sheets", requireAuth, async (req: Request, res: Response) => {
    const collection = await storage.getCollection(Number(req.params.id));
    if (!collection) return res.status(404).json({ message: "Collection not found" });
    let sheets = await storage.getCollectionSheets(Number(req.params.id));

    const user = await storage.getUser(req.session.userId!);
    if (user?.role !== "admin") {
      const accessible = [];
      for (const t of sheets) {
        if (await checkTableAccess(req.session.userId!, t.id, "VIEW")) {
          accessible.push(t);
        }
      }
      sheets = accessible;
    }
    res.json(sheets);
  });

  app.post("/api/collections/:id/sheets", requireAdmin, async (req: Request, res: Response) => {
    try {
      const { tableId } = req.body;
      if (!tableId) return res.status(400).json({ message: "tableId is required" });

      const table = await storage.getTable(tableId);
      if (!table) return res.status(404).json({ message: "Table not found" });

      const section = await storage.getSection(table.sectionId);
      if (!section || section.sectionType !== "DATA_SHEETS") {
        return res.status(400).json({ message: "Only data sheets can be added to collections" });
      }

      const link = await storage.addSheetToCollection(Number(req.params.id), tableId, req.body.sortOrder);
      res.json(link);
    } catch (err: any) {
      if (err.message?.includes("unique") || err.code === "23505") {
        return res.status(400).json({ message: "Sheet is already in this collection" });
      }
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/collections/:collectionId/sheets/:tableId", requireAdmin, async (req: Request, res: Response) => {
    await storage.removeSheetFromCollection(Number(req.params.collectionId), Number(req.params.tableId));
    res.json({ ok: true });
  });

  app.get("/api/tables/:tableId/collections", requireAuth, async (req: Request, res: Response) => {
    const cols = await storage.getCollectionsForSheet(Number(req.params.tableId));
    res.json(cols);
  });

  const SENSITIVE_BILLING_FIELDS = ["billingCardholderName", "billingCardLast4", "billingCardType", "billingCardExpiration", "billingAddress", "billingNotes"];
  function stripSensitiveFields(account: any): any {
    const stripped = { ...account };
    for (const field of SENSITIVE_BILLING_FIELDS) {
      delete stripped[field];
    }
    return stripped;
  }

  app.get("/api/cleaning-accounts", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "accounts", "VIEW"))) return res.status(403).json({ message: "No access" });
    const accounts = await storage.getCleaningAccounts();
    const hasSensitive = await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "VIEW");
    res.json(hasSensitive ? accounts : accounts.map(stripSensitiveFields));
  });

  app.get("/api/cleaning-accounts/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "accounts", "VIEW"))) return res.status(403).json({ message: "No access" });
    const account = await storage.getCleaningAccount(Number(req.params.id));
    if (!account) return res.status(404).json({ message: "Account not found" });
    const hasSensitive = await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "VIEW");
    res.json(hasSensitive ? account : stripSensitiveFields(account));
  });

  app.post("/api/cleaning-accounts", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "accounts", "EDIT"))) return res.status(403).json({ message: "No access" });
    const parsed = insertCleaningAccountSchema.safeParse({ ...req.body, createdById: req.session.userId });
    if (!parsed.success) return res.status(400).json({ message: "Invalid data", errors: parsed.error.flatten() });
    const account = await storage.createCleaningAccount(parsed.data);
    const hasSensitive = await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "VIEW");
    res.status(201).json(hasSensitive ? account : stripSensitiveFields(account));
  });

  app.patch("/api/cleaning-accounts/:id", requireAuth, async (req: Request, res: Response) => {
    const hasAccountsEdit = await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "accounts", "EDIT");
    const hasManagePartnersEdit = await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "manage_partners", "EDIT");
    const bodyKeys = Object.keys(req.body);
    const isAssignmentOnlyUpdate = bodyKeys.every(k => ["partnerId", "assignedUserId"].includes(k));

    if (!hasAccountsEdit && !(hasManagePartnersEdit && isAssignmentOnlyUpdate)) {
      return res.status(403).json({ message: "No access" });
    }

    const allAccountFields = ["name", "address", "city", "state", "zip", "startDate", "grossRevenue",
      "laborCost", "frequency", "cleaningSchedule", "scopeNotes", "scopeOfWorkFile", "contactName", "contactEmail", "contactPhone",
      "pointOfContact", "buildingType", "status", "notes", "partnerId", "assignedUserId"];
    const billingFields = ["billingCardholderName", "billingCardLast4", "billingCardType", "billingCardExpiration", "billingAddress", "billingNotes"];
    const allowedFields = hasAccountsEdit ? allAccountFields : ["partnerId", "assignedUserId"];

    const unknownKeys = bodyKeys.filter(k => ![...allAccountFields, ...billingFields].includes(k));
    if (unknownKeys.length > 0) {
      return res.status(400).json({ message: "Invalid fields: " + unknownKeys.join(", ") });
    }

    const updates: Record<string, any> = {};
    for (const key of allowedFields) {
      if (key in req.body) updates[key] = req.body[key];
    }
    const hasBillingInBody = billingFields.some(f => f in req.body);
    if (hasBillingInBody) {
      const canEditSensitive = await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "EDIT");
      if (!canEditSensitive) return res.status(403).json({ message: "No access to edit sensitive billing details" });
      for (const key of billingFields) {
        if (key in req.body) updates[key] = req.body[key];
      }
    }
    if ("partnerId" in updates && updates.partnerId !== null) {
      const partnerId = Number(updates.partnerId);
      if (isNaN(partnerId)) return res.status(400).json({ message: "Invalid partner ID" });
      const partner = await storage.getPartner(partnerId);
      if (!partner) return res.status(400).json({ message: "Partner not found" });
      updates.assignedUserId = null;
    }
    if ("assignedUserId" in updates && updates.assignedUserId !== null) {
      const uid = Number(updates.assignedUserId);
      if (isNaN(uid)) return res.status(400).json({ message: "Invalid user ID" });
      const u = await storage.getUser(uid);
      if (!u) return res.status(400).json({ message: "User not found" });
      updates.partnerId = null;
    }
    if (("address" in updates || "city" in updates || "state" in updates || "zip" in updates)) {
      const currentAccount = await storage.getCleaningAccount(Number(req.params.id));
      const addr = updates.address || currentAccount?.address || "";
      const city = updates.city || currentAccount?.city || "";
      const st = updates.state || currentAccount?.state || "";
      const zip = updates.zip || currentAccount?.zip || "";
      const fullAddr = [addr, city, st, zip].filter(Boolean).join(", ");
      if (fullAddr) {
        try {
          const geoRes = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(fullAddr)}&key=${process.env.GOOGLE_MAPS_API_KEY || ""}`);
          const geoData = await geoRes.json();
          if (geoData.status === "OK" && geoData.results?.[0]) {
            updates.latitude = geoData.results[0].geometry.location.lat;
            updates.longitude = geoData.results[0].geometry.location.lng;
          }
        } catch {}
      }
    }
    const account = await storage.updateCleaningAccount(Number(req.params.id), updates);
    if (!account) return res.status(404).json({ message: "Account not found" });
    const hasSensitive = await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "VIEW");
    res.json(hasSensitive ? account : stripSensitiveFields(account));
  });

  app.post("/api/cleaning-accounts/:id/geocode", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "accounts", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const account = await storage.getCleaningAccount(Number(req.params.id));
      if (!account) return res.status(404).json({ message: "Account not found" });
      const fullAddr = [account.address, account.city, account.state, account.zip].filter(Boolean).join(", ");
      if (!fullAddr) return res.status(400).json({ message: "No address to geocode" });
      const geoRes = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(fullAddr)}&key=${process.env.GOOGLE_MAPS_API_KEY || ""}`);
      const geoData = await geoRes.json();
      if (geoData.status !== "OK" || !geoData.results?.[0]) return res.status(400).json({ message: "Could not geocode address" });
      const lat = geoData.results[0].geometry.location.lat;
      const lng = geoData.results[0].geometry.location.lng;
      const updated = await storage.updateCleaningAccount(account.id, { latitude: lat, longitude: lng });
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/cleaning-accounts/geocode-all", requireAuth, async (req: Request, res: Response) => {
    const user = await storage.getUser(req.session.userId!);
    if (!user || user.role !== "admin") return res.status(403).json({ message: "Admin only" });
    try {
      const accounts = await storage.getCleaningAccounts();
      const toGeocode = accounts.filter(a => !a.latitude && (a.address || a.city));
      let success = 0;
      for (const account of toGeocode) {
        const fullAddr = [account.address, account.city, account.state, account.zip].filter(Boolean).join(", ");
        if (!fullAddr) continue;
        try {
          const geoRes = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(fullAddr)}&key=${process.env.GOOGLE_MAPS_API_KEY || ""}`);
          const geoData = await geoRes.json();
          if (geoData.status === "OK" && geoData.results?.[0]) {
            await storage.updateCleaningAccount(account.id, {
              latitude: geoData.results[0].geometry.location.lat,
              longitude: geoData.results[0].geometry.location.lng,
            });
            success++;
          }
        } catch {}
      }
      res.json({ geocoded: success, total: toGeocode.length });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/cleaning-accounts/:id/call-logs", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "accounts", "VIEW"))) return res.status(403).json({ message: "No access" });
    const accountId = Number(req.params.id);
    const calls = await db.select().from(ringcentralCallLogs)
      .where(eq(ringcentralCallLogs.linkedAccountId, accountId))
      .orderBy(sql`${ringcentralCallLogs.startTime} DESC NULLS LAST`);
    res.json(calls);
  });

  app.delete("/api/cleaning-accounts/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "accounts", "EDIT"))) return res.status(403).json({ message: "No access" });
    await storage.deleteCleaningAccount(Number(req.params.id));
    res.json({ success: true });
  });

  const scopeUploadDir = path.join(process.cwd(), "uploads", "scope-of-work");
  if (!fs.existsSync(scopeUploadDir)) {
    fs.mkdirSync(scopeUploadDir, { recursive: true });
  }

  app.post("/api/cleaning-accounts/:id/scope-pdf", requireAuth, upload.single("file"), async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "accounts", "EDIT"))) return res.status(403).json({ message: "No access" });
    const accountId = Number(req.params.id);
    const account = await storage.getCleaningAccount(accountId);
    if (!account) return res.status(404).json({ message: "Account not found" });
    if (!req.file) return res.status(400).json({ message: "No file uploaded" });
    if (req.file.mimetype !== "application/pdf") return res.status(400).json({ message: "Only PDF files are accepted" });

    if (account.scopeOfWorkFile) {
      const oldPath = path.join(scopeUploadDir, account.scopeOfWorkFile);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }

    const filename = `${accountId}_${Date.now()}_${req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    fs.writeFileSync(path.join(scopeUploadDir, filename), req.file.buffer);

    await storage.updateCleaningAccount(accountId, { scopeOfWorkFile: filename });
    res.json({ filename });
  });

  app.get("/api/cleaning-accounts/:id/scope-pdf", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "accounts", "VIEW"))) return res.status(403).json({ message: "No access" });
    const accountId = Number(req.params.id);
    const account = await storage.getCleaningAccount(accountId);
    if (!account || !account.scopeOfWorkFile) return res.status(404).json({ message: "No scope of work file" });

    const filePath = path.join(scopeUploadDir, account.scopeOfWorkFile);
    if (!fs.existsSync(filePath)) return res.status(404).json({ message: "File not found" });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${account.scopeOfWorkFile}"`);
    fs.createReadStream(filePath).pipe(res);
  });

  app.delete("/api/cleaning-accounts/:id/scope-pdf", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "accounts", "EDIT"))) return res.status(403).json({ message: "No access" });
    const accountId = Number(req.params.id);
    const account = await storage.getCleaningAccount(accountId);
    if (!account || !account.scopeOfWorkFile) return res.status(404).json({ message: "No file to delete" });

    const filePath = path.join(scopeUploadDir, account.scopeOfWorkFile);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);

    await storage.updateCleaningAccount(accountId, { scopeOfWorkFile: null });
    res.json({ success: true });
  });

  // ==================== BILLING ====================

  async function requireAdminRole(req: Request, res: Response): Promise<boolean> {
    const u = await storage.getUser(req.session.userId!);
    if (!u || u.role !== "admin") {
      res.status(403).json({ message: "Admin access required" });
      return false;
    }
    return true;
  }

  app.get("/api/stripe/config", requireAuth, async (req: Request, res: Response) => {
    const hasView = await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "VIEW");
    const hasEdit = await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "EDIT");
    if (!hasView && !hasEdit) return res.status(403).json({ message: "No access" });
    res.json({ publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || "" });
  });

  app.post("/api/cleaning-accounts/:id/stripe-customer", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const account = await storage.getCleaningAccount(Number(req.params.id));
      if (!account) return res.status(404).json({ message: "Account not found" });
      if (account.stripeCustomerId) return res.json({ customerId: account.stripeCustomerId });
      const customerId = await createStripeCustomer(account.id, account.name, account.contactEmail);
      res.json({ customerId });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/cleaning-accounts/:id/setup-intent", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const account = await storage.getCleaningAccount(Number(req.params.id));
      if (!account) return res.status(404).json({ message: "Account not found" });
      let customerId = account.stripeCustomerId;
      if (!customerId) {
        customerId = await createStripeCustomer(account.id, account.name, account.contactEmail);
      }
      const setupIntent = await createSetupIntent(customerId);
      res.json({ clientSecret: setupIntent.client_secret, customerId });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/cleaning-accounts/:id/payment-methods", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "VIEW"))) return res.status(403).json({ message: "No access" });
    try {
      const account = await storage.getCleaningAccount(Number(req.params.id));
      if (!account || !account.stripeCustomerId) return res.json([]);
      const methods = await getPaymentMethods(account.stripeCustomerId);
      res.json(methods.map(m => ({
        id: m.id,
        brand: m.card?.brand,
        last4: m.card?.last4,
        expMonth: m.card?.exp_month,
        expYear: m.card?.exp_year,
        postalCode: m.billing_details?.address?.postal_code || null,
      })));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/cleaning-accounts/:id/payment-methods", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const account = await storage.getCleaningAccount(Number(req.params.id));
      if (!account) return res.status(404).json({ message: "Account not found" });
      let customerId = account.stripeCustomerId;
      if (!customerId) {
        customerId = await createStripeCustomer(account.id, account.name, account.contactEmail);
      }
      const { paymentMethodId } = req.body;
      if (!paymentMethodId) return res.status(400).json({ message: "Payment method ID required" });
      const pm = await attachPaymentMethod(customerId, paymentMethodId);
      res.json({
        id: pm.id,
        brand: pm.card?.brand,
        last4: pm.card?.last4,
        expMonth: pm.card?.exp_month,
        expYear: pm.card?.exp_year,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/payment-methods/:pmId", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      await removePaymentMethod(req.params.pmId);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/cleaning-accounts/:id/billing-schedule", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "VIEW"))) return res.status(403).json({ message: "No access" });
    try {
      const accountId = Number(req.params.id);
      const schedules = await db.select().from(billingSchedules).where(eq(billingSchedules.accountId, accountId));
      res.json(schedules);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/cleaning-accounts/:id/billing-schedule", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const accountId = Number(req.params.id);
      const { amount, scheduleType, scheduleDay, scheduleDayOfWeek, scheduleWeekOrdinal } = req.body;
      if (!amount || !scheduleType) return res.status(400).json({ message: "Amount and schedule type required" });

      const nextDate = getNextBillingDate(scheduleType, scheduleDay, scheduleDayOfWeek, scheduleWeekOrdinal);

      const [schedule] = await db.insert(billingSchedules).values({
        accountId,
        amount: Number(amount),
        scheduleType,
        scheduleDay: scheduleDay ?? null,
        scheduleDayOfWeek: scheduleDayOfWeek ?? null,
        scheduleWeekOrdinal: scheduleWeekOrdinal ?? null,
        nextBillingDate: nextDate,
        active: true,
      }).returning();
      res.status(201).json(schedule);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/billing-schedules/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const scheduleId = Number(req.params.id);
      const { amount, scheduleType, scheduleDay, scheduleDayOfWeek, scheduleWeekOrdinal, active } = req.body;
      const updates: any = { updatedAt: new Date() };
      if (amount !== undefined) updates.amount = Number(amount);
      if (active !== undefined) updates.active = active;
      if (scheduleType !== undefined) {
        updates.scheduleType = scheduleType;
        updates.scheduleDay = scheduleDay ?? null;
        updates.scheduleDayOfWeek = scheduleDayOfWeek ?? null;
        updates.scheduleWeekOrdinal = scheduleWeekOrdinal ?? null;
        updates.nextBillingDate = getNextBillingDate(scheduleType, scheduleDay, scheduleDayOfWeek, scheduleWeekOrdinal);
      }
      const [updated] = await db.update(billingSchedules).set(updates).where(eq(billingSchedules.id, scheduleId)).returning();
      if (!updated) return res.status(404).json({ message: "Schedule not found" });
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/billing-schedules/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const [deleted] = await db.delete(billingSchedules).where(eq(billingSchedules.id, Number(req.params.id))).returning();
      if (!deleted) return res.status(404).json({ message: "Schedule not found" });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/cleaning-accounts/:id/billing-history", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "VIEW"))) return res.status(403).json({ message: "No access" });
    try {
      const accountId = Number(req.params.id);
      const history = await db.select().from(billingHistory).where(eq(billingHistory.accountId, accountId)).orderBy(billingHistory.billedAt);
      res.json(history);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/cleaning-accounts/:id/charge", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "sensitive_details", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const accountId = Number(req.params.id);
      const { amount, notes } = req.body;
      if (!amount || Number(amount) <= 0) return res.status(400).json({ message: "Valid amount required" });
      const result = await chargeAccount(accountId, Number(amount), null, notes);
      if (result.success) {
        res.json({ success: true, historyId: result.historyId });
      } else {
        res.status(400).json({ success: false, message: result.error, historyId: result.historyId });
      }
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ==================== END BILLING ====================

  app.get("/api/partners", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "partners", "VIEW"))) return res.status(403).json({ message: "No access" });
    const partnersList = await storage.getPartners();
    const questionnaires = await storage.getPartnerQuestionnaires();
    const qByUserId = new Map(questionnaires.map(q => [q.userId, q.status]));
    const enriched = partnersList.map(p => ({
      ...p,
      questionnaireStatus: p.userId ? (qByUserId.get(p.userId) || "not_started") : "not_started",
    }));
    res.json(enriched);
  });

  app.get("/api/partners/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "partners", "VIEW"))) return res.status(403).json({ message: "No access" });
    const partner = await storage.getPartner(Number(req.params.id));
    if (!partner) return res.status(404).json({ message: "Partner not found" });
    res.json(partner);
  });

  app.post("/api/partners", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "partners", "EDIT"))) return res.status(403).json({ message: "No access" });
    const parsed = insertPartnerSchema.safeParse({ ...req.body, createdById: req.session.userId });
    if (!parsed.success) return res.status(400).json({ message: "Invalid data", errors: parsed.error.flatten() });
    const partner = await storage.createPartner(parsed.data);
    res.status(201).json(partner);
  });

  app.patch("/api/partners/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "partners", "EDIT"))) return res.status(403).json({ message: "No access" });
    const allowedFields = ["name", "phone", "email", "region", "status", "startDate", "payRate", "notes"];
    const updates: Record<string, any> = {};
    for (const key of allowedFields) {
      if (key in req.body) updates[key] = req.body[key];
    }
    const partner = await storage.updatePartner(Number(req.params.id), updates);
    if (!partner) return res.status(404).json({ message: "Partner not found" });
    res.json(partner);
  });

  app.get("/api/partners/:id/call-logs", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "partners", "VIEW"))) return res.status(403).json({ message: "No access" });
    const partnerId = Number(req.params.id);
    const calls = await db.select().from(ringcentralCallLogs)
      .where(eq(ringcentralCallLogs.linkedPartnerId, partnerId))
      .orderBy(sql`${ringcentralCallLogs.startTime} DESC NULLS LAST`);
    res.json(calls);
  });

  app.delete("/api/partners/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "partners", "EDIT"))) return res.status(403).json({ message: "No access" });
    await storage.deletePartner(Number(req.params.id));
    res.json({ success: true });
  });

  app.get("/api/complaints", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "complaints", "VIEW"))) return res.status(403).json({ message: "No access" });
    const complaintsList = await storage.getComplaints();
    res.json(complaintsList);
  });

  app.get("/api/complaints/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "complaints", "VIEW"))) return res.status(403).json({ message: "No access" });
    const complaint = await storage.getComplaint(Number(req.params.id));
    if (!complaint) return res.status(404).json({ message: "Complaint not found" });
    res.json(complaint);
  });

  app.post("/api/complaints", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "complaints", "EDIT"))) return res.status(403).json({ message: "No access" });
    const parsed = insertComplaintSchema.safeParse({ ...req.body, createdById: req.session.userId });
    if (!parsed.success) return res.status(400).json({ message: "Invalid data", errors: parsed.error.flatten() });
    const complaint = await storage.createComplaint(parsed.data);
    res.status(201).json(complaint);
  });

  app.patch("/api/complaints/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "complaints", "EDIT"))) return res.status(403).json({ message: "No access" });
    const allowedFields = ["dateOfComplaint", "accountId", "accountName", "partnerId", "partnerName",
      "complaintType", "severity", "description", "status", "resolutionNotes"];
    const updates: Record<string, any> = {};
    for (const key of allowedFields) {
      if (key in req.body) updates[key] = req.body[key];
    }
    const complaint = await storage.updateComplaint(Number(req.params.id), updates);
    if (!complaint) return res.status(404).json({ message: "Complaint not found" });
    res.json(complaint);
  });

  app.delete("/api/complaints/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "complaints", "EDIT"))) return res.status(403).json({ message: "No access" });
    await storage.deleteComplaint(Number(req.params.id));
    res.json({ success: true });
  });

  async function checkSalesAccess(userId: number, requiredLevel: "VIEW" | "EDIT", subsection?: string): Promise<boolean> {
    if (subsection) {
      return checkSubsectionAccess(userId, "SALES", subsection, requiredLevel);
    }
    const user = await storage.getUser(userId);
    if (!user) return false;
    if (user.role === "admin") return true;
    const allSections = await storage.getSections();
    const salesSection = allSections.find(s => s.sectionType === "SALES");
    if (!salesSection) return false;
    const perm = await storage.getPermission(userId, salesSection.id);
    if (!perm) return false;
    if (requiredLevel === "VIEW") return perm.accessLevel === "VIEW" || perm.accessLevel === "EDIT";
    return perm.accessLevel === "EDIT";
  }

  app.get("/api/sales/team-members", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW"))) return res.status(403).json({ message: "No access" });
    const allUsers = await storage.getAllUsers();
    const activeTeamMembers = allUsers.filter(u => u.role === "team_member" && !u.firedAt);
    res.json(activeTeamMembers.map(u => ({ id: u.id, name: u.name, username: u.username })));
  });

  app.get("/api/sales/appointment/available-setters", requireAuth, async (req: Request, res: Response) => {
    try {
      if (!(await checkSalesAccess(req.session.userId!, "VIEW", "appointment_setting"))) return res.status(403).json({ message: "No access" });
      const existingMembers = await storage.getSalesAppointmentMembers();
      const activeLinkedUserIds = new Set(existingMembers.filter(m => m.active && m.userId).map(m => m.userId));
      const activeNames = new Set(existingMembers.filter(m => m.active).map(m => m.name.toLowerCase().trim()));
      const allUsers = await storage.getAllUsers();
      const setters = allUsers
        .filter(u =>
          (u.position === "Appointment Setter" || u.isAppointmentSetterLeader) &&
          !u.firedAt &&
          !activeLinkedUserIds.has(u.id) &&
          !activeNames.has(u.name.toLowerCase().trim())
        )
        .map(u => ({ id: u.id, name: u.name, phone: u.phoneNumber || "", email: "", position: u.position || "" }));
      res.json(setters);
    } catch (err) {
      res.status(500).json({ message: "Failed to fetch available setters" });
    }
  });

  app.get("/api/sales/appointment/members", requireAuth, async (req: Request, res: Response) => {
    const hasAppointmentAccess = await checkSalesAccess(req.session.userId!, "VIEW", "appointment_setting");
    const hasSalesTeamAccess = await checkSalesAccess(req.session.userId!, "VIEW", "sales_team");
    if (!hasAppointmentAccess && !hasSalesTeamAccess) return res.status(403).json({ message: "No access" });
    const members = await storage.getSalesAppointmentMembers();
    res.json(members);
  });

  app.post("/api/sales/appointment/members", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "appointment_setting"))) return res.status(403).json({ message: "No access" });
    const parsed = insertSalesAppointmentMemberSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Invalid data", errors: parsed.error.flatten() });
    const member = await storage.createSalesAppointmentMember(parsed.data);

    if (member.phone) {
      try {
        const unlinked = await db.select().from(ringcentralCallLogs).where(sql`${ringcentralCallLogs.linkedSetterId} IS NULL`);
        for (const call of unlinked) {
          const setterId = await rcModule.findSetterByPhone(call.fromNumber || undefined, call.toNumber || undefined);
          if (setterId) {
            await db.update(ringcentralCallLogs).set({ linkedSetterId: setterId }).where(eq(ringcentralCallLogs.id, call.id));
          }
        }
      } catch (err) {
        console.error("[RC LINK] Re-link after setter create failed:", err);
      }
    }

    res.status(201).json(member);
  });

  app.patch("/api/sales/appointment/members/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "appointment_setting"))) return res.status(403).json({ message: "No access" });
    const member = await storage.updateSalesAppointmentMember(Number(req.params.id), req.body);
    if (!member) return res.status(404).json({ message: "Member not found" });

    if (req.body.phone) {
      try {
        const unlinked = await db.select().from(ringcentralCallLogs).where(sql`${ringcentralCallLogs.linkedSetterId} IS NULL`);
        for (const call of unlinked) {
          const setterId = await rcModule.findSetterByPhone(call.fromNumber || undefined, call.toNumber || undefined);
          if (setterId) {
            await db.update(ringcentralCallLogs).set({ linkedSetterId: setterId }).where(eq(ringcentralCallLogs.id, call.id));
          }
        }
      } catch (err) {
        console.error("[RC LINK] Re-link after setter update failed:", err);
      }
    }

    res.json(member);
  });

  app.delete("/api/sales/appointment/members/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "appointment_setting"))) return res.status(403).json({ message: "No access" });
    await storage.deleteSalesAppointmentMember(Number(req.params.id));
    res.json({ success: true });
  });

  app.get("/api/sales/appointment/members/:memberId/calls", requireAuth, async (req: Request, res: Response) => {
    try {
      const memberId = Number(req.params.memberId);
      const calls = await db
        .select()
        .from(ringcentralCallLogs)
        .where(eq(ringcentralCallLogs.linkedSetterId, memberId))
        .orderBy(sql`${ringcentralCallLogs.startTime} DESC NULLS LAST`);
      res.json(calls);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/recordings/:callLogId/audio", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const callLogId = Number(req.params.callLogId);
      const [callLog] = await db.select().from(ringcentralCallLogs).where(eq(ringcentralCallLogs.id, callLogId));
      if (!callLog) return res.status(404).json({ message: "Call log not found" });
      if (!callLog.recordingUrl) return res.status(404).json({ message: "No recording available" });

      const cacheFilename = `rc_${callLogId}.mp3`;
      const cachePath = path.join(audioCacheDir, cacheFilename);
      if (!fs.existsSync(cachePath)) {
        const { downloadRecording } = await import("./ringcentral");
        const audioBuffer = await downloadRecording(callLog.userId, callLog.recordingUrl);
        const tmpPath = cachePath + `.tmp_${Date.now()}`;
        fs.writeFileSync(tmpPath, audioBuffer);
        fs.renameSync(tmpPath, cachePath);
        console.log(`[AUDIO] Cached RingCentral recording ${cacheFilename} (${(audioBuffer.length / 1024 / 1024).toFixed(1)} MB)`);
      }
      serveAudioFile(req, res, cachePath, cacheFilename);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/sales/appointment/stats", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "appointment_setting"))) return res.status(403).json({ message: "No access" });
    const { from, to } = req.query;
    if (from && to) {
      const stats = await storage.getSalesAppointmentDailyStats(from as string, to as string);
      res.json(stats);
    } else {
      const stats = await storage.getAllSalesAppointmentDailyStats();
      res.json(stats);
    }
  });

  app.post("/api/sales/appointment/stats", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "appointment_setting"))) return res.status(403).json({ message: "No access" });
    const parsed = insertSalesAppointmentDailyStatsSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Invalid data", errors: parsed.error.flatten() });
    const stat = await storage.upsertSalesAppointmentDailyStats(parsed.data);
    res.json(stat);
  });

  app.patch("/api/sales/appointment/stats", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "appointment_setting"))) return res.status(403).json({ message: "No access" });
    const { memberId, date, field, value } = req.body;
    if (!memberId || !date || !field || value === undefined) {
      return res.status(400).json({ message: "memberId, date, field, and value are required" });
    }
    try {
      const stat = await storage.patchSalesAppointmentDailyStat(memberId, date, field, typeof value === "number" ? value : parseInt(value) || 0);
      res.json(stat);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.post("/api/sales/appointment/stats/batch", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "appointment_setting"))) return res.status(403).json({ message: "No access" });
    const { entries } = req.body;
    if (!Array.isArray(entries)) return res.status(400).json({ message: "entries array required" });
    const results = await storage.upsertSalesAppointmentDailyStatsBatch(entries);
    res.json(results);
  });

  app.post("/api/sales/appointment/stats/import-csv", requireAuth, upload.single("file"), async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "appointment_setting"))) return res.status(403).json({ message: "No access" });
    try {
      if (!req.file) return res.status(400).json({ message: "No file uploaded" });
      const csvText = req.file.buffer.toString("utf-8");
      const parsed = Papa.parse(csvText, { header: true, skipEmptyLines: true });
      if (parsed.errors.length > 0) return res.status(400).json({ message: "CSV parse errors", errors: parsed.errors });

      const members = await storage.getSalesAppointmentMembers();
      const memberMap = new Map(members.map(m => [m.name.toLowerCase(), m.id]));

      let created = 0;
      let updated = 0;
      let skipped = 0;
      const errors: string[] = [];

      for (const row of parsed.data as any[]) {
        const memberName = (row.name || row.member || row.member_name || "").trim();
        const date = (row.date || "").trim();
        if (!memberName || !date) { skipped++; continue; }

        let memberId = memberMap.get(memberName.toLowerCase());
        if (!memberId) {
          const newMember = await storage.createSalesAppointmentMember({ name: memberName, active: true });
          memberId = newMember.id;
          memberMap.set(memberName.toLowerCase(), memberId);
        }

        const entry = {
          memberId,
          date,
          bookings: parseInt(row.bookings || "0") || 0,
          dms: parseInt(row.dms || "0") || 0,
          emails: parseInt(row.emails || "0") || 0,
          peopleSpokenTo: parseInt(row.people_spoken_to || row.peopleSpokenTo || "0") || 0,
          dials: parseInt(row.dials || "0") || 0,
          dmNames: parseInt(row.dm_names || row.dmNames || "0") || 0,
          callbacks: parseInt(row.callbacks || "0") || 0,
          avgCallTimeSeconds: parseInt(row.avg_call_time_seconds || row.avgCallTimeSeconds || "0") || 0,
        };

        try {
          const existing = await storage.getSalesAppointmentDailyStats(date, date);
          const exists = existing.find(s => s.memberId === memberId && s.date === date);
          await storage.upsertSalesAppointmentDailyStats(entry);
          if (exists) updated++;
          else created++;
        } catch (e: any) {
          errors.push(`Row ${memberName}/${date}: ${e.message}`);
          skipped++;
        }
      }

      res.json({ created, updated, skipped, errors });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/sales/assignable-users", requireAuth, async (req: Request, res: Response) => {
    try {
      const allUsers = await storage.getAllUsers();
      const salesStaff = allUsers.filter(u => u.isSalesStaff && !u.firedAt);
      res.json(salesStaff.map(u => ({ id: u.id, username: u.username, name: u.name })));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // =================== SALESPERSON PROFILES ===================

  app.get("/api/sales/profiles", requireAuth, async (req: Request, res: Response) => {
    const hasSalesTeamAccess = await checkSalesAccess(req.session.userId!, "VIEW", "sales_team");
    const hasAppointmentAccess = await checkSalesAccess(req.session.userId!, "VIEW", "appointment_setting");
    if (!hasSalesTeamAccess && !hasAppointmentAccess) return res.status(403).json({ message: "No access" });
    const user = await storage.getUser(req.session.userId!);
    if (user?.role === "admin" || hasAppointmentAccess || hasSalesTeamAccess) {
      const profiles = await storage.getSalespersonProfiles();
      const allUsers = await storage.getAllUsers();
      const salesStaffIds = new Set(allUsers.filter(u => u.isSalesStaff && !u.firedAt).map(u => u.id));
      const filtered = profiles.filter(p => salesStaffIds.has(p.userId));
      return res.json(filtered);
    }
    const profile = await storage.getSalespersonProfile(req.session.userId!);
    res.json(profile ? [profile] : []);
  });

  app.get("/api/sales/profiles/me", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "sales_team"))) return res.status(403).json({ message: "No access" });
    const profile = await storage.getSalespersonProfile(req.session.userId!);
    res.json(profile || null);
  });

  app.post("/api/sales/profiles", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "sales_team"))) return res.status(403).json({ message: "No access" });
    try {
      const parsed = insertSalespersonProfileSchema.safeParse({ ...req.body, userId: req.body.userId || req.session.userId });
      if (!parsed.success) return res.status(400).json({ message: "Invalid data", errors: parsed.error.flatten() });
      const user = await storage.getUser(req.session.userId!);
      if (user?.role !== "admin" && parsed.data.userId !== req.session.userId) {
        return res.status(403).json({ message: "Can only create your own profile" });
      }
      const profile = await storage.upsertSalespersonProfile(parsed.data);
      res.json(profile);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/sales/profiles/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "sales_team"))) return res.status(403).json({ message: "No access" });
    try {
      const user = await storage.getUser(req.session.userId!);
      const existing = await storage.getSalespersonProfiles();
      const target = existing.find(p => p.id === Number(req.params.id));
      if (!target) return res.status(404).json({ message: "Profile not found" });
      if (user?.role !== "admin" && target.userId !== req.session.userId) {
        return res.status(403).json({ message: "Can only edit your own profile" });
      }
      const allowedFields = ["fullName", "phone", "email", "signatureBlock", "homeAddress", "homeLat", "homeLng"];
      if (user?.role === "admin") allowedFields.push("payRatePerMile");
      const updates: Record<string, any> = {};
      for (const key of allowedFields) {
        if (key in req.body) updates[key] = req.body[key];
      }
      updates.updatedAt = new Date();
      const profile = await storage.updateSalespersonProfile(Number(req.params.id), updates);
      res.json(profile);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/sales/profiles/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "sales_team"))) return res.status(403).json({ message: "No access" });
    try {
      const user = await storage.getUser(req.session.userId!);
      if (user?.role !== "admin") return res.status(403).json({ message: "Only admin can delete profiles" });
      const existing = await storage.getSalespersonProfiles();
      const target = existing.find(p => p.id === Number(req.params.id));
      if (!target) return res.status(404).json({ message: "Profile not found" });
      await storage.deleteSalespersonProfile(Number(req.params.id));
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // =================== PHYSICAL SALES WALKTHROUGHS ===================

  async function resolveSalespersonName(userId: number): Promise<string> {
    const profile = await storage.getSalespersonProfile(userId);
    if (profile?.fullName) return profile.fullName;
    const user = await storage.getUser(userId);
    return user?.name || user?.username || "Unknown";
  }

  app.get("/api/sales/walkthroughs", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "physical_sales"))) return res.status(403).json({ message: "No access" });
    const filters: { status?: string; search?: string; salespersonUserId?: number } = {};
    if (req.query.status) filters.status = req.query.status as string;
    if (req.query.search) filters.search = req.query.search as string;
    if (req.query.salespersonUserId) {
      filters.salespersonUserId = Number(req.query.salespersonUserId);
    }
    const walkthroughs = await storage.getWalkthroughs(filters);
    const withNames = await Promise.all(walkthroughs.map(async (wt) => ({
      ...wt,
      salespersonName: await resolveSalespersonName(wt.salespersonUserId),
    })));
    res.json(withNames);
  });

  app.get("/api/sales/walkthroughs/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "physical_sales"))) return res.status(403).json({ message: "No access" });
    const walkthrough = await storage.getWalkthrough(Number(req.params.id));
    if (!walkthrough) return res.status(404).json({ message: "Walkthrough not found" });
    const areas = await storage.getSowAreasByWalkthrough(walkthrough.id);
    const areasWithTasks = await Promise.all(areas.map(async (area) => {
      const tasks = await storage.getSowTasksByArea(area.id);
      return { ...area, tasks };
    }));
    const salespersonName = await resolveSalespersonName(walkthrough.salespersonUserId);
    res.json({ ...walkthrough, salespersonName, areas: areasWithTasks });
  });

  app.post("/api/sales/walkthroughs", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "physical_sales"))) return res.status(403).json({ message: "No access" });
    try {
      const { areas, ...walkthroughData } = req.body;
      const data = { ...walkthroughData, salespersonUserId: walkthroughData.salespersonUserId || req.session.userId };
      const parsed = insertWalkthroughSchema.safeParse(data);
      if (!parsed.success) return res.status(400).json({ message: "Invalid data", errors: parsed.error.flatten() });
      const walkthrough = await storage.createWalkthrough(parsed.data);

      const mileageResult = await autoCalculateMileage(
        walkthrough.salespersonUserId,
        walkthrough.facilityAddress,
        walkthrough.facilityCity,
        walkthrough.facilityState,
        walkthrough.facilityZip
      );
      if (mileageResult) {
        await storage.updateWalkthrough(walkthrough.id, {
          distanceMiles: mileageResult.distanceMiles,
          mileagePay: mileageResult.mileagePay,
          updatedAt: new Date(),
        });
      }

      if (areas && Array.isArray(areas)) {
        for (let i = 0; i < areas.length; i++) {
          const area = await storage.createSowArea({
            walkthroughId: walkthrough.id,
            areaName: areas[i].areaName,
            sortOrder: i,
          });
          if (areas[i].tasks && Array.isArray(areas[i].tasks)) {
            for (let j = 0; j < areas[i].tasks.length; j++) {
              await storage.createSowTask({
                areaId: area.id,
                taskText: areas[i].tasks[j].taskText || areas[i].tasks[j],
                sortOrder: j,
              });
            }
          }
        }
      }

      await storage.createWalkthroughHistory({ walkthroughId: walkthrough.id, action: "created", details: `Walkthrough created for ${walkthrough.facilityName}` });

      const full = await storage.getWalkthrough(walkthrough.id);
      const fullAreas = await storage.getSowAreasByWalkthrough(walkthrough.id);
      const areasWithTasks = await Promise.all(fullAreas.map(async (a) => {
        const tasks = await storage.getSowTasksByArea(a.id);
        return { ...a, tasks };
      }));
      const salespersonName = full ? await resolveSalespersonName(full.salespersonUserId) : "Unknown";
      res.status(201).json({ ...full, salespersonName, areas: areasWithTasks });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/sales/walkthroughs/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "physical_sales"))) return res.status(403).json({ message: "No access" });
    try {
      const walkthrough = await storage.getWalkthrough(Number(req.params.id));
      if (!walkthrough) return res.status(404).json({ message: "Walkthrough not found" });
      const { areas, ...updateData } = req.body;
      const allowedFields = ["facilityName", "facilityAddress", "facilityCity", "facilityState", "facilityZip",
        "pocName", "pocTitle", "pocPhone", "pocEmail", "facilitySchedule", "cleaningSchedule",
        "pcaSummary", "priceQuote", "quoteDetails", "status", "meetingDate", "meetingTime",
        "internalNotes", "distanceMiles", "mileagePay", "emailSubject", "emailBody", "salespersonUserId"];
      const updates: Record<string, any> = {};
      for (const key of allowedFields) {
        if (key in updateData) updates[key] = updateData[key];
      }
      updates.updatedAt = new Date();
      if (updates.status && updates.status !== walkthrough.status) {
        await storage.createWalkthroughHistory({ walkthroughId: walkthrough.id, action: "status_changed", details: `Status changed from ${walkthrough.status} to ${updates.status}` });
      }

      const addressChanged = ["facilityAddress", "facilityCity", "facilityState", "facilityZip"].some(f => f in updates);
      if (addressChanged) {
        const newAddress = updates.facilityAddress ?? walkthrough.facilityAddress;
        const newCity = updates.facilityCity ?? walkthrough.facilityCity;
        const newState = updates.facilityState ?? walkthrough.facilityState;
        const newZip = updates.facilityZip ?? walkthrough.facilityZip;
        const mileageResult = await autoCalculateMileage(walkthrough.salespersonUserId, newAddress, newCity, newState, newZip);
        if (mileageResult) {
          updates.distanceMiles = mileageResult.distanceMiles;
          updates.mileagePay = mileageResult.mileagePay;
        }
      }

      const mergedFacilityName = updates.facilityName ?? walkthrough.facilityName;
      const mergedFacilityAddress = updates.facilityAddress ?? walkthrough.facilityAddress;
      const mergedPriceQuote = updates.priceQuote ?? walkthrough.priceQuote;
      const mergedPcaSummary = updates.pcaSummary ?? walkthrough.pcaSummary;
      const currentStatus = updates.status ?? walkthrough.status;

      if (currentStatus === "draft" && mergedFacilityName && mergedFacilityAddress && mergedPriceQuote !== null && mergedPriceQuote !== undefined && mergedPcaSummary) {
        updates.status = "proposal_ready";
        await storage.createWalkthroughHistory({ walkthroughId: walkthrough.id, action: "status_changed", details: `Status auto-updated from draft to proposal_ready` });
      }

      const updated = await storage.updateWalkthrough(Number(req.params.id), updates);

      if (areas && Array.isArray(areas)) {
        const existingAreas = await storage.getSowAreasByWalkthrough(walkthrough.id);
        for (const ea of existingAreas) {
          await storage.deleteSowArea(ea.id);
        }
        for (let i = 0; i < areas.length; i++) {
          const area = await storage.createSowArea({
            walkthroughId: walkthrough.id,
            areaName: areas[i].areaName,
            sortOrder: i,
          });
          if (areas[i].tasks && Array.isArray(areas[i].tasks)) {
            for (let j = 0; j < areas[i].tasks.length; j++) {
              await storage.createSowTask({
                areaId: area.id,
                taskText: areas[i].tasks[j].taskText || areas[i].tasks[j],
                sortOrder: j,
              });
            }
          }
        }
      }

      const fullAreas = await storage.getSowAreasByWalkthrough(walkthrough.id);
      const areasWithTasks = await Promise.all(fullAreas.map(async (a) => {
        const tasks = await storage.getSowTasksByArea(a.id);
        return { ...a, tasks };
      }));
      const patchedSalespersonName = updated ? await resolveSalespersonName(updated.salespersonUserId) : "Unknown";
      res.json({ ...updated, salespersonName: patchedSalespersonName, areas: areasWithTasks });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/sales/walkthroughs/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "physical_sales"))) return res.status(403).json({ message: "No access" });
    const walkthrough = await storage.getWalkthrough(Number(req.params.id));
    if (!walkthrough) return res.status(404).json({ message: "Walkthrough not found" });
    if (walkthrough.proposalPdfUrl) {
      const pdfPath = path.join(process.cwd(), "uploads", "proposals", walkthrough.proposalPdfUrl);
      if (fs.existsSync(pdfPath)) fs.unlinkSync(pdfPath);
    }
    await storage.deleteWalkthrough(Number(req.params.id));
    res.json({ success: true });
  });

  // =================== EMAIL DRAFT ===================

  app.post("/api/sales/walkthroughs/:id/email-draft", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "physical_sales"))) return res.status(403).json({ message: "No access" });
    try {
      const walkthrough = await storage.getWalkthrough(Number(req.params.id));
      if (!walkthrough) return res.status(404).json({ message: "Walkthrough not found" });
      if (walkthrough.status === "draft") return res.status(400).json({ message: "Proposal must be finished before generating an email draft" });

      const profile = await storage.getSalespersonProfile(walkthrough.salespersonUserId);
      const salesperson = await storage.getUser(walkthrough.salespersonUserId);
      const salespersonName = profile?.fullName || salesperson?.name || "Sales Team";
      const signature = profile?.signatureBlock || `${salespersonName}\nMirola Cleaning Services`;

      const subject = `Cleaning Proposal – ${walkthrough.facilityName}`;
      const body = `Dear ${walkthrough.pocName || "Hiring Manager"},

It was a pleasure meeting with you and getting to walk through your facility. Thank you for taking the time to share your needs with us — it gave us a great understanding of how we can best support you.

I've attached a proposal for your review that outlines everything we discussed. Please take a look at your convenience, and feel free to reach out if you have any questions or would like to go over anything in more detail.

We truly look forward to the opportunity to serve you and your team. We're confident we can make a real difference.

Warm regards,
${signature}`;

      await storage.updateWalkthrough(Number(req.params.id), {
        emailSubject: subject,
        emailBody: body,
        updatedAt: new Date(),
      });

      await storage.createWalkthroughHistory({ walkthroughId: walkthrough.id, action: "email_drafted", details: "Email draft generated" });

      res.json({ emailSubject: subject, emailBody: body });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // =================== PROPOSAL PDF ===================

  const proposalUploadDir = path.join(process.cwd(), "uploads", "proposals");
  if (!fs.existsSync(proposalUploadDir)) {
    fs.mkdirSync(proposalUploadDir, { recursive: true });
  }

  app.post("/api/sales/walkthroughs/:id/generate-proposal", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "physical_sales"))) return res.status(403).json({ message: "No access" });
    try {
      const walkthrough = await storage.getWalkthrough(Number(req.params.id));
      if (!walkthrough) return res.status(404).json({ message: "Walkthrough not found" });
      if (walkthrough.status === "draft") return res.status(400).json({ message: "Proposal must be finished before generating a PDF" });

      const areas = await storage.getSowAreasByWalkthrough(walkthrough.id);
      const areasWithTasks = await Promise.all(areas.map(async (area) => {
        const tasks = await storage.getSowTasksByArea(area.id);
        return { ...area, tasks };
      }));

      const profile = await storage.getSalespersonProfile(walkthrough.salespersonUserId);

      const { generateProposalPdf } = await import("./proposal-generator");
      const pdfBuffer = await generateProposalPdf(walkthrough, areasWithTasks, profile);

      if (walkthrough.proposalPdfUrl) {
        const oldPath = path.join(proposalUploadDir, walkthrough.proposalPdfUrl);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      }

      const filename = `proposal_${walkthrough.id}_${Date.now()}.pdf`;
      fs.writeFileSync(path.join(proposalUploadDir, filename), pdfBuffer);

      const shareToken = walkthrough.proposalShareToken || randomUUID();
      const newStatus = walkthrough.status === "draft" ? "proposal_generated" : walkthrough.status;
      await storage.updateWalkthrough(Number(req.params.id), {
        proposalPdfUrl: filename,
        proposalShareToken: shareToken,
        proposalGeneratedAt: new Date(),
        status: newStatus,
        updatedAt: new Date(),
      });

      await storage.createWalkthroughHistory({ walkthroughId: walkthrough.id, action: "proposal_generated", details: "Proposal PDF generated" });
      if (newStatus !== walkthrough.status) {
        await storage.createWalkthroughHistory({ walkthroughId: walkthrough.id, action: "status_changed", details: `Status changed from ${walkthrough.status} to ${newStatus}` });
      }

      res.json({ filename, generatedAt: new Date() });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/sales/walkthroughs/:id/proposal-pdf", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "physical_sales"))) return res.status(403).json({ message: "No access" });
    const walkthrough = await storage.getWalkthrough(Number(req.params.id));
    if (!walkthrough || !walkthrough.proposalPdfUrl) return res.status(404).json({ message: "No proposal PDF" });
    const filePath = path.join(proposalUploadDir, walkthrough.proposalPdfUrl);
    if (!fs.existsSync(filePath)) return res.status(404).json({ message: "File not found" });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="Proposal_${walkthrough.facilityName.replace(/[^a-zA-Z0-9]/g, '_')}.pdf"`);
    fs.createReadStream(filePath).pipe(res);
  });

  app.get("/api/public/proposal/:token", async (req: Request, res: Response) => {
    try {
      const walkthrough = await storage.getWalkthroughByShareToken(req.params.token);
      if (!walkthrough || !walkthrough.proposalPdfUrl) return res.status(404).json({ message: "Proposal not found" });
      const filePath = path.join(proposalUploadDir, walkthrough.proposalPdfUrl);
      if (!fs.existsSync(filePath)) return res.status(404).json({ message: "File not found" });
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `inline; filename="Proposal_${walkthrough.facilityName.replace(/[^a-zA-Z0-9]/g, '_')}.pdf"`);
      fs.createReadStream(filePath).pipe(res);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // =================== WALKTHROUGH HISTORY ===================

  app.get("/api/sales/walkthroughs/:id/history", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "physical_sales"))) return res.status(403).json({ message: "No access" });
    const history = await storage.getWalkthroughHistory(Number(req.params.id));
    res.json(history);
  });

  // =================== TRANSFER TO ACCOUNT ===================

  app.get("/api/sales/walkthroughs/:id/check-existing-account", requireAuth, async (req: Request, res: Response) => {
    try {
      const walkthrough = await storage.getWalkthrough(Number(req.params.id));
      if (!walkthrough) return res.status(404).json({ message: "Walkthrough not found" });

      if (walkthrough.facilityName && walkthrough.facilityAddress) {
        const existing = await storage.findCleaningAccountByNameAndAddress(walkthrough.facilityName, walkthrough.facilityAddress);
        if (existing) {
          return res.json({ exists: true, account: { id: existing.id, name: existing.name, address: existing.address } });
        }
      }
      res.json({ exists: false });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/sales/walkthroughs/:id/mark-previous-win", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "physical_sales"))) return res.status(403).json({ message: "No access" });
    try {
      const walkthrough = await storage.getWalkthrough(Number(req.params.id));
      if (!walkthrough) return res.status(404).json({ message: "Walkthrough not found" });

      await storage.updateWalkthrough(Number(req.params.id), {
        status: "won",
        accountId: null,
        updatedAt: new Date(),
      });

      await storage.createWalkthroughHistory({ walkthroughId: walkthrough.id, action: "won", details: "Marked as previous win (no account created)" });

      res.json({ walkthrough: await storage.getWalkthrough(Number(req.params.id)) });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/sales/walkthroughs/:id/transfer-to-account", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "physical_sales"))) return res.status(403).json({ message: "No access" });
    try {
      const walkthrough = await storage.getWalkthrough(Number(req.params.id));
      if (!walkthrough) return res.status(404).json({ message: "Walkthrough not found" });
      if (walkthrough.accountId) return res.status(400).json({ message: "Already transferred to an account" });

      const previouslyHeld = req.body?.previouslyHeld === true;
      if (!walkthrough.facilityName) return res.status(400).json({ message: "Walkthrough must have a facility name to create an account" });

      let account;
      let linkedExisting = false;

      if (!previouslyHeld && walkthrough.facilityName && walkthrough.facilityAddress) {
        const existing = await storage.findCleaningAccountByNameAndAddress(walkthrough.facilityName, walkthrough.facilityAddress);
        if (existing) {
          account = existing;
          linkedExisting = true;
        }
      }

      if (!account) {
        account = await storage.createCleaningAccount({
          name: walkthrough.facilityName,
          address: walkthrough.facilityAddress || undefined,
          city: walkthrough.facilityCity || undefined,
          state: walkthrough.facilityState || undefined,
          zip: walkthrough.facilityZip || undefined,
          contactName: walkthrough.pocName || undefined,
          contactEmail: walkthrough.pocEmail || undefined,
          contactPhone: walkthrough.pocPhone || undefined,
          cleaningSchedule: walkthrough.cleaningSchedule as any || undefined,
          grossRevenue: walkthrough.priceQuote ? String(walkthrough.priceQuote) : "0",
          laborCost: "0",
          status: previouslyHeld ? "inactive" : "active",
          createdById: req.session.userId!,
        });
      }

      const walkthroughStatus = previouslyHeld ? "lost" : "won";
      await storage.updateWalkthrough(Number(req.params.id), {
        status: walkthroughStatus,
        accountId: account.id,
        updatedAt: new Date(),
      });

      if (previouslyHeld) {
        await storage.createWalkthroughHistory({ walkthroughId: walkthrough.id, action: "previously_held", details: `Recorded as previously held account: ${account.name} (ID: ${account.id}) — created as inactive` });
      } else {
        await storage.createWalkthroughHistory({ walkthroughId: walkthrough.id, action: "won", details: "Deal marked as won" });
        if (linkedExisting) {
          await storage.createWalkthroughHistory({ walkthroughId: walkthrough.id, action: "linked_to_account", details: `Linked to existing account: ${account.name} (ID: ${account.id})` });
        } else {
          await storage.createWalkthroughHistory({ walkthroughId: walkthrough.id, action: "transferred_to_account", details: `Transferred to account: ${account.name} (ID: ${account.id})` });
        }
      }

      res.json({ account, walkthrough: await storage.getWalkthrough(Number(req.params.id)), linkedExisting, previouslyHeld });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/sales/walkthroughs/:id/finish", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "physical_sales"))) return res.status(403).json({ message: "No access" });
    try {
      const walkthrough = await storage.getWalkthrough(Number(req.params.id));
      if (!walkthrough) return res.status(404).json({ message: "Walkthrough not found" });

      const missingFields: string[] = [];
      if (!walkthrough.facilityName) missingFields.push("Facility Name");
      if (!walkthrough.facilityAddress) missingFields.push("Address");
      if (walkthrough.priceQuote == null) missingFields.push("Price Quote");
      if (!walkthrough.pcaSummary) missingFields.push("PCA Summary");
      if (missingFields.length > 0) {
        return res.status(400).json({ message: `Cannot finish proposal: missing ${missingFields.join(", ")}. Please click Edit to fill in these fields.` });
      }

      const oldStatus = walkthrough.status;
      await storage.updateWalkthrough(Number(req.params.id), {
        status: "proposal_ready",
        updatedAt: new Date(),
      });

      await storage.createWalkthroughHistory({ walkthroughId: walkthrough.id, action: "status_changed", details: `Proposal finished (status changed from ${oldStatus} to proposal_ready)` });

      res.json({ success: true, status: "proposal_ready" });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/sales/walkthroughs/:id/unfinish", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "physical_sales"))) return res.status(403).json({ message: "No access" });
    try {
      const walkthrough = await storage.getWalkthrough(Number(req.params.id));
      if (!walkthrough) return res.status(404).json({ message: "Walkthrough not found" });

      if (walkthrough.status === "won" || walkthrough.status === "lost") {
        return res.status(400).json({ message: "Cannot unfinish a walkthrough that has been won or lost" });
      }

      const oldStatus = walkthrough.status;
      await storage.updateWalkthrough(Number(req.params.id), {
        status: "draft",
        updatedAt: new Date(),
      });

      await storage.createWalkthroughHistory({ walkthroughId: walkthrough.id, action: "status_changed", details: `Proposal unfinished (status changed from ${oldStatus} to draft)` });

      res.json({ success: true, status: "draft" });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/sales/walkthroughs/:id/mark-sent", requireAuth, async (req: Request, res: Response) => {
    const user = await storage.getUser(req.session.userId!);
    if (!user) return res.status(401).json({ message: "Not authenticated" });
    const isAdmin = user.role === "admin";
    const hasMarkSentPerm = isAdmin || await checkSalesAccess(req.session.userId!, "EDIT", "mark_proposal_sent");
    if (!hasMarkSentPerm) return res.status(403).json({ message: "You do not have permission to mark proposals as sent" });
    try {
      const walkthrough = await storage.getWalkthrough(Number(req.params.id));
      if (!walkthrough) return res.status(404).json({ message: "Walkthrough not found" });
      if (walkthrough.status !== "proposal_ready" && walkthrough.status !== "proposal_generated") {
        return res.status(400).json({ message: "Can only mark completed proposals as sent" });
      }
      const oldStatus = walkthrough.status;
      await storage.updateWalkthrough(Number(req.params.id), {
        status: "sent",
        updatedAt: new Date(),
      });
      await storage.createWalkthroughHistory({ walkthroughId: walkthrough.id, action: "status_changed", details: `Proposal marked as sent (status changed from ${oldStatus} to sent)` });
      res.json({ success: true, status: "sent" });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // =================== WALKTHROUGH ATTACHMENTS ===================

  const walkthroughAttachmentsDir = path.join(process.cwd(), "uploads", "walkthrough-attachments");
  if (!fs.existsSync(walkthroughAttachmentsDir)) fs.mkdirSync(walkthroughAttachmentsDir, { recursive: true });

  const ALLOWED_ATTACHMENT_TYPES = [
    "application/pdf",
    "image/jpeg", "image/png", "image/gif", "image/webp",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "text/csv", "text/plain",
  ];

  app.post("/api/sales/walkthroughs/:id/attachments", requireAuth, upload.array("files", 10), async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "physical_sales"))) return res.status(403).json({ message: "No access" });
    try {
      const walkthrough = await storage.getWalkthrough(Number(req.params.id));
      if (!walkthrough) return res.status(404).json({ message: "Walkthrough not found" });
      const files = req.files as Express.Multer.File[];
      if (!files || files.length === 0) return res.status(400).json({ message: "No files provided" });
      for (const f of files) {
        if (!ALLOWED_ATTACHMENT_TYPES.includes(f.mimetype)) {
          return res.status(400).json({ message: `File type not allowed: ${f.originalname}` });
        }
      }
      const existing = (walkthrough.attachments as any[]) || [];
      const newAttachments = [];
      for (const f of files) {
        const ext = path.extname(f.originalname);
        const filename = `wt_${walkthrough.id}_${Date.now()}_${randomUUID().slice(0, 8)}${ext}`;
        fs.writeFileSync(path.join(walkthroughAttachmentsDir, filename), f.buffer);
        newAttachments.push({
          filename,
          originalName: f.originalname,
          size: f.size,
          uploadedAt: new Date().toISOString(),
        });
      }
      const allAttachments = [...existing, ...newAttachments];
      await storage.updateWalkthrough(walkthrough.id, { attachments: allAttachments, updatedAt: new Date() });
      res.json({ attachments: allAttachments });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/sales/walkthroughs/:id/attachments/:filename", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "physical_sales"))) return res.status(403).json({ message: "No access" });
    try {
      const walkthrough = await storage.getWalkthrough(Number(req.params.id));
      if (!walkthrough) return res.status(404).json({ message: "Walkthrough not found" });
      const attachments = (walkthrough.attachments as any[]) || [];
      const attachment = attachments.find((a: any) => a.filename === req.params.filename);
      if (!attachment) return res.status(404).json({ message: "Attachment not found" });
      const filePath = path.join(walkthroughAttachmentsDir, attachment.filename);
      if (!fs.existsSync(filePath)) return res.status(404).json({ message: "File not found on disk" });
      const ext = path.extname(attachment.originalName).toLowerCase();
      const mimeMap: Record<string, string> = {
        ".pdf": "application/pdf", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
        ".gif": "image/gif", ".webp": "image/webp", ".doc": "application/msword",
        ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ".xls": "application/vnd.ms-excel",
        ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ".csv": "text/csv", ".txt": "text/plain",
      };
      res.setHeader("Content-Type", mimeMap[ext] || "application/octet-stream");
      res.setHeader("Content-Disposition", `inline; filename="${attachment.originalName}"`);
      fs.createReadStream(filePath).pipe(res);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/sales/walkthroughs/:id/attachments/:filename", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "physical_sales"))) return res.status(403).json({ message: "No access" });
    try {
      const walkthrough = await storage.getWalkthrough(Number(req.params.id));
      if (!walkthrough) return res.status(404).json({ message: "Walkthrough not found" });
      const attachments = (walkthrough.attachments as any[]) || [];
      const attachment = attachments.find((a: any) => a.filename === req.params.filename);
      if (!attachment) return res.status(404).json({ message: "Attachment not found" });
      const filePath = path.join(walkthroughAttachmentsDir, attachment.filename);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      const updated = attachments.filter((a: any) => a.filename !== req.params.filename);
      await storage.updateWalkthrough(walkthrough.id, { attachments: updated, updatedAt: new Date() });
      res.json({ attachments: updated });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // =================== SALES BOOKINGS (Calendar) ===================

  const recordingsDir = path.join(process.cwd(), "uploads", "recordings");
  if (!fs.existsSync(recordingsDir)) fs.mkdirSync(recordingsDir, { recursive: true });
  const walkthroughsDir = path.join(process.cwd(), "uploads", "walkthroughs");
  if (!fs.existsSync(walkthroughsDir)) fs.mkdirSync(walkthroughsDir, { recursive: true });
  const videoCacheDir = path.join(process.cwd(), "uploads", "video_cache");
  if (!fs.existsSync(videoCacheDir)) fs.mkdirSync(videoCacheDir, { recursive: true });
  const audioCacheDir = path.join(process.cwd(), "uploads", "audio_cache");
  if (!fs.existsSync(audioCacheDir)) fs.mkdirSync(audioCacheDir, { recursive: true });

  function serveVideoFile(req: Request, res: Response, filePath: string, originalName?: string) {
    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const ext = path.extname(filePath).toLowerCase();
    const contentType = ext === ".webm" ? "video/webm" : ext === ".mov" ? "video/quicktime" : "video/mp4";
    const disposition = originalName ? `inline; filename="${originalName}"` : "inline";
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, "").split("-");
      const start = parseInt(parts[0], 10);
      let end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      if (isNaN(start) || start < 0 || start >= fileSize) {
        res.writeHead(416, { "Content-Range": `bytes */${fileSize}` });
        return res.end();
      }
      if (isNaN(end) || end >= fileSize) end = fileSize - 1;
      if (end < start) end = start;
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": chunkSize,
        "Content-Type": contentType,
        "Content-Disposition": disposition,
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        "Content-Length": fileSize,
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
        "Content-Disposition": disposition,
      });
      fs.createReadStream(filePath).pipe(res);
    }
  }

  async function processOpsRecordingTranscription(logId: number, recordingId: number, filePath: string) {
    try {
      await storage.updateOpsCallLog(logId, { aiProcessing: true });
      const transcription = await transcribeAudioFile(filePath);
      await storage.updateOpsCallRecording(recordingId, { transcription });
      const allRecordings = await storage.getOpsCallRecordings(logId);
      const allTranscriptions = allRecordings
        .filter(r => r.transcription)
        .map(r => r.transcription!)
        .join("\n\n---\n\n");
      if (allTranscriptions) {
        const { aiNotes, aiNextSteps } = await summarizeTranscription(allTranscriptions);
        await storage.updateOpsCallLog(logId, { aiNotes, aiNextSteps, aiProcessing: false });
      } else {
        await storage.updateOpsCallLog(logId, { aiProcessing: false });
      }
      console.log(`[AI] Transcription complete for ops call log ${logId}, recording ${recordingId}`);
    } catch (err) {
      console.error(`[AI] Transcription failed for ops call log ${logId}:`, err);
      await storage.updateOpsCallLog(logId, { aiProcessing: false }).catch(() => {});
    }
  }

  async function processFollowUpRecordingTranscription(callId: number, recordingId: number, filePath: string) {
    try {
      await storage.updateSalesFollowUpCall(callId, { aiProcessing: true });
      const transcription = await transcribeAudioFile(filePath);
      await storage.updateSalesFollowUpRecording(recordingId, { transcription });
      const allRecordings = await storage.getSalesFollowUpRecordings(callId);
      const allTranscriptions = allRecordings
        .filter(r => r.transcription)
        .map(r => r.transcription!)
        .join("\n\n---\n\n");
      if (allTranscriptions) {
        const { aiNotes, aiNextSteps } = await summarizeTranscription(allTranscriptions);
        await storage.updateSalesFollowUpCall(callId, { aiNotes, aiNextSteps, aiProcessing: false });
      } else {
        await storage.updateSalesFollowUpCall(callId, { aiProcessing: false });
      }
      console.log(`[AI] Transcription complete for follow-up call ${callId}, recording ${recordingId}`);
    } catch (err) {
      console.error(`[AI] Transcription failed for follow-up call ${callId}:`, err);
      await storage.updateSalesFollowUpCall(callId, { aiProcessing: false }).catch(() => {});
    }
  }

  function getAudioContentType(filePath: string): string {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === ".wav") return "audio/wav";
    if (ext === ".m4a" || ext === ".aac") return "audio/aac";
    if (ext === ".ogg") return "audio/ogg";
    if (ext === ".webm") return "audio/webm";
    return "audio/mpeg";
  }

  function serveAudioFile(req: Request, res: Response, filePath: string, originalName: string) {
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: "Recording file not found on disk" });
    }
    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;
    const contentType = getAudioContentType(filePath);

    if (range) {
      const parts = range.replace(/bytes=/, "").split("-");
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunkSize = end - start + 1;
      const stream = fs.createReadStream(filePath, { start, end });
      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": chunkSize,
        "Content-Type": contentType,
        "Content-Disposition": `inline; filename="${originalName}"`,
      });
      stream.pipe(res);
    } else {
      res.writeHead(200, {
        "Content-Length": fileSize,
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
        "Content-Disposition": `inline; filename="${originalName}"`,
      });
      fs.createReadStream(filePath).pipe(res);
    }
  }

  async function serveAudioFromStorage(req: Request, res: Response, filename: string, originalName: string): Promise<boolean> {
    try {
      const cachePath = path.join(audioCacheDir, filename);
      if (!fs.existsSync(cachePath)) {
        const tmpPath = cachePath + `.tmp_${Date.now()}`;
        console.log(`[AUDIO] Downloading ${filename} from Object Storage to local cache...`);
        try {
          const downloaded = await videoStorage.downloadRecordingToLocal(filename, tmpPath);
          if (!downloaded) return false;
          fs.renameSync(tmpPath, cachePath);
          console.log(`[AUDIO] Cached ${filename} (${(fs.statSync(cachePath).size / 1024 / 1024).toFixed(1)} MB)`);
        } catch (dlErr: any) {
          try { fs.unlinkSync(tmpPath); } catch {}
          throw dlErr;
        }
      }
      serveAudioFile(req, res, cachePath, originalName);
      return true;
    } catch (err: any) {
      console.error(`[AudioStorage] Error serving ${filename}:`, err.message);
      return false;
    }
  }

  app.get("/api/sales/bookings", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "sales_calendar"))) return res.status(403).json({ message: "No access" });
    const bookings = await storage.getSalesBookings();
    res.json(bookings);
  });

  app.get("/api/sales/bookings/pending-outcome", requireAuth, async (req: Request, res: Response) => {
    try {
      if (!(await checkSalesAccess(req.session.userId!, "VIEW", "sales_calendar"))) return res.status(403).json({ message: "No access" });
      const allBookings = await storage.getSalesBookings();
      const todayStr = new Date().toISOString().slice(0, 10);
      const pending = allBookings.filter(b => b.walkthroughDate < todayStr && !b.meetingOutcome);
      res.json(pending);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/sales/bookings/not-held", requireAuth, async (req: Request, res: Response) => {
    try {
      if (!(await checkSalesAccess(req.session.userId!, "VIEW", "sales_calendar"))) return res.status(403).json({ message: "No access" });
      const allBookings = await storage.getSalesBookings();
      const notHeld = allBookings.filter(b => b.meetingOutcome === "not_held");
      res.json(notHeld);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/sales/bookings/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "sales_calendar"))) return res.status(403).json({ message: "No access" });
    const booking = await storage.getSalesBooking(Number(req.params.id));
    if (!booking) return res.status(404).json({ message: "Booking not found" });
    const recordings = await storage.getSalesBookingRecordings(booking.id);
    res.json({ ...booking, recordings });
  });

  app.post("/api/sales/bookings", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "sales_calendar"))) return res.status(403).json({ message: "No access" });
    const { insertSalesBookingSchema } = await import("@shared/schema");
    const parsed = insertSalesBookingSchema.safeParse({ ...req.body, createdById: req.session.userId });
    if (!parsed.success) return res.status(400).json({ message: "Invalid data", errors: parsed.error.flatten() });
    const booking = await storage.createSalesBooking(parsed.data);
    res.status(201).json(booking);
  });

  app.patch("/api/sales/bookings/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "sales_calendar"))) return res.status(403).json({ message: "No access" });
    const booking = await storage.getSalesBooking(Number(req.params.id));
    if (!booking) return res.status(404).json({ message: "Booking not found" });
    const user = await storage.getUser(req.session.userId!);
    const isAdmin = user?.role === "admin";
    const canManageAll = await checkSalesAccess(req.session.userId!, "EDIT", "manage_all_bookings");
    if (!isAdmin && !canManageAll && booking.createdById !== req.session.userId) {
      return res.status(403).json({ message: "Only the booking creator or an admin can edit this booking" });
    }
    const updated = await storage.updateSalesBooking(Number(req.params.id), req.body);
    res.json(updated);
  });

  app.delete("/api/sales/bookings/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "sales_calendar"))) return res.status(403).json({ message: "No access" });
    const booking = await storage.getSalesBooking(Number(req.params.id));
    if (!booking) return res.status(404).json({ message: "Booking not found" });
    const user = await storage.getUser(req.session.userId!);
    const isAdmin = user?.role === "admin";
    const canManageAll = await checkSalesAccess(req.session.userId!, "EDIT", "manage_all_bookings");
    if (!isAdmin && !canManageAll && booking.createdById !== req.session.userId) {
      return res.status(403).json({ message: "Only the booking creator or an admin can delete this booking" });
    }
    const recordings = await storage.getSalesBookingRecordings(Number(req.params.id));
    for (const rec of recordings) {
      const fp = path.join(recordingsDir, rec.filename);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
      try { await videoStorage.deleteRecording(rec.filename); } catch {}
    }
    await storage.deleteSalesBooking(Number(req.params.id));
    res.json({ success: true });
  });

  app.post("/api/sales/bookings/:id/recordings", requireAuth, upload.single("file"), async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "sales_calendar"))) return res.status(403).json({ message: "No access" });
    if (!req.file) return res.status(400).json({ message: "No file uploaded" });
    const booking = await storage.getSalesBooking(Number(req.params.id));
    if (!booking) return res.status(404).json({ message: "Booking not found" });
    const filename = `recording_${booking.id}_${Date.now()}_${req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    fs.writeFileSync(path.join(recordingsDir, filename), req.file.buffer);
    try { await videoStorage.saveRecording(filename, req.file.buffer); } catch (err: any) { console.error("[AudioStorage] Failed to save to object storage:", err.message); }
    const recording = await storage.createSalesBookingRecording(booking.id, filename, req.file.originalname);
    res.status(201).json(recording);
  });

  app.get("/api/sales/bookings/:bookingId/recordings/:recId/download", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "sales_calendar"))) return res.status(403).json({ message: "No access" });
    const recording = await storage.getSalesBookingRecordings(Number(req.params.bookingId));
    const rec = recording.find(r => r.id === Number(req.params.recId));
    if (!rec) return res.status(404).json({ message: "Recording not found" });
    const served = await serveAudioFromStorage(req, res, rec.filename, rec.originalName);
    if (served) return;
    const filePath = path.join(recordingsDir, rec.filename);
    if (!fs.existsSync(filePath)) return res.status(404).json({ message: "File not found" });
    serveAudioFile(req, res, filePath, rec.originalName);
  });

  app.delete("/api/sales/bookings/:bookingId/recordings/:recId", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "sales_calendar"))) return res.status(403).json({ message: "No access" });
    const deleted = await storage.deleteSalesBookingRecording(Number(req.params.recId));
    if (deleted) {
      const fp = path.join(recordingsDir, deleted.filename);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
      try { await videoStorage.deleteRecording(deleted.filename); } catch {}
    }
    res.json({ success: true });
  });

  app.patch("/api/sales/bookings/:id/outcome", requireAuth, async (req: Request, res: Response) => {
    try {
      if (!(await checkSalesAccess(req.session.userId!, "VIEW", "sales_calendar"))) return res.status(403).json({ message: "No access" });
      const booking = await storage.getSalesBooking(Number(req.params.id));
      if (!booking) return res.status(404).json({ message: "Booking not found" });
      const { outcome, notes } = req.body;
      if (!outcome || !["held", "not_held"].includes(outcome)) {
        return res.status(400).json({ message: "outcome must be 'held' or 'not_held'" });
      }
      const user = await storage.getUser(req.session.userId!);
      const isAdmin = user?.role === "admin";
      const isLeader = !!user?.isAppointmentSetterLeader;
      const canManageAll = await checkSalesAccess(req.session.userId!, "EDIT", "manage_all_bookings");
      if (!isAdmin && !isLeader && !canManageAll && booking.createdById !== req.session.userId) {
        return res.status(403).json({ message: "Only the booking creator, setter leaders, or admins can mark meeting outcomes" });
      }
      const updated = await storage.updateSalesBooking(Number(req.params.id), {
        meetingOutcome: outcome,
        outcomeNotes: notes || null,
        outcomeMarkedAt: new Date(),
        outcomeMarkedBy: req.session.userId!,
        status: outcome === "held" ? "completed" : "cancelled",
      } as any);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Break-In routes
  app.get("/api/break-ins", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "cleaning_calendar", "VIEW"))) return res.status(403).json({ message: "No access" });
    const filters: { partnerId?: number; accountId?: number; status?: string; search?: string } = {};
    if (req.query.partnerId) filters.partnerId = Number(req.query.partnerId);
    if (req.query.accountId) filters.accountId = Number(req.query.accountId);
    if (req.query.status) filters.status = req.query.status as string;
    if (req.query.search) filters.search = req.query.search as string;
    const results = await storage.getBreakIns(filters);
    const withNames = await Promise.all(results.map(async (bi) => {
      const trainer = bi.trainerUserId ? await storage.getUser(bi.trainerUserId) : null;
      const account = bi.accountId ? await storage.getCleaningAccount(bi.accountId) : null;
      return { ...bi, trainerName: trainer?.name || bi.managerName, accountName: account?.name || bi.locationName };
    }));
    res.json(withNames);
  });

  app.get("/api/break-ins/by-partner/:partnerId", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "cleaning_calendar", "VIEW"))) return res.status(403).json({ message: "No access" });
    const results = await storage.getBreakIns({ partnerId: Number(req.params.partnerId) });
    res.json(results);
  });

  app.get("/api/break-ins/by-account/:accountId", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "cleaning_calendar", "VIEW"))) return res.status(403).json({ message: "No access" });
    const results = await storage.getBreakIns({ accountId: Number(req.params.accountId) });
    res.json(results);
  });

  app.get("/api/break-ins/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "cleaning_calendar", "VIEW"))) return res.status(403).json({ message: "No access" });
    const bi = await storage.getBreakIn(Number(req.params.id));
    if (!bi) return res.status(404).json({ message: "Break-in not found" });
    const trainer = bi.trainerUserId ? await storage.getUser(bi.trainerUserId) : null;
    const account = bi.accountId ? await storage.getCleaningAccount(bi.accountId) : null;
    const partner = bi.partnerId ? await storage.getPartner(bi.partnerId) : null;
    res.json({ ...bi, trainerName: trainer?.name || bi.managerName, accountName: account?.name || bi.locationName, resolvedPartnerName: partner?.name || bi.partnerName });
  });

  app.post("/api/break-ins", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "cleaning_calendar", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const { insertBreakInSchema } = await import("@shared/schema");
      const parsed = insertBreakInSchema.safeParse({ ...req.body, createdById: req.session.userId });
      if (!parsed.success) return res.status(400).json({ message: "Invalid data", errors: parsed.error.flatten() });
      if (!parsed.data.partnerId) return res.status(400).json({ message: "Partner is required" });
      if (!parsed.data.accountId) return res.status(400).json({ message: "Account is required" });
      const bi = await storage.createBreakIn(parsed.data);
      res.status(201).json(bi);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/break-ins/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "cleaning_calendar", "EDIT"))) return res.status(403).json({ message: "No access" });
    const bi = await storage.getBreakIn(Number(req.params.id));
    if (!bi) return res.status(404).json({ message: "Break-in not found" });
    try {
      const allowedFields = ["date", "time", "managerName", "accountId", "locationName", "partnerId",
        "partnerName", "notes", "status", "trainerUserId", "checklistData",
        "commentsCorrections", "managerSignature", "dateApproved"];
      const updates: Record<string, any> = {};
      for (const key of allowedFields) {
        if (key in req.body) updates[key] = req.body[key];
      }
      const updated = await storage.updateBreakIn(Number(req.params.id), updates);
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/break-ins/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "cleaning_calendar", "EDIT"))) return res.status(403).json({ message: "No access" });
    await storage.deleteBreakIn(Number(req.params.id));
    res.json({ success: true });
  });

  app.get("/api/mirowatch/logs", requireVirtualAccess("TOOLS", "mirowatch", "VIEW"), async (req: Request, res: Response) => {
    try {
      const sortParam = req.query.sort === "asc" ? "asc" : "desc";
      const result = await storage.getActivityLogs({
        userId: req.query.userId ? Number(req.query.userId) : undefined,
        action: req.query.action as string | undefined,
        category: req.query.category as string | undefined,
        targetType: req.query.targetType as string | undefined,
        dateFrom: req.query.dateFrom as string | undefined,
        dateTo: req.query.dateTo as string | undefined,
        search: req.query.search as string | undefined,
        page: Number(req.query.page) || 1,
        limit: Number(req.query.limit) || 50,
        sort: sortParam,
      });
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mirowatch/stats", requireVirtualAccess("TOOLS", "mirowatch", "VIEW"), async (req: Request, res: Response) => {
    try {
      const stats = await storage.getActivityLogStats(
        req.query.dateFrom as string | undefined,
        req.query.dateTo as string | undefined,
      );
      res.json(stats);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mirowatch/users", requireVirtualAccess("TOOLS", "mirowatch", "VIEW"), async (_req: Request, res: Response) => {
    const userList = await storage.getAllUsers();
    res.json(userList.map(u => ({ id: u.id, username: u.username, name: u.name, role: u.role })));
  });

  app.get("/api/mirowatch/mirobrain", requireVirtualAccess("TOOLS", "mirowatch", "VIEW"), async (req: Request, res: Response) => {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = Math.min(parseInt(req.query.limit as string) || 50, 200);
      const userId = req.query.userId ? parseInt(req.query.userId as string) : undefined;
      const search = (req.query.search as string) || "";
      const offset = (page - 1) * limit;

      let query = db.select().from(mirobrainUsageLogs).orderBy(desc(mirobrainUsageLogs.createdAt));

      const conditions: any[] = [];
      if (userId) conditions.push(eq(mirobrainUsageLogs.userId, userId));
      if (search) conditions.push(
        or(
          sql`${mirobrainUsageLogs.query} ILIKE ${'%' + search + '%'}`,
          sql`${mirobrainUsageLogs.response} ILIKE ${'%' + search + '%'}`,
          sql`${mirobrainUsageLogs.userName} ILIKE ${'%' + search + '%'}`
        )
      );

      const where = conditions.length > 0 ? and(...conditions) : undefined;

      const [logs, countResult] = await Promise.all([
        db.select().from(mirobrainUsageLogs)
          .where(where)
          .orderBy(desc(mirobrainUsageLogs.createdAt))
          .limit(limit)
          .offset(offset),
        db.select({ count: sql<number>`count(*)::int` }).from(mirobrainUsageLogs).where(where),
      ]);

      res.json({ logs, total: countResult[0]?.count || 0, page, limit });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mirowatch/mirobrain/stats", requireVirtualAccess("TOOLS", "mirowatch", "VIEW"), async (_req: Request, res: Response) => {
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const [totalResult, todayResult, topUsers] = await Promise.all([
        db.select({ count: sql<number>`count(*)::int` }).from(mirobrainUsageLogs),
        db.select({ count: sql<number>`count(*)::int` }).from(mirobrainUsageLogs)
          .where(sql`${mirobrainUsageLogs.createdAt} >= ${today}`),
        db.select({
          userName: mirobrainUsageLogs.userName,
          userId: mirobrainUsageLogs.userId,
          count: sql<number>`count(*)::int`,
        })
          .from(mirobrainUsageLogs)
          .groupBy(mirobrainUsageLogs.userName, mirobrainUsageLogs.userId)
          .orderBy(sql`count(*) DESC`)
          .limit(5),
      ]);

      res.json({
        totalQueries: totalResult[0]?.count || 0,
        queriesToday: todayResult[0]?.count || 0,
        topUsers,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Partner dashboard routes
  app.get("/api/partner/my-accounts", requireAuth, async (req: Request, res: Response) => {
    try {
      const allPartners = await storage.getPartners();
      const partner = allPartners.find(p => p.userId === req.session.userId!);
      if (!partner) return res.json([]);
      const accounts = await storage.getCleaningAccounts();
      const myAccounts = accounts.filter(a => a.partnerId === partner.id);
      res.json(myAccounts);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/partner/profile", requireAuth, async (req: Request, res: Response) => {
    const allPartners = await storage.getPartners();
    const partner = allPartners.find(p => p.userId === req.session.userId!);
    res.json(partner || null);
  });

  function getTranscodedPath(originalPath: string): string {
    const parsed = path.parse(originalPath);
    return path.join(parsed.dir, `${parsed.name}_transcoded.mp4`);
  }

  async function serveVideoFromStorage(req: Request, res: Response, filename: string, originalName: string) {
    const origExt = path.extname(originalName).toLowerCase();
    const fileExt = path.extname(filename).toLowerCase();

    let serveFilename = filename;
    if ((fileExt === ".mov" || origExt === ".mov") && fileExt !== ".mp4") {
      const transcodedFilename = filename.replace(/\.[^.]+$/, "_transcoded.mp4");
      const transcodedExists = await videoStorage.videoExists(transcodedFilename);

      if (!transcodedExists) {
        try {
          const tmpDir = path.join(process.cwd(), "uploads", "tmp_transcode");
          if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
          const tmpInput = path.join(tmpDir, `input_${Date.now()}${fileExt}`);
          const tmpOutput = path.join(tmpDir, `output_${Date.now()}.mp4`);

          const downloaded = await videoStorage.downloadVideoToLocal(filename, tmpInput);
          if (!downloaded) return res.status(404).json({ message: "File not found" });

          const { execFileSync } = require("child_process");
          execFileSync("ffmpeg", ["-i", tmpInput, "-c:v", "libx264", "-c:a", "aac", "-movflags", "+faststart", tmpOutput, "-y"], { timeout: 600000 });

          await videoStorage.saveVideoFromPath(transcodedFilename, tmpOutput);
          try { fs.unlinkSync(tmpInput); } catch {}
          try { fs.unlinkSync(tmpOutput); } catch {}
        } catch (ffErr: any) {
          console.error("[VIDEO] Transcoding failed:", ffErr.message);
        }
      }

      const tcExists = await videoStorage.videoExists(transcodedFilename);
      if (tcExists) serveFilename = transcodedFilename;
    }

    const cachePath = path.join(videoCacheDir, serveFilename);
    if (!fs.existsSync(cachePath)) {
      const tmpPath = cachePath + `.tmp_${Date.now()}`;
      console.log(`[VIDEO] Downloading ${serveFilename} from Object Storage to local cache...`);
      try {
        const downloaded = await videoStorage.downloadVideoToLocal(serveFilename, tmpPath);
        if (!downloaded) return res.status(404).json({ message: "File not found" });
        fs.renameSync(tmpPath, cachePath);
        console.log(`[VIDEO] Cached ${serveFilename} (${(fs.statSync(cachePath).size / 1024 / 1024).toFixed(1)} MB)`);
      } catch (dlErr: any) {
        try { fs.unlinkSync(tmpPath); } catch {}
        throw dlErr;
      }
    }

    const serveName = originalName.replace(/\.mov$/i, ".mp4");
    serveVideoFile(req, res, cachePath, serveName);
  }

  async function serveHrVideoFromStorage(req: Request, res: Response, filename: string, originalName: string) {
    const cachePath = path.join(videoCacheDir, `hr_${filename}`);
    if (!fs.existsSync(cachePath)) {
      const tmpPath = cachePath + `.tmp_${Date.now()}`;
      console.log(`[VIDEO] Downloading HR video ${filename} from Object Storage to local cache...`);
      try {
        const downloaded = await videoStorage.downloadHrVideoToLocal(filename, tmpPath);
        if (!downloaded) return res.status(404).json({ message: "Video file not found" });
        fs.renameSync(tmpPath, cachePath);
        console.log(`[VIDEO] Cached HR video ${filename} (${(fs.statSync(cachePath).size / 1024 / 1024).toFixed(1)} MB)`);
      } catch (dlErr: any) {
        try { fs.unlinkSync(tmpPath); } catch {}
        throw dlErr;
      }
    }

    serveVideoFile(req, res, cachePath, originalName);
  }

  async function notifyPartnerSubscribers(eventType: string, title: string, message: string, link?: string) {
    try {
      const subscribers = await storage.getPartnerNotificationPreferencesByEvent(eventType);
      for (const sub of subscribers) {
        const notif = await storage.createNotification({
          userId: sub.userId,
          type: "partner_activity",
          title,
          message,
          link: link || "/cleaning/final-walkthroughs",
        });
        broadcastNotification(sub.userId, {
          id: notif.id,
          type: notif.type,
          title: notif.title,
          message: notif.message,
          link: notif.link,
        });
      }
    } catch (err: any) {
      console.error("[PARTNER NOTIFY] Error:", err.message);
    }
  }

  app.get("/api/final-walkthroughs", requireAuth, async (req: Request, res: Response) => {
    const user = await storage.getUser(req.session.userId!);
    if (!user) return res.status(401).json({ message: "Not authenticated" });
    if (user.role !== "admin" && !(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "final_walkthroughs", "VIEW"))) {
      return res.status(403).json({ message: "No access" });
    }
    try {
      const filters: any = {};
      if (req.query.partnerId) filters.partnerId = Number(req.query.partnerId);
      if (req.query.accountId) filters.accountId = Number(req.query.accountId);
      const walkthroughs = await storage.getFinalWalkthroughs(filters);
      const allPartners = await storage.getPartners();
      const allAccounts = await storage.getCleaningAccounts();
      const allUsers = await storage.getAllUsers();
      const enriched = walkthroughs.map(fw => ({
        ...fw,
        partnerName: fw.partnerId ? (allPartners.find(p => p.id === fw.partnerId)?.name || "Unknown") : null,
        assignedUserName: fw.assignedUserId ? (allUsers.find(u => u.id === fw.assignedUserId)?.name || "Unknown") : null,
        accountName: allAccounts.find(a => a.id === fw.accountId)?.name || "Unknown",
        reviewedByName: fw.reviewedById ? (allUsers.find(u => u.id === fw.reviewedById)?.name || "Unknown") : null,
      }));
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/final-walkthroughs/:id/video", requireAuth, async (req: Request, res: Response) => {
    try {
      const fw = await storage.getFinalWalkthrough(Number(req.params.id));
      if (!fw) return res.status(404).json({ message: "Not found" });
      const user = await storage.getUser(req.session.userId!);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      if (user.role === "partner") {
        const allPartners = await storage.getPartners();
        const partner = allPartners.find(p => p.userId === user.id);
        if (!partner || fw.partnerId !== partner.id) return res.status(403).json({ message: "No access" });
      } else if (user.role !== "admin" && !(await checkSubsectionAccess(user.id, "CLEANING_OPS", "final_walkthroughs", "VIEW"))) {
        return res.status(403).json({ message: "No access" });
      }
      let existsInStorage = false;
      try {
        existsInStorage = await videoStorage.videoExists(fw.filename);
      } catch (storageCheckErr: any) {
        console.error(`[VIDEO] Object storage check failed for ${fw.filename}:`, storageCheckErr.message);
      }
      if (!existsInStorage) {
        const localPath = path.join(walkthroughsDir, fw.filename);
        if (fs.existsSync(localPath)) {
          console.log(`[VIDEO] Migrating ${fw.filename} from disk to object storage (${fs.statSync(localPath).size} bytes)...`);
          try {
            await videoStorage.saveVideoFromPath(fw.filename, localPath);
            existsInStorage = true;
            console.log(`[VIDEO] Migration complete for ${fw.filename}`);
          } catch (migErr: any) {
            console.error(`[VIDEO] Migration failed for ${fw.filename}:`, migErr.message);
          }
        }
        if (!existsInStorage) {
          return res.status(404).json({ message: "File not found" });
        }
      }
      await serveVideoFromStorage(req, res, fw.filename, fw.originalName);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/final-walkthroughs", requireAuth, (req: Request, res: Response, next: any) => {
    req.setTimeout(900000);
    res.setTimeout(900000);
    next();
  }, largeVideoUpload.array("files", 10), async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "final_walkthroughs", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const files = req.files as Express.Multer.File[];
      if (!files || files.length === 0) return res.status(400).json({ message: "No files uploaded" });
      const partnerId = req.body.partnerId ? Number(req.body.partnerId) : null;
      const assignedUserId = req.body.assignedUserId ? Number(req.body.assignedUserId) : null;
      const accountId = Number(req.body.accountId);
      if (!accountId) return res.status(400).json({ message: "Account required" });
      if (!partnerId && !assignedUserId) return res.status(400).json({ message: "Partner or team member required" });

      const requestingUser = await storage.getUser(req.session.userId!);
      if (!requestingUser) return res.status(401).json({ message: "Not authenticated" });
      if (requestingUser.role !== "admin") {
        const account = await storage.getCleaningAccount(accountId);
        if (!account) return res.status(404).json({ message: "Account not found" });
        const isAssignedUser = (account as any).assignedUserId === req.session.userId;
        const isAssignedPartner = account.partnerId && partnerId === account.partnerId;
        const isSelfSubmitting = assignedUserId === req.session.userId;
        if (!isAssignedUser && !isAssignedPartner && !isSelfSubmitting) {
          return res.status(403).json({ message: "You can only upload walkthroughs for accounts assigned to you" });
        }
        if (account.latitude && account.longitude) {
          const userLat = Number(req.body.latitude);
          const userLng = Number(req.body.longitude);
          if (isNaN(userLat) || isNaN(userLng)) {
            return res.status(400).json({ message: "Location is required for walkthrough uploads" });
          }
          const distance = getDistanceMeters(userLat, userLng, account.latitude, account.longitude);
          if (distance > 150) {
            return res.status(403).json({ message: "geo_denied", distance: Math.round(distance) });
          }
        }
      }

      const ts = Date.now();
      const idPrefix = partnerId || assignedUserId;
      let finalFilename: string;
      let originalName: string;

      if (files.length === 1) {
        finalFilename = `walkthrough_${idPrefix}_${accountId}_${ts}_${files[0].originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
        await videoStorage.saveVideoFromPath(finalFilename, files[0].path);
        try { fs.unlinkSync(files[0].path); } catch {}
        originalName = files[0].originalname;
      } else {
        const tempFiles: string[] = files.map(f => f.path);
        const listFile = path.join(walkthroughsDir, `concat_${idPrefix}_${ts}.txt`);
        const listContent = tempFiles.map(f => `file '${f}'`).join("\n");
        fs.writeFileSync(listFile, listContent);
        finalFilename = `walkthrough_${idPrefix}_${accountId}_${ts}_combined.mp4`;
        const outputPath = path.join(walkthroughsDir, finalFilename);
        const { execFileSync } = require("child_process");
        try {
          execFileSync("ffmpeg", ["-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", outputPath, "-y"], { timeout: 120000 });
        } catch (ffErr: any) {
          execFileSync("ffmpeg", ["-f", "concat", "-safe", "0", "-i", listFile, "-c:v", "libx264", "-c:a", "aac", outputPath, "-y"], { timeout: 300000 });
        }
        await videoStorage.saveVideoFromPath(finalFilename, outputPath);
        try { fs.unlinkSync(outputPath); } catch {}
        for (const tf of tempFiles) { try { fs.unlinkSync(tf); } catch {} }
        try { fs.unlinkSync(listFile); } catch {}
        originalName = `combined_${files.length}_clips.mp4`;
      }

      let cleaningDurationMinutes: number | null = null;
      if (partnerId) {
        const activeClean = await storage.getActiveClean(partnerId, accountId);
        if (activeClean) {
          const started = new Date(activeClean.startedAt).getTime();
          cleaningDurationMinutes = Math.round((Date.now() - started) / 60000);
          await storage.endActiveClean(activeClean.id);
        }
      } else if (assignedUserId) {
        const activeClean = await storage.getActiveCleanByUser(assignedUserId, accountId);
        if (activeClean) {
          const started = new Date(activeClean.startedAt).getTime();
          cleaningDurationMinutes = Math.round((Date.now() - started) / 60000);
          await storage.endActiveClean(activeClean.id);
        }
      }

      const fw = await storage.createFinalWalkthrough({
        partnerId,
        assignedUserId,
        accountId,
        filename: finalFilename,
        originalName,
        notes: req.body.notes || null,
        cleaningDurationMinutes,
      });
      const acctInfo = await storage.getCleaningAccount(accountId);
      const uploaderName = assignedUserId ? (await storage.getUser(assignedUserId))?.name : partnerId ? (await storage.getPartners()).find(p => p.id === partnerId)?.name : "Someone";
      notifyPartnerSubscribers("walkthrough_uploaded", "Walkthrough Uploaded", `${uploaderName || "Someone"} uploaded a walkthrough for ${acctInfo?.name || "an account"}`, "/cleaning/final-walkthroughs");
      res.status(201).json(fw);
    } catch (err: any) {
      console.error("[Walkthrough Upload] Error:", err.message, err.stack?.substring(0, 500));
      const userMessage = err.message?.includes("Failed to save video")
        ? "Video upload to storage failed. Please try again."
        : err.message;
      res.status(500).json({ message: userMessage });
    }
  });

  app.post("/api/final-walkthroughs/init-upload", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "final_walkthroughs", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const { accountId, partnerId, assignedUserId, notes, fileName, fileSize, totalChunks } = req.body;
      if (!accountId || !fileName || !fileSize || !totalChunks) return res.status(400).json({ message: "Missing required fields" });
      if (!partnerId && !assignedUserId) return res.status(400).json({ message: "Partner or team member required" });

      const maxFileSize = 1024 * 1024 * 1024;
      const maxChunks = 250;
      if (Number(fileSize) > maxFileSize) return res.status(400).json({ message: "File exceeds 1GB limit" });
      if (Number(totalChunks) > maxChunks || Number(totalChunks) < 1) return res.status(400).json({ message: "Invalid chunk count" });

      const userSessions = [...chunkedUploads.values()].filter(s => s.userId === req.session.userId!);
      if (userSessions.length >= 3) return res.status(429).json({ message: "Too many active uploads. Please wait for current uploads to finish." });

      const requestingUser = await storage.getUser(req.session.userId!);
      if (!requestingUser) return res.status(401).json({ message: "Not authenticated" });
      if (requestingUser.role !== "admin") {
        const account = await storage.getCleaningAccount(Number(accountId));
        if (!account) return res.status(404).json({ message: "Account not found" });
        const isAssignedUser = (account as any).assignedUserId === req.session.userId;
        const isAssignedPartner = account.partnerId && Number(partnerId) === account.partnerId;
        const isSelfSubmitting = Number(assignedUserId) === req.session.userId;
        if (!isAssignedUser && !isAssignedPartner && !isSelfSubmitting) {
          return res.status(403).json({ message: "You can only upload walkthroughs for accounts assigned to you" });
        }
        if (account.latitude && account.longitude) {
          const userLat = Number(req.body.latitude);
          const userLng = Number(req.body.longitude);
          if (isNaN(userLat) || isNaN(userLng)) {
            return res.status(400).json({ message: "Location is required for walkthrough uploads" });
          }
          const distance = getDistanceMeters(userLat, userLng, account.latitude, account.longitude);
          if (distance > 150) {
            return res.status(403).json({ message: "geo_denied", distance: Math.round(distance) });
          }
        }
      }

      const uploadId = randomUUID();
      chunkedUploads.set(uploadId, {
        userId: req.session.userId!,
        accountId: Number(accountId),
        partnerId: partnerId ? Number(partnerId) : null,
        assignedUserId: assignedUserId ? Number(assignedUserId) : null,
        notes: notes || null,
        fileName,
        fileSize: Number(fileSize),
        totalChunks: Number(totalChunks),
        receivedChunks: new Map(),
        createdAt: Date.now(),
      });
      res.status(201).json({ uploadId });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/final-walkthroughs/upload-chunk", requireAuth, chunkUpload.single("chunk"), async (req: Request, res: Response) => {
    try {
      const { uploadId, chunkIndex } = req.body;
      if (!uploadId || chunkIndex === undefined) return res.status(400).json({ message: "Missing uploadId or chunkIndex" });

      const session = chunkedUploads.get(uploadId);
      if (!session) return res.status(404).json({ message: "Upload session not found or expired" });
      if (session.userId !== req.session.userId) return res.status(403).json({ message: "Not your upload session" });

      const idx = Number(chunkIndex);
      if (idx < 0 || idx >= session.totalChunks) return res.status(400).json({ message: "Chunk index out of range" });

      const file = req.file;
      if (!file) return res.status(400).json({ message: "No chunk data" });

      if (session.receivedChunks.has(idx)) {
        try { fs.unlinkSync(file.path); } catch {}
        return res.json({ received: session.receivedChunks.size, total: session.totalChunks });
      }

      session.receivedChunks.set(idx, file.path);
      res.json({ received: session.receivedChunks.size, total: session.totalChunks });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  const completingUploads = new Set<string>();

  app.post("/api/final-walkthroughs/complete-upload", requireAuth, async (req: Request, res: Response) => {
    try {
      const { uploadId } = req.body;
      if (!uploadId) return res.status(400).json({ message: "Missing uploadId" });

      if (completingUploads.has(uploadId)) return res.status(409).json({ message: "Upload is already being finalized" });

      const session = chunkedUploads.get(uploadId);
      if (!session) return res.status(404).json({ message: "Upload session not found or expired" });
      if (session.userId !== req.session.userId) return res.status(403).json({ message: "Not your upload session" });

      if (session.receivedChunks.size !== session.totalChunks) {
        return res.status(400).json({ message: `Missing chunks: received ${session.receivedChunks.size} of ${session.totalChunks}` });
      }

      completingUploads.add(uploadId);

      const ts = Date.now();
      const idPrefix = session.partnerId || session.assignedUserId;
      const safeName = session.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
      const finalFilename = `walkthrough_${idPrefix}_${session.accountId}_${ts}_${safeName}`;
      const finalPath = path.join(walkthroughsDir, finalFilename);

      const tmpDir = path.join(process.cwd(), "uploads", "tmp_chunks");
      if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      const tmpFinalPath = path.join(tmpDir, finalFilename);
      const writeStream = fs.createWriteStream(tmpFinalPath);
      for (let i = 0; i < session.totalChunks; i++) {
        const chunkPath = session.receivedChunks.get(i);
        if (!chunkPath) {
          writeStream.destroy();
          try { fs.unlinkSync(tmpFinalPath); } catch {}
          completingUploads.delete(uploadId);
          return res.status(400).json({ message: `Missing chunk ${i}` });
        }
        await new Promise<void>((resolve, reject) => {
          const readStream = fs.createReadStream(chunkPath);
          readStream.on("error", reject);
          readStream.pipe(writeStream, { end: false });
          readStream.on("end", resolve);
        });
      }

      await new Promise<void>((resolve, reject) => {
        writeStream.on("finish", resolve);
        writeStream.on("error", reject);
        writeStream.end();
      });

      await videoStorage.saveVideoFromPath(finalFilename, tmpFinalPath);
      try { fs.unlinkSync(tmpFinalPath); } catch {}
      for (const chunkPath of session.receivedChunks.values()) {
        try { fs.unlinkSync(chunkPath); } catch {}
      }
      chunkedUploads.delete(uploadId);
      completingUploads.delete(uploadId);

      let cleaningDurationMinutes: number | null = null;
      if (session.partnerId) {
        const activeClean = await storage.getActiveClean(session.partnerId, session.accountId);
        if (activeClean) {
          const started = new Date(activeClean.startedAt).getTime();
          cleaningDurationMinutes = Math.round((Date.now() - started) / 60000);
          await storage.endActiveClean(activeClean.id);
        }
      } else if (session.assignedUserId) {
        const activeClean = await storage.getActiveCleanByUser(session.assignedUserId, session.accountId);
        if (activeClean) {
          const started = new Date(activeClean.startedAt).getTime();
          cleaningDurationMinutes = Math.round((Date.now() - started) / 60000);
          await storage.endActiveClean(activeClean.id);
        }
      }

      const fw = await storage.createFinalWalkthrough({
        partnerId: session.partnerId,
        assignedUserId: session.assignedUserId,
        accountId: session.accountId,
        filename: finalFilename,
        originalName: session.fileName,
        notes: session.notes,
        cleaningDurationMinutes,
      });
      res.status(201).json(fw);
    } catch (err: any) {
      console.error("[Walkthrough Chunked Upload] Error:", err.message, err.stack?.substring(0, 500));
      completingUploads.delete(uploadId);
      const userMessage = err.message?.includes("Failed to save video")
        ? "Video upload to storage failed. Please try again."
        : err.message;
      res.status(500).json({ message: userMessage });
    }
  });

  app.delete("/api/final-walkthroughs/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "final_walkthroughs", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const fw = await storage.getFinalWalkthrough(Number(req.params.id));
      if (!fw) return res.status(404).json({ message: "Not found" });
      await videoStorage.deleteVideo(fw.filename);
      const transcodedFilename = fw.filename.replace(/\.[^.]+$/, "_transcoded.mp4");
      await videoStorage.deleteVideo(transcodedFilename);
      await storage.deleteFinalWalkthrough(fw.id);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/final-walkthroughs/:id/review", requireAuth, async (req: Request, res: Response) => {
    const user = await storage.getUser(req.session.userId!);
    if (!user) return res.status(401).json({ message: "Not authenticated" });
    const isAdmin = user.role === "admin";
    const canApprove = await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "approve_walkthroughs", "EDIT");
    if (!isAdmin && !canApprove) return res.status(403).json({ message: "No permission to review walkthroughs" });
    try {
      const { status, notes } = req.body;
      if (!status || !["approved", "denied"].includes(status)) return res.status(400).json({ message: "Status must be 'approved' or 'denied'" });
      const fw = await storage.getFinalWalkthrough(Number(req.params.id));
      if (!fw) return res.status(404).json({ message: "Walkthrough not found" });
      const updated = await storage.updateFinalWalkthroughReview(fw.id, {
        approvalStatus: status,
        reviewedById: req.session.userId!,
        reviewedAt: new Date(),
        reviewNotes: status === "denied" ? (notes || null) : null,
      });
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/final-walkthroughs/approval-stats", requireAuth, async (req: Request, res: Response) => {
    const user = await storage.getUser(req.session.userId!);
    if (!user) return res.status(401).json({ message: "Not authenticated" });
    if (user.role !== "admin" && !(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "final_walkthroughs", "VIEW"))) {
      return res.status(403).json({ message: "No access" });
    }
    try {
      const allWalkthroughs = await storage.getFinalWalkthroughs({});
      const allPartners = await storage.getPartners();
      const allUsers = await storage.getAllUsers();
      const stats: Record<string, { name: string; type: string; approved: number; denied: number; pending: number }> = {};
      for (const fw of allWalkthroughs) {
        let key: string;
        let name: string;
        let type: string;
        if (fw.partnerId) {
          key = `partner_${fw.partnerId}`;
          name = allPartners.find(p => p.id === fw.partnerId)?.name || "Unknown Partner";
          type = "Partner";
        } else if (fw.assignedUserId) {
          key = `user_${fw.assignedUserId}`;
          name = allUsers.find(u => u.id === fw.assignedUserId)?.name || "Unknown";
          type = "US Team";
        } else {
          continue;
        }
        if (!stats[key]) stats[key] = { name, type, approved: 0, denied: 0, pending: 0 };
        if (fw.approvalStatus === "approved") stats[key].approved++;
        else if (fw.approvalStatus === "denied") stats[key].denied++;
        else stats[key].pending++;
      }
      res.json(Object.values(stats));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/partner-notification-users", requireAuth, async (req: Request, res: Response) => {
    const user = await storage.getUser(req.session.userId!);
    if (!user) return res.status(401).json({ message: "Not authenticated" });
    const isAdmin = user.role === "admin";
    const canManage = await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "partner_notifications", "VIEW");
    if (!isAdmin && !canManage) return res.status(403).json({ message: "No access" });
    try {
      const allUsers = await storage.getAllUsers();
      const eligible = allUsers
        .filter(u => u.role === "admin" || u.role === "team_member")
        .map(u => ({ id: u.id, name: u.name, role: u.role }));
      res.json(eligible);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/partner-notification-preferences", requireAuth, async (req: Request, res: Response) => {
    const user = await storage.getUser(req.session.userId!);
    if (!user) return res.status(401).json({ message: "Not authenticated" });
    const isAdmin = user.role === "admin";
    const canManage = await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "partner_notifications", "VIEW");
    if (!isAdmin && !canManage) return res.status(403).json({ message: "No access" });
    try {
      const prefs = await storage.getPartnerNotificationPreferences();
      const allUsers = await storage.getAllUsers();
      const enriched = prefs.map(p => ({
        ...p,
        userName: allUsers.find(u => u.id === p.userId)?.name || "Unknown",
      }));
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/partner-notification-preferences", requireAuth, async (req: Request, res: Response) => {
    const user = await storage.getUser(req.session.userId!);
    if (!user) return res.status(401).json({ message: "Not authenticated" });
    const isAdmin = user.role === "admin";
    const canManage = await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "partner_notifications", "EDIT");
    if (!isAdmin && !canManage) return res.status(403).json({ message: "No access" });
    try {
      const { userId, eventType } = req.body;
      if (!userId || !eventType) return res.status(400).json({ message: "userId and eventType required" });
      const validEvents = ["questionnaire_submitted", "walkthrough_uploaded", "clean_started", "clean_ended"];
      if (!validEvents.includes(eventType)) return res.status(400).json({ message: "Invalid event type" });
      const pref = await storage.createPartnerNotificationPreference({ userId: Number(userId), eventType, enabled: true });
      res.status(201).json(pref);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/partner-notification-preferences/:id", requireAuth, async (req: Request, res: Response) => {
    const user = await storage.getUser(req.session.userId!);
    if (!user) return res.status(401).json({ message: "Not authenticated" });
    const isAdmin = user.role === "admin";
    const canManage = await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "partner_notifications", "EDIT");
    if (!isAdmin && !canManage) return res.status(403).json({ message: "No access" });
    try {
      await storage.deletePartnerNotificationPreference(Number(req.params.id));
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/partner/final-walkthroughs", requireAuth, upload.array("files", 10), async (req: Request, res: Response) => {
    try {
      const allPartners = await storage.getPartners();
      const partner = allPartners.find(p => p.userId === req.session.userId!);
      if (!partner) return res.status(403).json({ message: "Not a partner" });
      const files = req.files as Express.Multer.File[];
      if (!files || files.length === 0) return res.status(400).json({ message: "No files uploaded" });
      const accountId = Number(req.body.accountId);
      if (!accountId) return res.status(400).json({ message: "Account required" });
      const accounts = await storage.getCleaningAccounts();
      const account = accounts.find(a => a.id === accountId && a.partnerId === partner.id);
      if (!account) return res.status(403).json({ message: "Account not assigned to you" });

      const userLat = Number(req.body.latitude);
      const userLng = Number(req.body.longitude);
      if (account.latitude && account.longitude) {
        if (isNaN(userLat) || isNaN(userLng)) {
          return res.status(400).json({ message: "Location is required for walkthrough uploads" });
        }
        const distance = getDistanceMeters(userLat, userLng, account.latitude, account.longitude);
        if (distance > 150) {
          return res.status(403).json({ message: "geo_denied", distance: Math.round(distance) });
        }
      }

      const ts = Date.now();
      let finalFilename: string;
      let originalName: string;

      if (files.length === 1) {
        finalFilename = `walkthrough_${partner.id}_${accountId}_${ts}_${files[0].originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
        await videoStorage.saveVideoFromBuffer(finalFilename, files[0].buffer);
        originalName = files[0].originalname;
      } else {
        const tmpDir = path.join(process.cwd(), "uploads", "tmp_partner");
        if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
        const tempFiles: string[] = [];
        for (let i = 0; i < files.length; i++) {
          const tempName = `temp_${partner.id}_${ts}_${i}${path.extname(files[i].originalname) || ".mp4"}`;
          const tempPath = path.join(tmpDir, tempName);
          fs.writeFileSync(tempPath, files[i].buffer);
          tempFiles.push(tempPath);
        }
        const listFile = path.join(tmpDir, `concat_${partner.id}_${ts}.txt`);
        const listContent = tempFiles.map(f => `file '${f}'`).join("\n");
        fs.writeFileSync(listFile, listContent);
        finalFilename = `walkthrough_${partner.id}_${accountId}_${ts}_combined.mp4`;
        const outputPath = path.join(tmpDir, finalFilename);
        const { execSync } = require("child_process");
        try {
          execSync(`ffmpeg -f concat -safe 0 -i "${listFile}" -c copy "${outputPath}" -y`, { timeout: 120000 });
        } catch (ffErr: any) {
          execSync(`ffmpeg -f concat -safe 0 -i "${listFile}" -c:v libx264 -c:a aac "${outputPath}" -y`, { timeout: 300000 });
        }
        await videoStorage.saveVideoFromPath(finalFilename, outputPath);
        try { fs.unlinkSync(outputPath); } catch {}
        for (const tf of tempFiles) { try { fs.unlinkSync(tf); } catch {} }
        try { fs.unlinkSync(listFile); } catch {}
        originalName = `combined_${files.length}_clips.mp4`;
      }

      let cleaningDurationMinutes: number | null = null;
      const activeClean = await storage.getActiveClean(partner.id, accountId);
      if (activeClean) {
        const started = new Date(activeClean.startedAt).getTime();
        const now = Date.now();
        cleaningDurationMinutes = Math.round((now - started) / 60000);
        await storage.endActiveClean(activeClean.id);
      }

      const fw = await storage.createFinalWalkthrough({
        partnerId: partner.id,
        accountId,
        filename: finalFilename,
        originalName,
        notes: req.body.notes || null,
        cleaningDurationMinutes,
      });
      notifyPartnerSubscribers("walkthrough_uploaded", "Walkthrough Uploaded", `${partner.name} uploaded a walkthrough for ${account.name || "an account"}`, "/cleaning/final-walkthroughs");
      res.status(201).json(fw);
    } catch (err: any) {
      console.error("[Partner Walkthrough Upload] Error:", err.message, err.stack?.substring(0, 500));
      const userMessage = err.message?.includes("Failed to save video")
        ? "Video upload to storage failed. Please try again."
        : err.message;
      res.status(500).json({ message: userMessage });
    }
  });

  app.delete("/api/partner/final-walkthroughs/:id", requireAuth, async (req: Request, res: Response) => {
    try {
      const allPartners = await storage.getPartners();
      const partner = allPartners.find(p => p.userId === req.session.userId!);
      if (!partner) return res.status(403).json({ message: "Not a partner" });
      const fw = await storage.getFinalWalkthrough(Number(req.params.id));
      if (!fw) return res.status(404).json({ message: "Not found" });
      if (fw.partnerId !== partner.id) return res.status(403).json({ message: "Not your walkthrough" });
      await videoStorage.deleteVideo(fw.filename);
      const transcodedFilename = fw.filename.replace(/\.[^.]+$/, "_transcoded.mp4");
      await videoStorage.deleteVideo(transcodedFilename);
      await storage.deleteFinalWalkthrough(fw.id);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/partner/final-walkthroughs", requireAuth, async (req: Request, res: Response) => {
    try {
      const allPartners = await storage.getPartners();
      const partner = allPartners.find(p => p.userId === req.session.userId!);
      if (!partner) return res.json([]);
      const walkthroughs = await storage.getFinalWalkthroughs({ partnerId: partner.id });
      const accounts = await storage.getCleaningAccounts();
      const enriched = walkthroughs.map(fw => ({
        ...fw,
        accountName: accounts.find(a => a.id === fw.accountId)?.name || "Unknown",
      }));
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Partner Active Cleans Routes
  app.post("/api/partner/start-clean", requireAuth, async (req: Request, res: Response) => {
    try {
      const allPartners = await storage.getPartners();
      const partner = allPartners.find(p => p.userId === req.session.userId!);
      if (!partner) return res.status(403).json({ message: "Not a partner" });

      const accountId = Number(req.body.accountId);
      const userLat = Number(req.body.latitude);
      const userLng = Number(req.body.longitude);
      if (!accountId || isNaN(userLat) || isNaN(userLng)) return res.status(400).json({ message: "Account and location required" });

      const accounts = await storage.getCleaningAccounts();
      const account = accounts.find(a => a.id === accountId && a.partnerId === partner.id);
      if (!account) return res.status(403).json({ message: "Account not assigned to you" });

      if (account.latitude && account.longitude) {
        const distance = getDistanceMeters(userLat, userLng, account.latitude, account.longitude);
        if (distance > 150) {
          return res.status(403).json({ message: "geo_denied", distance: Math.round(distance) });
        }
      }

      const existing = await storage.getActiveClean(partner.id, accountId);
      if (existing) return res.status(400).json({ message: "Clean already in progress for this account" });

      const clean = await storage.createActiveClean({ partnerId: partner.id, accountId });
      notifyPartnerSubscribers("clean_started", "Clean Started", `${partner.name} started cleaning at ${account.name || "an account"}`, "/cleaning/accounts");
      res.status(201).json(clean);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });


  app.get("/api/partner/active-cleans", requireAuth, async (req: Request, res: Response) => {
    try {
      const allPartners = await storage.getPartners();
      const partner = allPartners.find(p => p.userId === req.session.userId!);
      if (!partner) return res.json([]);
      const cleans = await storage.getActiveCleansByPartner(partner.id);
      res.json(cleans);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/partner/check-geo", requireAuth, async (req: Request, res: Response) => {
    try {
      const allPartners = await storage.getPartners();
      const partner = allPartners.find(p => p.userId === req.session.userId!);
      if (!partner) return res.status(403).json({ message: "Not a partner" });

      const accountId = Number(req.body.accountId);
      const userLat = Number(req.body.latitude);
      const userLng = Number(req.body.longitude);
      if (!accountId || isNaN(userLat) || isNaN(userLng)) return res.status(400).json({ message: "Account and location required" });

      const accounts = await storage.getCleaningAccounts();
      const account = accounts.find(a => a.id === accountId && a.partnerId === partner.id);
      if (!account) return res.status(403).json({ message: "Account not assigned to you" });

      if (!account.latitude || !account.longitude) {
        return res.json({ allowed: true, distance: 0 });
      }

      const distance = getDistanceMeters(userLat, userLng, account.latitude, account.longitude);
      res.json({ allowed: distance <= 150, distance: Math.round(distance) });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // US Team Member geo-verified clean and walkthrough routes
  app.post("/api/team/start-clean", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      if (!user || user.role !== "team_member") return res.status(403).json({ message: "Not a team member" });

      const accountId = Number(req.body.accountId);
      const userLat = Number(req.body.latitude);
      const userLng = Number(req.body.longitude);
      if (!accountId || isNaN(userLat) || isNaN(userLng)) return res.status(400).json({ message: "Account and location required" });

      const account = await storage.getCleaningAccount(accountId);
      if (!account || account.assignedUserId !== userId) return res.status(403).json({ message: "Account not assigned to you" });

      if (account.latitude && account.longitude) {
        const distance = getDistanceMeters(userLat, userLng, account.latitude, account.longitude);
        if (distance > 150) {
          return res.status(403).json({ message: "geo_denied", distance: Math.round(distance) });
        }
      }

      const existing = await storage.getActiveCleanByUser(userId, accountId);
      if (existing) return res.status(400).json({ message: "Clean already in progress for this account" });

      const clean = await storage.createActiveClean({ userId, accountId });
      res.status(201).json(clean);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });


  app.get("/api/team/active-cleans", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      if (!user || (user.role !== "team_member" && user.role !== "admin")) return res.status(403).json({ message: "Not authorized" });
      const cleans = await storage.getActiveCleansByUser(userId);
      res.json(cleans);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/team/check-geo", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      if (!user || (user.role !== "team_member" && user.role !== "admin")) return res.status(403).json({ message: "Not authorized" });

      const accountId = Number(req.body.accountId);
      const userLat = Number(req.body.latitude);
      const userLng = Number(req.body.longitude);
      if (!accountId || isNaN(userLat) || isNaN(userLng)) return res.status(400).json({ message: "Account and location required" });

      const account = await storage.getCleaningAccount(accountId);
      if (!account) return res.status(404).json({ message: "Account not found" });

      const isAssigned = account.assignedUserId === userId;
      if (!isAssigned && user.role !== "admin") return res.status(403).json({ message: "Account not assigned to you" });

      if (!account.latitude || !account.longitude) {
        return res.json({ allowed: true, distance: 0 });
      }

      const distance = getDistanceMeters(userLat, userLng, account.latitude, account.longitude);
      res.json({ allowed: distance <= 150, distance: Math.round(distance) });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Partner Package Routes (Admin)
  const partnerPackagesDir = path.join(process.cwd(), "uploads", "partner-packages");
  if (!fs.existsSync(partnerPackagesDir)) fs.mkdirSync(partnerPackagesDir, { recursive: true });

  app.get("/api/cleaning-accounts/:id/partner-package", requireAuth, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const accountId = Number(req.params.id);
      if (user.role === "admin") {
      } else if (user.role === "partner") {
        const allPartners = await storage.getPartners();
        const partner = allPartners.find(p => p.userId === user.id);
        const accounts = await storage.getCleaningAccounts();
        const isAssigned = accounts.some(a => a.id === accountId && a.partnerId === partner?.id);
        if (!isAssigned) return res.status(403).json({ message: "Not your account" });
      } else {
        if (!(await checkSubsectionAccess(user.id, "CLEANING_OPS", "accounts", "VIEW"))) {
          return res.status(403).json({ message: "No access" });
        }
      }
      const pkg = await storage.getPartnerPackage(accountId);
      if (!pkg) return res.json(null);
      const { partnerAgreementFile, keyHolderAgreementFile, accountGraphicFile, ...meta } = pkg;
      res.json({
        ...meta,
        hasPartnerAgreement: !!partnerAgreementFile,
        hasKeyHolderAgreement: !!keyHolderAgreementFile,
        hasAccountGraphic: !!accountGraphicFile,
        hasVideoTour: !!pkg.videoTourFilename,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/cleaning-accounts/:id/partner-package", requireAuth, upload.fields([
    { name: "videoTour", maxCount: 1 },
    { name: "partnerAgreement", maxCount: 1 },
    { name: "keyHolderAgreement", maxCount: 1 },
    { name: "accountGraphic", maxCount: 1 },
  ]), async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "accounts", "EDIT"))) {
      return res.status(403).json({ message: "No access" });
    }
    try {
      const accountId = Number(req.params.id);
      const files = req.files as { [fieldname: string]: Express.Multer.File[] };
      const updateData: any = {};

      if (files.videoTour && files.videoTour[0]) {
        const vf = files.videoTour[0];
        const fname = `pkg_video_${accountId}_${Date.now()}_${vf.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
        fs.writeFileSync(path.join(partnerPackagesDir, fname), vf.buffer);
        updateData.videoTourFilename = fname;
        updateData.videoTourOriginalName = vf.originalname;
      }

      if (files.partnerAgreement && files.partnerAgreement[0]) {
        const pf = files.partnerAgreement[0];
        updateData.partnerAgreementFile = pf.buffer.toString("base64");
        updateData.partnerAgreementOriginalName = pf.originalname;
      }

      if (files.keyHolderAgreement && files.keyHolderAgreement[0]) {
        const kf = files.keyHolderAgreement[0];
        updateData.keyHolderAgreementFile = kf.buffer.toString("base64");
        updateData.keyHolderAgreementOriginalName = kf.originalname;
      }

      if (files.accountGraphic && files.accountGraphic[0]) {
        const gf = files.accountGraphic[0];
        updateData.accountGraphicFile = gf.buffer.toString("base64");
        updateData.accountGraphicOriginalName = gf.originalname;
      }

      const pkg = await storage.upsertPartnerPackage(accountId, updateData);
      res.json(pkg);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/cleaning-accounts/:id/partner-package/video", requireAuth, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const accountId = Number(req.params.id);
      if (user.role === "partner") {
        const allPartners = await storage.getPartners();
        const partner = allPartners.find(p => p.userId === user.id);
        const accounts = await storage.getCleaningAccounts();
        if (!accounts.some(a => a.id === accountId && a.partnerId === partner?.id)) {
          return res.status(403).json({ message: "Not your account" });
        }
      } else if (user.role !== "admin") {
        if (!(await checkSubsectionAccess(user.id, "CLEANING_OPS", "accounts", "VIEW"))) {
          return res.status(403).json({ message: "No access" });
        }
      }
      const pkg = await storage.getPartnerPackage(accountId);
      if (!pkg || !pkg.videoTourFilename) return res.status(404).json({ message: "No video tour" });
      const filePath = path.join(partnerPackagesDir, pkg.videoTourFilename);
      if (!fs.existsSync(filePath)) return res.status(404).json({ message: "Video file not found" });
      serveVideoFile(req, res, filePath, pkg.videoTourFilename);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/cleaning-accounts/:id/partner-package/document/:docType", requireAuth, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const accountId = Number(req.params.id);
      if (user.role === "partner") {
        const allPartners = await storage.getPartners();
        const partner = allPartners.find(p => p.userId === user.id);
        const accounts = await storage.getCleaningAccounts();
        if (!accounts.some(a => a.id === accountId && a.partnerId === partner?.id)) {
          return res.status(403).json({ message: "Not your account" });
        }
      } else if (user.role !== "admin") {
        if (!(await checkSubsectionAccess(user.id, "CLEANING_OPS", "accounts", "VIEW"))) {
          return res.status(403).json({ message: "No access" });
        }
      }
      const pkg = await storage.getPartnerPackage(accountId);
      if (!pkg) return res.status(404).json({ message: "No package" });
      const { docType } = req.params;
      let fileData: string | null = null;
      let originalName = "";
      if (docType === "partner-agreement") {
        fileData = pkg.partnerAgreementFile;
        originalName = pkg.partnerAgreementOriginalName || "partner_agreement.pdf";
      } else if (docType === "key-holder-agreement") {
        fileData = pkg.keyHolderAgreementFile;
        originalName = pkg.keyHolderAgreementOriginalName || "key_holder_agreement.pdf";
      } else if (docType === "account-graphic") {
        fileData = pkg.accountGraphicFile;
        originalName = pkg.accountGraphicOriginalName || "account_graphic.png";
      } else {
        return res.status(400).json({ message: "Invalid document type" });
      }
      if (!fileData) return res.status(404).json({ message: "Document not uploaded" });
      const buffer = Buffer.from(fileData, "base64");
      const ext = originalName.split(".").pop()?.toLowerCase() || "";
      const mimeTypes: Record<string, string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
      res.setHeader("Content-Type", mimeTypes[ext] || "application/octet-stream");
      res.setHeader("Content-Disposition", `inline; filename="${originalName}"`);
      res.send(buffer);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Partner Package Routes (Partner-facing)
  app.get("/api/partner/package-status", requireAuth, async (req: Request, res: Response) => {
    try {
      const allPartners = await storage.getPartners();
      const partner = allPartners.find(p => p.userId === req.session.userId!);
      if (!partner) return res.json({ packages: [], allComplete: true });
      const accounts = await storage.getCleaningAccounts();
      const myAccounts = accounts.filter(a => a.partnerId === partner.id);
      const completions = await storage.getPartnerPackageCompletions(partner.id);
      const results = [];
      for (const account of myAccounts) {
        const pkg = await storage.getPartnerPackage(account.id);
        if (!pkg) continue;
        const hasAnyContent = pkg.videoTourFilename || pkg.partnerAgreementFile || pkg.keyHolderAgreementFile || pkg.accountGraphicFile;
        if (!hasAnyContent) continue;
        const completion = completions.find(c => c.accountId === account.id);
        results.push({
          accountId: account.id,
          accountName: account.name,
          hasVideoTour: !!pkg.videoTourFilename,
          hasPartnerAgreement: !!pkg.partnerAgreementFile,
          hasKeyHolderAgreement: !!pkg.keyHolderAgreementFile,
          hasAccountGraphic: !!pkg.accountGraphicFile,
          videoWatched: completion?.videoWatched || false,
          graphicAcknowledged: completion?.graphicAcknowledged || false,
          partnerAgreementSigned: completion?.partnerAgreementSigned || false,
          keyHolderAgreementSigned: completion?.keyHolderAgreementSigned || false,
          completedAt: completion?.completedAt || null,
        });
      }
      const allComplete = results.every(r => {
        const videoOk = !r.hasVideoTour || r.videoWatched;
        const graphicOk = !r.hasAccountGraphic || r.graphicAcknowledged;
        const paOk = !r.hasPartnerAgreement || r.partnerAgreementSigned;
        const khOk = !r.hasKeyHolderAgreement || r.keyHolderAgreementSigned;
        return videoOk && graphicOk && paOk && khOk;
      });
      res.json({ packages: results, allComplete });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/partner/accounts/:id/package/video-watched", requireAuth, async (req: Request, res: Response) => {
    try {
      const allPartners = await storage.getPartners();
      const partner = allPartners.find(p => p.userId === req.session.userId!);
      if (!partner) return res.status(403).json({ message: "Not a partner" });
      const accounts = await storage.getCleaningAccounts();
      const account = accounts.find(a => a.id === Number(req.params.id) && a.partnerId === partner.id);
      if (!account) return res.status(403).json({ message: "Not your account" });
      const comp = await storage.upsertPartnerPackageCompletion(partner.id, account.id, { videoWatched: true });
      res.json(comp);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/partner/accounts/:id/package/graphic-ack", requireAuth, async (req: Request, res: Response) => {
    try {
      const allPartners = await storage.getPartners();
      const partner = allPartners.find(p => p.userId === req.session.userId!);
      if (!partner) return res.status(403).json({ message: "Not a partner" });
      const accounts = await storage.getCleaningAccounts();
      const account = accounts.find(a => a.id === Number(req.params.id) && a.partnerId === partner.id);
      if (!account) return res.status(403).json({ message: "Not your account" });
      const comp = await storage.upsertPartnerPackageCompletion(partner.id, account.id, { graphicAcknowledged: true });
      res.json(comp);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/partner/accounts/:id/package/sign", requireAuth, async (req: Request, res: Response) => {
    try {
      const allPartners = await storage.getPartners();
      const partner = allPartners.find(p => p.userId === req.session.userId!);
      if (!partner) return res.status(403).json({ message: "Not a partner" });
      const accounts = await storage.getCleaningAccounts();
      const account = accounts.find(a => a.id === Number(req.params.id) && a.partnerId === partner.id);
      if (!account) return res.status(403).json({ message: "Not your account" });
      const { docType, name, signatureBase64 } = req.body;
      if (!docType || !name || !signatureBase64) return res.status(400).json({ message: "Missing required fields" });
      const updateData: any = {};
      if (docType === "partner_agreement") {
        updateData.partnerAgreementSigned = true;
        updateData.partnerAgreementSignedName = name;
        updateData.partnerAgreementSignature = signatureBase64;
      } else if (docType === "key_holder_agreement") {
        updateData.keyHolderAgreementSigned = true;
        updateData.keyHolderAgreementSignedName = name;
        updateData.keyHolderAgreementSignature = signatureBase64;
      } else {
        return res.status(400).json({ message: "Invalid document type" });
      }
      const comp = await storage.upsertPartnerPackageCompletion(partner.id, account.id, updateData);
      res.json(comp);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Partner Questionnaire Routes
  function stripBase64FromQuestionnaire(pq: any) {
    if (!pq) return pq;
    const { driverLicenseData, w9Data, insuranceData, ...rest } = pq;
    return rest;
  }

  app.get("/api/partner-questionnaire", requireAuth, async (req: Request, res: Response) => {
    const pq = await storage.getPartnerQuestionnaireByUserId(req.session.userId!);
    res.json(pq ? stripBase64FromQuestionnaire(pq) : null);
  });

  app.post("/api/partner-questionnaire", requireAuth, async (req: Request, res: Response) => {
    try {
      const existing = await storage.getPartnerQuestionnaireByUserId(req.session.userId!);
      if (existing) {
        const { status, adminNotes, reviewedAt, reviewedBy, ...updateData } = req.body;
        const updated = await storage.updatePartnerQuestionnaire(existing.id, updateData);
        return res.json(stripBase64FromQuestionnaire(updated));
      }
      const pq = await storage.createPartnerQuestionnaire({
        ...req.body,
        userId: req.session.userId!,
        status: "draft",
      });
      res.json(stripBase64FromQuestionnaire(pq));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/partner-questionnaire/submit", requireAuth, async (req: Request, res: Response) => {
    try {
      const existing = await storage.getPartnerQuestionnaireByUserId(req.session.userId!);
      if (!existing) return res.status(404).json({ message: "No questionnaire found" });
      const updated = await storage.updatePartnerQuestionnaire(existing.id, {
        ...req.body,
        status: "submitted",
        submittedAt: new Date(),
        adminNotes: null,
      });
      const submitter = await storage.getUser(req.session.userId!);
      notifyPartnerSubscribers("questionnaire_submitted", "Questionnaire Submitted", `${submitter?.name || "A partner"} has submitted their questionnaire`, "/cleaning/partners");
      res.json(stripBase64FromQuestionnaire(updated));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  const ALLOWED_DOC_MIMES = ["application/pdf", "image/jpeg", "image/png"];

  const partnerDocUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
  });

  const docFieldMap: Record<string, { data: string; name: string; mime: string; file: string }> = {
    driverLicenseFile: { data: "driverLicenseData", name: "driverLicenseName", mime: "driverLicenseMime", file: "driverLicenseFile" },
    w9File: { data: "w9Data", name: "w9Name", mime: "w9Mime", file: "w9File" },
    insuranceFile: { data: "insuranceData", name: "insuranceName", mime: "insuranceMime", file: "insuranceFile" },
  };

  app.post("/api/partner-questionnaire/upload/:field", requireAuth, partnerDocUpload.single("file"), async (req: Request, res: Response) => {
    try {
      const field = req.params.field as string;
      if (!docFieldMap[field]) {
        return res.status(400).json({ message: "Invalid field" });
      }
      if (!req.file) return res.status(400).json({ message: "No file uploaded" });

      if (!ALLOWED_DOC_MIMES.includes(req.file.mimetype)) {
        return res.status(400).json({ message: "Invalid file type. Please upload a PDF, JPEG, or PNG file." });
      }

      let existing = await storage.getPartnerQuestionnaireByUserId(req.session.userId!);
      if (!existing) {
        existing = await storage.createPartnerQuestionnaire({ userId: req.session.userId!, status: "draft" });
      }

      const cols = docFieldMap[field];
      const base64Data = req.file.buffer.toString("base64");
      const updated = await storage.updatePartnerQuestionnaire(existing.id, {
        [cols.file]: req.file.originalname,
        [cols.data]: base64Data,
        [cols.name]: req.file.originalname,
        [cols.mime]: req.file.mimetype,
      } as any);
      res.json(stripBase64FromQuestionnaire(updated));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/partner-questionnaire/download/:field", requireAuth, async (req: Request, res: Response) => {
    const field = req.params.field as string;
    if (!docFieldMap[field]) return res.status(400).json({ message: "Invalid field" });
    const currentUser = await storage.getUser(req.session.userId!);
    const requestedUserId = req.query.userId ? Number(req.query.userId) : req.session.userId!;
    if (requestedUserId !== req.session.userId!) {
      const isAdmin = currentUser?.role === "admin";
      const hasPartnerAccess = await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "manage_partners", "VIEW");
      if (!isAdmin && !hasPartnerAccess) {
        return res.status(403).json({ message: "Access denied" });
      }
    }
    const pq = await storage.getPartnerQuestionnaireByUserId(requestedUserId);
    if (!pq) return res.status(404).json({ message: "File not found" });
    const cols = docFieldMap[field];
    const data = (pq as any)[cols.data] as string | null;
    const fileName = (pq as any)[cols.name] as string || "document";
    const mimeType = (pq as any)[cols.mime] as string || "application/octet-stream";
    if (!data) return res.status(404).json({ message: "File not found" });
    const buffer = Buffer.from(data, "base64");
    res.setHeader("Content-Type", mimeType);
    res.setHeader("Content-Disposition", `inline; filename="${fileName}"`);
    res.setHeader("Content-Length", buffer.length);
    res.send(buffer);
  });

  app.delete("/api/partner-questionnaire/document/:field", requireAuth, async (req: Request, res: Response) => {
    const field = req.params.field as string;
    if (!docFieldMap[field]) return res.status(400).json({ message: "Invalid field" });
    const existing = await storage.getPartnerQuestionnaireByUserId(req.session.userId!);
    if (!existing || !(existing as any)[docFieldMap[field].file]) return res.status(404).json({ message: "No file to delete" });
    const cols = docFieldMap[field];
    const updated = await storage.updatePartnerQuestionnaire(existing.id, {
      [cols.file]: null,
      [cols.data]: null,
      [cols.name]: null,
      [cols.mime]: null,
    } as any);
    res.json(updated);
  });

  app.get("/api/admin/partners-overview", requireAdminOrPartnerManager, async (_req: Request, res: Response) => {
    try {
      const allUsers = await storage.getAllUsers();
      const partnerUsers = allUsers.filter(u => u.role === "partner");
      const questionnaires = await storage.getPartnerQuestionnaires();
      const qByUserId = new Map(questionnaires.map(q => [q.userId, q]));
      const allPartners = await storage.getPartners();
      const partnerByUserId = new Map(allPartners.filter(p => p.userId).map(p => [p.userId!, p]));
      const accounts = await storage.getCleaningAccounts();

      const partnerAccountCounts = new Map<number, number>();
      for (const a of accounts) {
        if (a.partnerId) {
          partnerAccountCounts.set(a.partnerId, (partnerAccountCounts.get(a.partnerId) || 0) + 1);
        }
      }

      const overview = partnerUsers.map(u => {
        const q = qByUserId.get(u.id);
        const partner = partnerByUserId.get(u.id);
        let category: string;
        if (q?.status === "approved" && partner) {
          category = "approved";
        } else if (q?.status === "submitted") {
          category = "awaiting_approval";
        } else if (q?.status === "declined") {
          category = "declined";
        } else {
          category = "pending_questionnaire";
        }
        return {
          userId: u.id,
          name: u.name,
          username: u.username,
          category,
          questionnaire: q ? {
            id: q.id,
            status: q.status,
            companyName: q.companyName,
            mainEmail: q.mainEmail,
            mainPhone: q.mainPhone,
            serviceType: q.serviceType,
            submittedAt: q.submittedAt,
            createdAt: q.createdAt,
          } : null,
          partner: partner ? {
            id: partner.id,
            name: partner.name,
            region: partner.region,
            status: partner.status,
            startDate: partner.startDate,
            phone: partner.phone,
            email: partner.email,
            accountCount: partnerAccountCounts.get(partner.id) || 0,
          } : null,
          createdAt: u.createdAt,
        };
      });

      res.json(overview);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Admin partner questionnaire routes
  app.get("/api/admin/partner-questionnaires", requireAdminOrPartnerManager, async (_req: Request, res: Response) => {
    const all = await storage.getPartnerQuestionnaires();
    const withUsers = await Promise.all(all.map(async (pq) => {
      const user = await storage.getUser(pq.userId);
      return { ...stripBase64FromQuestionnaire(pq), userName: user?.name || "Unknown", username: user?.username || "" };
    }));
    res.json(withUsers);
  });

  app.get("/api/admin/partner-questionnaires/:id", requireAdminOrPartnerManager, async (req: Request, res: Response) => {
    const pq = await storage.getPartnerQuestionnaire(Number(req.params.id));
    if (!pq) return res.status(404).json({ message: "Not found" });
    const user = await storage.getUser(pq.userId);
    res.json({ ...stripBase64FromQuestionnaire(pq), userName: user?.name || "Unknown", username: user?.username || "" });
  });

  app.post("/api/admin/partner-questionnaires/:id/approve", requireAdminOrPartnerManager, async (req: Request, res: Response) => {
    try {
      const pq = await storage.getPartnerQuestionnaire(Number(req.params.id));
      if (!pq) return res.status(404).json({ message: "Not found" });

      const user = await storage.getUser(pq.userId);
      const partner = await storage.createPartner({
        name: user?.name || pq.mainContactName || "Partner",
        phone: pq.mainPhone || null,
        email: pq.mainEmail || null,
        region: pq.township || null,
        userId: pq.userId,
        createdById: req.session.userId!,
      });

      const updated = await storage.updatePartnerQuestionnaire(pq.id, {
        status: "approved",
        reviewedAt: new Date(),
        reviewedBy: req.session.userId!,
        adminNotes: null,
        partnerId: partner.id,
      });
      res.json(stripBase64FromQuestionnaire(updated));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/admin/partner-questionnaires/:id/decline", requireAdminOrPartnerManager, async (req: Request, res: Response) => {
    try {
      const { notes } = req.body;
      const updated = await storage.updatePartnerQuestionnaire(Number(req.params.id), {
        status: "declined",
        reviewedAt: new Date(),
        reviewedBy: req.session.userId!,
        adminNotes: notes || "Please review and correct your submission.",
      });
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/admin/partner-questionnaires/:id", requireAdminOrPartnerManager, async (req: Request, res: Response) => {
    try {
      const pq = await storage.getPartnerQuestionnaire(Number(req.params.id));
      if (!pq) return res.status(404).json({ message: "Not found" });

      if (pq.partnerId) {
        await storage.updatePartnerQuestionnaire(pq.id, { partnerId: null } as any);
        try {
          await storage.deletePartner(pq.partnerId);
        } catch {}
      }

      await storage.deletePartnerQuestionnaire(pq.id);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ===== Sales Follow-Up Log Routes =====
  app.get("/api/sales/follow-up-calls", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "follow_up_log"))) return res.status(403).json({ message: "No access" });
    try {
      const filters: any = {};
      if (req.query.createdById) filters.createdById = Number(req.query.createdById);
      if (req.query.walkthroughId) filters.walkthroughId = Number(req.query.walkthroughId);
      const calls = await storage.getSalesFollowUpCalls(filters);
      const walkthroughs = await storage.getWalkthroughs();
      const users = await storage.getAllUsers();
      const enriched = await Promise.all(calls.map(async (c) => {
        const recordings = await storage.getSalesFollowUpRecordings(c.id);
        const wt = c.walkthroughId ? walkthroughs.find(w => w.id === c.walkthroughId) : null;
        const creator = c.createdById ? users.find(u => u.id === c.createdById) : null;
        return {
          ...c,
          recordings,
          walkthroughFacilityName: wt?.facilityName || null,
          walkthroughFacilityAddress: wt?.facilityAddress || null,
          walkthroughStatus: wt?.status || null,
          createdByName: creator?.name || creator?.username || null,
        };
      }));
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/sales/follow-up-calls/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "follow_up_log"))) return res.status(403).json({ message: "No access" });
    try {
      const call = await storage.getSalesFollowUpCall(Number(req.params.id));
      if (!call) return res.status(404).json({ message: "Not found" });
      const recordings = await storage.getSalesFollowUpRecordings(call.id);
      const walkthroughs = await storage.getWalkthroughs();
      const users = await storage.getAllUsers();
      const wt = call.walkthroughId ? walkthroughs.find(w => w.id === call.walkthroughId) : null;
      const creator = call.createdById ? users.find(u => u.id === call.createdById) : null;
      res.json({
        ...call,
        recordings,
        walkthroughFacilityName: wt?.facilityName || null,
        walkthroughFacilityAddress: wt?.facilityAddress || null,
        walkthroughStatus: wt?.status || null,
        createdByName: creator?.name || creator?.username || null,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/sales/follow-up-calls", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "follow_up_log"))) return res.status(403).json({ message: "No access" });
    try {
      const call = await storage.createSalesFollowUpCall({ ...req.body, createdById: req.session.userId });
      res.status(201).json(call);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/sales/follow-up-calls/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "follow_up_log"))) return res.status(403).json({ message: "No access" });
    try {
      const updated = await storage.updateSalesFollowUpCall(Number(req.params.id), req.body);
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/sales/follow-up-calls/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "follow_up_log"))) return res.status(403).json({ message: "No access" });
    try {
      const recordings = await storage.getSalesFollowUpRecordings(Number(req.params.id));
      for (const rec of recordings) {
        const fp = path.join(recordingsDir, rec.filename);
        if (fs.existsSync(fp)) fs.unlinkSync(fp);
        try { await videoStorage.deleteRecording(rec.filename); } catch {}
      }
      await storage.deleteSalesFollowUpCall(Number(req.params.id));
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/sales/follow-up-calls/:id/recordings", requireAuth, upload.single("file"), async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "follow_up_log"))) return res.status(403).json({ message: "No access" });
    if (!req.file) return res.status(400).json({ message: "No file uploaded" });
    try {
      const call = await storage.getSalesFollowUpCall(Number(req.params.id));
      if (!call) return res.status(404).json({ message: "Call not found" });
      const filename = `followup_${call.id}_${Date.now()}_${req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const savedPath = path.join(recordingsDir, filename);
      fs.writeFileSync(savedPath, req.file.buffer);
      try { await videoStorage.saveRecording(filename, req.file.buffer); } catch (err: any) { console.error("[AudioStorage] Failed to save follow-up recording:", err.message); }
      const recording = await storage.createSalesFollowUpRecording({ callId: call.id, filename, originalName: req.file.originalname });
      res.status(201).json(recording);
      processFollowUpRecordingTranscription(call.id, recording.id, savedPath);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/sales/follow-up-calls/:callId/recordings/:recId/download", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "follow_up_log"))) return res.status(403).json({ message: "No access" });
    try {
      const rec = await storage.getSalesFollowUpRecording(Number(req.params.recId));
      if (!rec || rec.callId !== Number(req.params.callId)) return res.status(404).json({ message: "Recording not found" });
      const served = await serveAudioFromStorage(req, res, rec.filename, rec.originalName);
      if (served) return;
      const filePath = path.join(recordingsDir, rec.filename);
      if (!fs.existsSync(filePath)) return res.status(404).json({ message: "File not found" });
      serveAudioFile(req, res, filePath, rec.originalName);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/sales/follow-up-calls/:callId/recordings/:recId", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "follow_up_log"))) return res.status(403).json({ message: "No access" });
    try {
      const rec = await storage.getSalesFollowUpRecording(Number(req.params.recId));
      if (!rec) return res.status(404).json({ message: "Not found" });
      const fp = path.join(recordingsDir, rec.filename);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
      try { await videoStorage.deleteRecording(rec.filename); } catch {}
      await storage.deleteSalesFollowUpRecording(rec.id);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/sales/follow-up-stats", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "follow_up_log"))) return res.status(403).json({ message: "No access" });
    try {
      const user = await storage.getUser(req.session.userId!);
      const filters: any = {};
      if (user?.role !== "admin" && !req.query.all) filters.createdById = req.session.userId;
      const calls = await storage.getSalesFollowUpCalls(filters);
      const now = new Date();
      const startOfWeek = new Date(now);
      startOfWeek.setDate(now.getDate() - now.getDay());
      startOfWeek.setHours(0, 0, 0, 0);
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const thisWeek = calls.filter(c => new Date(c.callDate) >= startOfWeek);
      const thisMonth = calls.filter(c => new Date(c.callDate) >= startOfMonth);
      const pendingFollowUps = calls.filter(c => c.followUpNeeded && c.nextFollowUpDate && new Date(c.nextFollowUpDate) >= now);
      const outcomeBreakdown: Record<string, number> = {};
      calls.forEach(c => {
        const outcome = c.callOutcome || "unspecified";
        outcomeBreakdown[outcome] = (outcomeBreakdown[outcome] || 0) + 1;
      });
      const perWalkthrough: Record<string, number> = {};
      calls.forEach(c => {
        if (c.walkthroughId) perWalkthrough[c.walkthroughId] = (perWalkthrough[c.walkthroughId] || 0) + 1;
      });
      res.json({
        totalCalls: calls.length,
        callsThisWeek: thisWeek.length,
        callsThisMonth: thisMonth.length,
        pendingFollowUps: pendingFollowUps.length,
        outcomeBreakdown,
        callsPerWalkthrough: perWalkthrough,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // =================== NIGERIAN FOLLOW-UP LOG ===================

  const nigerianRecordingsDir = path.join(process.cwd(), "uploads", "nigerian-followup-recordings");
  if (!fs.existsSync(nigerianRecordingsDir)) fs.mkdirSync(nigerianRecordingsDir, { recursive: true });

  async function isNigerianSetter(userId: number): Promise<boolean> {
    const member = await storage.getNigerianTeamMemberByUserId(userId);
    if (!member || member.firedAt) return false;
    const setterMembers = await storage.getSalesAppointmentMembers();
    return setterMembers.some(m => m.userId === userId && !m.terminatedAt);
  }

  async function processNigerianFollowUpTranscription(callId: number, recordingId: number, filePath: string) {
    try {
      await storage.updateNigerianFollowUpCall(callId, { aiProcessing: true });
      const transcription = await transcribeAudioFile(filePath);
      await storage.updateNigerianFollowUpRecording(recordingId, { transcription });
      const allRecordings = await storage.getNigerianFollowUpRecordings(callId);
      const allTranscriptions = allRecordings
        .filter(r => r.transcription)
        .map(r => r.transcription!)
        .join("\n\n---\n\n");
      if (allTranscriptions) {
        const { aiNotes, aiNextSteps } = await summarizeTranscription(allTranscriptions);
        await storage.updateNigerianFollowUpCall(callId, { aiNotes, aiNextSteps, aiProcessing: false });
      } else {
        await storage.updateNigerianFollowUpCall(callId, { aiProcessing: false });
      }
      console.log(`[AI] Transcription complete for Nigerian follow-up call ${callId}, recording ${recordingId}`);
    } catch (err) {
      console.error(`[AI] Transcription failed for Nigerian follow-up call ${callId}:`, err);
      await storage.updateNigerianFollowUpCall(callId, { aiProcessing: false }).catch(() => {});
    }
  }

  async function hasNgFollowUpAccess(userId: number, level: "VIEW" | "EDIT"): Promise<boolean> {
    const user = await storage.getUser(userId);
    if (!user) return false;
    if (user.role === "admin") return true;
    if (await isNigerianSetter(userId)) return true;
    return await checkSalesAccess(userId, level, "nigerian_follow_up_log");
  }

  app.get("/api/nigerian-follow-ups", requireAuth, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const hasNgViewPerm = await checkSalesAccess(user.id, "VIEW", "nigerian_follow_up_log");
      if (user.role === "admin" || hasNgViewPerm) {
        const calls = await storage.getNigerianFollowUpCalls();
        const allUsers = await storage.getAllUsers();
        const enriched = calls.map(c => ({
          ...c,
          createdByName: allUsers.find(u => u.id === c.createdById)?.name || "Unknown",
        }));
        return res.json(enriched);
      }
      const isSetter = await isNigerianSetter(user.id);
      if (!isSetter) return res.status(403).json({ message: "Access restricted" });
      const calls = await storage.getNigerianFollowUpCalls({ createdById: user.id });
      const enriched = calls.map(c => ({ ...c, createdByName: user.name }));
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/nigerian-follow-ups", requireAuth, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      if (user.role !== "admin") {
        const isSetter = await isNigerianSetter(user.id);
        const hasEditPerm = await checkSalesAccess(user.id, "EDIT", "nigerian_follow_up_log");
        if (!isSetter && !hasEditPerm) return res.status(403).json({ message: "Access restricted" });
      }
      const data = { ...req.body, createdById: req.session.userId };
      const call = await storage.createNigerianFollowUpCall(data);
      res.status(201).json(call);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/nigerian-follow-ups/:id", requireAuth, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const call = await storage.getNigerianFollowUpCall(Number(req.params.id));
      if (!call) return res.status(404).json({ message: "Call not found" });
      if (user.role !== "admin" && call.createdById !== user.id) return res.status(403).json({ message: "Can only edit your own calls" });
      const updated = await storage.updateNigerianFollowUpCall(call.id, req.body);
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/nigerian-follow-ups/stats", requireAuth, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const filters: any = {};
      if (user.role !== "admin") {
        const hasNgViewPerm = await checkSalesAccess(user.id, "VIEW", "nigerian_follow_up_log");
        if (hasNgViewPerm) {
          // Users with explicit NG follow-up permission see all data
        } else {
          const isSetter = await isNigerianSetter(user.id);
          if (!isSetter) return res.status(403).json({ message: "Access restricted" });
          filters.createdById = user.id;
        }
      }
      const calls = await storage.getNigerianFollowUpCalls(filters);
      const now = new Date();
      const startOfWeek = new Date(now);
      startOfWeek.setDate(now.getDate() - now.getDay());
      startOfWeek.setHours(0, 0, 0, 0);
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const thisWeek = calls.filter(c => new Date(c.callDate) >= startOfWeek);
      const thisMonth = calls.filter(c => new Date(c.callDate) >= startOfMonth);
      const pendingFollowUps = calls.filter(c => c.followUpNeeded && c.nextFollowUpDate && new Date(c.nextFollowUpDate) >= now);
      const outcomeBreakdown: Record<string, number> = {};
      calls.forEach(c => {
        const outcome = c.callOutcome || "unspecified";
        outcomeBreakdown[outcome] = (outcomeBreakdown[outcome] || 0) + 1;
      });
      res.json({
        totalCalls: calls.length,
        callsThisWeek: thisWeek.length,
        callsThisMonth: thisMonth.length,
        pendingFollowUps: pendingFollowUps.length,
        outcomeBreakdown,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/nigerian-follow-ups/:id/recordings", requireAuth, upload.single("file"), async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const call = await storage.getNigerianFollowUpCall(Number(req.params.id));
      if (!call) return res.status(404).json({ message: "Call not found" });
      if (user.role !== "admin" && call.createdById !== user.id) return res.status(403).json({ message: "Access denied" });
      const file = req.file;
      if (!file) return res.status(400).json({ message: "No file provided" });
      const filename = `ng_followup_${call.id}_${Date.now()}_${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const savedPath = path.join(nigerianRecordingsDir, filename);
      fs.writeFileSync(savedPath, file.buffer);
      try { await videoStorage.saveRecording(filename, file.buffer); } catch (err: any) { console.error("[AudioStorage] Failed to save NG follow-up recording:", err.message); }
      const recording = await storage.createNigerianFollowUpRecording({ callId: call.id, filename, originalName: file.originalname });
      processNigerianFollowUpTranscription(call.id, recording.id, savedPath);
      res.status(201).json(recording);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/nigerian-follow-ups/:id/recordings", requireAuth, async (req: Request, res: Response) => {
    try {
      const call = await storage.getNigerianFollowUpCall(Number(req.params.id));
      if (!call) return res.status(404).json({ message: "Call not found" });
      const recordings = await storage.getNigerianFollowUpRecordings(call.id);
      res.json(recordings);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/nigerian-follow-ups/:id/recordings/:recordingId/audio", requireAuth, async (req: Request, res: Response) => {
    try {
      const recording = await storage.getNigerianFollowUpRecording(Number(req.params.recordingId));
      if (!recording) return res.status(404).json({ message: "Recording not found" });
      const served = await serveAudioFromStorage(req, res, recording.filename, recording.originalName);
      if (served) return;
      const filePath = path.join(nigerianRecordingsDir, recording.filename);
      if (!fs.existsSync(filePath)) return res.status(404).json({ message: "File not found" });
      serveAudioFile(req, res, filePath, recording.originalName);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // =================== LEADER CALL REVIEWS ===================

  async function isLeaderOrAdmin(userId: number): Promise<boolean> {
    const user = await storage.getUser(userId);
    if (!user) return false;
    if (user.role === "admin") return true;
    if (user.isAppointmentSetterLeader) return true;
    const nigerianMember = await storage.getNigerianTeamMemberByUserId(userId);
    return !!nigerianMember?.isAppointmentSetterLeader;
  }

  app.post("/api/nigerian-follow-ups/:id/review", requireAuth, async (req: Request, res: Response) => {
    try {
      if (!(await isLeaderOrAdmin(req.session.userId!))) return res.status(403).json({ message: "Only leaders and admins can log reviews" });
      const call = await storage.getNigerianFollowUpCall(Number(req.params.id));
      if (!call) return res.status(404).json({ message: "Call not found" });
      const { recordingId, listenDurationSeconds, feedback } = req.body;
      const review = await storage.createLeaderCallReview({
        leaderUserId: req.session.userId!,
        callId: call.id,
        recordingId: recordingId || null,
        listenDurationSeconds: listenDurationSeconds || 0,
        feedback: feedback || null,
      });
      res.status(201).json(review);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/nigerian-follow-ups/:id/reviews", requireAuth, async (req: Request, res: Response) => {
    try {
      const call = await storage.getNigerianFollowUpCall(Number(req.params.id));
      if (!call) return res.status(404).json({ message: "Call not found" });
      const user = await storage.getUser(req.session.userId!);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const isLeader = await isLeaderOrAdmin(user.id);
      if (!isLeader && call.createdById !== user.id) return res.status(403).json({ message: "Access denied" });
      const reviews = await storage.getLeaderCallReviewsByCall(call.id);
      const allUsers = await storage.getAllUsers();
      const enriched = reviews.map(r => ({
        ...r,
        leaderName: allUsers.find(u => u.id === r.leaderUserId)?.name || "Unknown",
      }));
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/nigerian-follow-ups/:id/feedback", requireAuth, async (req: Request, res: Response) => {
    try {
      if (!(await isLeaderOrAdmin(req.session.userId!))) return res.status(403).json({ message: "Only leaders and admins can give feedback" });
      const call = await storage.getNigerianFollowUpCall(Number(req.params.id));
      if (!call) return res.status(404).json({ message: "Call not found" });
      const { feedback } = req.body;
      if (!feedback || !feedback.trim()) return res.status(400).json({ message: "Feedback text is required" });
      const review = await storage.createLeaderCallReview({
        leaderUserId: req.session.userId!,
        callId: call.id,
        recordingId: null,
        listenDurationSeconds: 0,
        feedback: feedback.trim(),
      });
      res.status(201).json(review);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/nigerian-follow-ups/leader-stats", requireAuth, async (req: Request, res: Response) => {
    try {
      if (!(await isLeaderOrAdmin(req.session.userId!))) return res.status(403).json({ message: "Access denied" });
      const allReviews = await storage.getLeaderCallReviews();
      const allCalls = await storage.getNigerianFollowUpCalls();

      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const startOfWeek = new Date(now);
      startOfWeek.setDate(now.getDate() - now.getDay());
      startOfWeek.setHours(0, 0, 0, 0);
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

      const reviewsToday = allReviews.filter(r => new Date(r.reviewedAt) >= startOfToday);
      const reviewsThisWeek = allReviews.filter(r => new Date(r.reviewedAt) >= startOfWeek);
      const reviewsThisMonth = allReviews.filter(r => new Date(r.reviewedAt) >= startOfMonth);

      const uniqueCallsReviewedToday = new Set(reviewsToday.map(r => r.callId)).size;
      const uniqueCallsReviewedThisWeek = new Set(reviewsThisWeek.map(r => r.callId)).size;
      const uniqueCallsReviewedAllTime = new Set(allReviews.map(r => r.callId)).size;

      const listenSecondsToday = reviewsToday.reduce((sum, r) => sum + (r.listenDurationSeconds || 0), 0);
      const listenSecondsThisWeek = reviewsThisWeek.reduce((sum, r) => sum + (r.listenDurationSeconds || 0), 0);
      const listenSecondsThisMonth = reviewsThisMonth.reduce((sum, r) => sum + (r.listenDurationSeconds || 0), 0);

      const feedbackToday = reviewsToday.filter(r => r.feedback).length;
      const feedbackThisWeek = reviewsThisWeek.filter(r => r.feedback).length;
      const feedbackAllTime = allReviews.filter(r => r.feedback).length;

      const totalSetterCallingSeconds = allCalls.reduce((sum, c) => sum + (c.callDurationSeconds || 0), 0);

      const recentReviews = allReviews.slice(0, 20);
      const allUsers = await storage.getAllUsers();
      const enrichedRecent = recentReviews.map(r => {
        const call = allCalls.find(c => c.id === r.callId);
        return {
          ...r,
          leaderName: allUsers.find(u => u.id === r.leaderUserId)?.name || "Unknown",
          contactName: call?.contactName || "Unknown",
          setterName: allUsers.find(u => u.id === call?.createdById)?.name || "Unknown",
        };
      });

      res.json({
        callsReviewed: { today: uniqueCallsReviewedToday, thisWeek: uniqueCallsReviewedThisWeek, allTime: uniqueCallsReviewedAllTime },
        listenHours: {
          today: Math.round(listenSecondsToday / 36) / 100,
          thisWeek: Math.round(listenSecondsThisWeek / 36) / 100,
          thisMonth: Math.round(listenSecondsThisMonth / 36) / 100,
        },
        feedbackGiven: { today: feedbackToday, thisWeek: feedbackThisWeek, allTime: feedbackAllTime },
        totalSetterCallingHours: Math.round(totalSetterCallingSeconds / 36) / 100,
        recentReviews: enrichedRecent,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // =================== SALES MEETING HISTORY ===================

  app.get("/api/sales/meeting-history", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "follow_up_log"))) return res.status(403).json({ message: "No access" });
    try {
      const walkthroughs = await storage.getWalkthroughs();
      const user = await storage.getUser(req.session.userId!);
      let filtered = walkthroughs;
      if (user?.role !== "admin") {
        filtered = walkthroughs.filter(w => w.salespersonUserId === req.session.userId);
      }
      filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const allFollowUpCalls = await storage.getSalesFollowUpCalls();
      const allCallAttempts = await storage.getSalesCallAttempts();
      const result = filtered.map(w => {
        const followUpCalls = allFollowUpCalls.filter(c => c.walkthroughId === w.id);
        const callAttempts = allCallAttempts.filter(a => a.walkthroughId === w.id);
        return {
          id: w.id,
          facilityName: w.facilityName,
          facilityAddress: [w.facilityAddress, w.facilityCity, w.facilityState, w.facilityZip].filter(Boolean).join(", "),
          meetingDate: w.meetingDate || w.createdAt,
          pocName: w.pocName,
          pocTitle: w.pocTitle,
          status: w.status,
          mileageDistance: w.distanceMiles,
          mileagePay: w.mileagePay,
          followUpCallCount: followUpCalls.length,
          callAttemptCount: callAttempts.length,
          followUpCalls: followUpCalls.map(c => ({
            id: c.id, callDate: c.callDate, spokeTo: c.spokeTo, callOutcome: c.callOutcome, callNotes: c.callNotes, calledPersonName: c.calledPersonName,
          })),
          callAttempts: callAttempts.map(a => ({
            id: a.id, attemptDate: a.attemptDate, attemptTime: a.attemptTime, notes: a.notes, hasScreenshot: !!a.screenshotImage,
          })),
        };
      });
      const totalMileagePay = result.reduce((sum, w) => sum + (parseFloat(w.mileagePay as any) || 0), 0);
      const wonCount = result.filter(w => w.status === "won").length;
      res.json({
        meetings: result,
        stats: {
          totalMeetings: result.length,
          meetingsThisMonth: result.filter(w => {
            const d = new Date(w.meetingDate);
            const now = new Date();
            return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
          }).length,
          totalMileagePay,
          winRate: result.length > 0 ? ((wonCount / result.length) * 100).toFixed(1) : "0",
        },
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ===== Ops Call Log Routes =====
  app.get("/api/ops/call-logs", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "ops_call_log", "VIEW"))) return res.status(403).json({ message: "No access" });
    try {
      const filters: any = {};
      if (req.query.contactType) filters.contactType = req.query.contactType;
      if (req.query.accountId) filters.accountId = Number(req.query.accountId);
      if (req.query.partnerId) filters.partnerId = Number(req.query.partnerId);
      if (req.query.callDirection) filters.callDirection = req.query.callDirection;
      const logs = await storage.getOpsCallLogs(filters);
      const accounts = await storage.getCleaningAccounts();
      const allPartners = await storage.getPartners();
      const allUsers = await storage.getAllUsers();
      const enriched = await Promise.all(logs.map(async (l) => {
        const recordings = await storage.getOpsCallRecordings(l.id);
        const account = l.accountId ? accounts.find(a => a.id === l.accountId) : null;
        const partner = l.partnerId ? allPartners.find(p => p.id === l.partnerId) : null;
        const creator = l.createdById ? allUsers.find(u => u.id === l.createdById) : null;
        return {
          ...l,
          recordings,
          accountName: account?.name || null,
          partnerName: partner?.name || null,
          createdByName: creator?.name || creator?.username || null,
        };
      }));
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ops/call-logs/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "ops_call_log", "VIEW"))) return res.status(403).json({ message: "No access" });
    try {
      const log = await storage.getOpsCallLog(Number(req.params.id));
      if (!log) return res.status(404).json({ message: "Not found" });
      const recordings = await storage.getOpsCallRecordings(log.id);
      const accounts = await storage.getCleaningAccounts();
      const allPartners = await storage.getPartners();
      const allUsers = await storage.getAllUsers();
      const account = log.accountId ? accounts.find(a => a.id === log.accountId) : null;
      const partner = log.partnerId ? allPartners.find(p => p.id === log.partnerId) : null;
      const creator = log.createdById ? allUsers.find(u => u.id === log.createdById) : null;
      res.json({
        ...log,
        recordings,
        accountName: account?.name || null,
        partnerName: partner?.name || null,
        createdByName: creator?.name || creator?.username || null,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/ops/call-logs", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "ops_call_log", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const log = await storage.createOpsCallLog({ ...req.body, createdById: req.session.userId });
      res.status(201).json(log);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/ops/call-logs/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "ops_call_log", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const updated = await storage.updateOpsCallLog(Number(req.params.id), req.body);
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/ops/call-logs/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "ops_call_log", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const recordings = await storage.getOpsCallRecordings(Number(req.params.id));
      for (const rec of recordings) {
        const fp = path.join(recordingsDir, rec.filename);
        if (fs.existsSync(fp)) fs.unlinkSync(fp);
      }
      await storage.deleteOpsCallLog(Number(req.params.id));
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/ops/call-logs/:id/recordings", requireAuth, upload.single("file"), async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "ops_call_log", "EDIT"))) return res.status(403).json({ message: "No access" });
    if (!req.file) return res.status(400).json({ message: "No file uploaded" });
    try {
      const log = await storage.getOpsCallLog(Number(req.params.id));
      if (!log) return res.status(404).json({ message: "Call log not found" });
      const filename = `ops_${log.id}_${Date.now()}_${req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const savedPath = path.join(recordingsDir, filename);
      fs.writeFileSync(savedPath, req.file.buffer);
      try { await videoStorage.saveRecording(filename, req.file.buffer); } catch (err: any) { console.error("[AudioStorage] Failed to save ops recording:", err.message); }
      const recording = await storage.createOpsCallRecording({ callLogId: log.id, filename, originalName: req.file.originalname });
      res.status(201).json(recording);
      processOpsRecordingTranscription(log.id, recording.id, savedPath);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ops/call-logs/:logId/recordings/:recId/download", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "ops_call_log", "VIEW"))) return res.status(403).json({ message: "No access" });
    try {
      const rec = await storage.getOpsCallRecording(Number(req.params.recId));
      if (!rec || rec.callLogId !== Number(req.params.logId)) return res.status(404).json({ message: "Recording not found" });
      const served = await serveAudioFromStorage(req, res, rec.filename, rec.originalName);
      if (served) return;
      const filePath = path.join(recordingsDir, rec.filename);
      if (!fs.existsSync(filePath)) return res.status(404).json({ message: "File not found" });
      serveAudioFile(req, res, filePath, rec.originalName);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/ops/call-logs/:logId/recordings/:recId", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "ops_call_log", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const rec = await storage.getOpsCallRecording(Number(req.params.recId));
      if (!rec) return res.status(404).json({ message: "Not found" });
      const fp = path.join(recordingsDir, rec.filename);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
      try { await videoStorage.deleteRecording(rec.filename); } catch {}
      await storage.deleteOpsCallRecording(rec.id);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/ops/call-logs/:id/retranscribe", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "ops_call_log", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const log = await storage.getOpsCallLog(Number(req.params.id));
      if (!log) return res.status(404).json({ message: "Not found" });
      const recordings = await storage.getOpsCallRecordings(log.id);
      if (recordings.length === 0) return res.status(400).json({ message: "No recordings to transcribe" });
      await storage.updateOpsCallLog(log.id, { aiProcessing: true });
      res.json({ message: "Re-transcription started" });
      (async () => {
        try {
          for (const rec of recordings) {
            const filePath = path.join(recordingsDir, rec.filename);
            if (fs.existsSync(filePath)) {
              const transcription = await transcribeAudioFile(filePath);
              await storage.updateOpsCallRecording(rec.id, { transcription });
            }
          }
          const allRecs = await storage.getOpsCallRecordings(log.id);
          const allTranscriptions = allRecs.filter(r => r.transcription).map(r => r.transcription!).join("\n\n---\n\n");
          if (allTranscriptions) {
            const { aiNotes, aiNextSteps } = await summarizeTranscription(allTranscriptions);
            await storage.updateOpsCallLog(log.id, { aiNotes, aiNextSteps, aiProcessing: false });
          } else {
            await storage.updateOpsCallLog(log.id, { aiProcessing: false });
          }
        } catch (err) {
          console.error(`[AI] Re-transcription failed for ops call log ${log.id}:`, err);
          await storage.updateOpsCallLog(log.id, { aiProcessing: false }).catch(() => {});
        }
      })();
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/sales/follow-up-calls/:id/retranscribe", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "follow_up_log"))) return res.status(403).json({ message: "No access" });
    try {
      const call = await storage.getSalesFollowUpCall(Number(req.params.id));
      if (!call) return res.status(404).json({ message: "Not found" });
      const recordings = await storage.getSalesFollowUpRecordings(call.id);
      if (recordings.length === 0) return res.status(400).json({ message: "No recordings to transcribe" });
      await storage.updateSalesFollowUpCall(call.id, { aiProcessing: true });
      res.json({ message: "Re-transcription started" });
      (async () => {
        try {
          for (const rec of recordings) {
            const filePath = path.join(recordingsDir, rec.filename);
            if (fs.existsSync(filePath)) {
              const transcription = await transcribeAudioFile(filePath);
              await storage.updateSalesFollowUpRecording(rec.id, { transcription });
            }
          }
          const allRecs = await storage.getSalesFollowUpRecordings(call.id);
          const allTranscriptions = allRecs.filter(r => r.transcription).map(r => r.transcription!).join("\n\n---\n\n");
          if (allTranscriptions) {
            const { aiNotes, aiNextSteps } = await summarizeTranscription(allTranscriptions);
            await storage.updateSalesFollowUpCall(call.id, { aiNotes, aiNextSteps, aiProcessing: false });
          } else {
            await storage.updateSalesFollowUpCall(call.id, { aiProcessing: false });
          }
        } catch (err) {
          console.error(`[AI] Re-transcription failed for follow-up call ${call.id}:`, err);
          await storage.updateSalesFollowUpCall(call.id, { aiProcessing: false }).catch(() => {});
        }
      })();
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/sales/call-attempts", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "follow_up_log"))) return res.status(403).json({ message: "No access" });
    try {
      const walkthroughId = req.query.walkthroughId ? Number(req.query.walkthroughId) : undefined;
      const attempts = await storage.getSalesCallAttempts(walkthroughId);
      const walkthroughs = await storage.getWalkthroughs();
      const allUsers = await storage.getAllUsers();
      const enriched = attempts.map(a => ({
        ...a,
        walkthroughFacilityName: walkthroughs.find(w => w.id === a.walkthroughId)?.facilityName || "Unknown",
        walkthroughFacilityAddress: walkthroughs.find(w => w.id === a.walkthroughId)?.facilityAddress || null,
        createdByName: allUsers.find(u => u.id === a.createdById)?.name || "Unknown",
      }));
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/sales/call-attempt-stats", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "VIEW", "follow_up_log"))) return res.status(403).json({ message: "No access" });
    try {
      const attempts = await storage.getSalesCallAttempts();
      const now = new Date();
      const startOfWeek = new Date(now);
      startOfWeek.setDate(now.getDate() - now.getDay());
      startOfWeek.setHours(0, 0, 0, 0);
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const thisWeek = attempts.filter(a => new Date(a.attemptDate) >= startOfWeek).length;
      const thisMonth = attempts.filter(a => new Date(a.attemptDate) >= startOfMonth).length;
      res.json({ totalAttempts: attempts.length, attemptsThisWeek: thisWeek, attemptsThisMonth: thisMonth });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/sales/call-attempts", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "follow_up_log"))) return res.status(403).json({ message: "No access" });
    try {
      const { walkthroughId, attemptDate, attemptTime, notes, screenshotImage } = req.body;
      if (!walkthroughId || !attemptDate) return res.status(400).json({ message: "Walkthrough and date are required" });
      const attempt = await storage.createSalesCallAttempt({
        createdById: req.session.userId!,
        walkthroughId: Number(walkthroughId),
        attemptDate: String(attemptDate),
        attemptTime: attemptTime || null,
        notes: notes || null,
        screenshotImage: screenshotImage || null,
      });
      res.json(attempt);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/sales/call-attempts/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSalesAccess(req.session.userId!, "EDIT", "follow_up_log"))) return res.status(403).json({ message: "No access" });
    try {
      await storage.deleteSalesCallAttempt(Number(req.params.id));
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ops/call-stats", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "ops_call_log", "VIEW"))) return res.status(403).json({ message: "No access" });
    try {
      const logs = await storage.getOpsCallLogs();
      const now = new Date();
      const startOfWeek = new Date(now);
      startOfWeek.setDate(now.getDate() - now.getDay());
      startOfWeek.setHours(0, 0, 0, 0);
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const thisWeek = logs.filter(l => new Date(l.callDate) >= startOfWeek);
      const thisMonth = logs.filter(l => new Date(l.callDate) >= startOfMonth);
      const inbound = logs.filter(l => l.callDirection === "inbound").length;
      const outbound = logs.filter(l => l.callDirection === "outbound").length;
      const clientCalls = logs.filter(l => l.contactType === "client").length;
      const partnerCalls = logs.filter(l => l.contactType === "partner").length;
      const natureBreakdown: Record<string, number> = {};
      logs.forEach(l => {
        const nature = l.callNature || "unspecified";
        natureBreakdown[nature] = (natureBreakdown[nature] || 0) + 1;
      });
      const perAccount: Record<string, number> = {};
      const perPartner: Record<string, number> = {};
      const accounts = await storage.getCleaningAccounts();
      const partners = await storage.getPartners();
      logs.forEach(l => {
        if (l.accountId) {
          const acc = accounts.find(a => a.id === l.accountId);
          const name = acc?.name || `Account #${l.accountId}`;
          perAccount[name] = (perAccount[name] || 0) + 1;
        }
        if (l.partnerId) {
          const p = partners.find(p => p.id === l.partnerId);
          const name = p?.name || `Partner #${l.partnerId}`;
          perPartner[name] = (perPartner[name] || 0) + 1;
        }
      });
      res.json({
        totalCalls: logs.length,
        callsThisWeek: thisWeek.length,
        callsThisMonth: thisMonth.length,
        inbound,
        outbound,
        clientCalls,
        partnerCalls,
        natureBreakdown,
        perAccount,
        perPartner,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/admin/maps-key", requireAuth, (_req: Request, res: Response) => {
    res.json({ key: process.env.GOOGLE_MAPS_API_KEY || "" });
  });

  const geocodeCache = new Map<string, { lat: number; lng: number } | null>();
  const GEOCODE_CACHE_MAX = 500;

  async function serverGeocode(address: string): Promise<{ lat: number; lng: number } | null> {
    if (!address || !process.env.GOOGLE_MAPS_API_KEY) return null;
    if (geocodeCache.has(address)) return geocodeCache.get(address) || null;
    try {
      const geoRes = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${process.env.GOOGLE_MAPS_API_KEY}`);
      const geoData = await geoRes.json();
      if (geoData.results?.[0]) {
        const loc = geoData.results[0].geometry.location;
        const coords = { lat: loc.lat, lng: loc.lng };
        if (geocodeCache.size >= GEOCODE_CACHE_MAX) {
          const firstKey = geocodeCache.keys().next().value;
          if (firstKey) geocodeCache.delete(firstKey);
        }
        geocodeCache.set(address, coords);
        return coords;
      }
      geocodeCache.set(address, null);
      return null;
    } catch {
      geocodeCache.set(address, null);
      return null;
    }
  }

  app.get("/api/admin/map-data", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      const isAdmin = user?.role === "admin";

      const canSeeAccounts = isAdmin || await checkVirtualSectionAccess(userId, "TOOLS", "miromap_accounts", "VIEW");
      const canSeePartners = isAdmin || await checkVirtualSectionAccess(userId, "TOOLS", "miromap_partners", "VIEW");
      const canSeeWalkthroughs = isAdmin || await checkVirtualSectionAccess(userId, "TOOLS", "miromap_walkthroughs", "VIEW");
      const canSeeMeetings = isAdmin || await checkVirtualSectionAccess(userId, "TOOLS", "miromap_meetings", "VIEW");
      const canSeeNigerianTeam = isAdmin || await checkVirtualSectionAccess(userId, "TOOLS", "miromap_nigerian_team", "VIEW");

      const hasNoLayerPerms = !canSeeAccounts && !canSeePartners && !canSeeWalkthroughs && !canSeeMeetings && !canSeeNigerianTeam;
      const showAll = isAdmin || hasNoLayerPerms;

      const markers: any[] = [];

      const allPartners = await storage.getPartners();
      const partnerMap = new Map(allPartners.map(p => [p.id, p.name]));

      if (showAll || canSeeAccounts) {
        const accounts = await storage.getCleaningAccounts();
        for (const a of accounts) {
          if (a.address) {
            const schedule = (a.cleaningSchedule as any[]) || [];
            const fullAddr = [a.address, a.city, a.state, a.zip].filter(Boolean).join(", ");
            let lat = a.latitude || null;
            let lng = a.longitude || null;
            if (lat == null || lng == null) {
              const coords = await serverGeocode(fullAddr);
              if (coords) { lat = coords.lat; lng = coords.lng; }
            }
            markers.push({
              type: "building",
              label: a.name || a.address,
              address: fullAddr,
              status: a.status || "active",
              color: "gold",
              lat,
              lng,
              details: {
                buildingType: a.buildingType || null,
                contactName: a.contactName || null,
                contactEmail: a.contactEmail || null,
                contactPhone: a.contactPhone || null,
                pointOfContact: a.pointOfContact || null,
                grossRevenue: a.grossRevenue || null,
                laborCost: a.laborCost || null,
                startDate: a.startDate || null,
                notes: a.notes || null,
                partnerName: a.partnerId ? partnerMap.get(a.partnerId) || null : null,
                schedule: schedule.length > 0 ? schedule.map((s: any) => `${s.day} (${s.cadence})`).join(", ") : null,
              },
            });
          }
        }
      }

      if (showAll || canSeePartners) {
        for (const p of allPartners) {
          const pq = p.userId ? await storage.getPartnerQuestionnaireByUserId(p.userId) : null;
          const addr = pq?.mailingAddress || p.region;
          if (addr) {
            const fullAddr = pq ? [pq.mailingAddress, pq.township, pq.mailingZip].filter(Boolean).join(", ") : p.region || "";
            const coords = await serverGeocode(fullAddr);
            markers.push({
              type: "cleaner",
              label: p.name,
              address: fullAddr,
              status: p.status || "active",
              color: "red",
              lat: coords?.lat || null,
              lng: coords?.lng || null,
              details: {
                email: p.email || null,
                phone: p.phone || null,
                region: p.region || null,
                payRate: p.payRate || null,
              },
            });
          }
        }
      }

      if (showAll || canSeeWalkthroughs) {
        const walkthroughs = await storage.getWalkthroughs();
        for (const w of walkthroughs) {
          if (w.facilityAddress && w.status !== "draft") {
            const fullAddr = [w.facilityAddress, w.facilityCity, w.facilityState, w.facilityZip].filter(Boolean).join(", ");
            const coords = await serverGeocode(fullAddr);
            markers.push({
              type: "proposal",
              label: w.facilityName || w.facilityAddress,
              address: fullAddr,
              status: w.status,
              color: "green",
              lat: coords?.lat || null,
              lng: coords?.lng || null,
              details: {
                contactName: w.pocName || null,
                contactPhone: w.pocPhone || null,
                contactEmail: w.pocEmail || null,
                priceQuote: w.priceQuote || null,
                meetingDate: w.meetingDate || null,
              },
            });
          }
        }
      }

      if (showAll || canSeeMeetings) {
        const bookings = await storage.getSalesBookings();
        for (const b of bookings) {
          if (b.facilityAddress) {
            const coords = await serverGeocode(b.facilityAddress);
            markers.push({
              type: "meeting",
              label: b.facilityName || b.facilityAddress,
              address: b.facilityAddress,
              status: b.status === "scheduled" ? "Booked" : b.status || "Pending",
              color: "blue",
              lat: coords?.lat || null,
              lng: coords?.lng || null,
              details: {
                pocName: b.pocName || null,
                meetingDate: b.walkthroughDate || null,
                meetingTime: b.walkthroughTime || null,
                appSetter: b.appSetterName || null,
              },
            });
          }
        }
      }

      if (showAll || canSeeNigerianTeam) {
        const nigerianMembers = await storage.getNigerianTeamMembers();
        for (const m of nigerianMembers) {
          if (m.address) {
            const fullAddr = [m.address, m.city, m.state].filter(Boolean).join(", ");
            const coords = await serverGeocode(fullAddr);
            markers.push({
              type: "nigerian_team",
              label: m.name,
              address: fullAddr,
              status: m.status || "active",
              color: "purple",
              lat: coords?.lat || null,
              lng: coords?.lng || null,
              details: {
                email: m.email || null,
                phone: m.phone || null,
                position: m.position || null,
                hierarchyLevel: m.hierarchyLevel || null,
                startDate: m.startDate || null,
              },
            });
          }
        }
      }

      res.json(markers);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mirobrain/history", requireVirtualAccess("TOOLS", "mirobrain", "VIEW"), async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const history = await storage.getMirobrainHistory(userId, 100);
      const reversed = [...history].reverse();
      res.json(reversed);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/mirobrain/history", requireVirtualAccess("TOOLS", "mirobrain", "VIEW"), async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      await storage.deleteMirobrainHistory(userId);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mirobrain/sessions", requireVirtualAccess("TOOLS", "mirobrain", "VIEW"), async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const sessions = await storage.getMirobrainSessions(userId);
      res.json(sessions);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mirobrain/sessions/:sessionId", requireVirtualAccess("TOOLS", "mirobrain", "VIEW"), async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const messages = await storage.getMirobrainSessionMessages(userId, req.params.sessionId);
      res.json(messages);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/mirobrain/sessions/:sessionId", requireVirtualAccess("TOOLS", "mirobrain", "VIEW"), async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      await storage.deleteMirobrainSession(userId, req.params.sessionId);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/mirobrain/chat", requireVirtualAccess("TOOLS", "mirobrain", "VIEW"), async (req: Request, res: Response) => {
    try {
      const { message, history, sessionId, attachmentContext, attachmentFileNames } = req.body;
      if (!message || typeof message !== "string") return res.status(400).json({ message: "Message is required" });
      const userId = req.session.userId!;
      const sid = sessionId || `session_${Date.now()}`;
      const currentUser = await storage.getUser(userId);

      const conversationHistory = Array.isArray(history) ? history : [];

      let enrichedMessage = message;
      if (attachmentContext && typeof attachmentContext === "string" && attachmentContext.trim()) {
        enrichedMessage = `${message}\n\n---\nATTACHED REFERENCE MATERIAL:\n${attachmentContext}\n---`;
      }

      const urlRegex = /https?:\/\/[^\s<>"')\]]+/gi;
      const detectedUrls = message.match(urlRegex);
      if (detectedUrls && detectedUrls.length > 0) {
        const urlContents: string[] = [];
        for (const detectedUrl of detectedUrls.slice(0, 3)) {
          try {
            const pageRes = await fetch(detectedUrl, {
              headers: { "User-Agent": "Mozilla/5.0 (compatible; MiroBrain/1.0)" },
              redirect: "follow",
              signal: AbortSignal.timeout(10000),
            });
            if (pageRes.ok) {
              const contentType = pageRes.headers.get("content-type") || "";
              if (contentType.includes("html") || contentType.includes("text")) {
                const body = await pageRes.text();
                const stripped = body
                  .replace(/<script[\s\S]*?<\/script>/gi, "")
                  .replace(/<style[\s\S]*?<\/style>/gi, "")
                  .replace(/<[^>]+>/g, " ")
                  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
                  .replace(/\s+/g, " ")
                  .trim();
                if (stripped.length > 50) {
                  urlContents.push(`[Content from ${detectedUrl}]:\n${stripped.substring(0, 10000)}`);
                }
              }
            }
          } catch {}
        }
        if (urlContents.length > 0) {
          enrichedMessage = `${enrichedMessage}\n\n---\nFETCHED URL CONTENT:\n${urlContents.join("\n\n")}\n---`;
        }
      }

      const pastMessages = await storage.getMirobrainHistory(userId, 40);
      const pastContext = [...pastMessages].reverse();

      await storage.saveMirobrainMessage(userId, "user", message, sid);

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");

      res.write(`data: ${JSON.stringify({ sessionId: sid })}\n\n`);

      const { streamMiroBrainResponse } = await import("./mirobrain");

      let userCtx: import("./mirobrain").UserContext | undefined;
      if (currentUser) {
        const isAdmin = currentUser.role === "admin";
        const allSections = await storage.getSections();
        const operationsSection = allSections.find(s => s.sectionType === "OPERATIONS");
        const adminSection = allSections.find(s => s.sectionType === "ADMIN");
        const salesSection = allSections.find(s => s.sectionType === "SALES");

        const canSeeAccounts = isAdmin || (operationsSection ? await checkSectionAccess(userId, operationsSection.id) : false);
        const canSeeComplaints = isAdmin || (operationsSection ? await checkSubsectionAccess(userId, "OPERATIONS", "complaints", "VIEW") : false);
        const canSeePartners = isAdmin || await checkVirtualSectionAccess(userId, "ADMIN", "manage_partners", "VIEW");
        const canSeeSales = isAdmin || (salesSection ? await checkSectionAccess(userId, salesSection.id) : false);
        const canSeeTeam = isAdmin || await checkVirtualSectionAccess(userId, "ADMIN", "manage_team", "VIEW");
        const canSeeNigerianTeam = isAdmin || await checkVirtualSectionAccess(userId, "ADMIN", "nigerian_team", "VIEW");
        const dataSections = allSections.filter(s => s.sectionType === "DATA");
        let canSeeLeads = isAdmin;
        if (!isAdmin) {
          for (const ds of dataSections) {
            if (await checkSectionAccess(userId, ds.id)) {
              canSeeLeads = true;
              break;
            }
          }
        }

        let position: string | undefined;
        let accessibleTopics: string[] | undefined;
        let restrictedTopics: string[] | undefined;

        const nigerianMember = await storage.getNigerianTeamMemberByUserId(userId);
        if (nigerianMember) {
          position = nigerianMember.position || nigerianMember.hierarchyLevel || undefined;
        }

        if (!position) {
          const [appointmentMemberRow] = (await db.execute(sql`SELECT name, position FROM sales_appointment_members WHERE user_id = ${userId} AND active = true LIMIT 1`)).rows as any[];
          if (appointmentMemberRow) {
            position = appointmentMemberRow.position || "Appointment Setter";
          }
        }

        const isAppointmentSetter = position?.toLowerCase().includes("appointment setter") ||
          position?.toLowerCase().includes("setter") ||
          (nigerianMember && !isAdmin && !canSeeAccounts && !canSeePartners && !canSeeComplaints && canSeeSales);

        if (isAppointmentSetter && !isAdmin) {
          accessibleTopics = [
            "appointment setting strategies",
            "booking meetings and appointments",
            "cold calling and DM outreach",
            "callback management",
            "call scripts and objection handling",
            "personal performance metrics (bookings, dials, DMs, callbacks)",
            "time management and productivity",
            "professional development for setters",
          ];
          restrictedTopics = [
            "revenue and financial data",
            "cleaning account details and management",
            "partner management and performance",
            "complaints and complaint resolution",
            "cleaning operations and schedules",
            "team management and HR decisions",
            "business strategy and growth planning",
            "pricing and proposals",
          ];
        } else if (currentUser.role === "partner" && !isAdmin) {
          position = position || "Partner";
          accessibleTopics = [
            "cleaning operations and best practices",
            "account schedules and assignments",
            "quality standards and expectations",
            "complaint resolution for your accounts",
            "communication with management",
          ];
          restrictedTopics = [
            "revenue and financial details of the company",
            "other partners' performance or details",
            "sales pipeline and business development",
            "team management and HR",
            "internal business strategy",
          ];
        }

        userCtx = {
          userId,
          name: currentUser.name,
          role: currentUser.role,
          position,
          accessibleTopics,
          restrictedTopics,
          canSeeAccounts,
          canSeePartners,
          canSeeComplaints,
          canSeeSales,
          canSeeTeam,
          canSeeNigerianTeam,
          canSeeLeads,
        };
      }

      let fullResponse = "";
      const tokenLimitMsg = "This conversation has grown very long and exceeded the AI's memory capacity. Please start a new chat session to continue — your knowledge base and past learning will still be available.";

      const isTokenError = (err: any) => {
        const msg = err?.message || String(err);
        return msg.includes("tokens exceed") || msg.includes("context_length_exceeded") || (msg.includes("400") && msg.includes("token"));
      };

      let stream: AsyncIterable<string>;
      try {
        stream = await streamMiroBrainResponse(enrichedMessage, conversationHistory, pastContext, (phase) => {
          res.write(`data: ${JSON.stringify({ phase })}\n\n`);
        }, userCtx);
      } catch (initErr: any) {
        if (isTokenError(initErr)) {
          res.write(`data: ${JSON.stringify({ content: tokenLimitMsg })}\n\n`);
          fullResponse = tokenLimitMsg;
          await storage.saveMirobrainMessage(userId, "assistant", fullResponse, sid);
          res.write(`data: [DONE]\n\n`);
          res.end();
          return;
        }
        throw initErr;
      }

      try {
        for await (const chunk of stream) {
          fullResponse += chunk;
          res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
        }
      } catch (streamErr: any) {
        if (isTokenError(streamErr)) {
          fullResponse = tokenLimitMsg;
          res.write(`data: ${JSON.stringify({ content: tokenLimitMsg })}\n\n`);
          await storage.saveMirobrainMessage(userId, "assistant", fullResponse, sid);
          res.write(`data: [DONE]\n\n`);
          res.end();
          return;
        }
        throw streamErr;
      }

      await storage.saveMirobrainMessage(userId, "assistant", fullResponse, sid);

      try {
        const attNames = Array.isArray(attachmentFileNames) ? attachmentFileNames : [];
        await db.insert(mirobrainUsageLogs).values({
          userId,
          userName: currentUser?.name || currentUser?.username || "Unknown",
          sessionId: sid,
          query: message,
          response: fullResponse,
          attachmentNames: attNames.length > 0 ? attNames : null,
        });
      } catch {}

      res.write(`data: [DONE]\n\n`);
      res.end();
    } catch (err: any) {
      if (!res.headersSent) {
        res.status(500).json({ message: err.message });
      } else {
        res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
        res.end();
      }
    }
  });

  const miroBrainUploadsDir = path.join(process.cwd(), "uploads", "mirobrain-attachments");
  if (!fs.existsSync(miroBrainUploadsDir)) fs.mkdirSync(miroBrainUploadsDir, { recursive: true });
  const miroBrainUpload = multer({
    dest: miroBrainUploadsDir,
    limits: { fileSize: 50 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const allowed = [
        ".mp3", ".mp4", ".wav", ".m4a", ".ogg", ".aac", ".webm", ".mov", ".avi",
        ".pdf", ".txt", ".doc", ".docx", ".csv", ".rtf",
        ".xlsx", ".xls", ".pptx", ".ppt",
        ".json", ".xml", ".yaml", ".yml", ".md", ".html", ".htm",
        ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg",
        ".js", ".ts", ".py", ".java", ".cpp", ".c", ".go", ".rb", ".php", ".sql",
      ];
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, allowed.includes(ext));
    },
  });

  app.post("/api/mirobrain/upload", requireVirtualAccess("TOOLS", "mirobrain_teach", "EDIT"), (req: Request, res: Response, next: Function) => {
    miroBrainUpload.single("file")(req, res, (err: any) => {
      if (err) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(413).json({ message: "File too large. Maximum size is 50MB." });
        }
        return res.status(400).json({ message: err.message || "File upload failed" });
      }
      next();
    });
  }, async (req: Request, res: Response) => {
    try {
      if (!req.file) return res.status(400).json({ message: "No file uploaded. Supported: audio, video, images, PDF, documents, spreadsheets, code, and data files." });

      const ext = path.extname(req.file.originalname).toLowerCase();
      const filePath = req.file.path;
      let extractedText = "";

      const audioVideoExts = [".mp3", ".mp4", ".wav", ".m4a", ".ogg", ".aac", ".webm", ".mov", ".avi"];
      const imageExts = [".png", ".jpg", ".jpeg", ".gif", ".webp"];
      const plainTextExts = [".txt", ".csv", ".json", ".xml", ".yaml", ".yml", ".md", ".html", ".htm", ".rtf", ".svg", ".js", ".ts", ".py", ".java", ".cpp", ".c", ".go", ".rb", ".php", ".sql", ".doc", ".docx"];

      if (audioVideoExts.includes(ext)) {
        try {
          const transcription = await transcribeAudioFile(filePath);
          extractedText = `[Audio/Video Transcription of "${req.file.originalname}"]\n\n${transcription}`;
        } catch (err: any) {
          extractedText = `[Failed to transcribe "${req.file.originalname}": ${err.message}]`;
        }
      } else if (imageExts.includes(ext)) {
        try {
          const imageBuffer = fs.readFileSync(filePath);
          const base64Image = imageBuffer.toString("base64");
          const mimeType = ext === ".png" ? "image/png" : ext === ".gif" ? "image/gif" : ext === ".webp" ? "image/webp" : "image/jpeg";
          const { openai: oaiClient } = await import("./replit_integrations/audio/client");
          const visionResponse = await oaiClient.chat.completions.create({
            model: "gpt-5.2",
            messages: [
              {
                role: "user",
                content: [
                  { type: "text", text: `Analyze this image thoroughly. Describe what you see in detail. Extract ALL visible text (OCR). If it's a chart, table, diagram, or infographic, describe the data and structure. If it's a screenshot, describe the UI and any visible content. Provide as much useful information as possible for a business knowledge base.` },
                  { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64Image}` } },
                ],
              },
            ],
            max_completion_tokens: 2048,
          });
          const description = visionResponse.choices[0]?.message?.content || "[No description generated]";
          extractedText = `[Image Analysis of "${req.file.originalname}"]\n\n${description}`;
        } catch (err: any) {
          extractedText = `[Failed to analyze image "${req.file.originalname}": ${err.message}]`;
        }
      } else if (ext === ".pdf") {
        try {
          const pdfParse = (await import("pdf-parse")).default;
          const pdfBuffer = fs.readFileSync(filePath);
          const pdfData = await pdfParse(pdfBuffer);
          const text = pdfData.text?.trim() || "";
          extractedText = `[Content of "${req.file.originalname}" (${pdfData.numpages} pages)]\n\n${text || "[Could not extract text from PDF - the file may be image-based]"}`;
        } catch (err: any) {
          const raw = fs.readFileSync(filePath);
          const str = raw.toString("utf-8");
          const fallback = str.replace(/[^\x20-\x7E\n\r\t]/g, " ").replace(/\s{3,}/g, "\n").trim();
          const lines = fallback.split("\n").filter(l => l.trim().length > 10 && !/^[%\/\[\]<>{}()]+$/.test(l.trim()));
          extractedText = `[Content of "${req.file.originalname}"]\n\n${lines.join("\n") || "[Could not extract text from PDF]"}`;
        }
      } else if (ext === ".xlsx" || ext === ".xls") {
        try {
          const XLSX = await import("xlsx");
          const workbook = XLSX.readFile(filePath);
          const sheets: string[] = [];
          for (const sheetName of workbook.SheetNames) {
            const sheet = workbook.Sheets[sheetName];
            const csv = XLSX.utils.sheet_to_csv(sheet);
            sheets.push(`--- Sheet: ${sheetName} ---\n${csv}`);
          }
          extractedText = `[Spreadsheet Content of "${req.file.originalname}" (${workbook.SheetNames.length} sheets)]\n\n${sheets.join("\n\n")}`;
        } catch (err: any) {
          extractedText = `[Failed to parse spreadsheet "${req.file.originalname}": ${err.message}]`;
        }
      } else if (ext === ".pptx" || ext === ".ppt") {
        try {
          const JSZip = (await import("jszip")).default;
          const zipBuffer = fs.readFileSync(filePath);
          const zip = await JSZip.loadAsync(zipBuffer);
          const slideTexts: string[] = [];
          const slideFiles = Object.keys(zip.files).filter(f => f.match(/ppt\/slides\/slide\d+\.xml/)).sort();
          for (const slideFile of slideFiles) {
            const content = await zip.files[slideFile].async("text");
            const texts = content.match(/<a:t>([\s\S]*?)<\/a:t>/g);
            if (texts) {
              const slideText = texts.map(t => t.replace(/<\/?a:t>/g, "")).join(" ");
              slideTexts.push(slideText);
            }
          }
          extractedText = `[Presentation Content of "${req.file.originalname}" (${slideFiles.length} slides)]\n\n${slideTexts.map((t, i) => `Slide ${i + 1}: ${t}`).join("\n\n") || "[No text content found in presentation]"}`;
        } catch (err: any) {
          extractedText = `[Failed to parse presentation "${req.file.originalname}": ${err.message}]`;
        }
      } else if (plainTextExts.includes(ext)) {
        extractedText = `[Content of "${req.file.originalname}"]\n\n${fs.readFileSync(filePath, "utf-8")}`;
      } else {
        try {
          extractedText = `[Content of "${req.file.originalname}"]\n\n${fs.readFileSync(filePath, "utf-8")}`;
        } catch {
          extractedText = `[Unable to extract text from "${req.file.originalname}" - unsupported binary format]`;
        }
      }

      try { fs.unlinkSync(filePath); } catch {}

      const userId = req.session.userId!;
      const user = await storage.getUser(userId);

      let learningSummary = "";
      try {
        const { generateLearningSummary } = await import("./mirobrain");
        learningSummary = await generateLearningSummary(extractedText, req.file.originalname);
      } catch {}

      try {
        await db.insert(mirobrainKnowledge).values({
          userId,
          userName: user?.name || user?.username || "Unknown",
          title: req.file.originalname,
          content: extractedText,
          fileType: ext.replace(".", ""),
          summary: learningSummary || null,
        });
      } catch {}

      res.json({
        filename: req.file.originalname,
        type: ext.replace(".", ""),
        size: req.file.size,
        extractedText,
        summary: learningSummary,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/mirobrain/upload-url", requireVirtualAccess("TOOLS", "mirobrain_teach", "EDIT"), async (req: Request, res: Response) => {
    try {
      const { url } = req.body;
      if (!url || typeof url !== "string") return res.status(400).json({ message: "URL is required" });

      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      let extractedText = "";
      let title = url;
      let fileType = "url";

      const youtubeMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]+)/);
      const driveMatch = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=download&)?id=)([\w-]+)/);

      if (youtubeMatch) {
        const videoId = youtubeMatch[1];
        fileType = "youtube";
        const tempDir = path.join(process.cwd(), "uploads", "mirobrain-attachments");
        if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
        const ts = Date.now();
        const tempFile = path.join(tempDir, `yt_${videoId}_${ts}`);

        try {
          const { execFileSync } = await import("child_process");

          const sanitizedUrl = `https://www.youtube.com/watch?v=${videoId}`;

          let ytdlpOutput = "";
          const baseArgs = [
            "--no-check-certificates", "--no-playlist", "--no-warnings",
            "-x", "--audio-format", "mp3", "--audio-quality", "5",
            "--max-filesize", "50m", "-o", `${tempFile}.%(ext)s`, sanitizedUrl
          ];
          const ytdlpArgSets = [
            baseArgs,
            ["--extractor-args", "youtube:player_client=web", ...baseArgs],
            ["--extractor-args", "youtube:player_client=android", ...baseArgs],
          ];

          let downloadSuccess = false;
          for (const args of ytdlpArgSets) {
            try {
              ytdlpOutput = execFileSync("yt-dlp", args, { timeout: 180000, encoding: "utf-8", stdio: "pipe" });
              downloadSuccess = true;
              break;
            } catch (cmdErr: any) {
              ytdlpOutput = cmdErr.stderr || cmdErr.stdout || cmdErr.message || "";
              continue;
            }
          }

          if (!downloadSuccess) {
            let captionText = "";
            try {
              const subOutput = execFileSync("yt-dlp", [
                "--no-check-certificates", "--no-playlist",
                "--write-auto-sub", "--sub-lang", "en",
                "--skip-download", "--print-json",
                "-o", tempFile, sanitizedUrl
              ], { timeout: 60000, encoding: "utf-8", stdio: "pipe" });
              const subFiles = fs.readdirSync(tempDir).filter(f => f.startsWith(`yt_${videoId}_${ts}`) && (f.endsWith(".vtt") || f.endsWith(".srt")));
              if (subFiles.length > 0) {
                const subContent = fs.readFileSync(path.join(tempDir, subFiles[0]), "utf-8");
                captionText = subContent
                  .replace(/WEBVTT[\s\S]*?\n\n/, "")
                  .replace(/\d{2}:\d{2}[:\d.]*\s*-->\s*\d{2}:\d{2}[:\d.]*[^\n]*/g, "")
                  .replace(/^\d+\s*$/gm, "")
                  .replace(/<[^>]+>/g, "")
                  .replace(/\n{2,}/g, "\n")
                  .trim();
                for (const sf of subFiles) {
                  try { fs.unlinkSync(path.join(tempDir, sf)); } catch {}
                }
              }

              try {
                const infoData = JSON.parse(subOutput.split("\n").filter((l: string) => l.startsWith("{")).pop() || "{}");
                if (infoData.title) title = infoData.title;
              } catch {}
            } catch {}

            if (captionText && captionText.length > 50) {
              extractedText = `[YouTube Video Captions: ${url}]\n\n${captionText}`;
            } else {
              throw new Error(`yt-dlp could not download audio. Output: ${ytdlpOutput.substring(0, 500)}`);
            }
          }

          if (downloadSuccess) {
            const mp3Path = `${tempFile}.mp3`;
            if (!fs.existsSync(mp3Path)) {
              const files = fs.readdirSync(tempDir).filter(f => f.startsWith(`yt_${videoId}_${ts}`));
              const audioFile = files.find(f => [".mp3", ".m4a", ".wav", ".opus", ".webm", ".ogg"].some(e => f.endsWith(e)));
              if (audioFile) {
                const actualPath = path.join(tempDir, audioFile);
                const transcription = await transcribeAudioFile(actualPath);
                extractedText = `[YouTube Video Transcription: ${url}]\n\n${transcription}`;
                try { fs.unlinkSync(actualPath); } catch {}
              } else {
                extractedText = `[Could not extract audio from YouTube video: ${url}]`;
              }
            } else {
              const transcription = await transcribeAudioFile(mp3Path);
              extractedText = `[YouTube Video Transcription: ${url}]\n\n${transcription}`;
              try { fs.unlinkSync(mp3Path); } catch {}
            }

            try {
              const infoJson = execFileSync("yt-dlp", [
                "--no-check-certificates", "--no-playlist", "--print", "title", sanitizedUrl
              ], { timeout: 15000, encoding: "utf-8", stdio: "pipe" }).trim();
              if (infoJson) title = infoJson;
            } catch {}
          }
        } catch (err: any) {
          extractedText = `[Failed to process YouTube video: ${err.message}]`;
        }

        const leftoverFiles = fs.readdirSync(tempDir).filter(f => f.startsWith(`yt_${videoId}_${ts}`));
        for (const f of leftoverFiles) {
          try { fs.unlinkSync(path.join(tempDir, f)); } catch {}
        }

      } else if (driveMatch) {
        const fileId = driveMatch[1];
        fileType = "gdrive";
        title = `Google Drive file (${fileId})`;

        try {
          const downloadUrl = `https://drive.google.com/uc?export=download&id=${fileId}`;
          const driveRes = await fetch(downloadUrl, { redirect: "follow" });
          if (!driveRes.ok) throw new Error(`Download failed: ${driveRes.status}`);

          const contentType = driveRes.headers.get("content-type") || "";
          const buffer = Buffer.from(await driveRes.arrayBuffer());
          const tempDir = path.join(process.cwd(), "uploads", "mirobrain-attachments");
          if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

          if (contentType.includes("audio") || contentType.includes("video")) {
            const tempFile = path.join(tempDir, `gdrive_${fileId}_${Date.now()}.mp3`);
            fs.writeFileSync(tempFile, buffer);
            const transcription = await transcribeAudioFile(tempFile);
            extractedText = `[Google Drive Audio/Video Transcription]\n\n${transcription}`;
            try { fs.unlinkSync(tempFile); } catch {}
          } else if (contentType.includes("pdf")) {
            const tempFile = path.join(tempDir, `gdrive_${fileId}_${Date.now()}.pdf`);
            fs.writeFileSync(tempFile, buffer);
            try {
              const pdfParse = (await import("pdf-parse")).default;
              const pdfData = await pdfParse(buffer);
              extractedText = `[Google Drive PDF Content (${pdfData.numpages} pages)]\n\n${pdfData.text || "[No text extracted]"}`;
            } catch {
              extractedText = `[Google Drive PDF - could not extract text]`;
            }
            try { fs.unlinkSync(tempFile); } catch {}
          } else if (contentType.includes("spreadsheet") || contentType.includes("excel")) {
            try {
              const XLSX = await import("xlsx");
              const workbook = XLSX.read(buffer, { type: "buffer" });
              const sheets: string[] = [];
              for (const sheetName of workbook.SheetNames) {
                const sheet = workbook.Sheets[sheetName];
                const csv = XLSX.utils.sheet_to_csv(sheet);
                sheets.push(`--- Sheet: ${sheetName} ---\n${csv}`);
              }
              extractedText = `[Google Drive Spreadsheet (${workbook.SheetNames.length} sheets)]\n\n${sheets.join("\n\n")}`;
            } catch (err: any) {
              extractedText = `[Failed to parse Google Drive spreadsheet: ${err.message}]`;
            }
          } else if (contentType.includes("image")) {
            const base64Image = buffer.toString("base64");
            const mimeType = contentType.split(";")[0].trim();
            try {
              const { openai: oaiClient } = await import("./replit_integrations/audio/client");
              const visionResponse = await oaiClient.chat.completions.create({
                model: "gpt-5.2",
                messages: [{
                  role: "user",
                  content: [
                    { type: "text", text: "Analyze this image thoroughly. Describe what you see in detail. Extract ALL visible text (OCR). Provide as much useful information as possible." },
                    { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64Image}` } },
                  ],
                }],
                max_completion_tokens: 2048,
              });
              extractedText = `[Google Drive Image Analysis]\n\n${visionResponse.choices[0]?.message?.content || "[No description]"}`;
            } catch (err: any) {
              extractedText = `[Failed to analyze Google Drive image: ${err.message}]`;
            }
          } else {
            const text = buffer.toString("utf-8");
            extractedText = `[Google Drive File Content]\n\n${text.substring(0, 100000)}`;
          }
        } catch (err: any) {
          extractedText = `[Failed to download Google Drive file: ${err.message}. The file may not be publicly accessible.]`;
        }

      } else {
        fileType = "webpage";
        try {
          const pageRes = await fetch(url, {
            headers: { "User-Agent": "Mozilla/5.0 (compatible; MiroBrain/1.0)" },
            redirect: "follow",
          });
          if (!pageRes.ok) throw new Error(`HTTP ${pageRes.status}`);
          const contentType = pageRes.headers.get("content-type") || "";
          const body = await pageRes.text();

          if (contentType.includes("html")) {
            const stripped = body
              .replace(/<script[\s\S]*?<\/script>/gi, "")
              .replace(/<style[\s\S]*?<\/style>/gi, "")
              .replace(/<[^>]+>/g, " ")
              .replace(/&nbsp;/g, " ")
              .replace(/&amp;/g, "&")
              .replace(/&lt;/g, "<")
              .replace(/&gt;/g, ">")
              .replace(/&quot;/g, '"')
              .replace(/&#39;/g, "'")
              .replace(/\s+/g, " ")
              .trim();
            extractedText = `[Web Page Content from ${url}]\n\n${stripped.substring(0, 100000)}`;
          } else {
            extractedText = `[Content from ${url}]\n\n${body.substring(0, 100000)}`;
          }

          const titleMatch = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
          if (titleMatch) title = titleMatch[1].trim();
        } catch (err: any) {
          extractedText = `[Failed to fetch URL content: ${err.message}]`;
        }
      }

      let learningSummary = "";
      try {
        const { generateLearningSummary } = await import("./mirobrain");
        learningSummary = await generateLearningSummary(extractedText, title);
      } catch {}

      try {
        await db.insert(mirobrainKnowledge).values({
          userId,
          userName: user?.name || user?.username || "Unknown",
          title,
          content: extractedText,
          fileType,
          summary: learningSummary || null,
        });
      } catch {}

      res.json({
        filename: title,
        type: fileType,
        extractedText,
        summary: learningSummary,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mirobrain/knowledge", requireVirtualAccess("TOOLS", "mirobrain_teach", "EDIT"), async (_req: Request, res: Response) => {
    try {
      const entries = await db.select().from(mirobrainKnowledge).orderBy(desc(mirobrainKnowledge.createdAt));
      res.json(entries);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/mirobrain/knowledge/:id", requireVirtualAccess("TOOLS", "mirobrain_teach", "EDIT"), async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      await db.delete(mirobrainKnowledge).where(eq(mirobrainKnowledge.id, id));
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/mirobrain/stats", requireVirtualAccess("TOOLS", "mirobrain", "VIEW"), async (_req: Request, res: Response) => {
    try {
      const { gatherAppStats } = await import("./mirobrain");
      const stats = await gatherAppStats();
      res.json(stats);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Quality Check Routes
  const qualityChecksDir = path.join(process.cwd(), "uploads", "quality-checks");
  if (!fs.existsSync(qualityChecksDir)) fs.mkdirSync(qualityChecksDir, { recursive: true });

  app.get("/api/quality-checks", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "quality_checks", "VIEW"))) return res.status(403).json({ message: "No access" });
    try {
      const filters: { accountId?: number; partnerId?: number } = {};
      if (req.query.accountId) filters.accountId = Number(req.query.accountId);
      if (req.query.partnerId) filters.partnerId = Number(req.query.partnerId);
      const checks = await storage.getQualityChecks(filters);
      const allAccounts = await storage.getCleaningAccounts();
      const allPartners = await storage.getPartners();
      const allUsers = await storage.getAllUsers();
      const enriched = await Promise.all(checks.map(async (check) => {
        const account = allAccounts.find(a => a.id === check.accountId);
        const partner = allPartners.find(p => p.id === check.partnerId);
        const inspector = allUsers.find(u => u.id === check.inspectedById);
        const media = await storage.getQualityCheckMedia(check.id);
        return {
          ...check,
          accountName: account?.name || "Unknown",
          partnerName: partner?.name || "N/A",
          inspectorName: inspector?.username || "Unknown",
          media,
        };
      }));
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/quality-checks/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "quality_checks", "VIEW"))) return res.status(403).json({ message: "No access" });
    try {
      const check = await storage.getQualityCheck(Number(req.params.id));
      if (!check) return res.status(404).json({ message: "Not found" });
      const media = await storage.getQualityCheckMedia(check.id);
      const allAccounts = await storage.getCleaningAccounts();
      const allPartners = await storage.getPartners();
      const account = allAccounts.find(a => a.id === check.accountId);
      const partner = allPartners.find(p => p.id === check.partnerId);
      res.json({ ...check, accountName: account?.name, partnerName: partner?.name, media });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/quality-checks", requireAuth, upload.array("files", 20), async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "quality_checks", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const { accountId, partnerId, inspectionDate, overallRating, floors, restrooms, trash, surfaces, windows, commonAreas, notes } = req.body;
      if (!accountId || !inspectionDate || !overallRating) return res.status(400).json({ message: "Account, date, and rating are required" });

      const currentUser = await storage.getUser(req.session.userId!);
      const check = await storage.createQualityCheck({
        accountId: Number(accountId),
        partnerId: partnerId ? Number(partnerId) : null,
        inspectedById: req.session.userId!,
        inspectionDate,
        overallRating: Number(overallRating),
        floors: floors || "pass",
        restrooms: restrooms || "pass",
        trash: trash || "pass",
        surfaces: surfaces || "pass",
        windows: windows || "pass",
        commonAreas: commonAreas || "pass",
        notes: notes || null,
      });

      const files = req.files as Express.Multer.File[];
      if (files && files.length > 0) {
        for (const file of files) {
          const ts = Date.now();
          const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
          const filename = `qc_${check.id}_${ts}_${safeName}`;
          fs.writeFileSync(path.join(qualityChecksDir, filename), file.buffer);
          const isVideo = file.mimetype.startsWith("video/");
          await storage.createQualityCheckMedia({
            qualityCheckId: check.id,
            filename,
            originalName: file.originalname,
            mediaType: isVideo ? "video" : "image",
          });
        }
      }

      await storage.createActivityLog({
        userId: req.session.userId!,
        userName: currentUser?.username || "Unknown",
        action: "Created quality check",
        category: "quality_check",
        details: `Quality check for account #${accountId}`,
      });

      res.status(201).json(check);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/quality-checks/media/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "quality_checks", "VIEW"))) return res.status(403).json({ message: "No access" });
    try {
      const media = await storage.getQualityCheckMediaItem(Number(req.params.id));
      if (!media) return res.status(404).json({ message: "Not found" });
      const filePath = path.join(qualityChecksDir, media.filename);
      if (!fs.existsSync(filePath)) return res.status(404).json({ message: "File not found" });

      const stat = fs.statSync(filePath);
      const ext = path.extname(media.filename).toLowerCase();
      const mimeTypes: Record<string, string> = {
        ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif", ".webp": "image/webp",
        ".mp4": "video/mp4", ".mov": "video/quicktime", ".avi": "video/x-msvideo", ".webm": "video/webm",
      };
      const contentType = mimeTypes[ext] || "application/octet-stream";

      if (media.mediaType === "video") {
        serveVideoFile(req, res, filePath, media.originalName);
      } else {
        res.setHeader("Content-Type", contentType);
        res.setHeader("Content-Length", stat.size);
        fs.createReadStream(filePath).pipe(res);
      }
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/quality-checks/:id", requireAuth, async (req: Request, res: Response) => {
    if (!(await checkSubsectionAccess(req.session.userId!, "CLEANING_OPS", "quality_checks", "EDIT"))) return res.status(403).json({ message: "No access" });
    try {
      const check = await storage.getQualityCheck(Number(req.params.id));
      if (!check) return res.status(404).json({ message: "Not found" });
      const media = await storage.getQualityCheckMedia(check.id);
      for (const m of media) {
        const filePath = path.join(qualityChecksDir, m.filename);
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }
      await storage.deleteQualityCheck(check.id);
      const currentUser = await storage.getUser(req.session.userId!);
      await storage.createActivityLog({
        userId: req.session.userId!,
        userName: currentUser?.username || "Unknown",
        action: "Deleted quality check",
        category: "quality_check",
        details: `Deleted quality check #${check.id}`,
      });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Misconduct Tracker Routes
  app.get("/api/misconduct-logs", requireVirtualAccess("ADMIN", "misconduct", "VIEW"), async (req: Request, res: Response) => {
    try {
      const filters: { teamMemberId?: number } = {};
      if (req.query.teamMemberId) filters.teamMemberId = Number(req.query.teamMemberId);
      const logs = await storage.getMisconductLogs(filters);
      const members = await storage.getNigerianTeamMembers();
      const allUsers = await storage.getAllUsers();
      const enriched = logs.map(log => {
        const member = members.find(m => m.id === log.teamMemberId);
        const loggedBy = allUsers.find(u => u.id === log.loggedById);
        return { ...log, memberName: member?.name || "Unknown", loggedByName: loggedBy?.name || "Unknown" };
      });
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/misconduct-logs", requireVirtualAccess("ADMIN", "misconduct", "EDIT"), async (req: Request, res: Response) => {
    try {
      const { teamMemberId, type, description, actionTaken, date } = req.body;
      if (!teamMemberId || !type || !actionTaken || !date) {
        return res.status(400).json({ message: "Team member, type, action taken, and date are required" });
      }
      const currentUser = await storage.getUser(req.session.userId!);
      const log = await storage.createMisconductLog({
        teamMemberId: Number(teamMemberId),
        type,
        description: description || null,
        actionTaken,
        date,
        loggedById: req.session.userId!,
      });
      await storage.createActivityLog({
        userId: req.session.userId!,
        userName: currentUser?.username || "Unknown",
        action: "Created misconduct log",
        category: "misconduct",
        details: `Logged ${type} for team member #${teamMemberId}`,
      });
      res.status(201).json(log);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/misconduct-logs/:id", requireVirtualAccess("ADMIN", "misconduct", "EDIT"), async (req: Request, res: Response) => {
    try {
      const currentUser = await storage.getUser(req.session.userId!);
      await storage.deleteMisconductLog(Number(req.params.id));
      await storage.createActivityLog({
        userId: req.session.userId!,
        userName: currentUser?.username || "Unknown",
        action: "Deleted misconduct log",
        category: "misconduct",
        details: `Deleted misconduct log #${req.params.id}`,
      });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Nigerian Payment Tracker routes
  app.get("/api/nigerian-payments", requireVirtualAccess("ADMIN", "nigerian_payments", "VIEW"), async (req: Request, res: Response) => {
    try {
      const filters: any = {};
      if (req.query.teamMemberId) filters.teamMemberId = Number(req.query.teamMemberId);
      if (req.query.recipientType) filters.recipientType = String(req.query.recipientType);
      if (req.query.category) filters.category = String(req.query.category);
      if (req.query.paymentRegion) filters.paymentRegion = String(req.query.paymentRegion);
      const payments = await storage.getNigerianPayments(filters);
      const members = await storage.getNigerianTeamMembers();
      const allUsers = await storage.getAllUsers();
      const allPartners = await storage.getPartners();
      const formerMembers = await storage.getFormerTeamMembers();
      const enriched = payments.map(p => ({
        ...p,
        teamMemberName: p.teamMemberId ? members.find(m => m.id === p.teamMemberId)?.name : null,
        userName: p.userId ? allUsers.find(u => u.id === p.userId)?.name : null,
        partnerName: p.partnerId ? allPartners.find(pr => pr.id === p.partnerId)?.name : null,
        formerTeamMemberName: p.formerTeamMemberId ? formerMembers.find(fm => fm.id === p.formerTeamMemberId)?.name : null,
        loggedByName: allUsers.find(u => u.id === p.loggedById)?.name || "Unknown",
      }));
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/nigerian-payments/stats", requireVirtualAccess("ADMIN", "nigerian_payments", "VIEW"), async (req: Request, res: Response) => {
    try {
      const filters: any = {};
      if (req.query.paymentRegion) filters.paymentRegion = String(req.query.paymentRegion);
      const payments = await storage.getNigerianPayments(filters);
      const members = await storage.getNigerianTeamMembers();
      const allUsers = await storage.getAllUsers();
      const allPartners = await storage.getPartners();

      const formerMembers = await storage.getFormerTeamMembers();

      const getRecipientName = (p: any): string => {
        if (p.recipientType === "team_member" && p.teamMemberId) return members.find(m => m.id === p.teamMemberId)?.name || "Unknown";
        if (p.recipientType === "team_member" && p.userId) return allUsers.find(u => u.id === p.userId)?.name || "Unknown";
        if (p.recipientType === "employee" && p.userId) return allUsers.find(u => u.id === p.userId)?.name || "Unknown";
        if (p.recipientType === "partner" && p.partnerId) return allPartners.find(pr => pr.id === p.partnerId)?.name || "Unknown";
        if (p.recipientType === "former_team_member" && p.formerTeamMemberId) return formerMembers.find(fm => fm.id === p.formerTeamMemberId)?.name || "Unknown";
        if (p.recipientType === "project_work" || p.recipientType === "misc") return p.outsiderName || "Unknown";
        return p.outsiderName || "Unknown";
      };

      const getRecipientKey = (p: any): string => {
        if (p.recipientType === "team_member" && p.teamMemberId) return `member_${p.teamMemberId}`;
        if (p.recipientType === "team_member" && p.userId) return `employee_${p.userId}`;
        if (p.recipientType === "employee" && p.userId) return `employee_${p.userId}`;
        if (p.recipientType === "partner" && p.partnerId) return `partner_${p.partnerId}`;
        if (p.recipientType === "former_team_member" && p.formerTeamMemberId) return `former_${p.formerTeamMemberId}`;
        if (p.recipientType === "project_work") return `project_${p.outsiderName || "Unknown"}`;
        if (p.recipientType === "misc") return `misc_${p.outsiderName || "Unknown"}`;
        return `outsider_${p.outsiderName || "Unknown"}`;
      };

      const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
      const totalPayments = payments.length;

      const byRecipientKey: Record<string, { name: string; total: number; count: number; type: string }> = {};
      for (const p of payments) {
        const key = getRecipientKey(p);
        const name = getRecipientName(p);
        if (!byRecipientKey[key]) byRecipientKey[key] = { name, total: 0, count: 0, type: p.recipientType };
        byRecipientKey[key].total += p.amount;
        byRecipientKey[key].count++;
      }

      const byName: Record<string, { name: string; total: number; count: number; type: string }> = {};
      for (const entry of Object.values(byRecipientKey)) {
        const normalizedName = entry.name.trim().toLowerCase();
        if (!byName[normalizedName]) {
          byName[normalizedName] = { ...entry };
        } else {
          byName[normalizedName].total += entry.total;
          byName[normalizedName].count += entry.count;
          if (byName[normalizedName].type !== entry.type) {
            byName[normalizedName].type = "mixed";
          }
        }
      }

      const recipientStats = Object.values(byName).sort((a, b) => b.total - a.total);
      const mostPaid = recipientStats[0] || null;
      const leastPaid = recipientStats.length > 0 ? recipientStats[recipientStats.length - 1] : null;

      const byCategory: Record<string, { total: number; count: number }> = {};
      for (const p of payments) {
        if (!byCategory[p.category]) byCategory[p.category] = { total: 0, count: 0 };
        byCategory[p.category].total += p.amount;
        byCategory[p.category].count++;
      }

      const byMonth: Record<string, { total: number; count: number }> = {};
      for (const p of payments) {
        const month = p.date.substring(0, 7);
        if (!byMonth[month]) byMonth[month] = { total: 0, count: 0 };
        byMonth[month].total += p.amount;
        byMonth[month].count++;
      }

      const byCurrency: Record<string, { total: number; count: number }> = {};
      for (const p of payments) {
        const cur = p.currency || "NGN";
        if (!byCurrency[cur]) byCurrency[cur] = { total: 0, count: 0 };
        byCurrency[cur].total += p.amount;
        byCurrency[cur].count++;
      }

      const byRecipientType: Record<string, { total: number; count: number }> = {};
      for (const p of payments) {
        if (!byRecipientType[p.recipientType]) byRecipientType[p.recipientType] = { total: 0, count: 0 };
        byRecipientType[p.recipientType].total += p.amount;
        byRecipientType[p.recipientType].count++;
      }

      const avgPayment = totalPayments > 0 ? totalPaid / totalPayments : 0;
      const amounts = payments.map(p => p.amount);
      const largestPayment = amounts.length > 0 ? Math.max(...amounts) : 0;
      const smallestPayment = amounts.length > 0 ? Math.min(...amounts) : 0;

      const now = new Date();
      const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      const thisMonthTotal = byMonth[thisMonth]?.total || 0;
      const thisMonthCount = byMonth[thisMonth]?.count || 0;

      const allPayments = await storage.getNigerianPayments();
      const usTotal = allPayments.filter(p => p.paymentRegion === "us").reduce((s, p) => s + p.amount, 0);
      const ngTotal = allPayments.filter(p => p.paymentRegion === "nigerian").reduce((s, p) => s + p.amount, 0);
      const usCount = allPayments.filter(p => p.paymentRegion === "us").length;
      const ngCount = allPayments.filter(p => p.paymentRegion === "nigerian").length;

      res.json({
        totalPaid,
        totalPayments,
        avgPayment,
        largestPayment,
        smallestPayment,
        mostPaid,
        leastPaid,
        byCategory,
        byMonth,
        byCurrency,
        byRecipientType,
        recipientStats,
        thisMonthTotal,
        thisMonthCount,
        regionSummary: { usTotal, ngTotal, usCount, ngCount },
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/nigerian-payments/check-duplicate", requireVirtualAccess("ADMIN", "nigerian_payments", "EDIT"), async (req: Request, res: Response) => {
    try {
      const { paymentRegion, recipientType, teamMemberId, userId, partnerId, outsiderName, amount, date } = req.body;
      if (!amount || !date) return res.json({ isDuplicate: false, matches: [] });

      const payments = await storage.getNigerianPayments(paymentRegion ? { paymentRegion } : undefined);
      const members = await storage.getNigerianTeamMembers();
      const allUsers = await storage.getAllUsers();
      const allPartners = await storage.getPartners();

      const getRecipientName = (p: any): string => {
        if (p.recipientType === "team_member" && p.teamMemberId) return members.find(m => m.id === p.teamMemberId)?.name || "Unknown";
        if (p.recipientType === "team_member" && p.userId) return allUsers.find(u => u.id === p.userId)?.name || "Unknown";
        if (p.recipientType === "employee" && p.userId) return allUsers.find(u => u.id === p.userId)?.name || "Unknown";
        if (p.recipientType === "partner" && p.partnerId) return allPartners.find(pr => pr.id === p.partnerId)?.name || "Unknown";
        return p.outsiderName || "Unknown";
      };

      const sameRecipient = (p: any): boolean => {
        if (recipientType === "team_member" && paymentRegion === "nigerian") return p.recipientType === "team_member" && p.teamMemberId === Number(teamMemberId);
        if (recipientType === "team_member" && paymentRegion === "us") return (p.recipientType === "team_member" || p.recipientType === "employee") && p.userId === Number(userId);
        if (recipientType === "employee") return p.recipientType === "employee" && p.userId === Number(userId);
        if (recipientType === "partner") return p.recipientType === "partner" && p.partnerId === Number(partnerId);
        if (recipientType === "project_work" || recipientType === "misc") return (p.recipientType === recipientType) && p.outsiderName?.toLowerCase() === outsiderName?.toLowerCase();
        return false;
      };

      const inputDate = new Date(date);
      const matches = payments.filter(p => {
        if (!sameRecipient(p)) return false;
        const pDate = new Date(p.date);
        const daysDiff = Math.abs((inputDate.getTime() - pDate.getTime()) / (1000 * 60 * 60 * 24));
        if (p.amount === Number(amount) && daysDiff <= 3) return true;
        if (daysDiff === 0 && p.amount === Number(amount)) return true;
        return false;
      }).slice(0, 5).map(p => ({
        id: p.id,
        recipientName: getRecipientName(p),
        amount: p.amount,
        currency: p.currency,
        date: p.date,
        reason: p.reason,
        category: p.category,
      }));

      res.json({ isDuplicate: matches.length > 0, matches });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/nigerian-payments", requireVirtualAccess("ADMIN", "nigerian_payments", "EDIT"), async (req: Request, res: Response) => {
    try {
      const allowedFields = ["paymentRegion", "recipientType", "teamMemberId", "userId", "partnerId", "formerTeamMemberId", "outsiderName", "amount", "currency", "reason", "category", "date", "receiptImage", "notes"];
      const unknownFields = Object.keys(req.body).filter(k => !allowedFields.includes(k));
      if (unknownFields.length > 0) {
        return res.status(400).json({ message: `Unknown fields: ${unknownFields.join(", ")}` });
      }
      const { paymentRegion, recipientType, teamMemberId, userId, partnerId, outsiderName, amount, currency, reason, category, date, receiptImage, notes } = req.body;
      if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) {
        return res.status(400).json({ message: "Valid positive amount is required" });
      }
      if (!reason || typeof reason !== "string") {
        return res.status(400).json({ message: "Reason is required" });
      }
      if (!date || typeof date !== "string") {
        return res.status(400).json({ message: "Date is required" });
      }
      if (!category || typeof category !== "string") {
        return res.status(400).json({ message: "Category is required" });
      }
      const validRegions = ["us", "nigerian"];
      const region = paymentRegion && validRegions.includes(paymentRegion) ? paymentRegion : "nigerian";
      const validRecipientTypes = ["team_member", "employee", "partner", "outsider", "project_work", "misc", "former_team_member"];
      if (recipientType && !validRecipientTypes.includes(recipientType)) {
        return res.status(400).json({ message: "Invalid recipient type" });
      }
      const rt = recipientType || "team_member";
      const { formerTeamMemberId } = req.body;
      if (rt === "team_member" && region === "nigerian" && !teamMemberId) {
        return res.status(400).json({ message: "Team member must be selected" });
      }
      if (rt === "team_member" && region === "us" && !userId) {
        return res.status(400).json({ message: "Team member must be selected" });
      }
      if (rt === "employee" && !userId) {
        return res.status(400).json({ message: "Employee must be selected" });
      }
      if (rt === "partner" && !partnerId) {
        return res.status(400).json({ message: "Partner must be selected" });
      }
      if ((rt === "outsider" || rt === "project_work" || rt === "misc") && !outsiderName) {
        return res.status(400).json({ message: "Recipient name is required" });
      }
      if (rt === "former_team_member" && !formerTeamMemberId) {
        return res.status(400).json({ message: "Former team member must be selected" });
      }
      if (rt === "former_team_member" && formerTeamMemberId) {
        const allFormer = await storage.getFormerTeamMembers();
        if (!allFormer.find((fm: any) => fm.id === Number(formerTeamMemberId))) {
          return res.status(400).json({ message: "Former team member not found" });
        }
      }
      const payment = await storage.createNigerianPayment({
        paymentRegion: region,
        recipientType: rt,
        teamMemberId: (rt === "team_member" && region === "nigerian") ? Number(teamMemberId) : null,
        userId: (rt === "employee" || (rt === "team_member" && region === "us")) ? Number(userId) : null,
        partnerId: rt === "partner" ? Number(partnerId) : null,
        formerTeamMemberId: rt === "former_team_member" ? Number(formerTeamMemberId) : null,
        outsiderName: (rt === "outsider" || rt === "project_work" || rt === "misc") ? String(outsiderName) : null,
        amount: Number(amount),
        currency: currency && ["NGN", "USD"].includes(currency) ? currency : (region === "us" ? "USD" : "NGN"),
        reason: String(reason),
        category: String(category),
        date: String(date),
        receiptImage: receiptImage || null,
        notes: notes ? String(notes) : null,
        loggedById: req.session.userId!,
      });

      const currentUser = await storage.getUser(req.session.userId!);
      await storage.createActivityLog({
        userId: req.session.userId!,
        userName: currentUser?.username || "Unknown",
        action: "Logged payment",
        category: "nigerian_payments",
        details: `Logged ${region.toUpperCase()} payment of ${amount} - ${reason}`,
      });

      res.json(payment);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/nigerian-payments/:id", requireVirtualAccess("ADMIN", "nigerian_payments", "EDIT"), async (req: Request, res: Response) => {
    try {
      const currentUser = await storage.getUser(req.session.userId!);
      await storage.deleteNigerianPayment(Number(req.params.id));
      await storage.createActivityLog({
        userId: req.session.userId!,
        userName: currentUser?.username || "Unknown",
        action: "Deleted payment record",
        category: "nigerian_payments",
        details: `Deleted payment record #${req.params.id}`,
      });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ==================== FORMER TEAM MEMBERS ====================

  app.get("/api/former-team-members", requireVirtualAccess("ADMIN", "nigerian_payments", "VIEW"), async (_req: Request, res: Response) => {
    try {
      const members = await storage.getFormerTeamMembers();
      res.json(members);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/former-team-members", requireVirtualAccess("ADMIN", "nigerian_payments", "EDIT"), async (req: Request, res: Response) => {
    try {
      const { name, region } = req.body;
      if (!name || typeof name !== "string" || !name.trim()) {
        return res.status(400).json({ message: "Name is required" });
      }
      const validRegions = ["us", "nigerian", "ng"];
      const normalizedRegion = region === "ng" ? "nigerian" : (region || "nigerian");
      if (!validRegions.includes(region || "nigerian")) {
        return res.status(400).json({ message: "Invalid region" });
      }
      const member = await storage.createFormerTeamMember({
        name: name.trim(),
        region: normalizedRegion,
        createdById: req.session.userId!,
      });
      res.json(member);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/former-team-members/:id", requireVirtualAccess("ADMIN", "nigerian_payments", "EDIT"), async (req: Request, res: Response) => {
    try {
      await storage.deleteFormerTeamMember(Number(req.params.id));
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ==================== DAILY REPORTS ====================

  app.get("/api/daily-reports", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const isAdmin = user.role === "admin";
      const hasNigerianAccess = await checkVirtualSectionAccess(userId, "ADMIN", "nigerian_team", "VIEW");
      const hasDailyReportsAccess = await checkVirtualSectionAccess(userId, "ADMIN", "daily_reports", "VIEW");
      const nigerianMember = await storage.getNigerianTeamMemberByUserId(userId);
      const isExecutive = nigerianMember?.hierarchyLevel === "executive";

      if (!isAdmin && !hasNigerianAccess && !hasDailyReportsAccess && !nigerianMember) {
        return res.status(403).json({ message: "No access" });
      }

      const filters: any = {};
      if (!isAdmin && !hasNigerianAccess && !hasDailyReportsAccess && !isExecutive && nigerianMember) {
        filters.nigerianMemberId = nigerianMember.id;
      } else if (req.query.memberId) {
        filters.nigerianMemberId = Number(req.query.memberId);
      }
      if (req.query.dateFrom) filters.dateFrom = req.query.dateFrom as string;
      if (req.query.dateTo) filters.dateTo = req.query.dateTo as string;
      if (req.query.month) filters.month = Number(req.query.month);
      if (req.query.year) filters.year = Number(req.query.year);

      const reports = await storage.getDailyReports(filters);
      const allMembers = await storage.getNigerianTeamMembers();
      const memberMap = new Map(allMembers.map(m => [m.id, m.name]));
      const enriched = reports.map(r => ({
        ...r,
        memberName: memberMap.get(r.nigerianMemberId) || "Unknown",
      }));
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/daily-reports", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const nigerianMember = await storage.getNigerianTeamMemberByUserId(userId);
      if (!nigerianMember) return res.status(403).json({ message: "Only Nigerian team members can submit daily reports" });

      const reportDate = req.body.reportDate;
      const content = req.body.content;
      if (!reportDate || !content) return res.status(400).json({ message: "Report date and content are required" });

      const existing = await storage.getDailyReportByDateAndMember(nigerianMember.id, reportDate);
      if (existing) return res.status(400).json({ message: "You have already submitted a report for this date" });

      const report = await storage.createDailyReport({
        userId,
        nigerianMemberId: nigerianMember.id,
        reportDate,
        content,
      });

      const user = await storage.getUser(userId);
      await storage.createActivityLog({
        userId,
        userName: user?.username || "Unknown",
        action: "Submitted daily report",
        category: "nigerian_team",
        details: `Daily report for ${reportDate}`,
      });

      res.status(201).json(report);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/daily-reports/my-status", requireAuth, async (req: Request, res: Response) => {
    try {
      const nigerianMember = await storage.getNigerianTeamMemberByUserId(req.session.userId!);
      if (!nigerianMember) return res.json({ assigned: false, submittedToday: false, isNigerianMember: false });

      const today = new Date().toISOString().split("T")[0];
      const todayReport = await storage.getDailyReportByDateAndMember(nigerianMember.id, today);
      res.json({ assigned: true, submittedToday: !!todayReport, todayReport: todayReport || null, nigerianMemberId: nigerianMember.id, isNigerianMember: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/daily-report-assignments", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const isAdmin = user.role === "admin";
      const nigerianMember = await storage.getNigerianTeamMemberByUserId(userId);
      const isExecutive = nigerianMember?.hierarchyLevel === "executive";

      if (!isAdmin && !isExecutive) {
        return res.status(403).json({ message: "No access" });
      }

      const assignments = await storage.getDailyReportAssignments();
      const allMembers = await storage.getNigerianTeamMembers();
      const memberMap = new Map(allMembers.map(m => [m.id, m.name]));
      const allReports = await storage.getDailyReports({});
      const membersWithReports = new Set(allReports.map(r => r.nigerianMemberId));
      const enriched = assignments.map(a => ({
        ...a,
        memberName: memberMap.get(a.nigerianMemberId) || "Unknown",
        hasEverSubmitted: membersWithReports.has(a.nigerianMemberId),
      }));
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/daily-report-assignments", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const isAdmin = user.role === "admin";
      const nigerianMember = await storage.getNigerianTeamMemberByUserId(userId);
      const isExecutive = nigerianMember?.hierarchyLevel === "executive";

      if (!isAdmin && !isExecutive) {
        return res.status(403).json({ message: "No access" });
      }

      const nigerianMemberId = Number(req.body.nigerianMemberId);
      if (!nigerianMemberId) return res.status(400).json({ message: "Nigerian member ID required" });

      const existing = await storage.getDailyReportAssignmentByMember(nigerianMemberId);
      if (existing) {
        const updated = await storage.updateDailyReportAssignment(existing.id, { active: true });
        return res.json(updated);
      }

      const assignment = await storage.createDailyReportAssignment({
        nigerianMemberId,
        assignedBy: userId,
        active: true,
      });
      res.status(201).json(assignment);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/daily-report-assignments/:id", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const isAdmin = user.role === "admin";
      const nigerianMember = await storage.getNigerianTeamMemberByUserId(userId);
      const isExecutive = nigerianMember?.hierarchyLevel === "executive";

      if (!isAdmin && !isExecutive) {
        return res.status(403).json({ message: "No access" });
      }

      const updateData: any = {};
      if (req.body.active !== undefined) updateData.active = req.body.active;
      if (req.body.workDays !== undefined) updateData.workDays = req.body.workDays;
      const updated = await storage.updateDailyReportAssignment(Number(req.params.id), updateData);
      if (!updated) return res.status(404).json({ message: "Assignment not found" });
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ==================== END DAILY REPORTS ====================

  app.get("/api/all-tables", requireAuth, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      const sections = await storage.getSections();
      const allTables: any[] = [];
      for (const section of sections) {
        const tables = await storage.getTablesBySection(section.id);
        for (const t of tables) {
          if (user?.role === "admin" || await checkTableAccess(req.session.userId!, t.id, "VIEW")) {
            allTables.push({ ...t, sectionName: section.name });
          }
        }
      }
      res.json(allTables);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ==================== MiroChat Routes ====================

  app.get("/api/chat/designations", requireAuth, async (req: Request, res: Response) => {
    try {
      const designations = await storage.getChatDesignations();
      const enriched = [];
      for (const d of designations) {
        const user = await storage.getUser(d.userId);
        enriched.push({ ...d, userName: user?.name || "Unknown" });
      }
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/chat/designations", requireAdminRole, async (req: Request, res: Response) => {
    try {
      const { userId, title } = req.body;
      if (!userId || !title) return res.status(400).json({ message: "userId and title are required" });
      const existing = await storage.getChatDesignation(Number(userId));
      if (existing) {
        await storage.deleteChatDesignation(Number(userId));
      }
      const d = await storage.createChatDesignation({ userId: Number(userId), title });
      res.status(201).json(d);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/chat/designations/:userId", requireAdminRole, async (req: Request, res: Response) => {
    try {
      await storage.deleteChatDesignation(Number(req.params.userId));
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/chat/conversations", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const conversations = await storage.getChatConversationsByUser(userId);
      const unreadCounts = await storage.getUnreadCounts(userId);
      const unreadMap = new Map(unreadCounts.map(u => [u.conversationId, u.count]));

      const enriched = [];
      for (const conv of conversations) {
        const partner = await storage.getUser(conv.partnerId);
        const teamMember = await storage.getUser(conv.teamMemberId);
        const designation = await storage.getChatDesignation(conv.teamMemberId);
        const messages = await storage.getChatMessages(conv.id, 1);
        const lastMessage = messages[0] || null;

        enriched.push({
          ...conv,
          partnerName: partner?.name || "Unknown",
          teamMemberName: teamMember?.name || "Unknown",
          teamMemberTitle: designation?.title || "",
          lastMessage: lastMessage ? { content: lastMessage.content, senderId: lastMessage.senderId, createdAt: lastMessage.createdAt } : null,
          unreadCount: unreadMap.get(conv.id) || 0,
        });
      }
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/chat/conversations", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      if (!user) return res.status(401).json({ message: "Not authenticated" });

      const { teamMemberId, partnerId } = req.body;
      let actualPartnerId: number;
      let actualTeamMemberId: number;

      if (user.role === "partner") {
        actualPartnerId = userId;
        actualTeamMemberId = Number(teamMemberId);
        if (!actualTeamMemberId) return res.status(400).json({ message: "teamMemberId is required" });
        const designation = await storage.getChatDesignation(actualTeamMemberId);
        if (!designation) return res.status(400).json({ message: "This team member is not available for chat" });
      } else {
        actualTeamMemberId = userId;
        actualPartnerId = Number(partnerId);
        if (!actualPartnerId) return res.status(400).json({ message: "partnerId is required" });
        const partnerUser = await storage.getUser(actualPartnerId);
        if (!partnerUser || partnerUser.role !== "partner") return res.status(400).json({ message: "Invalid partner" });
      }

      const existing = await storage.getChatConversationByParticipants(actualPartnerId, actualTeamMemberId);
      if (existing) return res.json(existing);

      const conv = await storage.createChatConversation({ partnerId: actualPartnerId, teamMemberId: actualTeamMemberId });
      res.status(201).json(conv);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/chat/conversations/:id/messages", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const conv = await storage.getChatConversation(Number(req.params.id));
      if (!conv) return res.status(404).json({ message: "Conversation not found" });
      if (conv.partnerId !== userId && conv.teamMemberId !== userId) {
        const user = await storage.getUser(userId);
        if (user?.role !== "admin") return res.status(403).json({ message: "Not authorized" });
      }

      const limit = req.query.limit ? Number(req.query.limit) : 100;
      const beforeId = req.query.beforeId ? Number(req.query.beforeId) : undefined;
      const messages = await storage.getChatMessages(conv.id, limit, beforeId);

      await storage.markMessagesRead(conv.id, userId);

      const readUser = await storage.getUser(userId);
      if (!readUser?.hideReadReceipts) {
        const recipientId = conv.partnerId === userId ? conv.teamMemberId : conv.partnerId;
        broadcastMessageRead(recipientId, {
          conversationId: conv.id,
          readBy: userId,
          readAt: new Date().toISOString(),
        });
      }

      res.json(messages);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/chat/conversations/:id/messages", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const conv = await storage.getChatConversation(Number(req.params.id));
      if (!conv) return res.status(404).json({ message: "Conversation not found" });
      if (conv.partnerId !== userId && conv.teamMemberId !== userId) {
        const user = await storage.getUser(userId);
        if (user?.role !== "admin") return res.status(403).json({ message: "Not authorized" });
      }

      const { content } = req.body;
      if (!content || !content.trim()) return res.status(400).json({ message: "Message content is required" });

      const msg = await storage.createChatMessage({
        conversationId: conv.id,
        senderId: userId,
        content: content.trim(),
      });

      const sender = await storage.getUser(userId);
      const recipientId = conv.partnerId === userId ? conv.teamMemberId : conv.partnerId;
      broadcastNewMessage(recipientId, {
        conversationId: conv.id,
        messageId: msg.id,
        senderId: userId,
        senderName: sender?.name || "Unknown",
        content: content.trim(),
      });

      const recipient = await storage.getUser(recipientId);
      if (recipient) {
        const notif = await storage.createNotification({
          userId: recipientId,
          type: "chat_message",
          title: `New message from ${sender?.name || "Unknown"}`,
          message: content.trim().substring(0, 100),
          link: "/chat",
        });
        broadcastNotification(recipientId, {
          id: notif.id,
          type: notif.type,
          title: notif.title,
          message: notif.message,
          link: notif.link || undefined,
        });
        const unreadCount = await storage.getUnreadNotificationCount(recipientId);
        broadcastUnreadCount(recipientId, unreadCount);
      }

      res.status(201).json(msg);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/chat/unread", requireAuth, async (req: Request, res: Response) => {
    try {
      const counts = await storage.getUnreadCounts(req.session.userId!);
      const total = counts.reduce((sum, c) => sum + c.count, 0);
      res.json({ total, conversations: counts });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ==================== SSE Events ====================

  app.get("/api/events", requireAuth, (req: Request, res: Response) => {
    const userId = req.session.userId!;
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    res.write(":\n\n");

    addSSEClient(userId, res);

    const heartbeat = setInterval(() => {
      try { res.write(":\n\n"); } catch { clearInterval(heartbeat); }
    }, 30000);

    res.on("close", () => clearInterval(heartbeat));
  });

  // ==================== Typing Indicator ====================

  app.post("/api/chat/conversations/:id/typing", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const conv = await storage.getChatConversation(Number(req.params.id));
      if (!conv) return res.status(404).json({ message: "Conversation not found" });

      const sender = await storage.getUser(userId);
      if (conv.partnerId === userId) {
        broadcastTyping(conv.id, userId, sender?.name || "Unknown", conv.teamMemberId);
      } else if (conv.teamMemberId === userId) {
        broadcastTyping(conv.id, userId, sender?.name || "Unknown", conv.partnerId);
      } else {
        broadcastTyping(conv.id, userId, sender?.name || "Unknown", conv.partnerId);
        broadcastTyping(conv.id, userId, sender?.name || "Unknown", conv.teamMemberId);
      }
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ==================== Read Receipts ====================

  app.post("/api/chat/conversations/:id/read", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      const conv = await storage.getChatConversation(Number(req.params.id));
      if (!conv) return res.status(404).json({ message: "Conversation not found" });

      await storage.markMessagesRead(conv.id, userId);

      if (!user?.hideReadReceipts) {
        const recipientId = conv.partnerId === userId ? conv.teamMemberId : conv.partnerId;
        broadcastMessageRead(recipientId, {
          conversationId: conv.id,
          readBy: userId,
          readAt: new Date().toISOString(),
        });
      }

      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ==================== Read Receipt Toggle ====================

  app.patch("/api/user/read-receipts", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const { hideReadReceipts } = req.body;
      if (typeof hideReadReceipts !== "boolean") return res.status(400).json({ message: "hideReadReceipts must be a boolean" });

      const { db: database } = await import("./db");
      const { users } = await import("@shared/schema");
      const { eq: eqOp } = await import("drizzle-orm");
      await database.update(users).set({ hideReadReceipts }).where(eqOp(users.id, userId));

      res.json({ ok: true, hideReadReceipts });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/user/read-receipts", requireAuth, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      res.json({ hideReadReceipts: user?.hideReadReceipts || false });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ==================== Notifications ====================

  app.get("/api/notifications", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const limit = req.query.limit ? Number(req.query.limit) : 50;
      const notifs = await storage.getNotifications(userId, limit);
      const unreadCount = await storage.getUnreadNotificationCount(userId);
      res.json({ notifications: notifs, unreadCount });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/notifications/:id/read", requireAuth, async (req: Request, res: Response) => {
    try {
      await storage.markNotificationRead(Number(req.params.id), req.session.userId!);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/notifications/read-all", requireAuth, async (req: Request, res: Response) => {
    try {
      await storage.markAllNotificationsRead(req.session.userId!);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ==================== Admin: Password Management ====================

  app.get("/api/admin/credentials", requireVirtualAccess("ADMIN", "manage_team", "EDIT"), async (req: Request, res: Response) => {
    try {
      const allUsers = await storage.getAllUsers();
      const credentials = allUsers.map(u => ({
        id: u.id,
        username: u.username,
        name: u.name,
        role: u.role,
        createdAt: u.createdAt,
        firedAt: u.firedAt,
      }));
      res.json(credentials);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/admin/users/:id/reset-password", requireVirtualAccess("ADMIN", "manage_team", "EDIT"),
    body("newPassword").isLength({ min: 6 }).withMessage("Password must be at least 6 characters"),
    async (req: Request, res: Response) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ message: errors.array()[0].msg });
      }
      const userId = Number(req.params.id);
      const { newPassword } = req.body;
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });

      const hashedPassword = await bcrypt.hash(newPassword, 10);
      const { db: database } = await import("./db");
      const { users } = await import("@shared/schema");
      const { eq: eqOp } = await import("drizzle-orm");
      await database.update(users).set({ password: hashedPassword }).where(eqOp(users.id, userId));

      res.json({ ok: true, message: `Password reset for ${user.username}` });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/tasks/assignable-users", async (req, res) => {
    if (!req.session?.userId) return res.status(401).json({ message: "Not authenticated" });
    const user = await storage.getUser(req.session.userId);
    if (!user || user.role !== "admin") return res.status(403).json({ message: "Admin only" });

    const allUsers = await storage.getAllUsers();
    const nigerianMembers = await storage.getNigerianTeamMembers();
    const nigerianUserIds = new Set(nigerianMembers.filter(m => m.userId).map(m => m.userId!));

    const result = allUsers
      .filter(u => !u.firedAt && u.role !== "partner")
      .map(u => ({
        id: u.id,
        name: u.name,
        username: u.username,
        role: u.role,
        teamType: nigerianUserIds.has(u.id) ? "nigerian" : "us",
      }));

    res.json(result);
  });

  app.post("/api/tasks", async (req, res) => {
    if (!req.session?.userId) return res.status(401).json({ message: "Not authenticated" });
    const creator = await storage.getUser(req.session.userId);
    if (!creator || creator.role !== "admin") return res.status(403).json({ message: "Admin only" });

    const { title, description, assignedToId, teamType, priority, dueDate, watcherIds } = req.body;
    if (!title || !assignedToId) return res.status(400).json({ message: "Title and assignee required" });

    const task = await storage.createTask({
      title,
      description: description || null,
      createdById: req.session.userId,
      assignedToId,
      teamType: teamType || "us",
      priority: priority || "medium",
      status: "pending",
      dueDate: dueDate || null,
    });

    if (watcherIds && Array.isArray(watcherIds) && watcherIds.length > 0) {
      await storage.addTaskWatchers(task.id, watcherIds);
    }

    const notification = await storage.createNotification({
      userId: assignedToId,
      type: "task_assigned",
      title: "New Task Assigned",
      message: `${creator.name} assigned you a task: "${title}"`,
      link: "/tasks",
    });
    broadcastNotification(assignedToId, {
      id: notification.id,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      link: notification.link || undefined,
    });

    res.json(task);
  });

  app.get("/api/tasks", async (req, res) => {
    if (!req.session?.userId) return res.status(401).json({ message: "Not authenticated" });
    const user = await storage.getUser(req.session.userId);
    if (!user) return res.status(401).json({ message: "Not authenticated" });

    let taskList;
    if (user.role === "admin") {
      taskList = await storage.getAllTasks();
    } else {
      taskList = await storage.getTasksByAssignee(user.id);
    }

    const allUsers = await storage.getAllUsers();
    const userMap = new Map(allUsers.map(u => [u.id, u.name]));

    const enriched = taskList.map(t => ({
      ...t,
      createdByName: userMap.get(t.createdById) || "Unknown",
      assignedToName: userMap.get(t.assignedToId) || "Unknown",
    }));

    res.json(enriched);
  });

  app.get("/api/tasks/my-pending", async (req, res) => {
    if (!req.session?.userId) return res.status(401).json({ message: "Not authenticated" });
    const pending = await storage.getPendingTasksByAssignee(req.session.userId);

    const allUsers = await storage.getAllUsers();
    const userMap = new Map(allUsers.map(u => [u.id, u.name]));

    const enriched = pending.map(t => ({
      ...t,
      createdByName: userMap.get(t.createdById) || "Unknown",
      assignedToName: userMap.get(t.assignedToId) || "Unknown",
    }));

    res.json(enriched);
  });

  app.get("/api/tasks/:id/watchers", async (req, res) => {
    if (!req.session?.userId) return res.status(401).json({ message: "Not authenticated" });
    const taskId = parseInt(req.params.id);
    const watchers = await storage.getTaskWatchers(taskId);
    res.json(watchers);
  });

  app.post("/api/tasks/:id/watchers", async (req, res) => {
    if (!req.session?.userId) return res.status(401).json({ message: "Not authenticated" });
    const user = await storage.getUser(req.session.userId);
    if (!user || user.role !== "admin") return res.status(403).json({ message: "Admin only" });

    const taskId = parseInt(req.params.id);
    const { userIds } = req.body;
    if (!Array.isArray(userIds)) return res.status(400).json({ message: "userIds array required" });

    await storage.clearTaskWatchers(taskId);
    const watchers = await storage.addTaskWatchers(taskId, userIds);
    res.json(watchers);
  });

  app.patch("/api/tasks/:id", async (req, res) => {
    if (!req.session?.userId) return res.status(401).json({ message: "Not authenticated" });
    const user = await storage.getUser(req.session.userId);
    if (!user) return res.status(401).json({ message: "Not authenticated" });

    const taskId = parseInt(req.params.id);
    const task = await storage.getTaskById(taskId);
    if (!task) return res.status(404).json({ message: "Task not found" });

    const isAdmin = user.role === "admin";
    const isAssignee = task.assignedToId === user.id;
    if (!isAdmin && !isAssignee) return res.status(403).json({ message: "Not authorized" });

    const updateData: any = {};
    if (isAdmin) {
      if (req.body.title !== undefined) updateData.title = req.body.title;
      if (req.body.description !== undefined) updateData.description = req.body.description;
      if (req.body.assignedToId !== undefined) updateData.assignedToId = req.body.assignedToId;
      if (req.body.teamType !== undefined) updateData.teamType = req.body.teamType;
      if (req.body.priority !== undefined) updateData.priority = req.body.priority;
      if (req.body.dueDate !== undefined) updateData.dueDate = req.body.dueDate;
    }

    if (req.body.status !== undefined) {
      updateData.status = req.body.status;
      if (req.body.status === "completed" && task.status !== "completed") {
        updateData.completedAt = new Date();

        const watchers = await storage.getTaskWatchers(taskId);
        const completedByName = user.name;
        for (const watcher of watchers) {
          const n = await storage.createNotification({
            userId: watcher.userId,
            type: "task_completed",
            title: "Task Completed",
            message: `${completedByName} completed the task: "${task.title}"`,
            link: "/tasks",
          });
          broadcastNotification(watcher.userId, {
            id: n.id,
            type: n.type,
            title: n.title,
            message: n.message,
            link: n.link || undefined,
          });
        }

        if (task.createdById !== user.id) {
          const creatorNotif = await storage.createNotification({
            userId: task.createdById,
            type: "task_completed",
            title: "Task Completed",
            message: `${completedByName} completed the task: "${task.title}"`,
            link: "/tasks",
          });
          broadcastNotification(task.createdById, {
            id: creatorNotif.id,
            type: creatorNotif.type,
            title: creatorNotif.title,
            message: creatorNotif.message,
            link: creatorNotif.link || undefined,
          });
        }
      }
    }

    const updated = await storage.updateTask(taskId, updateData);
    res.json(updated);
  });

  app.delete("/api/tasks/:id", async (req, res) => {
    if (!req.session?.userId) return res.status(401).json({ message: "Not authenticated" });
    const user = await storage.getUser(req.session.userId);
    if (!user || user.role !== "admin") return res.status(403).json({ message: "Admin only" });

    const taskId = parseInt(req.params.id);
    await storage.deleteTask(taskId);
    res.json({ success: true });
  });

  app.get("/api/ringcentral/debug/auth", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user || user.role !== "admin") {
        return res.status(403).json({ message: "Admin only" });
      }
      const proto = req.get("x-forwarded-proto") || req.protocol;
      const host = req.get("host") || "";
      const origin = `${proto}://${host}`;
      const configuredRedirectUri = `${origin}/api/ringcentral/callback`;

      const [token] = await db
        .select()
        .from(ringcentralTokens)
        .where(eq(ringcentralTokens.userId, req.session.userId!));

      res.json({
        configuredRedirectUri,
        appServer: process.env.RINGCENTRAL_SERVER_URL || "https://platform.ringcentral.com",
        clientIdConfigured: !!process.env.RINGCENTRAL_CLIENT_ID,
        clientSecretConfigured: !!process.env.RINGCENTRAL_CLIENT_SECRET,
        tokenExists: !!token,
        tokenExpiry: token?.expiresAt?.toISOString() || null,
        tokenExpired: token ? token.expiresAt.getTime() < Date.now() : null,
        lastRefreshedAt: token?.lastRefreshedAt?.toISOString() || null,
        needsReauth: token?.needsReauth || false,
        rcUserId: token?.rcUserId || null,
        rcExtensionId: token?.rcExtensionId || null,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/widget-token", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const accessToken = await rcModule.getValidToken(req.session.userId!);
      const [token] = await db
        .select({
          expiresAt: ringcentralTokens.expiresAt,
          rcUserId: ringcentralTokens.rcUserId,
          refreshToken: ringcentralTokens.refreshToken,
        })
        .from(ringcentralTokens)
        .where(eq(ringcentralTokens.userId, req.session.userId!));
      const expiresIn = token ? Math.max(0, Math.floor((token.expiresAt.getTime() - Date.now()) / 1000)) : 0;
      res.json({
        accessToken,
        refreshToken: token?.refreshToken || "",
        expiresIn,
        refreshTokenExpiresIn: 604800,
        appServer: process.env.RINGCENTRAL_SERVER_URL || "https://platform.ringcentral.com",
        clientId: process.env.RINGCENTRAL_CLIENT_ID || "",
        ownerId: token?.rcUserId || "",
      });
    } catch (err: any) {
      res.status(401).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/debug/audio", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user || user.role !== "admin") {
        return res.status(403).json({ message: "Admin only" });
      }
      let serviceFeatures: any[] = [];
      try {
        const extData = await rcModule.makeApiCall(req.session.userId!, "GET", "/account/~/extension/~");
        serviceFeatures = extData?.serviceFeatures || [];
      } catch {}
      const voipCalling = serviceFeatures.find((f: any) => f.featureName === "VoipCalling");
      const webPhone = serviceFeatures.find((f: any) => f.featureName === "WebPhone");

      const [token] = await db
        .select()
        .from(ringcentralTokens)
        .where(eq(ringcentralTokens.userId, req.session.userId!));

      res.json({
        voipCallingEnabled: voipCalling?.enabled || false,
        webPhoneEnabled: webPhone?.enabled || false,
        tokenValid: !!token && !token.needsReauth && token.expiresAt.getTime() > Date.now(),
        tokenExpiry: token?.expiresAt?.toISOString() || null,
        widgetTokenEndpoint: "/api/ringcentral/widget-token",
        callMode: "widget-primary-ringout-fallback",
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/debug/full-diagnostic", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user || user.role !== "admin") {
        return res.status(403).json({ message: "Admin only" });
      }

      const diagnostic: any = {
        timestamp: new Date().toISOString(),
        extension: null,
        phoneNumbers: [],
        sipProvision: null,
        ringOutEligibility: {},
        webRtcEligibility: {},
        verdicts: [],
      };

      try {
        const extData = await rcModule.makeApiCall(req.session.userId!, "GET", "/account/~/extension/~");
        const relevantFeatures = ["RingOut", "WebPhone", "VoipCalling", "OutboundCalls", "InternationalCalling", "Intercom", "SMS", "Fax"];
        const features: Record<string, boolean> = {};
        if (extData?.serviceFeatures) {
          for (const f of extData.serviceFeatures) {
            if (relevantFeatures.includes(f.featureName)) {
              features[f.featureName] = f.enabled;
            }
          }
        }
        diagnostic.extension = {
          id: extData?.id,
          extensionNumber: extData?.extensionNumber,
          name: extData?.name,
          type: extData?.type,
          status: extData?.status,
          serviceFeatures: features,
        };

        if (!features.RingOut) {
          diagnostic.verdicts.push("CRITICAL: RingOut feature is DISABLED for this extension. RingOut calls will always fail regardless of which number is used.");
        }
        if (!features.WebPhone) {
          diagnostic.verdicts.push("CRITICAL: WebPhone feature is DISABLED for this extension. Browser calling (WebRTC) will not work.");
        }
        if (!features.VoipCalling) {
          diagnostic.verdicts.push("CRITICAL: VoipCalling feature is DISABLED. No voice calls can be made from this extension.");
        }
        if (!features.OutboundCalls) {
          diagnostic.verdicts.push("CRITICAL: OutboundCalls feature is DISABLED. This extension cannot make outbound calls.");
        }
      } catch (err: any) {
        diagnostic.extension = { error: err.message };
      }

      try {
        const pnData = await rcModule.makeApiCall(req.session.userId!, "GET", "/account/~/extension/~/phone-number");
        if (pnData?.records) {
          for (const n of pnData.records) {
            const num: any = {
              phoneNumber: n.phoneNumber,
              usageType: n.usageType,
              type: n.type,
              features: n.features || [],
              paymentType: n.paymentType,
              extension: n.extension?.extensionNumber || null,
            };

            const isDirectNumber = n.usageType === "DirectNumber";
            const isMainCompany = n.usageType === "MainCompanyNumber" || n.usageType === "CompanyNumber";
            const isCallQueue = n.usageType === "CallQueueNumber" || n.usageType === "ForwardedCompanyNumber";

            num.analysis = {
              isDirectNumber,
              isMainCompany,
              isCallQueue,
              ringOutEligible: isDirectNumber && !isMainCompany && !isCallQueue,
              callerIdEligible: n.features?.includes("CallerId") || false,
              smsEligible: n.features?.includes("SmsSender") || false,
              warning: isMainCompany
                ? "Main/Company numbers typically route to IVR/auto-receptionist. Calling this number may result in hold music."
                : isCallQueue
                  ? "Queue numbers route to call queues. Calling this may result in hold music or unexpected routing."
                  : null,
            };

            diagnostic.phoneNumbers.push(num);

            if (!num.analysis.ringOutEligible) {
              diagnostic.ringOutEligibility[n.phoneNumber] = `NOT ELIGIBLE — usageType=${n.usageType}. ${num.analysis.warning || "Number cannot be used as RingOut source."}`;
            } else {
              diagnostic.ringOutEligibility[n.phoneNumber] = "ELIGIBLE — Direct number assigned to this extension.";
            }
          }
        }
      } catch (err: any) {
        diagnostic.phoneNumbers = [{ error: err.message }];
      }

      try {
        const sipData = await rcModule.makeApiCall(req.session.userId!, "POST", "/client-info/sip-provision", {
          sipInfo: [{ transport: "WSS" }],
        });
        diagnostic.sipProvision = {
          status: "SUCCESS",
          transport: sipData?.sipInfo?.[0]?.transport,
          domain: sipData?.sipInfo?.[0]?.domain,
          outboundProxy: sipData?.sipInfo?.[0]?.outboundProxy,
          authorizationId: sipData?.sipInfo?.[0]?.authorizationId ? "(present)" : "(missing)",
        };
      } catch (err: any) {
        diagnostic.sipProvision = { status: "FAILED", error: err.message };
        diagnostic.verdicts.push("CRITICAL: SIP provisioning failed. WebRTC/Browser calling cannot register. Error: " + err.message);
      }

      const hasAnyRingOutNumber = diagnostic.phoneNumbers.some((n: any) => n.analysis?.ringOutEligible);
      if (!hasAnyRingOutNumber) {
        diagnostic.verdicts.push("VERDICT: NO numbers on this extension support RingOut. RingOut calling is completely unavailable. Browser Call (WebRTC) is the only calling method.");
      }

      if (diagnostic.extension?.serviceFeatures?.WebPhone && diagnostic.sipProvision?.status === "SUCCESS") {
        diagnostic.verdicts.push("VERDICT: WebRTC/Browser Call should work. WebPhone feature is enabled and SIP provisioning succeeded.");
      }

      diagnostic.recommendations = [
        "Use Browser Call (WebRTC) as the primary and only calling method.",
        "Do NOT call Main Company Numbers or Queue numbers — they route to IVR/auto-receptionist and will play hold music.",
        "Only dial external phone numbers (customer numbers) to avoid hold music.",
        "Ensure microphone permissions are granted in the browser before placing calls.",
        "If RingOut is needed, contact RingCentral support to enable RingOut capability on the Direct Number.",
      ];

      res.json(diagnostic);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/auth-url", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const origin = req.query.origin as string;
      if (!origin) return res.status(400).json({ message: "Missing origin parameter" });
      const proto = req.get("x-forwarded-proto") || req.protocol;
      const expectedHost = req.get("host") || "";
      const expectedOrigin = `${proto}://${expectedHost}`;
      try {
        const parsedOrigin = new URL(origin);
        const parsedExpected = new URL(expectedOrigin);
        if (parsedOrigin.hostname !== parsedExpected.hostname) {
          return res.status(400).json({ message: "Origin mismatch" });
        }
      } catch {
        return res.status(400).json({ message: "Invalid origin" });
      }
      const redirectUri = `${origin}/api/ringcentral/callback`;
      const url = rcModule.getAuthUrl(req.session.userId!, redirectUri, origin);
      res.json({ url });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/callback", async (req: Request, res: Response) => {
    try {
      const { code, state } = req.query;
      if (!code || !state) {
        res.setHeader("Content-Type", "text/html");
        return res.send(`<!DOCTYPE html><html><body style="background:#111;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div style="text-align:center"><h2 style="color:#e53e3e">Connection Failed</h2><p>Missing authorization parameters.</p><button onclick="window.close()" style="margin-top:16px;padding:8px 24px;background:#e53e3e;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:14px">Close</button></div></body></html>`);
      }
      const parsed = JSON.parse(String(state));
      const origin = parsed.origin;
      if (!origin) {
        throw new Error("Missing origin in OAuth state — please try connecting again.");
      }
      const redirectUri = `${origin}/api/ringcentral/callback`;
      await rcModule.handleCallback(String(code), String(state), redirectUri);
      if (parsed.userId) {
        broadcastRcStatusChange(parsed.userId, { connected: true });
      }
      res.setHeader("Content-Type", "text/html");
      res.send(`<!DOCTYPE html><html><body style="background:#111;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div style="text-align:center"><h2 style="color:#22c55e">Connected!</h2><p>RingCentral connected successfully. This window will close automatically.</p></div><script>try{window.opener.postMessage({type:'rc-auth-success'},window.location.origin)}catch(e){}setTimeout(function(){window.close()},1500)</script></body></html>`);
    } catch (err: any) {
      res.setHeader("Content-Type", "text/html");
      res.send(`<!DOCTYPE html><html><body style="background:#111;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div style="text-align:center"><h2 style="color:#e53e3e">Connection Failed</h2><p>${err.message.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p><button onclick="window.close()" style="margin-top:16px;padding:8px 24px;background:#e53e3e;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:14px">Close</button></div></body></html>`);
    }
  });

  app.get("/api/ringcentral/status", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const status = await rcModule.getRcConnectionStatus(req.session.userId!);
      res.json(status);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/ringcentral/disconnect", requireRcAccess, async (req: Request, res: Response) => {
    try {
      await rcModule.disconnectRc(req.session.userId!);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/phone-numbers", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const numbers = await rcModule.getPhoneNumbers(req.session.userId!);
      res.json(numbers);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/ringcentral/call", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const { fromNumber, toNumber, callerId } = req.body;
      if (!fromNumber || !toNumber) {
        return res.status(400).json({ message: "fromNumber and toNumber are required" });
      }

      try {
        const pnData = await rcModule.makeApiCall(req.session.userId!, "GET", "/account/~/extension/~/phone-number");
        if (pnData?.records) {
          const fromDigits = fromNumber.replace(/\D/g, '');
          const fromNum = pnData.records.find((n: any) => {
            const pnDigits = (n.phoneNumber || '').replace(/\D/g, '');
            return pnDigits === fromDigits || pnDigits === `1${fromDigits}` || fromDigits === `1${pnDigits}`;
          });
          if (fromNum) {
            const unsupportedTypes = ["MainCompanyNumber", "CompanyNumber", "CallQueueNumber", "ForwardedCompanyNumber"];
            if (unsupportedTypes.includes(fromNum.usageType)) {
              return res.status(400).json({
                message: `RingOut is not supported for ${fromNumber} (type: ${fromNum.usageType}). This number is tied to an IVR, queue, or company auto-receptionist. Please use Browser Call instead.`,
                ringOutUnsupported: true,
              });
            }
          }
        }
      } catch {}

      const result = await rcModule.makeCall(req.session.userId!, fromNumber, toNumber, callerId || undefined);
      res.json(result);
    } catch (err: any) {
      const msg = err.message || "";
      if (msg.includes("RingOutFromThisNumberIsNotSupported") || msg.includes("CMN-408")) {
        return res.status(400).json({
          message: `This number (${fromNumber}) does not support RingOut on your RingCentral account. Please use Browser Call instead.`,
          ringOutUnsupported: true,
        });
      }
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/ring-out/:sessionId/status", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const result = await rcModule.getRingOutStatus(req.session.userId!, req.params.sessionId);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/ringcentral/ring-out/:sessionId", requireRcAccess, async (req: Request, res: Response) => {
    try {
      await rcModule.cancelRingOut(req.session.userId!, req.params.sessionId);
      res.json({ status: "cancelled" });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/active-call", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const callState = rcModule.getActiveCall(req.session.userId!);
      res.json(callState || null);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/ringcentral/call-control/:sessionId/hold", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const activeCall = rcModule.getActiveCall(req.session.userId!);
      if (!activeCall || activeCall.telephonySessionId !== req.params.sessionId) {
        return res.status(404).json({ message: "No active call found for this session" });
      }
      await rcModule.holdCall(req.session.userId!, req.params.sessionId, activeCall.partyId);
      res.json({ status: "hold" });
    } catch (err: any) {
      const { message, statusCode } = rcModule.parseRcError(err);
      res.status(statusCode).json({ message });
    }
  });

  app.post("/api/ringcentral/call-control/:sessionId/unhold", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const activeCall = rcModule.getActiveCall(req.session.userId!);
      if (!activeCall || activeCall.telephonySessionId !== req.params.sessionId) {
        return res.status(404).json({ message: "No active call found for this session" });
      }
      await rcModule.unholdCall(req.session.userId!, req.params.sessionId, activeCall.partyId);
      res.json({ status: "unhold" });
    } catch (err: any) {
      const { message, statusCode } = rcModule.parseRcError(err);
      res.status(statusCode).json({ message });
    }
  });

  app.post("/api/ringcentral/call-control/:sessionId/mute", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const activeCall = rcModule.getActiveCall(req.session.userId!);
      if (!activeCall || activeCall.telephonySessionId !== req.params.sessionId) {
        return res.status(404).json({ message: "No active call found for this session" });
      }
      await rcModule.muteCall(req.session.userId!, req.params.sessionId, activeCall.partyId, true);
      res.json({ status: "muted" });
    } catch (err: any) {
      const { message, statusCode } = rcModule.parseRcError(err);
      res.status(statusCode).json({ message });
    }
  });

  app.post("/api/ringcentral/call-control/:sessionId/unmute", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const activeCall = rcModule.getActiveCall(req.session.userId!);
      if (!activeCall || activeCall.telephonySessionId !== req.params.sessionId) {
        return res.status(404).json({ message: "No active call found for this session" });
      }
      await rcModule.muteCall(req.session.userId!, req.params.sessionId, activeCall.partyId, false);
      res.json({ status: "unmuted" });
    } catch (err: any) {
      const { message, statusCode } = rcModule.parseRcError(err);
      res.status(statusCode).json({ message });
    }
  });

  app.post("/api/ringcentral/call-control/:sessionId/hangup", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const activeCall = rcModule.getActiveCall(req.session.userId!);
      if (!activeCall || activeCall.telephonySessionId !== req.params.sessionId) {
        return res.status(404).json({ message: "No active call found for this session" });
      }
      await rcModule.hangupCall(req.session.userId!, req.params.sessionId, activeCall.partyId);
      rcModule.clearActiveCall(req.session.userId!);
      res.json({ status: "hungup" });
    } catch (err: any) {
      const { message, statusCode } = rcModule.parseRcError(err);
      res.status(statusCode).json({ message });
    }
  });

  app.get("/api/ringcentral/session/:sessionId", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const sessionInfo = await rcModule.getActiveSessionInfo(req.session.userId!, req.params.sessionId);
      if (!sessionInfo) {
        return res.status(404).json({ message: "Session not found" });
      }
      res.json(sessionInfo);
    } catch (err: any) {
      const { message, statusCode } = rcModule.parseRcError(err);
      res.status(statusCode).json({ message });
    }
  });

  app.get("/api/ringcentral/active-calls", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const calls = await rcModule.getActiveCalls(req.session.userId!);
      res.json(calls);
    } catch (err: any) {
      const { message, statusCode } = rcModule.parseRcError(err);
      res.status(statusCode).json({ message });
    }
  });

  app.post("/api/ringcentral/call-control/:sessionId/recover", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const activeCall = rcModule.getActiveCall(req.session.userId!);
      if (!activeCall || activeCall.telephonySessionId !== req.params.sessionId) {
        return res.status(404).json({ action: "none", success: false, message: "No active call found for this session" });
      }
      const result = await rcModule.recoverStuckCall(req.session.userId!);
      res.json(result);
    } catch (err: any) {
      const { message, statusCode } = rcModule.parseRcError(err);
      res.status(statusCode).json({ message });
    }
  });

  app.post("/api/ringcentral/call-control/:sessionId/start-recording", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const activeCall = rcModule.getActiveCall(req.session.userId!);
      if (!activeCall || activeCall.telephonySessionId !== req.params.sessionId) {
        return res.status(404).json({ message: "No active call found for this session" });
      }
      const result = await rcModule.startRecording(req.session.userId!, req.params.sessionId, activeCall.partyId);
      if (!result) {
        return res.status(500).json({ message: "Failed to start recording — check account permissions" });
      }
      rcModule.updateActiveCall(req.session.userId!, { ...activeCall, recordingActive: true });
      res.json({ status: "recording", recordingId: result.id });
    } catch (err: any) {
      const { message, statusCode } = rcModule.parseRcError(err);
      res.status(statusCode).json({ message });
    }
  });

  app.post("/api/ringcentral/call-control/:sessionId/pause-recording", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const activeCall = rcModule.getActiveCall(req.session.userId!);
      if (!activeCall || activeCall.telephonySessionId !== req.params.sessionId) {
        return res.status(404).json({ message: "No active call found for this session" });
      }
      const { recordingId } = req.body;
      if (!recordingId) return res.status(400).json({ message: "recordingId required" });
      await rcModule.pauseRecording(req.session.userId!, req.params.sessionId, activeCall.partyId, recordingId);
      rcModule.updateActiveCall(req.session.userId!, { ...activeCall, recordingActive: false });
      res.json({ status: "paused" });
    } catch (err: any) {
      const { message, statusCode } = rcModule.parseRcError(err);
      res.status(statusCode).json({ message });
    }
  });

  app.post("/api/ringcentral/call-control/:sessionId/resume-recording", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const activeCall = rcModule.getActiveCall(req.session.userId!);
      if (!activeCall || activeCall.telephonySessionId !== req.params.sessionId) {
        return res.status(404).json({ message: "No active call found for this session" });
      }
      const { recordingId } = req.body;
      if (!recordingId) return res.status(400).json({ message: "recordingId required" });
      await rcModule.resumeRecording(req.session.userId!, req.params.sessionId, activeCall.partyId, recordingId);
      rcModule.updateActiveCall(req.session.userId!, { ...activeCall, recordingActive: true });
      res.json({ status: "recording" });
    } catch (err: any) {
      const { message, statusCode } = rcModule.parseRcError(err);
      res.status(statusCode).json({ message });
    }
  });

  app.post("/api/ringcentral/sms/validate", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const { phoneNumber } = req.body;
      if (!phoneNumber) {
        return res.status(400).json({ valid: false, error: "Phone number is required" });
      }
      const result = rcModule.validateE164(phoneNumber);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ valid: false, error: err.message });
    }
  });

  app.get("/api/ringcentral/sms/capability", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const result = await rcModule.validateSmsCapability(req.session.userId!);
      res.json(result);
    } catch (err: any) {
      const parsed = rcModule.parseRcError(err);
      res.status(parsed.statusCode).json({ capable: false, error: parsed.message });
    }
  });

  app.post("/api/ringcentral/sms", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const { fromNumber, toNumber, text } = req.body;
      if (!fromNumber || !toNumber || !text) {
        return res.status(400).json({ message: "fromNumber, toNumber, and text are required" });
      }
      const result = await rcModule.sendSms(req.session.userId!, fromNumber, toNumber, text);
      res.json(result);
    } catch (err: any) {
      const parsed = rcModule.parseRcError(err);
      res.status(parsed.statusCode).json({ message: parsed.message });
    }
  });

  app.post("/api/ringcentral/sms/bulk", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const { fromNumber, recipients, text } = req.body;
      if (!fromNumber || !text) {
        return res.status(400).json({ message: "fromNumber and text are required" });
      }
      if (!Array.isArray(recipients) || recipients.length === 0) {
        return res.status(400).json({ message: "recipients must be a non-empty array of phone numbers" });
      }
      if (recipients.length > 100) {
        return res.status(400).json({ message: "Maximum 100 recipients per bulk send" });
      }
      const results: { toNumber: string; success: boolean; error?: string }[] = [];
      let sent = 0;
      let failed = 0;
      for (let i = 0; i < recipients.length; i++) {
        const toNumber = recipients[i]?.trim();
        if (!toNumber) {
          results.push({ toNumber: "(empty)", success: false, error: "Empty phone number" });
          failed++;
          continue;
        }
        try {
          await rcModule.sendSms(req.session.userId!, fromNumber, toNumber, text);
          results.push({ toNumber, success: true });
          sent++;
        } catch (err: any) {
          const parsed = rcModule.parseRcError(err);
          results.push({ toNumber, success: false, error: parsed.message });
          failed++;
        }
        if (i < recipients.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 1200));
        }
      }
      res.json({ total: recipients.length, sent, failed, results });
    } catch (err: any) {
      const parsed = rcModule.parseRcError(err);
      res.status(parsed.statusCode).json({ message: parsed.message });
    }
  });

  app.get("/api/ringcentral/call-logs", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const logs = await storage.getRcCallLogs(req.session.userId!);
      res.json(logs);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/all-call-logs", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const isAdmin = user.role === "admin";
      const isLeader = user.isAppointmentSetterLeader;
      if (!isAdmin && !isLeader) {
        return res.status(403).json({ message: "Only admins and appointment setter leaders can view all call logs" });
      }
      const logs = await storage.getAllRcCallLogs();
      const allUsers = await storage.getAllUsers();
      const userMap = new Map(allUsers.map(u => [u.id, u.name || u.username]));
      const enriched = logs.map(log => ({
        ...log,
        userName: userMap.get(log.userId) || "Unknown",
      }));
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/ringcentral/sync-calls", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const daysBack = req.body?.daysBack ? Number(req.body.daysBack) : 7;
      const synced = await rcModule.syncCallLogs(req.session.userId!, daysBack);
      res.json({ synced });
    } catch (err: any) {
      const parsed = rcModule.parseRcError(err);
      res.status(parsed.statusCode).json({ message: parsed.message });
    }
  });

  // ==================== CALL DISPOSITION ROUTES ====================

  app.post("/api/ringcentral/dispositions", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const { insertCallDispositionSchema, insertSalesBookingSchema } = await import("@shared/schema");
      const parsed = insertCallDispositionSchema.safeParse({ ...req.body, userId });
      if (!parsed.success) return res.status(400).json({ message: "Invalid data", errors: parsed.error.flatten() });

      if (parsed.data.email && !parsed.data.emailAddress) {
        return res.status(400).json({ message: "Email address is required when EMAIL is checked" });
      }
      if (parsed.data.dmName && !parsed.data.dmNameValue) {
        return res.status(400).json({ message: "DM Name value is required when DM NAME is checked" });
      }
      if (parsed.data.callback && !parsed.data.callbackDate) {
        return res.status(400).json({ message: "Callback date/time is required when CALL BACK is checked" });
      }

      const existing = await storage.getCallDisposition(parsed.data.callLogId);
      if (existing) return res.status(409).json({ message: "Disposition already exists for this call" });

      const disposition = await storage.createCallDisposition(parsed.data);

      if (parsed.data.booking && req.body.bookingData) {
        const bd = req.body.bookingData;
        const dispBooking = await storage.createDispositionBooking({
          dispositionId: disposition.id,
          callLogId: parsed.data.callLogId,
          userId,
          facilityName: bd.facilityName || "Unknown",
          facilityPhone: bd.facilityPhone || null,
          contactName: bd.contactName || null,
          walkthroughDate: bd.walkthroughDate || null,
          walkthroughTime: bd.walkthroughTime || null,
          notes: bd.notes || null,
        });

        const callLog = await storage.getRcCallLog(parsed.data.callLogId);
        const user = await storage.getUser(userId);
        const salesBookingData = {
          createdById: userId,
          appSetterName: user?.name || user?.username || "Unknown",
          facilityName: bd.facilityName || "Unknown",
          facilityAddress: "",
          facilityPhone: bd.facilityPhone || "",
          facilityEmail: "",
          walkthroughDate: bd.walkthroughDate || new Date().toISOString().split("T")[0],
          walkthroughTime: bd.walkthroughTime || "",
          walkthroughTimezone: "America/New_York",
          pocName: bd.contactName || callLog?.contactName || "",
          pocPosition: "",
          reasonForBooking: "Booked via call disposition",
          notes: bd.notes || "",
          status: "scheduled",
        };
        const salesBookingParsed = insertSalesBookingSchema.safeParse(salesBookingData);
        if (salesBookingParsed.success) {
          const salesBooking = await storage.createSalesBooking(salesBookingParsed.data);
          await storage.updateCallDisposition(disposition.id, {});
          await db.update(dispositionBookings).set({ salesBookingId: salesBooking.id }).where(eq(dispositionBookings.id, dispBooking.id));
        }
      }

      res.status(201).json(disposition);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/dispositions", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const isAdmin = user.role === "admin";
      const isLeader = user.isAppointmentSetterLeader;
      if (isAdmin || isLeader) {
        const dispositions = await storage.getAllCallDispositions();
        const allUsers = await storage.getAllUsers();
        const userMap = new Map(allUsers.map(u => [u.id, u.name || u.username]));
        return res.json(dispositions.map(d => ({ ...d, userName: userMap.get(d.userId) || "Unknown" })));
      }
      const dispositions = await storage.getCallDispositionsByUser(userId);
      res.json(dispositions.map(d => ({ ...d, userName: user.name || user.username })));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/dispositions/:callLogId", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const callLogId = parseInt(req.params.callLogId);
      if (isNaN(callLogId)) return res.status(400).json({ message: "Invalid call log ID" });
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const disposition = await storage.getCallDisposition(callLogId);
      if (!disposition) return res.json(null);
      const isAdmin = user.role === "admin";
      const isLeader = user.isAppointmentSetterLeader;
      if (!isAdmin && !isLeader && disposition.userId !== userId) {
        return res.status(403).json({ message: "No access to this disposition" });
      }
      res.json(disposition);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/callbacks/pending", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const isAdmin = user.role === "admin";
      const isLeader = user.isAppointmentSetterLeader;
      const callbacks = isAdmin || isLeader
        ? await storage.getPendingCallbacks()
        : await storage.getPendingCallbacks(userId);
      const callLogIds = callbacks.map(c => c.callLogId);
      const callLogs = await Promise.all(callLogIds.map(id => storage.getRcCallLog(id)));
      const callLogMap = new Map(callLogs.filter(Boolean).map(cl => [cl!.id, cl!]));
      const allUsers = await storage.getAllUsers();
      const userMap = new Map(allUsers.map(u => [u.id, u.name || u.username]));
      const enriched = callbacks.map(cb => ({
        ...cb,
        callLog: callLogMap.get(cb.callLogId) || null,
        userName: userMap.get(cb.userId) || "Unknown",
      }));
      res.json(enriched);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/ringcentral/callbacks/:dispositionId/complete", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const dispositionId = parseInt(req.params.dispositionId);
      if (isNaN(dispositionId)) return res.status(400).json({ message: "Invalid disposition ID" });
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const allDisps = await storage.getAllCallDispositions();
      const disp = allDisps.find(d => d.id === dispositionId);
      if (!disp) return res.status(404).json({ message: "Callback not found" });
      const isAdmin = user.role === "admin";
      const isLeader = user.isAppointmentSetterLeader;
      if (!isAdmin && !isLeader && disp.userId !== userId) {
        return res.status(403).json({ message: "You can only complete your own callbacks" });
      }
      const updated = await storage.markCallbackCompleted(dispositionId);
      if (!updated) return res.status(404).json({ message: "Callback not found" });
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/undisposed", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const undisposed = await storage.getUndisposedCallLogs(userId);
      res.json(undisposed);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/disposition-bookings", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      const isAdmin = user.role === "admin";
      const isLeader = user.isAppointmentSetterLeader;
      const bookings = isAdmin || isLeader
        ? await storage.getDispositionBookings()
        : await storage.getDispositionBookings(userId);
      const allUsers = await storage.getAllUsers();
      const userMap = new Map(allUsers.map(u => [u.id, u.name || u.username]));
      res.json(bookings.map(b => ({ ...b, userName: userMap.get(b.userId) || "Unknown" })));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ==================== END DISPOSITION ROUTES ====================

  app.post("/api/ringcentral/sync-sms", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const daysBack = req.body?.daysBack ? Number(req.body.daysBack) : 7;
      const synced = await rcModule.syncSmsMessages(req.session.userId!, daysBack);
      res.json({ synced });
    } catch (err: any) {
      const parsed = rcModule.parseRcError(err);
      res.status(parsed.statusCode).json({ message: parsed.message });
    }
  });

  app.get("/api/ringcentral/sms-logs", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const logs = await storage.getRcSmsLogs(req.session.userId!);
      res.json(logs);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/voicemails", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const vms = await db
        .select()
        .from(ringcentralVoicemails)
        .where(eq(ringcentralVoicemails.userId, req.session.userId!))
        .orderBy(sql`${ringcentralVoicemails.receivedAt} DESC NULLS LAST`);
      res.json(vms);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/ringcentral/sync-voicemails", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const daysBack = req.body?.daysBack ? Number(req.body.daysBack) : 7;
      const synced = await rcModule.syncVoicemails(req.session.userId!, daysBack);
      res.json({ synced });
    } catch (err: any) {
      const parsed = rcModule.parseRcError(err);
      res.status(parsed.statusCode).json({ message: parsed.message });
    }
  });

  app.post("/api/ringcentral/fax", requireRcAccess, upload.single("file"), async (req: Request, res: Response) => {
    try {
      const { toNumber, coverPageText } = req.body;
      if (!toNumber) {
        return res.status(400).json({ message: "toNumber is required" });
      }
      if (!req.file) {
        return res.status(400).json({ message: "File attachment is required" });
      }
      const result = await rcModule.sendFax(
        req.session.userId!,
        toNumber,
        coverPageText || "",
        req.file.buffer,
        req.file.originalname
      );
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/fax-logs", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const logs = await storage.getRcFaxLogs(req.session.userId!);
      res.json(logs);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/ringcentral/sync-fax", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const daysBack = req.body?.daysBack ? Number(req.body.daysBack) : 7;
      const synced = await rcModule.syncFaxLogs(req.session.userId!, daysBack);
      res.json({ synced });
    } catch (err: any) {
      const parsed = rcModule.parseRcError(err);
      res.status(parsed.statusCode).json({ message: parsed.message });
    }
  });

  app.get("/api/ringcentral/call-logs/:id/recording-status", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const callLogId = Number(req.params.id);
      const [callLog] = await db.select().from(ringcentralCallLogs).where(eq(ringcentralCallLogs.id, callLogId));
      if (!callLog) return res.status(404).json({ message: "Call log not found" });
      if (!callLog.rcCallId) return res.json({ hasRecording: false, reason: "No RingCentral call ID" });
      const status = await rcModule.verifyRecordingStatus(callLog.userId, callLog.rcCallId);
      res.json(status);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/permissions", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const result = await rcModule.validateScopes(req.session.userId!);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/health", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const combined = await rcModule.healthCheckCombined();
      res.json(combined);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/health/tokens", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const result = await rcModule.healthCheckTokens();
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/health/media", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const result = await rcModule.healthCheckMedia();
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/health/sms", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const result = await rcModule.healthCheckSms();
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  const webhookSyncTimestamps = new Map<number, number>();
  const WEBHOOK_SYNC_COOLDOWN = 10000;

  app.post("/api/ringcentral/webhook", async (req: Request, res: Response) => {
    const validationToken = req.headers["validation-token"] as string | undefined;
    if (validationToken) {
      console.log(`[RC WEBHOOK] Validation handshake received`);
      res.setHeader("Validation-Token", validationToken);
      return res.status(200).end();
    }

    const body = req.body;
    if (!body || !body.uuid || !body.event) {
      console.warn(`[RC WEBHOOK] Rejected malformed request (missing uuid/event)`);
      return res.status(400).json({ message: "Invalid webhook payload" });
    }

    const ownerId = body.ownerId;
    console.log(`[RC WEBHOOK] Event: ${body.event} uuid=${body.uuid} owner=${ownerId || "?"}`);

    try {
      let targetUserIds: number[] = [];
      if (ownerId) {
        const connectedUserIds = await rcModule.getConnectedUserIds();
        targetUserIds = connectedUserIds;
      } else {
        targetUserIds = await rcModule.getConnectedUserIds();
      }

      if (targetUserIds.length === 0) {
        return res.status(200).json({ status: "ok", message: "No connected users" });
      }

      const eventPath = body.event || "";
      const now = Date.now();

      for (const uid of targetUserIds) {
        const lastSync = webhookSyncTimestamps.get(uid) || 0;
        if (now - lastSync < WEBHOOK_SYNC_COOLDOWN) continue;
        webhookSyncTimestamps.set(uid, now);

        if (eventPath.includes("/telephony/sessions") || eventPath.includes("/call-log")) {
          if (eventPath.includes("/telephony/sessions") && body.body?.telephonySessionId) {
            try {
              const callState = rcModule.processWebhookTelephonyEvent(uid, body);
              if (callState) {
                broadcastCallState(uid, callState);
                console.log(`[RC WEBHOOK] Call state: ${callState.status} session=${callState.telephonySessionId} for user ${uid}`);
              }
            } catch (err: any) {
              console.error(`[RC WEBHOOK] Call state processing error:`, err.message);
            }
          }
          rcModule.syncCallLogs(uid, 1).then((synced) => {
            broadcastRcUpdate(uid, { type: "calls", synced });
          }).catch((err: any) =>
            console.error(`[RC WEBHOOK] Call sync failed for user ${uid}:`, err.message)
          );
        } else if (eventPath.includes("/message-store")) {
          rcModule.syncSmsMessages(uid, 1).then((synced) => {
            broadcastRcUpdate(uid, { type: "sms", synced });
          }).catch((err: any) =>
            console.error(`[RC WEBHOOK] SMS sync failed for user ${uid}:`, err.message)
          );
          rcModule.syncVoicemails(uid, 1).then((synced) => {
            broadcastRcUpdate(uid, { type: "voicemail", synced });
          }).catch((err: any) =>
            console.error(`[RC WEBHOOK] Voicemail sync failed for user ${uid}:`, err.message)
          );
          rcModule.syncFaxLogs(uid, 1).then((synced) => {
            broadcastRcUpdate(uid, { type: "fax", synced });
          }).catch((err: any) =>
            console.error(`[RC WEBHOOK] Fax sync failed for user ${uid}:`, err.message)
          );
        }
      }

      res.status(200).json({ status: "ok" });
    } catch (err: any) {
      console.error(`[RC WEBHOOK] Error processing event:`, err.message);
      res.status(200).json({ status: "error", message: err.message });
    }
  });

  app.get("/api/ringcentral/webhook-status", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const subscriptions = await rcModule.getWebhookSubscriptions(req.session.userId!);
      res.json({ subscriptions });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/ringcentral/webhook-subscribe", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user || user.role !== "admin") {
        return res.status(403).json({ message: "Admin access required" });
      }
      const origin = `${req.protocol}://${req.get("host")}`;
      const webhookUrl = `${origin}/api/ringcentral/webhook`;
      const subscription = await rcModule.createWebhookSubscription(req.session.userId!, webhookUrl);
      res.json(subscription);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/ringcentral/webhook-subscription/:id", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user || user.role !== "admin") {
        return res.status(403).json({ message: "Admin access required" });
      }
      await rcModule.deleteWebhookSubscription(req.session.userId!, req.params.id);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ringcentral/analytics", requireRcAccess, async (req: Request, res: Response) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user || user.role !== "admin") {
        return res.status(403).json({ message: "Admin access required" });
      }

      const fromDate = req.query.from ? new Date(String(req.query.from)) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const toDateStr = req.query.to ? String(req.query.to) : new Date().toISOString().split("T")[0];
      const toDate = new Date(toDateStr + "T23:59:59.999Z");

      const allCallLogs = await storage.getAllRcCallLogs();
      const allSmsLogs = await storage.getAllRcSmsLogs();

      const filteredCalls = allCallLogs.filter(c => {
        const t = c.startTime ? new Date(c.startTime).getTime() : c.createdAt.getTime();
        return t >= fromDate.getTime() && t <= toDate.getTime();
      });

      const filteredSms = allSmsLogs.filter(s => {
        const t = s.sentAt ? new Date(s.sentAt).getTime() : s.createdAt.getTime();
        return t >= fromDate.getTime() && t <= toDate.getTime();
      });

      const dailyVolume: Record<string, { date: string; calls: number; sms: number; totalDuration: number }> = {};
      const resultDist: Record<string, number> = {};
      const hourlyDist: Record<number, number> = {};
      let inbound = 0, outbound = 0, totalDuration = 0;

      for (const call of filteredCalls) {
        const date = (call.startTime ? new Date(call.startTime) : call.createdAt).toISOString().split("T")[0];
        if (!dailyVolume[date]) dailyVolume[date] = { date, calls: 0, sms: 0, totalDuration: 0 };
        dailyVolume[date].calls++;
        dailyVolume[date].totalDuration += call.duration || 0;
        totalDuration += call.duration || 0;

        if (call.direction === "Inbound") inbound++;
        else outbound++;

        const result = call.result || "Unknown";
        resultDist[result] = (resultDist[result] || 0) + 1;

        const hour = (call.startTime ? new Date(call.startTime) : call.createdAt).getHours();
        hourlyDist[hour] = (hourlyDist[hour] || 0) + 1;
      }

      for (const sms of filteredSms) {
        const date = (sms.sentAt ? new Date(sms.sentAt) : sms.createdAt).toISOString().split("T")[0];
        if (!dailyVolume[date]) dailyVolume[date] = { date, calls: 0, sms: 0, totalDuration: 0 };
        dailyVolume[date].sms++;
      }

      const dailyData = Object.values(dailyVolume).sort((a, b) => a.date.localeCompare(b.date));
      const resultData = Object.entries(resultDist).map(([name, value]) => ({ name, value }));
      const hourlyData = Array.from({ length: 24 }, (_, i) => ({ hour: i, calls: hourlyDist[i] || 0 }));

      const totalCalls = filteredCalls.length;
      const avgDuration = totalCalls > 0 ? Math.round(totalDuration / totalCalls) : 0;
      const completedCalls = filteredCalls.filter(c => c.result === "Accepted" || c.result === "Call connected").length;
      const completionRate = totalCalls > 0 ? Math.round((completedCalls / totalCalls) * 100) : 0;

      res.json({
        summary: {
          totalCalls,
          inbound,
          outbound,
          avgDuration,
          completionRate,
          totalSms: filteredSms.length,
          totalDuration,
        },
        dailyVolume: dailyData,
        resultDistribution: resultData,
        hourlyDistribution: hourlyData,
        directionBreakdown: [
          { name: "Inbound", value: inbound },
          { name: "Outbound", value: outbound },
        ],
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.use((err: any, _req: Request, res: Response, next: Function) => {
    if (err && err.name === "MulterError") {
      const messages: Record<string, string> = {
        LIMIT_FILE_SIZE: "File is too large. Maximum size is 50MB.",
        LIMIT_FILE_COUNT: "Too many files uploaded at once.",
        LIMIT_UNEXPECTED_FILE: "Unexpected file field.",
        LIMIT_PART_COUNT: "Too many parts in the upload.",
        LIMIT_FIELD_KEY: "Field name is too long.",
        LIMIT_FIELD_VALUE: "Field value is too long.",
        LIMIT_FIELD_COUNT: "Too many fields.",
      };
      return res.status(400).json({ message: messages[err.code] || `Upload error: ${err.message}` });
    }
    if (err && err.type === "entity.too.large") {
      return res.status(413).json({ message: "Request body is too large." });
    }
    next(err);
  });

  // =================== SETTER IDLE ALERT SYSTEM ===================
  const idleAlertTracker = new Map<number, number>();
  const IDLE_THRESHOLD_MS = 10 * 60 * 1000;
  const IDLE_CHECK_INTERVAL_MS = 2 * 60 * 1000;

  setInterval(async () => {
    try {
      const setterMembers = await storage.getSalesAppointmentMembers();
      const activeSetters = setterMembers.filter(m => !m.terminatedAt);
      const now = Date.now();
      const idleSetters: { userId: number; name: string; idleMinutes: number; lastCallAt: string | null }[] = [];

      for (const setter of activeSetters) {
        if (!setter.userId) continue;
        const nigerianMember = await storage.getNigerianTeamMemberByUserId(setter.userId);
        if (!nigerianMember || nigerianMember.firedAt) continue;

        const calls = await storage.getNigerianFollowUpCalls({ createdById: setter.userId });
        if (calls.length === 0) continue;

        const lastCall = calls[0];
        const lastCallTime = new Date(lastCall.createdAt).getTime();
        const idleMs = now - lastCallTime;

        if (idleMs < IDLE_THRESHOLD_MS) {
          idleAlertTracker.delete(setter.userId);
          continue;
        }

        const lastAlertTime = idleAlertTracker.get(setter.userId) || 0;
        if (now - lastAlertTime < IDLE_THRESHOLD_MS) continue;

        idleAlertTracker.set(setter.userId, now);

        const user = await storage.getUser(setter.userId);
        const setterName = user?.name || `User #${setter.userId}`;
        const idleMinutes = Math.floor(idleMs / 60000);

        await storage.createActivityLog({
          userId: setter.userId,
          userName: setterName,
          action: "IDLE_ALERT",
          category: "NIGERIAN_FOLLOWUP",
          targetType: "setter",
          targetId: String(setter.userId),
          targetName: setterName,
          details: { idleMinutes, lastCallTime: lastCall.createdAt },
          ipAddress: null,
          duration: null,
        });

        idleSetters.push({ userId: setter.userId, name: setterName, idleMinutes, lastCallAt: lastCall.createdAt });
      }

      if (idleSetters.length > 0) {
        const allUsers = await storage.getAllUsers();
        const admins = allUsers.filter(u => u.role === "admin");
        for (const idle of idleSetters) {
          for (const admin of admins) {
            const n = await storage.createNotification({
              userId: admin.id,
              type: "idle_alert",
              title: "Setter Idle Alert",
              message: `${idle.name} has been idle for ${idle.idleMinutes}+ minutes — no follow-up calls logged.`,
              link: "/mirowatch",
            });
            broadcastNotification(admin.id, {
              id: n.id,
              type: n.type,
              title: n.title,
              message: n.message,
              link: n.link || undefined,
            });
          }
          console.log(`[IDLE ALERT] ${idle.name} idle for ${idle.idleMinutes} minutes`);
        }
      }
    } catch (err) {
      console.error("[IDLE ALERT] Check failed:", err);
    }
  }, IDLE_CHECK_INTERVAL_MS);

  console.log("[IDLE ALERT] Setter idle monitoring started (10-min threshold, 2-min checks)");

  // =================== RINGCENTRAL AUTO-SYNC ===================
  const RC_SYNC_INTERVAL_MS = 5 * 60 * 1000;
  let rcWebhookCheckCounter = 0;

  setInterval(async () => {
    const syncStart = Date.now();
    try {
      await rcModule.proactiveTokenRefresh();

      const connectedUserIds = await rcModule.getConnectedUserIds();
      if (connectedUserIds.length === 0) return;

      console.log(`[RC SYNC] Auto-sync cycle starting for ${connectedUserIds.length} user(s)`);

      for (const userId of connectedUserIds) {
        try {
          const synced = await rcModule.syncCallLogs(userId, 7);
          if (synced > 0) {
            console.log(`[RC SYNC] Synced ${synced} calls for user ${userId}`);
          }
        } catch (err: any) {
          console.error(`[RC SYNC] Call sync failed for user ${userId}: ${err.message}`);
        }
        try {
          const smsSynced = await rcModule.syncSmsMessages(userId, 7);
          if (smsSynced > 0) {
            console.log(`[RC SYNC] Synced ${smsSynced} SMS for user ${userId}`);
          }
        } catch (err: any) {
          console.error(`[RC SYNC] SMS sync failed for user ${userId}: ${err.message}`);
        }
        try {
          const vmSynced = await rcModule.syncVoicemails(userId, 7);
          if (vmSynced > 0) {
            console.log(`[RC SYNC] Synced ${vmSynced} voicemails for user ${userId}`);
          }
        } catch (err: any) {
          console.error(`[RC SYNC] Voicemail sync failed for user ${userId}: ${err.message}`);
        }
        try {
          const faxSynced = await rcModule.syncFaxLogs(userId, 7);
          if (faxSynced > 0) {
            console.log(`[RC SYNC] Synced ${faxSynced} faxes for user ${userId}`);
          }
        } catch (err: any) {
          console.error(`[RC SYNC] Fax sync failed for user ${userId}: ${err.message}`);
        }
      }

      rcWebhookCheckCounter++;
      if (rcWebhookCheckCounter >= 12) {
        rcWebhookCheckCounter = 0;
        try {
          const adminUsers = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
          for (const admin of adminUsers) {
            const isConnected = connectedUserIds.includes(admin.id);
            if (!isConnected) continue;
            const subs = await rcModule.getWebhookSubscriptions(admin.id);
            const activeSubs = subs.filter((s: any) => s.status === "Active");
            if (activeSubs.length === 0) {
              console.log(`[RC WEBHOOK] No active webhook subscriptions found for admin ${admin.id} — auto-renewal skipped (must be created manually)`);
            } else {
              const expiringSoon = activeSubs.filter((s: any) => {
                if (!s.expirationTime) return false;
                return new Date(s.expirationTime).getTime() - Date.now() < 24 * 60 * 60 * 1000;
              });
              if (expiringSoon.length > 0) {
                console.log(`[RC WEBHOOK] ${expiringSoon.length} webhook(s) expiring soon for admin ${admin.id}`);
                for (const sub of expiringSoon) {
                  try {
                    await rcModule.deleteWebhookSubscription(admin.id, sub.id);
                    const webhookUrl = sub.deliveryMode?.address;
                    if (webhookUrl) {
                      await rcModule.createWebhookSubscription(admin.id, webhookUrl);
                      console.log(`[RC WEBHOOK] Auto-renewed webhook subscription for admin ${admin.id}`);
                    }
                  } catch (renewErr: any) {
                    console.error(`[RC WEBHOOK] Auto-renewal failed for admin ${admin.id}: ${renewErr.message}`);
                  }
                }
              }
            }
          }
        } catch (webhookErr: any) {
          console.error(`[RC WEBHOOK] Webhook health check failed: ${webhookErr.message}`);
        }
      }

      console.log(`[RC SYNC] Auto-sync cycle completed (${Date.now() - syncStart}ms)`);
    } catch (err) {
      console.error("[RC SYNC] Auto-sync check failed:", err);
    }
  }, RC_SYNC_INTERVAL_MS);

  console.log("[RC SYNC] Auto-sync started (5-min interval, webhook check every ~60min)");

  // ==================== CALLBACK REMINDER SCHEDULER ====================
  const CALLBACK_CHECK_INTERVAL_MS = 60 * 1000;

  setInterval(async () => {
    try {
      const { callDispositions } = await import("@shared/schema");
      const pendingCallbacks = await storage.getPendingCallbacks();
      const now = new Date();
      const adminUsers = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
      const adminIds = adminUsers.map(u => u.id);

      for (const cb of pendingCallbacks) {
        if (!cb.callbackDate) continue;
        if (new Date(cb.callbackDate) > now) continue;
        if (cb.notificationSent) continue;

        const { callDispositions: cdTable } = await import("@shared/schema");
        const [claimed] = await db.update(cdTable)
          .set({ notificationSent: true })
          .where(and(eq(cdTable.id, cb.id), eq(cdTable.notificationSent, false)))
          .returning();
        if (!claimed) continue;

        const callLog = await storage.getRcCallLog(cb.callLogId);
        const contactDisplay = callLog?.contactName || callLog?.toNumber || callLog?.fromNumber || "Unknown";

        const notification = await storage.createNotification({
          userId: cb.userId,
          type: "callback_reminder",
          title: "Callback Due",
          message: `Time to call back ${contactDisplay}`,
          link: "/",
        });

        broadcastNotification(cb.userId, {
          id: notification.id,
          type: "callback_reminder",
          title: "Callback Due",
          message: `Time to call back ${contactDisplay}`,
          link: "/",
        });

        for (const adminId of adminIds) {
          if (adminId === cb.userId) continue;
          const adminNotif = await storage.createNotification({
            userId: adminId,
            type: "callback_reminder",
            title: "Callback Due",
            message: `Callback due for ${contactDisplay} (assigned to user ${cb.userId})`,
            link: "/ringcentral",
          });
          broadcastNotification(adminId, {
            id: adminNotif.id,
            type: "callback_reminder",
            title: "Callback Due",
            message: `Callback due for ${contactDisplay}`,
            link: "/ringcentral",
          });
        }

      }
    } catch (err) {
      console.error("[CALLBACK] Reminder check failed:", err);
    }
  }, CALLBACK_CHECK_INTERVAL_MS);

  console.log("[CALLBACK] Callback reminder scheduler started (60-sec checks)");

  // ==================== HR INTERVIEWS ====================

  app.get("/api/hr-interviews", requireAuth, async (req: Request, res: Response) => {
    try {
      if (!(await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "hr_interviews", "VIEW"))) {
        return res.status(403).json({ message: "No access to HR Interviews" });
      }
      let interviews = await storage.getHrInterviews();

      const { candidateName, candidateGender, candidateCity, candidateState, position } = req.query;
      if (candidateName) {
        const search = String(candidateName).toLowerCase();
        interviews = interviews.filter(i => i.candidateName.toLowerCase().includes(search));
      }
      if (candidateGender) {
        interviews = interviews.filter(i => i.candidateGender === String(candidateGender));
      }
      if (candidateCity) {
        const search = String(candidateCity).toLowerCase();
        interviews = interviews.filter(i => i.candidateCity?.toLowerCase().includes(search));
      }
      if (candidateState) {
        const search = String(candidateState).toLowerCase();
        interviews = interviews.filter(i => i.candidateState?.toLowerCase().includes(search));
      }
      if (position) {
        const search = String(position).toLowerCase();
        interviews = interviews.filter(i => i.position?.toLowerCase().includes(search));
      }

      res.json(interviews);
    } catch (err: any) {
      console.error("[HR Interviews] List error:", err.message);
      res.status(500).json({ message: "Failed to fetch interviews" });
    }
  });

  app.get("/api/hr-interviews/:id", requireAuth, async (req: Request, res: Response) => {
    try {
      if (!(await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "hr_interviews", "VIEW"))) {
        return res.status(403).json({ message: "No access to HR Interviews" });
      }
      const interview = await storage.getHrInterview(parseInt(req.params.id));
      if (!interview) return res.status(404).json({ message: "Interview not found" });
      res.json(interview);
    } catch (err: any) {
      console.error("[HR Interviews] Get error:", err.message);
      res.status(500).json({ message: "Failed to fetch interview" });
    }
  });

  app.post("/api/hr-interviews", requireAuth, hrVideoUpload.single("video"), async (req: Request, res: Response) => {
    try {
      if (!(await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "hr_interviews", "EDIT"))) {
        return res.status(403).json({ message: "No access to HR Interviews" });
      }
      const file = req.file;
      if (!file) return res.status(400).json({ message: "No video file uploaded" });

      const { candidateName, candidateAge, candidateGender, candidateCountry, candidateCity, candidateState, candidatePhone, candidateEmail, position, notes } = req.body;
      if (!candidateName) {
        try { fs.unlinkSync(file.path); } catch {}
        return res.status(400).json({ message: "Candidate name is required" });
      }

      const ext = path.extname(file.originalname).toLowerCase() || ".mp4";
      const filename = `hr_interview_${Date.now()}_${randomUUID().slice(0, 8)}${ext}`;

      try {
        await videoStorage.saveHrVideoFromPath(filename, file.path);
      } finally {
        try { fs.unlinkSync(file.path); } catch {}
      }

      const interview = await storage.createHrInterview({
        candidateName: String(candidateName),
        candidateAge: candidateAge ? parseInt(String(candidateAge)) : null,
        candidateGender: candidateGender ? String(candidateGender) : null,
        candidateCountry: candidateCountry ? String(candidateCountry) : null,
        candidateCity: candidateCity ? String(candidateCity) : null,
        candidateState: candidateState ? String(candidateState) : null,
        candidatePhone: candidatePhone ? String(candidatePhone) : null,
        candidateEmail: candidateEmail ? String(candidateEmail) : null,
        position: position ? String(position) : null,
        notes: notes ? String(notes) : null,
        filename,
        originalName: file.originalname,
        uploadedById: req.session.userId!,
        transcript: null,
        aiSummary: null,
      });

      (async () => {
        try {
          await storage.updateHrInterview(interview.id, { aiStatus: "processing" });

          const tmpDir = path.join(process.cwd(), "uploads", "hr-interviews");
          if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
          const localPath = path.join(tmpDir, filename);

          const videoResult = await videoStorage.getHrVideoStream(filename);
          if (!videoResult) throw new Error("Could not retrieve uploaded video for transcription");

          await new Promise<void>((resolve, reject) => {
            const ws = fs.createWriteStream(localPath);
            (videoResult.stream as any).pipe(ws);
            ws.on("finish", resolve);
            ws.on("error", reject);
          });

          const transcript = await transcribeAudioFile(localPath);

          try { fs.unlinkSync(localPath); } catch {}

          const summaryResponse = await openai.chat.completions.create({
            model: "gpt-5.2",
            messages: [
              {
                role: "system",
                content: `You are an HR interview analyst. Given an interview transcription, provide a comprehensive summary covering:

CANDIDATE ASSESSMENT:
• Communication skills and professionalism
• Relevant experience and qualifications discussed
• Strengths demonstrated during the interview
• Areas of concern or weakness noted

KEY DISCUSSION POINTS:
• Main topics and questions covered
• Notable answers or responses from the candidate
• Salary/compensation expectations if mentioned
• Availability and start date if discussed

RECOMMENDATION:
• Overall impression and hiring recommendation
• Suggested follow-up questions or next steps

Be concise but thorough. Focus on information useful for hiring decisions.`
              },
              {
                role: "user",
                content: `Here is the interview transcription:\n\n${transcript}`
              }
            ],
            max_completion_tokens: 2048,
          });

          const aiSummary = summaryResponse.choices[0]?.message?.content || "Summary generation failed.";

          await storage.updateHrInterview(interview.id, {
            transcript,
            aiSummary,
            aiStatus: "completed",
          });
          console.log(`[HR Interviews] AI processing completed for interview ${interview.id}`);
        } catch (err: any) {
          console.error(`[HR Interviews] AI processing failed for interview ${interview.id}:`, err.message);
          await storage.updateHrInterview(interview.id, { aiStatus: "failed" }).catch(() => {});
        }
      })();

      res.status(201).json(interview);
    } catch (err: any) {
      console.error("[HR Interviews] Upload error:", err.message);
      res.status(500).json({ message: "Failed to upload interview" });
    }
  });

  app.get("/api/hr-interviews/:id/video", requireAuth, async (req: Request, res: Response) => {
    try {
      if (!(await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "hr_interviews", "VIEW"))) {
        return res.status(403).json({ message: "No access" });
      }
      const interview = await storage.getHrInterview(parseInt(req.params.id));
      if (!interview) return res.status(404).json({ message: "Interview not found" });

      await serveHrVideoFromStorage(req, res, interview.filename, interview.originalName);
    } catch (err: any) {
      console.error("[HR Interviews] Video stream error:", err.message);
      if (!res.headersSent) res.status(500).json({ message: "Failed to stream video" });
    }
  });

  app.patch("/api/hr-interviews/:id", requireAuth, async (req: Request, res: Response) => {
    try {
      if (!(await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "hr_interviews", "EDIT"))) {
        return res.status(403).json({ message: "No access to HR Interviews" });
      }
      const id = parseInt(req.params.id);
      const interview = await storage.getHrInterview(id);
      if (!interview) return res.status(404).json({ message: "Interview not found" });

      const { candidateName, candidateAge, candidateGender, candidateCountry, candidateCity, candidateState, candidatePhone, candidateEmail, position, notes } = req.body;
      const updates: any = {};
      if (candidateName !== undefined) updates.candidateName = candidateName;
      if (candidateAge !== undefined) updates.candidateAge = candidateAge ? parseInt(String(candidateAge)) : null;
      if (candidateGender !== undefined) updates.candidateGender = candidateGender || null;
      if (candidateCountry !== undefined) updates.candidateCountry = candidateCountry || null;
      if (candidateCity !== undefined) updates.candidateCity = candidateCity || null;
      if (candidateState !== undefined) updates.candidateState = candidateState || null;
      if (candidatePhone !== undefined) updates.candidatePhone = candidatePhone || null;
      if (candidateEmail !== undefined) updates.candidateEmail = candidateEmail || null;
      if (position !== undefined) updates.position = position || null;
      if (notes !== undefined) updates.notes = notes || null;

      const updated = await storage.updateHrInterview(id, updates);
      res.json(updated);
    } catch (err: any) {
      console.error("[HR Interviews] Update error:", err.message);
      res.status(500).json({ message: "Failed to update interview" });
    }
  });

  app.delete("/api/hr-interviews/:id", requireAuth, async (req: Request, res: Response) => {
    try {
      if (!(await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "hr_interviews", "EDIT"))) {
        return res.status(403).json({ message: "No access to HR Interviews" });
      }
      const id = parseInt(req.params.id);
      const interview = await storage.getHrInterview(id);
      if (!interview) return res.status(404).json({ message: "Interview not found" });

      try {
        await videoStorage.deleteHrVideo(interview.filename);
      } catch (err: any) {
        console.error("[HR Interviews] Failed to delete video file:", err.message);
      }

      await storage.deleteHrInterview(id);
      res.json({ message: "Interview deleted" });
    } catch (err: any) {
      console.error("[HR Interviews] Delete error:", err.message);
      res.status(500).json({ message: "Failed to delete interview" });
    }
  });

  app.post("/api/hr-interviews/init-upload", requireAuth, async (req: Request, res: Response) => {
    try {
      if (!(await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "hr_interviews", "EDIT"))) {
        return res.status(403).json({ message: "No access to HR Interviews" });
      }
      const { fileName, fileSize, totalChunks, candidateName, candidateAge, candidateGender, candidateCountry, candidateCity, candidateState, candidatePhone, candidateEmail, position, notes } = req.body;
      if (!fileName || !fileSize || !totalChunks) return res.status(400).json({ message: "Missing required fields" });
      if (!candidateName) return res.status(400).json({ message: "Candidate name is required" });

      const maxFileSize = 1024 * 1024 * 1024;
      const maxChunks = 250;
      if (Number(fileSize) > maxFileSize) return res.status(400).json({ message: "File exceeds 1GB limit" });
      if (Number(totalChunks) > maxChunks || Number(totalChunks) < 1) return res.status(400).json({ message: "Invalid chunk count" });

      const userSessions = [...hrChunkedUploads.values()].filter(s => s.userId === req.session.userId!);
      if (userSessions.length >= 3) return res.status(429).json({ message: "Too many active uploads. Please wait for current uploads to finish." });

      const uploadId = randomUUID();
      hrChunkedUploads.set(uploadId, {
        userId: req.session.userId!,
        candidateName: String(candidateName),
        candidateAge: candidateAge ? String(candidateAge) : "",
        candidateGender: candidateGender ? String(candidateGender) : "",
        candidateCountry: candidateCountry ? String(candidateCountry) : "",
        candidateCity: candidateCity ? String(candidateCity) : "",
        candidateState: candidateState ? String(candidateState) : "",
        candidatePhone: candidatePhone ? String(candidatePhone) : "",
        candidateEmail: candidateEmail ? String(candidateEmail) : "",
        position: position ? String(position) : "",
        notes: notes ? String(notes) : "",
        fileName: String(fileName),
        fileSize: Number(fileSize),
        totalChunks: Number(totalChunks),
        receivedChunks: new Map(),
        createdAt: Date.now(),
      });
      res.status(201).json({ uploadId });
    } catch (err: any) {
      console.error("[HR Interviews] Init upload error:", err.message);
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/hr-interviews/upload-chunk", requireAuth, chunkUpload.single("chunk"), async (req: Request, res: Response) => {
    try {
      if (!(await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "hr_interviews", "EDIT"))) {
        if (req.file) try { fs.unlinkSync(req.file.path); } catch {}
        return res.status(403).json({ message: "No access to HR Interviews" });
      }
      const { uploadId, chunkIndex } = req.body;
      if (!uploadId || chunkIndex === undefined) return res.status(400).json({ message: "Missing uploadId or chunkIndex" });

      const session = hrChunkedUploads.get(uploadId);
      if (!session) return res.status(404).json({ message: "Upload session not found or expired" });
      if (session.userId !== req.session.userId) return res.status(403).json({ message: "Not your upload session" });

      const idx = Number(chunkIndex);
      if (idx < 0 || idx >= session.totalChunks) return res.status(400).json({ message: "Chunk index out of range" });

      const file = req.file;
      if (!file) return res.status(400).json({ message: "No chunk data" });

      if (session.receivedChunks.has(idx)) {
        try { fs.unlinkSync(file.path); } catch {}
        return res.json({ received: session.receivedChunks.size, total: session.totalChunks });
      }

      session.receivedChunks.set(idx, file.path);
      res.json({ received: session.receivedChunks.size, total: session.totalChunks });
    } catch (err: any) {
      console.error("[HR Interviews] Chunk upload error:", err.message);
      res.status(500).json({ message: err.message });
    }
  });

  const completingHrUploads = new Set<string>();

  app.post("/api/hr-interviews/complete-upload", requireAuth, async (req: Request, res: Response) => {
    let uploadId: string | undefined;
    try {
      if (!(await checkVirtualSectionAccess(req.session.userId!, "ADMIN", "hr_interviews", "EDIT"))) {
        return res.status(403).json({ message: "No access to HR Interviews" });
      }
      uploadId = req.body.uploadId;
      if (!uploadId) return res.status(400).json({ message: "Missing uploadId" });

      if (completingHrUploads.has(uploadId)) return res.status(409).json({ message: "Upload is already being finalized" });

      const session = hrChunkedUploads.get(uploadId);
      if (!session) return res.status(404).json({ message: "Upload session not found or expired" });
      if (session.userId !== req.session.userId) return res.status(403).json({ message: "Not your upload session" });

      if (session.receivedChunks.size !== session.totalChunks) {
        return res.status(400).json({ message: `Missing chunks: received ${session.receivedChunks.size} of ${session.totalChunks}` });
      }

      completingHrUploads.add(uploadId);

      const ext = path.extname(session.fileName).toLowerCase() || ".mp4";
      const filename = `hr_interview_${Date.now()}_${randomUUID().slice(0, 8)}${ext}`;

      const tmpDir = path.join(process.cwd(), "uploads", "tmp_chunks");
      if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      const tmpFinalPath = path.join(tmpDir, filename);
      const writeStream = fs.createWriteStream(tmpFinalPath);

      for (let i = 0; i < session.totalChunks; i++) {
        const chunkPath = session.receivedChunks.get(i);
        if (!chunkPath) {
          writeStream.destroy();
          try { fs.unlinkSync(tmpFinalPath); } catch {}
          completingHrUploads.delete(uploadId);
          return res.status(400).json({ message: `Missing chunk ${i}` });
        }
        await new Promise<void>((resolve, reject) => {
          const readStream = fs.createReadStream(chunkPath);
          readStream.on("error", reject);
          readStream.pipe(writeStream, { end: false });
          readStream.on("end", resolve);
        });
      }

      await new Promise<void>((resolve, reject) => {
        writeStream.on("finish", resolve);
        writeStream.on("error", reject);
        writeStream.end();
      });

      await videoStorage.saveHrVideoFromPath(filename, tmpFinalPath);
      try { fs.unlinkSync(tmpFinalPath); } catch {}
      for (const chunkPath of session.receivedChunks.values()) {
        try { fs.unlinkSync(chunkPath); } catch {}
      }
      hrChunkedUploads.delete(uploadId);
      completingHrUploads.delete(uploadId);

      const interview = await storage.createHrInterview({
        candidateName: session.candidateName,
        candidateAge: session.candidateAge ? parseInt(session.candidateAge) : null,
        candidateGender: session.candidateGender || null,
        candidateCountry: session.candidateCountry || null,
        candidateCity: session.candidateCity || null,
        candidateState: session.candidateState || null,
        candidatePhone: session.candidatePhone || null,
        candidateEmail: session.candidateEmail || null,
        position: session.position || null,
        notes: session.notes || null,
        filename,
        originalName: session.fileName,
        uploadedById: session.userId,
        transcript: null,
        aiSummary: null,
      });

      (async () => {
        try {
          await storage.updateHrInterview(interview.id, { aiStatus: "processing" });

          const aiTmpDir = path.join(process.cwd(), "uploads", "hr-interviews");
          if (!fs.existsSync(aiTmpDir)) fs.mkdirSync(aiTmpDir, { recursive: true });
          const localPath = path.join(aiTmpDir, filename);

          const videoResult = await videoStorage.getHrVideoStream(filename);
          if (!videoResult) throw new Error("Could not retrieve uploaded video for transcription");

          await new Promise<void>((resolve, reject) => {
            const ws = fs.createWriteStream(localPath);
            (videoResult.stream as any).pipe(ws);
            ws.on("finish", resolve);
            ws.on("error", reject);
          });

          const transcript = await transcribeAudioFile(localPath);
          try { fs.unlinkSync(localPath); } catch {}

          const summaryResponse = await openai.chat.completions.create({
            model: "gpt-5.2",
            messages: [
              {
                role: "system",
                content: `You are an HR interview analyst. Given an interview transcription, provide a comprehensive summary covering:

CANDIDATE ASSESSMENT:
• Communication skills and professionalism
• Relevant experience and qualifications discussed
• Strengths demonstrated during the interview
• Areas of concern or weakness noted

KEY DISCUSSION POINTS:
• Main topics and questions covered
• Notable answers or responses from the candidate
• Salary/compensation expectations if mentioned
• Availability and start date if discussed

RECOMMENDATION:
• Overall impression and hiring recommendation
• Suggested follow-up questions or next steps

Be concise but thorough. Focus on information useful for hiring decisions.`
              },
              {
                role: "user",
                content: `Here is the interview transcription:\n\n${transcript}`
              }
            ],
            max_completion_tokens: 2048,
          });

          const aiSummary = summaryResponse.choices[0]?.message?.content || "Summary generation failed.";

          await storage.updateHrInterview(interview.id, {
            transcript,
            aiSummary,
            aiStatus: "completed",
          });
          console.log(`[HR Interviews] AI processing completed for chunked interview ${interview.id}`);
        } catch (err: any) {
          console.error(`[HR Interviews] AI processing failed for chunked interview ${interview.id}:`, err.message);
          await storage.updateHrInterview(interview.id, { aiStatus: "failed" }).catch(() => {});
        }
      })();

      res.status(201).json(interview);
    } catch (err: any) {
      console.error("[HR Interviews] Complete upload error:", err.message, err.stack?.substring(0, 500));
      if (uploadId) {
        completingHrUploads.delete(uploadId);
        const failedSession = hrChunkedUploads.get(uploadId);
        if (failedSession) {
          for (const chunkPath of failedSession.receivedChunks.values()) {
            try { fs.unlinkSync(chunkPath); } catch {}
          }
          hrChunkedUploads.delete(uploadId);
        }
      }
      res.status(500).json({ message: "Failed to complete upload" });
    }
  });

  app.get("/api/user/preferences", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = (req as any).session?.userId;
      if (!userId) return res.status(401).json({ message: "Not authenticated" });
      const prefs = await storage.getUserPreferences(userId);
      res.json(prefs || { notificationSoundEnabled: true, notificationSoundType: "bell" });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/user/preferences", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = (req as any).session?.userId;
      if (!userId) return res.status(401).json({ message: "Not authenticated" });
      const { notificationSoundEnabled, notificationSoundType } = req.body;
      const validSoundTypes = ["bell", "chime", "ping"];
      const data: any = {};
      if (notificationSoundEnabled !== undefined) data.notificationSoundEnabled = !!notificationSoundEnabled;
      if (notificationSoundType !== undefined) {
        if (!validSoundTypes.includes(notificationSoundType)) {
          return res.status(400).json({ message: `Invalid sound type. Must be one of: ${validSoundTypes.join(", ")}` });
        }
        data.notificationSoundType = notificationSoundType;
      }
      const prefs = await storage.upsertUserPreferences(userId, data);
      res.json(prefs);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ========================
  // APPLICATION SCREENER
  // ========================

  app.get("/api/screener/jobs", requireAuth, async (req, res) => {
    try {
      const jobs = await storage.getScreenerJobs();
      const jobsWithCounts = await Promise.all(jobs.map(async (job) => {
        const applicantCount = await storage.getScreenerJobApplicantCount(job.id);
        const batches = await storage.getScreenerBatches(job.id);
        return { ...job, applicantCount, lastBatch: batches[0] || null };
      }));
      res.json(jobsWithCounts);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/screener/jobs", requireAuth, async (req, res) => {
    try {
      const { jobTitle, jobStatus } = req.body;
      if (!jobTitle) return res.status(400).json({ message: "Job title is required" });
      const job = await storage.createScreenerJob({
        jobTitle,
        jobStatus: jobStatus || "Active",
        createdById: req.session.userId!,
      });
      res.json(job);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/screener/jobs/:id", requireAuth, async (req, res) => {
    try {
      const job = await storage.updateScreenerJob(Number(req.params.id), req.body);
      if (!job) return res.status(404).json({ message: "Job not found" });
      res.json(job);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/screener/jobs/:id", requireAuth, async (req, res) => {
    try {
      const job = await storage.getScreenerJob(Number(req.params.id));
      if (!job) return res.status(404).json({ message: "Job not found" });
      const applicantCount = await storage.getScreenerJobApplicantCount(job.id);
      res.json({ ...job, applicantCount });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/screener/jobs/:id/rubrics", requireAuth, async (req, res) => {
    try {
      const rubrics = await storage.getScreenerRubrics(Number(req.params.id));
      res.json(rubrics);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/screener/jobs/:id/rubrics", requireAuth, async (req, res) => {
    try {
      const jobId = Number(req.params.id);
      const { rubricText } = req.body;
      if (!rubricText) return res.status(400).json({ message: "Rubric text is required" });
      const existing = await storage.getLatestRubric(jobId);
      const rubricVersion = existing ? existing.rubricVersion + 1 : 1;
      const rubric = await storage.createScreenerRubric({ jobId, rubricText, rubricVersion });
      res.json(rubric);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/screener/jobs/:id/batches", requireAuth, async (req, res) => {
    try {
      const batches = await storage.getScreenerBatches(Number(req.params.id));
      res.json(batches);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/screener/jobs/:id/import", requireAuth, async (req, res) => {
    try {
      const jobId = Number(req.params.id);
      const { rows: tsvText, hasHeader, skipDuplicateIds } = req.body;
      if (!tsvText) return res.status(400).json({ message: "No data provided" });

      const job = await storage.getScreenerJob(jobId);
      if (!job) return res.status(404).json({ message: "Job not found" });
      if (!job.questionsSchema || !job.questionsSchema.length) {
        return res.status(400).json({ message: "Job has no questions schema. Set up the form first." });
      }

      const lines = tsvText.split("\n").filter((l: string) => l.trim());
      if (!lines.length) return res.status(400).json({ message: "No rows found" });

      let dataLines = lines;
      if (hasHeader) {
        dataLines = lines.slice(1);
      }

      if (!dataLines.length) return res.status(400).json({ message: "No data rows found (only header)" });

      const schema = job.questionsSchema;
      const normalFieldKeys = ["name", "email", "phone", "location", "gender", "age", "city", "state"];

      const applicants: any[] = [];
      const duplicates: any[] = [];
      const skippedIds = new Set(skipDuplicateIds || []);

      for (let i = 0; i < dataLines.length; i++) {
        const line = dataLines[i];
        const cols = line.split("\t");
        const answersJson: Record<string, string> = {};
        const normalizedFields: Record<string, string> = {};

        for (const q of schema) {
          const val = (cols[q.index] || "").trim();
          answersJson[q.question] = val;
          const qLower = q.question.toLowerCase();
          for (const key of normalFieldKeys) {
            if (qLower.includes(key) || (q.fieldType && q.fieldType.toLowerCase() === key)) {
              normalizedFields[key] = val;
            }
          }
        }

        const email = normalizedFields.email || undefined;
        const phone = normalizedFields.phone || undefined;
        const dupes = await storage.findDuplicateApplicants(jobId, email, phone);

        if (dupes.length > 0) {
          if (skipDuplicateIds && skippedIds.has(`row-${i}`)) {
            continue;
          }
          if (!skipDuplicateIds) {
            duplicates.push({
              rowIndex: i,
              rowId: `row-${i}`,
              rawRow: line,
              answersJson,
              normalizedFields,
              existingMatches: dupes.map(d => ({
                id: d.id,
                name: d.normalizedFields?.name,
                email: d.normalizedFields?.email,
                phone: d.normalizedFields?.phone,
              })),
            });
            continue;
          }
        }

        applicants.push({
          rawRowText: line,
          answersJson,
          normalizedFields,
        });
      }

      if (duplicates.length > 0 && !skipDuplicateIds) {
        return res.json({
          status: "duplicates_found",
          duplicates,
          totalRows: dataLines.length,
          cleanRows: applicants.length,
          duplicateCount: duplicates.length,
        });
      }

      const batch = await storage.createScreenerBatch({
        jobId,
        importedById: req.session.userId!,
        rowCount: applicants.length,
        notes: req.body.notes || null,
      });

      const created: any[] = [];
      for (const app of applicants) {
        const applicant = await storage.createScreenerApplicant({
          jobId,
          batchId: batch.id,
          rawRowText: app.rawRowText,
          answersJson: app.answersJson,
          normalizedFields: app.normalizedFields,
          status: "New",
        });
        created.push(applicant);
      }

      scoreApplicantsInBackground(jobId, created.map(c => c.id));

      res.json({
        status: "imported",
        batchId: batch.id,
        importedCount: created.length,
        skippedDuplicates: duplicates.length,
      });
    } catch (error: any) {
      console.error("[Screener Import Error]", error);
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/screener/jobs/:id/applicants", requireAuth, async (req, res) => {
    try {
      const jobId = Number(req.params.id);
      const filters: Record<string, any> = {};
      if (req.query.status) filters.status = req.query.status;
      if (req.query.batchId) filters.batchId = Number(req.query.batchId);
      if (req.query.minRating) filters.minRating = Number(req.query.minRating);
      if (req.query.maxRating) filters.maxRating = Number(req.query.maxRating);
      if (req.query.location) filters.location = req.query.location;
      if (req.query.gender) filters.gender = req.query.gender;
      if (req.query.search) filters.search = req.query.search;
      const applicants = await storage.getScreenerApplicants(jobId, filters);
      res.json(applicants);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/screener/applicants/all", requireAuth, async (req, res) => {
    try {
      const filters: Record<string, any> = {};
      if (req.query.jobId) filters.jobId = Number(req.query.jobId);
      if (req.query.status) filters.status = req.query.status;
      if (req.query.minRating) filters.minRating = Number(req.query.minRating);
      if (req.query.maxRating) filters.maxRating = Number(req.query.maxRating);
      if (req.query.location) filters.location = req.query.location;
      if (req.query.gender) filters.gender = req.query.gender;
      if (req.query.search) filters.search = req.query.search;
      const applicants = await storage.getAllScreenerApplicants(filters);
      res.json(applicants);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/screener/applicants/:id", requireAuth, async (req, res) => {
    try {
      const { status, notes } = req.body;
      const data: any = {};
      if (status !== undefined) data.status = status;
      if (notes !== undefined) data.notes = notes;
      const applicant = await storage.updateScreenerApplicant(Number(req.params.id), data);
      if (!applicant) return res.status(404).json({ message: "Applicant not found" });
      res.json(applicant);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/screener/applicants/:id/rescore", requireAuth, async (req, res) => {
    try {
      const applicant = await storage.getScreenerApplicant(Number(req.params.id));
      if (!applicant) return res.status(404).json({ message: "Applicant not found" });
      await scoreApplicantsInBackground(applicant.jobId, [applicant.id]);
      res.json({ message: "Re-scoring started" });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/screener/jobs/:id/rescore-batch", requireAuth, async (req, res) => {
    try {
      const jobId = Number(req.params.id);
      const { batchId } = req.body;
      if (!batchId) return res.status(400).json({ message: "batchId is required" });
      const applicants = await storage.getScreenerApplicants(jobId, { batchId });
      await scoreApplicantsInBackground(jobId, applicants.map(a => a.id));
      res.json({ message: `Re-scoring ${applicants.length} applicants from batch ${batchId}` });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/screener/jobs/:id/rescore-all", requireAuth, async (req, res) => {
    try {
      const jobId = Number(req.params.id);
      const applicants = await storage.getScreenerApplicants(jobId);
      await scoreApplicantsInBackground(jobId, applicants.map(a => a.id));
      res.json({ message: `Re-scoring ${applicants.length} applicants for job ${jobId}` });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/screener/rescore-all-jobs", requireAuth, async (req, res) => {
    try {
      const jobs = await storage.getScreenerJobs();
      let totalCount = 0;
      for (const job of jobs) {
        const applicants = await storage.getScreenerApplicants(job.id);
        if (applicants.length) {
          scoreApplicantsInBackground(job.id, applicants.map(a => a.id));
          totalCount += applicants.length;
        }
      }
      res.json({ message: `Re-scoring ${totalCount} applicants across ${jobs.length} jobs` });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  return httpServer;
}

async function scoreApplicantsInBackground(jobId: number, applicantIds: number[]) {
  try {
    const { queryAIML, AIML_MODELS, isAIMLConfigured } = await import("./aiml-client");
    const rubric = await storage.getLatestRubric(jobId);
    if (!rubric) {
      console.log(`[Screener] No rubric for job ${jobId}, skipping scoring`);
      return;
    }

    for (const id of applicantIds) {
      try {
        const applicant = await storage.getScreenerApplicant(id);
        if (!applicant) continue;

        const answersText = Object.entries(applicant.answersJson || {})
          .map(([q, a]) => `Q: ${q}\nA: ${a}`)
          .join("\n\n");

        const systemPrompt = `You are an HR application screener. Score this applicant 1-10 based on the following rubric.
Return ONLY valid JSON: { "rating": <integer 1-10>, "reasoning": "<brief explanation>" }

RUBRIC:
${rubric.rubricText}`;

        const userPrompt = `Applicant answers:\n\n${answersText}`;

        let rating = null;
        let reasoning = "Scoring unavailable";

        if (isAIMLConfigured()) {
          const response = await queryAIML(AIML_MODELS.GPT4O, [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ], { responseFormat: { type: "json_object" }, temperature: 0.3, timeout: 30000 });

          try {
            const parsed = JSON.parse(response);
            rating = Math.max(1, Math.min(10, Math.round(parsed.rating)));
            reasoning = parsed.reasoning || "No reasoning provided";
          } catch {
            const ratingMatch = response.match(/"rating"\s*:\s*(\d+)/);
            if (ratingMatch) rating = Math.max(1, Math.min(10, parseInt(ratingMatch[1])));
            reasoning = response.slice(0, 500);
          }
        } else {
          try {
            const aiResponse = await openai.chat.completions.create({
              model: "gpt-4o-mini",
              messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: userPrompt },
              ],
              response_format: { type: "json_object" },
              temperature: 0.3,
            });
            const content = aiResponse.choices[0]?.message?.content || "";
            const parsed = JSON.parse(content);
            rating = Math.max(1, Math.min(10, Math.round(parsed.rating)));
            reasoning = parsed.reasoning || "No reasoning provided";
          } catch (e: any) {
            console.error(`[Screener] OpenAI fallback failed for applicant ${id}:`, e.message);
          }
        }

        await storage.updateScreenerApplicant(id, {
          ratingOverall: rating,
          ratingReasoning: reasoning,
          rubricVersionUsed: rubric.rubricVersion,
        });
        console.log(`[Screener] Scored applicant ${id}: ${rating}/10`);
      } catch (err: any) {
        console.error(`[Screener] Error scoring applicant ${id}:`, err.message);
      }
    }
  } catch (err: any) {
    console.error("[Screener] Background scoring error:", err.message);
  }
}

import { db, pool } from "./db";
import { eq, sql, desc, and, or } from "drizzle-orm";
import { users, nigerianTeamMembers, permissions, sections, setterFeedback, ringcentralTokens, dispositionBookings, salesAppointmentMembers } from "@shared/schema";

async function db_createUserWithHashedPassword(username: string, hashedPassword: string, name: string, role: string = "team_member", position: string = "", positionCustomTitle: string | null = null) {
  const [created] = await db.insert(users).values({
    username,
    password: hashedPassword,
    name,
    role,
    position,
    positionCustomTitle,
  }).returning();
  return created;
}
