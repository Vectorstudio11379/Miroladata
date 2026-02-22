import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, timestamp, boolean, jsonb, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const roleEnum = pgEnum("role", ["admin", "curator"]);
export const rowStatusEnum = pgEnum("row_status", ["clean", "flagged"]);
export const duplicateModeEnum = pgEnum("duplicate_mode", ["STRICT", "STANDARD"]);

export const users = pgTable("users", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  email: text("email").notNull().unique(),
  password: text("password").notNull(),
  name: text("name").notNull(),
  role: roleEnum("role").notNull().default("curator"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const projects = pgTable("projects", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull(),
  description: text("description"),
  duplicateMode: duplicateModeEnum("duplicate_mode").notNull().default("STANDARD"),
  createdById: integer("created_by_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const tables = pgTable("tables", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  projectId: integer("project_id").references(() => projects.id).notNull(),
  name: text("name").notNull(),
  columns: jsonb("columns").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const rows = pgTable("rows", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  tableId: integer("table_id").references(() => tables.id).notNull(),
  data: jsonb("data").$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
  status: rowStatusEnum("status").notNull().default("clean"),
  flagReasons: jsonb("flag_reasons").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  duplicateType: text("duplicate_type"),
  matchedRowId: integer("matched_row_id"),
  importBatchId: text("import_batch_id"),
  curatorName: text("curator_name"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const screeningRules = pgTable("screening_rules", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  projectId: integer("project_id").references(() => projects.id).notNull(),
  fieldName: text("field_name").notNull(),
  ruleType: text("rule_type").notNull(),
  ruleValue: text("rule_value"),
  ruleValues: jsonb("rule_values").$type<string[]>(),
  action: text("action").notNull().default("FLAG"),
  message: text("message").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const columnMappings = pgTable("column_mappings", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  tableId: integer("table_id").references(() => tables.id).notNull().unique(),
  mapping: jsonb("mapping").$type<Record<string, string>>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const DEFAULT_COLUMNS = [
  "business_name",
  "phone",
  "town",
  "state",
  "zip_code",
  "email",
  "dm_name",
  "website",
  "instagram",
  "facebook",
  "linkedin",
  "tracking",
  "last_audit_date",
  "curator_name",
];

export const insertUserSchema = createInsertSchema(users).omit({ id: true, createdAt: true });
export const insertProjectSchema = createInsertSchema(projects).omit({ id: true, createdAt: true });
export const insertTableSchema = createInsertSchema(tables).omit({ id: true, createdAt: true });
export const insertRowSchema = createInsertSchema(rows).omit({ id: true, createdAt: true, updatedAt: true });
export const insertScreeningRuleSchema = createInsertSchema(screeningRules).omit({ id: true, createdAt: true });
export const insertColumnMappingSchema = createInsertSchema(columnMappings).omit({ id: true, createdAt: true });

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(1),
  role: z.enum(["admin", "curator"]).default("curator"),
});

export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;
export type Project = typeof projects.$inferSelect;
export type InsertProject = z.infer<typeof insertProjectSchema>;
export type Table = typeof tables.$inferSelect;
export type InsertTable = z.infer<typeof insertTableSchema>;
export type Row = typeof rows.$inferSelect;
export type InsertRow = z.infer<typeof insertRowSchema>;
export type ScreeningRule = typeof screeningRules.$inferSelect;
export type InsertScreeningRule = z.infer<typeof insertScreeningRuleSchema>;
export type ColumnMapping = typeof columnMappings.$inferSelect;
export type InsertColumnMapping = z.infer<typeof insertColumnMappingSchema>;
