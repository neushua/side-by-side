export function estimateCostUsd(
  inputTokens: number | undefined,
  outputTokens: number | undefined,
  inputPerMillion: number,
  outputPerMillion: number,
): number | undefined {
  if (inputTokens == null && outputTokens == null) return undefined;
  const input = inputTokens ?? 0;
  const output = outputTokens ?? 0;
  return (input * inputPerMillion + output * outputPerMillion) / 1_000_000;
}

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount)) return "—";
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs === 0) return "$0";
  if (abs < 0.01) {
    const fixed = abs.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
    return `${sign}$${fixed}`;
  }
  if (abs < 1) return `${sign}$${abs.toFixed(4)}`;
  return `${sign}$${abs.toFixed(2)}`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}
