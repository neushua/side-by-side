import { defaultModels, defaultSettings } from "./defaults";
import { PROVIDER_IDS, type LayoutMode, type ModelConfig, type ProviderId, type Settings, type ThemeChoice } from "./types";

function isProvider(value: unknown): value is ProviderId {
  return typeof value === "string" && (PROVIDER_IDS as string[]).includes(value);
}

function price(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 10_000 ? value : null;
}

function normalizeModel(value: unknown): ModelConfig | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<ModelConfig>;
  if (!isProvider(raw.provider)) return null;
  if (typeof raw.modelId !== "string" || !raw.modelId.trim()) return null;
  if (typeof raw.label !== "string" || !raw.label.trim()) return null;
  if (typeof raw.key !== "string" || !raw.key.trim()) return null;
  const input = price(raw.inputPerMillion);
  const output = price(raw.outputPerMillion);
  if (input == null || output == null) return null;
  return {
    key: raw.key.trim(),
    provider: raw.provider,
    modelId: raw.modelId.trim(),
    label: raw.label.trim().slice(0, 80),
    enabled: raw.enabled !== false,
    inputPerMillion: input,
    outputPerMillion: output,
  };
}

function normalizeKeys(value: unknown): Settings["keys"] {
  const keys: Settings["keys"] = {};
  if (!value || typeof value !== "object") return keys;
  const raw = value as Record<string, unknown>;
  for (const provider of PROVIDER_IDS) {
    const key = raw[provider];
    if (typeof key === "string" && key.trim()) keys[provider] = key.trim();
  }
  return keys;
}

function theme(value: unknown): ThemeChoice {
  return value === "light" || value === "dark" || value === "system" ? value : "system";
}

function layout(value: unknown): LayoutMode {
  return value === "columns" || value === "stack" || value === "tabs" ? value : "stack";
}

export function normalizeSettings(value: unknown): Settings {
  const base = defaultSettings();
  if (!value || typeof value !== "object") return base;
  const raw = value as Partial<Settings>;
  const models = Array.isArray(raw.models) ? raw.models.map(normalizeModel).filter((m): m is ModelConfig => m != null) : [];
  const maxTokens =
    typeof raw.maxTokens === "number" && Number.isFinite(raw.maxTokens) ? Math.round(raw.maxTokens) : base.maxTokens;
  return {
    version: 1,
    keys: normalizeKeys(raw.keys),
    models: models.length > 0 ? models : defaultModels(),
    maxTokens: Math.min(8192, Math.max(16, maxTokens)),
    theme: theme(raw.theme),
    layout: layout(raw.layout),
  };
}
