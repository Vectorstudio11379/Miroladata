import { openai } from "./replit_integrations/audio/client";
import { toFile } from "openai";
import * as fs from "fs";
import * as path from "path";
import { execFileSync } from "child_process";

const VIDEO_EXTENSIONS = ["mp4", "webm", "mov", "avi", "mkv", "flv"];
const MAX_TRANSCRIPTION_SIZE = 24 * 1024 * 1024;

function extractAudioFromVideo(inputPath: string): string {
  const dir = path.dirname(inputPath);
  const basename = path.basename(inputPath, path.extname(inputPath));
  const outputPath = path.join(dir, `${basename}_extracted_audio.mp3`);

  try {
    execFileSync("ffmpeg", [
      "-i", inputPath,
      "-vn", "-ar", "16000", "-ac", "1", "-b:a", "64k",
      "-f", "mp3", outputPath, "-y"
    ], { timeout: 120000, encoding: "utf-8", stdio: "pipe" });

    if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
      throw new Error("Audio extraction produced empty output");
    }

    return outputPath;
  } catch (err: any) {
    if (fs.existsSync(outputPath)) {
      try { fs.unlinkSync(outputPath); } catch {}
    }
    throw new Error(`Failed to extract audio from video: ${err.message}`);
  }
}

function compressAudio(inputPath: string): string {
  const dir = path.dirname(inputPath);
  const basename = path.basename(inputPath, path.extname(inputPath));
  const outputPath = path.join(dir, `${basename}_compressed.mp3`);

  try {
    execFileSync("ffmpeg", [
      "-i", inputPath,
      "-ar", "16000", "-ac", "1", "-b:a", "48k",
      "-f", "mp3", outputPath, "-y"
    ], { timeout: 120000, encoding: "utf-8", stdio: "pipe" });

    if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
      throw new Error("Audio compression produced empty output");
    }

    return outputPath;
  } catch (err: any) {
    if (fs.existsSync(outputPath)) {
      try { fs.unlinkSync(outputPath); } catch {}
    }
    throw new Error(`Failed to compress audio: ${err.message}`);
  }
}

export async function transcribeAudioFile(filePath: string): Promise<string> {
  const ext = path.extname(filePath).toLowerCase().replace(".", "") || "mp3";
  const isVideo = VIDEO_EXTENSIONS.includes(ext);
  let audioPath = filePath;
  const tempFiles: string[] = [];

  try {
    if (isVideo) {
      audioPath = extractAudioFromVideo(filePath);
      tempFiles.push(audioPath);
    }

    let fileSize = fs.statSync(audioPath).size;
    if (fileSize > MAX_TRANSCRIPTION_SIZE) {
      const compressed = compressAudio(audioPath);
      tempFiles.push(compressed);
      audioPath = compressed;
      fileSize = fs.statSync(audioPath).size;

      if (fileSize > MAX_TRANSCRIPTION_SIZE) {
        throw new Error(`Audio file too large for transcription (${Math.round(fileSize / 1024 / 1024)}MB). Maximum is ~24MB after compression.`);
      }
    }

    const buffer = fs.readFileSync(audioPath);
    const audioExt = path.extname(audioPath).toLowerCase().replace(".", "") || "mp3";
    const file = await toFile(buffer, `audio.${audioExt}`);
    const response = await openai.audio.transcriptions.create({
      file,
      model: "gpt-4o-mini-transcribe",
    });
    return response.text;
  } finally {
    for (const tmp of tempFiles) {
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {}
    }
  }
}

export async function summarizeTranscription(transcription: string): Promise<{ aiNotes: string; aiNextSteps: string }> {
  const response = await openai.chat.completions.create({
    model: "gpt-5.2",
    messages: [
      {
        role: "system",
        content: `You are a business call analyst for a cleaning services company. Given a call transcription, extract:
1. KEY POINTS: A concise bullet-point summary of the most important things discussed (decisions made, issues raised, agreements, complaints, requests, pricing discussed, etc.)
2. NEXT STEPS: Specific action items that need to be taken after this call (who needs to do what, follow-ups needed, deadlines mentioned, etc.)

Format your response as:
KEY POINTS:
• [point 1]
• [point 2]
...

NEXT STEPS:
• [action 1]
• [action 2]
...

Be concise but thorough. Focus on actionable information.`
      },
      {
        role: "user",
        content: `Here is the call transcription:\n\n${transcription}`
      }
    ],
    max_completion_tokens: 1024,
  });

  const content = response.choices[0]?.message?.content || "";

  const keyPointsMatch = content.match(/KEY POINTS:([\s\S]*?)(?=NEXT STEPS:|$)/i);
  const nextStepsMatch = content.match(/NEXT STEPS:([\s\S]*?)$/i);

  return {
    aiNotes: (keyPointsMatch?.[1] || content).trim(),
    aiNextSteps: (nextStepsMatch?.[1] || "No specific next steps identified.").trim(),
  };
}
