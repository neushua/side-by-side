import { normalizeSettings } from "./settings";
import { normalizeTrial } from "./trial";
import type { Settings, TrialState } from "./types";

/** Keys live only in chrome.storage.local. This module never writes storage.sync. */

export async function loadSettings(): Promise<Settings> {
  const items = await chrome.storage.local.get("settings");
  return normalizeSettings(items.settings);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ settings });
}

export async function loadTrial(): Promise<TrialState> {
  const items = await chrome.storage.local.get("trial");
  return normalizeTrial(items.trial);
}

export async function saveTrial(trial: TrialState): Promise<void> {
  await chrome.storage.local.set({ trial });
}

export async function loadPendingSelection(): Promise<string | null> {
  const items = await chrome.storage.session.get("pendingSelection");
  return typeof items.pendingSelection === "string" && items.pendingSelection.trim()
    ? items.pendingSelection
    : null;
}

export async function clearPendingSelection(): Promise<void> {
  await chrome.storage.session.remove("pendingSelection");
}

export function watchPendingSelection(onText: (text: string) => void): void {
  chrome.storage.session.onChanged.addListener((changes) => {
    const next = changes.pendingSelection?.newValue;
    if (typeof next === "string" && next.trim()) onText(next);
  });
}

export type SelectionRead = { ok: true; text: string } | { ok: false; reason: "empty" | "blocked" | "no-tab" };

export async function grabPageSelection(): Promise<SelectionRead> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id == null) return { ok: false, reason: "no-tab" };
  try {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.getSelection()?.toString() ?? "",
    });
    const text = typeof injection?.result === "string" ? injection.result : "";
    if (!text.trim()) return { ok: false, reason: "empty" };
    return { ok: true, text };
  } catch {
    return { ok: false, reason: "blocked" };
  }
}
