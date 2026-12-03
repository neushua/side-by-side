import { PROVIDER_LABELS, type ErrorKind, type ProviderId } from "./types";

export function describeError(
  provider: ProviderId,
  kind: ErrorKind,
  detail: string,
): { title: string; detail: string } {
  const name = PROVIDER_LABELS[provider];
  switch (kind) {
    case "missing_key":
      return {
        title: `No ${name} API key`,
        detail: "Add your key in Settings. It stays in this browser.",
      };
    case "invalid_key":
      return {
        title: `${name} rejected the key`,
        detail: detail || "Check the key in Settings.",
      };
    case "rate_limit":
      return {
        title: `${name} rate limit`,
        detail: detail || "Wait a moment, then run the comparison again.",
      };
    case "network":
      return {
        title: `Could not reach ${name}`,
        detail: "The request failed before the provider answered. Check your connection.",
      };
    default:
      return {
        title: `${name} returned an error`,
        detail: detail || "The request was rejected.",
      };
  }
}
