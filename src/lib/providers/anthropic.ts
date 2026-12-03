import { readSseData } from "../sse";
import type { ErrorKind, StreamParams } from "../types";
import { errorFromResponse, providerFetch, ProviderRequestError, requireKey, sanitizeProviderMessage } from "./http";

export const ANTHROPIC_VERSION = "2026-10-21";
export const ANTHROPIC_BROWSER_HEADER = "anthropic-dangerous-direct-browser-access";

export function consumeAnthropicEvent(json: unknown, handlers: Pick<StreamParams, "onText" | "onUsage">): void {
  if (!json || typeof json !== "object") return;
  const obj = json as {
    type?: string;
    error?: { type?: string; message?: string };
    delta?: { type?: string; text?: string };
    message?: { usage?: { input_tokens?: number; output_tokens?: number } };
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  if (obj.type === "error") {
    const type = obj.error?.type ?? "";
    const kind: ErrorKind = /rate|overload/i.test(type) ? "rate_limit" : "api";
    throw new ProviderRequestError(kind, obj.error?.message || "The stream reported an error.");
  }
  if (obj.type === "content_block_delta" && obj.delta?.type === "text_delta" && obj.delta.text) {
    handlers.onText(obj.delta.text);
  }
  const usage = obj.type === "message_start" ? obj.message?.usage : obj.type === "message_delta" ? obj.usage : undefined;
  if (!usage) return;
  handlers.onUsage({
    inputTokens: typeof usage.input_tokens === "number" ? usage.input_tokens : undefined,
    outputTokens: typeof usage.output_tokens === "number" ? usage.output_tokens : undefined,
  });
}

export async function streamAnthropic(params: StreamParams): Promise<void> {
  requireKey(params.apiKey);
  const response = await providerFetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": params.apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
      [ANTHROPIC_BROWSER_HEADER]: "true",
      "content-type": "application/json",
    },
    signal: params.signal,
    body: JSON.stringify({
      model: params.model,
      max_tokens: params.maxTokens,
      stream: true,
      messages: [{ role: "user", content: params.prompt }],
    }),
  });
  if (!response.ok) throw await errorFromResponse(response, params.apiKey);
  await readSseData(response, (data) => {
    let json: unknown;
    try {
      json = JSON.parse(data);
    } catch {
      return;
    }
    try {
      consumeAnthropicEvent(json, params);
    } catch (error) {
      if (error instanceof ProviderRequestError) {
        throw new ProviderRequestError(error.kind, sanitizeProviderMessage(error.message, params.apiKey), error.status);
      }
      throw error;
    }
  });
}
