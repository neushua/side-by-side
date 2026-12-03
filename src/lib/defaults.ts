import type { ModelConfig, Settings, TrialState } from "./types";

/** Seed prices are public list rates checked on 3 Dec 2026. Edit them in Settings. */
export function defaultModels(): ModelConfig[] {
  return [
    {
      key: "openai-gpt-4.1-mini",
      provider: "openai",
      modelId: "gpt-4.1-mini",
      label: "GPT-4.1 mini",
      enabled: true,
      inputPerMillion: 0.4,
      outputPerMillion: 1.6,
    },
    {
      key: "anthropic-haiku-5-5",
      provider: "anthropic",
      modelId: "claude-haiku-5-5",
      label: "Claude Haiku 5.5",
      enabled: true,
      inputPerMillion: 0.1,
      outputPerMillion: 0.5,
    },
    {
      key: "gemini-3.5-flash-lite",
      provider: "gemini",
      modelId: "gemini-3.5-flash-lite",
      label: "Gemini 3.5 Flash-Lite",
      enabled: true,
      inputPerMillion: 0.3,
      outputPerMillion: 2.5,
    },
    {
      key: "openai-gpt-5.4-nano",
      provider: "openai",
      modelId: "gpt-5.4-nano",
      label: "GPT-5.4 nano",
      enabled: false,
      inputPerMillion: 0.2,
      outputPerMillion: 1.25,
    },
    {
      key: "anthropic-sonnet-5-5",
      provider: "anthropic",
      modelId: "claude-sonnet-5-5",
      label: "Claude Sonnet 5.5",
      enabled: false,
      inputPerMillion: 2,
      outputPerMillion: 10,
    },
    {
      key: "openrouter-haiku-5-5",
      provider: "openrouter",
      modelId: "anthropic/claude-haiku-5-5",
      label: "OpenRouter Haiku 5.5",
      enabled: false,
      inputPerMillion: 0.1,
      outputPerMillion: 0.5,
    },
  ];
}

export function defaultSettings(): Settings {
  return {
    version: 1,
    keys: {},
    models: defaultModels(),
    maxTokens: 1500,
    theme: "system",
    layout: "stack",
  };
}

export function freshTrial(): TrialState {
  return {
    comparisonsRun: 0,
    winnersPicked: 0,
    surveyStatus: "pending",
    runs: [],
  };
}
