import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, timestamp, boolean, jsonb, pgEnum, unique, real, doublePrecision, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const roleEnum = pgEnum("role", ["admin", "team_member", "partner"]);
export const rowStatusEnum = pgEnum("row_status", ["clean", "flagged"]);
export const duplicateModeEnum = pgEnum("duplicate_mode", ["STRICT", "STANDARD"]);
export const sectionTypeEnum = pgEnum("section_type", ["DATA_SHEETS", "CLEANING_OPS", "SALES", "ADMIN"]);
export const sheetCategoryEnum = pgEnum("sheet_category", ["STATE_SHEET", "BUSINESS_SHEET"]);
export const accessLevelEnum = pgEnum("access_level", ["NONE", "VIEW", "EDIT"]);
export const requestStatusEnum = pgEnum("request_status", ["pending", "approved", "declined"]);
export const collectionTypeEnum = pgEnum("collection_type", ["STATE_DATA_SHEETS", "BUSINESS_DATA_SHEETS"]);
export const cleaningJobStatusEnum = pgEnum("cleaning_job_status", ["draft", "uploaded", "configured", "running", "completed", "failed"]);
export const cleaningRowStatusEnum = pgEnum("cleaning_row_status", ["clean", "flagged"]);

export const users = pgTable("users", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
  name: text("name").notNull(),
  role: roleEnum("role").notNull().default("team_member"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  firedAt: timestamp("fired_at"),
  firedPermissionsSnapshot: jsonb("fired_permissions_snapshot"),
  hideReadReceipts: boolean("hide_read_receipts").notNull().default(false),
  isAppointmentSetterLeader: boolean("is_appointment_setter_leader").notNull().default(false),
});

export const accountRequests = pgTable("account_requests", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  username: text("username").notNull(),
  name: text("name").notNull(),
  password: text("password").notNull(),
  position: text("position").notNull().default(""),
  teamType: text("team_type").notNull().default("us"),
  status: requestStatusEnum("status").notNull().default("pending"),
  declineReason: text("decline_reason"),
  reviewedBy: integer("reviewed_by").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  reviewedAt: timestamp("reviewed_at"),
});

export const sections = pgTable("sections", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull(),
  description: text("description"),
  sectionType: sectionTypeEnum("section_type").notNull(),
  createdById: integer("created_by_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const tables = pgTable("tables", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  sectionId: integer("section_id").references(() => sections.id).notNull(),
  name: text("name").notNull(),
  columns: jsonb("columns").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  sheetCategory: sheetCategoryEnum("sheet_category"),
  state: text("state"),
  businessType: text("business_type"),
  supportedStates: jsonb("supported_states").$type<string[]>(),
  supportedBusinessTypes: jsonb("supported_business_types").$type<string[]>(),
  tags: jsonb("tags").$type<string[]>(),
  duplicateMode: duplicateModeEnum("duplicate_mode").notNull().default("STANDARD"),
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
  tableId: integer("table_id").references(() => tables.id).notNull(),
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

export const permissions = pgTable("permissions", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id).notNull(),
  sectionId: integer("section_id").references(() => sections.id),
  tableId: integer("table_id").references(() => tables.id),
  subsection: text("subsection"),
  accessLevel: accessLevelEnum("access_level").notNull().default("NONE"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const SUBSECTIONS: Record<string, { key: string; label: string }[]> = {
  DATA_SHEETS: [
    { key: "state_sheets", label: "State Data Sheets" },
    { key: "business_sheets", label: "Business Data Sheets" },
    { key: "create_sheets", label: "Create New Sheets" },
    { key: "upload_sheets", label: "Upload Sheets" },
  ],
  CLEANING_OPS: [
    { key: "accounts", label: "Accounts / Buildings" },
    { key: "complaints", label: "Complaints" },
    { key: "partners", label: "Partners" },
    { key: "cleaning_calendar", label: "Cleaning Calendar" },
    { key: "ops_call_log", label: "Ops Call Log" },
    { key: "final_walkthroughs", label: "Final Walkthroughs" },
    { key: "approve_walkthroughs", label: "Approve Walkthroughs" },
    { key: "partner_notifications", label: "Partner Notifications" },
    { key: "quality_checks", label: "Quality Checks" },
    { key: "break_in_checklist", label: "Break-In Checklist" },
    { key: "sensitive_details", label: "Sensitive Details" },
  ],
  SALES: [
    { key: "appointment_setting", label: "Appointment Setting" },
    { key: "setter_command_center", label: "Setter Command Center" },
    { key: "physical_sales", label: "Physical Sales" },
    { key: "sales_calendar", label: "Sales Calendar" },
    { key: "sales_team", label: "Sales Team" },
    { key: "follow_up_log", label: "Follow-Up Log" },
    { key: "nigerian_follow_up_log", label: "NG Follow-Up Log" },
    { key: "mark_proposal_sent", label: "Mark Proposal Sent" },
    { key: "manage_all_bookings", label: "Manage All Bookings" },
  ],
  TOOLS: [
    { key: "sheet_cleaner", label: "Sheet Cleaner" },
    { key: "mirowatch", label: "Mirowatch" },
    { key: "mirobrain", label: "MiroBrain" },
    { key: "mirobrain_teach", label: "MiroBrain Teacher" },
    { key: "miroscrape", label: "Miroscrape" },
    { key: "miromap", label: "MiroMap" },
    { key: "miromap_accounts", label: "MiroMap: Accounts" },
    { key: "miromap_partners", label: "MiroMap: Partners" },
    { key: "miromap_walkthroughs", label: "MiroMap: Proposals" },
    { key: "miromap_meetings", label: "MiroMap: Meetings" },
    { key: "miromap_nigerian_team", label: "MiroMap: Nigerian Team" },
    { key: "ringcentral", label: "RingCentral" },
    { key: "mirochat", label: "MiroChat" },
    { key: "tasks", label: "Tasks" },
  ],
  ADMIN: [
    { key: "manage_team", label: "Manage Team" },
    { key: "manage_partners", label: "Manage Partners" },
    { key: "nigerian_team", label: "Nigerian Team" },
    { key: "misconduct", label: "Misconduct Tracker" },
    { key: "fired_members", label: "Fired Members" },
    { key: "nigerian_payments", label: "Payment Tracker" },
    { key: "daily_reports", label: "Daily Reports" },
    { key: "hr_interviews", label: "HR Interviews" },
    { key: "application_screener", label: "Application Screener" },
  ],
};

export const collections = pgTable("collections", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull(),
  collectionType: collectionTypeEnum("collection_type").notNull(),
  createdById: integer("created_by_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  unique("collections_type_name_unique").on(table.collectionType, table.name),
]);

export const collectionSheets = pgTable("collection_sheets", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  collectionId: integer("collection_id").references(() => collections.id, { onDelete: "cascade" }).notNull(),
  tableId: integer("table_id").references(() => tables.id, { onDelete: "cascade" }).notNull(),
  sortOrder: integer("sort_order").default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  unique("collection_sheets_unique").on(table.collectionId, table.tableId),
]);

export const cleaningJobs = pgTable("cleaning_jobs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  createdById: integer("created_by_id").references(() => users.id).notNull(),
  originalFilename: text("original_filename").notNull(),
  targetState: text("target_state").notNull(),
  targetBusinessType: text("target_business_type").notNull(),
  checksEnabled: jsonb("checks_enabled").$type<{ wrongState: boolean; duplicates: boolean; wrongBusinessType: boolean }>().notNull().default(sql`'{"wrongState":true,"duplicates":true,"wrongBusinessType":true}'::jsonb`),
  columns: jsonb("columns").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  totalRows: integer("total_rows").default(0),
  cleanRows: integer("clean_rows").default(0),
  flaggedRows: integer("flagged_rows").default(0),
  duplicatesCount: integer("duplicates_count").default(0),
  wrongStateCount: integer("wrong_state_count").default(0),
  wrongBusinessCount: integer("wrong_business_count").default(0),
  status: cleaningJobStatusEnum("status").notNull().default("draft"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
});

export const cleaningJobRows = pgTable("cleaning_job_rows", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  jobId: integer("job_id").references(() => cleaningJobs.id, { onDelete: "cascade" }).notNull(),
  data: jsonb("data").$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
  resultStatus: cleaningRowStatusEnum("result_status").notNull().default("clean"),
  reasons: jsonb("reasons").$type<Array<{ type: string; message: string; metadata?: Record<string, any> }>>().notNull().default(sql`'[]'::jsonb`),
  matchedRowId: integer("matched_row_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const businessTypeKeywords = pgTable("business_type_keywords", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  businessType: text("business_type").notNull(),
  keywords: jsonb("keywords").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  unique("business_type_keywords_type_unique").on(table.businessType),
]);

export type CleaningScheduleEntry = {
  day: string;
  cadence: "every" | "every_other" | "1st_and_3rd" | "2nd_and_4th" | "once_a_month";
};

export const cleaningAccounts = pgTable("cleaning_accounts", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull(),
  address: text("address"),
  city: text("city"),
  state: text("state"),
  zip: text("zip"),
  startDate: text("start_date"),
  grossRevenue: text("gross_revenue").notNull().default("0"),
  laborCost: text("labor_cost").notNull().default("0"),
  frequency: text("frequency"),
  cleaningSchedule: jsonb("cleaning_schedule").$type<CleaningScheduleEntry[]>(),
  scopeNotes: text("scope_notes"),
  scopeOfWorkFile: text("scope_of_work_file"),
  contactName: text("contact_name"),
  contactEmail: text("contact_email"),
  contactPhone: text("contact_phone"),
  pointOfContact: text("point_of_contact"),
  buildingType: text("building_type"),
  status: text("account_status").notNull().default("active"),
  notes: text("notes"),
  billingCardholderName: text("billing_cardholder_name"),
  billingCardLast4: text("billing_card_last4"),
  billingCardType: text("billing_card_type"),
  billingCardExpiration: text("billing_card_expiration"),
  billingAddress: text("billing_address"),
  billingNotes: text("billing_notes"),
  partnerId: integer("partner_id").references(() => partners.id),
  assignedUserId: integer("assigned_user_id").references(() => users.id),
  createdById: integer("created_by_id").references(() => users.id),
  stripeCustomerId: text("stripe_customer_id"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertCleaningAccountSchema = createInsertSchema(cleaningAccounts).omit({ id: true, createdAt: true, updatedAt: true });
export type CleaningAccount = typeof cleaningAccounts.$inferSelect;
export type InsertCleaningAccount = z.infer<typeof insertCleaningAccountSchema>;

export const partners = pgTable("partners", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull(),
  phone: text("phone"),
  email: text("email"),
  region: text("region"),
  status: text("partner_status").notNull().default("active"),
  startDate: text("start_date"),
  payRate: text("pay_rate"),
  notes: text("notes"),
  userId: integer("user_id").references(() => users.id),
  createdById: integer("created_by_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertPartnerSchema = createInsertSchema(partners).omit({ id: true, createdAt: true, updatedAt: true });
export type Partner = typeof partners.$inferSelect;
export type InsertPartner = z.infer<typeof insertPartnerSchema>;

export const complaints = pgTable("complaints", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  dateOfComplaint: text("date_of_complaint").notNull(),
  accountId: integer("account_id").references(() => cleaningAccounts.id),
  accountName: text("account_name").notNull(),
  partnerId: integer("partner_id").references(() => partners.id),
  partnerName: text("partner_name").notNull(),
  complaintType: text("complaint_type").notNull(),
  severity: text("severity").notNull().default("medium"),
  description: text("description").notNull(),
  status: text("complaint_status").notNull().default("open"),
  resolutionNotes: text("resolution_notes"),
  createdById: integer("created_by_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertComplaintSchema = createInsertSchema(complaints).omit({ id: true, createdAt: true, updatedAt: true });
export type Complaint = typeof complaints.$inferSelect;
export type InsertComplaint = z.infer<typeof insertComplaintSchema>;

export const salesAppointmentMembers = pgTable("sales_appointment_members", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull(),
  active: boolean("active").notNull().default(true),
  userId: integer("user_id").references(() => users.id),
  startDate: text("start_date"),
  terminatedAt: text("terminated_at"),
  phone: text("phone"),
  email: text("email"),
  position: text("position"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertSalesAppointmentMemberSchema = createInsertSchema(salesAppointmentMembers).omit({ id: true, createdAt: true });
export type SalesAppointmentMember = typeof salesAppointmentMembers.$inferSelect;
export type InsertSalesAppointmentMember = z.infer<typeof insertSalesAppointmentMemberSchema>;

export const salesAppointmentDailyStats = pgTable("sales_appointment_daily_stats", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  memberId: integer("member_id").references(() => salesAppointmentMembers.id, { onDelete: "cascade" }).notNull(),
  date: text("date").notNull(),
  bookings: integer("bookings").notNull().default(0),
  dms: integer("dms").notNull().default(0),
  emails: integer("emails").notNull().default(0),
  peopleSpokenTo: integer("people_spoken_to").notNull().default(0),
  dials: integer("dials").notNull().default(0),
  dmNames: integer("dm_names").notNull().default(0),
  callbacks: integer("callbacks").notNull().default(0),
  avgCallTimeSeconds: integer("avg_call_time_seconds").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  unique("sales_daily_stats_member_date").on(table.memberId, table.date),
]);

export const insertSalesAppointmentDailyStatsSchema = createInsertSchema(salesAppointmentDailyStats).omit({ id: true, createdAt: true, updatedAt: true });
export type SalesAppointmentDailyStats = typeof salesAppointmentDailyStats.$inferSelect;
export type InsertSalesAppointmentDailyStats = z.infer<typeof insertSalesAppointmentDailyStatsSchema>;

export const walkthroughStatusEnum = pgEnum("walkthrough_status", ["draft", "proposal_ready", "proposal_generated", "sent", "won", "lost"]);

export const salespersonProfiles = pgTable("salesperson_profiles", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id).notNull().unique(),
  fullName: text("full_name").notNull(),
  phone: text("phone"),
  email: text("email"),
  signatureBlock: text("signature_block"),
  homeAddress: text("home_address"),
  homeLat: real("home_lat"),
  homeLng: real("home_lng"),
  payRatePerMile: real("pay_rate_per_mile").notNull().default(1.5),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertSalespersonProfileSchema = createInsertSchema(salespersonProfiles).omit({ id: true, createdAt: true, updatedAt: true });
export type SalespersonProfile = typeof salespersonProfiles.$inferSelect;
export type InsertSalespersonProfile = z.infer<typeof insertSalespersonProfileSchema>;

export const physicalSalesWalkthroughs = pgTable("physical_sales_walkthroughs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  salespersonUserId: integer("salesperson_user_id").references(() => users.id).notNull(),
  facilityName: text("facility_name").notNull(),
  facilityAddress: text("facility_address"),
  facilityCity: text("facility_city"),
  facilityState: text("facility_state"),
  facilityZip: text("facility_zip"),
  pocName: text("poc_name"),
  pocTitle: text("poc_title"),
  pocPhone: text("poc_phone"),
  pocEmail: text("poc_email"),
  facilitySchedule: text("facility_schedule"),
  cleaningSchedule: jsonb("cleaning_schedule").$type<CleaningScheduleEntry[]>(),
  customSchedule: text("custom_schedule"),
  pcaSummary: text("pca_summary"),
  priceQuote: real("price_quote"),
  quoteDetails: text("quote_details"),
  quotes: jsonb("quotes").$type<{label: string, amount: number}[]>(),
  status: walkthroughStatusEnum("status").notNull().default("draft"),
  meetingDate: text("meeting_date"),
  meetingTime: text("meeting_time"),
  internalNotes: text("internal_notes"),
  distanceMiles: real("distance_miles"),
  mileagePay: real("mileage_pay"),
  emailSubject: text("email_subject"),
  emailBody: text("email_body"),
  proposalPdfUrl: text("proposal_pdf_url"),
  proposalShareToken: text("proposal_share_token"),
  proposalGeneratedAt: timestamp("proposal_generated_at"),
  attachments: jsonb("attachments").$type<{filename: string, originalName: string, size: number, uploadedAt: string}[]>(),
  accountId: integer("account_id").references(() => cleaningAccounts.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertWalkthroughSchema = createInsertSchema(physicalSalesWalkthroughs).omit({ id: true, createdAt: true, updatedAt: true, proposalGeneratedAt: true, proposalShareToken: true, accountId: true });
export type Walkthrough = typeof physicalSalesWalkthroughs.$inferSelect;
export type InsertWalkthrough = z.infer<typeof insertWalkthroughSchema>;

export const walkthroughHistory = pgTable("walkthrough_history", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  walkthroughId: integer("walkthrough_id").references(() => physicalSalesWalkthroughs.id, { onDelete: "cascade" }).notNull(),
  action: text("action").notNull(),
  details: text("details"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertWalkthroughHistorySchema = createInsertSchema(walkthroughHistory).omit({ id: true, createdAt: true });
export type WalkthroughHistoryEntry = typeof walkthroughHistory.$inferSelect;
export type InsertWalkthroughHistory = z.infer<typeof insertWalkthroughHistorySchema>;

export const physicalSalesSowAreas = pgTable("physical_sales_sow_areas", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  walkthroughId: integer("walkthrough_id").references(() => physicalSalesWalkthroughs.id, { onDelete: "cascade" }).notNull(),
  areaName: text("area_name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const insertSowAreaSchema = createInsertSchema(physicalSalesSowAreas).omit({ id: true });
export type SowArea = typeof physicalSalesSowAreas.$inferSelect;
export type InsertSowArea = z.infer<typeof insertSowAreaSchema>;

export const physicalSalesSowTasks = pgTable("physical_sales_sow_tasks", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  areaId: integer("area_id").references(() => physicalSalesSowAreas.id, { onDelete: "cascade" }).notNull(),
  taskText: text("task_text").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const insertSowTaskSchema = createInsertSchema(physicalSalesSowTasks).omit({ id: true });
export type SowTask = typeof physicalSalesSowTasks.$inferSelect;
export type InsertSowTask = z.infer<typeof insertSowTaskSchema>;

export const DEFAULT_LEAD_COLUMNS = [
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
  "curator_name",
];

export const CLEANERS_COLUMNS = [
  "name", "phone", "email", "region", "status", "start_date", "pay_rate", "notes",
];

export const COMPLAINTS_COLUMNS = [
  "date", "account_building", "cleaner", "complaint_type", "severity",
  "description", "status", "resolution_notes",
];

export const ACCOUNTS_COLUMNS = [
  "name", "address", "city", "state", "zip", "frequency",
  "scope_notes", "price", "start_date", "status",
];

export const insertUserSchema = createInsertSchema(users).omit({ id: true, createdAt: true });
export const insertSectionSchema = createInsertSchema(sections).omit({ id: true, createdAt: true });
export const insertTableSchema = createInsertSchema(tables).omit({ id: true, createdAt: true });
export const insertRowSchema = createInsertSchema(rows).omit({ id: true, createdAt: true, updatedAt: true });
export const insertScreeningRuleSchema = createInsertSchema(screeningRules).omit({ id: true, createdAt: true });
export const insertColumnMappingSchema = createInsertSchema(columnMappings).omit({ id: true, createdAt: true });
export const insertPermissionSchema = createInsertSchema(permissions).omit({ id: true, createdAt: true });
export const insertAccountRequestSchema = createInsertSchema(accountRequests).omit({ id: true, createdAt: true, reviewedAt: true });
export const insertCollectionSchema = createInsertSchema(collections).omit({ id: true, createdAt: true });
export const insertCollectionSheetSchema = createInsertSchema(collectionSheets).omit({ id: true, createdAt: true });
export const insertCleaningJobSchema = createInsertSchema(cleaningJobs).omit({ id: true, createdAt: true, completedAt: true });
export const insertCleaningJobRowSchema = createInsertSchema(cleaningJobRows).omit({ id: true, createdAt: true });
export const insertBusinessTypeKeywordSchema = createInsertSchema(businessTypeKeywords).omit({ id: true, createdAt: true });
export const insertPartnerSchemaValidation = createInsertSchema(partners).omit({ id: true, createdAt: true, updatedAt: true });
export const insertComplaintSchemaValidation = createInsertSchema(complaints).omit({ id: true, createdAt: true, updatedAt: true });

export const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(6),
});

export const accountRequestFormSchema = z.object({
  username: z.string().min(3, "Username must be at least 3 characters"),
  name: z.string().min(1, "Full name is required"),
  position: z.string().min(1, "Position is required"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;
export type Section = typeof sections.$inferSelect;
export type InsertSection = z.infer<typeof insertSectionSchema>;
export type Table = typeof tables.$inferSelect;
export type InsertTable = z.infer<typeof insertTableSchema>;
export type Row = typeof rows.$inferSelect;
export type InsertRow = z.infer<typeof insertRowSchema>;
export type ScreeningRule = typeof screeningRules.$inferSelect;
export type InsertScreeningRule = z.infer<typeof insertScreeningRuleSchema>;
export type ColumnMapping = typeof columnMappings.$inferSelect;
export type InsertColumnMapping = z.infer<typeof insertColumnMappingSchema>;
export type Permission = typeof permissions.$inferSelect;
export type InsertPermission = z.infer<typeof insertPermissionSchema>;
export type AccountRequest = typeof accountRequests.$inferSelect;
export type InsertAccountRequest = z.infer<typeof insertAccountRequestSchema>;
export type Collection = typeof collections.$inferSelect;
export type InsertCollection = z.infer<typeof insertCollectionSchema>;
export type CollectionSheet = typeof collectionSheets.$inferSelect;
export type InsertCollectionSheet = z.infer<typeof insertCollectionSheetSchema>;
export type CleaningJob = typeof cleaningJobs.$inferSelect;
export type InsertCleaningJob = z.infer<typeof insertCleaningJobSchema>;
export type CleaningJobRow = typeof cleaningJobRows.$inferSelect;
export type InsertCleaningJobRow = z.infer<typeof insertCleaningJobRowSchema>;
export type BusinessTypeKeyword = typeof businessTypeKeywords.$inferSelect;
export type InsertBusinessTypeKeyword = z.infer<typeof insertBusinessTypeKeywordSchema>;

export const insertSalespersonProfileSchemaValidation = createInsertSchema(salespersonProfiles).omit({ id: true, createdAt: true, updatedAt: true });
export const insertWalkthroughSchemaValidation = createInsertSchema(physicalSalesWalkthroughs).omit({ id: true, createdAt: true, updatedAt: true, proposalGeneratedAt: true });

export const salesBookings = pgTable("sales_bookings", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  createdById: integer("created_by_id").references(() => users.id).notNull(),
  appSetterName: text("app_setter_name").notNull(),
  facilityName: text("facility_name").notNull(),
  facilityAddress: text("facility_address"),
  facilityType: text("facility_type"),
  facilityPhone: text("facility_phone"),
  facilityEmail: text("facility_email"),
  walkthroughDate: text("walkthrough_date").notNull(),
  walkthroughTime: text("walkthrough_time"),
  walkthroughTimezone: text("walkthrough_timezone").default("America/New_York"),
  pocName: text("poc_name"),
  pocPosition: text("poc_position"),
  reasonForBooking: text("reason_for_booking"),
  notes: text("notes"),
  status: text("booking_status").notNull().default("scheduled"),
  meetingOutcome: text("meeting_outcome"),
  outcomeNotes: text("outcome_notes"),
  outcomeMarkedAt: timestamp("outcome_marked_at"),
  outcomeMarkedBy: integer("outcome_marked_by").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertSalesBookingSchema = createInsertSchema(salesBookings).omit({ id: true, createdAt: true, updatedAt: true });
export type SalesBooking = typeof salesBookings.$inferSelect;
export type InsertSalesBooking = z.infer<typeof insertSalesBookingSchema>;

export const salesBookingRecordings = pgTable("sales_booking_recordings", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  bookingId: integer("booking_id").references(() => salesBookings.id, { onDelete: "cascade" }).notNull(),
  filename: text("filename").notNull(),
  originalName: text("original_name").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type SalesBookingRecording = typeof salesBookingRecordings.$inferSelect;

export const breakIns = pgTable("break_ins", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  date: text("date").notNull(),
  time: text("time"),
  managerName: text("manager_name").notNull(),
  accountId: integer("account_id").references(() => cleaningAccounts.id),
  locationName: text("location_name").notNull(),
  partnerId: integer("partner_id").references(() => partners.id),
  partnerName: text("partner_name").notNull(),
  notes: text("notes"),
  status: text("break_in_status").notNull().default("scheduled"),
  createdById: integer("created_by_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertBreakInSchema = createInsertSchema(breakIns).omit({ id: true, createdAt: true });
export type BreakIn = typeof breakIns.$inferSelect;
export type InsertBreakIn = z.infer<typeof insertBreakInSchema>;

export const nigerianTeamMembers = pgTable("nigerian_team_members", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id),
  name: text("name").notNull(),
  birthday: text("birthday"),
  address: text("address"),
  city: text("city"),
  state: text("state"),
  phone: text("phone"),
  email: text("email"),
  position: text("position"),
  salary: real("salary").notNull().default(0),
  startDate: text("start_date"),
  status: text("nigerian_member_status").notNull().default("active"),
  hierarchyLevel: text("hierarchy_level").notNull().default("agent"),
  notes: text("notes"),
  onboardingCompleted: boolean("onboarding_completed").notNull().default(false),
  isAppointmentSetterLeader: boolean("is_appointment_setter_leader").notNull().default(false),
  firedAt: timestamp("fired_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertNigerianTeamMemberSchema = createInsertSchema(nigerianTeamMembers).omit({ id: true, createdAt: true });
export type NigerianTeamMember = typeof nigerianTeamMembers.$inferSelect;
export type InsertNigerianTeamMember = z.infer<typeof insertNigerianTeamMemberSchema>;

export const misconductLogs = pgTable("misconduct_logs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  teamMemberId: integer("team_member_id").references(() => nigerianTeamMembers.id).notNull(),
  type: text("type").notNull(),
  description: text("description"),
  actionTaken: text("action_taken").notNull(),
  date: text("date").notNull(),
  loggedById: integer("logged_by_id").references(() => users.id).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertMisconductLogSchema = createInsertSchema(misconductLogs).omit({ id: true, createdAt: true });
export type MisconductLog = typeof misconductLogs.$inferSelect;
export type InsertMisconductLog = z.infer<typeof insertMisconductLogSchema>;

export const nigerianPayments = pgTable("nigerian_payments", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  paymentRegion: text("payment_region").notNull().default("nigerian"),
  recipientType: text("recipient_type").notNull().default("team_member"),
  teamMemberId: integer("team_member_id").references(() => nigerianTeamMembers.id),
  userId: integer("user_id").references(() => users.id),
  partnerId: integer("partner_id").references(() => partners.id),
  formerTeamMemberId: integer("former_team_member_id"),
  outsiderName: text("outsider_name"),
  amount: real("amount").notNull(),
  currency: text("currency").notNull().default("NGN"),
  reason: text("reason").notNull(),
  category: text("category").notNull().default("salary"),
  date: text("date").notNull(),
  receiptImage: text("receipt_image"),
  notes: text("notes"),
  loggedById: integer("logged_by_id").references(() => users.id).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertNigerianPaymentSchema = createInsertSchema(nigerianPayments).omit({ id: true, createdAt: true });
export type NigerianPayment = typeof nigerianPayments.$inferSelect;
export type InsertNigerianPayment = z.infer<typeof insertNigerianPaymentSchema>;

export const formerTeamMembers = pgTable("former_team_members", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull(),
  region: text("region").notNull().default("nigerian"),
  createdById: integer("created_by_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertFormerTeamMemberSchema = createInsertSchema(formerTeamMembers).omit({ id: true, createdAt: true });
export type FormerTeamMember = typeof formerTeamMembers.$inferSelect;
export type InsertFormerTeamMember = z.infer<typeof insertFormerTeamMemberSchema>;

export const partnerQuestionnaireStatusEnum = pgEnum("partner_questionnaire_status", ["draft", "submitted", "approved", "declined"]);

export const partnerQuestionnaires = pgTable("partner_questionnaires", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id).notNull().unique(),
  status: partnerQuestionnaireStatusEnum("status").notNull().default("draft"),
  serviceType: text("service_type"),
  companyOrIndividual: text("company_or_individual"),
  companyName: text("company_name"),
  mainEmail: text("main_email"),
  mainPhone: text("main_phone"),
  mailingAddress: text("mailing_address"),
  mailingZip: text("mailing_zip"),
  yearOfFormation: text("year_of_formation"),
  companyType: text("company_type"),
  cleaningStaffSize: text("cleaning_staff_size"),
  employeeType: text("employee_type"),
  startAvailability: text("start_availability"),
  servicesProvided: text("services_provided").array(),
  facilityTypes: text("facility_types").array(),
  township: text("township"),
  operatingDays: text("operating_days").array(),
  available247: boolean("available_247"),
  operatingHours: text("operating_hours"),
  mainContactName: text("main_contact_name"),
  mainContactPosition: text("main_contact_position"),
  mainContactPhone: text("main_contact_phone"),
  mainContactEmail: text("main_contact_email"),
  secondaryContactName: text("secondary_contact_name"),
  secondaryContactPosition: text("secondary_contact_position"),
  secondaryContactPhone: text("secondary_contact_phone"),
  secondaryContactEmail: text("secondary_contact_email"),
  references: text("references_text"),
  referencePhone: text("reference_phone"),
  driverLicenseFile: text("driver_license_file"),
  driverLicenseData: text("driver_license_data"),
  driverLicenseName: text("driver_license_name"),
  driverLicenseMime: text("driver_license_mime"),
  w9File: text("w9_file"),
  w9Data: text("w9_data"),
  w9Name: text("w9_name"),
  w9Mime: text("w9_mime"),
  insuranceFile: text("insurance_file"),
  insuranceData: text("insurance_data"),
  insuranceName: text("insurance_name"),
  insuranceMime: text("insurance_mime"),
  partnershipExpectations: text("partnership_expectations"),
  partnerId: integer("partner_id").references(() => partners.id),
  adminNotes: text("admin_notes"),
  submittedAt: timestamp("submitted_at"),
  reviewedAt: timestamp("reviewed_at"),
  reviewedBy: integer("reviewed_by").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertPartnerQuestionnaireSchema = createInsertSchema(partnerQuestionnaires).omit({ id: true, createdAt: true, updatedAt: true });
export type PartnerQuestionnaire = typeof partnerQuestionnaires.$inferSelect;
export type InsertPartnerQuestionnaire = z.infer<typeof insertPartnerQuestionnaireSchema>;

export const activityLogs = pgTable("activity_logs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id),
  userName: text("user_name").notNull(),
  action: text("action").notNull(),
  category: text("category").notNull(),
  targetType: text("target_type"),
  targetId: text("target_id"),
  targetName: text("target_name"),
  details: jsonb("details").$type<Record<string, any>>(),
  ipAddress: text("ip_address"),
  duration: integer("duration"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertActivityLogSchema = createInsertSchema(activityLogs).omit({ id: true, createdAt: true });
export type ActivityLog = typeof activityLogs.$inferSelect;
export type InsertActivityLog = z.infer<typeof insertActivityLogSchema>;

export const salesFollowUpCalls = pgTable("sales_follow_up_calls", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  createdById: integer("created_by_id").references(() => users.id),
  walkthroughId: integer("walkthrough_id").references(() => physicalSalesWalkthroughs.id),
  callDate: text("call_date").notNull(),
  calledPersonName: text("called_person_name"),
  spokeTo: text("spoke_to"),
  callNotes: text("call_notes"),
  callOutcome: text("call_outcome"),
  followUpNeeded: boolean("follow_up_needed").default(false),
  nextFollowUpDate: text("next_follow_up_date"),
  aiNotes: text("ai_notes"),
  aiNextSteps: text("ai_next_steps"),
  aiProcessing: boolean("ai_processing").default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertSalesFollowUpCallSchema = createInsertSchema(salesFollowUpCalls).omit({ id: true, createdAt: true, updatedAt: true });
export type SalesFollowUpCall = typeof salesFollowUpCalls.$inferSelect;
export type InsertSalesFollowUpCall = z.infer<typeof insertSalesFollowUpCallSchema>;

export const salesFollowUpRecordings = pgTable("sales_follow_up_recordings", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  callId: integer("call_id").references(() => salesFollowUpCalls.id, { onDelete: "cascade" }).notNull(),
  filename: text("filename").notNull(),
  originalName: text("original_name").notNull(),
  transcription: text("transcription"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type SalesFollowUpRecording = typeof salesFollowUpRecordings.$inferSelect;

export const nigerianFollowUpCalls = pgTable("nigerian_follow_up_calls", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  createdById: integer("created_by_id").references(() => users.id).notNull(),
  callDate: text("call_date").notNull(),
  contactName: text("contact_name").notNull(),
  contactPhone: text("contact_phone"),
  spokeTo: text("spoke_to"),
  callNotes: text("call_notes"),
  callOutcome: text("call_outcome"),
  followUpNeeded: boolean("follow_up_needed").default(true),
  nextFollowUpDate: text("next_follow_up_date"),
  leadSource: text("lead_source"),
  aiNotes: text("ai_notes"),
  aiNextSteps: text("ai_next_steps"),
  aiProcessing: boolean("ai_processing").default(false),
  callDurationSeconds: integer("call_duration_seconds"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertNigerianFollowUpCallSchema = createInsertSchema(nigerianFollowUpCalls).omit({ id: true, createdAt: true });
export type NigerianFollowUpCall = typeof nigerianFollowUpCalls.$inferSelect;
export type InsertNigerianFollowUpCall = z.infer<typeof insertNigerianFollowUpCallSchema>;

export const nigerianFollowUpRecordings = pgTable("nigerian_follow_up_recordings", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  callId: integer("call_id").references(() => nigerianFollowUpCalls.id, { onDelete: "cascade" }).notNull(),
  filename: text("filename").notNull(),
  originalName: text("original_name").notNull(),
  transcription: text("transcription"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type NigerianFollowUpRecording = typeof nigerianFollowUpRecordings.$inferSelect;

export const leaderCallReviews = pgTable("leader_call_reviews", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  leaderUserId: integer("leader_user_id").references(() => users.id).notNull(),
  callId: integer("call_id").references(() => nigerianFollowUpCalls.id, { onDelete: "cascade" }).notNull(),
  recordingId: integer("recording_id").references(() => nigerianFollowUpRecordings.id, { onDelete: "set null" }),
  listenDurationSeconds: integer("listen_duration_seconds").default(0).notNull(),
  feedback: text("feedback"),
  reviewedAt: timestamp("reviewed_at").defaultNow().notNull(),
});

export const insertLeaderCallReviewSchema = createInsertSchema(leaderCallReviews).omit({ id: true, reviewedAt: true });
export type LeaderCallReview = typeof leaderCallReviews.$inferSelect;
export type InsertLeaderCallReview = z.infer<typeof insertLeaderCallReviewSchema>;

export const opsCallLogs = pgTable("ops_call_logs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  createdById: integer("created_by_id").references(() => users.id),
  callDate: text("call_date").notNull(),
  callDirection: text("call_direction").notNull(),
  contactType: text("contact_type").notNull(),
  accountId: integer("account_id").references(() => cleaningAccounts.id),
  partnerId: integer("partner_id").references(() => partners.id),
  contactName: text("contact_name"),
  spokeTo: text("spoke_to"),
  callNature: text("call_nature"),
  callNotes: text("call_notes"),
  callOutcome: text("call_outcome"),
  aiNotes: text("ai_notes"),
  aiNextSteps: text("ai_next_steps"),
  aiProcessing: boolean("ai_processing").default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertOpsCallLogSchema = createInsertSchema(opsCallLogs).omit({ id: true, createdAt: true, updatedAt: true });
export type OpsCallLog = typeof opsCallLogs.$inferSelect;
export type InsertOpsCallLog = z.infer<typeof insertOpsCallLogSchema>;

export const opsCallRecordings = pgTable("ops_call_recordings", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  callLogId: integer("call_log_id").references(() => opsCallLogs.id, { onDelete: "cascade" }).notNull(),
  filename: text("filename").notNull(),
  originalName: text("original_name").notNull(),
  transcription: text("transcription"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type OpsCallRecording = typeof opsCallRecordings.$inferSelect;

export const finalWalkthroughs = pgTable("final_walkthroughs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  partnerId: integer("partner_id").references(() => partners.id, { onDelete: "cascade" }),
  assignedUserId: integer("assigned_user_id").references(() => users.id),
  accountId: integer("account_id").references(() => cleaningAccounts.id, { onDelete: "cascade" }).notNull(),
  filename: text("filename").notNull(),
  originalName: text("original_name").notNull(),
  notes: text("notes"),
  cleaningDurationMinutes: integer("cleaning_duration_minutes"),
  approvalStatus: text("approval_status"),
  reviewedById: integer("reviewed_by_id").references(() => users.id),
  reviewedAt: timestamp("reviewed_at"),
  reviewNotes: text("review_notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertFinalWalkthroughSchema = createInsertSchema(finalWalkthroughs).omit({ id: true, createdAt: true });
export type InsertFinalWalkthrough = z.infer<typeof insertFinalWalkthroughSchema>;
export type FinalWalkthrough = typeof finalWalkthroughs.$inferSelect;

export const partnerPackages = pgTable("partner_packages", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  accountId: integer("account_id").references(() => cleaningAccounts.id, { onDelete: "cascade" }).notNull(),
  videoTourFilename: text("video_tour_filename"),
  videoTourOriginalName: text("video_tour_original_name"),
  partnerAgreementFile: text("partner_agreement_file"),
  partnerAgreementOriginalName: text("partner_agreement_original_name"),
  keyHolderAgreementFile: text("key_holder_agreement_file"),
  keyHolderAgreementOriginalName: text("key_holder_agreement_original_name"),
  accountGraphicFile: text("account_graphic_file"),
  accountGraphicOriginalName: text("account_graphic_original_name"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertPartnerPackageSchema = createInsertSchema(partnerPackages).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertPartnerPackage = z.infer<typeof insertPartnerPackageSchema>;
export type PartnerPackage = typeof partnerPackages.$inferSelect;

export const partnerPackageCompletions = pgTable("partner_package_completions", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  partnerId: integer("partner_id").references(() => partners.id, { onDelete: "cascade" }).notNull(),
  accountId: integer("account_id").references(() => cleaningAccounts.id, { onDelete: "cascade" }).notNull(),
  videoWatched: boolean("video_watched").default(false).notNull(),
  videoWatchedAt: timestamp("video_watched_at"),
  graphicAcknowledged: boolean("graphic_acknowledged").default(false).notNull(),
  graphicAcknowledgedAt: timestamp("graphic_acknowledged_at"),
  partnerAgreementSigned: boolean("partner_agreement_signed").default(false).notNull(),
  partnerAgreementSignedName: text("partner_agreement_signed_name"),
  partnerAgreementSignature: text("partner_agreement_signature"),
  partnerAgreementSignedAt: timestamp("partner_agreement_signed_at"),
  keyHolderAgreementSigned: boolean("key_holder_agreement_signed").default(false).notNull(),
  keyHolderAgreementSignedName: text("key_holder_agreement_signed_name"),
  keyHolderAgreementSignature: text("key_holder_agreement_signature"),
  keyHolderAgreementSignedAt: timestamp("key_holder_agreement_signed_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPartnerPackageCompletionSchema = createInsertSchema(partnerPackageCompletions).omit({ id: true, createdAt: true });
export type InsertPartnerPackageCompletion = z.infer<typeof insertPartnerPackageCompletionSchema>;
export type PartnerPackageCompletion = typeof partnerPackageCompletions.$inferSelect;

export const qualityChecks = pgTable("quality_checks", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  accountId: integer("account_id").references(() => cleaningAccounts.id, { onDelete: "cascade" }).notNull(),
  partnerId: integer("partner_id").references(() => partners.id),
  inspectedById: integer("inspected_by_id").references(() => users.id).notNull(),
  inspectionDate: text("inspection_date").notNull(),
  overallRating: integer("overall_rating").notNull(),
  floors: text("floors").notNull().default("pass"),
  restrooms: text("restrooms").notNull().default("pass"),
  trash: text("trash").notNull().default("pass"),
  surfaces: text("surfaces").notNull().default("pass"),
  windows: text("windows").notNull().default("pass"),
  commonAreas: text("common_areas").notNull().default("pass"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertQualityCheckSchema = createInsertSchema(qualityChecks).omit({ id: true, createdAt: true });
export type InsertQualityCheck = z.infer<typeof insertQualityCheckSchema>;
export type QualityCheck = typeof qualityChecks.$inferSelect;

export const qualityCheckMedia = pgTable("quality_check_media", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  qualityCheckId: integer("quality_check_id").references(() => qualityChecks.id, { onDelete: "cascade" }).notNull(),
  filename: text("filename").notNull(),
  originalName: text("original_name").notNull(),
  mediaType: text("media_type").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertQualityCheckMediaSchema = createInsertSchema(qualityCheckMedia).omit({ id: true, createdAt: true });
export type InsertQualityCheckMedia = z.infer<typeof insertQualityCheckMediaSchema>;
export type QualityCheckMedia = typeof qualityCheckMedia.$inferSelect;

export const mirobrainConversations = pgTable("mirobrain_conversations", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id).notNull(),
  role: text("role").notNull(),
  content: text("content").notNull(),
  sessionId: text("session_id").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertMirobrainConversationSchema = createInsertSchema(mirobrainConversations).omit({ id: true, createdAt: true });
export type InsertMirobrainConversation = z.infer<typeof insertMirobrainConversationSchema>;
export type MirobrainConversation = typeof mirobrainConversations.$inferSelect;

export const mirobrainUsageLogs = pgTable("mirobrain_usage_logs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id).notNull(),
  userName: text("user_name").notNull(),
  sessionId: text("session_id").notNull(),
  query: text("query").notNull(),
  response: text("response").notNull(),
  attachmentNames: text("attachment_names").array(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertMirobrainUsageLogSchema = createInsertSchema(mirobrainUsageLogs).omit({ id: true, createdAt: true });
export type MirobrainUsageLog = typeof mirobrainUsageLogs.$inferSelect;

export const mirobrainKnowledge = pgTable("mirobrain_knowledge", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id).notNull(),
  userName: text("user_name").notNull(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  fileType: text("file_type").notNull(),
  summary: text("summary"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type MirobrainKnowledge = typeof mirobrainKnowledge.$inferSelect;

export const scrapeSessions = pgTable("scrape_sessions", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id).notNull(),
  state: text("state").notNull(),
  zipCode: text("zip_code").notNull(),
  businessType: text("business_type").notNull(),
  expandedKeywords: text("expanded_keywords").array().notNull(),
  totalResults: integer("total_results").default(0).notNull(),
  status: text("status").notNull().default("running"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertScrapeSessionSchema = createInsertSchema(scrapeSessions).omit({ id: true, createdAt: true });
export type InsertScrapeSession = z.infer<typeof insertScrapeSessionSchema>;
export type ScrapeSession = typeof scrapeSessions.$inferSelect;

export const scrapedLeads = pgTable("scraped_leads", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  sessionId: integer("session_id").references(() => scrapeSessions.id, { onDelete: "cascade" }).notNull(),
  businessName: text("business_name").notNull(),
  address: text("address"),
  city: text("city"),
  state: text("state"),
  zipCode: text("zip_code"),
  phone: text("phone"),
  email: text("email"),
  website: text("website"),
  dmName: text("dm_name"),
  instagram: text("instagram"),
  facebook: text("facebook"),
  linkedin: text("linkedin"),
  source: text("source").default("google_places"),
  placeId: text("place_id"),
  rating: real("rating"),
  totalRatings: integer("total_ratings"),
  businessStatus: text("business_status"),
  googleTypes: text("google_types"),
  qualityScore: integer("quality_score"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertScrapedLeadSchema = createInsertSchema(scrapedLeads).omit({ id: true, createdAt: true });
export type InsertScrapedLead = z.infer<typeof insertScrapedLeadSchema>;
export type ScrapedLead = typeof scrapedLeads.$inferSelect;

export const scrapeQueue = pgTable("scrape_queue", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id).notNull(),
  state: text("state").notNull(),
  zipCodes: text("zip_codes").array().notNull(),
  businessType: text("business_type").notNull(),
  status: text("status").notNull().default("pending"),
  priority: integer("priority").notNull().default(0),
  jobId: text("job_id"),
  sessionIds: integer("session_ids").array().default([]),
  totalResults: integer("total_results").default(0),
  error: text("error"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
});

export const insertScrapeQueueSchema = createInsertSchema(scrapeQueue).omit({ id: true, createdAt: true });
export type InsertScrapeQueue = z.infer<typeof insertScrapeQueueSchema>;
export type ScrapeQueueItem = typeof scrapeQueue.$inferSelect;

export const keywordFeedback = pgTable("keyword_feedback", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  businessType: text("business_type").notNull(),
  keyword: text("keyword").notNull(),
  useful: boolean("useful").notNull(),
  userId: integer("user_id").references(() => users.id).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const activeCleans = pgTable("active_cleans", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  partnerId: integer("partner_id").references(() => partners.id, { onDelete: "cascade" }),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
  accountId: integer("account_id").references(() => cleaningAccounts.id, { onDelete: "cascade" }).notNull(),
  startedAt: timestamp("started_at").defaultNow().notNull(),
  endedAt: timestamp("ended_at"),
  status: text("status").notNull().default("in_progress"),
});

export const insertActiveCleanSchema = createInsertSchema(activeCleans).omit({ id: true, startedAt: true });
export type InsertActiveClean = z.infer<typeof insertActiveCleanSchema>;
export type ActiveClean = typeof activeCleans.$inferSelect;

export const billingSchedules = pgTable("billing_schedules", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  accountId: integer("account_id").references(() => cleaningAccounts.id, { onDelete: "cascade" }).notNull(),
  amount: real("amount").notNull(),
  scheduleType: text("schedule_type").notNull(),
  scheduleDay: integer("schedule_day"),
  scheduleDayOfWeek: integer("schedule_day_of_week"),
  scheduleWeekOrdinal: text("schedule_week_ordinal"),
  stripePaymentMethodId: text("stripe_payment_method_id"),
  nextBillingDate: timestamp("next_billing_date"),
  lastBilledAt: timestamp("last_billed_at"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertBillingScheduleSchema = createInsertSchema(billingSchedules).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertBillingSchedule = z.infer<typeof insertBillingScheduleSchema>;
export type BillingSchedule = typeof billingSchedules.$inferSelect;

export const billingHistory = pgTable("billing_history", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  accountId: integer("account_id").references(() => cleaningAccounts.id, { onDelete: "cascade" }).notNull(),
  scheduleId: integer("schedule_id").references(() => billingSchedules.id, { onDelete: "set null" }),
  amount: real("amount").notNull(),
  status: text("status").notNull().default("pending"),
  stripeChargeId: text("stripe_charge_id"),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  failureReason: text("failure_reason"),
  notes: text("notes"),
  billedAt: timestamp("billed_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertBillingHistorySchema = createInsertSchema(billingHistory).omit({ id: true, createdAt: true });
export type InsertBillingHistory = z.infer<typeof insertBillingHistorySchema>;
export type BillingHistory = typeof billingHistory.$inferSelect;

export const chatConversations = pgTable("chat_conversations", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  partnerId: integer("partner_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  teamMemberId: integer("team_member_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  lastMessageAt: timestamp("last_message_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertChatConversationSchema = createInsertSchema(chatConversations).omit({ id: true, createdAt: true, lastMessageAt: true });
export type InsertChatConversation = z.infer<typeof insertChatConversationSchema>;
export type ChatConversation = typeof chatConversations.$inferSelect;

export const chatMessages = pgTable("chat_messages", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  conversationId: integer("conversation_id").references(() => chatConversations.id, { onDelete: "cascade" }).notNull(),
  senderId: integer("sender_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  content: text("content").notNull(),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertChatMessageSchema = createInsertSchema(chatMessages).omit({ id: true, createdAt: true, readAt: true });
export type InsertChatMessage = z.infer<typeof insertChatMessageSchema>;
export type ChatMessage = typeof chatMessages.$inferSelect;

export const chatDesignations = pgTable("chat_designations", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }).notNull().unique(),
  title: text("title").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertChatDesignationSchema = createInsertSchema(chatDesignations).omit({ id: true, createdAt: true });
export type InsertChatDesignation = z.infer<typeof insertChatDesignationSchema>;
export type ChatDesignation = typeof chatDesignations.$inferSelect;

export const notifications = pgTable("notifications", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  type: text("type").notNull(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  link: text("link"),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertNotificationSchema = createInsertSchema(notifications).omit({ id: true, createdAt: true, readAt: true });
export type InsertNotification = z.infer<typeof insertNotificationSchema>;
export type Notification = typeof notifications.$inferSelect;

export const salesCallAttempts = pgTable("sales_call_attempts", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  createdById: integer("created_by_id").references(() => users.id),
  walkthroughId: integer("walkthrough_id").references(() => physicalSalesWalkthroughs.id, { onDelete: "cascade" }).notNull(),
  attemptDate: text("attempt_date").notNull(),
  attemptTime: text("attempt_time"),
  notes: text("notes"),
  screenshotImage: text("screenshot_image"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertSalesCallAttemptSchema = createInsertSchema(salesCallAttempts).omit({ id: true, createdAt: true });
export type SalesCallAttempt = typeof salesCallAttempts.$inferSelect;
export type InsertSalesCallAttempt = z.infer<typeof insertSalesCallAttemptSchema>;

export const tasks = pgTable("tasks", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  title: text("title").notNull(),
  description: text("description"),
  createdById: integer("created_by_id").references(() => users.id).notNull(),
  assignedToId: integer("assigned_to_id").references(() => users.id).notNull(),
  teamType: text("team_type").notNull().default("us"),
  priority: text("priority").notNull().default("medium"),
  status: text("status").notNull().default("pending"),
  dueDate: text("due_date"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertTaskSchema = createInsertSchema(tasks).omit({ id: true, createdAt: true, completedAt: true });
export type Task = typeof tasks.$inferSelect;
export type InsertTask = z.infer<typeof insertTaskSchema>;

export const taskWatchers = pgTable("task_watchers", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  taskId: integer("task_id").references(() => tasks.id, { onDelete: "cascade" }).notNull(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
});

export const insertTaskWatcherSchema = createInsertSchema(taskWatchers).omit({ id: true });
export type TaskWatcher = typeof taskWatchers.$inferSelect;
export type InsertTaskWatcher = z.infer<typeof insertTaskWatcherSchema>;

export const ringcentralTokens = pgTable("ringcentral_tokens", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  rcUserId: text("rc_user_id"),
  rcExtensionId: text("rc_extension_id"),
  lastRefreshedAt: timestamp("last_refreshed_at"),
  needsReauth: boolean("needs_reauth").default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertRingcentralTokenSchema = createInsertSchema(ringcentralTokens).omit({ id: true, createdAt: true, updatedAt: true });
export type RingcentralToken = typeof ringcentralTokens.$inferSelect;
export type InsertRingcentralToken = z.infer<typeof insertRingcentralTokenSchema>;

export const ringcentralCallLogs = pgTable("ringcentral_call_logs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  rcCallId: text("rc_call_id").notNull().unique(),
  direction: text("direction").notNull(),
  callType: text("call_type"),
  fromNumber: text("from_number"),
  toNumber: text("to_number"),
  contactName: text("contact_name"),
  duration: integer("duration"),
  result: text("result"),
  recordingUrl: text("recording_url"),
  recordingId: text("recording_id"),
  startTime: timestamp("start_time"),
  linkedAccountId: integer("linked_account_id").references(() => cleaningAccounts.id),
  linkedPartnerId: integer("linked_partner_id").references(() => partners.id),
  linkedSetterId: integer("linked_setter_id").references(() => salesAppointmentMembers.id),
  linkedLeadSource: text("linked_lead_source"),
  notes: text("notes"),
  transcription: text("transcription"),
  aiNotes: text("ai_notes"),
  aiNextSteps: text("ai_next_steps"),
  aiProcessing: boolean("ai_processing").default(false),
  notificationSent: boolean("notification_sent").default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertRingcentralCallLogSchema = createInsertSchema(ringcentralCallLogs).omit({ id: true, createdAt: true });
export type RingcentralCallLog = typeof ringcentralCallLogs.$inferSelect;
export type InsertRingcentralCallLog = z.infer<typeof insertRingcentralCallLogSchema>;

export const ringcentralSmsLogs = pgTable("ringcentral_sms_logs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  rcMessageId: text("rc_message_id").notNull().unique(),
  direction: text("direction").notNull(),
  fromNumber: text("from_number"),
  toNumber: text("to_number"),
  contactName: text("contact_name"),
  messageText: text("message_text"),
  status: text("sms_status"),
  sentAt: timestamp("sent_at"),
  linkedLeadSource: text("linked_lead_source"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertRingcentralSmsLogSchema = createInsertSchema(ringcentralSmsLogs).omit({ id: true, createdAt: true });
export type RingcentralSmsLog = typeof ringcentralSmsLogs.$inferSelect;
export type InsertRingcentralSmsLog = z.infer<typeof insertRingcentralSmsLogSchema>;

export const ringcentralVoicemails = pgTable("ringcentral_voicemails", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  rcMessageId: text("rc_message_id").notNull().unique(),
  fromNumber: text("from_number"),
  fromName: text("from_name"),
  toNumber: text("to_number"),
  duration: integer("duration"),
  vmTranscription: text("vm_transcription"),
  readStatus: text("read_status"),
  receivedAt: timestamp("received_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertRingcentralVoicemailSchema = createInsertSchema(ringcentralVoicemails).omit({ id: true, createdAt: true });
export type RingcentralVoicemail = typeof ringcentralVoicemails.$inferSelect;
export type InsertRingcentralVoicemail = z.infer<typeof insertRingcentralVoicemailSchema>;

export const setterFeedback = pgTable("setter_feedback", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  fromUserId: integer("from_user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  toUserId: integer("to_user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  targetType: text("target_type").notNull(),
  targetId: integer("target_id").notNull(),
  feedback: text("feedback").notNull(),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertSetterFeedbackSchema = createInsertSchema(setterFeedback).omit({ id: true, createdAt: true, readAt: true });
export type SetterFeedback = typeof setterFeedback.$inferSelect;
export type InsertSetterFeedback = z.infer<typeof insertSetterFeedbackSchema>;

export const dailyReportAssignments = pgTable("daily_report_assignments", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  nigerianMemberId: integer("nigerian_member_id").references(() => nigerianTeamMembers.id, { onDelete: "cascade" }).notNull(),
  assignedBy: integer("assigned_by").references(() => users.id).notNull(),
  active: boolean("active").notNull().default(true),
  workDays: text("work_days").array(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertDailyReportAssignmentSchema = createInsertSchema(dailyReportAssignments).omit({ id: true, createdAt: true });
export type DailyReportAssignment = typeof dailyReportAssignments.$inferSelect;
export type InsertDailyReportAssignment = z.infer<typeof insertDailyReportAssignmentSchema>;

export const dailyReports = pgTable("daily_reports", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id).notNull(),
  nigerianMemberId: integer("nigerian_member_id").references(() => nigerianTeamMembers.id, { onDelete: "cascade" }).notNull(),
  reportDate: text("report_date").notNull(),
  content: text("content").notNull(),
  submittedAt: timestamp("submitted_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("daily_reports_member_date_idx").on(table.nigerianMemberId, table.reportDate),
]);

export const insertDailyReportSchema = createInsertSchema(dailyReports).omit({ id: true, createdAt: true, submittedAt: true });
export type DailyReport = typeof dailyReports.$inferSelect;
export type InsertDailyReport = z.infer<typeof insertDailyReportSchema>;

export const partnerNotificationPreferences = pgTable("partner_notification_preferences", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  eventType: text("event_type").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPartnerNotificationPreferenceSchema = createInsertSchema(partnerNotificationPreferences).omit({ id: true, createdAt: true });
export type PartnerNotificationPreference = typeof partnerNotificationPreferences.$inferSelect;
export type InsertPartnerNotificationPreference = z.infer<typeof insertPartnerNotificationPreferenceSchema>;

export const ringcentralFaxLogs = pgTable("ringcentral_fax_logs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  rcMessageId: text("rc_message_id").notNull().unique(),
  direction: text("direction").notNull(),
  fromNumber: text("from_number"),
  toNumber: text("to_number"),
  contactName: text("contact_name"),
  pageCount: integer("page_count"),
  coverPageText: text("cover_page_text"),
  status: text("fax_status"),
  resolution: text("resolution"),
  sentAt: timestamp("sent_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertRingcentralFaxLogSchema = createInsertSchema(ringcentralFaxLogs).omit({ id: true, createdAt: true });
export type RingcentralFaxLog = typeof ringcentralFaxLogs.$inferSelect;
export type InsertRingcentralFaxLog = z.infer<typeof insertRingcentralFaxLogSchema>;

export const hrInterviews = pgTable("hr_interviews", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  candidateName: text("candidate_name").notNull(),
  candidateAge: integer("candidate_age"),
  candidateGender: text("candidate_gender"),
  candidateCountry: text("candidate_country"),
  candidateCity: text("candidate_city"),
  candidateState: text("candidate_state"),
  candidatePhone: text("candidate_phone"),
  candidateEmail: text("candidate_email"),
  position: text("position"),
  filename: text("filename").notNull(),
  originalName: text("original_name").notNull(),
  notes: text("notes"),
  transcript: text("transcript"),
  aiSummary: text("ai_summary"),
  aiStatus: text("ai_status").default("pending").notNull(),
  aiError: text("ai_error"),
  uploadedById: integer("uploaded_by_id").references(() => users.id).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertHrInterviewSchema = createInsertSchema(hrInterviews).omit({ id: true, createdAt: true, aiStatus: true, aiError: true });
export type HrInterview = typeof hrInterviews.$inferSelect;
export type InsertHrInterview = z.infer<typeof insertHrInterviewSchema>;

export const userPreferences = pgTable("user_preferences", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }).notNull().unique(),
  notificationSoundEnabled: boolean("notification_sound_enabled").notNull().default(true),
  notificationSoundType: text("notification_sound_type").notNull().default("bell"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertUserPreferencesSchema = createInsertSchema(userPreferences).omit({ id: true, createdAt: true, updatedAt: true });
export type UserPreference = typeof userPreferences.$inferSelect;
export type InsertUserPreference = z.infer<typeof insertUserPreferencesSchema>;

export const screenerJobs = pgTable("screener_jobs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  jobTitle: text("job_title").notNull(),
  jobStatus: text("job_status").notNull().default("Active"),
  questionsSchema: jsonb("questions_schema").$type<{ index: number; question: string; fieldType?: string }[]>(),
  createdById: integer("created_by_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertScreenerJobSchema = createInsertSchema(screenerJobs).omit({ id: true, createdAt: true });
export type ScreenerJob = typeof screenerJobs.$inferSelect;
export type InsertScreenerJob = z.infer<typeof insertScreenerJobSchema>;

export const screenerRubrics = pgTable("screener_rubrics", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  jobId: integer("job_id").references(() => screenerJobs.id, { onDelete: "cascade" }).notNull(),
  rubricText: text("rubric_text").notNull(),
  rubricVersion: integer("rubric_version").notNull().default(1),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertScreenerRubricSchema = createInsertSchema(screenerRubrics).omit({ id: true, createdAt: true });
export type ScreenerRubric = typeof screenerRubrics.$inferSelect;
export type InsertScreenerRubric = z.infer<typeof insertScreenerRubricSchema>;

export const screenerBatches = pgTable("screener_batches", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  jobId: integer("job_id").references(() => screenerJobs.id, { onDelete: "cascade" }).notNull(),
  importedById: integer("imported_by_id").references(() => users.id),
  importedAt: timestamp("imported_at").defaultNow().notNull(),
  rowCount: integer("row_count").notNull().default(0),
  notes: text("notes"),
});

export const insertScreenerBatchSchema = createInsertSchema(screenerBatches).omit({ id: true, importedAt: true });
export type ScreenerBatch = typeof screenerBatches.$inferSelect;
export type InsertScreenerBatch = z.infer<typeof insertScreenerBatchSchema>;

export const screenerApplicants = pgTable("screener_applicants", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  jobId: integer("job_id").references(() => screenerJobs.id, { onDelete: "cascade" }).notNull(),
  batchId: integer("batch_id").references(() => screenerBatches.id, { onDelete: "cascade" }).notNull(),
  rawRowText: text("raw_row_text"),
  answersJson: jsonb("answers_json").$type<Record<string, string>>(),
  normalizedFields: jsonb("normalized_fields").$type<{ name?: string; email?: string; phone?: string; location?: string; gender?: string; age?: string; city?: string; state?: string }>(),
  ratingOverall: integer("rating_overall"),
  ratingReasoning: text("rating_reasoning"),
  rubricVersionUsed: integer("rubric_version_used"),
  status: text("status").notNull().default("New"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertScreenerApplicantSchema = createInsertSchema(screenerApplicants).omit({ id: true, createdAt: true });
export type ScreenerApplicant = typeof screenerApplicants.$inferSelect;
export type InsertScreenerApplicant = z.infer<typeof insertScreenerApplicantSchema>;

export const BREAK_IN_CHECKLIST_SECTIONS = [
  {
    key: "standards_expectations",
    title: "Standards & Expectations",
    items: [
      { key: "punctuality", label: "Arrives on time and ready to work" },
      { key: "uniform", label: "Proper uniform and appearance" },
      { key: "scope_of_work", label: "Reviewed scope of work for this account" },
      { key: "access_keys", label: "Access keys/codes provided and tested" },
      { key: "chemicals_equipment", label: "Correct chemicals and equipment identified" },
      { key: "photo_reporting", label: "Photo reporting procedures explained" },
      { key: "communication", label: "Communication protocols reviewed (app, phone, escalation)" },
      { key: "safety_procedures", label: "Safety procedures and emergency protocols covered" },
      { key: "client_expectations", label: "Client-specific expectations communicated" },
    ],
  },
  {
    key: "restroom_cleaning",
    title: "Restroom Cleaning Inspection",
    items: [
      { key: "toilets_urinals", label: "Toilets and urinals cleaned and sanitized" },
      { key: "sinks_counters", label: "Sinks and countertops cleaned" },
      { key: "mirrors", label: "Mirrors cleaned and streak-free" },
      { key: "floors_mopped", label: "Floors mopped and sanitized" },
      { key: "supplies_restocked", label: "Paper towels, toilet paper, soap restocked" },
      { key: "trash_emptied", label: "Trash emptied and liners replaced" },
      { key: "fixtures_wiped", label: "Fixtures and hardware wiped down" },
    ],
  },
  {
    key: "office_rooms",
    title: "Office Rooms & Work Areas",
    items: [
      { key: "desks_wiped", label: "Desks and work surfaces wiped down" },
      { key: "trash_emptied", label: "Trash cans emptied and liners replaced" },
      { key: "floors_vacuumed", label: "Floors vacuumed or mopped" },
      { key: "chairs_arranged", label: "Chairs pushed in and arranged" },
      { key: "electronics_dusted", label: "Electronics and monitors dusted (safely)" },
      { key: "windows_wiped", label: "Interior windows and glass cleaned" },
    ],
  },
  {
    key: "kitchen_break_room",
    title: "Staff Kitchen / Break Room",
    items: [
      { key: "counters_cleaned", label: "Counters and tables wiped and sanitized" },
      { key: "sink_cleaned", label: "Sink cleaned" },
      { key: "appliances_exterior", label: "Appliance exteriors wiped (microwave, fridge, etc.)" },
      { key: "floors_mopped", label: "Floors swept and mopped" },
      { key: "trash_emptied", label: "Trash emptied and liners replaced" },
    ],
  },
  {
    key: "reception_entrance",
    title: "Reception & Entrance Area",
    items: [
      { key: "lobby_clean", label: "Lobby area clean and presentable" },
      { key: "front_desk_wiped", label: "Front desk/reception wiped down" },
      { key: "glass_doors", label: "Glass doors and windows cleaned" },
      { key: "mats_vacuumed", label: "Entry mats vacuumed or cleaned" },
      { key: "floors_clean", label: "Floors swept/mopped/vacuumed" },
    ],
  },
  {
    key: "janitorial_closet",
    title: "Janitorial Closet / Equipment Check",
    items: [
      { key: "closet_organized", label: "Janitorial closet organized and clean" },
      { key: "equipment_condition", label: "Equipment in working condition (vacuum, mop, etc.)" },
      { key: "chemicals_stored", label: "Chemicals properly labeled and stored" },
      { key: "supplies_inventory", label: "Supply levels checked and noted" },
      { key: "mop_heads_clean", label: "Mop heads and cloths clean or replaced" },
    ],
  },
  {
    key: "final_walkthrough",
    title: "Final Quality Walkthrough",
    items: [
      { key: "independent_tasks", label: "Partner independently completes tasks" },
      { key: "quality_met", label: "Quality standards met" },
      { key: "minor_corrections", label: "Minor corrections needed" },
      { key: "approved_solo", label: "Approved to clean solo" },
    ],
  },
] as const;

export type BreakInChecklistResponse = {
  checked: boolean;
  note?: string;
  timestampChecked?: string;
};

export type BreakInFeedback = {
  professionalism?: number;
  communication?: number;
  coachability?: number;
  attentionToDetail?: number;
  speedUrgency?: number;
  strengths?: string;
  concerns?: string;
  nextSteps?: string;
};

export const breakInSessions = pgTable("break_in_sessions", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  trainerUserId: integer("trainer_user_id").references(() => users.id).notNull(),
  partnerId: integer("partner_id").references(() => partners.id).notNull(),
  accountId: integer("account_id").references(() => cleaningAccounts.id).notNull(),
  dateStarted: text("date_started").notNull(),
  dateCompleted: text("date_completed"),
  status: text("status").notNull().default("Draft"),
  overallResult: text("overall_result"),
  approvedForSolo: boolean("approved_for_solo").default(false),
  trainerSignatureName: text("trainer_signature_name"),
  approvedDate: text("approved_date"),
  generalNotes: text("general_notes"),
  responsesJson: jsonb("responses_json").$type<Record<string, Record<string, BreakInChecklistResponse>>>(),
  feedbackJson: jsonb("feedback_json").$type<BreakInFeedback>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertBreakInSessionSchema = createInsertSchema(breakInSessions).omit({ id: true, createdAt: true, updatedAt: true });
export type BreakInSession = typeof breakInSessions.$inferSelect;
export type InsertBreakInSession = z.infer<typeof insertBreakInSessionSchema>;
