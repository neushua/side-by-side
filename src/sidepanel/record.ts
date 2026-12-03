import { estimateCostUsd } from "../lib/pricing";
import type { TrialRun } from "../lib/types";
import type { CardState } from "./state";

export function toTrialRun(id: string, at: number, cards: CardState[], winnerKey: string | null): TrialRun {
  return {
    id,
    at,
    models: cards.map((card) => ({
      modelKey: card.modelKey,
      provider: card.provider,
      modelId: card.modelId,
      label: card.label,
      status: card.status === "error" ? "error" : "ok",
      errorKind: card.status === "error" ? card.errorKind : undefined,
      latencyMs: card.totalMs != null ? Math.round(card.totalMs) : undefined,
      ttftMs: card.ttftMs != null ? Math.round(card.ttftMs) : undefined,
      inputTokens: card.inputTokens,
      outputTokens: card.outputTokens,
      estimatedCostUsd: estimateCostUsd(
        card.inputTokens,
        card.outputTokens,
        card.inputPerMillion,
        card.outputPerMillion,
      ),
      winner: card.modelKey === winnerKey && card.status !== "error",
    })),
  };
}
