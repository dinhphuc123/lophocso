import type { Question, QuestionType } from "./types";

export const MIN_QUESTION_TIME_SEC = 10;
export const MAX_QUESTION_TIME_SEC = 600;

/**
 * Computes the smart default countdown duration (seconds) for a THPT Math question:
 * - True/False (`true_false`) or Essay (`essay`): 120s (4 sub-statements a,b,c,d require reading & checking)
 * - `[NB]` Nhận biết: 30s
 * - `[TH]` Thông hiểu: 60s
 * - `[VD]` Vận dụng: 90s
 * - `[VDC]` Vận dụng cao: 120s
 */
export function inferQuestionTimeSec(opts: {
  type?: QuestionType;
  level?: string;
  explicitSec?: number;
}): number {
  if (typeof opts.explicitSec === "number" && Number.isFinite(opts.explicitSec)) {
    if (opts.explicitSec === 0) return 0; // 0 = ∞ untimed
    return clampQuestionTimeSec(opts.explicitSec);
  }

  if (opts.type === "true_false" || opts.type === "essay") {
    return 120;
  }

  const normalizedLevel = String(opts.level || "NB").trim().toUpperCase();
  if (normalizedLevel === "VDC") return 120;
  if (normalizedLevel === "VD") return 90;
  if (normalizedLevel === "TH") return 60;
  return 30;
}

export function clampQuestionTimeSec(sec: number): number {
  if (!Number.isFinite(sec) || sec < 0) return 30;
  if (sec === 0) return 0;
  return Math.max(MIN_QUESTION_TIME_SEC, Math.min(MAX_QUESTION_TIME_SEC, Math.round(sec)));
}

/**
 * Extracts an inline timer tag like `[90s]`, `[45 giây]`, `[2p]`, or `[0s]` from a question block.
 */
export function extractInlineTimerTag(block: string): {
  cleanedBlock: string;
  timeLimitSec?: number;
} {
  const rx = /\[(?:<u>)?\s*(\d{1,3})\s*(s|sec|giây|giay|p|phút|phut)\s*(?:<\/u>)?\]/i;
  const m = block.match(rx);
  if (!m) return { cleanedBlock: block };

  const val = parseInt(m[1], 10);
  const unit = m[2].toLowerCase();
  const rawSeconds = unit.startsWith("p") ? val * 60 : val;
  const timeLimitSec = rawSeconds === 0 ? 0 : clampQuestionTimeSec(rawSeconds);
  const cleanedBlock = block.replace(rx, "").replace(/[ \t]{2,}/g, " ").trim();

  return { cleanedBlock, timeLimitSec };
}

/** Ensures every question in an array has a valid `timeLimitSec`. */
export function ensureQuestionsTimers<T extends Question>(questions: T[]): T[] {
  return questions.map((q) => ({
    ...q,
    timeLimitSec:
      typeof q.timeLimitSec === "number"
        ? q.timeLimitSec === 0
          ? 0
          : clampQuestionTimeSec(q.timeLimitSec)
        : inferQuestionTimeSec({ type: q.type, level: q.level }),
  }));
}

export function applyBulkQuestionTimer<T extends Question>(
  questions: T[],
  mode: "smart_level" | number
): T[] {
  return questions.map((q) => ({
    ...q,
    timeLimitSec:
      mode === "smart_level"
        ? inferQuestionTimeSec({ type: q.type, level: q.level })
        : mode === 0
        ? 0
        : clampQuestionTimeSec(mode),
  }));
}
