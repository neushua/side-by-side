export type IconId = "openai" | "anthropic" | "gemini" | "openrouter" | "meta" | "mistral" | "deepseek" | "xai" | "grok";

const RULES: Array<{ id: IconId; pattern: RegExp }> = [
  { id: "anthropic", pattern: /^(anthropic|claude)([-_./]|$)/ },
  { id: "gemini", pattern: /^(gemini|gemma|google)([-_./]|$)/ },
  { id: "openai", pattern: /^(openai|chatgpt|gpt)([-_./]|$)/ },
  { id: "openai", pattern: /^o\d+([-_./]|$)/ },
  { id: "meta", pattern: /^(meta-llama|meta|llama)([-_./]|$)/ },
  { id: "mistral", pattern: /^(mistralai|mistral|mixtral|codestral|pixtral)([-_./]|$)/ },
  { id: "deepseek", pattern: /^deepseek([-_./]|$)/ },
  { id: "grok", pattern: /^grok([-_./]|$)/ },
  { id: "xai", pattern: /^(x-ai|xai)([-_./]|$)/ },
  { id: "openrouter", pattern: /^openrouter([-_./]|$)/ },
];

const INITIAL_COLORS = ["#1f2937", "#1d4ed8", "#0f766e", "#b45309", "#7c3aed", "#be123c", "#0369a1", "#3f6212"];

export function iconIdForModel(modelId: string): IconId | null {
  const id = modelId.trim().toLowerCase();
  if (!id) return null;
  const chunks = id.split(/[/:]/).filter(Boolean);
  for (const token of [...chunks].reverse()) {
    for (const rule of RULES) {
      if (rule.pattern.test(token)) return rule.id;
    }
  }
  return null;
}

export function initialForModel(modelId: string, label?: string): { letter: string; color: string } {
  const source = (label || modelId || "?").trim();
  const letter = (source.match(/[a-z0-9]/i)?.[0] ?? "?").toUpperCase();
  const key = (modelId || label || "?").toLowerCase();
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return { letter, color: INITIAL_COLORS[hash % INITIAL_COLORS.length] ?? INITIAL_COLORS[0] };
}
