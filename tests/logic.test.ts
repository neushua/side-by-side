import { describe, expect, it } from "vitest";
import { defaultSettings } from "../src/lib/defaults";
import { describeError } from "../src/lib/errors";
import { resolveFeedbackUrl, SUMMARY_NOTE } from "../src/lib/feedback";
import { estimateCostUsd, formatDuration, formatUsd } from "../src/lib/pricing";
import { buildPrompt, clipSelection } from "../src/lib/prompt";
import { normalizeSettings } from "../src/lib/settings";
import { buildUsageSummary, formatUsageSummary } from "../src/lib/summary";
import { answerSurvey, applyFinishedRun, applyWinner, dismissSurvey, shouldShowSurvey, SURVEY_THRESHOLD } from "../src/lib/trial";
import { freshTrial } from "../src/lib/defaults";
import { toTrialRun } from "../src/sidepanel/record";
import type { CardState } from "../src/sidepanel/state";
import type { TrialRun } from "../src/lib/types";

function card(partial: Partial<CardState> = {}): CardState {
  return {
    modelKey: "openai-gpt-4.1-mini",
    provider: "openai",
    label: "GPT-4.1 mini",
    modelId: "gpt-4.1-mini",
    inputPerMillion: 0.4,
    outputPerMillion: 1.6,
    status: "done",
    text: "USER PROMPT SHOULD NOT LEAK",
    startedAt: 0,
    totalMs: 2100,
    ttftMs: 640,
    inputTokens: 200,
    outputTokens: 100,
    ...partial,
  };
}

describe("pricing, prompt, settings, and trial", () => {
  it("estimates cost from the editable per-million prices", () => {
    expect(estimateCostUsd(200, 100, 0.4, 1.6)).toBeCloseTo(0.00024);
    expect(estimateCostUsd(undefined, undefined, 1, 1)).toBeUndefined();
    expect(formatUsd(0.00024)).toBe("$0.00024");
    expect(formatUsd(0.00007)).toBe("$0.00007");
    expect(formatDuration(640)).toBe("640 ms");
    expect(formatDuration(1680)).toBe("1.7 s");
  });

  it("builds a prompt with page selection as context and caps the selection", () => {
    expect(buildPrompt("  Compare these  ", null)).toBe("Compare these");
    expect(buildPrompt("", "Selected paragraph")).toContain("Respond to the selected text.");
    expect(buildPrompt("Summarize", "Selected paragraph")).toContain("Selected paragraph");
    expect(buildPrompt("Summarize", "Selected paragraph")).toContain("Request:\nSummarize");
    const clipped = clipSelection(`x${"a".repeat(20_000)}`);
    expect(clipped.truncated).toBe(true);
    expect(clipped.text.length).toBe(12_000);
  });

  it("keeps saved keys and drops broken model rows", () => {
    const settings = normalizeSettings({
      keys: { openai: "  sk-test-secret-value  ", gemini: "", dropped: "nope" },
      models: [{ key: "", provider: "openai", modelId: "gpt-4.1-mini", label: "Bad" }, "nope"],
      maxTokens: 99.4,
      theme: "dark",
    });
    expect(settings.keys.openai).toBe("sk-test-secret-value");
    expect(settings.keys.gemini).toBeUndefined();
    expect(settings.models.map((model) => model.modelId)).toEqual(defaultSettings().models.map((model) => model.modelId));
    expect(settings.maxTokens).toBe(99);
    expect(settings.theme).toBe("dark");
    expect(JSON.stringify(settings)).not.toContain("dropped");
  });

  it("shows the survey once, after three comparisons, with no urgency state", () => {
    let trial = freshTrial();
    expect(SURVEY_THRESHOLD).toBe(3);
    expect(shouldShowSurvey(trial)).toBe(false);
    const run: TrialRun = {
      id: "run-1",
      at: 1,
      models: [
        {
          modelKey: "a",
          provider: "openai",
          modelId: "gpt-4.1-mini",
          label: "GPT-4.1 mini",
          status: "ok",
          winner: false,
        },
      ],
    };
    trial = applyFinishedRun(trial, run);
    trial = applyFinishedRun(trial, { ...run, id: "run-2" });
    expect(shouldShowSurvey(trial)).toBe(false);
    trial = applyFinishedRun(trial, { ...run, id: "run-3", models: [{ ...run.models[0], winner: true }] });
    expect(trial.comparisonsRun).toBe(3);
    expect(trial.winnersPicked).toBe(1);
    expect(shouldShowSurvey(trial)).toBe(true);
    const picked = applyWinner(trial, "run-1", "a");
    expect(picked.countedNew).toBe(true);
    const again = applyWinner(picked.trial, "run-1", "a");
    expect(again.countedNew).toBe(false);
    expect(again.trial.winnersPicked).toBe(picked.trial.winnersPicked);
    expect(shouldShowSurvey(answerSurvey(trial, "maybe"))).toBe(false);
    expect(answerSurvey(trial, "maybe").surveyAnswer).toBe("maybe");
    expect(shouldShowSurvey(dismissSurvey(trial))).toBe(false);
  });

  it("copies counts and the survey answer, not prompts, replies, or keys", () => {
    const finished = toTrialRun("run", 1_700_000_000_000, [card()], "openai-gpt-4.1-mini");
    expect(JSON.stringify(finished)).not.toContain("USER PROMPT SHOULD NOT LEAK");
    let trial = freshTrial();
    trial = applyFinishedRun(trial, finished);
    trial = answerSurvey(trial, "yes");
    const summary = buildUsageSummary(trial);
    const encoded = formatUsageSummary(trial);
    expect(summary.comparisonsRun).toBe(1);
    expect(summary.winnersPicked).toBe(1);
    expect(summary.surveyAnswer).toBe("yes");
    expect(summary.winsByModel["openai:gpt-4.1-mini"]).toBe(1);
    expect(encoded).not.toContain("USER PROMPT SHOULD NOT LEAK");
    expect(encoded).not.toContain("sk-");
    expect(encoded).not.toContain("prompt");
    expect(Object.keys(summary).sort()).toEqual(
      ["brand", "comparisonsRun", "product", "recentRuns", "surveyAnswer", "winnersPicked", "winsByModel"].sort(),
    );
    expect(SUMMARY_NOTE).toContain("No prompts");
    expect(SUMMARY_NOTE).toContain("no API keys");
  });

  it("describes the four error states and only accepts http feedback URLs", () => {
    expect(describeError("openai", "missing_key", "").title).toContain("No OpenAI API key");
    expect(describeError("anthropic", "invalid_key", "rejected").detail).toBe("rejected");
    expect(describeError("gemini", "rate_limit", "").title).toContain("rate limit");
    expect(describeError("openrouter", "network", "").title).toContain("Could not reach OpenRouter");
    expect(resolveFeedbackUrl("")).toBeNull();
    expect(resolveFeedbackUrl("   ")).toBeNull();
    expect(resolveFeedbackUrl("javascript:alert(1)")).toBeNull();
    expect(resolveFeedbackUrl("https://example.com/feedback")).toBe("https://example.com/feedback");
  });
});
