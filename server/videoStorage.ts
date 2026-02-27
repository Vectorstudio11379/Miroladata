import { objectStorageClient } from "./replit_integrations/object_storage/objectStorage";
import * as fs from "fs";
import * as path from "path";

const BUCKET_ID = process.env.DEFAULT_OBJECT_STORAGE_BUCKET_ID || "";
const VIDEO_PREFIX = ".private/walkthroughs";

function getBucket() {
  if (!BUCKET_ID) {
    throw new Error("DEFAULT_OBJECT_STORAGE_BUCKET_ID is not set. Object storage is required for video uploads.");
  }
  return objectStorageClient.bucket(BUCKET_ID);
}

function getObjectKey(filename: string): string {
  return `${VIDEO_PREFIX}/${filename}`;
}

function getContentType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".webm") return "video/webm";
  return "video/mp4";
}

export async function saveVideoFromBuffer(filename: string, buffer: Buffer): Promise<void> {
  const key = getObjectKey(filename);
  const maxRetries = 2;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const file = getBucket().file(key);
      await file.save(buffer, {
        resumable: false,
        validation: false,
        contentType: getContentType(filename),
      });
      console.log(`[VideoStorage] Saved ${filename} (${(buffer.length / 1024 / 1024).toFixed(1)} MB) from buffer on attempt ${attempt}`);
      return;
    } catch (err: any) {
      console.error(`[VideoStorage] Error saving ${filename} from buffer (attempt ${attempt}/${maxRetries}):`, err.message);
      if (attempt === maxRetries) throw new Error(`Failed to save video after ${maxRetries} attempts: ${err.message}`);
      await new Promise(r => setTimeout(r, 2000));
    }
  }
}

export async function saveVideoFromPath(filename: string, localPath: string): Promise<void> {
  const key = getObjectKey(filename);
  const maxRetries = 2;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const fileSize = fs.statSync(localPath).size;
      const file = getBucket().file(key);
      await new Promise<void>((resolve, reject) => {
        const readStream = fs.createReadStream(localPath);
        const writeStream = file.createWriteStream({
          resumable: false,
          validation: false,
          contentType: getContentType(filename),
        });
        readStream.on("error", reject);
        writeStream.on("error", reject);
        writeStream.on("finish", resolve);
        readStream.pipe(writeStream);
      });
      console.log(`[VideoStorage] Saved ${filename} (${(fileSize / 1024 / 1024).toFixed(1)} MB) from path on attempt ${attempt}`);
      return;
    } catch (err: any) {
      console.error(`[VideoStorage] Error saving ${filename} from path (attempt ${attempt}/${maxRetries}):`, err.message);
      if (attempt === maxRetries) throw new Error(`Failed to save video after ${maxRetries} attempts: ${err.message}`);
      await new Promise(r => setTimeout(r, 2000));
    }
  }
}

export async function getVideoBuffer(filename: string): Promise<Buffer | null> {
  const file = getBucket().file(getObjectKey(filename));
  const [exists] = await file.exists();
  if (!exists) return null;
  const [contents] = await file.download();
  return contents;
}

export async function videoExists(filename: string): Promise<boolean> {
  const file = getBucket().file(getObjectKey(filename));
  const [exists] = await file.exists();
  return exists;
}

export async function deleteVideo(filename: string): Promise<void> {
  const file = getBucket().file(getObjectKey(filename));
  const [exists] = await file.exists();
  if (exists) {
    await file.delete();
  }
}

export async function getVideoStream(filename: string): Promise<{ stream: NodeJS.ReadableStream; size: number } | null> {
  const file = getBucket().file(getObjectKey(filename));
  const [exists] = await file.exists();
  if (!exists) return null;
  const [metadata] = await file.getMetadata();
  const size = Number(metadata.size || 0);
  const stream = file.createReadStream();
  return { stream, size };
}

export async function getVideoRangeStream(filename: string, start: number, end: number): Promise<{ stream: NodeJS.ReadableStream; size: number } | null> {
  const file = getBucket().file(getObjectKey(filename));
  const [exists] = await file.exists();
  if (!exists) return null;
  const [metadata] = await file.getMetadata();
  const size = Number(metadata.size || 0);
  const stream = file.createReadStream({ start, end });
  return { stream, size };
}

const HR_VIDEO_PREFIX = ".private/hr-interviews";

function getHrObjectKey(filename: string): string {
  return `${HR_VIDEO_PREFIX}/${filename}`;
}

export async function saveHrVideoFromPath(filename: string, localPath: string): Promise<void> {
  const key = getHrObjectKey(filename);
  const maxRetries = 2;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const fileSize = fs.statSync(localPath).size;
      const file = getBucket().file(key);
      await new Promise<void>((resolve, reject) => {
        const readStream = fs.createReadStream(localPath);
        const writeStream = file.createWriteStream({
          resumable: false,
          validation: false,
          contentType: getContentType(filename),
        });
        readStream.on("error", reject);
        writeStream.on("error", reject);
        writeStream.on("finish", resolve);
        readStream.pipe(writeStream);
      });
      console.log(`[HrVideoStorage] Saved ${filename} (${(fileSize / 1024 / 1024).toFixed(1)} MB) on attempt ${attempt}`);
      return;
    } catch (err: any) {
      console.error(`[HrVideoStorage] Error saving ${filename} (attempt ${attempt}/${maxRetries}):`, err.message);
      if (attempt === maxRetries) throw new Error(`Failed to save HR video after ${maxRetries} attempts: ${err.message}`);
      await new Promise(r => setTimeout(r, 2000));
    }
  }
}

export async function getHrVideoStream(filename: string): Promise<{ stream: NodeJS.ReadableStream; size: number } | null> {
  const file = getBucket().file(getHrObjectKey(filename));
  const [exists] = await file.exists();
  if (!exists) return null;
  const [metadata] = await file.getMetadata();
  const size = Number(metadata.size || 0);
  const stream = file.createReadStream();
  return { stream, size };
}

export async function getHrVideoRangeStream(filename: string, start: number, end: number): Promise<{ stream: NodeJS.ReadableStream; size: number } | null> {
  const file = getBucket().file(getHrObjectKey(filename));
  const [exists] = await file.exists();
  if (!exists) return null;
  const [metadata] = await file.getMetadata();
  const size = Number(metadata.size || 0);
  const stream = file.createReadStream({ start, end });
  return { stream, size };
}

export async function deleteHrVideo(filename: string): Promise<void> {
  const file = getBucket().file(getHrObjectKey(filename));
  const [exists] = await file.exists();
  if (exists) {
    await file.delete();
  }
}

export async function downloadVideoToLocal(filename: string, localPath: string): Promise<boolean> {
  const file = getBucket().file(getObjectKey(filename));
  const [exists] = await file.exists();
  if (!exists) return false;
  await new Promise<void>((resolve, reject) => {
    const ws = fs.createWriteStream(localPath);
    const rs = file.createReadStream();
    rs.on("error", reject);
    ws.on("error", reject);
    ws.on("finish", resolve);
    rs.pipe(ws);
  });
  return true;
}

export async function downloadHrVideoToLocal(filename: string, localPath: string): Promise<boolean> {
  const file = getBucket().file(getHrObjectKey(filename));
  const [exists] = await file.exists();
  if (!exists) return false;
  await new Promise<void>((resolve, reject) => {
    const ws = fs.createWriteStream(localPath);
    const rs = file.createReadStream();
    rs.on("error", reject);
    ws.on("error", reject);
    ws.on("finish", resolve);
    rs.pipe(ws);
  });
  return true;
}

const RECORDING_PREFIX = ".private/recordings";

function getRecordingObjectKey(filename: string): string {
  return `${RECORDING_PREFIX}/${filename}`;
}

function getAudioContentType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".wav") return "audio/wav";
  if (ext === ".m4a" || ext === ".aac") return "audio/aac";
  if (ext === ".ogg") return "audio/ogg";
  if (ext === ".webm") return "audio/webm";
  return "audio/mpeg";
}

export async function saveRecording(filename: string, buffer: Buffer): Promise<void> {
  const key = getRecordingObjectKey(filename);
  const maxRetries = 2;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const file = getBucket().file(key);
      await file.save(buffer, {
        resumable: false,
        validation: false,
        contentType: getAudioContentType(filename),
      });
      console.log(`[AudioStorage] Saved ${filename} (${(buffer.length / 1024 / 1024).toFixed(1)} MB) on attempt ${attempt}`);
      return;
    } catch (err: any) {
      console.error(`[AudioStorage] Error saving ${filename} (attempt ${attempt}/${maxRetries}):`, err.message);
      if (attempt === maxRetries) throw new Error(`Failed to save recording after ${maxRetries} attempts: ${err.message}`);
      await new Promise(r => setTimeout(r, 2000));
    }
  }
}

export async function recordingExists(filename: string): Promise<boolean> {
  try {
    const file = getBucket().file(getRecordingObjectKey(filename));
    const [exists] = await file.exists();
    return exists;
  } catch {
    return false;
  }
}

export async function getRecordingStream(filename: string): Promise<{ stream: NodeJS.ReadableStream; size: number; contentType: string } | null> {
  try {
    const file = getBucket().file(getRecordingObjectKey(filename));
    const [exists] = await file.exists();
    if (!exists) return null;
    const [metadata] = await file.getMetadata();
    const size = Number(metadata.size || 0);
    const stream = file.createReadStream();
    return { stream, size, contentType: getAudioContentType(filename) };
  } catch {
    return null;
  }
}

export async function getRecordingRangeStream(filename: string, start: number, end: number): Promise<{ stream: NodeJS.ReadableStream; size: number; contentType: string } | null> {
  try {
    const file = getBucket().file(getRecordingObjectKey(filename));
    const [exists] = await file.exists();
    if (!exists) return null;
    const [metadata] = await file.getMetadata();
    const size = Number(metadata.size || 0);
    const stream = file.createReadStream({ start, end });
    return { stream, size, contentType: getAudioContentType(filename) };
  } catch {
    return null;
  }
}

export async function downloadRecordingToLocal(filename: string, localPath: string): Promise<boolean> {
  try {
    const file = getBucket().file(getRecordingObjectKey(filename));
    const [exists] = await file.exists();
    if (!exists) return false;
    await new Promise<void>((resolve, reject) => {
      const ws = fs.createWriteStream(localPath);
      const rs = file.createReadStream();
      rs.on("error", reject);
      ws.on("error", reject);
      ws.on("finish", resolve);
      rs.pipe(ws);
    });
    return true;
  } catch {
    return false;
  }
}

export async function deleteRecording(filename: string): Promise<void> {
  try {
    const file = getBucket().file(getRecordingObjectKey(filename));
    const [exists] = await file.exists();
    if (exists) {
      await file.delete();
    }
  } catch (err: any) {
    console.error(`[AudioStorage] Error deleting ${filename}:`, err.message);
  }
}
