import type { ErrorKind } from "../types";

export class ProviderRequestError extends Error {
  readonly kind: ErrorKind;
  readonly status?: number;

  constructor(kind: ErrorKind, message: string, status?: number) {
    super(message);
    this.name = "ProviderRequestError";
    this.kind = kind;
    this.status = status;
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

export function sanitizeProviderMessage(message: string, apiKey?: string): string {
  let out = message.replace(/\s+/g, " ").trim();
  if (apiKey && apiKey.length >= 6 && out.includes(apiKey)) out = out.split(apiKey).join("[key]");
  out = out
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, "[key]")
    .replace(/\bAIza[0-9A-Za-z_-]{10,}\b/g, "[key]")
    .replace(/bearer\s+[A-Za-z0-9._-]{8,}/gi, "Bearer [key]");
  if (out.length > 280) out = `${out.slice(0, 279)}…`;
  return out;
}

export function readErrorMessage(body: string): string {
  try {
    const json = JSON.parse(body) as {
      message?: unknown;
      error?: { message?: unknown } | string;
    };
    if (typeof json.error === "string" && json.error.trim()) return json.error;
    if (json.error && typeof json.error === "object" && typeof json.error.message === "string") {
      return json.error.message;
    }
    if (typeof json.message === "string") return json.message;
  } catch {
    return "";
  }
  return "";
}

export function classifyStatus(status: number, message: string): ErrorKind {
  if (/CORS requests are not allowed/i.test(message)) return "invalid_key";
  if (status === 401 || status === 403) return "invalid_key";
  if (status === 429 || status === 529) return "rate_limit";
  if (
    status === 400 &&
    /invalid api key|incorrect api key|api key not valid|invalid x-api-key|unauthorized/i.test(message)
  ) {
    return "invalid_key";
  }
  return "api";
}

export function requireKey(apiKey: string): void {
  if (!apiKey.trim()) {
    throw new ProviderRequestError("missing_key", "No API key is saved for this provider.");
  }
}

export async function errorFromResponse(response: Response, apiKey: string): Promise<ProviderRequestError> {
  const body = await response.text();
  const raw = readErrorMessage(body);
  const message = sanitizeProviderMessage(raw, apiKey);
  const kind = classifyStatus(response.status, raw);
  if (/CORS requests are not allowed/i.test(raw)) {
    return new ProviderRequestError(
      "invalid_key",
      "Anthropic blocked this browser request. The key may be valid, but this organization does not allow direct browser calls.",
      response.status,
    );
  }
  const fallback =
    kind === "invalid_key"
      ? "The API key was rejected."
      : kind === "rate_limit"
        ? "The provider rate-limited this request."
        : `The provider returned HTTP ${response.status}.`;
  return new ProviderRequestError(kind, message || fallback, response.status);
}

export async function providerFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new ProviderRequestError("network", "The request did not reach the provider.");
  }
}
