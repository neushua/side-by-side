export const MAX_SELECTION_CHARS = 12_000;

export function clipSelection(text: string): { text: string; truncated: boolean } {
  const trimmed = text.trim();
  if (trimmed.length <= MAX_SELECTION_CHARS) return { text: trimmed, truncated: false };
  return { text: trimmed.slice(0, MAX_SELECTION_CHARS), truncated: true };
}

export function buildPrompt(prompt: string, selection: string | null): string {
  const request = prompt.trim();
  const context = selection?.trim() ?? "";
  if (!context) return request;
  const instruction = request || "Respond to the selected text.";
  return `The user selected this text on the page. Use it only as context for the request below.\n\n${context}\n\nRequest:\n${instruction}`;
}
