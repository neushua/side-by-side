import { readSseData } from "../sse";
import type { StreamParams, Usage } from "../types";
import { errorFromResponse, providerFetch, requireKey } from "./http";

export function geminiModelId(modelId: string): string {
  return encodeURIComponent(modelId.trim().replace(/^models\//, ""));
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function textFromGemini(json: unknown): string {
  if (!json || typeof json !== "object") return "";
  const candidates = (
    json as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
    }
  ).candidates;
  if (!Array.isArray(candidates)) return "";
  let text = "";
  for (const candidate of candidates) {
    for (const part of candidate?.content?.parts ?? []) {
      if (part?.thought) continue;
      if (typeof part?.text === "string") text += part.text;
    }
  }
  return text;
}

export function usageFromGemini(json: unknown): Usage | undefined {
  if (!json || typeof json !== "object") return undefined;
  const meta = (json as { usageMetadata?: Record<string, unknown> }).usageMetadata;
  if (!meta) return undefined;
  const prompt = asNumber(meta.promptTokenCount);
  const candidates = asNumber(meta.candidatesTokenCount);
  const thoughts = asNumber(meta.thoughtsTokenCount);
  const total = asNumber(meta.totalTokenCount);
  let output: number | undefined;
  if (prompt != null && total != null) output = Math.max(0, total - prompt);
  else if (candidates != null || thoughts != null) output = (candidates ?? 0) + (thoughts ?? 0);
  if (prompt == null && output == null) return undefined;
  return { inputTokens: prompt, outputTokens: output };
}

export async function streamGemini(params: StreamParams): Promise<void> {
  requireKey(params.apiKey);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModelId(params.model)}:streamGenerateContent?alt=sse`;
  const response = await providerFetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-goog-api-key": params.apiKey,
    },
    signal: params.signal,
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: params.prompt }] }],
      generationConfig: { maxOutputTokens: params.maxTokens },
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
    const text = textFromGemini(json);
    if (text) params.onText(text);
    const usage = usageFromGemini(json);
    if (usage) params.onUsage(usage);
  });
}
