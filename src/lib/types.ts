export type ProviderId = "openai" | "anthropic" | "gemini" | "openrouter";

export type ErrorKind = "missing_key" | "invalid_key" | "rate_limit" | "network" | "api";

export type SurveyAnswer = "yes" | "maybe" | "no";

export type ThemeChoice = "system" | "light" | "dark";

export type LayoutMode = "columns" | "stack" | "tabs";

export interface Usage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface StreamHandlers {
  onText: (delta: string) => void;
  onUsage: (usage: Usage) => void;
}

export interface StreamParams extends StreamHandlers {
  apiKey: string;
  model: string;
  prompt: string;
  maxTokens: number;
  signal?: AbortSignal;
}

export interface ModelConfig {
  key: string;
  provider: ProviderId;
  modelId: string;
  label: string;
  enabled: boolean;
  inputPerMillion: number;
  outputPerMillion: number;
}

export interface Settings {
  version: 1;
  keys: Partial<Record<ProviderId, string>>;
  models: ModelConfig[];
  maxTokens: number;
  theme: ThemeChoice;
  layout: LayoutMode;
}

export interface TrialModelResult {
  modelKey: string;
  provider: ProviderId;
  modelId: string;
  label: string;
  status: "ok" | "error";
  errorKind?: ErrorKind;
  latencyMs?: number;
  ttftMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  estimatedCostUsd?: number;
  winner: boolean;
}

export interface TrialRun {
  id: string;
  at: number;
  models: TrialModelResult[];
}

export interface TrialState {
  comparisonsRun: number;
  winnersPicked: number;
  surveyStatus: "pending" | "dismissed" | "answered";
  surveyAnswer?: SurveyAnswer;
  runs: TrialRun[];
}

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  gemini: "Gemini",
  openrouter: "OpenRouter",
};

export const PROVIDER_IDS: ProviderId[] = ["openai", "anthropic", "gemini", "openrouter"];
