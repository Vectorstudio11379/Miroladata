import { storage } from "./storage";
import { EventEmitter } from "events";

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

export interface ScrapeJob {
  jobId: string;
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

export function createJob(
  userId: number,
  state: string,
  zipCodes: string[],
  businessType: string,
  queueItemId?: number
): ScrapeJob {
  const uniqueZips = Array.from(new Set(zipCodes));
  const dupsRemoved = zipCodes.length - uniqueZips.length;

  const jobId = generateJobId();
  const job: ScrapeJob = {
    jobId,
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

const ZIP_CONCURRENCY = 10;

export async function runJob(jobId: string): Promise<void> {
  const job = jobs.get(jobId);
  if (!job) return;

  const { state, zipCodes, businessType, userId } = job;

  const allSessionIds: number[] = [];
  const allLeads: any[] = [];
  let duplicatesRemoved = 0;
  let zipsCompleted = 0;
  const failedZips: string[] = [];

  try {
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

    function buildPartialResult() {
      const seen = new Set<string>();
      const uniqueLeads: any[] = [];
      let dupsRemoved = 0;
      for (const lead of allLeads) {
        const key = `${(lead.businessName || "").toLowerCase().trim()}|${(lead.phone || "").replace(/\D/g, "")}`;
        if (!seen.has(key)) {
          seen.add(key);
          uniqueLeads.push(lead);
        } else {
          dupsRemoved++;
        }
      }
      job.result = {
        leads: uniqueLeads,
        sessionIds: allSessionIds,
        stats: {
          totalZips: zipCodes.length,
          totalFound: allLeads.length,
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

    if (job.stopRequested) { buildPartialResult(); finishJob(job, "stopped"); return; }

    const feedback = await storage.getKeywordFeedback(businessType);
    const cachedKeywords = await expandKeywords(businessType, feedback);

    emitProgress(jobId, {
      phase: "keywords_ready",
      current: 0,
      total: zipCodes.length,
      message: `Keywords ready: ${cachedKeywords.join(", ")}. Starting ${zipCodes.length} zip codes (${ZIP_CONCURRENCY} at a time)...`,
      currentZip: 0,
      totalZips: zipCodes.length,
      zipsCompleted: 0,
    });

    async function processZip(zip: string, index: number, isRetry = false): Promise<void> {
      if (job.stopRequested) return;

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
        const ZIP_TIMEOUT_MS = 180000;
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
        allLeads.push(...leads);

        if (!isRetry) {
          zipsCompleted++;
          job.zipsCompleted = zipsCompleted;
        }
        emitProgress(jobId, {
          phase: isRetry ? "retry_zip_complete" : "zip_complete",
          current: zipsCompleted,
          total: zipCodes.length,
          message: isRetry
            ? `Retry succeeded for zip ${zip} (${leads.length} leads found)`
            : `Completed zip ${zip} — ${zipsCompleted}/${zipCodes.length} done (${leads.length} leads found)`,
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
        try { await storage.updateScrapeSession(session.id, { status: "failed" }); } catch {}
      }
    }

    for (let i = 0; i < zipCodes.length; i += ZIP_CONCURRENCY) {
      if (job.stopRequested) { buildPartialResult(); finishJob(job, "stopped"); return; }

      const batch = zipCodes.slice(i, i + ZIP_CONCURRENCY);
      await Promise.allSettled(
        batch.map((zip, batchIdx) => processZip(zip, i + batchIdx))
      );
    }

    if (job.stopRequested) { buildPartialResult(); finishJob(job, "stopped"); return; }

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

      for (let i = 0; i < retryZips.length; i += ZIP_CONCURRENCY) {
        if (job.stopRequested) { buildPartialResult(); finishJob(job, "stopped"); return; }

        const batch = retryZips.slice(i, i + ZIP_CONCURRENCY);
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
      console.log(`[ScrapeJob] ${permanentlyFailedZips.length} zip(s) failed after retry: ${permanentlyFailedZips.join(", ")}`);
    }

    if (job.stopRequested) { buildPartialResult(); finishJob(job, "stopped"); return; }

    emitProgress(jobId, {
      phase: "deduplicating",
      current: zipCodes.length,
      total: zipCodes.length,
      message: "Deduplicating results across all zip codes...",
      currentZip: zipCodes.length,
      totalZips: zipCodes.length,
      zipsCompleted: zipCodes.length,
    });

    const seen = new Set<string>();
    const uniqueLeads: any[] = [];
    for (const lead of allLeads) {
      const key = `${(lead.businessName || "").toLowerCase().trim()}|${(lead.phone || "").replace(/\D/g, "")}`;
      if (!seen.has(key)) {
        seen.add(key);
        uniqueLeads.push(lead);
      } else {
        duplicatesRemoved++;
      }
    }

    const result: ScrapeJobResult = {
      leads: uniqueLeads,
      sessionIds: allSessionIds,
      stats: {
        totalZips: zipCodes.length,
        totalFound: allLeads.length,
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
      current: zipCodes.length,
      total: zipCodes.length,
      message: `Completed! Found ${uniqueLeads.length} unique businesses across ${zipCodes.length} zip codes (${duplicatesRemoved} duplicates removed)`,
      currentZip: zipCodes.length,
      totalZips: zipCodes.length,
      zipsCompleted: zipCodes.length,
    });

    finishJob(job, "completed");
  } catch (err: any) {
    console.error("[ScrapeJob] Fatal error:", err);
    job.errors.push(err.message);

    emitProgress(jobId, {
      phase: "error",
      current: 0,
      total: 0,
      message: `Search failed: ${err.message}`,
    });

    finishJob(job, "failed");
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
      message: `Search stopped after ${job.currentZipIndex} of ${job.totalZips} zip codes`,
      currentZip: job.currentZipIndex,
      totalZips: job.totalZips,
    });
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

  const job = createJob(userId, nextItem.state, nextItem.zipCodes, nextItem.businessType, nextItem.id);

  await storage.updateScrapeQueueItem(nextItem.id, { jobId: job.jobId });

  runJob(job.jobId);

  return job;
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
