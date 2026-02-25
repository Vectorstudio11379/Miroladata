const AIML_API_KEY = process.env.AIML_API_KEY || "";
const AIML_BASE_URL = process.env.AIML_API_BASE_URL || "https://api.aimlapi.com/v1";

export const AIML_MODELS = {
  GPT5: "gpt-5.2-chat-latest",
  CLAUDE: "claude-sonnet-4-6-latest",
  DEEPSEEK: "deepseek-chat",
  GEMINI: "gemini-2.5-pro",
  O3: "o3-2025-04-16",
  GPT4O: "gpt-4o",
  GPT4O_MINI: "gpt-4o-mini",
  LLAMA4: "meta-llama/llama-4-maverick",
} as const;

export type AIMLModel = (typeof AIML_MODELS)[keyof typeof AIML_MODELS];

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface QueryOptions {
  maxTokens?: number;
  temperature?: number;
  responseFormat?: { type: string };
  timeout?: number;
}

export function isAIMLConfigured(): boolean {
  return !!AIML_API_KEY;
}

export async function queryAIML(
  model: string,
  messages: ChatMessage[],
  options: QueryOptions = {}
): Promise<string> {
  if (!AIML_API_KEY) throw new Error("AIML API key not configured");

  const controller = new AbortController();
  const timeoutMs = options.timeout || 60000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const body: any = {
      model,
      messages,
      max_tokens: options.maxTokens || 4096,
    };
    if (options.temperature !== undefined) body.temperature = options.temperature;
    if (options.responseFormat) body.response_format = options.responseFormat;

    const res = await fetch(`${AIML_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${AIML_API_KEY}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`AIML API error (${res.status}): ${errText.substring(0, 200)}`);
    }

    const data = await res.json();
    return data.choices?.[0]?.message?.content || "";
  } finally {
    clearTimeout(timer);
  }
}

export async function queryMultiModel(
  models: string[],
  messages: ChatMessage[],
  options: QueryOptions = {}
): Promise<{ model: string; response: string; error?: string }[]> {
  const results = await Promise.allSettled(
    models.map(async (model) => {
      try {
        const response = await queryAIML(model, messages, { ...options, timeout: options.timeout || 45000 });
        return { model, response };
      } catch (err: any) {
        return { model, response: "", error: err.message };
      }
    })
  );

  return results.map((r, i) => {
    if (r.status === "fulfilled") return r.value;
    return { model: models[i], response: "", error: r.reason?.message || "Failed" };
  });
}

export async function streamAIML(
  model: string,
  messages: ChatMessage[],
  options: QueryOptions = {}
): Promise<ReadableStream<string>> {
  if (!AIML_API_KEY) throw new Error("AIML API key not configured");

  const body: any = {
    model,
    messages,
    max_tokens: options.maxTokens || 8192,
    stream: true,
  };
  if (options.temperature !== undefined) body.temperature = options.temperature;

  const res = await fetch(`${AIML_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${AIML_API_KEY}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`AIML API stream error (${res.status}): ${errText.substring(0, 200)}`);
  }

  const reader = res.body!.getReader();
  const decoder = new TextDecoder();

  return new ReadableStream<string>({
    async pull(controller) {
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            const payload = line.slice(6).trim();
            if (payload === "[DONE]") {
              controller.close();
              return;
            }
            try {
              const parsed = JSON.parse(payload);
              const content = parsed.choices?.[0]?.delta?.content;
              if (content) controller.enqueue(content);
            } catch {}
          }
        }
      }
    },
  });
}
