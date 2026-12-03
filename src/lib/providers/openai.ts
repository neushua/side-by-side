import { readSseData } from "../sse";
import type { StreamParams } from "../types";
import { errorFromResponse, providerFetch, ProviderRequestError, requireKey, sanitizeProviderMessage } from "./http";

export function openAiTokenField(modelId: string): "max_tokens" | "max_completion_tokens" {
  const id = modelId.toLowerCase();
  if (id.startsWith("gpt-5") || /^o\d/.test(id)) return "max_completion_tokens";
  return "max_tokens";
}

export function consumeOpenAiChunk(json: unknown, handlers: Pick<StreamParams, "onText" | "onUsage">): void {
  if (!json || typeof json !== "object") return;
  const obj = json as {
    error?: { message?: string };
    usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
    choices?: Array<{ delta?: { content?: unknown } }>;
  };
  if (obj.error && typeof obj.error === "object") {
    throw new ProviderRequestError("api", obj.error.message || "The provider returned an error.");
  }
  if (obj.usage && typeof obj.usage === "object") {
    handlers.onUsage({
      inputTokens: typeof obj.usage.prompt_tokens === "number" ? obj.usage.prompt_tokens : undefined,
      outputTokens: typeof obj.usage.completion_tokens === "number" ? obj.usage.completion_tokens : undefined,
    });
  }
  for (const choice of obj.choices ?? []) {
    const content = choice?.delta?.content;
    if (typeof content === "string" && content) handlers.onText(content);
    if (Array.isArray(content)) {
      for (const part of content) {
        if (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string") {
          handlers.onText((part as { text: string }).text);
        }
      }
    }
  }
}

async function consumeJsonBody(response: Response, params: StreamParams): Promise<void> {
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new ProviderRequestError("api", "The provider returned a response that was not JSON.");
  }
  try {
    consumeOpenAiChunk(json, params);
    const message = (json as { choices?: Array<{ message?: { content?: unknown } }> }).choices?.[0]?.message?.content;
    if (typeof message === "string" && message) params.onText(message);
  } catch (error) {
    if (error instanceof ProviderRequestError) {
      throw new ProviderRequestError(error.kind, sanitizeProviderMessage(error.message, params.apiKey), error.status);
    }
    throw error;
  }
}

export async function streamOpenAiCompatible(
  url: string,
  headers: Record<string, string>,
  params: StreamParams,
  tokenField: "max_tokens" | "max_completion_tokens",
): Promise<void> {
  requireKey(params.apiKey);
  const response = await providerFetch(url, {
    method: "POST",
    headers,
    signal: params.signal,
    body: JSON.stringify({
      model: params.model,
      messages: [{ role: "user", content: params.prompt }],
      stream: true,
      stream_options: { include_usage: true },
      [tokenField]: params.maxTokens,
    }),
  });
  if (!response.ok) throw await errorFromResponse(response, params.apiKey);
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json") && !contentType.includes("event-stream")) {
    await consumeJsonBody(response, params);
    return;
  }
  await readSseData(response, (data) => {
    if (data.trim() === "[DONE]") return;
    let json: unknown;
    try {
      json = JSON.parse(data);
    } catch {
      return;
    }
    try {
      consumeOpenAiChunk(json, params);
    } catch (error) {
      if (error instanceof ProviderRequestError) {
        throw new ProviderRequestError(error.kind, sanitizeProviderMessage(error.message, params.apiKey), error.status);
      }
      throw error;
    }
  });
}

export function streamOpenAI(params: StreamParams): Promise<void> {
  return streamOpenAiCompatible(
    "https://api.openai.com/v1/chat/completions",
    {
      Authorization: `Bearer ${params.apiKey}`,
      "Content-Type": "application/json",
    },
    params,
    openAiTokenField(params.model),
  );
}
