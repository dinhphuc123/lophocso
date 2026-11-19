import { SupabaseClient } from "@supabase/supabase-js";
import { Attempt, ClassRoom, DashboardStats, Exam, StudentSubmission } from "../types";

export interface MemoryStoreState {
  exams: Exam[];
  submissions: StudentSubmission[];
  attempts: Attempt[];
  classes: ClassRoom[];
}

declare global {
  var __lophocsoMemStore: MemoryStoreState | undefined;
  var __activeExamAttempts: Map<string, Attempt> | undefined;
}

const DAY_MS = 86_400_000;
const WEEKDAYS = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

function getMemoryState(): MemoryStoreState {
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

function getHotAttemptsMap(): Map<string, Attempt> {
  if (!globalThis.__activeExamAttempts) {
    globalThis.__activeExamAttempts = new Map<string, Attempt>();
  }
  return globalThis.__activeExamAttempts;
}

function normalizeAttemptKey(name: string, cls: string): string {
  return `${name.trim().toLowerCase().replace(/\s+/g, " ")}|${cls.trim().toLowerCase()}`;
}

export class ExamRepository {
  constructor(private readonly getClient: () => SupabaseClient | null) {}

  findAllLocal(): Exam[] {
    return getMemoryState().exams.filter((e) => !e.id.startsWith("__room__"));
  }

  findByIdLocal(id: string): Exam | undefined {
    if (id.startsWith("__room__")) return undefined;
    return getMemoryState().exams.find((e) => e.id === id);
  }

  saveLocal(exam: Exam): Exam {
    if (exam.id.startsWith("__room__")) return exam;
    const store = getMemoryState();
    const idx = store.exams.findIndex((e) => e.id === exam.id);
    if (idx >= 0) store.exams[idx] = exam;
    else store.exams.unshift(exam);
    return exam;
  }

  deleteLocal(id: string): boolean {
    const store = getMemoryState();
    const exists = store.exams.some((e) => e.id === id);
    if (!exists) return false;
    store.exams = store.exams.filter((e) => e.id !== id);
    store.submissions = store.submissions.filter((s) => s.examId !== id);
    store.attempts = store.attempts.filter((a) => a.examId !== id);
    return true;
  }

  mapRowToExam(data: Record<string, unknown>): Exam {
    let targetClass = String(data.target_class || "");
    if (!targetClass && typeof data.description === "string" && data.description.includes("Lớp: ")) {
      targetClass = data.description.split("|")[0].replace("Lớp: ", "").trim();
    }
    if (!targetClass) targetClass = "Toàn trường";

    return {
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
  }

  async findByIdWithFallback(id: string): Promise<Exam | undefined> {
    if (id.startsWith("__room__")) return undefined;
    const local = this.findByIdLocal(id);
    if (local) return local;

    const supabase = this.getClient();
    if (!supabase) return undefined;

    try {
      const { data, error } = await supabase.from("exams").select("*").eq("id", id).maybeSingle();
      if (!error && data) {
        const exam = this.mapRowToExam(data as Record<string, unknown>);
        this.saveLocal(exam);
        return exam;
      }
    } catch (err) {
      console.warn("[ExamRepository] findByIdWithFallback error:", err);
    }
    return undefined;
  }
}

export class AttemptTracker {
  start(examId: string, name: string, cls: string): { attempt: Attempt; resumed: boolean } | { error: "submitted" } {
    const store = getMemoryState();
    const key = normalizeAttemptKey(name, cls);
    const hotKey = `${examId}:${key}`;
    const hot = getHotAttemptsMap();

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

  heartbeat(
    examId: string,
    name: string,
    cls: string,
    answeredCount?: number,
    totalQuestions?: number
  ): Attempt | undefined {
    const key = normalizeAttemptKey(name, cls);
    const hotKey = `${examId}:${key}`;
    const hot = getHotAttemptsMap();

    const store = getMemoryState();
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

  findActive(examId?: string): Attempt[] {
    const { attempts: memAttempts, exams } = getMemoryState();
    const now = Date.now();
    const hot = getHotAttemptsMap();

    const allMap = new Map<string, Attempt>();
    for (const a of memAttempts) allMap.set(`${a.examId}:${a.key}`, a);
    for (const [k, a] of hot.entries()) allMap.set(k, { ...allMap.get(k), ...a });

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

  findOne(examId: string, name: string, cls: string): Attempt | undefined {
    const key = normalizeAttemptKey(name, cls);
    return getMemoryState().attempts.find((a) => a.examId === examId && a.key === key);
  }

  markSubmitted(examId: string, name: string, cls: string): void {
    const key = normalizeAttemptKey(name, cls);
    const attempt = getMemoryState().attempts.find((a) => a.examId === examId && a.key === key);
    if (attempt) attempt.submitted = true;
    getHotAttemptsMap().delete(`${examId}:${key}`);
  }
}

export class SubmissionRepository {
  constructor(private readonly attempts: AttemptTracker) {}

  findAllLocal(examId?: string): StudentSubmission[] {
    const subs = getMemoryState().submissions;
    return examId ? subs.filter((s) => s.examId === examId) : subs;
  }

  saveLocal(submission: StudentSubmission): StudentSubmission {
    const store = getMemoryState();
    const idx = store.submissions.findIndex((s) => s.id === submission.id);
    if (idx >= 0) store.submissions[idx] = submission;
    else store.submissions.unshift(submission);
    this.attempts.markSubmitted(submission.examId, submission.studentName, submission.studentClass);
    return submission;
  }

  updateLocal(
    id: string,
    updater: (s: StudentSubmission) => StudentSubmission
  ): StudentSubmission | undefined {
    const store = getMemoryState();
    const idx = store.submissions.findIndex((s) => s.id === id);
    if (idx < 0) return undefined;
    store.submissions[idx] = updater(store.submissions[idx]);
    return store.submissions[idx];
  }
}

export class ClassRepository {
  findAllLocal(): ClassRoom[] {
    return getMemoryState().classes;
  }

  saveLocal(c: ClassRoom): ClassRoom {
    const store = getMemoryState();
    const idx = store.classes.findIndex((x) => x.id === c.id);
    if (idx >= 0) store.classes[idx] = c;
    else store.classes.push(c);
    return c;
  }

  deleteLocal(id: string): boolean {
    const store = getMemoryState();
    const prevLen = store.classes.length;
    store.classes = store.classes.filter((c) => c.id !== id);
    return store.classes.length !== prevLen;
  }
}

export class DashboardAnalyticsService {
  constructor(
    private readonly getClient: () => SupabaseClient | null,
    private readonly examRepo: ExamRepository,
    private readonly attemptTracker: AttemptTracker
  ) {}

  compute(customExams?: Exam[], customSubs?: StudentSubmission[]): DashboardStats {
    const store = getMemoryState();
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
          const rows = examSubs
            .map((s) => s.details.find((d) => d.questionId === q.id))
            .filter((d) => d && !d.needsManualGrade);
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

    const onlineAttempts = this.attemptTracker.findActive();
    const active = onlineAttempts.length;

    const activeAttempts = onlineAttempts.slice(-5).map((a) => {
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

    const recentSubs = subs.slice(0, 3).map((s) => {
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
      liveSessions: [...activeAttempts, ...recentSubs].slice(0, 4),
    };
  }

  async computeWithSupabase(): Promise<DashboardStats> {
    const supabase = this.getClient();
    if (!supabase) return this.compute();

    try {
      const [examsRes, subsRes] = await Promise.all([
        supabase.from("exams").select("*").order("created_at", { ascending: false }),
        supabase.from("submissions").select("*").order("submitted_at", { ascending: false }).limit(500),
      ]);

      const remoteExams: Exam[] = Array.isArray(examsRes.data)
        ? examsRes.data
            .filter((r: Record<string, unknown>) => !String(r.id || "").startsWith("__room__"))
            .map((r: Record<string, unknown>) => this.examRepo.mapRowToExam(r))
        : [];

      const remoteSubs: StudentSubmission[] = Array.isArray(subsRes.data)
        ? subsRes.data.map((s: Record<string, unknown>) => ({
            id: String(s.id),
            examId: String(s.exam_id),
            studentName: String(s.student_name || "Học sinh"),
            studentClass: String(s.class_name || ""),
            score: Number(s.score) || 0,
            totalScore: Number(s.total_score) || 10,
            correctCount: Array.isArray(s.details)
              ? (s.details as Array<{ isCorrect?: boolean }>).filter((d) => d.isCorrect).length
              : 0,
            totalQuestions: Array.isArray(s.details) ? s.details.length : 0,
            answers: (s.answers as Record<string, unknown>) || {},
            details: Array.isArray(s.details) ? (s.details as StudentSubmission["details"]) : [],
            startedAt: String(s.started_at || s.submitted_at || new Date().toISOString()),
            submittedAt: String(s.submitted_at || new Date().toISOString()),
          }))
        : [];

      if (remoteExams.length > 0 || remoteSubs.length > 0) {
        return this.compute(remoteExams, remoteSubs);
      }
    } catch (err) {
      console.warn("[DashboardAnalyticsService] Supabase query failed, falling back to local:", err);
    }
    return this.compute();
  }
}
