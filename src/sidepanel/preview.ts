import { defaultSettings, freshTrial } from "../lib/defaults";
import { clipSelection } from "../lib/prompt";
import type { PanelState } from "./state";
import { toTrialRun } from "./record";

export const PREVIEW_PROMPT =
  "What should a tester look at first when the same question is answered by three models side by side?";

export const PREVIEW_SELECTION =
  "Notes from the page: compare accuracy, omissions, and how directly each model answers.";

const SHARED = "Then check factual claims against the selected page text.";

const SAMPLES = [
  {
    key: "openai-gpt-4.1-mini",
    ttftMs: 640,
    totalMs: 2100,
    inputTokens: 200,
    outputTokens: 100,
    text: `Start with the question the tester actually asked, and mark any answer that drifts.\n\n${SHARED}\n\n1. Name the claim.\n2. Point to the page.`,
  },
  {
    key: "anthropic-haiku-5-5",
    ttftMs: 480,
    totalMs: 1680,
    inputTokens: 200,
    outputTokens: 100,
    text: `Prefer the answer a tester could follow without guessing.\n\n${SHARED}\n\nThe second cut is what the prompt asked for that never showed up.`,
  },
  {
    key: "gemini-3.5-flash-lite",
    ttftMs: 710,
    totalMs: 2540,
    inputTokens: 200,
    outputTokens: 80,
    text: `${SHARED}\n\nFlag anything that was not on the page.\n\n\`\`\`\naccuracy\nomissions\ndirectness\n\`\`\``,
  },
];

export function emptyPreviewState(): PanelState {
  const settings = defaultSettings();
  settings.theme = "light";
  return baseState(settings, "", "", [], null, false);
}

export function previewState(): PanelState {
  const settings = defaultSettings();
  settings.theme = "light";
  settings.layout = "stack";
  const clipped = clipSelection(PREVIEW_SELECTION);
  const now = 10_000;
  const cards = settings.models
    .filter((model) => model.enabled)
    .map((model) => {
      const sample = SAMPLES.find((item) => item.key === model.key);
      return {
        modelKey: model.key,
        provider: model.provider,
        label: model.label,
        modelId: model.modelId,
        inputPerMillion: model.inputPerMillion,
        outputPerMillion: model.outputPerMillion,
        status: "done" as const,
        text: sample?.text ?? "",
        startedAt: now - (sample?.totalMs ?? 0),
        ttftMs: sample?.ttftMs,
        totalMs: sample?.totalMs,
        inputTokens: sample?.inputTokens,
        outputTokens: sample?.outputTokens,
      };
    });
  const winnerKey = "anthropic-haiku-5-5";
  const trial = freshTrial();
  const run = toTrialRun("preview-run", Date.now(), cards, winnerKey);
  trial.comparisonsRun = 1;
  trial.winnersPicked = 1;
  trial.runs = [run];
  return {
    settings,
    trial,
    prompt: PREVIEW_PROMPT,
    selection: clipped.text,
    selectionTruncated: clipped.truncated,
    banner: null,
    running: false,
    cards,
    winnerKey,
    preview: true,
    surveyNote: null,
    feedbackUrl: null,
    feedbackOpen: false,
    copiedKey: null,
    summaryCopied: false,
    activeTabKey: null,
    diffOn: true,
    focusModelKey: null,
    focusAnswer: null,
  };
}

function baseState(
  settings: PanelState["settings"],
  prompt: string,
  selection: string,
  cards: PanelState["cards"],
  winnerKey: string | null,
  diffOn: boolean,
): PanelState {
  return {
    settings,
    trial: freshTrial(),
    prompt,
    selection,
    selectionTruncated: false,
    banner: null,
    running: false,
    cards,
    winnerKey,
    preview: true,
    surveyNote: null,
    feedbackUrl: null,
    feedbackOpen: false,
    copiedKey: null,
    summaryCopied: false,
    activeTabKey: null,
    diffOn,
    focusModelKey: null,
    focusAnswer: null,
  };
}
