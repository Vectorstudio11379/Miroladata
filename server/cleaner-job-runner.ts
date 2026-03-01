import { storage } from "./storage";
import { checkWrongState, checkCleanerDuplicate, checkWrongBusinessType } from "./cleaner-engine";
import { broadcastCleanerProgress } from "./sse";
import {
  normalizePhone,
  normalizeTown,
  normalizeState,
  normalizeZip,
  normalizeBusinessName,
  normalizeWebsite,
} from "./rules-engine";

type CleanerJobProgress = {
  jobId: number;
  userId: number;
  processed: number;
  total: number;
  cleanCount: number;
  flaggedCount: number;
  duplicatesCount: number;
  wrongStateCount: number;
  wrongBusinessCount: number;
  status: "running" | "completed" | "failed" | "cancelled";
  startedAt: number;
  error?: string;
  cancelled: boolean;
};

type DupCheckEntry = {
  index: number;
  id: number;
  phone: string;
  zip: string;
  town: string;
  state: string;
  bizName: string;
  website: string;
  data: Record<string, string>;
};

const activeJobs = new Map<number, CleanerJobProgress>();

const PAGE_SIZE = 500;
const BATCH_WRITE_SIZE = 50;
const MEMORY_WARN_MB = 500;

function getMemoryMB(): number {
  return Math.round(process.memoryUsage().heapUsed / 1024 / 1024);
}

function flexField(data: Record<string, string>, ...keys: string[]): string {
  for (const k of keys) {
    const val = data[k];
    if (val && val.trim()) return val.trim();
    const upperK = k.toUpperCase();
    const lowerK = k.toLowerCase();
    if (data[upperK] && data[upperK].trim()) return data[upperK].trim();
    if (data[lowerK] && data[lowerK].trim()) return data[lowerK].trim();
  }
  for (const [key, val] of Object.entries(data)) {
    const lk = key.toLowerCase().replace(/[\s_-]+/g, "");
    for (const k of keys) {
      const target = k.toLowerCase().replace(/[\s_-]+/g, "");
      if (lk === target || lk.includes(target)) {
        if (val && val.trim()) return val.trim();
      }
    }
  }
  return "";
}

export function getCleanerJobProgress(jobId: number): CleanerJobProgress | null {
  return activeJobs.get(jobId) || null;
}

export function isCleanerJobRunning(jobId: number): boolean {
  const job = activeJobs.get(jobId);
  return !!job && job.status === "running";
}

export function cancelCleanerJob(jobId: number): boolean {
  const job = activeJobs.get(jobId);
  if (job && job.status === "running") {
    job.cancelled = true;
    return true;
  }
  return false;
}

function yieldEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

export function runCleanerJobInBackground(jobId: number, userId: number): void {
  if (activeJobs.has(jobId) && activeJobs.get(jobId)!.status === "running") {
    console.warn(`[CLEANER] JOB_ALREADY_RUNNING: jobId=${jobId}`);
    return;
  }

  const progress: CleanerJobProgress = {
    jobId,
    userId,
    processed: 0,
    total: 0,
    cleanCount: 0,
    flaggedCount: 0,
    duplicatesCount: 0,
    wrongStateCount: 0,
    wrongBusinessCount: 0,
    status: "running",
    startedAt: Date.now(),
    cancelled: false,
  };

  activeJobs.set(jobId, progress);

  setImmediate(async () => {
    try {
      await executeCleanerJob(progress);
    } catch (err: any) {
      console.error(`[CLEANER] JOB_FAILED: jobId=${jobId} error=${err.message}`);
      progress.status = "failed";
      progress.error = err.message;
      try {
        await storage.updateCleaningJob(jobId, { status: "failed" } as any);
      } catch {}
      broadcastCleanerProgress(userId, {
        jobId,
        processed: progress.processed,
        total: progress.total,
        cleanCount: progress.cleanCount,
        flaggedCount: progress.flaggedCount,
        status: "failed",
      });
    } finally {
      setTimeout(() => activeJobs.delete(jobId), 60000);
    }
  });
}

async function executeCleanerJob(progress: CleanerJobProgress): Promise<void> {
  const { jobId, userId } = progress;

  const job = await storage.getCleaningJob(jobId);
  if (!job) throw new Error("Job not found");

  const totalRows = await storage.getCleaningJobRowCount(jobId);
  progress.total = totalRows;

  console.log(`[CLEANER] JOB_START: jobId=${jobId} rows=${totalRows} memory=${getMemoryMB()}MB`);

  const checks = (job.checksEnabled as any) || { wrongState: true, duplicates: true, wrongBusinessType: true };

  let keywords: any[] = [];
  if (checks.wrongBusinessType) {
    keywords = await storage.getBusinessTypeKeywords();
  }

  const processedForDup: DupCheckEntry[] = [];
  let offset = 0;
  const pendingUpdates: Array<{id: number, resultStatus: string, reasons: any[], matchedRowId: number | null}> = [];
  let globalIndex = 0;

  while (offset < totalRows) {
    if (progress.cancelled) {
      console.log(`[CLEANER] JOB_CANCELLED: jobId=${jobId} processed=${progress.processed}/${totalRows}`);
      progress.status = "cancelled";
      await storage.updateCleaningJob(jobId, { status: "draft" } as any);
      broadcastCleanerProgress(userId, {
        jobId,
        processed: progress.processed,
        total: totalRows,
        cleanCount: progress.cleanCount,
        flaggedCount: progress.flaggedCount,
        status: "cancelled",
      });
      return;
    }

    const rows = await storage.getCleaningJobRowsPaginated(jobId, offset, PAGE_SIZE);
    if (rows.length === 0) break;

    for (const row of rows) {
      if (progress.cancelled) break;

      const rowData = row.data as Record<string, string>;
      const reasons: Array<{ type: string; message: string; metadata?: Record<string, any> }> = [];
      let matchedRowId: number | null = null;

      if (checks.wrongState && job.targetState) {
        const stateResult = checkWrongState(rowData, job.targetState);
        if (stateResult) {
          reasons.push(stateResult);
          progress.wrongStateCount++;
        }
      }

      if (checks.duplicates) {
        const dupResult = checkCleanerDuplicate(
          rowData,
          globalIndex,
          processedForDup
        );
        if (dupResult.isDuplicate && dupResult.reason) {
          reasons.push(dupResult.reason);
          matchedRowId = dupResult.matchedRowId ?? null;
          progress.duplicatesCount++;
        }
      }

      if (checks.wrongBusinessType && job.targetBusinessType) {
        const bizResult = checkWrongBusinessType(rowData, job.targetBusinessType, keywords);
        if (bizResult) {
          reasons.push(bizResult);
          progress.wrongBusinessCount++;
        }
      }

      const resultStatus = reasons.length > 0 ? "flagged" : "clean";
      if (resultStatus === "clean") progress.cleanCount++;
      else progress.flaggedCount++;

      pendingUpdates.push({ id: row.id, resultStatus, reasons, matchedRowId });

      processedForDup.push({
        index: globalIndex,
        id: row.id,
        phone: normalizePhone(flexField(rowData, "phone", "phone_number", "phonenumber", "telephone")),
        zip: normalizeZip(flexField(rowData, "zip_code", "zip", "zipcode", "postal_code")),
        town: normalizeTown(flexField(rowData, "town", "city", "municipality")),
        state: normalizeState(flexField(rowData, "state")),
        bizName: normalizeBusinessName(flexField(rowData, "business_name", "businessname", "company", "name")),
        website: normalizeWebsite(flexField(rowData, "website", "url", "web")),
        data: rowData,
      });

      globalIndex++;
      progress.processed++;

      if (pendingUpdates.length >= BATCH_WRITE_SIZE) {
        await storage.batchUpdateCleaningJobRows(pendingUpdates);
        pendingUpdates.length = 0;
        await yieldEventLoop();
      }
    }

    if (pendingUpdates.length > 0) {
      await storage.batchUpdateCleaningJobRows(pendingUpdates);
      pendingUpdates.length = 0;
    }

    offset += PAGE_SIZE;

    if (progress.cancelled) break;

    const memMB = getMemoryMB();
    console.log(`[CLEANER] BATCH: jobId=${jobId} processed=${progress.processed}/${totalRows} clean=${progress.cleanCount} flagged=${progress.flaggedCount} memory=${memMB}MB`);

    broadcastCleanerProgress(userId, {
      jobId,
      processed: progress.processed,
      total: totalRows,
      cleanCount: progress.cleanCount,
      flaggedCount: progress.flaggedCount,
      status: "running",
    });

    if (memMB > MEMORY_WARN_MB) {
      console.warn(`[CLEANER] MEMORY_HIGH: jobId=${jobId} heap=${memMB}MB — pausing 2s for GC`);
      await new Promise(r => setTimeout(r, 2000));
    }

    await yieldEventLoop();
  }

  if (progress.cancelled) {
    console.log(`[CLEANER] JOB_CANCELLED: jobId=${jobId} processed=${progress.processed}/${totalRows}`);
    progress.status = "cancelled";
    await storage.updateCleaningJob(jobId, { status: "draft" } as any);
    broadcastCleanerProgress(userId, {
      jobId,
      processed: progress.processed,
      total: totalRows,
      cleanCount: progress.cleanCount,
      flaggedCount: progress.flaggedCount,
      status: "cancelled",
    });
    return;
  }

  const durationSec = Math.round((Date.now() - progress.startedAt) / 1000);
  console.log(`[CLEANER] JOB_COMPLETE: jobId=${jobId} duration=${durationSec}s clean=${progress.cleanCount} flagged=${progress.flaggedCount} memory=${getMemoryMB()}MB`);

  await storage.updateCleaningJob(jobId, {
    status: "completed",
    cleanRows: progress.cleanCount,
    flaggedRows: progress.flaggedCount,
    duplicatesCount: progress.duplicatesCount,
    wrongStateCount: progress.wrongStateCount,
    wrongBusinessCount: progress.wrongBusinessCount,
    totalRows: totalRows,
    completedAt: new Date(),
  } as any);

  progress.status = "completed";

  broadcastCleanerProgress(userId, {
    jobId,
    processed: progress.processed,
    total: totalRows,
    cleanCount: progress.cleanCount,
    flaggedCount: progress.flaggedCount,
    status: "completed",
  });
}
