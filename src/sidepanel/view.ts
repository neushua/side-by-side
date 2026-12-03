import { uniqueSentences } from "../lib/diff";
import { describeError } from "../lib/errors";
import { parseMarkdown, type Block, type Inline } from "../lib/markdown";
import { estimateCostUsd, formatDuration, formatUsd } from "../lib/pricing";
import { shouldShowSurvey } from "../lib/trial";
import { themeLabel } from "../lib/theme";
import { renderMark } from "../lib/render-mark";
import type { LayoutMode, SurveyAnswer } from "../lib/types";
import type { CardState, PanelState } from "./state";

export interface PanelHandlers {
  onPrimary: () => void;
  onToggleModel: (key: string) => void;
  onUseSelection: () => void;
  onClearSelection: () => void;
  onCopy: (modelKey: string) => void;
  onWinner: (modelKey: string) => void;
  onContinue: (modelKey: string) => void;
  onClearFocus: () => void;
  onTheme: () => void;
  onOptions: () => void;
  onPrompt: (value: string) => void;
  onSurvey: (value: SurveyAnswer | "dismiss") => void;
  onFeedback: () => void;
  onFeedbackCopy: () => void;
  onLayout: (layout: LayoutMode) => void;
  onDiff: () => void;
  onTab: (key: string) => void;
}

interface CardNodes {
  key: string;
  root: HTMLElement;
  status: HTMLElement;
  answer: HTMLElement;
  skeleton: HTMLElement;
  error: HTMLElement;
  copy: HTMLButtonElement;
  winner: HTMLButtonElement;
  cont: HTMLButtonElement;
  metrics: HTMLDetailsElement;
  summary: HTMLElement;
  detail: HTMLElement;
}

export interface PanelView {
  render: (state: PanelState) => void;
  promptValue: () => string;
  focusPrompt: () => void;
  reveal: (modelKey: string) => void;
}

const LAYOUTS: Array<[LayoutMode, string]> = [
  ["stack", "Stack"],
  ["columns", "Columns"],
  ["tabs", "Tabs"],
];

export function mountView(root: HTMLElement, handlers: PanelHandlers): PanelView {
  root.replaceChildren();
  const app = el("div", { class: "app" });
  root.append(app);

  const word = el("div", { class: "wordmark" });
  const logo = el("span", { class: "logo", "aria-hidden": "true" });
  logo.append(el("span"), el("span"));
  word.append(logo, document.createTextNode("Side-by-side"));
  const themeBtn = iconButton("Theme", handlers.onTheme);
  const settingsBtn = iconButton("Settings", handlers.onOptions);
  settingsBtn.append(gear());
  const icons = el("div", { class: "icon-row" });
  icons.append(themeBtn, settingsBtn);
  const topbar = el("header", { class: "topbar" });
  topbar.append(word, icons);

  const scroll = el("main", { class: "scroll" });
  const previewTag = el("p", { class: "preview-tag" }, ["Preview. Nothing was sent."]);
  const banner = el("p", { class: "banner", role: "status" });
  const survey = el("section", { class: "survey" });
  const steps = el("div", { class: "steps" });
  const summary = el("p", { class: "summary" });
  const toolbar = el("div", { class: "toolbar" });
  const segment = el("div", { class: "segment", role: "group" });
  segment.setAttribute("aria-label", "Layout");
  const layoutButtons = new Map<LayoutMode, HTMLButtonElement>();
  for (const [mode, label] of LAYOUTS) {
    const button = el("button", { type: "button" }, [label]) as HTMLButtonElement;
    if (mode === "columns") button.title = "Columns keep answer scrolling aligned";
    button.addEventListener("click", () => handlers.onLayout(mode));
    layoutButtons.set(mode, button);
    segment.append(button);
  }
  const diffBtn = el("button", { type: "button", class: "diff-btn" }, ["Differences"]) as HTMLButtonElement;
  diffBtn.addEventListener("click", handlers.onDiff);
  toolbar.append(segment, diffBtn);
  const tabbar = el("div", { class: "tabbar", role: "tablist" });
  const results = el("div", { class: "results stack" });
  scroll.append(previewTag, banner, survey, steps, summary, toolbar, tabbar, results);

  const focusChip = el("div", { class: "attach" });
  const focusText = el("p");
  const focusClear = el("button", { type: "button", class: "text-btn" }, ["Dismiss"]) as HTMLButtonElement;
  focusClear.addEventListener("click", handlers.onClearFocus);
  focusChip.append(focusText, focusClear);
  const context = el("div", { class: "attach" });
  const contextText = el("p");
  const contextClear = el("button", { type: "button", class: "text-btn" }, ["Clear"]) as HTMLButtonElement;
  contextClear.addEventListener("click", handlers.onClearSelection);
  context.append(contextText, contextClear);
  const chips = el("div", { class: "model-scroller", role: "group" });
  chips.setAttribute("aria-label", "Models");
  const prompt = el("textarea", { id: "prompt", rows: "1" }) as HTMLTextAreaElement;
  prompt.placeholder = "Message the selected models";
  prompt.setAttribute("aria-label", "Message");
  prompt.addEventListener("input", () => {
    handlers.onPrompt(prompt.value);
    fitPrompt();
    refreshSend();
  });
  prompt.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      handlers.onPrimary();
    }
  });
  const selectionBtn = el("button", { type: "button", class: "text-btn" }, ["Selection"]) as HTMLButtonElement;
  selectionBtn.addEventListener("click", handlers.onUseSelection);
  const send = el("button", { type: "button", class: "send" }) as HTMLButtonElement;
  send.append(arrow());
  send.addEventListener("click", handlers.onPrimary);
  const composer = el("div", { class: "composer" });
  composer.append(prompt, send);
  const dockRow = el("div", { class: "dock-row" });
  dockRow.append(selectionBtn);
  const feedback = el("div");
  const dock = el("footer", { class: "dock" });
  dock.append(focusChip, context, chips, composer, dockRow, feedback);
  app.append(topbar, scroll, dock);

  let running = false;
  let layoutMode: LayoutMode = "stack";
  let syncing = false;
  let chipSig = "";
  let cardSig = "";
  let surveySig = "";
  let feedbackSig = "";
  const cardNodes: CardNodes[] = [];

  const render = (state: PanelState) => {
    running = state.running;
    layoutMode = state.settings.layout;
    themeBtn.setAttribute("aria-label", `Theme: ${themeLabel(state.settings.theme)}`);
    themeBtn.replaceChildren(themeIcon(state.settings.theme));
    previewTag.hidden = !state.preview || state.cards.length === 0;
    banner.hidden = !state.banner;
    banner.textContent = state.banner ?? "";
    paintSurvey(survey, state, surveySig, (sig) => {
      surveySig = sig;
    }, handlers.onSurvey);
    paintEmpty(steps, state, handlers.onOptions);
    paintSummary(summary, state);
    summary.hidden = state.cards.length === 0;
    toolbar.hidden = state.cards.length === 0;
    for (const [mode, button] of layoutButtons) {
      button.setAttribute("aria-pressed", state.settings.layout === mode ? "true" : "false");
    }
    diffBtn.setAttribute("aria-pressed", state.diffOn ? "true" : "false");
    paintTabs(tabbar, state, handlers.onTab);
    tabbar.hidden = state.settings.layout !== "tabs" || state.cards.length === 0;

    const nextCards = `${state.settings.layout}|${state.cards.map((card) => card.modelKey).join("|")}`;
    if (nextCards !== cardSig) {
      cardSig = nextCards;
      cardNodes.splice(0, cardNodes.length);
      results.className = `results ${state.settings.layout}`;
      results.replaceChildren();
      state.cards.forEach((card, index) => {
        const nodes = buildCard(card, index, handlers);
        nodes.answer.addEventListener("scroll", () => syncScroll(nodes.answer));
        cardNodes.push(nodes);
        results.append(nodes.root);
      });
    }
    const uniques = state.diffOn ? uniqueSentences(state.cards.map((card) => card.text)) : [];
    const active = state.activeTabKey && state.cards.some((card) => card.modelKey === state.activeTabKey)
      ? state.activeTabKey
      : state.cards[0]?.modelKey;
    const now = performance.now();
    state.cards.forEach((card, index) => {
      const nodes = cardNodes[index];
      if (!nodes) return;
      paintCard(nodes, card, state, now, uniques[index] ?? []);
      nodes.root.hidden = state.settings.layout === "tabs" && card.modelKey !== active;
    });

    const nextChips = `${state.running}|${state.focusModelKey ?? ""}|${state.settings.models
      .map((model) => `${model.key}:${model.enabled}:${model.label}`)
      .join("|")}`;
    if (nextChips !== chipSig) {
      chipSig = nextChips;
      chips.replaceChildren();
      for (const model of state.settings.models) {
        const pressed = state.focusModelKey ? model.key === state.focusModelKey : model.enabled;
        const chip = el("button", { type: "button", class: "chip" }) as HTMLButtonElement;
        chip.setAttribute("aria-pressed", pressed ? "true" : "false");
        chip.title = model.modelId;
        chip.disabled = state.running;
        chip.append(renderMark(model.modelId, model.label, "sm"), el("b", {}, [model.label]));
        chip.addEventListener("click", () => handlers.onToggleModel(model.key));
        chips.append(chip);
      }
    }

    focusChip.hidden = !state.focusModelKey;
    if (state.focusModelKey) {
      const model = state.settings.models.find((item) => item.key === state.focusModelKey);
      focusText.textContent = `Continuing with ${model?.label ?? "this model"}`;
    }
    context.hidden = !state.selection;
    if (state.selection) {
      const extra = state.selectionTruncated ? " · truncated" : "";
      contextText.textContent = `Page selection · ${state.selection.length.toLocaleString()} characters${extra}`;
    }
    if (document.activeElement !== prompt && prompt.value !== state.prompt) prompt.value = state.prompt;
    fitPrompt();
    refreshSend();
    paintFeedback(feedback, state, feedbackSig, (sig) => {
      feedbackSig = sig;
    }, handlers);
  };

  function syncScroll(source: HTMLElement): void {
    if (layoutMode !== "columns" || syncing) return;
    syncing = true;
    const max = source.scrollHeight - source.clientHeight;
    const ratio = max <= 0 ? 0 : source.scrollTop / max;
    for (const nodes of cardNodes) {
      if (nodes.answer === source) continue;
      const limit = nodes.answer.scrollHeight - nodes.answer.clientHeight;
      nodes.answer.scrollTop = ratio * Math.max(0, limit);
    }
    syncing = false;
  }

  function fitPrompt(): void {
    prompt.style.height = "0px";
    prompt.style.height = `${Math.min(96, Math.max(24, prompt.scrollHeight))}px`;
  }

  function refreshSend(): void {
    send.replaceChildren(running ? square() : arrow());
    send.setAttribute("aria-label", running ? "Stop" : "Send");
    send.disabled = running ? false : prompt.value.trim().length === 0 && context.hidden;
    selectionBtn.disabled = running;
  }

  return {
    render,
    promptValue: () => prompt.value,
    focusPrompt: () => prompt.focus(),
    reveal: (modelKey) => {
      cardNodes.find((nodes) => nodes.key === modelKey)?.root.scrollIntoView({ block: "nearest" });
    },
  };
}

function paintEmpty(host: HTMLElement, state: PanelState, onOptions: () => void): void {
  const show = state.cards.length === 0 && !state.running;
  host.hidden = !show;
  if (!show) return;
  const hasKey = Object.values(state.settings.keys).some((key) => key && key.trim());
  const picked = state.settings.models.filter((model) => model.enabled).length;
  host.replaceChildren(
    step(hasKey, "1", "Add a key", "Save an OpenAI, Anthropic, Gemini, or OpenRouter key in Settings. It stays in this browser.", hasKey ? null : onOptions),
    step(picked >= 2, "2", "Pick models", "Turn on two or more with the chips above the message box.", null),
    step(false, "3", "Ask once", "Enter sends the same prompt to each model. Keys 1–9 pick a winner. D highlights what only one model said.", null),
  );
}

function step(done: boolean, n: string, title: string, body: string, action: (() => void) | null): HTMLElement {
  const node = el("article", { class: done ? "step done" : "step" });
  const copy = el("div");
  copy.append(el("h2", {}, [title]), el("p", {}, [body]));
  if (action) {
    const button = el("button", { type: "button", class: "text-btn" }, ["Open settings"]) as HTMLButtonElement;
    button.addEventListener("click", action);
    copy.append(button);
  }
  node.append(el("div", { class: "num" }, [done ? "✓" : n]), copy);
  return node;
}

function paintSummary(host: HTMLElement, state: PanelState): void {
  const now = performance.now();
  let fastest: { label: string; modelId: string; ms: number } | null = null;
  let cheapest: { label: string; modelId: string; cost: number } | null = null;
  let total = 0;
  let any = false;
  for (const card of state.cards) {
    const ms = card.totalMs ?? (card.status === "waiting" ? undefined : Math.max(0, now - card.startedAt));
    if (ms != null && (fastest == null || ms < fastest.ms)) {
      fastest = { label: card.label, modelId: card.modelId, ms };
    }
    const cost = estimateCostUsd(card.inputTokens, card.outputTokens, card.inputPerMillion, card.outputPerMillion);
    if (cost == null) continue;
    any = true;
    total += cost;
    if (cheapest == null || cost < cheapest.cost) cheapest = { label: card.label, modelId: card.modelId, cost };
  }
  host.replaceChildren();
  host.append(
    bit("Fastest", fastest?.label ?? "—", fastest ? formatDuration(fastest.ms) : "", fastest?.modelId),
    bit("Cheapest", cheapest?.label ?? "—", cheapest ? formatUsd(cheapest.cost) : "", cheapest?.modelId),
    bit("Total", any ? formatUsd(total) : "—", ""),
  );
}

function bit(k: string, strong: string, extra: string, modelId?: string): HTMLElement {
  const node = el("span", { class: "summary-bit" });
  node.append(document.createTextNode(`${k} `));
  if (modelId) node.append(renderMark(modelId, strong, "sm"));
  node.append(el("strong", {}, [strong]));
  if (extra) node.append(document.createTextNode(` ${extra}`));
  return node;
}

function paintTabs(host: HTMLElement, state: PanelState, onTab: (key: string) => void): void {
  const active = state.activeTabKey && state.cards.some((card) => card.modelKey === state.activeTabKey)
    ? state.activeTabKey
    : state.cards[0]?.modelKey;
  host.replaceChildren();
  state.cards.forEach((card, index) => {
    const tab = el("button", { type: "button", role: "tab" }) as HTMLButtonElement;
    tab.append(renderMark(card.modelId, card.label, "sm"), document.createTextNode(`${index + 1} ${card.label}`));
    tab.setAttribute("aria-selected", card.modelKey === active ? "true" : "false");
    tab.addEventListener("click", () => onTab(card.modelKey));
    host.append(tab);
  });
}

function paintSurvey(
  host: HTMLElement,
  state: PanelState,
  previous: string,
  setSig: (sig: string) => void,
  onSurvey: (value: SurveyAnswer | "dismiss") => void,
): void {
  const show = shouldShowSurvey(state.trial);
  const sig = `${show}|${state.surveyNote ?? ""}`;
  if (sig === previous) return;
  setSig(sig);
  host.replaceChildren();
  if (state.surveyNote) {
    host.hidden = false;
    host.append(el("p", {}, [state.surveyNote]));
    return;
  }
  if (!show) {
    host.hidden = true;
    return;
  }
  host.hidden = false;
  const row = el("div", { class: "row" });
  for (const answer of ["yes", "maybe", "no"] as const) {
    const label = answer === "yes" ? "Yes" : answer === "maybe" ? "Maybe" : "No";
    const button = el("button", { type: "button" }, [label]) as HTMLButtonElement;
    button.addEventListener("click", () => onSurvey(answer));
    row.append(button);
  }
  const dismiss = el("button", { type: "button" }, ["Dismiss"]) as HTMLButtonElement;
  dismiss.addEventListener("click", () => onSurvey("dismiss"));
  row.append(dismiss);
  host.append(
    el("p", { class: "q" }, [
      "Would you pay about $15 one-time for a Pro version (history, prompt templates, saved model sets)?",
    ]),
    row,
  );
}

function paintFeedback(
  host: HTMLElement,
  state: PanelState,
  previous: string,
  setSig: (sig: string) => void,
  handlers: PanelHandlers,
): void {
  const sig = `${state.feedbackUrl ?? ""}|${state.feedbackOpen}|${state.summaryCopied}`;
  if (sig === previous) return;
  setSig(sig);
  host.replaceChildren();
  if (!state.feedbackUrl) return;
  const button = el("button", { type: "button", class: "text-btn" }, ["Feedback"]) as HTMLButtonElement;
  button.addEventListener("click", handlers.onFeedback);
  host.append(button);
  if (!state.feedbackOpen || !state.feedbackUrl) return;
  const copy = el("button", { type: "button", class: "text-btn" }, [
    state.summaryCopied ? "Copied" : "Copy summary",
  ]) as HTMLButtonElement;
  copy.addEventListener("click", handlers.onFeedbackCopy);
  host.append(copy);
}

function buildCard(card: CardState, index: number, handlers: PanelHandlers): CardNodes {
  const root = el("article", { class: "card" });
  const head = el("div", { class: "card-head" });
  const who = el("div", { class: "who" });
  who.append(el("strong", {}, [card.label]), el("span", {}, [card.modelId]));
  const status = el("span", { class: "status" });
  head.append(renderMark(card.modelId, card.label, "md"), who, el("span", { class: "kbd" }, [String(index + 1)]), status);
  const error = el("div", { class: "error-box" });
  const skeleton = el("div", { class: "skeleton", "aria-hidden": "true" });
  skeleton.append(el("i"), el("i"), el("i"));
  const answer = el("div", { class: "markdown answer" });
  const actions = el("div", { class: "actions" });
  const copy = el("button", { type: "button", class: "text-btn" }, ["Copy"]) as HTMLButtonElement;
  const cont = el("button", { type: "button", class: "text-btn" }, ["Continue"]) as HTMLButtonElement;
  const winner = el("button", { type: "button", class: "text-btn" }, ["Winner"]) as HTMLButtonElement;
  copy.addEventListener("click", () => handlers.onCopy(card.modelKey));
  cont.addEventListener("click", () => handlers.onContinue(card.modelKey));
  winner.addEventListener("click", () => handlers.onWinner(card.modelKey));
  actions.append(copy, cont, winner);
  const detail = el("p");
  const summary = document.createElement("summary");
  const metrics = el("details", { class: "metrics" }) as HTMLDetailsElement;
  metrics.append(summary, detail);
  root.append(head, error, skeleton, answer, actions, metrics);
  return { key: card.modelKey, root, status, answer, skeleton, error, copy, winner, cont, metrics, summary, detail };
}

function paintCard(nodes: CardNodes, card: CardState, state: PanelState, now: number, uniques: string[]): void {
  const winner = state.winnerKey === card.modelKey && card.status !== "error";
  nodes.root.classList.toggle("winner", winner);
  nodes.status.className = `status ${card.status}`;
  nodes.status.textContent = card.status === "streaming" ? "Streaming" : card.status === "waiting" ? "" : card.status === "done" ? "" : card.status === "stopped" ? "Stopped" : "";
  const waiting = card.status === "waiting" || (card.status === "streaming" && !card.text);
  nodes.skeleton.hidden = !waiting;
  nodes.answer.hidden = waiting;
  nodes.answer.classList.toggle("columns-scroll", state.settings.layout === "columns");
  if (!waiting) {
    const top = nodes.answer.scrollTop;
    fillMarkdown(nodes.answer, card.text, state.diffOn ? uniques : []);
    nodes.answer.scrollTop = top;
  }
  if (card.status === "error" && card.errorKind) {
    const described = describeError(card.provider, card.errorKind, card.errorDetail ?? "");
    nodes.error.hidden = false;
    nodes.error.replaceChildren(el("strong", {}, [described.title]), document.createTextNode(described.detail));
  } else {
    nodes.error.hidden = true;
    nodes.error.replaceChildren();
  }
  nodes.copy.textContent = state.copiedKey === card.modelKey ? "Copied" : "Copy";
  nodes.copy.disabled = !card.text;
  nodes.cont.disabled = !card.text || card.status === "error";
  nodes.winner.textContent = winner ? "Winner" : "Pick";
  nodes.winner.setAttribute("aria-pressed", winner ? "true" : "false");
  nodes.winner.disabled = card.status === "waiting" || card.status === "error";
  const total = card.totalMs ?? (card.status === "waiting" ? undefined : Math.max(0, now - card.startedAt));
  const cost = estimateCostUsd(card.inputTokens, card.outputTokens, card.inputPerMillion, card.outputPerMillion);
  const bits = [total != null ? formatDuration(total) : null, cost != null ? formatUsd(cost) : null].filter(Boolean);
  nodes.summary.textContent = bits.length > 0 ? bits.join(" · ") : "Details";
  const usage = card.inputTokens == null && card.outputTokens == null
    ? "Usage not reported"
    : `In ${card.inputTokens ?? "—"} · Out ${card.outputTokens ?? "—"}`;
  nodes.detail.textContent = `${card.ttftMs != null ? `First token ${formatDuration(card.ttftMs)} · ` : ""}${usage}`;
}

function fillMarkdown(host: HTMLElement, source: string, uniques: string[]): void {
  host.replaceChildren();
  if (!source) {
    host.append(el("p", { class: "preview-tag" }, ["The model finished without text."]));
    return;
  }
  for (const block of parseMarkdown(source)) host.append(renderBlock(block));
  if (uniques.length > 0) highlightSentences(host, uniques);
}

function renderBlock(block: Block): HTMLElement {
  if (block.type === "code") {
    const wrap = el("div", { class: "codeblock" });
    if (block.lang) wrap.append(el("span", {}, [block.lang]));
    const pre = document.createElement("pre");
    const code = document.createElement("code");
    code.textContent = block.text;
    pre.append(code);
    wrap.append(pre);
    return wrap;
  }
  if (block.type === "ul" || block.type === "ol") {
    const list = document.createElement(block.type);
    for (const item of block.items) {
      const li = document.createElement("li");
      appendInlines(li, item);
      list.append(li);
    }
    return list;
  }
  const tag = block.type === "h" ? (block.level === 1 ? "h3" : "h3") : block.type === "quote" ? "blockquote" : "p";
  const node = document.createElement(tag);
  appendInlines(node, block.type === "h" || block.type === "quote" || block.type === "p" ? block.inlines : []);
  return node;
}

function appendInlines(host: HTMLElement, inlines: Inline[]): void {
  for (const inline of inlines) {
    if (inline.type === "text") host.append(document.createTextNode(inline.text));
    else if (inline.type === "code") {
      const code = document.createElement("code");
      code.textContent = inline.text;
      host.append(code);
    } else if (inline.type === "strong") {
      const strong = document.createElement("strong");
      strong.textContent = inline.text;
      host.append(strong);
    } else if (inline.type === "em") {
      const em = document.createElement("em");
      em.textContent = inline.text;
      host.append(em);
    } else {
      const link = document.createElement("a");
      link.href = inline.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = inline.text;
      host.append(link);
    }
  }
}

function highlightSentences(root: HTMLElement, uniques: string[]): void {
  const wanted = [...uniques].filter((sentence) => sentence.length > 0).sort((a, b) => b.length - a.length);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  for (const node of texts) {
    if (node.parentElement?.closest("pre, code, mark")) continue;
    let current: Text | null = node;
    while (current && current.data) {
      let found: { index: number; sentence: string } | null = null;
      for (const sentence of wanted) {
        const index = current.data.indexOf(sentence);
        if (index >= 0 && (!found || index < found.index)) found = { index, sentence };
      }
      if (!found || !current.parentNode) break;
      const parent = current.parentNode;
      const mark = document.createElement("mark");
      mark.className = "diff";
      mark.title = "Only in this answer";
      mark.textContent = found.sentence;
      if (found.index > 0) parent.insertBefore(document.createTextNode(current.data.slice(0, found.index)), current);
      parent.insertBefore(mark, current);
      const after = current.data.slice(found.index + found.sentence.length);
      current.data = after;
      if (!after) {
        current.remove();
        break;
      }
    }
  }
}

function iconButton(label: string, onClick: () => void): HTMLButtonElement {
  const button = el("button", { type: "button", class: "icon-btn" }) as HTMLButtonElement;
  button.setAttribute("aria-label", label);
  button.addEventListener("click", onClick);
  return button;
}

function themeIcon(theme: string): SVGSVGElement {
  if (theme === "dark") return icon("M21 14.5A8.5 8.5 0 1 1 9.5 3 7 7 0 0 0 21 14.5z");
  if (theme === "light") return icon("M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z");
  return icon("M12 3a9 9 0 1 0 9 9h-9V3z");
}

function arrow(): SVGSVGElement {
  return icon("M12 19V5M6 11l6-6 6 6");
}

function square(): SVGSVGElement {
  const node = icon("");
  const ns = "http://www.w3.org/2000/svg";
  const rect = document.createElementNS(ns, "rect");
  rect.setAttribute("x", "7");
  rect.setAttribute("y", "7");
  rect.setAttribute("width", "10");
  rect.setAttribute("height", "10");
  rect.setAttribute("rx", "1.5");
  rect.setAttribute("fill", "currentColor");
  rect.setAttribute("stroke", "none");
  node.append(rect);
  return node;
}

function gear(): SVGSVGElement {
  return icon("M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 15a7.8 7.8 0 0 0 .1-2l2-1.2-2-3.4-2.3.6a8 8 0 0 0-1.7-1L15 5h-4l-.5 2.9a8 8 0 0 0-1.7 1L6.5 8.4l-2 3.4L6.5 13a7.8 7.8 0 0 0 .1 2l-2 1.2 2 3.4 2.3-.6a8 8 0 0 0 1.7 1L11 22h4l.5-2.9a8 8 0 0 0 1.7-1l2.3.6 2-3.4-2-1.3z");
}

function icon(path: string): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const node = document.createElementNS(ns, "svg");
  node.setAttribute("viewBox", "0 0 24 24");
  node.setAttribute("width", "16");
  node.setAttribute("height", "16");
  node.setAttribute("fill", "none");
  node.setAttribute("stroke", "currentColor");
  node.setAttribute("stroke-width", "1.8");
  node.setAttribute("stroke-linecap", "round");
  node.setAttribute("stroke-linejoin", "round");
  node.setAttribute("aria-hidden", "true");
  if (path) {
    const d = document.createElementNS(ns, "path");
    d.setAttribute("d", path);
    node.append(d);
  }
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
