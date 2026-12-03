import type { ProviderId, StreamParams } from "../types";
import { streamAnthropic } from "./anthropic";
import { streamGemini } from "./gemini";
import { streamOpenAI } from "./openai";
import { streamOpenRouter } from "./openrouter";

export async function streamChat(provider: ProviderId, params: StreamParams): Promise<void> {
  switch (provider) {
    case "openai":
      return streamOpenAI(params);
    case "anthropic":
      return streamAnthropic(params);
    case "gemini":
      return streamGemini(params);
    case "openrouter":
      return streamOpenRouter(params);
  }
}

export { ProviderRequestError, isAbortError } from "./http";
