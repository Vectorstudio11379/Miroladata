import type { Request, Response, NextFunction } from "express";
import { storage } from "./storage";

type RouteMapping = {
  action: string;
  category: string;
  targetType: string;
  getTargetName?: (req: Request, resBody?: any) => string | null;
  getTargetId?: (req: Request, resBody?: any) => string | null;
  getDetails?: (req: Request, resBody?: any) => Record<string, any> | null;
};

const ROUTE_MAPPINGS: Record<string, Record<string, RouteMapping>> = {
  POST: {
    "/api/auth/login": {
      action: "LOGIN", category: "AUTH", targetType: "session",
      getTargetName: (req) => req.body.username || null,
    },
    "/api/complaints": {
      action: "CREATE", category: "CLEANING_OPS", targetType: "complaint",
      getTargetName: (req) => req.body.accountName || null,
    },
    "/api/cleaning-accounts": {
      action: "CREATE", category: "CLEANING_OPS", targetType: "account",
      getTargetName: (req) => req.body.name || null,
    },
    "/api/partners": {
      action: "CREATE", category: "CLEANING_OPS", targetType: "partner",
      getTargetName: (req) => req.body.name || null,
    },
    "/api/break-ins": {
      action: "CREATE", category: "CLEANING_OPS", targetType: "break_in",
      getTargetName: (req) => req.body.locationName || null,
    },
    "/api/sales/walkthroughs": {
      action: "CREATE", category: "SALES", targetType: "walkthrough",
      getTargetName: (req) => req.body.facilityName || null,
    },
    "/api/sales/bookings": {
      action: "CREATE", category: "SALES", targetType: "booking",
      getTargetName: (req) => req.body.facilityName || null,
    },
    "/api/sales/appointment/members": {
      action: "CREATE", category: "SALES", targetType: "appointment_member",
      getTargetName: (req) => req.body.name || null,
    },
    "/api/sales/profiles": {
      action: "CREATE", category: "SALES", targetType: "salesperson_profile",
      getTargetName: (req) => req.body.displayName || null,
    },
    "/api/nigerian-team": {
      action: "CREATE", category: "ADMIN", targetType: "nigerian_member",
      getTargetName: (req) => req.body.name || null,
    },
    "/api/collections": {
      action: "CREATE", category: "DATA_SHEETS", targetType: "collection",
      getTargetName: (req) => req.body.name || null,
    },
    "/api/sections": {
      action: "CREATE", category: "DATA_SHEETS", targetType: "section",
      getTargetName: (req) => req.body.name || null,
    },
    "/api/cleaner/keywords": {
      action: "CREATE", category: "TOOLS", targetType: "keyword",
      getTargetName: (req) => req.body.businessType || null,
    },
  },
  PATCH: {
    "/api/complaints/:id": {
      action: "UPDATE", category: "CLEANING_OPS", targetType: "complaint",
      getTargetName: (req) => req.body.accountName || null,
    },
    "/api/cleaning-accounts/:id": {
      action: "UPDATE", category: "CLEANING_OPS", targetType: "account",
      getTargetName: (req) => req.body.name || null,
    },
    "/api/partners/:id": {
      action: "UPDATE", category: "CLEANING_OPS", targetType: "partner",
      getTargetName: (req) => req.body.name || null,
    },
    "/api/break-ins/:id": {
      action: "UPDATE", category: "CLEANING_OPS", targetType: "break_in",
      getTargetName: (req) => req.body.locationName || null,
    },
    "/api/sales/walkthroughs/:id": {
      action: "UPDATE", category: "SALES", targetType: "walkthrough",
      getTargetName: (req) => req.body.facilityName || null,
    },
    "/api/sales/bookings/:id": {
      action: "UPDATE", category: "SALES", targetType: "booking",
      getTargetName: (req) => req.body.facilityName || null,
    },
    "/api/sales/appointment/members/:id": {
      action: "UPDATE", category: "SALES", targetType: "appointment_member",
      getTargetName: (req) => req.body.name || null,
    },
    "/api/nigerian-team/:id": {
      action: "UPDATE", category: "ADMIN", targetType: "nigerian_member",
      getTargetName: (req) => req.body.name || null,
    },
    "/api/rows/:id": {
      action: "UPDATE", category: "DATA_SHEETS", targetType: "row",
      getDetails: (req) => {
        const { data } = req.body;
        if (data && typeof data === "object") {
          return { changedFields: Object.keys(data) };
        }
        return null;
      },
    },
    "/api/tables/:id": {
      action: "UPDATE", category: "DATA_SHEETS", targetType: "table",
      getTargetName: (req) => req.body.name || null,
    },
    "/api/sections/:id": {
      action: "UPDATE", category: "DATA_SHEETS", targetType: "section",
      getTargetName: (req) => req.body.name || null,
    },
    "/api/admin/users/:userId/role": {
      action: "ROLE_CHANGE", category: "ADMIN", targetType: "user",
      getDetails: (req) => ({ newRole: req.body.role }),
    },
  },
  DELETE: {
    "/api/complaints/:id": { action: "DELETE", category: "CLEANING_OPS", targetType: "complaint" },
    "/api/cleaning-accounts/:id": { action: "DELETE", category: "CLEANING_OPS", targetType: "account" },
    "/api/partners/:id": { action: "DELETE", category: "CLEANING_OPS", targetType: "partner" },
    "/api/break-ins/:id": { action: "DELETE", category: "CLEANING_OPS", targetType: "break_in" },
    "/api/sales/walkthroughs/:id": { action: "DELETE", category: "SALES", targetType: "walkthrough" },
    "/api/sales/bookings/:id": { action: "DELETE", category: "SALES", targetType: "booking" },
    "/api/sales/appointment/members/:id": { action: "DELETE", category: "SALES", targetType: "appointment_member" },
    "/api/nigerian-team/:id": { action: "DELETE", category: "ADMIN", targetType: "nigerian_member" },
    "/api/tables/:id": { action: "DELETE", category: "DATA_SHEETS", targetType: "table" },
    "/api/admin/users/:userId": { action: "DELETE", category: "ADMIN", targetType: "user" },
    "/api/collections/:id": { action: "DELETE", category: "DATA_SHEETS", targetType: "collection" },
    "/api/cleaner/jobs/:id": { action: "DELETE", category: "TOOLS", targetType: "cleaner_job" },
    "/api/cleaner/keywords/:id": { action: "DELETE", category: "TOOLS", targetType: "keyword" },
  },
};

const SPECIAL_PATTERNS: { pattern: RegExp; method: string; mapping: RouteMapping; getTargetId?: (match: RegExpMatchArray) => string }[] = [
  {
    pattern: /^\/api\/tables\/(\d+)\/import$/,
    method: "POST",
    mapping: { action: "IMPORT_CSV", category: "DATA_SHEETS", targetType: "table" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/tables\/(\d+)\/rules$/,
    method: "POST",
    mapping: { action: "CREATE", category: "DATA_SHEETS", targetType: "screening_rule" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/tables\/(\d+)\/rules\/\d+$/,
    method: "DELETE",
    mapping: { action: "DELETE", category: "DATA_SHEETS", targetType: "screening_rule" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/admin\/account-requests\/(\d+)\/approve$/,
    method: "POST",
    mapping: { action: "APPROVE", category: "ADMIN", targetType: "account_request" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/admin\/account-requests\/(\d+)\/decline$/,
    method: "POST",
    mapping: { action: "DECLINE", category: "ADMIN", targetType: "account_request" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/admin\/users\/(\d+)\/fire$/,
    method: "POST",
    mapping: { action: "FIRE", category: "ADMIN", targetType: "user" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/admin\/users\/(\d+)\/reinstate$/,
    method: "POST",
    mapping: { action: "REINSTATE", category: "ADMIN", targetType: "user" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/admin\/users\/(\d+)\/permissions$/,
    method: "POST",
    mapping: { action: "UPDATE_PERMISSIONS", category: "ADMIN", targetType: "user" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/admin\/users\/(\d+)\/switch-to-nigerian$/,
    method: "POST",
    mapping: { action: "UPDATE", category: "ADMIN", targetType: "user" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/nigerian-team\/(\d+)\/fire$/,
    method: "POST",
    mapping: { action: "FIRE", category: "ADMIN", targetType: "nigerian_member" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/nigerian-team\/(\d+)\/reinstate$/,
    method: "POST",
    mapping: { action: "REINSTATE", category: "ADMIN", targetType: "nigerian_member" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/cleaner\/jobs\/(\d+)\/upload$/,
    method: "POST",
    mapping: { action: "UPLOAD", category: "TOOLS", targetType: "cleaner_job" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/cleaner\/jobs\/(\d+)\/run$/,
    method: "POST",
    mapping: { action: "RUN", category: "TOOLS", targetType: "cleaner_job" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/cleaner\/jobs\/(\d+)\/save$/,
    method: "POST",
    mapping: { action: "SAVE", category: "TOOLS", targetType: "cleaner_job" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/cleaner\/jobs\/(\d+)\/configure$/,
    method: "PATCH",
    mapping: { action: "CONFIGURE", category: "TOOLS", targetType: "cleaner_job" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/sales\/appointment\/stats\/import-csv$/,
    method: "POST",
    mapping: { action: "IMPORT_CSV", category: "SALES", targetType: "appointment_stats" },
  },
  {
    pattern: /^\/api\/sales\/appointment\/stats\/batch$/,
    method: "POST",
    mapping: { action: "BATCH_UPDATE", category: "SALES", targetType: "appointment_stats" },
  },
  {
    pattern: /^\/api\/collections\/(\d+)\/sheets$/,
    method: "POST",
    mapping: { action: "ADD_SHEET", category: "DATA_SHEETS", targetType: "collection" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/collections\/\d+\/sheets\/\d+$/,
    method: "DELETE",
    mapping: { action: "REMOVE_SHEET", category: "DATA_SHEETS", targetType: "collection" },
  },
  {
    pattern: /^\/api\/sales\/bookings\/(\d+)\/recordings$/,
    method: "POST",
    mapping: { action: "UPLOAD", category: "SALES", targetType: "recording" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/cleaning-accounts\/(\d+)\/scope-pdf$/,
    method: "POST",
    mapping: { action: "UPLOAD", category: "CLEANING_OPS", targetType: "scope_pdf" },
    getTargetId: (m) => m[1],
  },
  {
    pattern: /^\/api\/rows\/batch-status$/,
    method: "POST",
    mapping: { action: "BATCH_STATUS", category: "DATA_SHEETS", targetType: "rows" },
  },
  {
    pattern: /^\/api\/tables\/(\d+)\/export$/,
    method: "GET",
    mapping: { action: "EXPORT", category: "DATA_SHEETS", targetType: "table" },
    getTargetId: (m) => m[1],
  },
];

function matchRoute(method: string, path: string): { mapping: RouteMapping; targetId?: string } | null {
  for (const sp of SPECIAL_PATTERNS) {
    if (sp.method === method) {
      const match = path.match(sp.pattern);
      if (match) {
        return {
          mapping: sp.mapping,
          targetId: sp.getTargetId ? sp.getTargetId(match) : undefined,
        };
      }
    }
  }

  const methodMappings = ROUTE_MAPPINGS[method];
  if (!methodMappings) return null;

  for (const [routePattern, mapping] of Object.entries(methodMappings)) {
    const regex = new RegExp("^" + routePattern.replace(/:(\w+)/g, "(\\d+)") + "$");
    const match = path.match(regex);
    if (match) {
      return {
        mapping,
        targetId: match[1] || undefined,
      };
    }
  }

  return null;
}

const SKIP_PATHS = [
  "/api/auth/me",
  "/api/auth/logout",
  "/api/my-permissions",
  "/api/stats",
  "/api/dashboard",
  "/api/mirowatch",
];

export function activityLoggerMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!req.path.startsWith("/api/")) return next();

  const method = req.method;
  if (method === "GET" && !req.path.includes("/export")) return next();
  if (method === "OPTIONS" || method === "HEAD") return next();
  if (SKIP_PATHS.some(p => req.path.startsWith(p))) return next();

  const start = Date.now();

  const originalJson = res.json.bind(res);
  let capturedBody: any = undefined;

  res.json = function (body: any) {
    capturedBody = body;
    return originalJson(body);
  };

  res.on("finish", async () => {
    try {
      if (res.statusCode < 200 || res.statusCode >= 300) return;

      const userId = (req.session as any)?.userId;
      if (!userId) return;

      const matched = matchRoute(method, req.path);
      if (!matched) return;

      const { mapping, targetId: matchedTargetId } = matched;
      const duration = Date.now() - start;

      let userName = "Unknown";
      try {
        const user = await storage.getUser(userId);
        userName = user?.name || user?.username || "Unknown";
      } catch {}

      const targetName = mapping.getTargetName?.(req, capturedBody) || null;
      const targetId = mapping.getTargetId?.(req, capturedBody) || matchedTargetId || null;
      const details = mapping.getDetails?.(req, capturedBody) || null;

      await storage.createActivityLog({
        userId,
        userName,
        action: mapping.action,
        category: mapping.category,
        targetType: mapping.targetType,
        targetId,
        targetName,
        details,
        ipAddress: (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress || null,
        duration,
      });
    } catch (err) {
      console.error("Activity logger error:", err);
    }
  });

  next();
}

export async function logLogout(userId: number, userName: string, ip?: string) {
  try {
    await storage.createActivityLog({
      userId,
      userName,
      action: "LOGOUT",
      category: "AUTH",
      targetType: "session",
      targetId: null,
      targetName: null,
      details: null,
      ipAddress: ip || null,
      duration: null,
    });
  } catch (err) {
    console.error("Activity logger error:", err);
  }
}
