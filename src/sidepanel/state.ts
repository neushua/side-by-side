import type { ErrorKind, ProviderId, Settings, TrialState } from "../lib/types";

export interface CardState {
  modelKey: string;
  provider: ProviderId;
  label: string;
  modelId: string;
  inputPerMillion: number;
  outputPerMillion: number;
  status: "waiting" | "streaming" | "done" | "error" | "stopped";
  text: string;
  errorKind?: ErrorKind;
  errorDetail?: string;
  startedAt: number;
  ttftMs?: number;
  totalMs?: number;
  inputTokens?: number;
  outputTokens?: number;
}

export interface PanelState {
  settings: Settings;
  trial: TrialState;
  prompt: string;
  selection: string;
  selectionTruncated: boolean;
  banner: string | null;
  running: boolean;
  cards: CardState[];
  winnerKey: string | null;
  preview: boolean;
  surveyNote: string | null;
  feedbackUrl: string | null;
  feedbackOpen: boolean;
  copiedKey: string | null;
  summaryCopied: boolean;
  activeTabKey: string | null;
  diffOn: boolean;
  focusModelKey: string | null;
  focusAnswer: string | null;
}
