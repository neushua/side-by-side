import type { TrialState } from "./types";

export interface UsageSummary {
  product: "Side-by-Side AI Compare";
  brand: "Neushua Studio";
  comparisonsRun: number;
  winnersPicked: number;
  surveyAnswer: TrialState["surveyAnswer"] | null;
  winsByModel: Record<string, number>;
  recentRuns: Array<{
    at: string;
    models: Array<{
      provider: string;
      modelId: string;
      status: "ok" | "error";
      errorKind: string | null;
      latencyMs: number | null;
      inputTokens: number | null;
      outputTokens: number | null;
      estimatedCostUsd: number | null;
      winner: boolean;
    }>;
  }>;
}

export function buildUsageSummary(trial: TrialState): UsageSummary {
  const winsByModel: Record<string, number> = {};
  for (const run of trial.runs) {
    for (const model of run.models) {
      if (!model.winner) continue;
      const id = `${model.provider}:${model.modelId}`;
      winsByModel[id] = (winsByModel[id] ?? 0) + 1;
    }
  }
  return {
    product: "Side-by-Side AI Compare",
    brand: "Neushua Studio",
    comparisonsRun: trial.comparisonsRun,
    winnersPicked: trial.winnersPicked,
    surveyAnswer: trial.surveyAnswer ?? null,
    winsByModel,
    recentRuns: trial.runs.map((run) => ({
      at: new Date(run.at).toISOString(),
      models: run.models.map((model) => ({
        provider: model.provider,
        modelId: model.modelId,
        status: model.status,
        errorKind: model.errorKind ?? null,
        latencyMs: model.latencyMs ?? null,
        inputTokens: model.inputTokens ?? null,
        outputTokens: model.outputTokens ?? null,
        estimatedCostUsd: model.estimatedCostUsd ?? null,
        winner: model.winner,
      })),
    })),
  };
}

export function formatUsageSummary(trial: TrialState): string {
  return JSON.stringify(buildUsageSummary(trial), null, 2);
}
