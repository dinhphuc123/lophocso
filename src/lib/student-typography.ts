"use client";

import { useCallback, useSyncExternalStore } from "react";

export type StudentFontSize = "normal" | "large" | "xlarge";

const STORAGE_KEY = "lophocso_student_font_size";
const SYNC_EVENT = "lophocso:student-font-size";

const ORDER: StudentFontSize[] = ["normal", "large", "xlarge"];

export interface StudentFontScaleClasses {
  question: string;
  option: string;
  compactOption: string;
  subQuestion: string;
  explanation: string;
  label: string;
}

export const STUDENT_FONT_CLASSES: Record<StudentFontSize, StudentFontScaleClasses> = {
  normal: {
    question: "text-base sm:text-lg leading-relaxed",
    option: "text-[15px] sm:text-base leading-snug",
    compactOption: "text-sm sm:text-base leading-snug",
    subQuestion: "text-[15px] sm:text-base leading-relaxed",
    explanation: "text-sm sm:text-[15px] leading-relaxed",
    label: "A",
  },
  large: {
    question: "text-lg sm:text-xl leading-relaxed",
    option: "text-base sm:text-lg leading-snug",
    compactOption: "text-base sm:text-lg leading-snug",
    subQuestion: "text-base sm:text-lg leading-relaxed",
    explanation: "text-[15px] sm:text-base leading-relaxed",
    label: "A+",
  },
  xlarge: {
    question: "text-xl sm:text-2xl leading-relaxed",
    option: "text-lg sm:text-xl leading-snug",
    compactOption: "text-lg sm:text-xl leading-snug",
    subQuestion: "text-lg sm:text-xl leading-relaxed",
    explanation: "text-base sm:text-lg leading-relaxed",
    label: "A++",
  },
};

function readStoredFontSize(): StudentFontSize {
  if (typeof window === "undefined") return "normal";
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY) as StudentFontSize | null;
    if (saved && ORDER.includes(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return "normal";
}

function writeStoredFontSize(next: StudentFontSize) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
    window.dispatchEvent(new Event(SYNC_EVENT));
  } catch {
    // ignore storage errors
  }
}

function subscribeFontSize(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(SYNC_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(SYNC_EVENT, handler);
  };
}

export function useStudentFontSize() {
  const fontSize = useSyncExternalStore<StudentFontSize>(
    subscribeFontSize,
    readStoredFontSize,
    () => "normal"
  );

  const setFontSize = useCallback((next: StudentFontSize) => {
    writeStoredFontSize(next);
  }, []);

  const decreaseFont = useCallback(() => {
    const idx = ORDER.indexOf(readStoredFontSize());
    writeStoredFontSize(ORDER[Math.max(0, idx - 1)]);
  }, []);

  const increaseFont = useCallback(() => {
    const idx = ORDER.indexOf(readStoredFontSize());
    writeStoredFontSize(ORDER[Math.min(ORDER.length - 1, idx + 1)]);
  }, []);

  const cycleFont = useCallback(() => {
    const idx = ORDER.indexOf(readStoredFontSize());
    writeStoredFontSize(ORDER[(idx + 1) % ORDER.length]);
  }, []);

  return {
    fontSize,
    setFontSize,
    decreaseFont,
    increaseFont,
    cycleFont,
    canDecrease: fontSize !== "normal",
    canIncrease: fontSize !== "xlarge",
    classes: STUDENT_FONT_CLASSES[fontSize],
  };
}

const COMPLEX_LATEX_PATTERN =
  /\\(?:frac|dfrac|tfrac|int|oint|sqrt|sum|prod|lim|begin|left|right|overrightarrow|vec|log|ln|sin|cos|tan|cot|displaystyle|mathbb|infty|cup|cap)/;

/**
 * Determines whether multiple-choice options on mobile should stack into
 * 1 full-width column instead of a 2-column Kahoot grid so formulas and
 * longer text remain crisp and never clip.
 */
export function shouldStackChoices(
  options?: Array<{ id: string; text?: string; imageUrl?: string }> | null
): boolean {
  if (!options || options.length === 0) return false;
  return options.some((opt) => {
    if (opt.imageUrl) return true;
    const raw = (opt.text ?? "").trim();
    if (!raw) return false;
    if (COMPLEX_LATEX_PATTERN.test(raw)) return true;
    const stripped = raw.replace(/\$/g, "").replace(/\s+/g, " ");
    return stripped.length > 20;
  });
}

export const LEVEL_LABELS: Record<string, { label: string; cls: string }> = {
  NB: { label: "Nhận biết", cls: "bg-emerald-500/20 border-emerald-400/50 text-emerald-300" },
  TH: { label: "Thông hiểu", cls: "bg-sky-500/20 border-sky-400/50 text-sky-300" },
  VD: { label: "Vận dụng", cls: "bg-amber-500/20 border-amber-400/50 text-amber-300" },
  VDC: { label: "Vận dụng cao", cls: "bg-rose-500/20 border-rose-400/50 text-rose-300" },
};

export function questionTypeLabel(type?: string): string {
  if (type === "true_false") return "Đúng / Sai 4 ý";
  if (type === "short_answer") return "Trả lời ngắn";
  if (type === "essay") return "Tự luận";
  return "Trắc nghiệm A·B·C·D";
}
