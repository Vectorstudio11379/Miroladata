import { db } from "./db";
import { eq, and, sql, desc, asc, count, or, inArray } from "drizzle-orm";
import {
  users, sections, tables, rows, screeningRules, columnMappings, permissions, accountRequests,
  collections, collectionSheets, cleaningJobs, cleaningJobRows, businessTypeKeywords, cleaningAccounts,
  partners, complaints, salesAppointmentMembers, salesAppointmentDailyStats,
  salespersonProfiles, physicalSalesWalkthroughs, physicalSalesSowAreas, physicalSalesSowTasks,
  salesBookings, salesBookingRecordings, breakIns, nigerianTeamMembers, activityLogs, walkthroughHistory,
  type User, type InsertUser,
  type Section, type InsertSection,
  type Table, type InsertTable,
  type Row, type InsertRow,
  type ScreeningRule, type InsertScreeningRule,
  type ColumnMapping, type InsertColumnMapping,
  type Permission, type InsertPermission,
  type AccountRequest, type InsertAccountRequest,
  type Collection, type InsertCollection,
  type CollectionSheet, type InsertCollectionSheet,
  type CleaningJob, type InsertCleaningJob,
  type CleaningJobRow, type InsertCleaningJobRow,
  type BusinessTypeKeyword, type InsertBusinessTypeKeyword,
  type CleaningAccount, type InsertCleaningAccount,
  type Partner, type InsertPartner,
  type Complaint, type InsertComplaint,
  type SalesAppointmentMember, type InsertSalesAppointmentMember,
  type SalesAppointmentDailyStats, type InsertSalesAppointmentDailyStats,
  type SalespersonProfile, type InsertSalespersonProfile,
  type Walkthrough, type InsertWalkthrough,
  type SowArea, type InsertSowArea,
  type SowTask, type InsertSowTask,
  type SalesBooking, type InsertSalesBooking,
  type SalesBookingRecording,
  type BreakIn, type InsertBreakIn,
  type NigerianTeamMember, type InsertNigerianTeamMember,
  type PartnerQuestionnaire, type InsertPartnerQuestionnaire,
  partnerQuestionnaires,
  type ActivityLog, type InsertActivityLog,
  type WalkthroughHistoryEntry, type InsertWalkthroughHistory,
  salesFollowUpCalls, salesFollowUpRecordings, opsCallLogs, opsCallRecordings,
  type SalesFollowUpCall, type InsertSalesFollowUpCall, type SalesFollowUpRecording,
  type OpsCallLog, type InsertOpsCallLog, type OpsCallRecording,
  nigerianFollowUpCalls, nigerianFollowUpRecordings, leaderCallReviews,
  type NigerianFollowUpCall, type InsertNigerianFollowUpCall, type NigerianFollowUpRecording,
  type LeaderCallReview, type InsertLeaderCallReview,
  finalWalkthroughs,
  type FinalWalkthrough, type InsertFinalWalkthrough,
  partnerPackages,
  type PartnerPackage, type InsertPartnerPackage,
  partnerPackageCompletions,
  type PartnerPackageCompletion, type InsertPartnerPackageCompletion,
  mirobrainConversations,
  type MirobrainConversation,
  misconductLogs,
  type MisconductLog, type InsertMisconductLog,
  nigerianPayments,
  type NigerianPayment, type InsertNigerianPayment,
  formerTeamMembers,
  type FormerTeamMember, type InsertFormerTeamMember,
  qualityChecks, qualityCheckMedia,
  type QualityCheck, type InsertQualityCheck,
  type QualityCheckMedia, type InsertQualityCheckMedia,
  scrapeSessions, scrapedLeads, keywordFeedback, scrapeQueue,
  type ScrapeSession, type InsertScrapeSession,
  type ScrapedLead, type InsertScrapedLead,
  type ScrapeQueueItem, type InsertScrapeQueue,
  DEFAULT_LEAD_COLUMNS,
  activeCleans,
  type ActiveClean, type InsertActiveClean,
  chatConversations, chatMessages, chatDesignations,
  type ChatConversation, type InsertChatConversation,
  type ChatMessage, type InsertChatMessage,
  type ChatDesignation, type InsertChatDesignation,
  notifications,
  type Notification, type InsertNotification,
  salesCallAttempts,
  type SalesCallAttempt, type InsertSalesCallAttempt,
  tasks, taskWatchers,
  type Task, type InsertTask,
  type TaskWatcher, type InsertTaskWatcher,
  ringcentralTokens, ringcentralCallLogs, ringcentralSmsLogs, ringcentralFaxLogs,
  type RingcentralToken, type InsertRingcentralToken,
  type RingcentralCallLog, type InsertRingcentralCallLog,
  type RingcentralSmsLog, type InsertRingcentralSmsLog,
  type RingcentralFaxLog, type InsertRingcentralFaxLog,
  dailyReports, dailyReportAssignments,
  type DailyReport, type InsertDailyReport,
  type DailyReportAssignment, type InsertDailyReportAssignment,
  partnerNotificationPreferences,
  type PartnerNotificationPreference, type InsertPartnerNotificationPreference,
  hrInterviews,
  type HrInterview, type InsertHrInterview,
  userPreferences,
  type UserPreference, type InsertUserPreference,
  screenerJobs, screenerRubrics, screenerBatches, screenerApplicants,
  type ScreenerJob, type InsertScreenerJob,
  type ScreenerRubric, type InsertScreenerRubric,
  type ScreenerBatch, type InsertScreenerBatch,
  type ScreenerApplicant, type InsertScreenerApplicant,
  breakInSessions,
  type BreakInSession, type InsertBreakInSession,
} from "@shared/schema";
import bcrypt from "bcryptjs";

export interface IStorage {
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  getAllUsers(): Promise<User[]>;
  getFiredUsers(): Promise<User[]>;
  updateUserRole(id: number, role: string): Promise<User | undefined>;
  fireUser(id: number, permissionsSnapshot: any): Promise<User | undefined>;
  reinstateUser(id: number): Promise<{ user: User; permissions: any } | undefined>;
  deleteUser(id: number): Promise<void>;

  createAccountRequest(req: InsertAccountRequest): Promise<AccountRequest>;
  getAccountRequests(status?: string): Promise<AccountRequest[]>;
  getAccountRequest(id: number): Promise<AccountRequest | undefined>;
  updateAccountRequest(id: number, data: Partial<AccountRequest>): Promise<AccountRequest | undefined>;

  getSections(): Promise<Section[]>;
  getSectionsByType(sectionType: string): Promise<Section[]>;
  getSection(id: number): Promise<Section | undefined>;
  createSection(section: InsertSection): Promise<Section>;
  updateSection(id: number, data: Partial<InsertSection>): Promise<Section | undefined>;

  getTablesBySection(sectionId: number): Promise<Table[]>;
  getTable(id: number): Promise<Table | undefined>;
  createTable(table: InsertTable): Promise<Table>;
  updateTable(id: number, data: Partial<InsertTable>): Promise<Table | undefined>;
  deleteTable(id: number): Promise<void>;
  getAllDataSheetTables(): Promise<Table[]>;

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

  getRulesByTable(tableId: number): Promise<ScreeningRule[]>;
  createRule(rule: InsertScreeningRule): Promise<ScreeningRule>;
  deleteRule(id: number): Promise<void>;

  getColumnMapping(tableId: number): Promise<ColumnMapping | undefined>;
  saveColumnMapping(mapping: InsertColumnMapping): Promise<ColumnMapping>;

  getPermissionsByUser(userId: number): Promise<Permission[]>;
  getPermission(userId: number, sectionId?: number, tableId?: number, subsection?: string): Promise<Permission | undefined>;
  setPermission(perm: InsertPermission): Promise<Permission>;
  deletePermissionsByUser(userId: number): Promise<void>;

  getCollections(): Promise<Collection[]>;
  getCollectionsByType(collectionType: string): Promise<Collection[]>;
  getCollection(id: number): Promise<Collection | undefined>;
  createCollection(collection: InsertCollection): Promise<Collection>;
  updateCollection(id: number, data: Partial<InsertCollection>): Promise<Collection | undefined>;
  deleteCollection(id: number): Promise<void>;

  getCollectionSheets(collectionId: number): Promise<Table[]>;
  addSheetToCollection(collectionId: number, tableId: number, sortOrder?: number): Promise<CollectionSheet>;
  removeSheetFromCollection(collectionId: number, tableId: number): Promise<void>;
  getCollectionsForSheet(tableId: number): Promise<Collection[]>;

  getStats(userId?: number, isAdmin?: boolean): Promise<{
    totalSections: number;
    totalTables: number;
    totalRows: number;
    cleanRows: number;
    flaggedRows: number;
  }>;

  createCleaningJob(job: InsertCleaningJob): Promise<CleaningJob>;
  getCleaningJobs(userId?: number): Promise<CleaningJob[]>;
  getCleaningJob(id: number): Promise<CleaningJob | undefined>;
  updateCleaningJob(id: number, data: Partial<CleaningJob>): Promise<CleaningJob | undefined>;
  deleteCleaningJob(id: number): Promise<void>;
  createCleaningJobRowsBatch(rowsData: InsertCleaningJobRow[]): Promise<CleaningJobRow[]>;
  getCleaningJobRows(jobId: number, options: { status?: string; bucket?: string; page: number; pageSize: number }): Promise<{ rows: CleaningJobRow[]; total: number }>;
  getCleaningJobBucketCounts(jobId: number): Promise<{ clean: number; flagged: number; wrongState: number; duplicates: number; wrongBusiness: number }>;
  getAllCleaningJobRows(jobId: number): Promise<CleaningJobRow[]>;
  updateCleaningJobRow(id: number, data: Partial<CleaningJobRow>): Promise<CleaningJobRow | undefined>;
  deleteCleaningJobRows(jobId: number): Promise<void>;
  deleteCleaningJobRow(jobId: number, rowId: number): Promise<void>;
  deleteCleaningJobRowsByBucket(jobId: number, bucket: string): Promise<number>;

  getBusinessTypeKeywords(): Promise<BusinessTypeKeyword[]>;
  getBusinessTypeKeyword(businessType: string): Promise<BusinessTypeKeyword | undefined>;
  upsertBusinessTypeKeyword(data: InsertBusinessTypeKeyword): Promise<BusinessTypeKeyword>;
  deleteBusinessTypeKeyword(id: number): Promise<void>;

  getCleaningAccounts(): Promise<CleaningAccount[]>;
  getCleaningAccount(id: number): Promise<CleaningAccount | undefined>;
  findCleaningAccountByNameAndAddress(name: string, address: string): Promise<CleaningAccount | undefined>;
  createCleaningAccount(data: InsertCleaningAccount): Promise<CleaningAccount>;
  updateCleaningAccount(id: number, data: Partial<CleaningAccount>): Promise<CleaningAccount | undefined>;
  deleteCleaningAccount(id: number): Promise<void>;

  getPartners(): Promise<Partner[]>;
  getPartner(id: number): Promise<Partner | undefined>;
  createPartner(data: InsertPartner): Promise<Partner>;
  updatePartner(id: number, data: Partial<Partner>): Promise<Partner | undefined>;
  deletePartner(id: number): Promise<void>;

  getComplaints(): Promise<Complaint[]>;
  getComplaint(id: number): Promise<Complaint | undefined>;
  createComplaint(data: InsertComplaint): Promise<Complaint>;
  updateComplaint(id: number, data: Partial<Complaint>): Promise<Complaint | undefined>;
  deleteComplaint(id: number): Promise<void>;

  getSalesAppointmentMembers(): Promise<SalesAppointmentMember[]>;
  getSalesAppointmentMember(id: number): Promise<SalesAppointmentMember | undefined>;
  createSalesAppointmentMember(data: InsertSalesAppointmentMember): Promise<SalesAppointmentMember>;
  updateSalesAppointmentMember(id: number, data: Partial<SalesAppointmentMember>): Promise<SalesAppointmentMember | undefined>;
  deleteSalesAppointmentMember(id: number): Promise<void>;

  getSalesAppointmentDailyStats(dateFrom: string, dateTo: string): Promise<SalesAppointmentDailyStats[]>;
  getAllSalesAppointmentDailyStats(): Promise<SalesAppointmentDailyStats[]>;
  upsertSalesAppointmentDailyStats(data: InsertSalesAppointmentDailyStats): Promise<SalesAppointmentDailyStats>;
  upsertSalesAppointmentDailyStatsBatch(data: InsertSalesAppointmentDailyStats[]): Promise<SalesAppointmentDailyStats[]>;
  patchSalesAppointmentDailyStat(memberId: number, date: string, field: string, value: number): Promise<SalesAppointmentDailyStats>;
  deleteSalesAppointmentDailyStats(id: number): Promise<void>;

  getSalespersonProfile(userId: number): Promise<SalespersonProfile | undefined>;
  getSalespersonProfiles(): Promise<SalespersonProfile[]>;
  upsertSalespersonProfile(data: InsertSalespersonProfile): Promise<SalespersonProfile>;
  updateSalespersonProfile(id: number, data: Partial<SalespersonProfile>): Promise<SalespersonProfile | undefined>;
  deleteSalespersonProfile(id: number): Promise<void>;

  getWalkthroughs(filters?: { status?: string; search?: string; salespersonUserId?: number }): Promise<Walkthrough[]>;
  getWalkthrough(id: number): Promise<Walkthrough | undefined>;
  getWalkthroughByShareToken(token: string): Promise<Walkthrough | undefined>;
  createWalkthrough(data: InsertWalkthrough): Promise<Walkthrough>;
  updateWalkthrough(id: number, data: Partial<Walkthrough>): Promise<Walkthrough | undefined>;
  deleteWalkthrough(id: number): Promise<void>;

  createWalkthroughHistory(data: InsertWalkthroughHistory): Promise<WalkthroughHistoryEntry>;
  getWalkthroughHistory(walkthroughId: number): Promise<WalkthroughHistoryEntry[]>;

  getSowAreasByWalkthrough(walkthroughId: number): Promise<SowArea[]>;
  createSowArea(data: InsertSowArea): Promise<SowArea>;
  updateSowArea(id: number, data: Partial<SowArea>): Promise<SowArea | undefined>;
  deleteSowArea(id: number): Promise<void>;

  getSowTasksByArea(areaId: number): Promise<SowTask[]>;
  createSowTask(data: InsertSowTask): Promise<SowTask>;
  updateSowTask(id: number, data: Partial<SowTask>): Promise<SowTask | undefined>;
  deleteSowTask(id: number): Promise<void>;

  getSalesBookings(): Promise<SalesBooking[]>;
  getSalesBooking(id: number): Promise<SalesBooking | undefined>;
  createSalesBooking(data: InsertSalesBooking): Promise<SalesBooking>;
  updateSalesBooking(id: number, data: Partial<SalesBooking>): Promise<SalesBooking | undefined>;
  deleteSalesBooking(id: number): Promise<void>;
  getSalesBookingRecordings(bookingId: number): Promise<SalesBookingRecording[]>;
  createSalesBookingRecording(bookingId: number, filename: string, originalName: string): Promise<SalesBookingRecording>;
  deleteSalesBookingRecording(id: number): Promise<SalesBookingRecording | undefined>;

  getBreakIns(): Promise<BreakIn[]>;
  getBreakIn(id: number): Promise<BreakIn | undefined>;
  createBreakIn(data: InsertBreakIn): Promise<BreakIn>;
  updateBreakIn(id: number, data: Partial<InsertBreakIn>): Promise<BreakIn | undefined>;
  deleteBreakIn(id: number): Promise<void>;

  getNigerianTeamMembers(): Promise<NigerianTeamMember[]>;
  getFiredNigerianTeamMembers(): Promise<NigerianTeamMember[]>;
  getNigerianTeamMember(id: number): Promise<NigerianTeamMember | undefined>;
  getNigerianTeamMemberByUserId(userId: number): Promise<NigerianTeamMember | undefined>;
  createNigerianTeamMember(data: InsertNigerianTeamMember): Promise<NigerianTeamMember>;
  updateNigerianTeamMember(id: number, data: Partial<InsertNigerianTeamMember>): Promise<NigerianTeamMember | undefined>;
  deleteNigerianTeamMember(id: number): Promise<void>;
  fireNigerianTeamMember(id: number): Promise<NigerianTeamMember | undefined>;
  reinstateNigerianTeamMember(id: number): Promise<NigerianTeamMember | undefined>;

  getPartnerQuestionnaireByUserId(userId: number): Promise<PartnerQuestionnaire | undefined>;
  getPartnerQuestionnaire(id: number): Promise<PartnerQuestionnaire | undefined>;
  getPartnerQuestionnaires(status?: string): Promise<PartnerQuestionnaire[]>;
  createPartnerQuestionnaire(data: InsertPartnerQuestionnaire): Promise<PartnerQuestionnaire>;
  updatePartnerQuestionnaire(id: number, data: Partial<PartnerQuestionnaire>): Promise<PartnerQuestionnaire | undefined>;
  deletePartnerQuestionnaire(id: number): Promise<void>;

  createSalesFollowUpCall(data: InsertSalesFollowUpCall): Promise<SalesFollowUpCall>;
  getSalesFollowUpCalls(filters?: { createdById?: number; walkthroughId?: number }): Promise<SalesFollowUpCall[]>;
  getSalesFollowUpCall(id: number): Promise<SalesFollowUpCall | undefined>;
  updateSalesFollowUpCall(id: number, data: Partial<SalesFollowUpCall>): Promise<SalesFollowUpCall | undefined>;
  deleteSalesFollowUpCall(id: number): Promise<void>;
  createSalesFollowUpRecording(data: { callId: number; filename: string; originalName: string }): Promise<SalesFollowUpRecording>;
  getSalesFollowUpRecordings(callId: number): Promise<SalesFollowUpRecording[]>;
  getSalesFollowUpRecording(id: number): Promise<SalesFollowUpRecording | undefined>;
  updateSalesFollowUpRecording(id: number, data: Partial<SalesFollowUpRecording>): Promise<void>;
  deleteSalesFollowUpRecording(id: number): Promise<void>;

  createNigerianFollowUpCall(data: InsertNigerianFollowUpCall): Promise<NigerianFollowUpCall>;
  getNigerianFollowUpCalls(filters?: { createdById?: number }): Promise<NigerianFollowUpCall[]>;
  getNigerianFollowUpCall(id: number): Promise<NigerianFollowUpCall | undefined>;
  updateNigerianFollowUpCall(id: number, data: Partial<NigerianFollowUpCall>): Promise<NigerianFollowUpCall | undefined>;
  deleteNigerianFollowUpCall(id: number): Promise<void>;
  createNigerianFollowUpRecording(data: { callId: number; filename: string; originalName: string }): Promise<NigerianFollowUpRecording>;
  getNigerianFollowUpRecordings(callId: number): Promise<NigerianFollowUpRecording[]>;
  getNigerianFollowUpRecording(id: number): Promise<NigerianFollowUpRecording | undefined>;
  updateNigerianFollowUpRecording(id: number, data: Partial<NigerianFollowUpRecording>): Promise<void>;

  createLeaderCallReview(data: InsertLeaderCallReview): Promise<LeaderCallReview>;
  getLeaderCallReviews(filters?: { leaderUserId?: number; callId?: number }): Promise<LeaderCallReview[]>;
  getLeaderCallReviewsByCall(callId: number): Promise<LeaderCallReview[]>;

  createOpsCallLog(data: InsertOpsCallLog): Promise<OpsCallLog>;
  getOpsCallLogs(filters?: { contactType?: string; accountId?: number; partnerId?: number; callDirection?: string; createdById?: number }): Promise<OpsCallLog[]>;
  getOpsCallLog(id: number): Promise<OpsCallLog | undefined>;
  updateOpsCallLog(id: number, data: Partial<OpsCallLog>): Promise<OpsCallLog | undefined>;
  deleteOpsCallLog(id: number): Promise<void>;
  createOpsCallRecording(data: { callLogId: number; filename: string; originalName: string }): Promise<OpsCallRecording>;
  getOpsCallRecordings(callLogId: number): Promise<OpsCallRecording[]>;
  getOpsCallRecording(id: number): Promise<OpsCallRecording | undefined>;
  updateOpsCallRecording(id: number, data: Partial<OpsCallRecording>): Promise<void>;
  deleteOpsCallRecording(id: number): Promise<void>;

  createActivityLog(data: InsertActivityLog): Promise<ActivityLog>;
  getActivityLogs(filters: {
    userId?: number;
    action?: string;
    category?: string;
    targetType?: string;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
    page: number;
    limit: number;
    sort?: "asc" | "desc";
  }): Promise<{ logs: ActivityLog[]; total: number }>;
  getActivityLogStats(dateFrom?: string, dateTo?: string): Promise<any>;

  createFinalWalkthrough(data: InsertFinalWalkthrough): Promise<FinalWalkthrough>;
  getFinalWalkthroughs(filters?: { partnerId?: number; accountId?: number }): Promise<FinalWalkthrough[]>;
  getFinalWalkthrough(id: number): Promise<FinalWalkthrough | undefined>;
  deleteFinalWalkthrough(id: number): Promise<void>;

  createActiveClean(data: { partnerId?: number; userId?: number; accountId: number }): Promise<ActiveClean>;
  getActiveClean(partnerId: number, accountId: number): Promise<ActiveClean | undefined>;
  getActiveCleansByPartner(partnerId: number): Promise<ActiveClean[]>;
  getActiveCleanByUser(userId: number, accountId: number): Promise<ActiveClean | undefined>;
  getActiveCleansByUser(userId: number): Promise<ActiveClean[]>;
  endActiveClean(id: number): Promise<ActiveClean | undefined>;

  getPartnerPackage(accountId: number): Promise<PartnerPackage | undefined>;
  upsertPartnerPackage(accountId: number, data: Partial<InsertPartnerPackage>): Promise<PartnerPackage>;
  deletePartnerPackage(accountId: number): Promise<void>;
  getPartnerPackageCompletion(partnerId: number, accountId: number): Promise<PartnerPackageCompletion | undefined>;
  getPartnerPackageCompletions(partnerId: number): Promise<PartnerPackageCompletion[]>;
  upsertPartnerPackageCompletion(partnerId: number, accountId: number, data: Partial<InsertPartnerPackageCompletion>): Promise<PartnerPackageCompletion>;

  saveMirobrainMessage(userId: number, role: string, content: string, sessionId: string): Promise<MirobrainConversation>;
  getMirobrainHistory(userId: number, limit?: number): Promise<MirobrainConversation[]>;
  getMirobrainSessionMessages(userId: number, sessionId: string): Promise<MirobrainConversation[]>;
  deleteMirobrainHistory(userId: number): Promise<void>;

  createMisconductLog(data: InsertMisconductLog): Promise<MisconductLog>;
  getMisconductLogs(filters?: { teamMemberId?: number }): Promise<MisconductLog[]>;
  deleteMisconductLog(id: number): Promise<void>;

  createNigerianPayment(data: InsertNigerianPayment): Promise<NigerianPayment>;
  getNigerianPayments(filters?: { teamMemberId?: number; recipientType?: string; category?: string; paymentRegion?: string }): Promise<NigerianPayment[]>;
  getNigerianPayment(id: number): Promise<NigerianPayment | undefined>;
  deleteNigerianPayment(id: number): Promise<void>;

  getFormerTeamMembers(): Promise<FormerTeamMember[]>;
  createFormerTeamMember(data: InsertFormerTeamMember): Promise<FormerTeamMember>;
  deleteFormerTeamMember(id: number): Promise<void>;

  createQualityCheck(data: InsertQualityCheck): Promise<QualityCheck>;
  getQualityChecks(filters?: { accountId?: number; partnerId?: number }): Promise<QualityCheck[]>;
  getQualityCheck(id: number): Promise<QualityCheck | undefined>;
  deleteQualityCheck(id: number): Promise<void>;
  createQualityCheckMedia(data: InsertQualityCheckMedia): Promise<QualityCheckMedia>;
  getQualityCheckMedia(qualityCheckId: number): Promise<QualityCheckMedia[]>;
  getQualityCheckMediaItem(id: number): Promise<QualityCheckMedia | undefined>;
  deleteQualityCheckMedia(id: number): Promise<void>;

  createScrapeSession(data: InsertScrapeSession): Promise<ScrapeSession>;
  getScrapeSession(id: number): Promise<ScrapeSession | undefined>;
  getScrapeSessions(userId?: number): Promise<ScrapeSession[]>;
  updateScrapeSession(id: number, data: Partial<ScrapeSession>): Promise<ScrapeSession | undefined>;
  deleteScrapeSession(id: number): Promise<void>;
  createScrapedLead(data: InsertScrapedLead): Promise<ScrapedLead>;
  createScrapedLeads(data: InsertScrapedLead[]): Promise<ScrapedLead[]>;
  getScrapedLeads(sessionId: number): Promise<ScrapedLead[]>;
  getKeywordFeedback(businessType: string): Promise<{ keyword: string; useful: boolean }[]>;
  createKeywordFeedback(data: { businessType: string; keyword: string; useful: boolean; userId: number }): Promise<void>;

  createScrapeQueueItem(data: InsertScrapeQueue): Promise<ScrapeQueueItem>;
  getScrapeQueueItems(userId: number): Promise<ScrapeQueueItem[]>;
  getScrapeQueueItem(id: number): Promise<ScrapeQueueItem | undefined>;
  updateScrapeQueueItem(id: number, data: Partial<ScrapeQueueItem>): Promise<ScrapeQueueItem | undefined>;
  deleteScrapeQueueItem(id: number): Promise<void>;
  getNextPendingScrapeQueueItem(userId: number): Promise<ScrapeQueueItem | undefined>;

  getChatConversation(id: number): Promise<ChatConversation | undefined>;
  getChatConversationByParticipants(partnerId: number, teamMemberId: number): Promise<ChatConversation | undefined>;
  getChatConversationsByUser(userId: number): Promise<ChatConversation[]>;
  createChatConversation(data: InsertChatConversation): Promise<ChatConversation>;

  getChatMessages(conversationId: number, limit?: number, beforeId?: number): Promise<ChatMessage[]>;
  createChatMessage(data: InsertChatMessage): Promise<ChatMessage>;
  markMessagesRead(conversationId: number, userId: number): Promise<void>;
  getUnreadCounts(userId: number): Promise<{ conversationId: number; count: number }[]>;

  getChatDesignations(): Promise<ChatDesignation[]>;
  getChatDesignation(userId: number): Promise<ChatDesignation | undefined>;
  createChatDesignation(data: InsertChatDesignation): Promise<ChatDesignation>;
  deleteChatDesignation(userId: number): Promise<void>;

  getNotifications(userId: number, limit?: number): Promise<Notification[]>;
  getUnreadNotificationCount(userId: number): Promise<number>;
  createNotification(data: InsertNotification): Promise<Notification>;
  markNotificationRead(id: number, userId: number): Promise<void>;
  markAllNotificationsRead(userId: number): Promise<void>;

  createSalesCallAttempt(data: InsertSalesCallAttempt): Promise<SalesCallAttempt>;
  getSalesCallAttempts(walkthroughId?: number): Promise<SalesCallAttempt[]>;
  deleteSalesCallAttempt(id: number): Promise<void>;

  createTask(data: InsertTask): Promise<Task>;
  getTaskById(id: number): Promise<Task | undefined>;
  getTasksByAssignee(userId: number): Promise<Task[]>;
  getTasksByCreator(userId: number): Promise<Task[]>;
  getAllTasks(): Promise<Task[]>;
  getPendingTasksByAssignee(userId: number): Promise<Task[]>;
  updateTask(id: number, data: Partial<Task>): Promise<Task | undefined>;
  deleteTask(id: number): Promise<void>;
  addTaskWatchers(taskId: number, userIds: number[]): Promise<TaskWatcher[]>;
  getTaskWatchers(taskId: number): Promise<TaskWatcher[]>;
  removeTaskWatcher(taskId: number, userId: number): Promise<void>;
  clearTaskWatchers(taskId: number): Promise<void>;

  getRcTokenByUserId(userId: number): Promise<RingcentralToken | undefined>;
  deleteRcToken(userId: number): Promise<void>;
  getRcCallLogs(userId: number): Promise<RingcentralCallLog[]>;
  getRcSmsLogs(userId: number): Promise<RingcentralSmsLog[]>;
  getRcFaxLogs(userId: number): Promise<RingcentralFaxLog[]>;
  createRcFaxLog(data: InsertRingcentralFaxLog): Promise<RingcentralFaxLog>;
  getAllRcCallLogs(): Promise<RingcentralCallLog[]>;
  getAllRcSmsLogs(): Promise<RingcentralSmsLog[]>;

  getDailyReports(filters?: { nigerianMemberId?: number; dateFrom?: string; dateTo?: string; month?: number; year?: number }): Promise<DailyReport[]>;
  getDailyReport(id: number): Promise<DailyReport | undefined>;
  createDailyReport(data: InsertDailyReport): Promise<DailyReport>;
  getDailyReportByDateAndMember(nigerianMemberId: number, reportDate: string): Promise<DailyReport | undefined>;
  getDailyReportAssignments(): Promise<DailyReportAssignment[]>;
  createDailyReportAssignment(data: InsertDailyReportAssignment): Promise<DailyReportAssignment>;
  updateDailyReportAssignment(id: number, data: Partial<DailyReportAssignment>): Promise<DailyReportAssignment | undefined>;
  getDailyReportAssignmentByMember(nigerianMemberId: number): Promise<DailyReportAssignment | undefined>;

  getPartnerNotificationPreferences(): Promise<PartnerNotificationPreference[]>;
  getPartnerNotificationPreferencesByEvent(eventType: string): Promise<PartnerNotificationPreference[]>;
  createPartnerNotificationPreference(data: InsertPartnerNotificationPreference): Promise<PartnerNotificationPreference>;
  deletePartnerNotificationPreference(id: number): Promise<void>;
  updateFinalWalkthroughReview(id: number, data: { approvalStatus: string; reviewedById: number; reviewedAt: Date; reviewNotes?: string }): Promise<FinalWalkthrough | undefined>;

  createHrInterview(data: InsertHrInterview): Promise<HrInterview>;
  getHrInterviews(): Promise<HrInterview[]>;
  getHrInterview(id: number): Promise<HrInterview | undefined>;
  getHrInterviewsByStatus(statuses: string[]): Promise<HrInterview[]>;
  updateHrInterview(id: number, data: Partial<HrInterview>): Promise<HrInterview | undefined>;
  deleteHrInterview(id: number): Promise<void>;

  getUserPreferences(userId: number): Promise<UserPreference | undefined>;
  upsertUserPreferences(userId: number, data: Partial<InsertUserPreference>): Promise<UserPreference>;

  getScreenerJobs(): Promise<ScreenerJob[]>;
  getScreenerJob(id: number): Promise<ScreenerJob | undefined>;
  createScreenerJob(data: InsertScreenerJob): Promise<ScreenerJob>;
  updateScreenerJob(id: number, data: Partial<ScreenerJob>): Promise<ScreenerJob | undefined>;
  deleteScreenerJob(id: number): Promise<void>;
  getScreenerRubrics(jobId: number): Promise<ScreenerRubric[]>;
  getLatestRubric(jobId: number): Promise<ScreenerRubric | undefined>;
  createScreenerRubric(data: InsertScreenerRubric): Promise<ScreenerRubric>;
  getScreenerBatches(jobId: number): Promise<ScreenerBatch[]>;
  createScreenerBatch(data: InsertScreenerBatch): Promise<ScreenerBatch>;
  getScreenerApplicants(jobId: number, filters?: Record<string, any>): Promise<ScreenerApplicant[]>;
  getScreenerApplicant(id: number): Promise<ScreenerApplicant | undefined>;
  createScreenerApplicant(data: InsertScreenerApplicant): Promise<ScreenerApplicant>;
  updateScreenerApplicant(id: number, data: Partial<ScreenerApplicant>): Promise<ScreenerApplicant | undefined>;
  getAllScreenerApplicants(filters?: Record<string, any>): Promise<(ScreenerApplicant & { jobTitle?: string })[]>;
  findDuplicateApplicants(jobId: number, email?: string, phone?: string): Promise<ScreenerApplicant[]>;
  getScreenerJobApplicantCount(jobId: number): Promise<number>;

  getBreakInSessions(filters?: Record<string, any>): Promise<BreakInSession[]>;
  getBreakInSession(id: number): Promise<BreakInSession | undefined>;
  createBreakInSession(data: InsertBreakInSession): Promise<BreakInSession>;
  updateBreakInSession(id: number, data: Partial<BreakInSession>): Promise<BreakInSession | undefined>;
  deleteBreakInSession(id: number): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(sql`lower(${users.username}) = lower(${username})`);
    return user;
  }

  async createUser(user: InsertUser): Promise<User> {
    const hashedPassword = await bcrypt.hash(user.password, 10);
    const [created] = await db.insert(users).values({ ...user, password: hashedPassword }).returning();
    return created;
  }

  async getAllUsers(): Promise<User[]> {
    return db.select().from(users).where(sql`${users.firedAt} IS NULL`).orderBy(users.createdAt);
  }

  async getFiredUsers(): Promise<User[]> {
    return db.select().from(users).where(sql`${users.firedAt} IS NOT NULL`).orderBy(desc(users.firedAt));
  }

  async updateUserRole(id: number, role: string): Promise<User | undefined> {
    const [updated] = await db.update(users).set({ role: role as any }).where(eq(users.id, id)).returning();
    return updated;
  }

  async fireUser(id: number, permissionsSnapshot: any): Promise<User | undefined> {
    const [updated] = await db.update(users).set({
      firedAt: new Date(),
      firedPermissionsSnapshot: permissionsSnapshot,
    }).where(eq(users.id, id)).returning();
    if (updated) {
      await db.delete(permissions).where(eq(permissions.userId, id));
    }
    return updated;
  }

  async reinstateUser(id: number): Promise<{ user: User; permissions: any } | undefined> {
    const user = await this.getUser(id);
    if (!user || !user.firedAt) return undefined;
    const snapshot = user.firedPermissionsSnapshot;
    const [updated] = await db.update(users).set({
      firedAt: null,
      firedPermissionsSnapshot: null,
    }).where(eq(users.id, id)).returning();
    return updated ? { user: updated, permissions: snapshot } : undefined;
  }

  async deleteUser(id: number): Promise<void> {
    await db.delete(activityLogs).where(eq(activityLogs.userId, id));

    await db.delete(partnerQuestionnaires).where(eq(partnerQuestionnaires.userId, id));
    await db.delete(nigerianTeamMembers).where(eq(nigerianTeamMembers.userId, id));
    await db.delete(permissions).where(eq(permissions.userId, id));

    await db.update(accountRequests).set({ reviewedBy: null }).where(eq(accountRequests.reviewedBy, id));

    await db.update(sections).set({ createdById: null }).where(eq(sections.createdById, id));
    await db.update(collections).set({ createdById: null }).where(eq(collections.createdById, id));
    await db.update(cleaningJobs).set({ createdById: null }).where(eq(cleaningJobs.createdById, id));
    await db.update(cleaningAccounts).set({ createdById: null }).where(eq(cleaningAccounts.createdById, id));
    await db.delete(partners).where(eq(partners.userId, id));
    await db.update(partners).set({ createdById: null }).where(eq(partners.createdById, id));
    await db.update(complaints).set({ createdById: null }).where(eq(complaints.createdById, id));
    await db.update(breakIns).set({ createdById: null }).where(eq(breakIns.createdById, id));

    const walkthroughs = await db.select({ id: physicalSalesWalkthroughs.id }).from(physicalSalesWalkthroughs).where(eq(physicalSalesWalkthroughs.salespersonUserId, id));
    for (const wt of walkthroughs) {
      await db.delete(walkthroughHistory).where(eq(walkthroughHistory.walkthroughId, wt.id));
      await db.delete(physicalSalesSowAreas).where(eq(physicalSalesSowAreas.walkthroughId, wt.id));
    }
    await db.delete(physicalSalesWalkthroughs).where(eq(physicalSalesWalkthroughs.salespersonUserId, id));
    await db.delete(salespersonProfiles).where(eq(salespersonProfiles.userId, id));

    const bookings = await db.select({ id: salesBookings.id }).from(salesBookings).where(eq(salesBookings.createdById, id));
    for (const b of bookings) {
      await db.delete(salesBookingRecordings).where(eq(salesBookingRecordings.bookingId, b.id));
    }
    await db.delete(salesBookings).where(eq(salesBookings.createdById, id));

    await db.delete(users).where(eq(users.id, id));
  }

  async createAccountRequest(req: InsertAccountRequest): Promise<AccountRequest> {
    const hashedPassword = await bcrypt.hash(req.password, 10);
    const [created] = await db.insert(accountRequests).values({ ...req, password: hashedPassword }).returning();
    return created;
  }

  async getAccountRequests(status?: string): Promise<AccountRequest[]> {
    if (status) {
      return db.select().from(accountRequests).where(eq(accountRequests.status, status as any)).orderBy(desc(accountRequests.createdAt));
    }
    return db.select().from(accountRequests).orderBy(desc(accountRequests.createdAt));
  }

  async getAccountRequest(id: number): Promise<AccountRequest | undefined> {
    const [req] = await db.select().from(accountRequests).where(eq(accountRequests.id, id));
    return req;
  }

  async updateAccountRequest(id: number, data: Partial<AccountRequest>): Promise<AccountRequest | undefined> {
    const [updated] = await db.update(accountRequests).set(data as any).where(eq(accountRequests.id, id)).returning();
    return updated;
  }

  async getSections(): Promise<Section[]> {
    return db.select().from(sections).orderBy(sections.createdAt);
  }

  async getSectionsByType(sectionType: string): Promise<Section[]> {
    return db.select().from(sections).where(eq(sections.sectionType, sectionType as any)).orderBy(sections.createdAt);
  }

  async getSection(id: number): Promise<Section | undefined> {
    const [section] = await db.select().from(sections).where(eq(sections.id, id));
    return section;
  }

  async createSection(section: InsertSection): Promise<Section> {
    const [created] = await db.insert(sections).values(section).returning();
    return created;
  }

  async updateSection(id: number, data: Partial<InsertSection>): Promise<Section | undefined> {
    const [updated] = await db.update(sections).set(data).where(eq(sections.id, id)).returning();
    return updated;
  }

  async getTablesBySection(sectionId: number): Promise<Table[]> {
    return db.select().from(tables).where(eq(tables.sectionId, sectionId)).orderBy(tables.createdAt);
  }

  async getTable(id: number): Promise<Table | undefined> {
    const [table] = await db.select().from(tables).where(eq(tables.id, id));
    return table;
  }

  async createTable(table: InsertTable): Promise<Table> {
    const [created] = await db.insert(tables).values({
      ...table,
      columns: table.columns || DEFAULT_LEAD_COLUMNS,
    }).returning();
    return created;
  }

  async updateTable(id: number, data: Partial<InsertTable>): Promise<Table | undefined> {
    const [updated] = await db.update(tables).set(data).where(eq(tables.id, id)).returning();
    return updated;
  }

  async deleteTable(id: number): Promise<void> {
    await db.delete(rows).where(eq(rows.tableId, id));
    await db.delete(screeningRules).where(eq(screeningRules.tableId, id));
    await db.delete(collectionSheets).where(eq(collectionSheets.tableId, id));
    await db.delete(tables).where(eq(tables.id, id));
  }

  async getAllDataSheetTables(): Promise<Table[]> {
    const dataSections = await this.getSectionsByType("DATA_SHEETS");
    if (dataSections.length === 0) return [];
    const sectionIds = dataSections.map(s => s.id);
    const allTables: Table[] = [];
    for (const sid of sectionIds) {
      const t = await this.getTablesBySection(sid);
      allTables.push(...t);
    }
    return allTables;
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

    if (options.search) {
      conditions.push(sql`${rows.data}::text ILIKE ${'%' + options.search + '%'}`);
    }

    const where = conditions.length === 1 ? conditions[0] : and(...conditions);

    const [countResult] = await db.select({ count: count() }).from(rows).where(where!);
    const total = countResult?.count || 0;
    const offset = (options.page - 1) * options.pageSize;

    const result = await db.select().from(rows).where(where!).orderBy(rows.id).limit(options.pageSize).offset(offset);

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

  async getRulesByTable(tableId: number): Promise<ScreeningRule[]> {
    return db.select().from(screeningRules).where(eq(screeningRules.tableId, tableId)).orderBy(screeningRules.createdAt);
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

  async getPermissionsByUser(userId: number): Promise<Permission[]> {
    return db.select().from(permissions).where(eq(permissions.userId, userId));
  }

  async getPermission(userId: number, sectionId?: number, tableId?: number, subsection?: string): Promise<Permission | undefined> {
    if (tableId) {
      const [perm] = await db.select().from(permissions).where(
        and(eq(permissions.userId, userId), eq(permissions.tableId, tableId))
      );
      return perm;
    }
    if (sectionId && subsection) {
      const [perm] = await db.select().from(permissions).where(
        and(eq(permissions.userId, userId), eq(permissions.sectionId, sectionId), eq(permissions.subsection, subsection), sql`${permissions.tableId} IS NULL`)
      );
      return perm;
    }
    if (sectionId) {
      const [perm] = await db.select().from(permissions).where(
        and(eq(permissions.userId, userId), eq(permissions.sectionId, sectionId), sql`${permissions.tableId} IS NULL`, sql`${permissions.subsection} IS NULL`)
      );
      return perm;
    }
    return undefined;
  }

  async setPermission(perm: InsertPermission): Promise<Permission> {
    if (perm.tableId) {
      const existing = await this.getPermission(perm.userId, undefined, perm.tableId);
      if (existing) {
        const [updated] = await db.update(permissions).set({ accessLevel: perm.accessLevel }).where(eq(permissions.id, existing.id)).returning();
        return updated;
      }
    } else if (perm.sectionId && perm.subsection) {
      const existing = await this.getPermission(perm.userId, perm.sectionId, undefined, perm.subsection);
      if (existing) {
        const [updated] = await db.update(permissions).set({ accessLevel: perm.accessLevel }).where(eq(permissions.id, existing.id)).returning();
        return updated;
      }
    } else if (perm.sectionId) {
      const existing = await this.getPermission(perm.userId, perm.sectionId);
      if (existing) {
        const [updated] = await db.update(permissions).set({ accessLevel: perm.accessLevel }).where(eq(permissions.id, existing.id)).returning();
        return updated;
      }
    }
    const [created] = await db.insert(permissions).values(perm).returning();
    return created;
  }

  async deletePermissionsByUser(userId: number): Promise<void> {
    await db.delete(permissions).where(eq(permissions.userId, userId));
  }

  async getCollections(): Promise<Collection[]> {
    return db.select().from(collections).orderBy(collections.createdAt);
  }

  async getCollectionsByType(collectionType: string): Promise<Collection[]> {
    return db.select().from(collections).where(eq(collections.collectionType, collectionType as any)).orderBy(collections.name);
  }

  async getCollection(id: number): Promise<Collection | undefined> {
    const [collection] = await db.select().from(collections).where(eq(collections.id, id));
    return collection;
  }

  async createCollection(collection: InsertCollection): Promise<Collection> {
    const [created] = await db.insert(collections).values(collection).returning();
    return created;
  }

  async updateCollection(id: number, data: Partial<InsertCollection>): Promise<Collection | undefined> {
    const [updated] = await db.update(collections).set(data).where(eq(collections.id, id)).returning();
    return updated;
  }

  async deleteCollection(id: number): Promise<void> {
    await db.delete(collections).where(eq(collections.id, id));
  }

  async getCollectionSheets(collectionId: number): Promise<Table[]> {
    const links = await db.select().from(collectionSheets).where(eq(collectionSheets.collectionId, collectionId)).orderBy(collectionSheets.sortOrder);
    if (links.length === 0) return [];
    const tableIds = links.map(l => l.tableId);
    const result = await db.select().from(tables).where(sql`${tables.id} IN (${sql.join(tableIds.map(id => sql`${id}`), sql`, `)})`);
    const orderMap = new Map(links.map(l => [l.tableId, l.sortOrder ?? 0]));
    return result.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
  }

  async addSheetToCollection(collectionId: number, tableId: number, sortOrder?: number): Promise<CollectionSheet> {
    const [created] = await db.insert(collectionSheets).values({ collectionId, tableId, sortOrder: sortOrder ?? 0 }).returning();
    return created;
  }

  async removeSheetFromCollection(collectionId: number, tableId: number): Promise<void> {
    await db.delete(collectionSheets).where(and(eq(collectionSheets.collectionId, collectionId), eq(collectionSheets.tableId, tableId)));
  }

  async getCollectionsForSheet(tableId: number): Promise<Collection[]> {
    const links = await db.select().from(collectionSheets).where(eq(collectionSheets.tableId, tableId));
    if (links.length === 0) return [];
    const collectionIds = links.map(l => l.collectionId);
    return db.select().from(collections).where(sql`${collections.id} IN (${sql.join(collectionIds.map(id => sql`${id}`), sql`, `)})`);
  }

  async getStats(userId?: number, isAdmin?: boolean): Promise<{
    totalSections: number;
    totalTables: number;
    totalRows: number;
    cleanRows: number;
    flaggedRows: number;
  }> {
    const [sectionCount] = await db.select({ count: count() }).from(sections);
    const [tableCount] = await db.select({ count: count() }).from(tables);
    const [totalRowCount] = await db.select({ count: count() }).from(rows);
    const [cleanCount] = await db.select({ count: count() }).from(rows).where(eq(rows.status, "clean"));
    const [flaggedCount] = await db.select({ count: count() }).from(rows).where(eq(rows.status, "flagged"));

    return {
      totalSections: Number(sectionCount?.count || 0),
      totalTables: Number(tableCount?.count || 0),
      totalRows: Number(totalRowCount?.count || 0),
      cleanRows: Number(cleanCount?.count || 0),
      flaggedRows: Number(flaggedCount?.count || 0),
    };
  }
  async createCleaningJob(job: InsertCleaningJob): Promise<CleaningJob> {
    const [created] = await db.insert(cleaningJobs).values(job as any).returning();
    return created;
  }

  async getCleaningJobs(userId?: number): Promise<CleaningJob[]> {
    if (userId) {
      return db.select().from(cleaningJobs).where(eq(cleaningJobs.createdById, userId)).orderBy(desc(cleaningJobs.createdAt));
    }
    return db.select().from(cleaningJobs).orderBy(desc(cleaningJobs.createdAt));
  }

  async getCleaningJob(id: number): Promise<CleaningJob | undefined> {
    const [job] = await db.select().from(cleaningJobs).where(eq(cleaningJobs.id, id));
    return job;
  }

  async updateCleaningJob(id: number, data: Partial<CleaningJob>): Promise<CleaningJob | undefined> {
    const [updated] = await db.update(cleaningJobs).set(data as any).where(eq(cleaningJobs.id, id)).returning();
    return updated;
  }

  async deleteCleaningJob(id: number): Promise<void> {
    await db.delete(cleaningJobRows).where(eq(cleaningJobRows.jobId, id));
    await db.delete(cleaningJobs).where(eq(cleaningJobs.id, id));
  }

  async createCleaningJobRowsBatch(rowsData: InsertCleaningJobRow[]): Promise<CleaningJobRow[]> {
    if (rowsData.length === 0) return [];
    const BATCH_SIZE = 500;
    const allCreated: CleaningJobRow[] = [];
    for (let i = 0; i < rowsData.length; i += BATCH_SIZE) {
      const batch = rowsData.slice(i, i + BATCH_SIZE);
      const created = await db.insert(cleaningJobRows).values(batch as any[]).returning();
      allCreated.push(...created);
    }
    return allCreated;
  }

  async getCleaningJobRows(jobId: number, options: { status?: string; bucket?: string; page: number; pageSize: number }): Promise<{ rows: CleaningJobRow[]; total: number }> {
    const conditions = [eq(cleaningJobRows.jobId, jobId)];
    if (options.status) {
      conditions.push(eq(cleaningJobRows.resultStatus, options.status as any));
    }

    let baseQuery = db.select().from(cleaningJobRows).where(and(...conditions));
    let countQuery = db.select({ count: count() }).from(cleaningJobRows).where(and(...conditions));

    if (options.bucket) {
      let bucketFilter;
      if (options.bucket === "wrong_business_type") {
        bucketFilter = sql`EXISTS (SELECT 1 FROM jsonb_array_elements(${cleaningJobRows.reasons}) AS r WHERE r->>'type' IN ('wrong_business_type', 'needs_review_business_type'))`;
      } else {
        bucketFilter = sql`EXISTS (SELECT 1 FROM jsonb_array_elements(${cleaningJobRows.reasons}) AS r WHERE r->>'type' LIKE ${options.bucket + '%'})`;
      }
      baseQuery = db.select().from(cleaningJobRows).where(and(...conditions, bucketFilter));
      countQuery = db.select({ count: count() }).from(cleaningJobRows).where(and(...conditions, bucketFilter));
    }

    const [totalResult] = await countQuery;
    const total = Number(totalResult?.count || 0);

    const offset = (options.page - 1) * options.pageSize;
    let rowBucketFilter;
    if (options.bucket === "wrong_business_type") {
      rowBucketFilter = sql`EXISTS (SELECT 1 FROM jsonb_array_elements(${cleaningJobRows.reasons}) AS r WHERE r->>'type' IN ('wrong_business_type', 'needs_review_business_type'))`;
    } else if (options.bucket) {
      rowBucketFilter = sql`EXISTS (SELECT 1 FROM jsonb_array_elements(${cleaningJobRows.reasons}) AS r WHERE r->>'type' LIKE ${options.bucket + '%'})`;
    }
    const resultRows = await db.select().from(cleaningJobRows)
      .where(rowBucketFilter
        ? and(...conditions, rowBucketFilter)
        : and(...conditions))
      .limit(options.pageSize).offset(offset).orderBy(cleaningJobRows.id);

    return { rows: resultRows, total };
  }

  async getCleaningJobBucketCounts(jobId: number): Promise<{ clean: number; flagged: number; wrongState: number; duplicates: number; wrongBusiness: number }> {
    const baseCondition = eq(cleaningJobRows.jobId, jobId);

    const [cleanResult] = await db.select({ count: count() }).from(cleaningJobRows)
      .where(and(baseCondition, eq(cleaningJobRows.resultStatus, "clean")));
    const [flaggedResult] = await db.select({ count: count() }).from(cleaningJobRows)
      .where(and(baseCondition, eq(cleaningJobRows.resultStatus, "flagged")));

    const wrongStateFilter = sql`EXISTS (SELECT 1 FROM jsonb_array_elements(${cleaningJobRows.reasons}) AS r WHERE r->>'type' LIKE 'wrong_state%')`;
    const [wrongStateResult] = await db.select({ count: count() }).from(cleaningJobRows)
      .where(and(baseCondition, eq(cleaningJobRows.resultStatus, "flagged"), wrongStateFilter));

    const duplicateFilter = sql`EXISTS (SELECT 1 FROM jsonb_array_elements(${cleaningJobRows.reasons}) AS r WHERE r->>'type' LIKE '%duplicate%')`;
    const [duplicateResult] = await db.select({ count: count() }).from(cleaningJobRows)
      .where(and(baseCondition, eq(cleaningJobRows.resultStatus, "flagged"), duplicateFilter));

    const wrongBizFilter = sql`EXISTS (SELECT 1 FROM jsonb_array_elements(${cleaningJobRows.reasons}) AS r WHERE r->>'type' IN ('wrong_business_type', 'needs_review_business_type'))`;
    const [wrongBizResult] = await db.select({ count: count() }).from(cleaningJobRows)
      .where(and(baseCondition, eq(cleaningJobRows.resultStatus, "flagged"), wrongBizFilter));

    return {
      clean: Number(cleanResult?.count || 0),
      flagged: Number(flaggedResult?.count || 0),
      wrongState: Number(wrongStateResult?.count || 0),
      duplicates: Number(duplicateResult?.count || 0),
      wrongBusiness: Number(wrongBizResult?.count || 0),
    };
  }

  async getAllCleaningJobRows(jobId: number): Promise<CleaningJobRow[]> {
    return db.select().from(cleaningJobRows).where(eq(cleaningJobRows.jobId, jobId)).orderBy(cleaningJobRows.id);
  }

  async updateCleaningJobRow(id: number, data: Partial<CleaningJobRow>): Promise<CleaningJobRow | undefined> {
    const [updated] = await db.update(cleaningJobRows).set(data as any).where(eq(cleaningJobRows.id, id)).returning();
    return updated;
  }

  async deleteCleaningJobRows(jobId: number): Promise<void> {
    await db.delete(cleaningJobRows).where(eq(cleaningJobRows.jobId, jobId));
  }

  async deleteCleaningJobRow(jobId: number, rowId: number): Promise<void> {
    await db.delete(cleaningJobRows).where(and(eq(cleaningJobRows.id, rowId), eq(cleaningJobRows.jobId, jobId)));
  }

  async deleteCleaningJobRowsByBucket(jobId: number, bucket: string): Promise<number> {
    const baseCondition = eq(cleaningJobRows.jobId, jobId);

    if (bucket === "flagged") {
      const result = await db.delete(cleaningJobRows)
        .where(and(baseCondition, eq(cleaningJobRows.resultStatus, "flagged")))
        .returning({ id: cleaningJobRows.id });
      return result.length;
    }

    let bucketFilter;
    if (bucket === "wrong_business_type") {
      bucketFilter = sql`EXISTS (SELECT 1 FROM jsonb_array_elements(${cleaningJobRows.reasons}) AS r WHERE r->>'type' IN ('wrong_business_type', 'needs_review_business_type'))`;
    } else if (bucket === "wrong_state") {
      bucketFilter = sql`EXISTS (SELECT 1 FROM jsonb_array_elements(${cleaningJobRows.reasons}) AS r WHERE r->>'type' LIKE 'wrong_state%')`;
    } else if (bucket === "duplicate") {
      bucketFilter = sql`EXISTS (SELECT 1 FROM jsonb_array_elements(${cleaningJobRows.reasons}) AS r WHERE r->>'type' LIKE '%duplicate%')`;
    } else {
      return 0;
    }

    const result = await db.delete(cleaningJobRows)
      .where(and(baseCondition, eq(cleaningJobRows.resultStatus, "flagged"), bucketFilter))
      .returning({ id: cleaningJobRows.id });
    return result.length;
  }

  async getBusinessTypeKeywords(): Promise<BusinessTypeKeyword[]> {
    return db.select().from(businessTypeKeywords).orderBy(businessTypeKeywords.businessType);
  }

  async getBusinessTypeKeyword(businessType: string): Promise<BusinessTypeKeyword | undefined> {
    const [kw] = await db.select().from(businessTypeKeywords).where(eq(businessTypeKeywords.businessType, businessType));
    return kw;
  }

  async upsertBusinessTypeKeyword(data: InsertBusinessTypeKeyword): Promise<BusinessTypeKeyword> {
    const existing = await this.getBusinessTypeKeyword(data.businessType);
    if (existing) {
      const [updated] = await db.update(businessTypeKeywords).set({ keywords: data.keywords } as any).where(eq(businessTypeKeywords.id, existing.id)).returning();
      return updated;
    }
    const [created] = await db.insert(businessTypeKeywords).values(data as any).returning();
    return created;
  }

  async deleteBusinessTypeKeyword(id: number): Promise<void> {
    await db.delete(businessTypeKeywords).where(eq(businessTypeKeywords.id, id));
  }

  async getCleaningAccounts(): Promise<CleaningAccount[]> {
    return db.select().from(cleaningAccounts).orderBy(desc(cleaningAccounts.createdAt));
  }

  async getCleaningAccount(id: number): Promise<CleaningAccount | undefined> {
    const [account] = await db.select().from(cleaningAccounts).where(eq(cleaningAccounts.id, id));
    return account;
  }

  async findCleaningAccountByNameAndAddress(name: string, address: string): Promise<CleaningAccount | undefined> {
    const [account] = await db.select().from(cleaningAccounts).where(
      and(
        sql`LOWER(TRIM(${cleaningAccounts.name})) = LOWER(TRIM(${name}))`,
        sql`LOWER(TRIM(${cleaningAccounts.address})) = LOWER(TRIM(${address}))`
      )
    );
    return account;
  }

  async createCleaningAccount(data: InsertCleaningAccount): Promise<CleaningAccount> {
    const [created] = await db.insert(cleaningAccounts).values(data as any).returning();
    return created;
  }

  async updateCleaningAccount(id: number, data: Partial<CleaningAccount>): Promise<CleaningAccount | undefined> {
    const [updated] = await db.update(cleaningAccounts)
      .set({ ...data, updatedAt: new Date() } as any)
      .where(eq(cleaningAccounts.id, id))
      .returning();
    return updated;
  }

  async deleteCleaningAccount(id: number): Promise<void> {
    await db.update(physicalSalesWalkthroughs).set({ accountId: null }).where(eq(physicalSalesWalkthroughs.accountId, id));
    await db.update(complaints).set({ accountId: null }).where(eq(complaints.accountId, id));
    await db.update(breakIns).set({ accountId: null }).where(eq(breakIns.accountId, id));
    await db.update(opsCallLogs).set({ accountId: null }).where(eq(opsCallLogs.accountId, id));
    await db.update(ringcentralCallLogs).set({ linkedAccountId: null }).where(eq(ringcentralCallLogs.linkedAccountId, id));
    await db.delete(cleaningAccounts).where(eq(cleaningAccounts.id, id));
  }

  async getPartners(): Promise<Partner[]> {
    return db.select().from(partners).orderBy(desc(partners.createdAt));
  }

  async getPartner(id: number): Promise<Partner | undefined> {
    const [partner] = await db.select().from(partners).where(eq(partners.id, id));
    return partner;
  }

  async createPartner(data: InsertPartner): Promise<Partner> {
    const [created] = await db.insert(partners).values(data as any).returning();
    return created;
  }

  async updatePartner(id: number, data: Partial<Partner>): Promise<Partner | undefined> {
    const [updated] = await db.update(partners)
      .set({ ...data, updatedAt: new Date() } as any)
      .where(eq(partners.id, id))
      .returning();
    return updated;
  }

  async deletePartner(id: number): Promise<void> {
    await db.delete(partners).where(eq(partners.id, id));
  }

  async getComplaints(): Promise<Complaint[]> {
    return db.select().from(complaints).orderBy(desc(complaints.createdAt));
  }

  async getComplaint(id: number): Promise<Complaint | undefined> {
    const [complaint] = await db.select().from(complaints).where(eq(complaints.id, id));
    return complaint;
  }

  async createComplaint(data: InsertComplaint): Promise<Complaint> {
    const [created] = await db.insert(complaints).values(data as any).returning();
    return created;
  }

  async updateComplaint(id: number, data: Partial<Complaint>): Promise<Complaint | undefined> {
    const [updated] = await db.update(complaints)
      .set({ ...data, updatedAt: new Date() } as any)
      .where(eq(complaints.id, id))
      .returning();
    return updated;
  }

  async deleteComplaint(id: number): Promise<void> {
    await db.delete(complaints).where(eq(complaints.id, id));
  }

  async getSalesAppointmentMembers(): Promise<SalesAppointmentMember[]> {
    return db.select().from(salesAppointmentMembers).orderBy(salesAppointmentMembers.name);
  }

  async getSalesAppointmentMember(id: number): Promise<SalesAppointmentMember | undefined> {
    const [member] = await db.select().from(salesAppointmentMembers).where(eq(salesAppointmentMembers.id, id));
    return member;
  }

  async createSalesAppointmentMember(data: InsertSalesAppointmentMember): Promise<SalesAppointmentMember> {
    const [created] = await db.insert(salesAppointmentMembers).values(data as any).returning();
    return created;
  }

  async updateSalesAppointmentMember(id: number, data: Partial<SalesAppointmentMember>): Promise<SalesAppointmentMember | undefined> {
    const [updated] = await db.update(salesAppointmentMembers).set(data as any).where(eq(salesAppointmentMembers.id, id)).returning();
    return updated;
  }

  async deleteSalesAppointmentMember(id: number): Promise<void> {
    await db.delete(salesAppointmentMembers).where(eq(salesAppointmentMembers.id, id));
  }

  async getSalesAppointmentDailyStats(dateFrom: string, dateTo: string): Promise<SalesAppointmentDailyStats[]> {
    return db.select().from(salesAppointmentDailyStats)
      .where(and(
        sql`${salesAppointmentDailyStats.date} >= ${dateFrom}`,
        sql`${salesAppointmentDailyStats.date} <= ${dateTo}`
      ))
      .orderBy(salesAppointmentDailyStats.date, salesAppointmentDailyStats.memberId);
  }

  async getAllSalesAppointmentDailyStats(): Promise<SalesAppointmentDailyStats[]> {
    return db.select().from(salesAppointmentDailyStats)
      .orderBy(salesAppointmentDailyStats.date, salesAppointmentDailyStats.memberId);
  }

  async upsertSalesAppointmentDailyStats(data: InsertSalesAppointmentDailyStats): Promise<SalesAppointmentDailyStats> {
    const existing = await db.select().from(salesAppointmentDailyStats)
      .where(and(
        eq(salesAppointmentDailyStats.memberId, data.memberId),
        eq(salesAppointmentDailyStats.date, data.date)
      ));
    if (existing.length > 0) {
      const [updated] = await db.update(salesAppointmentDailyStats)
        .set({ ...data, updatedAt: new Date() } as any)
        .where(eq(salesAppointmentDailyStats.id, existing[0].id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(salesAppointmentDailyStats).values(data as any).returning();
    return created;
  }

  async patchSalesAppointmentDailyStat(memberId: number, date: string, field: string, value: number): Promise<SalesAppointmentDailyStats> {
    const validFields = ["bookings", "dms", "emails", "peopleSpokenTo", "dials", "dmNames", "callbacks", "avgCallTimeSeconds"];
    if (!validFields.includes(field)) throw new Error(`Invalid field: ${field}`);
    const existing = await db.select().from(salesAppointmentDailyStats)
      .where(and(
        eq(salesAppointmentDailyStats.memberId, memberId),
        eq(salesAppointmentDailyStats.date, date)
      ));
    if (existing.length > 0) {
      const [updated] = await db.update(salesAppointmentDailyStats)
        .set({ [field]: value, updatedAt: new Date() } as any)
        .where(eq(salesAppointmentDailyStats.id, existing[0].id))
        .returning();
      return updated;
    }
    const newData: any = {
      memberId, date,
      bookings: 0, dms: 0, emails: 0, peopleSpokenTo: 0,
      dials: 0, dmNames: 0, callbacks: 0, avgCallTimeSeconds: 0,
      [field]: value,
    };
    const [created] = await db.insert(salesAppointmentDailyStats).values(newData).returning();
    return created;
  }

  async upsertSalesAppointmentDailyStatsBatch(dataArr: InsertSalesAppointmentDailyStats[]): Promise<SalesAppointmentDailyStats[]> {
    const results: SalesAppointmentDailyStats[] = [];
    for (const data of dataArr) {
      results.push(await this.upsertSalesAppointmentDailyStats(data));
    }
    return results;
  }

  async deleteSalesAppointmentDailyStats(id: number): Promise<void> {
    await db.delete(salesAppointmentDailyStats).where(eq(salesAppointmentDailyStats.id, id));
  }

  async getSalespersonProfile(userId: number): Promise<SalespersonProfile | undefined> {
    const [profile] = await db.select().from(salespersonProfiles).where(eq(salespersonProfiles.userId, userId));
    return profile;
  }

  async getSalespersonProfiles(): Promise<SalespersonProfile[]> {
    return db.select().from(salespersonProfiles).orderBy(salespersonProfiles.fullName);
  }

  async upsertSalespersonProfile(data: InsertSalespersonProfile): Promise<SalespersonProfile> {
    const existing = await this.getSalespersonProfile(data.userId);
    if (existing) {
      const [updated] = await db.update(salespersonProfiles)
        .set({ ...data, updatedAt: new Date() } as any)
        .where(eq(salespersonProfiles.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(salespersonProfiles).values(data as any).returning();
    return created;
  }

  async updateSalespersonProfile(id: number, data: Partial<SalespersonProfile>): Promise<SalespersonProfile | undefined> {
    const [updated] = await db.update(salespersonProfiles)
      .set({ ...data, updatedAt: new Date() } as any)
      .where(eq(salespersonProfiles.id, id))
      .returning();
    return updated;
  }

  async deleteSalespersonProfile(id: number): Promise<void> {
    await db.delete(salespersonProfiles).where(eq(salespersonProfiles.id, id));
  }

  async getWalkthroughs(filters?: { status?: string; search?: string; salespersonUserId?: number }): Promise<Walkthrough[]> {
    const conditions: any[] = [];
    if (filters?.status) {
      conditions.push(eq(physicalSalesWalkthroughs.status, filters.status as any));
    }
    if (filters?.salespersonUserId) {
      conditions.push(eq(physicalSalesWalkthroughs.salespersonUserId, filters.salespersonUserId));
    }
    if (filters?.search) {
      conditions.push(
        or(
          sql`${physicalSalesWalkthroughs.facilityName} ILIKE ${'%' + filters.search + '%'}`,
          sql`${physicalSalesWalkthroughs.facilityCity} ILIKE ${'%' + filters.search + '%'}`
        )
      );
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;
    return db.select().from(physicalSalesWalkthroughs)
      .where(where)
      .orderBy(desc(physicalSalesWalkthroughs.createdAt));
  }

  async getWalkthrough(id: number): Promise<Walkthrough | undefined> {
    const [wt] = await db.select().from(physicalSalesWalkthroughs).where(eq(physicalSalesWalkthroughs.id, id));
    return wt;
  }

  async getWalkthroughByShareToken(token: string): Promise<Walkthrough | undefined> {
    const [wt] = await db.select().from(physicalSalesWalkthroughs).where(eq(physicalSalesWalkthroughs.proposalShareToken, token));
    return wt;
  }

  async createWalkthrough(data: InsertWalkthrough): Promise<Walkthrough> {
    const [created] = await db.insert(physicalSalesWalkthroughs).values(data as any).returning();
    return created;
  }

  async updateWalkthrough(id: number, data: Partial<Walkthrough>): Promise<Walkthrough | undefined> {
    const [updated] = await db.update(physicalSalesWalkthroughs)
      .set({ ...data, updatedAt: new Date() } as any)
      .where(eq(physicalSalesWalkthroughs.id, id))
      .returning();
    return updated;
  }

  async deleteWalkthrough(id: number): Promise<void> {
    await db.delete(physicalSalesWalkthroughs).where(eq(physicalSalesWalkthroughs.id, id));
  }

  async createWalkthroughHistory(data: InsertWalkthroughHistory): Promise<WalkthroughHistoryEntry> {
    const [entry] = await db.insert(walkthroughHistory).values(data).returning();
    return entry;
  }

  async getWalkthroughHistory(walkthroughId: number): Promise<WalkthroughHistoryEntry[]> {
    return db.select().from(walkthroughHistory)
      .where(eq(walkthroughHistory.walkthroughId, walkthroughId))
      .orderBy(desc(walkthroughHistory.createdAt));
  }

  async getSowAreasByWalkthrough(walkthroughId: number): Promise<SowArea[]> {
    return db.select().from(physicalSalesSowAreas)
      .where(eq(physicalSalesSowAreas.walkthroughId, walkthroughId))
      .orderBy(physicalSalesSowAreas.sortOrder);
  }

  async createSowArea(data: InsertSowArea): Promise<SowArea> {
    const [created] = await db.insert(physicalSalesSowAreas).values(data as any).returning();
    return created;
  }

  async updateSowArea(id: number, data: Partial<SowArea>): Promise<SowArea | undefined> {
    const [updated] = await db.update(physicalSalesSowAreas)
      .set(data as any)
      .where(eq(physicalSalesSowAreas.id, id))
      .returning();
    return updated;
  }

  async deleteSowArea(id: number): Promise<void> {
    await db.delete(physicalSalesSowAreas).where(eq(physicalSalesSowAreas.id, id));
  }

  async getSowTasksByArea(areaId: number): Promise<SowTask[]> {
    return db.select().from(physicalSalesSowTasks)
      .where(eq(physicalSalesSowTasks.areaId, areaId))
      .orderBy(physicalSalesSowTasks.sortOrder);
  }

  async createSowTask(data: InsertSowTask): Promise<SowTask> {
    const [created] = await db.insert(physicalSalesSowTasks).values(data as any).returning();
    return created;
  }

  async updateSowTask(id: number, data: Partial<SowTask>): Promise<SowTask | undefined> {
    const [updated] = await db.update(physicalSalesSowTasks)
      .set(data as any)
      .where(eq(physicalSalesSowTasks.id, id))
      .returning();
    return updated;
  }

  async deleteSowTask(id: number): Promise<void> {
    await db.delete(physicalSalesSowTasks).where(eq(physicalSalesSowTasks.id, id));
  }

  async getSalesBookings(): Promise<SalesBooking[]> {
    return await db.select().from(salesBookings).orderBy(desc(salesBookings.walkthroughDate));
  }

  async getSalesBooking(id: number): Promise<SalesBooking | undefined> {
    const [booking] = await db.select().from(salesBookings).where(eq(salesBookings.id, id));
    return booking;
  }

  async createSalesBooking(data: InsertSalesBooking): Promise<SalesBooking> {
    const [created] = await db.insert(salesBookings).values(data).returning();
    return created;
  }

  async updateSalesBooking(id: number, data: Partial<SalesBooking>): Promise<SalesBooking | undefined> {
    const [updated] = await db.update(salesBookings).set({ ...data as any, updatedAt: new Date() }).where(eq(salesBookings.id, id)).returning();
    return updated;
  }

  async deleteSalesBooking(id: number): Promise<void> {
    await db.delete(salesBookings).where(eq(salesBookings.id, id));
  }

  async getSalesBookingRecordings(bookingId: number): Promise<SalesBookingRecording[]> {
    return await db.select().from(salesBookingRecordings).where(eq(salesBookingRecordings.bookingId, bookingId)).orderBy(salesBookingRecordings.createdAt);
  }

  async createSalesBookingRecording(bookingId: number, filename: string, originalName: string): Promise<SalesBookingRecording> {
    const [created] = await db.insert(salesBookingRecordings).values({ bookingId, filename, originalName }).returning();
    return created;
  }

  async deleteSalesBookingRecording(id: number): Promise<SalesBookingRecording | undefined> {
    const [deleted] = await db.delete(salesBookingRecordings).where(eq(salesBookingRecordings.id, id)).returning();
    return deleted;
  }

  async getBreakIns(): Promise<BreakIn[]> {
    return await db.select().from(breakIns).orderBy(desc(breakIns.date));
  }

  async getBreakIn(id: number): Promise<BreakIn | undefined> {
    const [bi] = await db.select().from(breakIns).where(eq(breakIns.id, id));
    return bi;
  }

  async createBreakIn(data: InsertBreakIn): Promise<BreakIn> {
    const [created] = await db.insert(breakIns).values(data).returning();
    return created;
  }

  async updateBreakIn(id: number, data: Partial<InsertBreakIn>): Promise<BreakIn | undefined> {
    const [updated] = await db.update(breakIns).set(data).where(eq(breakIns.id, id)).returning();
    return updated;
  }

  async deleteBreakIn(id: number): Promise<void> {
    await db.delete(breakIns).where(eq(breakIns.id, id));
  }

  async getNigerianTeamMembers(): Promise<NigerianTeamMember[]> {
    return db.select().from(nigerianTeamMembers).where(sql`${nigerianTeamMembers.firedAt} IS NULL`).orderBy(nigerianTeamMembers.name);
  }

  async getFiredNigerianTeamMembers(): Promise<NigerianTeamMember[]> {
    return db.select().from(nigerianTeamMembers).where(sql`${nigerianTeamMembers.firedAt} IS NOT NULL`).orderBy(desc(nigerianTeamMembers.firedAt));
  }

  async getNigerianTeamMember(id: number): Promise<NigerianTeamMember | undefined> {
    const [member] = await db.select().from(nigerianTeamMembers).where(eq(nigerianTeamMembers.id, id));
    return member;
  }

  async getNigerianTeamMemberByUserId(userId: number): Promise<NigerianTeamMember | undefined> {
    const [member] = await db.select().from(nigerianTeamMembers).where(eq(nigerianTeamMembers.userId, userId));
    return member;
  }

  async createNigerianTeamMember(data: InsertNigerianTeamMember): Promise<NigerianTeamMember> {
    const [created] = await db.insert(nigerianTeamMembers).values(data).returning();
    return created;
  }

  async updateNigerianTeamMember(id: number, data: Partial<InsertNigerianTeamMember>): Promise<NigerianTeamMember | undefined> {
    const [updated] = await db.update(nigerianTeamMembers).set(data).where(eq(nigerianTeamMembers.id, id)).returning();
    return updated;
  }

  async deleteNigerianTeamMember(id: number): Promise<void> {
    await db.delete(nigerianTeamMembers).where(eq(nigerianTeamMembers.id, id));
  }

  async fireNigerianTeamMember(id: number): Promise<NigerianTeamMember | undefined> {
    const [fired] = await db.update(nigerianTeamMembers).set({ firedAt: new Date() }).where(eq(nigerianTeamMembers.id, id)).returning();
    return fired;
  }

  async reinstateNigerianTeamMember(id: number): Promise<NigerianTeamMember | undefined> {
    const [reinstated] = await db.update(nigerianTeamMembers).set({ firedAt: null }).where(eq(nigerianTeamMembers.id, id)).returning();
    return reinstated;
  }

  async createActivityLog(data: InsertActivityLog): Promise<ActivityLog> {
    const [log] = await db.insert(activityLogs).values(data).returning();
    return log;
  }

  async getActivityLogs(filters: {
    userId?: number;
    action?: string;
    category?: string;
    targetType?: string;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
    page: number;
    limit: number;
    sort?: "asc" | "desc";
  }): Promise<{ logs: ActivityLog[]; total: number }> {
    const conditions: any[] = [];
    if (filters.userId) conditions.push(eq(activityLogs.userId, filters.userId));
    if (filters.action) conditions.push(eq(activityLogs.action, filters.action));
    if (filters.category) conditions.push(eq(activityLogs.category, filters.category));
    if (filters.targetType) conditions.push(eq(activityLogs.targetType, filters.targetType));
    if (filters.dateFrom) conditions.push(sql`${activityLogs.createdAt} >= ${filters.dateFrom}::timestamp`);
    if (filters.dateTo) conditions.push(sql`${activityLogs.createdAt} <= ${filters.dateTo}::timestamp`);
    if (filters.search) {
      conditions.push(or(
        sql`${activityLogs.targetName} ILIKE ${'%' + filters.search + '%'}`,
        sql`${activityLogs.userName} ILIKE ${'%' + filters.search + '%'}`
      ));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (filters.page - 1) * filters.limit;
    const orderFn = filters.sort === "asc" ? asc : desc;

    const [totalResult] = await db.select({ count: count() }).from(activityLogs).where(where);
    const logs = await db.select().from(activityLogs).where(where).orderBy(orderFn(activityLogs.createdAt)).limit(filters.limit).offset(offset);

    return { logs, total: totalResult?.count || 0 };
  }

  async getActivityLogStats(dateFrom?: string, dateTo?: string): Promise<any> {
    const conditions: any[] = [];
    if (dateFrom) conditions.push(sql`${activityLogs.createdAt} >= ${dateFrom}::timestamp`);
    if (dateTo) conditions.push(sql`${activityLogs.createdAt} <= ${dateTo}::timestamp`);
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const byUser = await db.select({
      userId: activityLogs.userId,
      userName: activityLogs.userName,
      count: count(),
    }).from(activityLogs).where(where).groupBy(activityLogs.userId, activityLogs.userName).orderBy(desc(count()));

    const byCategory = await db.select({
      category: activityLogs.category,
      count: count(),
    }).from(activityLogs).where(where).groupBy(activityLogs.category);

    const byAction = await db.select({
      action: activityLogs.action,
      count: count(),
    }).from(activityLogs).where(where).groupBy(activityLogs.action);

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const [todayCount] = await db.select({ count: count() }).from(activityLogs).where(
      sql`${activityLogs.createdAt} >= ${todayStart.toISOString()}::timestamp`
    );

    return {
      byUser,
      byCategory,
      byAction,
      todayTotal: todayCount?.count || 0,
    };
  }

  async getPartnerQuestionnaireByUserId(userId: number): Promise<PartnerQuestionnaire | undefined> {
    const [q] = await db.select().from(partnerQuestionnaires).where(eq(partnerQuestionnaires.userId, userId));
    return q;
  }

  async getPartnerQuestionnaire(id: number): Promise<PartnerQuestionnaire | undefined> {
    const [q] = await db.select().from(partnerQuestionnaires).where(eq(partnerQuestionnaires.id, id));
    return q;
  }

  async getPartnerQuestionnaires(status?: string): Promise<PartnerQuestionnaire[]> {
    if (status) {
      return db.select().from(partnerQuestionnaires).where(eq(partnerQuestionnaires.status, status as any)).orderBy(desc(partnerQuestionnaires.createdAt));
    }
    return db.select().from(partnerQuestionnaires).orderBy(desc(partnerQuestionnaires.createdAt));
  }

  async createPartnerQuestionnaire(data: InsertPartnerQuestionnaire): Promise<PartnerQuestionnaire> {
    const [q] = await db.insert(partnerQuestionnaires).values(data).returning();
    return q;
  }

  async updatePartnerQuestionnaire(id: number, data: Partial<PartnerQuestionnaire>): Promise<PartnerQuestionnaire | undefined> {
    const [q] = await db.update(partnerQuestionnaires).set({ ...data, updatedAt: new Date() }).where(eq(partnerQuestionnaires.id, id)).returning();
    return q;
  }

  async deletePartnerQuestionnaire(id: number): Promise<void> {
    await db.delete(partnerQuestionnaires).where(eq(partnerQuestionnaires.id, id));
  }

  async createSalesFollowUpCall(data: InsertSalesFollowUpCall): Promise<SalesFollowUpCall> {
    const [c] = await db.insert(salesFollowUpCalls).values(data).returning();
    return c;
  }

  async getSalesFollowUpCalls(filters?: { createdById?: number; walkthroughId?: number }): Promise<SalesFollowUpCall[]> {
    const conditions = [];
    if (filters?.createdById) conditions.push(eq(salesFollowUpCalls.createdById, filters.createdById));
    if (filters?.walkthroughId) conditions.push(eq(salesFollowUpCalls.walkthroughId, filters.walkthroughId));
    if (conditions.length > 0) {
      return db.select().from(salesFollowUpCalls).where(and(...conditions)).orderBy(desc(salesFollowUpCalls.createdAt));
    }
    return db.select().from(salesFollowUpCalls).orderBy(desc(salesFollowUpCalls.createdAt));
  }

  async getSalesFollowUpCall(id: number): Promise<SalesFollowUpCall | undefined> {
    const [c] = await db.select().from(salesFollowUpCalls).where(eq(salesFollowUpCalls.id, id));
    return c;
  }

  async updateSalesFollowUpCall(id: number, data: Partial<SalesFollowUpCall>): Promise<SalesFollowUpCall | undefined> {
    const [c] = await db.update(salesFollowUpCalls).set({ ...data, updatedAt: new Date() }).where(eq(salesFollowUpCalls.id, id)).returning();
    return c;
  }

  async deleteSalesFollowUpCall(id: number): Promise<void> {
    await db.delete(salesFollowUpCalls).where(eq(salesFollowUpCalls.id, id));
  }

  async createSalesFollowUpRecording(data: { callId: number; filename: string; originalName: string }): Promise<SalesFollowUpRecording> {
    const [r] = await db.insert(salesFollowUpRecordings).values(data).returning();
    return r;
  }

  async getSalesFollowUpRecordings(callId: number): Promise<SalesFollowUpRecording[]> {
    return db.select().from(salesFollowUpRecordings).where(eq(salesFollowUpRecordings.callId, callId)).orderBy(desc(salesFollowUpRecordings.createdAt));
  }

  async getSalesFollowUpRecording(id: number): Promise<SalesFollowUpRecording | undefined> {
    const [r] = await db.select().from(salesFollowUpRecordings).where(eq(salesFollowUpRecordings.id, id));
    return r;
  }

  async updateSalesFollowUpRecording(id: number, data: Partial<SalesFollowUpRecording>): Promise<void> {
    await db.update(salesFollowUpRecordings).set(data).where(eq(salesFollowUpRecordings.id, id));
  }

  async deleteSalesFollowUpRecording(id: number): Promise<void> {
    await db.delete(salesFollowUpRecordings).where(eq(salesFollowUpRecordings.id, id));
  }

  async createNigerianFollowUpCall(data: InsertNigerianFollowUpCall): Promise<NigerianFollowUpCall> {
    const [c] = await db.insert(nigerianFollowUpCalls).values(data).returning();
    return c;
  }

  async getNigerianFollowUpCalls(filters?: { createdById?: number }): Promise<NigerianFollowUpCall[]> {
    const conditions: any[] = [];
    if (filters?.createdById) conditions.push(eq(nigerianFollowUpCalls.createdById, filters.createdById));
    if (conditions.length > 0) {
      return db.select().from(nigerianFollowUpCalls).where(and(...conditions)).orderBy(desc(nigerianFollowUpCalls.createdAt));
    }
    return db.select().from(nigerianFollowUpCalls).orderBy(desc(nigerianFollowUpCalls.createdAt));
  }

  async getNigerianFollowUpCall(id: number): Promise<NigerianFollowUpCall | undefined> {
    const [c] = await db.select().from(nigerianFollowUpCalls).where(eq(nigerianFollowUpCalls.id, id));
    return c;
  }

  async updateNigerianFollowUpCall(id: number, data: Partial<NigerianFollowUpCall>): Promise<NigerianFollowUpCall | undefined> {
    const [c] = await db.update(nigerianFollowUpCalls).set(data).where(eq(nigerianFollowUpCalls.id, id)).returning();
    return c;
  }

  async deleteNigerianFollowUpCall(id: number): Promise<void> {
    await db.delete(nigerianFollowUpCalls).where(eq(nigerianFollowUpCalls.id, id));
  }

  async createNigerianFollowUpRecording(data: { callId: number; filename: string; originalName: string }): Promise<NigerianFollowUpRecording> {
    const [r] = await db.insert(nigerianFollowUpRecordings).values(data).returning();
    return r;
  }

  async getNigerianFollowUpRecordings(callId: number): Promise<NigerianFollowUpRecording[]> {
    return db.select().from(nigerianFollowUpRecordings).where(eq(nigerianFollowUpRecordings.callId, callId)).orderBy(desc(nigerianFollowUpRecordings.createdAt));
  }

  async getNigerianFollowUpRecording(id: number): Promise<NigerianFollowUpRecording | undefined> {
    const [r] = await db.select().from(nigerianFollowUpRecordings).where(eq(nigerianFollowUpRecordings.id, id));
    return r;
  }

  async updateNigerianFollowUpRecording(id: number, data: Partial<NigerianFollowUpRecording>): Promise<void> {
    await db.update(nigerianFollowUpRecordings).set(data).where(eq(nigerianFollowUpRecordings.id, id));
  }

  async createLeaderCallReview(data: InsertLeaderCallReview): Promise<LeaderCallReview> {
    const [r] = await db.insert(leaderCallReviews).values(data).returning();
    return r;
  }

  async getLeaderCallReviews(filters?: { leaderUserId?: number; callId?: number }): Promise<LeaderCallReview[]> {
    const conditions = [];
    if (filters?.leaderUserId) conditions.push(eq(leaderCallReviews.leaderUserId, filters.leaderUserId));
    if (filters?.callId) conditions.push(eq(leaderCallReviews.callId, filters.callId));
    if (conditions.length > 0) {
      return db.select().from(leaderCallReviews).where(and(...conditions)).orderBy(desc(leaderCallReviews.reviewedAt));
    }
    return db.select().from(leaderCallReviews).orderBy(desc(leaderCallReviews.reviewedAt));
  }

  async getLeaderCallReviewsByCall(callId: number): Promise<LeaderCallReview[]> {
    return db.select().from(leaderCallReviews).where(eq(leaderCallReviews.callId, callId)).orderBy(desc(leaderCallReviews.reviewedAt));
  }

  async createOpsCallLog(data: InsertOpsCallLog): Promise<OpsCallLog> {
    const [c] = await db.insert(opsCallLogs).values(data).returning();
    return c;
  }

  async getOpsCallLogs(filters?: { contactType?: string; accountId?: number; partnerId?: number; callDirection?: string; createdById?: number }): Promise<OpsCallLog[]> {
    const conditions = [];
    if (filters?.contactType) conditions.push(eq(opsCallLogs.contactType, filters.contactType));
    if (filters?.accountId) conditions.push(eq(opsCallLogs.accountId, filters.accountId));
    if (filters?.partnerId) conditions.push(eq(opsCallLogs.partnerId, filters.partnerId));
    if (filters?.callDirection) conditions.push(eq(opsCallLogs.callDirection, filters.callDirection));
    if (filters?.createdById) conditions.push(eq(opsCallLogs.createdById, filters.createdById));
    if (conditions.length > 0) {
      return db.select().from(opsCallLogs).where(and(...conditions)).orderBy(desc(opsCallLogs.createdAt));
    }
    return db.select().from(opsCallLogs).orderBy(desc(opsCallLogs.createdAt));
  }

  async getOpsCallLog(id: number): Promise<OpsCallLog | undefined> {
    const [c] = await db.select().from(opsCallLogs).where(eq(opsCallLogs.id, id));
    return c;
  }

  async updateOpsCallLog(id: number, data: Partial<OpsCallLog>): Promise<OpsCallLog | undefined> {
    const [c] = await db.update(opsCallLogs).set({ ...data, updatedAt: new Date() }).where(eq(opsCallLogs.id, id)).returning();
    return c;
  }

  async deleteOpsCallLog(id: number): Promise<void> {
    await db.delete(opsCallLogs).where(eq(opsCallLogs.id, id));
  }

  async createOpsCallRecording(data: { callLogId: number; filename: string; originalName: string }): Promise<OpsCallRecording> {
    const [r] = await db.insert(opsCallRecordings).values(data).returning();
    return r;
  }

  async getOpsCallRecordings(callLogId: number): Promise<OpsCallRecording[]> {
    return db.select().from(opsCallRecordings).where(eq(opsCallRecordings.callLogId, callLogId)).orderBy(desc(opsCallRecordings.createdAt));
  }

  async getOpsCallRecording(id: number): Promise<OpsCallRecording | undefined> {
    const [r] = await db.select().from(opsCallRecordings).where(eq(opsCallRecordings.id, id));
    return r;
  }

  async updateOpsCallRecording(id: number, data: Partial<OpsCallRecording>): Promise<void> {
    await db.update(opsCallRecordings).set(data).where(eq(opsCallRecordings.id, id));
  }

  async deleteOpsCallRecording(id: number): Promise<void> {
    await db.delete(opsCallRecordings).where(eq(opsCallRecordings.id, id));
  }

  async createFinalWalkthrough(data: InsertFinalWalkthrough): Promise<FinalWalkthrough> {
    const [fw] = await db.insert(finalWalkthroughs).values(data).returning();
    return fw;
  }

  async getFinalWalkthroughs(filters?: { partnerId?: number; accountId?: number }): Promise<FinalWalkthrough[]> {
    const conditions = [];
    if (filters?.partnerId) conditions.push(eq(finalWalkthroughs.partnerId, filters.partnerId));
    if (filters?.accountId) conditions.push(eq(finalWalkthroughs.accountId, filters.accountId));
    return db.select().from(finalWalkthroughs)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(finalWalkthroughs.createdAt));
  }

  async getFinalWalkthrough(id: number): Promise<FinalWalkthrough | undefined> {
    const [fw] = await db.select().from(finalWalkthroughs).where(eq(finalWalkthroughs.id, id));
    return fw;
  }

  async deleteFinalWalkthrough(id: number): Promise<void> {
    await db.delete(finalWalkthroughs).where(eq(finalWalkthroughs.id, id));
  }

  async saveMirobrainMessage(userId: number, role: string, content: string, sessionId: string): Promise<MirobrainConversation> {
    const [msg] = await db.insert(mirobrainConversations).values({ userId, role, content, sessionId }).returning();
    return msg;
  }

  async getMirobrainHistory(userId: number, limit: number = 50): Promise<MirobrainConversation[]> {
    return db.select().from(mirobrainConversations)
      .where(eq(mirobrainConversations.userId, userId))
      .orderBy(desc(mirobrainConversations.createdAt))
      .limit(limit);
  }

  async getMirobrainSessionMessages(userId: number, sessionId: string): Promise<MirobrainConversation[]> {
    return db.select().from(mirobrainConversations)
      .where(and(eq(mirobrainConversations.userId, userId), eq(mirobrainConversations.sessionId, sessionId)))
      .orderBy(mirobrainConversations.createdAt);
  }

  async deleteMirobrainHistory(userId: number): Promise<void> {
    await db.delete(mirobrainConversations).where(eq(mirobrainConversations.userId, userId));
  }

  async getMirobrainSessions(userId: number): Promise<Array<{ sessionId: string; title: string; lastMessageAt: string; messageCount: number }>> {
    const rows = await db.execute(sql`
      SELECT 
        session_id,
        MIN(CASE WHEN role = 'user' THEN content END) as first_user_message,
        MAX(created_at) as last_message_at,
        COUNT(*) as message_count
      FROM mirobrain_conversations
      WHERE user_id = ${userId}
      GROUP BY session_id
      ORDER BY MAX(created_at) DESC
    `);
    return (rows.rows as any[]).map(r => ({
      sessionId: r.session_id,
      title: r.first_user_message ? (r.first_user_message.length > 60 ? r.first_user_message.substring(0, 57) + "..." : r.first_user_message) : "New Chat",
      lastMessageAt: r.last_message_at,
      messageCount: Number(r.message_count),
    }));
  }

  async deleteMirobrainSession(userId: number, sessionId: string): Promise<void> {
    await db.delete(mirobrainConversations).where(
      and(eq(mirobrainConversations.userId, userId), eq(mirobrainConversations.sessionId, sessionId))
    );
  }

  async getPartnerPackage(accountId: number): Promise<PartnerPackage | undefined> {
    const [pkg] = await db.select().from(partnerPackages).where(eq(partnerPackages.accountId, accountId));
    return pkg;
  }

  async upsertPartnerPackage(accountId: number, data: Partial<InsertPartnerPackage>): Promise<PartnerPackage> {
    const existing = await this.getPartnerPackage(accountId);
    if (existing) {
      const [updated] = await db.update(partnerPackages)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(partnerPackages.accountId, accountId))
        .returning();
      return updated;
    }
    const [created] = await db.insert(partnerPackages)
      .values({ accountId, ...data })
      .returning();
    return created;
  }

  async deletePartnerPackage(accountId: number): Promise<void> {
    await db.delete(partnerPackages).where(eq(partnerPackages.accountId, accountId));
  }

  async getPartnerPackageCompletion(partnerId: number, accountId: number): Promise<PartnerPackageCompletion | undefined> {
    const [comp] = await db.select().from(partnerPackageCompletions)
      .where(and(eq(partnerPackageCompletions.partnerId, partnerId), eq(partnerPackageCompletions.accountId, accountId)));
    return comp;
  }

  async getPartnerPackageCompletions(partnerId: number): Promise<PartnerPackageCompletion[]> {
    return db.select().from(partnerPackageCompletions)
      .where(eq(partnerPackageCompletions.partnerId, partnerId));
  }

  async upsertPartnerPackageCompletion(partnerId: number, accountId: number, data: Partial<InsertPartnerPackageCompletion>): Promise<PartnerPackageCompletion> {
    const existing = await this.getPartnerPackageCompletion(partnerId, accountId);
    if (existing) {
      const updateData: any = { ...data };
      if (data.videoWatched && !existing.videoWatched) updateData.videoWatchedAt = new Date();
      if (data.graphicAcknowledged && !existing.graphicAcknowledged) updateData.graphicAcknowledgedAt = new Date();
      if (data.partnerAgreementSigned && !existing.partnerAgreementSigned) updateData.partnerAgreementSignedAt = new Date();
      if (data.keyHolderAgreementSigned && !existing.keyHolderAgreementSigned) updateData.keyHolderAgreementSignedAt = new Date();
      const allDone = (updateData.videoWatched ?? existing.videoWatched) &&
        (updateData.graphicAcknowledged ?? existing.graphicAcknowledged) &&
        (updateData.partnerAgreementSigned ?? existing.partnerAgreementSigned) &&
        (updateData.keyHolderAgreementSigned ?? existing.keyHolderAgreementSigned);
      if (allDone && !existing.completedAt) updateData.completedAt = new Date();
      const [updated] = await db.update(partnerPackageCompletions)
        .set(updateData)
        .where(and(eq(partnerPackageCompletions.partnerId, partnerId), eq(partnerPackageCompletions.accountId, accountId)))
        .returning();
      return updated;
    }
    const insertData: any = { partnerId, accountId, ...data };
    if (data.videoWatched) insertData.videoWatchedAt = new Date();
    if (data.graphicAcknowledged) insertData.graphicAcknowledgedAt = new Date();
    if (data.partnerAgreementSigned) insertData.partnerAgreementSignedAt = new Date();
    if (data.keyHolderAgreementSigned) insertData.keyHolderAgreementSignedAt = new Date();
    const allDone = insertData.videoWatched && insertData.graphicAcknowledged &&
      insertData.partnerAgreementSigned && insertData.keyHolderAgreementSigned;
    if (allDone) insertData.completedAt = new Date();
    const [created] = await db.insert(partnerPackageCompletions)
      .values(insertData)
      .returning();
    return created;
  }

  async createMisconductLog(data: InsertMisconductLog): Promise<MisconductLog> {
    const [log] = await db.insert(misconductLogs).values(data).returning();
    return log;
  }

  async getMisconductLogs(filters?: { teamMemberId?: number }): Promise<MisconductLog[]> {
    const conditions = [];
    if (filters?.teamMemberId) conditions.push(eq(misconductLogs.teamMemberId, filters.teamMemberId));
    if (conditions.length > 0) {
      return db.select().from(misconductLogs).where(and(...conditions)).orderBy(desc(misconductLogs.createdAt));
    }
    return db.select().from(misconductLogs).orderBy(desc(misconductLogs.createdAt));
  }

  async deleteMisconductLog(id: number): Promise<void> {
    await db.delete(misconductLogs).where(eq(misconductLogs.id, id));
  }

  async createNigerianPayment(data: InsertNigerianPayment): Promise<NigerianPayment> {
    const [payment] = await db.insert(nigerianPayments).values(data).returning();
    return payment;
  }

  async getNigerianPayments(filters?: { teamMemberId?: number; recipientType?: string; category?: string; paymentRegion?: string }): Promise<NigerianPayment[]> {
    const conditions: any[] = [];
    if (filters?.teamMemberId) conditions.push(eq(nigerianPayments.teamMemberId, filters.teamMemberId));
    if (filters?.recipientType) conditions.push(eq(nigerianPayments.recipientType, filters.recipientType));
    if (filters?.category) conditions.push(eq(nigerianPayments.category, filters.category));
    if (filters?.paymentRegion) conditions.push(eq(nigerianPayments.paymentRegion, filters.paymentRegion));
    if (conditions.length > 0) {
      return db.select().from(nigerianPayments).where(and(...conditions)).orderBy(desc(nigerianPayments.createdAt));
    }
    return db.select().from(nigerianPayments).orderBy(desc(nigerianPayments.createdAt));
  }

  async getNigerianPayment(id: number): Promise<NigerianPayment | undefined> {
    const [payment] = await db.select().from(nigerianPayments).where(eq(nigerianPayments.id, id));
    return payment;
  }

  async deleteNigerianPayment(id: number): Promise<void> {
    await db.delete(nigerianPayments).where(eq(nigerianPayments.id, id));
  }

  async getFormerTeamMembers(): Promise<FormerTeamMember[]> {
    return db.select().from(formerTeamMembers).orderBy(formerTeamMembers.name);
  }

  async createFormerTeamMember(data: InsertFormerTeamMember): Promise<FormerTeamMember> {
    const [member] = await db.insert(formerTeamMembers).values(data).returning();
    return member;
  }

  async deleteFormerTeamMember(id: number): Promise<void> {
    await db.delete(formerTeamMembers).where(eq(formerTeamMembers.id, id));
  }

  async createQualityCheck(data: InsertQualityCheck): Promise<QualityCheck> {
    const [check] = await db.insert(qualityChecks).values(data).returning();
    return check;
  }

  async getQualityChecks(filters?: { accountId?: number; partnerId?: number }): Promise<QualityCheck[]> {
    const conditions = [];
    if (filters?.accountId) conditions.push(eq(qualityChecks.accountId, filters.accountId));
    if (filters?.partnerId) conditions.push(eq(qualityChecks.partnerId, filters.partnerId));
    if (conditions.length > 0) {
      return db.select().from(qualityChecks).where(and(...conditions)).orderBy(desc(qualityChecks.createdAt));
    }
    return db.select().from(qualityChecks).orderBy(desc(qualityChecks.createdAt));
  }

  async getQualityCheck(id: number): Promise<QualityCheck | undefined> {
    const [check] = await db.select().from(qualityChecks).where(eq(qualityChecks.id, id));
    return check;
  }

  async deleteQualityCheck(id: number): Promise<void> {
    await db.delete(qualityCheckMedia).where(eq(qualityCheckMedia.qualityCheckId, id));
    await db.delete(qualityChecks).where(eq(qualityChecks.id, id));
  }

  async createQualityCheckMedia(data: InsertQualityCheckMedia): Promise<QualityCheckMedia> {
    const [media] = await db.insert(qualityCheckMedia).values(data).returning();
    return media;
  }

  async getQualityCheckMedia(qualityCheckId: number): Promise<QualityCheckMedia[]> {
    return db.select().from(qualityCheckMedia).where(eq(qualityCheckMedia.qualityCheckId, qualityCheckId));
  }

  async getQualityCheckMediaItem(id: number): Promise<QualityCheckMedia | undefined> {
    const [item] = await db.select().from(qualityCheckMedia).where(eq(qualityCheckMedia.id, id));
    return item;
  }

  async deleteQualityCheckMedia(id: number): Promise<void> {
    await db.delete(qualityCheckMedia).where(eq(qualityCheckMedia.id, id));
  }

  async createScrapeSession(data: InsertScrapeSession): Promise<ScrapeSession> {
    const [session] = await db.insert(scrapeSessions).values(data).returning();
    return session;
  }

  async getScrapeSession(id: number): Promise<ScrapeSession | undefined> {
    const [session] = await db.select().from(scrapeSessions).where(eq(scrapeSessions.id, id));
    return session;
  }

  async getScrapeSessions(userId?: number): Promise<ScrapeSession[]> {
    if (userId) {
      return db.select().from(scrapeSessions).where(eq(scrapeSessions.userId, userId)).orderBy(desc(scrapeSessions.createdAt));
    }
    return db.select().from(scrapeSessions).orderBy(desc(scrapeSessions.createdAt));
  }

  async updateScrapeSession(id: number, data: Partial<ScrapeSession>): Promise<ScrapeSession | undefined> {
    const [session] = await db.update(scrapeSessions).set(data).where(eq(scrapeSessions.id, id)).returning();
    return session;
  }

  async deleteScrapeSession(id: number): Promise<void> {
    await db.delete(scrapedLeads).where(eq(scrapedLeads.sessionId, id));
    await db.delete(scrapeSessions).where(eq(scrapeSessions.id, id));
  }

  async createScrapedLead(data: InsertScrapedLead): Promise<ScrapedLead> {
    const [lead] = await db.insert(scrapedLeads).values(data).returning();
    return lead;
  }

  async createScrapedLeads(data: InsertScrapedLead[]): Promise<ScrapedLead[]> {
    if (data.length === 0) return [];
    const leads = await db.insert(scrapedLeads).values(data).returning();
    return leads;
  }

  async getScrapedLeads(sessionId: number): Promise<ScrapedLead[]> {
    return db.select().from(scrapedLeads).where(eq(scrapedLeads.sessionId, sessionId));
  }

  async getKeywordFeedback(businessType: string): Promise<{ keyword: string; useful: boolean }[]> {
    const rows = await db.select({ keyword: keywordFeedback.keyword, useful: keywordFeedback.useful })
      .from(keywordFeedback)
      .where(eq(keywordFeedback.businessType, businessType.toLowerCase()));
    return rows;
  }

  async createKeywordFeedback(data: { businessType: string; keyword: string; useful: boolean; userId: number }): Promise<void> {
    await db.insert(keywordFeedback).values({ ...data, businessType: data.businessType.toLowerCase() });
  }

  async createScrapeQueueItem(data: InsertScrapeQueue): Promise<ScrapeQueueItem> {
    const [item] = await db.insert(scrapeQueue).values(data).returning();
    return item;
  }

  async getScrapeQueueItems(userId: number): Promise<ScrapeQueueItem[]> {
    return db.select().from(scrapeQueue).where(eq(scrapeQueue.userId, userId)).orderBy(scrapeQueue.priority, scrapeQueue.createdAt);
  }

  async getScrapeQueueItem(id: number): Promise<ScrapeQueueItem | undefined> {
    const [item] = await db.select().from(scrapeQueue).where(eq(scrapeQueue.id, id));
    return item;
  }

  async updateScrapeQueueItem(id: number, data: Partial<ScrapeQueueItem>): Promise<ScrapeQueueItem | undefined> {
    const [item] = await db.update(scrapeQueue).set(data).where(eq(scrapeQueue.id, id)).returning();
    return item;
  }

  async deleteScrapeQueueItem(id: number): Promise<void> {
    await db.delete(scrapeQueue).where(eq(scrapeQueue.id, id));
  }

  async getNextPendingScrapeQueueItem(userId: number): Promise<ScrapeQueueItem | undefined> {
    const [item] = await db.select().from(scrapeQueue)
      .where(and(eq(scrapeQueue.userId, userId), eq(scrapeQueue.status, "pending")))
      .orderBy(scrapeQueue.priority, scrapeQueue.createdAt)
      .limit(1);
    return item;
  }

  async createActiveClean(data: { partnerId?: number; userId?: number; accountId: number }): Promise<ActiveClean> {
    const [clean] = await db.insert(activeCleans).values({
      partnerId: data.partnerId || null,
      userId: data.userId || null,
      accountId: data.accountId,
      status: "in_progress",
    }).returning();
    return clean;
  }

  async getActiveClean(partnerId: number, accountId: number): Promise<ActiveClean | undefined> {
    const [clean] = await db.select().from(activeCleans)
      .where(and(
        eq(activeCleans.partnerId, partnerId),
        eq(activeCleans.accountId, accountId),
        eq(activeCleans.status, "in_progress")
      ));
    return clean;
  }

  async getActiveCleanByUser(userId: number, accountId: number): Promise<ActiveClean | undefined> {
    const [clean] = await db.select().from(activeCleans)
      .where(and(
        eq(activeCleans.userId, userId),
        eq(activeCleans.accountId, accountId),
        eq(activeCleans.status, "in_progress")
      ));
    return clean;
  }

  async getActiveCleansByPartner(partnerId: number): Promise<ActiveClean[]> {
    return db.select().from(activeCleans)
      .where(and(
        eq(activeCleans.partnerId, partnerId),
        eq(activeCleans.status, "in_progress")
      ));
  }

  async getActiveCleansByUser(userId: number): Promise<ActiveClean[]> {
    return db.select().from(activeCleans)
      .where(and(
        eq(activeCleans.userId, userId),
        eq(activeCleans.status, "in_progress")
      ));
  }

  async endActiveClean(id: number): Promise<ActiveClean | undefined> {
    const [clean] = await db.update(activeCleans)
      .set({ status: "completed", endedAt: new Date() })
      .where(eq(activeCleans.id, id))
      .returning();
    return clean;
  }

  async getChatConversation(id: number): Promise<ChatConversation | undefined> {
    const [conv] = await db.select().from(chatConversations).where(eq(chatConversations.id, id));
    return conv;
  }

  async getChatConversationByParticipants(partnerId: number, teamMemberId: number): Promise<ChatConversation | undefined> {
    const [conv] = await db.select().from(chatConversations)
      .where(and(eq(chatConversations.partnerId, partnerId), eq(chatConversations.teamMemberId, teamMemberId)));
    return conv;
  }

  async getChatConversationsByUser(userId: number): Promise<ChatConversation[]> {
    return db.select().from(chatConversations)
      .where(or(eq(chatConversations.partnerId, userId), eq(chatConversations.teamMemberId, userId)))
      .orderBy(desc(chatConversations.lastMessageAt));
  }

  async createChatConversation(data: InsertChatConversation): Promise<ChatConversation> {
    const [conv] = await db.insert(chatConversations).values(data).returning();
    return conv;
  }

  async getChatMessages(conversationId: number, limit = 100, beforeId?: number): Promise<ChatMessage[]> {
    const conditions = [eq(chatMessages.conversationId, conversationId)];
    if (beforeId) {
      const { lt } = await import("drizzle-orm");
      conditions.push(lt(chatMessages.id, beforeId));
    }
    return db.select().from(chatMessages)
      .where(and(...conditions))
      .orderBy(desc(chatMessages.createdAt))
      .limit(limit);
  }

  async createChatMessage(data: InsertChatMessage): Promise<ChatMessage> {
    const [msg] = await db.insert(chatMessages).values(data).returning();
    await db.update(chatConversations)
      .set({ lastMessageAt: new Date() })
      .where(eq(chatConversations.id, data.conversationId));
    return msg;
  }

  async markMessagesRead(conversationId: number, userId: number): Promise<void> {
    const { ne, isNull } = await import("drizzle-orm");
    await db.update(chatMessages)
      .set({ readAt: new Date() })
      .where(and(
        eq(chatMessages.conversationId, conversationId),
        ne(chatMessages.senderId, userId),
        isNull(chatMessages.readAt)
      ));
  }

  async getUnreadCounts(userId: number): Promise<{ conversationId: number; count: number }[]> {
    const { ne, isNull } = await import("drizzle-orm");
    const convos = await this.getChatConversationsByUser(userId);
    const results: { conversationId: number; count: number }[] = [];
    for (const conv of convos) {
      const [result] = await db.select({ count: count() }).from(chatMessages)
        .where(and(
          eq(chatMessages.conversationId, conv.id),
          ne(chatMessages.senderId, userId),
          isNull(chatMessages.readAt)
        ));
      if (result && result.count > 0) {
        results.push({ conversationId: conv.id, count: result.count });
      }
    }
    return results;
  }

  async getChatDesignations(): Promise<ChatDesignation[]> {
    return db.select().from(chatDesignations);
  }

  async getChatDesignation(userId: number): Promise<ChatDesignation | undefined> {
    const [d] = await db.select().from(chatDesignations).where(eq(chatDesignations.userId, userId));
    return d;
  }

  async createChatDesignation(data: InsertChatDesignation): Promise<ChatDesignation> {
    const [d] = await db.insert(chatDesignations).values(data).returning();
    return d;
  }

  async deleteChatDesignation(userId: number): Promise<void> {
    await db.delete(chatDesignations).where(eq(chatDesignations.userId, userId));
  }

  async getNotifications(userId: number, limit = 50): Promise<Notification[]> {
    return db.select().from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(limit);
  }

  async getUnreadNotificationCount(userId: number): Promise<number> {
    const { isNull } = await import("drizzle-orm");
    const [result] = await db.select({ count: count() }).from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
    return result?.count || 0;
  }

  async createNotification(data: InsertNotification): Promise<Notification> {
    const [n] = await db.insert(notifications).values(data).returning();
    return n;
  }

  async markNotificationRead(id: number, userId: number): Promise<void> {
    await db.update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.id, id), eq(notifications.userId, userId)));
  }

  async markAllNotificationsRead(userId: number): Promise<void> {
    const { isNull } = await import("drizzle-orm");
    await db.update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  }

  async createSalesCallAttempt(data: InsertSalesCallAttempt): Promise<SalesCallAttempt> {
    const [attempt] = await db.insert(salesCallAttempts).values(data).returning();
    return attempt;
  }

  async getSalesCallAttempts(walkthroughId?: number): Promise<SalesCallAttempt[]> {
    if (walkthroughId) {
      return db.select().from(salesCallAttempts).where(eq(salesCallAttempts.walkthroughId, walkthroughId)).orderBy(desc(salesCallAttempts.createdAt));
    }
    return db.select().from(salesCallAttempts).orderBy(desc(salesCallAttempts.createdAt));
  }

  async deleteSalesCallAttempt(id: number): Promise<void> {
    await db.delete(salesCallAttempts).where(eq(salesCallAttempts.id, id));
  }

  async createTask(data: InsertTask): Promise<Task> {
    const [task] = await db.insert(tasks).values(data).returning();
    return task;
  }

  async getTaskById(id: number): Promise<Task | undefined> {
    const [task] = await db.select().from(tasks).where(eq(tasks.id, id));
    return task;
  }

  async getTasksByAssignee(userId: number): Promise<Task[]> {
    return db.select().from(tasks).where(eq(tasks.assignedToId, userId)).orderBy(desc(tasks.createdAt));
  }

  async getTasksByCreator(userId: number): Promise<Task[]> {
    return db.select().from(tasks).where(eq(tasks.createdById, userId)).orderBy(desc(tasks.createdAt));
  }

  async getAllTasks(): Promise<Task[]> {
    return db.select().from(tasks).orderBy(desc(tasks.createdAt));
  }

  async getPendingTasksByAssignee(userId: number): Promise<Task[]> {
    return db.select().from(tasks)
      .where(and(eq(tasks.assignedToId, userId), or(eq(tasks.status, "pending"), eq(tasks.status, "in_progress"))))
      .orderBy(desc(tasks.createdAt));
  }

  async updateTask(id: number, data: Partial<Task>): Promise<Task | undefined> {
    const [task] = await db.update(tasks).set(data).where(eq(tasks.id, id)).returning();
    return task;
  }

  async deleteTask(id: number): Promise<void> {
    await db.delete(tasks).where(eq(tasks.id, id));
  }

  async addTaskWatchers(taskId: number, userIds: number[]): Promise<TaskWatcher[]> {
    if (userIds.length === 0) return [];
    const values = userIds.map(userId => ({ taskId, userId }));
    return db.insert(taskWatchers).values(values).returning();
  }

  async getTaskWatchers(taskId: number): Promise<TaskWatcher[]> {
    return db.select().from(taskWatchers).where(eq(taskWatchers.taskId, taskId));
  }

  async removeTaskWatcher(taskId: number, userId: number): Promise<void> {
    await db.delete(taskWatchers).where(and(eq(taskWatchers.taskId, taskId), eq(taskWatchers.userId, userId)));
  }

  async clearTaskWatchers(taskId: number): Promise<void> {
    await db.delete(taskWatchers).where(eq(taskWatchers.taskId, taskId));
  }

  async getRcTokenByUserId(userId: number): Promise<RingcentralToken | undefined> {
    const [token] = await db.select().from(ringcentralTokens).where(eq(ringcentralTokens.userId, userId));
    return token;
  }

  async deleteRcToken(userId: number): Promise<void> {
    await db.delete(ringcentralTokens).where(eq(ringcentralTokens.userId, userId));
  }

  async getRcCallLogs(userId: number): Promise<RingcentralCallLog[]> {
    return db.select().from(ringcentralCallLogs).where(eq(ringcentralCallLogs.userId, userId)).orderBy(desc(ringcentralCallLogs.createdAt));
  }

  async getRcSmsLogs(userId: number): Promise<RingcentralSmsLog[]> {
    return db.select().from(ringcentralSmsLogs).where(eq(ringcentralSmsLogs.userId, userId)).orderBy(desc(ringcentralSmsLogs.createdAt));
  }

  async getRcFaxLogs(userId: number): Promise<RingcentralFaxLog[]> {
    return db.select().from(ringcentralFaxLogs).where(eq(ringcentralFaxLogs.userId, userId)).orderBy(desc(ringcentralFaxLogs.createdAt));
  }

  async createRcFaxLog(data: InsertRingcentralFaxLog): Promise<RingcentralFaxLog> {
    const [fax] = await db.insert(ringcentralFaxLogs).values(data).returning();
    return fax;
  }

  async getAllRcCallLogs(): Promise<RingcentralCallLog[]> {
    return db.select().from(ringcentralCallLogs).orderBy(desc(ringcentralCallLogs.startTime));
  }

  async getAllRcSmsLogs(): Promise<RingcentralSmsLog[]> {
    return db.select().from(ringcentralSmsLogs).orderBy(desc(ringcentralSmsLogs.sentAt));
  }

  async getDailyReports(filters?: { nigerianMemberId?: number; dateFrom?: string; dateTo?: string; month?: number; year?: number }): Promise<DailyReport[]> {
    const conditions: any[] = [];
    if (filters?.nigerianMemberId) conditions.push(eq(dailyReports.nigerianMemberId, filters.nigerianMemberId));
    if (filters?.dateFrom) conditions.push(sql`${dailyReports.reportDate} >= ${filters.dateFrom}`);
    if (filters?.dateTo) conditions.push(sql`${dailyReports.reportDate} <= ${filters.dateTo}`);
    if (filters?.month && filters?.year) {
      const monthStr = String(filters.month).padStart(2, "0");
      conditions.push(sql`${dailyReports.reportDate} LIKE ${`${filters.year}-${monthStr}%`}`);
    } else if (filters?.year) {
      conditions.push(sql`${dailyReports.reportDate} LIKE ${`${filters.year}%`}`);
    }
    const query = conditions.length > 0
      ? db.select().from(dailyReports).where(and(...conditions)).orderBy(desc(dailyReports.reportDate))
      : db.select().from(dailyReports).orderBy(desc(dailyReports.reportDate));
    return query;
  }

  async getDailyReport(id: number): Promise<DailyReport | undefined> {
    const [report] = await db.select().from(dailyReports).where(eq(dailyReports.id, id));
    return report;
  }

  async createDailyReport(data: InsertDailyReport): Promise<DailyReport> {
    const [report] = await db.insert(dailyReports).values(data).returning();
    return report;
  }

  async getDailyReportByDateAndMember(nigerianMemberId: number, reportDate: string): Promise<DailyReport | undefined> {
    const [report] = await db.select().from(dailyReports).where(
      and(eq(dailyReports.nigerianMemberId, nigerianMemberId), eq(dailyReports.reportDate, reportDate))
    );
    return report;
  }

  async getDailyReportAssignments(): Promise<DailyReportAssignment[]> {
    return db.select().from(dailyReportAssignments).orderBy(desc(dailyReportAssignments.createdAt));
  }

  async createDailyReportAssignment(data: InsertDailyReportAssignment): Promise<DailyReportAssignment> {
    const [assignment] = await db.insert(dailyReportAssignments).values(data).returning();
    return assignment;
  }

  async updateDailyReportAssignment(id: number, data: Partial<DailyReportAssignment>): Promise<DailyReportAssignment | undefined> {
    const [updated] = await db.update(dailyReportAssignments).set(data).where(eq(dailyReportAssignments.id, id)).returning();
    return updated;
  }

  async getDailyReportAssignmentByMember(nigerianMemberId: number): Promise<DailyReportAssignment | undefined> {
    const [assignment] = await db.select().from(dailyReportAssignments).where(eq(dailyReportAssignments.nigerianMemberId, nigerianMemberId));
    return assignment;
  }

  async getPartnerNotificationPreferences(): Promise<PartnerNotificationPreference[]> {
    return db.select().from(partnerNotificationPreferences).orderBy(partnerNotificationPreferences.userId);
  }

  async getPartnerNotificationPreferencesByEvent(eventType: string): Promise<PartnerNotificationPreference[]> {
    return db.select().from(partnerNotificationPreferences).where(
      and(eq(partnerNotificationPreferences.eventType, eventType), eq(partnerNotificationPreferences.enabled, true))
    );
  }

  async createPartnerNotificationPreference(data: InsertPartnerNotificationPreference): Promise<PartnerNotificationPreference> {
    const [pref] = await db.insert(partnerNotificationPreferences).values(data).returning();
    return pref;
  }

  async deletePartnerNotificationPreference(id: number): Promise<void> {
    await db.delete(partnerNotificationPreferences).where(eq(partnerNotificationPreferences.id, id));
  }

  async updateFinalWalkthroughReview(id: number, data: { approvalStatus: string; reviewedById: number; reviewedAt: Date; reviewNotes?: string }): Promise<FinalWalkthrough | undefined> {
    const [updated] = await db.update(finalWalkthroughs).set(data).where(eq(finalWalkthroughs.id, id)).returning();
    return updated;
  }

  async createHrInterview(data: InsertHrInterview): Promise<HrInterview> {
    const [interview] = await db.insert(hrInterviews).values(data).returning();
    return interview;
  }

  async getHrInterviews(): Promise<HrInterview[]> {
    return db.select().from(hrInterviews).orderBy(desc(hrInterviews.createdAt));
  }

  async getHrInterview(id: number): Promise<HrInterview | undefined> {
    const [interview] = await db.select().from(hrInterviews).where(eq(hrInterviews.id, id));
    return interview;
  }

  async getHrInterviewsByStatus(statuses: string[]): Promise<HrInterview[]> {
    return db.select().from(hrInterviews).where(inArray(hrInterviews.aiStatus, statuses)).orderBy(desc(hrInterviews.createdAt));
  }

  async updateHrInterview(id: number, data: Partial<HrInterview>): Promise<HrInterview | undefined> {
    const [updated] = await db.update(hrInterviews).set(data).where(eq(hrInterviews.id, id)).returning();
    return updated;
  }

  async deleteHrInterview(id: number): Promise<void> {
    await db.delete(hrInterviews).where(eq(hrInterviews.id, id));
  }

  async getUserPreferences(userId: number): Promise<UserPreference | undefined> {
    const [pref] = await db.select().from(userPreferences).where(eq(userPreferences.userId, userId));
    return pref;
  }

  async upsertUserPreferences(userId: number, data: Partial<InsertUserPreference>): Promise<UserPreference> {
    const existing = await this.getUserPreferences(userId);
    if (existing) {
      const [updated] = await db.update(userPreferences)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(userPreferences.userId, userId))
        .returning();
      return updated;
    }
    const [created] = await db.insert(userPreferences)
      .values({ userId, ...data })
      .returning();
    return created;
  }

  async getScreenerJobs(): Promise<ScreenerJob[]> {
    return db.select().from(screenerJobs).orderBy(desc(screenerJobs.createdAt));
  }

  async getScreenerJob(id: number): Promise<ScreenerJob | undefined> {
    const [job] = await db.select().from(screenerJobs).where(eq(screenerJobs.id, id));
    return job;
  }

  async createScreenerJob(data: InsertScreenerJob): Promise<ScreenerJob> {
    const [job] = await db.insert(screenerJobs).values(data).returning();
    return job;
  }

  async updateScreenerJob(id: number, data: Partial<ScreenerJob>): Promise<ScreenerJob | undefined> {
    const [job] = await db.update(screenerJobs).set(data).where(eq(screenerJobs.id, id)).returning();
    return job;
  }

  async deleteScreenerJob(id: number): Promise<void> {
    await db.delete(screenerJobs).where(eq(screenerJobs.id, id));
  }

  async getScreenerRubrics(jobId: number): Promise<ScreenerRubric[]> {
    return db.select().from(screenerRubrics).where(eq(screenerRubrics.jobId, jobId)).orderBy(desc(screenerRubrics.rubricVersion));
  }

  async getLatestRubric(jobId: number): Promise<ScreenerRubric | undefined> {
    const [rubric] = await db.select().from(screenerRubrics).where(eq(screenerRubrics.jobId, jobId)).orderBy(desc(screenerRubrics.rubricVersion)).limit(1);
    return rubric;
  }

  async createScreenerRubric(data: InsertScreenerRubric): Promise<ScreenerRubric> {
    const [rubric] = await db.insert(screenerRubrics).values(data).returning();
    return rubric;
  }

  async getScreenerBatches(jobId: number): Promise<ScreenerBatch[]> {
    return db.select().from(screenerBatches).where(eq(screenerBatches.jobId, jobId)).orderBy(desc(screenerBatches.importedAt));
  }

  async createScreenerBatch(data: InsertScreenerBatch): Promise<ScreenerBatch> {
    const [batch] = await db.insert(screenerBatches).values(data).returning();
    return batch;
  }

  async getScreenerApplicants(jobId: number, filters?: Record<string, any>): Promise<ScreenerApplicant[]> {
    const conditions = [eq(screenerApplicants.jobId, jobId)];
    if (filters?.status) conditions.push(eq(screenerApplicants.status, filters.status));
    if (filters?.batchId) conditions.push(eq(screenerApplicants.batchId, filters.batchId));
    if (filters?.minRating) conditions.push(sql`${screenerApplicants.ratingOverall} >= ${filters.minRating}`);
    if (filters?.maxRating) conditions.push(sql`${screenerApplicants.ratingOverall} <= ${filters.maxRating}`);
    if (filters?.location) {
      conditions.push(sql`(
        ${screenerApplicants.normalizedFields}->>'location' ILIKE ${'%' + filters.location + '%'}
        OR ${screenerApplicants.normalizedFields}->>'state' ILIKE ${'%' + filters.location + '%'}
        OR ${screenerApplicants.normalizedFields}->>'city' ILIKE ${'%' + filters.location + '%'}
      )`);
    }
    if (filters?.state) conditions.push(sql`${screenerApplicants.normalizedFields}->>'state' ILIKE ${'%' + filters.state + '%'}`);
    if (filters?.gender) conditions.push(sql`${screenerApplicants.normalizedFields}->>'gender' ILIKE ${filters.gender}`);
    if (filters?.ageMin) conditions.push(sql`CAST(NULLIF(${screenerApplicants.normalizedFields}->>'age', '') AS INTEGER) >= ${Number(filters.ageMin)}`);
    if (filters?.ageMax) conditions.push(sql`CAST(NULLIF(${screenerApplicants.normalizedFields}->>'age', '') AS INTEGER) <= ${Number(filters.ageMax)}`);
    if (filters?.search) {
      conditions.push(sql`(
        ${screenerApplicants.normalizedFields}->>'name' ILIKE ${'%' + filters.search + '%'}
        OR ${screenerApplicants.normalizedFields}->>'email' ILIKE ${'%' + filters.search + '%'}
        OR CAST(${screenerApplicants.answersJson} AS TEXT) ILIKE ${'%' + filters.search + '%'}
      )`);
    }
    return db.select().from(screenerApplicants).where(and(...conditions)).orderBy(desc(screenerApplicants.createdAt));
  }

  async getScreenerApplicant(id: number): Promise<ScreenerApplicant | undefined> {
    const [applicant] = await db.select().from(screenerApplicants).where(eq(screenerApplicants.id, id));
    return applicant;
  }

  async createScreenerApplicant(data: InsertScreenerApplicant): Promise<ScreenerApplicant> {
    const [applicant] = await db.insert(screenerApplicants).values(data).returning();
    return applicant;
  }

  async updateScreenerApplicant(id: number, data: Partial<ScreenerApplicant>): Promise<ScreenerApplicant | undefined> {
    const [applicant] = await db.update(screenerApplicants).set(data).where(eq(screenerApplicants.id, id)).returning();
    return applicant;
  }

  async getAllScreenerApplicants(filters?: Record<string, any>): Promise<(ScreenerApplicant & { jobTitle?: string })[]> {
    const conditions: any[] = [];
    if (filters?.jobId) conditions.push(eq(screenerApplicants.jobId, filters.jobId));
    if (filters?.status) conditions.push(eq(screenerApplicants.status, filters.status));
    if (filters?.minRating) conditions.push(sql`${screenerApplicants.ratingOverall} >= ${filters.minRating}`);
    if (filters?.maxRating) conditions.push(sql`${screenerApplicants.ratingOverall} <= ${filters.maxRating}`);
    if (filters?.location) {
      conditions.push(sql`(
        ${screenerApplicants.normalizedFields}->>'location' ILIKE ${'%' + filters.location + '%'}
        OR ${screenerApplicants.normalizedFields}->>'state' ILIKE ${'%' + filters.location + '%'}
        OR ${screenerApplicants.normalizedFields}->>'city' ILIKE ${'%' + filters.location + '%'}
      )`);
    }
    if (filters?.state) conditions.push(sql`${screenerApplicants.normalizedFields}->>'state' ILIKE ${'%' + filters.state + '%'}`);
    if (filters?.gender) conditions.push(sql`${screenerApplicants.normalizedFields}->>'gender' ILIKE ${filters.gender}`);
    if (filters?.ageMin) conditions.push(sql`CAST(NULLIF(${screenerApplicants.normalizedFields}->>'age', '') AS INTEGER) >= ${Number(filters.ageMin)}`);
    if (filters?.ageMax) conditions.push(sql`CAST(NULLIF(${screenerApplicants.normalizedFields}->>'age', '') AS INTEGER) <= ${Number(filters.ageMax)}`);
    if (filters?.search) {
      conditions.push(sql`(
        ${screenerApplicants.normalizedFields}->>'name' ILIKE ${'%' + filters.search + '%'}
        OR ${screenerApplicants.normalizedFields}->>'email' ILIKE ${'%' + filters.search + '%'}
        OR CAST(${screenerApplicants.answersJson} AS TEXT) ILIKE ${'%' + filters.search + '%'}
      )`);
    }
    const rows = await db.select({
      id: screenerApplicants.id,
      jobId: screenerApplicants.jobId,
      batchId: screenerApplicants.batchId,
      rawRowText: screenerApplicants.rawRowText,
      answersJson: screenerApplicants.answersJson,
      normalizedFields: screenerApplicants.normalizedFields,
      ratingOverall: screenerApplicants.ratingOverall,
      ratingReasoning: screenerApplicants.ratingReasoning,
      rubricVersionUsed: screenerApplicants.rubricVersionUsed,
      status: screenerApplicants.status,
      notes: screenerApplicants.notes,
      createdAt: screenerApplicants.createdAt,
      jobTitle: screenerJobs.jobTitle,
    }).from(screenerApplicants)
      .leftJoin(screenerJobs, eq(screenerApplicants.jobId, screenerJobs.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(screenerApplicants.createdAt));
    return rows;
  }

  async findDuplicateApplicants(jobId: number, email?: string, phone?: string): Promise<ScreenerApplicant[]> {
    if (!email && !phone) return [];
    const conditions = [eq(screenerApplicants.jobId, jobId)];
    const orConds: any[] = [];
    if (email) orConds.push(sql`${screenerApplicants.normalizedFields}->>'email' ILIKE ${email}`);
    if (phone) orConds.push(sql`${screenerApplicants.normalizedFields}->>'phone' = ${phone}`);
    if (orConds.length) conditions.push(or(...orConds)!);
    return db.select().from(screenerApplicants).where(and(...conditions));
  }

  async getScreenerJobApplicantCount(jobId: number): Promise<number> {
    const [result] = await db.select({ count: count() }).from(screenerApplicants).where(eq(screenerApplicants.jobId, jobId));
    return result?.count || 0;
  }

  async getBreakInSessions(filters?: Record<string, any>): Promise<BreakInSession[]> {
    const conditions: any[] = [];
    if (filters?.trainerId) conditions.push(eq(breakInSessions.trainerUserId, filters.trainerId));
    if (filters?.partnerId) conditions.push(eq(breakInSessions.partnerId, filters.partnerId));
    if (filters?.accountId) conditions.push(eq(breakInSessions.accountId, filters.accountId));
    if (filters?.status) conditions.push(eq(breakInSessions.status, filters.status));
    if (filters?.overallResult) conditions.push(eq(breakInSessions.overallResult, filters.overallResult));
    if (filters?.approvedForSolo !== undefined) conditions.push(eq(breakInSessions.approvedForSolo, filters.approvedForSolo === 'true' || filters.approvedForSolo === true));
    if (filters?.dateFrom) conditions.push(sql`${breakInSessions.dateStarted} >= ${filters.dateFrom}`);
    if (filters?.dateTo) conditions.push(sql`${breakInSessions.dateStarted} <= ${filters.dateTo}`);
    return db.select().from(breakInSessions).where(conditions.length ? and(...conditions) : undefined).orderBy(desc(breakInSessions.createdAt));
  }

  async getBreakInSession(id: number): Promise<BreakInSession | undefined> {
    const [session] = await db.select().from(breakInSessions).where(eq(breakInSessions.id, id));
    return session;
  }

  async createBreakInSession(data: InsertBreakInSession): Promise<BreakInSession> {
    const [session] = await db.insert(breakInSessions).values(data).returning();
    return session;
  }

  async updateBreakInSession(id: number, data: Partial<BreakInSession>): Promise<BreakInSession | undefined> {
    const [session] = await db.update(breakInSessions).set({ ...data, updatedAt: new Date() }).where(eq(breakInSessions.id, id)).returning();
    return session;
  }

  async deleteBreakInSession(id: number): Promise<void> {
    await db.delete(breakInSessions).where(eq(breakInSessions.id, id));
  }
}

export const storage = new DatabaseStorage();
