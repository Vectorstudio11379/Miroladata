import { db } from "./db";
import { eq, and, sql, ilike, or, desc, count } from "drizzle-orm";
import {
  users, projects, tables, rows, screeningRules, columnMappings,
  type User, type InsertUser,
  type Project, type InsertProject,
  type Table, type InsertTable,
  type Row, type InsertRow,
  type ScreeningRule, type InsertScreeningRule,
  type ColumnMapping, type InsertColumnMapping,
  DEFAULT_COLUMNS,
} from "@shared/schema";
import bcrypt from "bcryptjs";

export interface IStorage {
  getUser(id: number): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  getAllUsers(): Promise<User[]>;

  getProjects(): Promise<Project[]>;
  getProject(id: number): Promise<Project | undefined>;
  createProject(project: InsertProject): Promise<Project>;
  updateProject(id: number, data: Partial<InsertProject>): Promise<Project | undefined>;

  getTablesByProject(projectId: number): Promise<Table[]>;
  getTable(id: number): Promise<Table | undefined>;
  createTable(table: InsertTable): Promise<Table>;

  getRows(tableId: number, options: {
    page: number;
    pageSize: number;
    status?: string;
    search?: string;
  }): Promise<{ rows: Row[]; total: number }>;
  getAllRowsForTable(tableId: number): Promise<Row[]>;
  getRow(id: number): Promise<Row | undefined>;
  createRow(row: InsertRow): Promise<Row>;
  createRowsBatch(rowsData: InsertRow[]): Promise<Row[]>;
  updateRow(id: number, data: Partial<InsertRow>): Promise<Row | undefined>;

  getRulesByProject(projectId: number): Promise<ScreeningRule[]>;
  createRule(rule: InsertScreeningRule): Promise<ScreeningRule>;
  deleteRule(id: number): Promise<void>;

  getColumnMapping(tableId: number): Promise<ColumnMapping | undefined>;
  saveColumnMapping(mapping: InsertColumnMapping): Promise<ColumnMapping>;

  getStats(): Promise<{
    totalProjects: number;
    totalTables: number;
    totalRows: number;
    cleanRows: number;
    flaggedRows: number;
  }>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user;
  }

  async createUser(user: InsertUser): Promise<User> {
    const hashedPassword = await bcrypt.hash(user.password, 10);
    const [created] = await db.insert(users).values({ ...user, password: hashedPassword }).returning();
    return created;
  }

  async getAllUsers(): Promise<User[]> {
    return db.select().from(users).orderBy(users.createdAt);
  }

  async getProjects(): Promise<Project[]> {
    return db.select().from(projects).orderBy(desc(projects.createdAt));
  }

  async getProject(id: number): Promise<Project | undefined> {
    const [project] = await db.select().from(projects).where(eq(projects.id, id));
    return project;
  }

  async createProject(project: InsertProject): Promise<Project> {
    const [created] = await db.insert(projects).values(project).returning();
    return created;
  }

  async updateProject(id: number, data: Partial<InsertProject>): Promise<Project | undefined> {
    const [updated] = await db.update(projects).set(data).where(eq(projects.id, id)).returning();
    return updated;
  }

  async getTablesByProject(projectId: number): Promise<Table[]> {
    return db.select().from(tables).where(eq(tables.projectId, projectId)).orderBy(tables.createdAt);
  }

  async getTable(id: number): Promise<Table | undefined> {
    const [table] = await db.select().from(tables).where(eq(tables.id, id));
    return table;
  }

  async createTable(table: InsertTable): Promise<Table> {
    const [created] = await db.insert(tables).values({
      ...table,
      columns: table.columns || DEFAULT_COLUMNS,
    }).returning();
    return created;
  }

  async getRows(tableId: number, options: {
    page: number;
    pageSize: number;
    status?: string;
    search?: string;
  }): Promise<{ rows: Row[]; total: number }> {
    const conditions = [eq(rows.tableId, tableId)];

    if (options.status && options.status !== "all") {
      conditions.push(eq(rows.status, options.status as any));
    }

    const where = conditions.length === 1 ? conditions[0] : and(...conditions);
    let query = db.select().from(rows).where(where!);

    if (options.search) {
      query = db.select().from(rows).where(
        and(
          ...conditions,
          sql`${rows.data}::text ILIKE ${'%' + options.search + '%'}`
        )
      ) as any;
    }

    const [countResult] = await db.select({ count: count() }).from(rows).where(
      options.search
        ? and(...conditions, sql`${rows.data}::text ILIKE ${'%' + options.search + '%'}`)
        : where!
    );

    const total = countResult?.count || 0;
    const offset = (options.page - 1) * options.pageSize;

    const result = options.search
      ? await db.select().from(rows).where(
          and(...conditions, sql`${rows.data}::text ILIKE ${'%' + options.search + '%'}`)
        ).orderBy(rows.id).limit(options.pageSize).offset(offset)
      : await db.select().from(rows).where(where!).orderBy(rows.id).limit(options.pageSize).offset(offset);

    return { rows: result, total: Number(total) };
  }

  async getAllRowsForTable(tableId: number): Promise<Row[]> {
    return db.select().from(rows).where(eq(rows.tableId, tableId)).orderBy(rows.id);
  }

  async getRow(id: number): Promise<Row | undefined> {
    const [row] = await db.select().from(rows).where(eq(rows.id, id));
    return row;
  }

  async createRow(row: InsertRow): Promise<Row> {
    const [created] = await db.insert(rows).values(row).returning();
    return created;
  }

  async createRowsBatch(rowsData: InsertRow[]): Promise<Row[]> {
    if (rowsData.length === 0) return [];
    const created = await db.insert(rows).values(rowsData).returning();
    return created;
  }

  async updateRow(id: number, data: Partial<InsertRow>): Promise<Row | undefined> {
    const [updated] = await db.update(rows).set({
      ...data,
      updatedAt: new Date(),
    }).where(eq(rows.id, id)).returning();
    return updated;
  }

  async getRulesByProject(projectId: number): Promise<ScreeningRule[]> {
    return db.select().from(screeningRules).where(eq(screeningRules.projectId, projectId)).orderBy(screeningRules.createdAt);
  }

  async createRule(rule: InsertScreeningRule): Promise<ScreeningRule> {
    const [created] = await db.insert(screeningRules).values(rule).returning();
    return created;
  }

  async deleteRule(id: number): Promise<void> {
    await db.delete(screeningRules).where(eq(screeningRules.id, id));
  }

  async getColumnMapping(tableId: number): Promise<ColumnMapping | undefined> {
    const [mapping] = await db.select().from(columnMappings).where(eq(columnMappings.tableId, tableId));
    return mapping;
  }

  async saveColumnMapping(mapping: InsertColumnMapping): Promise<ColumnMapping> {
    const existing = await this.getColumnMapping(mapping.tableId);
    if (existing) {
      const [updated] = await db.update(columnMappings).set({ mapping: mapping.mapping }).where(eq(columnMappings.tableId, mapping.tableId)).returning();
      return updated;
    }
    const [created] = await db.insert(columnMappings).values(mapping).returning();
    return created;
  }

  async getStats(): Promise<{
    totalProjects: number;
    totalTables: number;
    totalRows: number;
    cleanRows: number;
    flaggedRows: number;
  }> {
    const [projectCount] = await db.select({ count: count() }).from(projects);
    const [tableCount] = await db.select({ count: count() }).from(tables);
    const [totalRowCount] = await db.select({ count: count() }).from(rows);
    const [cleanCount] = await db.select({ count: count() }).from(rows).where(eq(rows.status, "clean"));
    const [flaggedCount] = await db.select({ count: count() }).from(rows).where(eq(rows.status, "flagged"));

    return {
      totalProjects: Number(projectCount?.count || 0),
      totalTables: Number(tableCount?.count || 0),
      totalRows: Number(totalRowCount?.count || 0),
      cleanRows: Number(cleanCount?.count || 0),
      flaggedRows: Number(flaggedCount?.count || 0),
    };
  }
}

export const storage = new DatabaseStorage();
