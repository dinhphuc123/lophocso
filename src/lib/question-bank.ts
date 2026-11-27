import { createHash } from "node:crypto";
import type { Exam, Question, QuestionType } from "./types";
import { inferGradeFromExam, inferMathTopic } from "./matrix-calculator";
import { ensureQuestionsTimers } from "./question-timer";
import { getSupabase, getExams } from "./supabase";

export interface QuestionBankItem {
  id: string;
  contentHash: string;
  grade: "10" | "11" | "12";
  subject: string;
  topic: string;
  type: QuestionType;
  level: "NB" | "TH" | "VD" | "VDC";
  question: Question;
  sourceExamId?: string;
  createdAt: string;
}

declare global {
  var __lhsQuestionBankMap: Map<string, QuestionBankItem> | undefined;
}

function getLocalBankMap(): Map<string, QuestionBankItem> {
  if (!globalThis.__lhsQuestionBankMap) {
    globalThis.__lhsQuestionBankMap = new Map<string, QuestionBankItem>();
  }
  return globalThis.__lhsQuestionBankMap;
}

/** Deterministic SHA-256 content hash ignoring transient IDs and whitespace differences. */
export function computeQuestionHash(q: Question): string {
  const stem = (q.text || "").replace(/\s+/g, " ").trim().toLowerCase();
  let extra = "";
  if (q.type === "multiple_choice") {
    extra = q.options.map((o) => `${o.id}:${o.text.replace(/\s+/g, " ").trim().toLowerCase()}`).join("|");
  } else if (q.type === "true_false") {
    extra = q.subQuestions.map((s) => `${s.id}:${s.text.replace(/\s+/g, " ").trim().toLowerCase()}`).join("|");
  } else if (q.type === "short_answer") {
    extra = (q.correctAnswers || []).join("|").toLowerCase();
  }
  return createHash("sha256").update(`${q.type}::${stem}::${extra}`).digest("hex").slice(0, 32);
}

function normalizeLevel(lvl?: string): "NB" | "TH" | "VD" | "VDC" {
  const upper = String(lvl || "TH").trim().toUpperCase();
  if (upper === "NB" || upper === "TH" || upper === "VD" || upper === "VDC") return upper;
  return "TH";
}

export async function indexExamQuestionsIntoBank(exam: Exam): Promise<QuestionBankItem[]> {
  if (!exam || !Array.isArray(exam.questions) || exam.id.startsWith("__room__")) return [];

  const grade = inferGradeFromExam(exam);
  const timedQuestions = ensureQuestionsTimers(exam.questions);
  const bank = getLocalBankMap();
  const upsertedItems: QuestionBankItem[] = [];

  for (const q of timedQuestions) {
    if (!q.text || !q.text.trim()) continue;
    const contentHash = computeQuestionHash(q);
    const level = normalizeLevel(q.level);
    const topic = inferMathTopic(q, grade);
    const existing = bank.get(contentHash);

    const normalizedQ: Question = {
      ...q,
      level,
      topic,
    };

    const item: QuestionBankItem = {
      id: existing?.id || `qb-${contentHash.slice(0, 16)}`,
      contentHash,
      grade,
      subject: exam.subject || "Toán học",
      topic,
      type: q.type,
      level,
      question: normalizedQ,
      sourceExamId: exam.id,
      createdAt: existing?.createdAt || exam.createdAt || new Date().toISOString(),
    };

    bank.set(contentHash, item);
    upsertedItems.push(item);
  }

  const supabase = getSupabase();
  if (supabase && upsertedItems.length > 0) {
    try {
      const rows = upsertedItems.map((it) => ({
        id: it.id,
        content_hash: it.contentHash,
        grade: it.grade,
        subject: it.subject,
        topic: it.topic,
        type: it.type,
        level: it.level,
        question: it.question,
        source_exam_id: it.sourceExamId || null,
        created_at: it.createdAt,
      }));
      await supabase.from("question_bank").upsert(rows, { onConflict: "content_hash" });
    } catch {
      // Safe fallback to in-memory bank if table not yet created
    }
  }

  return upsertedItems;
}

export interface QuestionBankFilter {
  grade?: string;
  topic?: string;
  type?: string;
  level?: string;
  search?: string;
}

export async function queryQuestionBank(filter: QuestionBankFilter = {}): Promise<QuestionBankItem[]> {
  const bank = getLocalBankMap();

  // Backfill from existing local exams if bank is empty
  if (bank.size === 0) {
    const localExams = getExams();
    for (const ex of localExams) {
      await indexExamQuestionsIntoBank(ex);
    }
  }

  const supabase = getSupabase();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("question_bank")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);

      if (!error && Array.isArray(data)) {
        for (const r of data as Array<Record<string, unknown>>) {
          const hash = String(r.content_hash || "");
          if (!hash) continue;
          bank.set(hash, {
            id: String(r.id),
            contentHash: hash,
            grade: (String(r.grade || "12") as "10" | "11" | "12"),
            subject: String(r.subject || "Toán học"),
            topic: String(r.topic || "Ứng dụng đạo hàm & Khảo sát hàm số"),
            type: (r.type as QuestionType) || "multiple_choice",
            level: normalizeLevel(String(r.level || "TH")),
            question: r.question as Question,
            sourceExamId: r.source_exam_id ? String(r.source_exam_id) : undefined,
            createdAt: String(r.created_at || new Date().toISOString()),
          });
        }
      }
    } catch {
      // ignore
    }
  }

  let items = Array.from(bank.values()).sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );

  if (filter.grade && filter.grade !== "ALL") {
    items = items.filter((i) => i.grade === filter.grade);
  }
  if (filter.topic && filter.topic !== "ALL") {
    items = items.filter((i) => i.topic === filter.topic);
  }
  if (filter.type && filter.type !== "ALL") {
    items = items.filter((i) => i.type === filter.type);
  }
  if (filter.level && filter.level !== "ALL") {
    const targetLevel = filter.level.toUpperCase();
    items = items.filter((i) => i.level === targetLevel);
  }
  if (filter.search && filter.search.trim()) {
    const kw = filter.search.trim().toLowerCase();
    items = items.filter(
      (i) =>
        i.question.text.toLowerCase().includes(kw) ||
        i.topic.toLowerCase().includes(kw)
    );
  }

  return items;
}

export interface BankSampleSpec {
  grade?: string;
  topic?: string;
  multipleChoiceCount?: number;
  trueFalseCount?: number;
  shortAnswerCount?: number;
  levelCounts?: Partial<Record<"NB" | "TH" | "VD" | "VDC", number>>;
}

/** Draws a balanced random subset from Question Bank to build a new exam in 1 click. */
export async function drawExamQuestionsFromBank(spec: BankSampleSpec): Promise<Question[]> {
  const pool = await queryQuestionBank({
    grade: spec.grade,
    topic: spec.topic,
  });

  const shuffle = <T>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const mcNeed = spec.multipleChoiceCount ?? 12;
  const tfNeed = spec.trueFalseCount ?? 4;
  const saNeed = spec.shortAnswerCount ?? 6;

  const mcPicked = shuffle(pool.filter((p) => p.type === "multiple_choice")).slice(0, mcNeed);
  const tfPicked = shuffle(pool.filter((p) => p.type === "true_false")).slice(0, tfNeed);
  const saPicked = shuffle(pool.filter((p) => p.type === "short_answer")).slice(0, saNeed);

  return [...mcPicked, ...tfPicked, ...saPicked].map((it, idx) => ({
    ...JSON.parse(JSON.stringify(it.question)),
    id: `q-${idx + 1}`,
  }));
}

export function clearLocalQuestionBankForTests(): void {
  getLocalBankMap().clear();
}
