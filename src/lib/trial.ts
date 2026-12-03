import { freshTrial } from "./defaults";
import type { SurveyAnswer, TrialRun, TrialState } from "./types";

export const SURVEY_THRESHOLD = 3;
const MAX_RUNS = 30;

export function normalizeTrial(value: unknown): TrialState {
  const base = freshTrial();
  if (!value || typeof value !== "object") return base;
  const raw = value as Partial<TrialState>;
  const status = raw.surveyStatus;
  const surveyStatus = status === "dismissed" || status === "answered" || status === "pending" ? status : "pending";
  const answer = raw.surveyAnswer;
  const surveyAnswer = answer === "yes" || answer === "maybe" || answer === "no" ? answer : undefined;
  return {
    comparisonsRun: typeof raw.comparisonsRun === "number" && raw.comparisonsRun >= 0 ? Math.floor(raw.comparisonsRun) : 0,
    winnersPicked: typeof raw.winnersPicked === "number" && raw.winnersPicked >= 0 ? Math.floor(raw.winnersPicked) : 0,
    surveyStatus,
    surveyAnswer: surveyStatus === "answered" ? surveyAnswer : undefined,
    runs: Array.isArray(raw.runs) ? raw.runs.filter(isRun).slice(0, MAX_RUNS) : [],
  };
}

function isRun(value: unknown): value is TrialRun {
  if (!value || typeof value !== "object") return false;
  const run = value as TrialRun;
  return typeof run.id === "string" && typeof run.at === "number" && Array.isArray(run.models);
}

export function shouldShowSurvey(trial: TrialState): boolean {
  return trial.comparisonsRun >= SURVEY_THRESHOLD && trial.surveyStatus === "pending";
}

export function applyFinishedRun(trial: TrialState, run: TrialRun): TrialState {
  const picked = run.models.some((model) => model.winner);
  return {
    ...trial,
    comparisonsRun: trial.comparisonsRun + 1,
    winnersPicked: trial.winnersPicked + (picked ? 1 : 0),
    runs: [run, ...trial.runs].slice(0, MAX_RUNS),
  };
}

export function applyWinner(
  trial: TrialState,
  runId: string,
  modelKey: string,
): { trial: TrialState; countedNew: boolean } {
  let countedNew = false;
  let found = false;
  const runs = trial.runs.map((run) => {
    if (run.id !== runId) return run;
    found = true;
    const had = run.models.some((model) => model.winner);
    if (!had) countedNew = true;
    return {
      ...run,
      models: run.models.map((model) => ({ ...model, winner: model.modelKey === modelKey })),
    };
  });
  if (!found) return { trial, countedNew: false };
  return {
    countedNew,
    trial: {
      ...trial,
      winnersPicked: trial.winnersPicked + (countedNew ? 1 : 0),
      runs,
    },
  };
}

export function answerSurvey(trial: TrialState, answer: SurveyAnswer): TrialState {
  return { ...trial, surveyStatus: "answered", surveyAnswer: answer };
}

export function dismissSurvey(trial: TrialState): TrialState {
  return { ...trial, surveyStatus: "dismissed", surveyAnswer: undefined };
}
