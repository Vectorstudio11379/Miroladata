import { openai } from "./replit_integrations/audio/client";
import { toFile } from "openai";
import * as fs from "fs";
import * as path from "path";

export async function transcribeAudioFile(filePath: string): Promise<string> {
  const buffer = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase().replace(".", "") || "mp3";
  const file = await toFile(buffer, `audio.${ext}`);
  const response = await openai.audio.transcriptions.create({
    file,
    model: "gpt-4o-mini-transcribe",
  });
  return response.text;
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
