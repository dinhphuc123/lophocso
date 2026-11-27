import { SupabaseClient } from "@supabase/supabase-js";
import {
  Attempt,
  ClassRoom,
  DashboardStats,
  Exam,
  GameLeaderboardEntry,
  ScoreBandSummary,
  StudentSubmission,
} from "../types";

export interface MemoryStoreState {
  exams: Exam[];
  submissions: StudentSubmission[];
  attempts: Attempt[];
  classes: ClassRoom[];
  leaderboards: GameLeaderboardEntry[];
}

declare global {
  var __lophocsoMemStore: MemoryStoreState | undefined;
  var __activeExamAttempts: Map<string, Attempt> | undefined;
}

const DAY_MS = 86_400_000;
const WEEKDAYS = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

export function getMemoryState(): MemoryStoreState {
  if (!globalThis.__lophocsoMemStore) {
    globalThis.__lophocsoMemStore = {
      exams: [],
      submissions: [],
      attempts: [],
      classes: [],
      leaderboards: [],
    };
  }
  if (!globalThis.__lophocsoMemStore.leaderboards) {
    globalThis.__lophocsoMemStore.leaderboards = [];
  }
  return globalThis.__lophocsoMemStore;
}

function getHotAttemptsMap(): Map<string, Attempt> {
  if (!globalThis.__activeExamAttempts) {
    globalThis.__activeExamAttempts = new Map<string, Attempt>();
  }
  return globalThis.__activeExamAttempts;
}

export function normalizeAttemptKey(name: string, cls: string, studentStt?: number): string {
  const normCls = cls.trim().toLowerCase();
  if (typeof studentStt === "number" && studentStt > 0 && normCls) {
    return `stt:${studentStt}|${normCls}`;
  }
  return `${name.trim().toLowerCase().replace(/\s+/g, " ")}|${normCls}`;
}

export function computeScoreBands(subs: Pick<StudentSubmission, "score">[]): ScoreBandSummary {
  let excellentCount = 0;
  let goodCount = 0;
  let passCount = 0;
  let failCount = 0;

  for (const s of subs) {
    const sc = Number(s.score) || 0;
    if (sc >= 8.0) excellentCount++;
    else if (sc >= 6.5) goodCount++;
    else if (sc >= 5.0) passCount++;
    else failCount++;
  }

  const total = subs.length;
  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

  return {
    excellentCount,
    goodCount,
    passCount,
    failCount,
    excellentPercent: pct(excellentCount),
    goodPercent: pct(goodCount),
    passPercent: pct(passCount),
    failPercent: pct(failCount),
  };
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
      grade: data.grade ? String(data.grade) : undefined,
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

export interface AttemptMeta {
  studentStt?: number;
  examCode?: string;
  tabSwitches?: number;
}

export class AttemptTracker {
  constructor(private readonly getClient: () => SupabaseClient | null = () => null) {}

  private mapRowToAttempt(row: Record<string, unknown>): Attempt {
    const stt = typeof row.student_stt === "number" ? row.student_stt : undefined;
    const name = String(row.student_name || "");
    const cls = String(row.class_name || "");
    return {
      examId: String(row.exam_id),
      key: normalizeAttemptKey(name, cls, stt),
      studentStt: stt,
      studentName: name,
      studentClass: cls,
      examCode: row.exam_code ? String(row.exam_code) : undefined,
      startedAt: String(row.started_at || new Date().toISOString()),
      lastActiveAt: row.last_active_at ? String(row.last_active_at) : undefined,
      answeredCount: typeof row.answered_count === "number" ? row.answered_count : 0,
      totalQuestions: typeof row.total_questions === "number" ? row.total_questions : undefined,
      tabSwitches: typeof row.tab_switches === "number" ? row.tab_switches : 0,
      submitted: Boolean(row.submitted),
    };
  }

  private async persistAttemptToSupabase(attempt: Attempt): Promise<void> {
    const supabase = this.getClient();
    if (!supabase) return;
    try {
      await supabase.from("exam_attempts").upsert({
        id: `${attempt.examId}:${attempt.key}`,
        exam_id: attempt.examId,
        class_name: attempt.studentClass,
        student_stt: attempt.studentStt ?? null,
        student_name: attempt.studentName,
        exam_code: attempt.examCode || "101",
        started_at: attempt.startedAt,
        last_active_at: attempt.lastActiveAt || attempt.startedAt,
        answered_count: attempt.answeredCount ?? 0,
        total_questions: attempt.totalQuestions ?? 0,
        tab_switches: attempt.tabSwitches ?? 0,
        submitted: attempt.submitted,
      });
    } catch {
      // graceful fallback if exam_attempts table is not yet created
    }
  }

  start(
    examId: string,
    name: string,
    cls: string,
    meta: AttemptMeta = {}
  ): { attempt: Attempt; resumed: boolean } | { error: "submitted" } {
    const store = getMemoryState();
    const key = normalizeAttemptKey(name, cls, meta.studentStt);
    const fallbackNameKey = normalizeAttemptKey(name, cls);
    const hotKey = `${examId}:${key}`;
    const hot = getHotAttemptsMap();

    // Check existing local submission as well
    const alreadySubmittedInMem = store.submissions.some(
      (s) =>
        s.examId === examId &&
        (normalizeAttemptKey(s.studentName, s.studentClass, s.studentStt) === key ||
          normalizeAttemptKey(s.studentName, s.studentClass) === fallbackNameKey)
    );
    if (alreadySubmittedInMem) return { error: "submitted" };

    const found = store.attempts.find(
      (a) => a.examId === examId && (a.key === key || a.key === fallbackNameKey)
    );
    if (found?.submitted) return { error: "submitted" };
    if (found) {
      found.lastActiveAt = new Date().toISOString();
      if (meta.studentStt) found.studentStt = meta.studentStt;
      if (meta.examCode) found.examCode = meta.examCode;
      if (typeof meta.tabSwitches === "number") {
        found.tabSwitches = Math.max(found.tabSwitches ?? 0, meta.tabSwitches);
      }
      hot.set(hotKey, found);
      return { attempt: found, resumed: true };
    }
    const attempt: Attempt = {
      examId,
      key,
      studentStt: meta.studentStt,
      studentName: name.trim(),
      studentClass: cls.trim(),
      examCode: meta.examCode || "101",
      startedAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      answeredCount: 0,
      tabSwitches: meta.tabSwitches ?? 0,
      submitted: false,
    };
    store.attempts.push(attempt);
    hot.set(hotKey, attempt);
    return { attempt, resumed: false };
  }

  async startWithSupabase(
    examId: string,
    name: string,
    cls: string,
    meta: AttemptMeta = {}
  ): Promise<{ attempt: Attempt; resumed: boolean } | { error: "submitted" }> {
    const key = normalizeAttemptKey(name, cls, meta.studentStt);
    const supabase = this.getClient();

    if (supabase) {
      try {
        // 1. Check existing submission in Supabase (serverless cold-start protection)
        const hasSub = await this.hasSubmittedInSupabase(examId, name, cls, meta.studentStt);
        if (hasSub) return { error: "submitted" };

        // 2. Check existing attempt in Supabase
        const { data } = await supabase
          .from("exam_attempts")
          .select("*")
          .eq("id", `${examId}:${key}`)
          .maybeSingle();

        if (data) {
          const remote = this.mapRowToAttempt(data as Record<string, unknown>);
          if (remote.submitted) return { error: "submitted" };
          remote.lastActiveAt = new Date().toISOString();
          const store = getMemoryState();
          const idx = store.attempts.findIndex((a) => a.examId === examId && a.key === remote.key);
          if (idx >= 0) store.attempts[idx] = remote;
          else store.attempts.push(remote);
          getHotAttemptsMap().set(`${examId}:${remote.key}`, remote);
          await this.persistAttemptToSupabase(remote);
          return { attempt: remote, resumed: true };
        }
      } catch {
        // fallback to memory
      }
    }

    const res = this.start(examId, name, cls, meta);
    if ("attempt" in res) {
      await this.persistAttemptToSupabase(res.attempt);
    }
    return res;
  }

  async hasSubmittedInSupabase(
    examId: string,
    name: string,
    cls: string,
    studentStt?: number
  ): Promise<boolean> {
    const key = normalizeAttemptKey(name, cls, studentStt);
    const nameKey = normalizeAttemptKey(name, cls);
    const localMatch = getMemoryState().submissions.some(
      (s) =>
        s.examId === examId &&
        (normalizeAttemptKey(s.studentName, s.studentClass, s.studentStt) === key ||
          normalizeAttemptKey(s.studentName, s.studentClass) === nameKey)
    );
    if (localMatch) return true;

    const supabase = this.getClient();
    if (!supabase) return false;
    try {
      const { data } = await supabase
        .from("submissions")
        .select("student_name, class_name, student_stt")
        .eq("exam_id", examId);
      if (Array.isArray(data)) {
        return data.some((row: Record<string, unknown>) => {
          const rName = String(row.student_name || "");
          const rCls = String(row.class_name || "");
          const rStt = typeof row.student_stt === "number" ? row.student_stt : undefined;
          return (
            normalizeAttemptKey(rName, rCls, rStt) === key ||
            normalizeAttemptKey(rName, rCls) === nameKey
          );
        });
      }
    } catch {
      // ignore
    }
    return false;
  }

  heartbeat(
    examId: string,
    name: string,
    cls: string,
    answeredCount?: number,
    totalQuestions?: number,
    meta: AttemptMeta = {}
  ): Attempt | undefined {
    const key = normalizeAttemptKey(name, cls, meta.studentStt);
    const fallbackNameKey = normalizeAttemptKey(name, cls);
    const hotKey = `${examId}:${key}`;
    const hot = getHotAttemptsMap();

    const store = getMemoryState();
    let attempt = store.attempts.find(
      (a) => a.examId === examId && (a.key === key || a.key === fallbackNameKey)
    );
    const nowIso = new Date().toISOString();

    if (attempt) {
      attempt.lastActiveAt = nowIso;
      if (typeof answeredCount === "number") attempt.answeredCount = answeredCount;
      if (typeof totalQuestions === "number") attempt.totalQuestions = totalQuestions;
      if (typeof meta.studentStt === "number") attempt.studentStt = meta.studentStt;
      if (typeof meta.tabSwitches === "number") {
        attempt.tabSwitches = Math.max(attempt.tabSwitches ?? 0, meta.tabSwitches);
      }
    } else {
      const prevHot = hot.get(hotKey);
      attempt = {
        examId,
        key,
        studentStt: meta.studentStt ?? prevHot?.studentStt,
        studentName: name.trim(),
        studentClass: cls.trim(),
        examCode: meta.examCode ?? prevHot?.examCode ?? "101",
        startedAt: prevHot?.startedAt ?? nowIso,
        lastActiveAt: nowIso,
        answeredCount: answeredCount ?? prevHot?.answeredCount,
        totalQuestions: totalQuestions ?? prevHot?.totalQuestions,
        tabSwitches: Math.max(prevHot?.tabSwitches ?? 0, meta.tabSwitches ?? 0),
        submitted: false,
      };
      store.attempts.push(attempt);
    }

    hot.set(hotKey, { ...attempt });
    void this.persistAttemptToSupabase(attempt);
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

  findOne(examId: string, name: string, cls: string, studentStt?: number): Attempt | undefined {
    const key = normalizeAttemptKey(name, cls, studentStt);
    const fallbackNameKey = normalizeAttemptKey(name, cls);
    return getMemoryState().attempts.find(
      (a) => a.examId === examId && (a.key === key || a.key === fallbackNameKey)
    );
  }

  async findOneWithSupabase(
    examId: string,
    name: string,
    cls: string,
    studentStt?: number
  ): Promise<Attempt | undefined> {
    const local = this.findOne(examId, name, cls, studentStt);
    if (local) return local;

    const supabase = this.getClient();
    if (!supabase) return undefined;

    const key = normalizeAttemptKey(name, cls, studentStt);
    try {
      const { data } = await supabase
        .from("exam_attempts")
        .select("*")
        .eq("id", `${examId}:${key}`)
        .maybeSingle();
      if (data) {
        const remote = this.mapRowToAttempt(data as Record<string, unknown>);
        getMemoryState().attempts.push(remote);
        return remote;
      }
    } catch {
      // ignore
    }
    return undefined;
  }

  markSubmitted(examId: string, name: string, cls: string, studentStt?: number): void {
    const key = normalizeAttemptKey(name, cls, studentStt);
    const fallbackNameKey = normalizeAttemptKey(name, cls);
    const attempt = getMemoryState().attempts.find(
      (a) => a.examId === examId && (a.key === key || a.key === fallbackNameKey)
    );
    if (attempt) {
      attempt.submitted = true;
      void this.persistAttemptToSupabase(attempt);
    }
    getHotAttemptsMap().delete(`${examId}:${key}`);
    getHotAttemptsMap().delete(`${examId}:${fallbackNameKey}`);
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
    this.attempts.markSubmitted(
      submission.examId,
      submission.studentName,
      submission.studentClass,
      submission.studentStt
    );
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

  compute(
    customExams?: Exam[],
    customSubs?: StudentSubmission[],
    filterClass?: string,
    filterExamId?: string
  ): DashboardStats {
    const store = getMemoryState();
    let exams = (customExams ?? store.exams).filter((e) => !e.id.startsWith("__room__"));
    let subs = customSubs ?? store.submissions;

    if (filterClass && filterClass !== "ALL") {
      const targetCls = filterClass.trim().toLowerCase();
      subs = subs.filter((s) => s.studentClass.trim().toLowerCase() === targetCls);
      exams = exams.filter(
        (e) =>
          !e.targetClass ||
          e.targetClass === "Toàn trường" ||
          e.targetClass.trim().toLowerCase() === targetCls
      );
    }
    if (filterExamId && filterExamId !== "ALL") {
      subs = subs.filter((s) => s.examId === filterExamId);
      exams = exams.filter((e) => e.id === filterExamId);
    }
    const now = Date.now();
    const age = (s: StudentSubmission) => now - Date.parse(s.submittedAt);

    const thisWeek = subs.filter((s) => age(s) < 7 * DAY_MS).length;
    const lastWeek = subs.filter((s) => age(s) >= 7 * DAY_MS && age(s) < 14 * DAY_MS).length;
    const change = lastWeek > 0 ? Math.round(((thisWeek - lastWeek) / lastWeek) * 100) : thisWeek > 0 ? 100 : 0;

    const avg = subs.length > 0 ? Number((subs.reduce((a, s) => a + s.score, 0) / subs.length).toFixed(1)) : 0;
    const scoreBands = computeScoreBands(subs);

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
      const warnTabs = (a.tabSwitches ?? 0) > 0;
      return {
        name: a.studentName,
        class: a.studentClass,
        exam: exam?.title || "Đề thi trực tuyến",
        progress: `Đang làm (${answered})${warnTabs ? ` · ⚠️ ${a.tabSwitches} lần rời tab` : ""}`,
        time: `${elapsedMin} phút trước`,
        tabSwitches: a.tabSwitches ?? 0,
        status: warnTabs ? ("warning" as const) : ("active" as const),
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
        tabSwitches: s.tabSwitches ?? 0,
        status: "submitted" as const,
      };
    });

    return {
      totalSubmissionsCount: subs.length,
      weeklySubmissionsCount: thisWeek,
      weeklyChangePercent: change,
      averageScore: avg,
      highScorePercent: scoreBands.excellentPercent,
      goodScorePercent: scoreBands.goodPercent,
      passScorePercent: scoreBands.passPercent,
      lowScorePercent: scoreBands.failPercent,
      scoreBands,
      activeStudentsNow: active,
      pendingGradingCount: subs.filter((s) => s.details.some((d) => d.needsManualGrade)).length,
      expiringExamsCount: exams.filter((e) => e.status === "open").length,
      draftExamsCount: exams.filter((e) => e.status === "draft").length,
      dailySubmissions: days.map((d) => ({ ...d, height: `${Math.max(4, Math.round((d.count / maxDay) * 100))}%` })),
      difficultQuestions: difficult,
      liveSessions: [...activeAttempts, ...recentSubs].slice(0, 4),
    };
  }

  async computeWithSupabase(filterClass?: string, filterExamId?: string): Promise<DashboardStats> {
    const supabase = this.getClient();
    if (!supabase) return this.compute(undefined, undefined, filterClass, filterExamId);

    try {
      const [examsRes, subsRes] = await Promise.all([
        supabase.from("exams").select("*").order("created_at", { ascending: false }),
        supabase.from("submissions").select("*").order("submitted_at", { ascending: false }).limit(1000),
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
            studentStt: typeof s.student_stt === "number" ? s.student_stt : undefined,
            studentName: String(s.student_name || "Học sinh"),
            studentClass: String(s.class_name || ""),
            examCode: s.exam_code ? String(s.exam_code) : undefined,
            tabSwitches: typeof s.tab_switches === "number" ? s.tab_switches : 0,
            source: (s.source as StudentSubmission["source"]) || "online",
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
        return this.compute(remoteExams, remoteSubs, filterClass, filterExamId);
      }
    } catch (err) {
      console.warn("[DashboardAnalyticsService] Supabase query failed, falling back to local:", err);
    }
    return this.compute(undefined, undefined, filterClass, filterExamId);
  }
}
