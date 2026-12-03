import { defaultModels, defaultSettings, freshTrial } from "../lib/defaults";
import { SUMMARY_NOTE } from "../lib/feedback";
import { PRIVACY_STATEMENT } from "../lib/privacy";
import { formatUsageSummary } from "../lib/summary";
import { renderMark } from "../lib/render-mark";
import { loadSettings, loadTrial, saveSettings, saveTrial } from "../lib/storage";
import { applyTheme } from "../lib/theme";
import { PROVIDER_IDS, PROVIDER_LABELS, type LayoutMode, type ModelConfig, type ProviderId, type Settings, type ThemeChoice, type TrialState } from "../lib/types";

const KEY_HELP: Record<ProviderId, { href: string; detail: string }> = {
  openai: {
    href: "https://platform.openai.com/api-keys",
    detail: "Create a secret key on the OpenAI platform.",
  },
  anthropic: {
    href: "https://console.anthropic.com/settings/keys",
    detail: "Create a key in the Claude console. Some organizations block browser calls.",
  },
  gemini: {
    href: "https://aistudio.google.com/apikey",
    detail: "Create a Gemini API key in Google AI Studio.",
  },
  openrouter: {
    href: "https://openrouter.ai/keys",
    detail: "Create a key on OpenRouter. Model ids look like vendor/model.",
  },
};

const outside = typeof chrome === "undefined" || !chrome.storage?.local;
const memory: { settings: Settings; trial: TrialState } = {
  settings: defaultSettings(),
  trial: freshTrial(),
};

const app = document.querySelector("#app");
if (!(app instanceof HTMLElement)) throw new Error("Missing app root");
document.body.classList.add("page-options");

void boot(app);

async function boot(root: HTMLElement): Promise<void> {
  let settings = outside ? memory.settings : await loadSettings();
  let trial = outside ? memory.trial : await loadTrial();
  applyTheme(settings.theme);

  const shell = el("div", { class: "shell" });
  root.append(shell);
  const status = el("p", { class: "status", role: "status" });

  shell.append(header());
  if (outside) {
    shell.append(el("p", { class: "note" }, ["This page is not inside Chrome, so nothing is stored in the browser."]));
  }
  shell.append(el("h2", {}, ["Privacy"]), el("p", {}, [PRIVACY_STATEMENT]), el("hr", { class: "rule" }));

  const form = document.createElement("form");
  form.autocomplete = "off";
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void save();
  });
  shell.append(form, status);

  form.append(el("h2", {}, ["API keys"]));
  form.append(
    el("p", { class: "hint" }, [
      "Leave a field blank to keep the saved key. Keys are written only to chrome.storage.local.",
    ]),
  );

  const keyInputs = {} as Record<ProviderId, HTMLInputElement>;
  const keyStatus = {} as Record<ProviderId, HTMLElement>;
  for (const provider of PROVIDER_IDS) {
    const help = KEY_HELP[provider];
    const block = el("section", { class: "panel key-card" });
    const input = document.createElement("input");
    input.type = "password";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.placeholder = settings.keys[provider] ? "Paste a new key to replace it" : "Paste API key";
    input.setAttribute("aria-label", `${PROVIDER_LABELS[provider]} API key`);
    keyInputs[provider] = input;
    const show = button("Show", () => {
      const visible = input.type === "text";
      input.type = visible ? "password" : "text";
      show.textContent = visible ? "Show" : "Hide";
    });
    const remove = button("Remove", () => {
      input.value = "";
      delete settings.keys[provider];
      void persist("Key removed from this device.");
      paintKeyStatus();
    });
    const row = el("div", { class: "key-row" });
    row.append(input, show, remove);
    const line = el("p", { class: "hint status" });
    keyStatus[provider] = line;
    const hint = el("p", { class: "hint" }, [help.detail, " "]);
    hint.append(link(help.href, `${PROVIDER_LABELS[provider]} key page`));
    block.append(el("h3", { class: "model-name" }, [PROVIDER_LABELS[provider]]), hint, row, line);
    form.append(block);
  }

  form.append(el("hr", { class: "rule" }), el("h2", {}, ["Models"]));
  form.append(
    el("p", { class: "hint" }, [
      "Seed prices were checked on 3 Dec 2026. They are estimates, not a bill. Column order follows this list.",
    ]),
  );
  const modelList = el("div", { class: "stack" });
  form.append(modelList);
  const modelActions = el("div", { class: "row" });
  modelActions.style.marginTop = "10px";
  modelActions.append(
    button("Add model", () => {
      const draft = readModels();
      draft.push({
        key: crypto.randomUUID(),
        provider: "openai",
        modelId: "",
        label: "New model",
        enabled: true,
        inputPerMillion: 1,
        outputPerMillion: 1,
      });
      settings.models = draft;
      renderModels();
    }),
    button("Restore default models", () => {
      settings.models = defaultModels();
      renderModels();
      void persist("Default models restored. Keys were kept.");
    }),
  );
  form.append(modelActions);

  form.append(el("hr", { class: "rule" }), el("h2", {}, ["Response length"]));
  const maxTokens = document.createElement("input");
  maxTokens.type = "number";
  maxTokens.min = "16";
  maxTokens.max = "8192";
  maxTokens.step = "1";
  maxTokens.value = String(settings.maxTokens);
  maxTokens.setAttribute("aria-label", "Maximum output tokens");
  form.append(
    el("label", { for: "max-tokens" }, ["Maximum output tokens"]),
    maxTokens,
    el("p", { class: "hint" }, ["Caps each answer. Gemini may spend part of this on thinking."]),
  );
  maxTokens.id = "max-tokens";

  const theme = document.createElement("select");
  theme.id = "theme";
  for (const value of ["system", "light", "dark"] as const) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value === "system" ? "System" : value === "light" ? "Light" : "Dark";
    theme.append(option);
  }
  theme.value = settings.theme;
  theme.addEventListener("change", () => applyTheme(theme.value as ThemeChoice));
  const layout = document.createElement("select");
  layout.id = "layout";
  for (const [value, label] of [
    ["stack", "Stack"],
    ["columns", "Columns"],
    ["tabs", "Tabs"],
  ] as const) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    layout.append(option);
  }
  layout.value = settings.layout;
  form.append(
    el("h2", {}, ["Answers"]),
    el("label", { for: "layout" }, ["Layout"]),
    layout,
    el("p", { class: "hint" }, [
      "Stack reads best in the side panel. Columns keep scrolling aligned. Tabs show one model at a time.",
    ]),
    el("h2", {}, ["Keyboard"]),
    el("p", { class: "hint" }, [
      "Enter sends. Shift+Enter adds a line. Esc stops. 1–9 picks a winner. D highlights sentences only one model wrote.",
    ]),
    el("h2", {}, ["Theme"]),
    el("label", { for: "theme" }, ["Appearance"]),
    theme,
  );

  const saveButton = button("Save settings", () => undefined);
  saveButton.type = "submit";
  saveButton.classList.add("primary");
  const saveRow = el("div", { class: "row" });
  saveRow.style.marginTop = "14px";
  saveRow.append(saveButton);
  form.append(saveRow);

  form.append(el("hr", { class: "rule" }), el("h2", {}, ["Trial"]));
  const trialLine = el("p");
  const copySummary = button("Copy anonymous usage summary", () => {
    void navigator.clipboard.writeText(formatUsageSummary(trial)).then(
      () => setStatus("Summary copied. It has counts and the survey answer only."),
      () => setStatus("Couldn't copy the summary."),
    );
  });
  const reset = button("Reset trial counts", () => {
    if (!confirm("Reset comparison counts, winners, and the survey on this device?")) return;
    trial = freshTrial();
    void writeTrial("Trial counts reset on this device.");
    paintTrial();
  });
  form.append(trialLine, el("p", { class: "hint" }, [SUMMARY_NOTE]), el("div", { class: "row" }, [copySummary, reset]));

  paintKeyStatus();
  renderModels();
  paintTrial();

  function paintKeyStatus(): void {
    for (const provider of PROVIDER_IDS) {
      const line = keyStatus[provider];
      if (!line) continue;
      const saved = Boolean(settings.keys[provider]);
      line.textContent = saved ? "A key is saved on this device." : "No key saved.";
      keyInputs[provider].placeholder = saved ? "Paste a new key to replace it" : "Paste API key";
    }
  }

  function renderModels(): void {
    modelList.replaceChildren();
    settings.models.forEach((model, index) => {
      modelList.append(modelCard(model, index, settings.models.length));
    });
  }

  function modelCard(model: ModelConfig, index: number, total: number): HTMLElement {
    const card = el("article", { class: "model-card" });
    card.dataset.key = model.key;
    const enabled = document.createElement("input");
    enabled.type = "checkbox";
    enabled.checked = model.enabled;
    enabled.dataset.field = "enabled";
    const heading = el("div", { class: "model-heading" });
    const markSlot = el("span");
    const paintMark = () => {
      markSlot.replaceChildren(renderMark(modelId.value, label.value, "lg"));
    };
    const check = el("label", { class: "check" });
    check.append(enabled, document.createTextNode(" Include in comparisons"));
    heading.append(markSlot, check);
    const provider = document.createElement("select");
    provider.dataset.field = "provider";
    for (const id of PROVIDER_IDS) {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = PROVIDER_LABELS[id];
      provider.append(option);
    }
    provider.value = model.provider;
    const label = field("text", "label", model.label, "Label");
    const modelId = field("text", "modelId", model.modelId, "Model id");
    const inputPrice = field("number", "input", String(model.inputPerMillion), "Input USD per 1M tokens");
    const outputPrice = field("number", "output", String(model.outputPerMillion), "Output USD per 1M tokens");
    label.addEventListener("input", paintMark);
    modelId.addEventListener("input", paintMark);
    paintMark();
    const grid = el("div", { class: "model-fields" });
    grid.append(
      wrap("Label", label),
      wrap("Model id", modelId),
      wrap("Provider", provider),
      wrap("Input $ / 1M", inputPrice),
      wrap("Output $ / 1M", outputPrice),
    );
    const actions = el("div", { class: "row" });
    const up = button("Move up", () => move(index, -1));
    const down = button("Move down", () => move(index, 1));
    up.disabled = index === 0;
    down.disabled = index === total - 1;
    actions.append(up, down, button("Remove", () => removeModel(model.key)));
    card.append(heading, grid, actions);
    return card;
  }

  function move(index: number, delta: number): void {
    const models = readModels();
    const next = index + delta;
    if (next < 0 || next >= models.length) return;
    const [item] = models.splice(index, 1);
    if (!item) return;
    models.splice(next, 0, item);
    settings.models = models;
    renderModels();
  }

  function removeModel(key: string): void {
    const models = readModels().filter((model) => model.key !== key);
    if (models.length === 0) {
      setStatus("Keep at least one model.");
      return;
    }
    settings.models = models;
    renderModels();
  }

  function readModels(): ModelConfig[] {
    return Array.from(modelList.querySelectorAll(".model-card")).map((card) => {
      const key = card.getAttribute("data-key") || crypto.randomUUID();
      const providerValue = valueOf(card, "provider");
      const provider = (PROVIDER_IDS as string[]).includes(providerValue) ? (providerValue as ProviderId) : "openai";
      const enabled = card.querySelector<HTMLInputElement>("[data-field=enabled]")?.checked ?? false;
      return {
        key,
        provider,
        label: valueOf(card, "label").trim(),
        modelId: valueOf(card, "modelId").trim(),
        enabled,
        inputPerMillion: Number(valueOf(card, "input")),
        outputPerMillion: Number(valueOf(card, "output")),
      };
    });
  }

  async function save(): Promise<void> {
    const models = readModels();
    for (const model of models) {
      if (!model.modelId) {
        setStatus("Every model needs an API model id.");
        return;
      }
      if (!model.label) model.label = model.modelId;
      if (!Number.isFinite(model.inputPerMillion) || model.inputPerMillion < 0 || model.inputPerMillion > 10_000) {
        setStatus("Input prices must be between 0 and 10000 USD per million tokens.");
        return;
      }
      if (!Number.isFinite(model.outputPerMillion) || model.outputPerMillion < 0 || model.outputPerMillion > 10_000) {
        setStatus("Output prices must be between 0 and 10000 USD per million tokens.");
        return;
      }
    }
    if (models.length === 0) {
      setStatus("Keep at least one model.");
      return;
    }
    const max = Math.round(Number(maxTokens.value));
    if (!Number.isFinite(max) || max < 16 || max > 8192) {
      setStatus("Maximum output tokens must be from 16 to 8192.");
      return;
    }
    const keys = { ...settings.keys };
    for (const provider of PROVIDER_IDS) {
      const typed = keyInputs[provider].value.trim();
      if (typed) keys[provider] = typed;
    }
    settings = {
      version: 1,
      keys,
      models,
      maxTokens: max,
      theme: theme.value as ThemeChoice,
      layout: layout.value as LayoutMode,
    };
    applyTheme(settings.theme);
    for (const provider of PROVIDER_IDS) keyInputs[provider].value = "";
    await persist("Saved on this device.");
    paintKeyStatus();
  }

  async function persist(message: string): Promise<void> {
    try {
      if (outside) memory.settings = settings;
      else await saveSettings(settings);
      setStatus(message);
    } catch {
      setStatus("Couldn't save settings on this device.");
    }
  }

  async function writeTrial(message: string): Promise<void> {
    try {
      if (outside) memory.trial = trial;
      else await saveTrial(trial);
      setStatus(message);
    } catch {
      setStatus("Couldn't save the trial record on this device.");
    }
  }

  function paintTrial(): void {
    const answer =
      trial.surveyStatus === "answered" && trial.surveyAnswer
        ? ` Survey answer: ${trial.surveyAnswer}.`
        : trial.surveyStatus === "dismissed"
          ? " Survey dismissed."
          : " Survey not answered.";
    trialLine.textContent = `${trial.comparisonsRun} comparisons, ${trial.winnersPicked} winners picked.${answer}`;
  }

  function setStatus(message: string): void {
    status.textContent = message;
  }
}

function valueOf(card: Element, field: string): string {
  const node = card.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-field=${field}]`);
  return node?.value ?? "";
}

function field(type: string, name: string, value: string, label: string): HTMLInputElement {
  const input = document.createElement("input");
  input.type = type;
  input.value = value;
  input.dataset.field = name;
  input.setAttribute("aria-label", label);
  if (type === "number") input.step = "0.01";
  if (type === "text") input.autocomplete = "off";
  return input;
}

function wrap(label: string, control: HTMLElement): HTMLElement {
  const box = el("div");
  const id = crypto.randomUUID();
  control.id = id;
  box.append(el("label", { for: id }, [label]), control);
  return box;
}

function header(): HTMLElement {
  const top = el("div", { class: "top" });
  const brand = el("p", { class: "brand" }, ["Neushua Studio"]);
  const box = el("div");
  box.append(brand, el("h1", {}, ["Settings"]), el("p", { class: "lede" }, ["Keys, models, and the price table for Side-by-Side AI Compare."]));
  top.append(box);
  return top;
}

function link(href: string, text: string): HTMLAnchorElement {
  const node = document.createElement("a");
  node.href = href;
  node.target = "_blank";
  node.rel = "noopener noreferrer";
  node.textContent = text;
  return node;
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const node = document.createElement("button");
  node.type = "button";
  node.textContent = label;
  node.addEventListener("click", onClick);
  return node;
}

function el(tag: string, attrs: Record<string, string> = {}, children: Array<Node | string> = []): HTMLElement {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) node.append(child);
  return node;
}
