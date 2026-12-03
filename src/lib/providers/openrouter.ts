import type { StreamParams } from "../types";
import { streamOpenAiCompatible } from "./openai";

export function streamOpenRouter(params: StreamParams): Promise<void> {
  return streamOpenAiCompatible(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      Authorization: `Bearer ${params.apiKey}`,
      "Content-Type": "application/json",
      "X-OpenRouter-Title": "Neushua Studio",
    },
    params,
    "max_tokens",
  );
}
