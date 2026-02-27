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
  const file = getBucket().file(getObjectKey(filename));
  await file.save(buffer, { resumable: false, contentType: getContentType(filename) });
}

export async function saveVideoFromPath(filename: string, localPath: string): Promise<void> {
  const file = getBucket().file(getObjectKey(filename));
  return new Promise<void>((resolve, reject) => {
    const readStream = fs.createReadStream(localPath);
    const writeStream = file.createWriteStream({
      resumable: false,
      contentType: getContentType(filename),
    });
    readStream.on("error", reject);
    writeStream.on("error", reject);
    writeStream.on("finish", resolve);
    readStream.pipe(writeStream);
  });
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
