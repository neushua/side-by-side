import { isAbortError, ProviderRequestError, streamChat } from "../lib/providers";
import { resolveFeedbackUrl, FEEDBACK_URL } from "../lib/feedback";
import { clipSelection, buildPrompt } from "../lib/prompt";
import { formatUsageSummary } from "../lib/summary";
import {
  clearPendingSelection,
  grabPageSelection,
  loadPendingSelection,
  loadSettings,
  loadTrial,
  saveSettings,
  saveTrial,
  watchPendingSelection,
} from "../lib/storage";
import { applyFinishedRun, applyWinner, answerSurvey, dismissSurvey } from "../lib/trial";
import { applyTheme, nextTheme } from "../lib/theme";
import type { LayoutMode, ProviderId, Settings, StreamParams, TrialState } from "../lib/types";
import { emptyPreviewState, previewState } from "./preview";
import { toTrialRun } from "./record";
import type { CardState, PanelState } from "./state";
import { mountView, type PanelHandlers, type PanelView } from "./view";

interface Host {
  loadSettings: () => Promise<Settings>;
  saveSettings: (settings: Settings) => Promise<void>;
  loadTrial: () => Promise<TrialState>;
  saveTrial: (trial: TrialState) => Promise<void>;
  loadPendingSelection: () => Promise<string | null>;
  watchPendingSelection: (onText: (text: string) => void) => void;
  clearPendingSelection: () => Promise<void>;
  grabPageSelection: () => Promise<{ ok: true; text: string } | { ok: false; reason: string }>;
  openOptions: () => boolean;
  stream: (provider: ProviderId, params: StreamParams) => Promise<void>;
}

const previewKind = new URLSearchParams(location.search).get("preview");
const preview = previewKind != null;
const app = document.querySelector("#app");

if (!(app instanceof HTMLElement)) {
  throw new Error("Missing app root");
}

document.body.classList.add("page-panel");

if (!preview && (typeof chrome === "undefined" || !chrome.storage?.local)) {
  app.textContent = "Open Side-by-Side AI Compare from the Chrome side panel.";
} else {
  void start(app, preview ? memoryHost() : chromeHost(), preview);
}

async function start(root: HTMLElement, host: Host, isPreview: boolean): Promise<void> {
  const settings = await host.loadSettings();
  const trial = await host.loadTrial();
  let state: PanelState = {
    settings,
    trial,
    prompt: "",
    selection: "",
    selectionTruncated: false,
    banner: null,
    running: false,
    cards: [],
    winnerKey: null,
    preview: isPreview,
    surveyNote: null,
    feedbackUrl: resolveFeedbackUrl(FEEDBACK_URL),
    feedbackOpen: false,
    copiedKey: null,
    summaryCopied: false,
    activeTabKey: null,
    diffOn: false,
    focusModelKey: null,
    focusAnswer: null,
  };
  let controllers: AbortController[] = [];
  let stopRequested = false;
  let runRecorded = false;
  let recordedRunId: string | null = null;
  let clock = 0;
  let paintQueued = false;

  if (isPreview && previewKind === "empty") {
    state = { ...emptyPreviewState(), feedbackUrl: state.feedbackUrl };
  } else if (isPreview) {
    const sample = previewState();
    state = { ...sample, feedbackUrl: state.feedbackUrl };
    runRecorded = true;
    recordedRunId = "preview-run";
  }

  applyTheme(state.settings.theme);

  const handlers: PanelHandlers = {
    onPrimary: () => {
      if (state.running) {
        stopRequested = true;
        for (const controller of controllers) controller.abort();
        return;
      }
      void run();
    },
    onToggleModel: (key) => {
      if (state.running) return;
      state.focusModelKey = null;
      state.focusAnswer = null;
      const model = state.settings.models.find((item) => item.key === key);
      if (!model) return;
      model.enabled = !model.enabled;
      void persistSettings();
      view.render(state);
    },
    onUseSelection: () => {
      void useSelection();
    },
    onClearSelection: () => {
      state.selection = "";
      state.selectionTruncated = false;
      void host.clearPendingSelection();
      view.render(state);
    },
    onCopy: (modelKey) => {
      const card = state.cards.find((item) => item.modelKey === modelKey);
      if (!card?.text) return;
      void copyText(card.text).then((ok) => {
        if (!ok) {
          state.banner = "Couldn't copy to the clipboard.";
        } else {
          state.copiedKey = modelKey;
          window.setTimeout(() => {
            if (state.copiedKey === modelKey) {
              state.copiedKey = null;
              view.render(state);
            }
          }, 1500);
        }
        view.render(state);
      });
    },
    onWinner: (modelKey) => {
      const card = state.cards.find((item) => item.modelKey === modelKey);
      if (!card || card.status === "error" || card.status === "waiting") return;
      state.winnerKey = modelKey;
      state.activeTabKey = modelKey;
      if (runRecorded && recordedRunId) {
        state.trial = applyWinner(state.trial, recordedRunId, modelKey).trial;
        void persistTrial();
      }
      view.render(state);
      view.reveal(modelKey);
    },
    onContinue: (modelKey) => {
      const card = state.cards.find((item) => item.modelKey === modelKey);
      if (!card?.text || card.status === "error") return;
      state.focusModelKey = modelKey;
      state.focusAnswer = card.text;
      view.render(state);
      view.focusPrompt();
    },
    onClearFocus: () => {
      state.focusModelKey = null;
      state.focusAnswer = null;
      view.render(state);
    },
    onLayout: (layout: LayoutMode) => {
      state.settings.layout = layout;
      void persistSettings();
      view.render(state);
    },
    onDiff: () => {
      state.diffOn = !state.diffOn;
      view.render(state);
    },
    onTab: (key) => {
      state.activeTabKey = key;
      view.render(state);
    },
    onTheme: () => {
      state.settings.theme = nextTheme(state.settings.theme);
      applyTheme(state.settings.theme);
      void persistSettings();
      view.render(state);
    },
    onOptions: () => {
      if (!host.openOptions()) {
        state.banner = "Settings opens from the installed extension.";
        view.render(state);
      }
    },
    onPrompt: (value) => {
      state.prompt = value;
    },
    onSurvey: (value) => {
      state.trial = value === "dismiss" ? dismissSurvey(state.trial) : answerSurvey(state.trial, value);
      state.surveyNote = value === "dismiss" ? null : "Recorded on this device. Nothing was sent.";
      void persistTrial();
      view.render(state);
    },
    onFeedback: () => {
      state.feedbackOpen = true;
      view.render(state);
      if (state.feedbackUrl) window.open(state.feedbackUrl, "_blank", "noopener,noreferrer");
    },
    onFeedbackCopy: () => {
      void copyText(formatUsageSummary(state.trial)).then((ok) => {
        state.summaryCopied = ok;
        if (!ok) state.banner = "Couldn't copy the summary.";
        view.render(state);
      });
    },
  };

  const view: PanelView = mountView(root, handlers);
  view.render(state);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.running) {
      event.preventDefault();
      handlers.onPrimary();
      return;
    }
    const target = event.target;
    if (target instanceof HTMLElement && target.closest("textarea, input, select, [contenteditable='true']")) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "d" || event.key === "D") {
      handlers.onDiff();
      return;
    }
    if (/^[1-9]$/.test(event.key)) {
      const card = state.cards[Number(event.key) - 1];
      if (!card) return;
      event.preventDefault();
      handlers.onWinner(card.modelKey);
    }
  });

  if (!isPreview) {
    const pending = await host.loadPendingSelection();
    if (pending) {
      applySelection(pending);
      view.render(state);
    }
    host.watchPendingSelection((text) => {
      applySelection(text);
      view.render(state);
    });
  }

  async function run(): Promise<void> {
    if (state.preview) {
      state.banner = "Preview mode shows sample answers and does not call a provider.";
      view.render(state);
      return;
    }
    state.prompt = view.promptValue();
    const selected = state.focusModelKey
      ? state.settings.models.filter((model) => model.key === state.focusModelKey)
      : state.settings.models.filter((model) => model.enabled);
    if (!state.prompt.trim() && !state.selection.trim()) {
      state.banner = state.focusModelKey
        ? "Write a follow-up to continue with this model."
        : "Write a prompt, or attach selected text from the page.";
      view.render(state);
      return;
    }
    if (selected.length === 0) {
      state.banner = "Choose at least one model.";
      view.render(state);
      return;
    }

    stopRequested = false;
    for (const controller of controllers) controller.abort();
    controllers = selected.map(() => new AbortController());
    const followUp = buildPrompt(state.prompt, state.selection);
    const promptText =
      state.focusModelKey && state.focusAnswer
        ? `The user wants to continue with one model. Use the prior answer only as context.\n\n${state.focusAnswer}\n\nFollow-up:\n${followUp}`
        : followUp;
    const started = performance.now();
    state.banner = null;
    state.running = true;
    state.winnerKey = null;
    state.copiedKey = null;
    state.surveyNote = null;
    runRecorded = false;
    recordedRunId = null;
    state.cards = selected.map((model) => ({
      modelKey: model.key,
      provider: model.provider,
      label: model.label,
      modelId: model.modelId,
      inputPerMillion: model.inputPerMillion,
      outputPerMillion: model.outputPerMillion,
      status: "waiting",
      text: "",
      startedAt: started,
    }));
    view.render(state);
    startClock();

    await Promise.all(
      selected.map(async (model, index) => {
        const card = state.cards[index] as CardState;
        const controller = controllers[index] as AbortController;
        try {
          await host.stream(model.provider, {
            apiKey: state.settings.keys[model.provider] ?? "",
            model: model.modelId,
            prompt: promptText,
            maxTokens: state.settings.maxTokens,
            signal: controller.signal,
            onText: (delta) => {
              if (controller.signal.aborted) return;
              if (card.ttftMs == null) card.ttftMs = performance.now() - card.startedAt;
              card.text += delta;
              if (card.status === "waiting") card.status = "streaming";
              schedulePaint();
            },
            onUsage: (usage) => {
              if (typeof usage.inputTokens === "number") card.inputTokens = usage.inputTokens;
              if (typeof usage.outputTokens === "number") card.outputTokens = usage.outputTokens;
              schedulePaint();
            },
          });
          card.status = controller.signal.aborted ? "stopped" : "done";
        } catch (error) {
          if (stopRequested || isAbortError(error) || controller.signal.aborted) {
            card.status = "stopped";
          } else {
            card.status = "error";
            card.errorKind = error instanceof ProviderRequestError ? error.kind : "api";
            card.errorDetail = error instanceof ProviderRequestError ? error.message : "The request failed.";
          }
        } finally {
          card.totalMs = performance.now() - card.startedAt;
        }
      }),
    );

    state.running = false;
    stopClock();
    const interrupted = stopRequested || state.cards.some((card) => card.status === "stopped");
    if (!interrupted) {
      const runId = crypto.randomUUID();
      const record = toTrialRun(runId, Date.now(), state.cards, state.winnerKey);
      state.trial = applyFinishedRun(state.trial, record);
      runRecorded = true;
      recordedRunId = runId;
      await persistTrial();
    }
    view.render(state);
  }

  function schedulePaint(): void {
    if (paintQueued) return;
    paintQueued = true;
    requestAnimationFrame(() => {
      paintQueued = false;
      view.render(state);
    });
  }

  function startClock(): void {
    stopClock();
    clock = window.setInterval(() => schedulePaint(), 250);
  }

  function stopClock(): void {
    window.clearInterval(clock);
  }

  function applySelection(raw: string): void {
    const clipped = clipSelection(raw);
    state.selection = clipped.text;
    state.selectionTruncated = clipped.truncated;
  }

  async function useSelection(): Promise<void> {
    const result = await host.grabPageSelection();
    if (!result.ok) {
      state.banner = selectionMessage(result.reason);
      view.render(state);
      return;
    }
    applySelection(result.text);
    state.banner = null;
    view.render(state);
  }

  async function persistSettings(): Promise<void> {
    try {
      await host.saveSettings(state.settings);
    } catch {
      state.banner = "Couldn't save settings on this device.";
      view.render(state);
    }
  }

  async function persistTrial(): Promise<void> {
    try {
      await host.saveTrial(state.trial);
    } catch {
      state.banner = "Couldn't save the trial record on this device.";
      view.render(state);
    }
  }
}

function selectionMessage(reason: string): string {
  if (reason === "empty") return "No text is selected on the active tab.";
  if (reason === "blocked") {
    return "Chrome didn't allow reading this tab. Select text, right-click, and choose Compare with AI. You can also click the toolbar icon and try the button again.";
  }
  if (reason === "no-tab") return "There is no active tab to read.";
  return "Page selection is available in the installed extension. Right-click selected text and choose Compare with AI.";
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "true");
      document.body.append(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function chromeHost(): Host {
  return {
    loadSettings,
    saveSettings,
    loadTrial,
    saveTrial,
    loadPendingSelection,
    watchPendingSelection,
    clearPendingSelection,
    grabPageSelection,
    openOptions: () => {
      if (!chrome.runtime?.openOptionsPage) return false;
      void chrome.runtime.openOptionsPage();
      return true;
    },
    stream: streamChat,
  };
}

function memoryHost(): Host {
  const sample = previewState();
  let settings = sample.settings;
  let trial = sample.trial;
  return {
    loadSettings: async () => settings,
    saveSettings: async (next) => {
      settings = next;
    },
    loadTrial: async () => trial,
    saveTrial: async (next) => {
      trial = next;
    },
    loadPendingSelection: async () => null,
    watchPendingSelection: () => undefined,
    clearPendingSelection: async () => undefined,
    grabPageSelection: async () => ({ ok: false, reason: "preview" }),
    openOptions: () => false,
    stream: () => Promise.reject(new Error("Preview mode does not call providers.")),
  };
}
