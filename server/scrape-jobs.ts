import { storage } from "./storage";
import { EventEmitter } from "events";
import { getMemoryUsageMB, getActiveFetchCount, clearFetchQueue } from "./miroscrape";

export interface ScrapeJobProgress {
  phase: string;
  current: number;
  total: number;
  message: string;
  currentZip?: number;
  totalZips?: number;
  zip?: string;
  zipsCompleted?: number;
}

export interface ScrapeJobResult {
  leads: any[];
  sessionIds: number[];
  stats: {
    totalZips: number;
    totalFound: number;
    duplicatesRemoved: number;
    uniqueResults: number;
    failedZips?: string[];
  };
  session: {
    id: number;
    state: string;
    zipCode: string;
    businessType: string;
    totalResults: number;
    status: string;
    createdAt: string;
  };
}

export interface ZipLogEntry {
  zip: string;
  status: "completed" | "failed" | "skipped";
  startTime: string;
  endTime: string;
  leadsFound: number;
  error?: string;
  sessionId?: number;
}

export interface ScrapeJob {
  jobId: string;
  dbJobId: number | null;
  userId: number;
  state: string;
  zipCodes: string[];
  businessType: string;
  status: "running" | "completed" | "failed" | "stopped";
  currentZipIndex: number;
  totalZips: number;
  currentPhase: string;
  currentMessage: string;
  events: ScrapeJobProgress[];
  errors: string[];
  result: ScrapeJobResult | null;
  startedAt: Date;
  completedAt: Date | null;
  stopRequested: boolean;
  zipsCompleted: number;
  concurrency: number;
}

const jobs = new Map<string, ScrapeJob>();
const jobEmitters = new Map<string, EventEmitter>();

let jobCounter = 0;

function generateJobId(): string {
  jobCounter++;
  return `scrape_${Date.now()}_${jobCounter}`;
}

function getEmitter(jobId: string): EventEmitter {
  let emitter = jobEmitters.get(jobId);
  if (!emitter) {
    emitter = new EventEmitter();
    emitter.setMaxListeners(20);
    jobEmitters.set(jobId, emitter);
  }
  return emitter;
}

function emitProgress(jobId: string, event: ScrapeJobProgress) {
  const job = jobs.get(jobId);
  if (!job) return;
  job.events.push(event);
  if (job.events.length > 100) {
    job.events = job.events.slice(-50);
  }
  job.currentPhase = event.phase;
  job.currentMessage = event.message;
  if (event.currentZip !== undefined) job.currentZipIndex = event.currentZip;
  getEmitter(jobId).emit("progress", event);
}

const queueItemJobMap = new Map<string, number>();

const DEFAULT_CONCURRENCY = 3;
const MAX_CONCURRENCY = 20;
const MEMORY_WARN_MB = 300;
const MEMORY_DEGRADE_MB = 400;
const MEMORY_ABORT_MB = 500;
const ZIP_TIMEOUT_MS = 120000;

export async function createJob(
  userId: number,
  state: string,
  zipCodes: string[],
  businessType: string,
  queueItemId?: number,
  concurrency?: number
): Promise<ScrapeJob> {
  const uniqueZips = Array.from(new Set(zipCodes));
  const dupsRemoved = zipCodes.length - uniqueZips.length;
  const jobConcurrency = Math.min(Math.max(concurrency || DEFAULT_CONCURRENCY, 1), MAX_CONCURRENCY);

  const jobId = generateJobId();

  let dbJobId: number | null = null;
  try {
    const dbJob = await storage.createScrapeJob({
      userId,
      state,
      businessType,
      zipCodes: uniqueZips,
      completedZips: [],
      failedZips: [],
      sessionIds: [],
      totalResults: 0,
      duplicatesRemoved: 0,
      status: "running",
      concurrency: jobConcurrency,
      zipLogs: [],
      startedAt: new Date(),
    });
    dbJobId = dbJob.id;
  } catch (err) {
    console.error("[SCRAPE JOB] Failed to create DB job record:", err);
  }

  const job: ScrapeJob = {
    jobId,
    dbJobId,
    userId,
    state,
    zipCodes: uniqueZips,
    businessType,
    status: "running",
    currentZipIndex: 0,
    totalZips: uniqueZips.length,
    currentPhase: "starting",
    currentMessage: dupsRemoved > 0
      ? `Removed ${dupsRemoved} duplicate zip code${dupsRemoved > 1 ? "s" : ""}. Processing ${uniqueZips.length} unique zip codes...`
      : `Starting multi-zip search across ${uniqueZips.length} zip codes...`,
    events: [],
    errors: [],
    result: null,
    startedAt: new Date(),
    completedAt: null,
    stopRequested: false,
    zipsCompleted: 0,
    concurrency: jobConcurrency,
  };

  jobs.set(jobId, job);
  if (queueItemId) {
    queueItemJobMap.set(jobId, queueItemId);
  }

  emitProgress(jobId, {
    phase: "starting",
    current: 0,
    total: uniqueZips.length,
    message: job.currentMessage,
    currentZip: 0,
    totalZips: uniqueZips.length,
    zipsCompleted: 0,
  });

  return job;
}

export function getJob(jobId: string): ScrapeJob | undefined {
  return jobs.get(jobId);
}

export function getActiveJobForUser(userId: number): ScrapeJob | undefined {
  for (const job of jobs.values()) {
    if (job.userId === userId && job.status === "running") {
      return job;
    }
  }
  return undefined;
}

export function getRecentJobForUser(userId: number): ScrapeJob | undefined {
  let latest: ScrapeJob | undefined;
  for (const job of jobs.values()) {
    if (job.userId !== userId) continue;
    const age = Date.now() - job.startedAt.getTime();
    if (age > 3600000) continue;
    if (!latest || job.startedAt > latest.startedAt) {
      latest = job;
    }
  }
  return latest;
}

export function stopJob(jobId: string): boolean {
  const job = jobs.get(jobId);
  if (!job || job.status !== "running") return false;
  job.stopRequested = true;
  return true;
}

export function stopQueueJob(queueItemId: number): boolean {
  for (const [jobId, qid] of queueItemJobMap.entries()) {
    if (qid === queueItemId) {
      return stopJob(jobId);
    }
  }
  for (const job of jobs.values()) {
    if (job.status === "running") {
      const mappedQueueId = queueItemJobMap.get(job.jobId);
      if (mappedQueueId === queueItemId) {
        return stopJob(job.jobId);
      }
    }
  }
  return false;
}

export function subscribeToJob(
  jobId: string,
  fromIndex: number,
  callback: (event: ScrapeJobProgress) => void
): () => void {
  const job = jobs.get(jobId);
  if (!job) return () => {};

  if (job.events.length > 0) {
    const lastEvent = job.events[job.events.length - 1];
    callback(lastEvent);
  }

  const emitter = getEmitter(jobId);
  const handler = (event: ScrapeJobProgress) => callback(event);
  emitter.on("progress", handler);

  return () => {
    emitter.off("progress", handler);
  };
}

async function persistZipResult(
  job: ScrapeJob,
  zip: string,
  status: "completed" | "failed",
  sessionId: number | undefined,
  leadsFound: number,
  startTime: Date,
  error?: string
) {
  if (!job.dbJobId) return;
  const logEntry: ZipLogEntry = {
    zip,
    status,
    startTime: startTime.toISOString(),
    endTime: new Date().toISOString(),
    leadsFound,
    error,
    sessionId,
  };
  try {
    const dbJob = await storage.getScrapeJob(job.dbJobId);
    if (!dbJob) return;

    const completedZips = [...(dbJob.completedZips || [])];
    const failedZips = [...(dbJob.failedZips || [])];
    const sessionIds = [...(dbJob.sessionIds || [])];
    const zipLogs = [...((dbJob.zipLogs as ZipLogEntry[]) || [])];

    if (status === "completed") {
      if (!completedZips.includes(zip)) completedZips.push(zip);
    } else {
      if (!failedZips.includes(zip)) failedZips.push(zip);
    }
    if (sessionId && !sessionIds.includes(sessionId)) sessionIds.push(sessionId);
    zipLogs.push(logEntry);

    await storage.updateScrapeJob(job.dbJobId, {
      completedZips,
      failedZips,
      sessionIds,
      totalResults: (dbJob.totalResults || 0) + leadsFound,
      zipLogs,
    });
  } catch (err) {
    console.error("[SCRAPE JOB] Failed to persist zip result:", err);
  }
}

export async function runJob(jobId: string): Promise<void> {
  const job = jobs.get(jobId);
  if (!job) return;

  const { state, zipCodes, businessType, userId } = job;
  const concurrency = job.concurrency;

  const allSessionIds: number[] = [];
  let allLeadCount = 0;
  let duplicatesRemoved = 0;
  let zipsCompleted = 0;
  const failedZips: string[] = [];
  const crossZipDedupKeys = new Set<string>();
  const isResumed = job.zipsCompleted > 0 && job.dbJobId;

  try {
    if (isResumed && job.dbJobId) {
      const dbJob = await storage.getScrapeJob(job.dbJobId);
      if (dbJob) {
        const priorSessionIds = dbJob.sessionIds || [];
        allSessionIds.push(...priorSessionIds);
        for (const sid of priorSessionIds) {
          try {
            const session = await storage.getScrapeSession(sid);
            if (session) {
              const leads = await storage.getScrapedLeads(sid);
              for (const lead of leads) {
                const key = `${(lead.businessName || "").toLowerCase().trim()}|${(lead.phone || "").replace(/\D/g, "")}`;
                crossZipDedupKeys.add(key);
              }
              allLeadCount += leads.length;
            }
          } catch (err) {
            console.warn(`[SCRAPE JOB] Error loading prior session ${sid} for dedup:`, err);
          }
        }
        zipsCompleted = dbJob.completedZips?.length || 0;
        console.log(`[SCRAPE JOB] Resume: seeded ${allLeadCount} leads, ${crossZipDedupKeys.size} dedup keys from ${priorSessionIds.length} prior sessions`);
      }
    }

    const { runScrape, expandKeywords } = await import("./miroscrape");

    emitProgress(jobId, {
      phase: "keywords",
      current: 0,
      total: zipCodes.length,
      message: `Expanding AI keywords for "${businessType}" (one time only)...`,
      currentZip: 0,
      totalZips: zipCodes.length,
      zipsCompleted: 0,
    });

    async function buildResultFromDB() {
      const seen = new Set<string>();
      const uniqueLeads: any[] = [];
      let dupsRemoved = 0;
      for (const sid of allSessionIds) {
        try {
          const leads = await storage.getScrapedLeads(sid);
          for (const lead of leads) {
            const key = `${(lead.businessName || "").toLowerCase().trim()}|${(lead.phone || "").replace(/\D/g, "")}`;
            if (!seen.has(key)) {
              seen.add(key);
              uniqueLeads.push(lead);
            } else {
              dupsRemoved++;
            }
          }
        } catch (err) {
          console.warn(`[SCRAPE JOB] Error loading session ${sid} for result build:`, err);
        }
      }
      return { uniqueLeads, dupsRemoved, totalFound: uniqueLeads.length + dupsRemoved };
    }

    async function buildPartialResult() {
      const { uniqueLeads, dupsRemoved, totalFound } = await buildResultFromDB();
      job.result = {
        leads: uniqueLeads,
        sessionIds: allSessionIds,
        stats: {
          totalZips: job.totalZips,
          totalFound,
          duplicatesRemoved: dupsRemoved,
          uniqueResults: uniqueLeads.length,
        },
        session: {
          id: allSessionIds[0] || 0,
          state,
          zipCode: zipCodes.slice(0, zipsCompleted).join(", "),
          businessType,
          totalResults: uniqueLeads.length,
          status: "stopped",
          createdAt: job.startedAt.toISOString(),
        },
      };
    }

    if (job.stopRequested) { await buildPartialResult(); await finishJob(job, "stopped"); return; }

    const feedback = await storage.getKeywordFeedback(businessType);
    const cachedKeywords = await expandKeywords(businessType, feedback);

    emitProgress(jobId, {
      phase: "keywords_ready",
      current: 0,
      total: zipCodes.length,
      message: `Keywords ready: ${cachedKeywords.join(", ")}. Starting ${zipCodes.length} zip codes (${concurrency} at a time)...`,
      currentZip: 0,
      totalZips: zipCodes.length,
      zipsCompleted: 0,
    });

    async function processZip(zip: string, index: number, isRetry = false): Promise<void> {
      if (job.stopRequested) return;

      const zipStartTime = new Date();

      emitProgress(jobId, {
        phase: isRetry ? "retry_zip_start" : "zip_start",
        current: zipsCompleted,
        total: zipCodes.length,
        message: isRetry
          ? `Retrying zip ${zip}...`
          : `Starting zip ${zip} (${index + 1} of ${zipCodes.length})...`,
        currentZip: index + 1,
        totalZips: zipCodes.length,
        zip,
        zipsCompleted,
      });

      const session = await storage.createScrapeSession({
        userId,
        state,
        zipCode: zip,
        businessType,
        expandedKeywords: cachedKeywords,
        totalResults: 0,
        status: "running",
      });
      allSessionIds.push(session.id);

      try {
        let zipTimer: ReturnType<typeof setTimeout> | null = null;
        const scrapePromise = runScrape(session.id, state, zip, businessType, userId, (progress) => {
          emitProgress(jobId, {
            ...progress,
            currentZip: index + 1,
            totalZips: zipCodes.length,
            zip,
            zipsCompleted,
          });
        }, cachedKeywords);

        const timeoutPromise = new Promise<never>((_, reject) => {
          zipTimer = setTimeout(() => reject(new Error(`Zip ${zip} timed out after ${ZIP_TIMEOUT_MS / 1000}s`)), ZIP_TIMEOUT_MS);
        });

        try {
          await Promise.race([scrapePromise, timeoutPromise]);
        } finally {
          if (zipTimer) clearTimeout(zipTimer);
        }

        const leads = await storage.getScrapedLeads(session.id);
        let newLeads = 0;
        for (const lead of leads) {
          const key = `${(lead.businessName || "").toLowerCase().trim()}|${(lead.phone || "").replace(/\D/g, "")}`;
          if (!crossZipDedupKeys.has(key)) {
            crossZipDedupKeys.add(key);
            newLeads++;
          }
        }
        allLeadCount += leads.length;

        if (!isRetry) {
          zipsCompleted++;
          job.zipsCompleted = zipsCompleted;
        }

        await persistZipResult(job, zip, "completed", session.id, leads.length, zipStartTime);

        emitProgress(jobId, {
          phase: isRetry ? "retry_zip_complete" : "zip_complete",
          current: zipsCompleted,
          total: zipCodes.length,
          message: isRetry
            ? `Retry succeeded for zip ${zip} (${leads.length} leads, ${newLeads} new)`
            : `Completed zip ${zip} — ${zipsCompleted}/${zipCodes.length} done (${leads.length} leads, ${newLeads} new)`,
          currentZip: index + 1,
          totalZips: zipCodes.length,
          zip,
          zipsCompleted,
        });
      } catch (zipErr: any) {
        if (!isRetry) {
          zipsCompleted++;
          job.zipsCompleted = zipsCompleted;
        }
        failedZips.push(zip);
        const errMsg = isRetry
          ? `Retry failed for zip ${zip}: ${zipErr.message}`
          : `Error on zip ${zip}: ${zipErr.message}`;
        job.errors.push(errMsg);

        await persistZipResult(job, zip, "failed", session.id, 0, zipStartTime, zipErr.message);

        emitProgress(jobId, {
          phase: "zip_error",
          current: zipsCompleted,
          total: zipCodes.length,
          message: errMsg,
          currentZip: index + 1,
          totalZips: zipCodes.length,
          zip,
          zipsCompleted,
        });
        try { await storage.updateScrapeSession(session.id, { status: "failed" }); } catch (e) { console.warn(`[SCRAPE ZIP] Failed to mark session ${session.id} as failed:`, e); }
      }
    }

    let effectiveConcurrency = concurrency;
    for (let i = 0; i < zipCodes.length; i += effectiveConcurrency) {
      if (job.stopRequested) { await buildPartialResult(); await finishJob(job, "stopped"); return; }

      const mem = getMemoryUsageMB();
      if (mem.heapUsed > MEMORY_ABORT_MB) {
        console.error(`[SCRAPE MEM] ABORT: heap=${mem.heapUsed}MB exceeds ${MEMORY_ABORT_MB}MB limit. Stopping job gracefully.`);
        job.errors.push(`Memory limit reached (${mem.heapUsed}MB). Job stopped to protect server stability.`);
        clearFetchQueue();
        await buildPartialResult();
        await finishJob(job, "stopped");
        return;
      }
      if (mem.heapUsed > MEMORY_DEGRADE_MB) {
        console.warn(`[SCRAPE MEM] DEGRADE: heap=${mem.heapUsed}MB > ${MEMORY_DEGRADE_MB}MB. Reducing concurrency to 1.`);
        effectiveConcurrency = 1;
        try { global.gc?.(); } catch {}
      } else if (mem.heapUsed > MEMORY_WARN_MB) {
        console.warn(`[SCRAPE MEM] WARNING: heap=${mem.heapUsed}MB > ${MEMORY_WARN_MB}MB. Pausing 5s for GC...`);
        try { global.gc?.(); } catch {}
        await new Promise(r => setTimeout(r, 5000));
        if (effectiveConcurrency > 3) effectiveConcurrency = 3;
      }

      const batch = zipCodes.slice(i, i + effectiveConcurrency);
      await Promise.allSettled(
        batch.map((zip, batchIdx) => processZip(zip, i + batchIdx))
      );

      try { global.gc?.(); } catch {}
      await new Promise(r => setTimeout(r, 1000));
    }

    if (job.stopRequested) { await buildPartialResult(); await finishJob(job, "stopped"); return; }

    if (failedZips.length > 0 && !job.stopRequested) {
      const retryZips = [...failedZips];
      failedZips.length = 0;

      emitProgress(jobId, {
        phase: "retrying",
        current: zipsCompleted,
        total: zipCodes.length,
        message: `Retrying ${retryZips.length} failed zip code${retryZips.length > 1 ? "s" : ""}: ${retryZips.join(", ")}...`,
        currentZip: zipsCompleted,
        totalZips: zipCodes.length,
        zipsCompleted,
      });

      for (let i = 0; i < retryZips.length; i += concurrency) {
        if (job.stopRequested) { await buildPartialResult(); await finishJob(job, "stopped"); return; }

        const batch = retryZips.slice(i, i + effectiveConcurrency);
        await Promise.allSettled(
          batch.map((zip, batchIdx) => {
            const originalIndex = zipCodes.indexOf(zip);
            return processZip(zip, originalIndex >= 0 ? originalIndex : i + batchIdx, true);
          })
        );
      }
    }

    const permanentlyFailedZips = [...failedZips];
    if (permanentlyFailedZips.length > 0) {
      console.log(`[SCRAPE JOB] ${permanentlyFailedZips.length} zip(s) failed after retry: ${permanentlyFailedZips.join(", ")}`);
    }

    if (job.stopRequested) { await buildPartialResult(); await finishJob(job, "stopped"); return; }

    emitProgress(jobId, {
      phase: "deduplicating",
      current: zipCodes.length,
      total: zipCodes.length,
      message: "Deduplicating results across all zip codes...",
      currentZip: zipCodes.length,
      totalZips: zipCodes.length,
      zipsCompleted: zipCodes.length,
    });

    const { uniqueLeads, dupsRemoved: finalDups, totalFound } = await buildResultFromDB();
    duplicatesRemoved = finalDups;

    const totalZipCount = job.totalZips;
    const result: ScrapeJobResult = {
      leads: uniqueLeads,
      sessionIds: allSessionIds,
      stats: {
        totalZips: totalZipCount,
        totalFound,
        duplicatesRemoved,
        uniqueResults: uniqueLeads.length,
        ...(permanentlyFailedZips.length > 0 ? { failedZips: permanentlyFailedZips } : {}),
      },
      session: {
        id: allSessionIds[0] || 0,
        state,
        zipCode: zipCodes.join(", "),
        businessType,
        totalResults: uniqueLeads.length,
        status: "completed",
        createdAt: job.startedAt.toISOString(),
      },
    };

    job.result = result;

    emitProgress(jobId, {
      phase: "complete",
      current: totalZipCount,
      total: totalZipCount,
      message: `Completed! Found ${uniqueLeads.length} unique businesses across ${totalZipCount} zip codes (${duplicatesRemoved} duplicates removed)`,
      currentZip: totalZipCount,
      totalZips: totalZipCount,
      zipsCompleted: totalZipCount,
    });

    await finishJob(job, "completed");
  } catch (err: any) {
    console.error("[SCRAPE JOB] Fatal error:", err);
    job.errors.push(err.message);

    emitProgress(jobId, {
      phase: "error",
      current: 0,
      total: 0,
      message: `Search failed: ${err.message}`,
    });

    await finishJob(job, "failed");
  }
}

async function finishJob(job: ScrapeJob, status: "completed" | "failed" | "stopped") {
  job.status = status;
  job.completedAt = new Date();

  if (status === "stopped") {
    emitProgress(job.jobId, {
      phase: "stopped",
      current: job.currentZipIndex,
      total: job.totalZips,
      message: `Search stopped after ${job.zipsCompleted} of ${job.totalZips} zip codes`,
      currentZip: job.currentZipIndex,
      totalZips: job.totalZips,
    });
  }

  if (job.dbJobId) {
    try {
      const updateData: any = {
        status,
        completedAt: new Date(),
      };
      if (job.result) {
        updateData.duplicatesRemoved = job.result.stats.duplicatesRemoved;
      }
      if (status === "failed") {
        updateData.error = job.errors.join("; ") || "Unknown error";
      }
      await storage.updateScrapeJob(job.dbJobId, updateData);
    } catch (err) {
      console.error("[SCRAPE JOB] Failed to update DB job on finish:", err);
    }
  }

  const queueItemId = queueItemJobMap.get(job.jobId);
  if (queueItemId) {
    queueItemJobMap.delete(job.jobId);
    try {
      const queueStatus = status === "completed" ? "completed" : status === "stopped" ? "stopped" : "failed";
      const updateData: any = {
        status: queueStatus,
        completedAt: new Date(),
      };
      if (job.result) {
        updateData.sessionIds = job.result.sessionIds;
        updateData.totalResults = job.result.stats.uniqueResults;
      }
      if (status === "failed") {
        updateData.error = job.errors.join("; ") || "Unknown error";
      }
      await storage.updateScrapeQueueItem(queueItemId, updateData);

      setTimeout(() => startQueueForUser(job.userId), 2000);
    } catch (err) {
      console.error("[ScrapeQueue] Error updating queue item:", err);
    }
  }

  setTimeout(() => {
    jobs.delete(job.jobId);
    const emitter = jobEmitters.get(job.jobId);
    if (emitter) {
      emitter.removeAllListeners();
      jobEmitters.delete(job.jobId);
    }
  }, 3600000);
}

export async function startQueueForUser(userId: number): Promise<ScrapeJob | null> {
  const activeJob = getActiveJobForUser(userId);
  if (activeJob) return null;

  const nextItem = await storage.getNextPendingScrapeQueueItem(userId);
  if (!nextItem) return null;

  const claimed = await storage.updateScrapeQueueItem(nextItem.id, {
    status: "running",
    startedAt: new Date(),
  });
  if (!claimed || claimed.status !== "running") return null;

  const job = await createJob(userId, nextItem.state, nextItem.zipCodes, nextItem.businessType, nextItem.id);

  await storage.updateScrapeQueueItem(nextItem.id, { jobId: job.jobId });

  runJob(job.jobId).catch(err => {
    console.error(`[SCRAPE JOB] Unhandled error in runJob(${job.jobId}):`, err);
    storage.updateScrapeJob(job.jobId, { status: "failed" }).catch(() => {});
  });

  return job;
}

export async function markInterruptedJobsAsPaused(): Promise<number> {
  try {
    const runningJobs = await storage.getPausedScrapeJobs();
    let count = 0;
    for (const dbJob of runningJobs) {
      await storage.updateScrapeJob(dbJob.id, { status: "paused" });
      count++;
      console.log(`[SCRAPE JOB] Marked interrupted job ${dbJob.id} (${dbJob.businessType} in ${dbJob.state}) as paused — ${dbJob.completedZips?.length || 0}/${dbJob.zipCodes.length} zips done`);
    }
    return count;
  } catch (err) {
    console.error("[SCRAPE JOB] Error marking interrupted jobs as paused:", err);
    return 0;
  }
}

export async function resumeJob(dbJobId: number, userId: number): Promise<ScrapeJob | null> {
  const dbJob = await storage.getScrapeJob(dbJobId);
  if (!dbJob) return null;
  if (dbJob.userId !== userId) return null;
  if (dbJob.status !== "paused" && dbJob.status !== "failed" && dbJob.status !== "stopped") return null;

  const existingActive = getActiveJobForUser(userId);
  if (existingActive) return null;

  const completedSet = new Set(dbJob.completedZips || []);
  const remainingZips = dbJob.zipCodes.filter(z => !completedSet.has(z));

  if (remainingZips.length === 0) {
    await storage.updateScrapeJob(dbJobId, { status: "completed", completedAt: new Date() });
    return null;
  }

  await storage.updateScrapeJob(dbJobId, {
    status: "running",
    failedZips: [],
    startedAt: new Date(),
  });

  const jobId = generateJobId();
  const job: ScrapeJob = {
    jobId,
    dbJobId,
    userId: dbJob.userId,
    state: dbJob.state,
    zipCodes: remainingZips,
    businessType: dbJob.businessType,
    status: "running",
    currentZipIndex: 0,
    totalZips: dbJob.zipCodes.length,
    currentPhase: "resuming",
    currentMessage: `Resuming: ${completedSet.size} zips done, ${remainingZips.length} remaining...`,
    events: [],
    errors: [],
    result: null,
    startedAt: new Date(),
    completedAt: null,
    stopRequested: false,
    zipsCompleted: completedSet.size,
    concurrency: dbJob.concurrency || DEFAULT_CONCURRENCY,
  };

  jobs.set(jobId, job);

  emitProgress(jobId, {
    phase: "resuming",
    current: completedSet.size,
    total: dbJob.zipCodes.length,
    message: job.currentMessage,
    currentZip: completedSet.size,
    totalZips: dbJob.zipCodes.length,
    zipsCompleted: completedSet.size,
  });

  runJob(jobId).catch((err) => {
    console.error("[SCRAPE JOB] Unhandled error in resumed job:", err);
  });

  return job;
}

export function stopAllRunningJobs() {
  let count = 0;
  for (const job of jobs.values()) {
    if (job.status === "running") {
      job.stopRequested = true;
      job.errors.push("Emergency stop: server stability protection");
      count++;
    }
  }
  if (count > 0) {
    console.warn(`[SCRAPE JOB] Emergency stop: flagged ${count} running job(s) to stop`);
    clearFetchQueue();
  }
  return count;
}

let memoryMonitorInterval: ReturnType<typeof setInterval> | null = null;

export function startMemoryMonitor() {
  if (memoryMonitorInterval) return;
  memoryMonitorInterval = setInterval(() => {
    const hasRunning = Array.from(jobs.values()).some(j => j.status === "running");
    if (!hasRunning) return;
    const mem = getMemoryUsageMB();
    console.log(`[SCRAPE MEM] Health: heap=${mem.heapUsed}MB, rss=${mem.rss}MB, activeFetches=${getActiveFetchCount()}, runningJobs=${Array.from(jobs.values()).filter(j => j.status === "running").length}`);
  }, 60000);
}

export function getActiveJobs() {
  return Array.from(jobs.values()).filter(j => j.status === "running" || j.status === "pending");
}

export function getScrapeHealthInfo() {
  const allJobs = Array.from(jobs.values());
  const running = allJobs.filter(j => j.status === "running");
  const completed = allJobs.filter(j => j.status === "completed");
  const failed = allJobs.filter(j => j.status === "failed");
  return {
    totalInMemory: allJobs.length,
    running: running.length,
    completed: completed.length,
    failed: failed.length,
    stopped: allJobs.filter(j => j.status === "stopped").length,
  };
}

export function cleanupOldJobs() {
  const cutoff = Date.now() - 3600000;
  for (const [id, job] of jobs.entries()) {
    if (job.status !== "running" && job.startedAt.getTime() < cutoff) {
      jobs.delete(id);
      const emitter = jobEmitters.get(id);
      if (emitter) {
        emitter.removeAllListeners();
        jobEmitters.delete(id);
      }
    }
  }
}
