import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { Attempt, ClassRoom, Exam, StudentSubmission, DashboardStats } from "./types";

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (client) return client;

  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Use service_role key if available to bypass Row Level Security on server, otherwise anon key
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    return null;
  }

  try {
    client = createClient(url, key, {
      auth: {
        persistSession: false,
      },
    });
    return client;
  } catch (err) {
    console.warn("Failed to initialize Supabase client:", err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// In-Memory Hot Cache + Supabase Fallback (Replaces legacy local file db.ts)
// ---------------------------------------------------------------------------

interface MemoryStore {
  exams: Exam[];
  submissions: StudentSubmission[];
  attempts: Attempt[];
  classes: ClassRoom[];
}

declare global {
  var __lophocsoMemStore: MemoryStore | undefined;
  var __activeExamAttempts: Map<string, Attempt> | undefined;
}

function getStore(): MemoryStore {
  if (!globalThis.__lophocsoMemStore) {
    globalThis.__lophocsoMemStore = {
      exams: [],
      submissions: [],
      attempts: [],
      classes: [],
    };
  }
  return globalThis.__lophocsoMemStore;
}

const getHotAttempts = (): Map<string, Attempt> => {
  if (!globalThis.__activeExamAttempts) {
    globalThis.__activeExamAttempts = new Map<string, Attempt>();
  }
  return globalThis.__activeExamAttempts;
};

export function getExams(): Exam[] {
  return getStore().exams.filter((e) => !e.id.startsWith("__room__"));
}

export function getExamById(id: string): Exam | undefined {
  if (id.startsWith("__room__")) return undefined;
  return getStore().exams.find((e) => e.id === id);
}

export function saveExam(exam: Exam): Exam {
  if (exam.id.startsWith("__room__")) return exam;
  const store = getStore();
  const index = store.exams.findIndex((e) => e.id === exam.id);
  if (index >= 0) {
    store.exams[index] = exam;
  } else {
    store.exams.unshift(exam);
  }
  return exam;
}

export function deleteExam(id: string): boolean {
  const store = getStore();
  const exists = store.exams.some((e) => e.id === id);
  if (!exists) return false;
  store.exams = store.exams.filter((e) => e.id !== id);
  store.submissions = store.submissions.filter((s) => s.examId !== id);
  store.attempts = store.attempts.filter((a) => a.examId !== id);
  return true;
}

export async function getExamWithFallback(id: string): Promise<Exam | undefined> {
  if (id.startsWith("__room__")) return undefined;
  const local = getExamById(id);
  if (local) return local;

  const supabase = getSupabase();
  if (!supabase) return undefined;

  try {
    const { data, error } = await supabase.from("exams").select("*").eq("id", id).maybeSingle();
    if (!error && data) {
      let targetClass = String(data.target_class || "");
      if (!targetClass && typeof data.description === "string" && data.description.includes("Lớp: ")) {
        targetClass = data.description.split("|")[0].replace("Lớp: ", "").trim();
      }
      if (!targetClass) targetClass = "Toàn trường";

      const exam: Exam = {
        id: String(data.id),
        title: String(data.title),
        subject: String(data.subject || "Toán học"),
        targetClass,
        durationMinutes: Number(data.duration_minutes || data.duration) || 45,
        deadline: data.deadline ? String(data.deadline) : undefined,
        status: (data.status as Exam["status"]) || "open",
        createdAt: String(data.created_at || new Date().toISOString()),
        questions: Array.isArray(data.questions) ? (data.questions as Exam["questions"]) : [],
      };
      saveExam(exam);
      return exam;
    }
  } catch (err) {
    console.warn("getExamWithFallback error:", err);
  }
  return undefined;
}

export function getSubmissions(examId?: string): StudentSubmission[] {
  const subs = getStore().submissions;
  if (!examId) return subs;
  return subs.filter((s) => s.examId === examId);
}

const attemptKey = (name: string, cls: string) =>
  `${name.trim().toLowerCase().replace(/\s+/g, " ")}|${cls.trim().toLowerCase()}`;

export function startAttempt(
  examId: string,
  name: string,
  cls: string
): { attempt: Attempt; resumed: boolean } | { error: "submitted" } {
  const store = getStore();
  const key = attemptKey(name, cls);
  const hotKey = `${examId}:${key}`;
  const hot = getHotAttempts();

  const found = store.attempts.find((a) => a.examId === examId && a.key === key);
  if (found?.submitted) return { error: "submitted" };
  if (found) {
    found.lastActiveAt = new Date().toISOString();
    hot.set(hotKey, found);
    return { attempt: found, resumed: true };
  }
  const attempt: Attempt = {
    examId,
    key,
    studentName: name.trim(),
    studentClass: cls.trim(),
    startedAt: new Date().toISOString(),
    lastActiveAt: new Date().toISOString(),
    answeredCount: 0,
    submitted: false,
  };
  store.attempts.push(attempt);
  hot.set(hotKey, attempt);
  return { attempt, resumed: false };
}

export function recordHeartbeat(
  examId: string,
  name: string,
  cls: string,
  answeredCount?: number,
  totalQuestions?: number
): Attempt | undefined {
  const key = attemptKey(name, cls);
  const hotKey = `${examId}:${key}`;
  const hot = getHotAttempts();

  const store = getStore();
  let attempt = store.attempts.find((a) => a.examId === examId && a.key === key);

  const nowIso = new Date().toISOString();
  if (attempt) {
    attempt.lastActiveAt = nowIso;
    if (typeof answeredCount === "number") attempt.answeredCount = answeredCount;
    if (typeof totalQuestions === "number") attempt.totalQuestions = totalQuestions;
  } else {
    attempt = hot.get(hotKey) || {
      examId,
      key,
      studentName: name.trim(),
      studentClass: cls.trim(),
      startedAt: nowIso,
      lastActiveAt: nowIso,
      answeredCount,
      totalQuestions,
      submitted: false,
    };
  }

  hot.set(hotKey, { ...attempt, lastActiveAt: nowIso, answeredCount, totalQuestions });
  return attempt;
}

export function getActiveAttempts(examId?: string): Attempt[] {
  const { attempts: memAttempts, exams } = getStore();
  const now = Date.now();
  const hot = getHotAttempts();

  const allMap = new Map<string, Attempt>();
  for (const a of memAttempts) {
    allMap.set(`${a.examId}:${a.key}`, a);
  }
  for (const [k, a] of hot.entries()) {
    allMap.set(k, { ...allMap.get(k), ...a });
  }

  return Array.from(allMap.values()).filter((a) => {
    if (a.submitted) return false;
    if (examId && a.examId !== examId) return false;
    const exam = exams.find((e) => e.id === a.examId);
    const limit = ((exam?.durationMinutes ?? 45) + 15) * 60_000;
    const startedMs = Date.parse(a.startedAt);
    const lastActiveMs = a.lastActiveAt ? Date.parse(a.lastActiveAt) : startedMs;
    return now - startedMs < limit && now - lastActiveMs < 5 * 60_000;
  });
}

export function getAttempt(examId: string, name: string, cls: string): Attempt | undefined {
  const key = attemptKey(name, cls);
  return getStore().attempts.find((a) => a.examId === examId && a.key === key);
}

export function saveSubmission(submission: StudentSubmission): StudentSubmission {
  const store = getStore();
  const existingIdx = store.submissions.findIndex((s) => s.id === submission.id);
  if (existingIdx >= 0) {
    store.submissions[existingIdx] = submission;
  } else {
    store.submissions.unshift(submission);
  }
  const key = attemptKey(submission.studentName, submission.studentClass);
  const attempt = store.attempts.find((a) => a.examId === submission.examId && a.key === key);
  if (attempt) attempt.submitted = true;
  getHotAttempts().delete(`${submission.examId}:${key}`);
  return submission;
}

export function updateSubmission(
  id: string,
  fn: (s: StudentSubmission) => StudentSubmission
): StudentSubmission | undefined {
  const store = getStore();
  const i = store.submissions.findIndex((s) => s.id === id);
  if (i < 0) return undefined;
  store.submissions[i] = fn(store.submissions[i]);
  return store.submissions[i];
}

export function getClasses(): ClassRoom[] {
  return getStore().classes;
}

export function saveClass(c: ClassRoom): ClassRoom {
  const store = getStore();
  const i = store.classes.findIndex((x) => x.id === c.id);
  if (i >= 0) store.classes[i] = c;
  else store.classes.push(c);
  return c;
}

export function deleteClass(id: string): boolean {
  const store = getStore();
  const n = store.classes.length;
  store.classes = store.classes.filter((c) => c.id !== id);
  return store.classes.length !== n;
}

const DAY_MS = 86_400_000;
const WEEKDAYS = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

export function getDashboardStats(customExams?: Exam[], customSubs?: StudentSubmission[]): DashboardStats {
  const store = getStore();
  const exams = (customExams ?? store.exams).filter((e) => !e.id.startsWith("__room__"));
  const subs = customSubs ?? store.submissions;
  const now = Date.now();
  const age = (s: StudentSubmission) => now - Date.parse(s.submittedAt);

  const thisWeek = subs.filter((s) => age(s) < 7 * DAY_MS).length;
  const lastWeek = subs.filter((s) => age(s) >= 7 * DAY_MS && age(s) < 14 * DAY_MS).length;
  const change = lastWeek > 0 ? Math.round(((thisWeek - lastWeek) / lastWeek) * 100) : thisWeek > 0 ? 100 : 0;

  const pct = (n: number) => (subs.length > 0 ? Math.round((n / subs.length) * 100) : 0);
  const avg = subs.length > 0 ? Number((subs.reduce((a, s) => a + s.score, 0) / subs.length).toFixed(1)) : 0;

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now - (6 - i) * DAY_MS);
    const count = subs.filter((s) => new Date(s.submittedAt).toDateString() === d.toDateString()).length;
    return { day: WEEKDAYS[d.getDay()], count };
  });
  const maxDay = Math.max(1, ...days.map((d) => d.count));

  const difficult = exams
    .flatMap((exam) => {
      const examSubs = subs.filter((s) => s.examId === exam.id);
      return exam.questions.map((q, i) => {
        const rows = examSubs.map((s) => s.details.find((d) => d.questionId === q.id)).filter((d) => d && !d.needsManualGrade);
        const wrong = rows.filter((d) => d && !d.isCorrect).length;
        return { exam, q, i, total: rows.length, wrong };
      });
    })
    .filter((x) => x.total > 0 && x.wrong > 0)
    .sort((a, b) => b.wrong / b.total - a.wrong / a.total)
    .slice(0, 3)
    .map((x) => ({
      examTitle: x.exam.title,
      questionNo: `Câu ${x.i + 1}`,
      topic: x.q.text.replace(/\$[^$]*\$/g, "…").replace(/\s+/g, " ").slice(0, 70),
      wrongRate: `${Math.round((x.wrong / x.total) * 100)}%`,
      totalAnswers: x.total,
    }));

  const onlineAttempts = getActiveAttempts();
  const active = onlineAttempts.length;

  const activeAttempts = onlineAttempts
    .slice(-5)
    .map((a) => {
      const exam = exams.find((e) => e.id === a.examId);
      const elapsedMin = Math.max(1, Math.floor((now - Date.parse(a.startedAt)) / 60_000));
      const answered =
        typeof a.answeredCount === "number" && a.totalQuestions
          ? `${a.answeredCount}/${a.totalQuestions} câu`
          : `${elapsedMin}p`;
      return {
        name: a.studentName,
        class: a.studentClass,
        exam: exam?.title || "Đề thi trực tuyến",
        progress: `Đang làm (${answered})`,
        time: `${elapsedMin} phút trước`,
        status: "active" as const,
      };
    });

  const recentSubs = subs
    .slice(0, 3)
    .map((s) => {
      const exam = exams.find((e) => e.id === s.examId);
      return {
        name: s.studentName,
        class: s.studentClass,
        exam: exam?.title || "Đề thi trực tuyến",
        progress: `${s.correctCount}/${s.totalQuestions} câu (${s.score}đ)`,
        time: "Vừa nộp bài",
        status: "submitted" as const,
      };
    });

  const liveSessions = [...activeAttempts, ...recentSubs].slice(0, 4);

  return {
    weeklySubmissionsCount: thisWeek,
    weeklyChangePercent: change,
    averageScore: avg,
    highScorePercent: pct(subs.filter((s) => s.score >= 8).length),
    lowScorePercent: pct(subs.filter((s) => s.score < 5).length),
    activeStudentsNow: active,
    pendingGradingCount: subs.filter((s) => s.details.some((d) => d.needsManualGrade)).length,
    expiringExamsCount: exams.filter((e) => e.status === "open").length,
    draftExamsCount: exams.filter((e) => e.status === "draft").length,
    dailySubmissions: days.map((d) => ({ ...d, height: `${Math.max(4, Math.round((d.count / maxDay) * 100))}%` })),
    difficultQuestions: difficult,
    liveSessions,
  };
}
