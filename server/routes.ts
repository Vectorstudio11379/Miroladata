import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import session from "express-session";
import { storage } from "./storage";
import bcrypt from "bcryptjs";
import multer from "multer";
import Papa from "papaparse";
import { screenRow, checkDuplicates } from "./rules-engine";
import { DEFAULT_COLUMNS } from "@shared/schema";
import { randomUUID } from "crypto";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

declare module "express-session" {
  interface SessionData {
    userId: number;
  }
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Unauthorized" });
  }
  next();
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

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  app.use(
    session({
      secret: process.env.SESSION_SECRET || "leadops-secret-key",
      resave: false,
      saveUninitialized: false,
      cookie: {
        secure: false,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      },
    })
  );

  // Auth routes
  app.post("/api/auth/register", async (req: Request, res: Response) => {
    try {
      const { email, password, name } = req.body;
      if (!email || !password || !name) {
        return res.status(400).json({ message: "Email, password, and name are required" });
      }
      const existing = await storage.getUserByEmail(email);
      if (existing) {
        return res.status(400).json({ message: "Email already registered" });
      }
      const allUsers = await storage.getAllUsers();
      const role = allUsers.length === 0 ? "admin" : "curator";
      const user = await storage.createUser({ email, password, name, role });
      req.session.userId = user.id;
      res.json({ id: user.id, email: user.email, name: user.name, role: user.role });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/auth/login", async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body;
      const user = await storage.getUserByEmail(email);
      if (!user) {
        return res.status(401).json({ message: "Invalid credentials" });
      }
      const valid = await bcrypt.compare(password, user.password);
      if (!valid) {
        return res.status(401).json({ message: "Invalid credentials" });
      }
      req.session.userId = user.id;
      res.json({ id: user.id, email: user.email, name: user.name, role: user.role });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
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
    res.json({ id: user.id, email: user.email, name: user.name, role: user.role, createdAt: user.createdAt });
  });

  app.post("/api/auth/logout", (req: Request, res: Response) => {
    req.session.destroy(() => {});
    res.json({ ok: true });
  });

  // Stats
  app.get("/api/stats", requireAuth, async (_req: Request, res: Response) => {
    const stats = await storage.getStats();
    res.json(stats);
  });

  // Projects
  app.get("/api/projects", requireAuth, async (_req: Request, res: Response) => {
    const projectList = await storage.getProjects();
    res.json(projectList);
  });

  app.get("/api/projects/:id", requireAuth, async (req: Request, res: Response) => {
    const project = await storage.getProject(Number(req.params.id));
    if (!project) return res.status(404).json({ message: "Project not found" });
    res.json(project);
  });

  app.post("/api/projects", requireAdmin, async (req: Request, res: Response) => {
    try {
      const project = await storage.createProject({
        name: req.body.name,
        description: req.body.description || null,
        duplicateMode: req.body.duplicateMode || "STANDARD",
        createdById: req.session.userId,
      });
      res.json(project);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/projects/:id", requireAdmin, async (req: Request, res: Response) => {
    const updated = await storage.updateProject(Number(req.params.id), req.body);
    if (!updated) return res.status(404).json({ message: "Project not found" });
    res.json(updated);
  });

  // Tables
  app.get("/api/projects/:projectId/tables", requireAuth, async (req: Request, res: Response) => {
    const tableList = await storage.getTablesByProject(Number(req.params.projectId));
    res.json(tableList);
  });

  app.get("/api/tables/:id", requireAuth, async (req: Request, res: Response) => {
    const table = await storage.getTable(Number(req.params.id));
    if (!table) return res.status(404).json({ message: "Table not found" });
    res.json(table);
  });

  app.post("/api/projects/:projectId/tables", requireAuth, async (req: Request, res: Response) => {
    try {
      const table = await storage.createTable({
        projectId: Number(req.params.projectId),
        name: req.body.name,
        columns: DEFAULT_COLUMNS,
      });
      res.json(table);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Rows
  app.get("/api/tables/:tableId/rows", requireAuth, async (req: Request, res: Response) => {
    const tableId = Number(req.params.tableId);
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

      const { field, value } = req.body;
      const updatedData = { ...(row.data as Record<string, string>), [field]: value };

      const table = await storage.getTable(row.tableId);
      if (!table) return res.status(404).json({ message: "Table not found" });

      const project = await storage.getProject(table.projectId);
      if (!project) return res.status(404).json({ message: "Project not found" });

      const rules = await storage.getRulesByProject(project.id);
      const screenResult = screenRow(updatedData, rules);

      const allRows = await storage.getAllRowsForTable(row.tableId);
      const otherRows = allRows.filter((r) => r.id !== row.id).map((r) => ({ id: r.id, data: r.data as Record<string, string> }));
      const dupResult = checkDuplicates(updatedData, otherRows, project.duplicateMode as any);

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
      });
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/rows/:id/recheck", requireAuth, async (req: Request, res: Response) => {
    try {
      const row = await storage.getRow(Number(req.params.id));
      if (!row) return res.status(404).json({ message: "Row not found" });

      const table = await storage.getTable(row.tableId);
      if (!table) return res.status(404).json({ message: "Table not found" });

      const project = await storage.getProject(table.projectId);
      if (!project) return res.status(404).json({ message: "Project not found" });

      const data = row.data as Record<string, string>;
      const rules = await storage.getRulesByProject(project.id);
      const screenResult = screenRow(data, rules);

      const allRows = await storage.getAllRowsForTable(row.tableId);
      const otherRows = allRows.filter((r) => r.id !== row.id).map((r) => ({ id: r.id, data: r.data as Record<string, string> }));
      const dupResult = checkDuplicates(data, otherRows, project.duplicateMode as any);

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
      });
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // CSV Import
  app.post("/api/tables/:tableId/import", requireAuth, upload.single("file"), async (req: Request, res: Response) => {
    try {
      const tableId = Number(req.params.tableId);
      const projectId = Number(req.query.projectId);
      const file = req.file;
      if (!file) return res.status(400).json({ message: "No file uploaded" });

      const table = await storage.getTable(tableId);
      if (!table) return res.status(404).json({ message: "Table not found" });

      const project = await storage.getProject(projectId);
      if (!project) return res.status(404).json({ message: "Project not found" });

      const mappingStr = req.body.mapping;
      const mapping: Record<string, string> = JSON.parse(mappingStr || "{}");

      await storage.saveColumnMapping({ tableId, mapping });

      const csvText = file.buffer.toString("utf-8");
      const parsed = Papa.parse(csvText, { header: true, skipEmptyLines: true });
      const csvRows = parsed.data as Record<string, string>[];

      const rules = await storage.getRulesByProject(projectId);
      const existingRows = await storage.getAllRowsForTable(tableId);
      const existingRowData = existingRows.map((r) => ({ id: r.id, data: r.data as Record<string, string> }));

      const batchId = randomUUID();
      const user = await storage.getUser(req.session.userId!);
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
        const dupResult = checkDuplicates(data, allInsertedData, project.duplicateMode as any);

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

  // Column mapping
  app.get("/api/tables/:tableId/mapping", requireAuth, async (req: Request, res: Response) => {
    const mapping = await storage.getColumnMapping(Number(req.params.tableId));
    res.json(mapping || null);
  });

  // Export
  app.get("/api/tables/:tableId/export", requireAuth, async (req: Request, res: Response) => {
    try {
      const tableId = Number(req.params.tableId);
      const status = (req.query.status as string) || "clean";

      const table = await storage.getTable(tableId);
      if (!table) return res.status(404).json({ message: "Table not found" });

      const allRows = await storage.getAllRowsForTable(tableId);
      const filteredRows = status === "all" ? allRows : allRows.filter((r) => r.status === status);
      const columns = (table.columns as string[]) || DEFAULT_COLUMNS;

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

  // Screening Rules
  app.get("/api/projects/:projectId/rules", requireAuth, async (req: Request, res: Response) => {
    const rules = await storage.getRulesByProject(Number(req.params.projectId));
    res.json(rules);
  });

  app.post("/api/projects/:projectId/rules", requireAdmin, async (req: Request, res: Response) => {
    try {
      const rule = await storage.createRule({
        projectId: Number(req.params.projectId),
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

  app.delete("/api/projects/:projectId/rules/:ruleId", requireAdmin, async (req: Request, res: Response) => {
    await storage.deleteRule(Number(req.params.ruleId));
    res.json({ ok: true });
  });

  // Admin users
  app.get("/api/admin/users", requireAdmin, async (_req: Request, res: Response) => {
    const userList = await storage.getAllUsers();
    res.json(userList.map((u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, createdAt: u.createdAt })));
  });

  return httpServer;
}
