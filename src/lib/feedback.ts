/** Set a form URL before sharing a trial build. An empty string hides Send feedback. */
export const FEEDBACK_URL = "";

export const SUMMARY_NOTE =
  "Counts, the survey answer, and which models won, plus latency, tokens, and estimated cost. No prompts, no model replies, and no API keys.";

export function resolveFeedbackUrl(value: string = FEEDBACK_URL): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}
