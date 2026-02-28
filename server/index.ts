import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import cron from "node-cron";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import hpp from "hpp";

process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
});
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Rejection:", reason);
});

const app = express();
const httpServer = createServer(app);

app.set("trust proxy", 1);

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

app.get("/api/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
}));

app.use(hpp());

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 2000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many requests, please try again later." },
  skip: (req) => !req.path.startsWith("/api"),
});
app.use(apiLimiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many login attempts, please try again later." },
});
app.use("/api/auth/login", authLimiter);
app.use("/api/account-requests", authLimiter);

app.use(
  express.json({
    limit: "10mb",
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ extended: false }));

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  await registerRoutes(httpServer, app);

  const { seedDatabase, ensureAdminSection } = await import("./seed");
  await seedDatabase().catch(err => console.error("Seed error:", err));
  await ensureAdminSection().catch(err => console.error("Ensure admin section error:", err));

  try {
    const { db } = await import("./db");
    const { sql } = await import("drizzle-orm");

    await db.execute(sql`ALTER TABLE hr_interviews ADD COLUMN IF NOT EXISTS ai_error TEXT`);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS _migrations (
        name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    const applied = await db.execute(sql`SELECT name FROM _migrations WHERE name = 'payment_dedup_v2'`);
    if ((applied as any).rows?.length === 0 || (Array.isArray(applied) && applied.length === 0)) {
      await db.execute(sql`DROP INDEX IF EXISTS idx_nigerian_payments_no_duplicates`);

      await db.execute(sql`
        DELETE FROM nigerian_payments 
        WHERE id NOT IN (
          SELECT MIN(id) 
          FROM nigerian_payments 
          GROUP BY payment_region,
            recipient_type, 
            COALESCE(team_member_id, 0), 
            COALESCE(user_id, 0), 
            COALESCE(partner_id, 0), 
            COALESCE(former_team_member_id, 0), 
            COALESCE(outsider_name, ''), 
            amount, date
        )
      `);

      await db.execute(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_nigerian_payments_no_duplicates 
        ON nigerian_payments (
          payment_region,
          recipient_type, 
          COALESCE(team_member_id, 0), 
          COALESCE(user_id, 0), 
          COALESCE(partner_id, 0), 
          COALESCE(former_team_member_id, 0), 
          COALESCE(outsider_name, ''), 
          amount, date
        )
      `);

      await db.execute(sql`INSERT INTO _migrations (name) VALUES ('payment_dedup_v2') ON CONFLICT DO NOTHING`);
      console.log("[MIGRATION] Payment dedup v2 migration complete (one-time)");
    }
  } catch (err: any) {
    console.error("[MIGRATION] Error:", err.message);
  }

  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    console.error("Internal Server Error:", err);

    if (res.headersSent) {
      return next(err);
    }

    return res.status(status).json({ message });
  });

  if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  const port = parseInt(process.env.PORT || "5000", 10);
  httpServer.listen(
    {
      port,
      host: "0.0.0.0",
      reusePort: true,
    },
    () => {
      log(`serving on port ${port}`);

      cron.schedule("0 8 * * *", async () => {
        try {
          const { processScheduledBilling } = await import("./billing");
          log("Running scheduled billing check...", "billing");
          const result = await processScheduledBilling();
          log(`Billing complete: ${result.processed} processed, ${result.succeeded} succeeded, ${result.failed} failed`, "billing");
        } catch (err: any) {
          log(`Billing cron error: ${err.message}`, "billing");
        }
      });
      log("Billing cron job scheduled (daily at 8:00 AM)", "billing");
    },
  );
})();
