"use client";

import { useState, useEffect, use } from "react";
import Link from "next/link";
import { Clock, CheckCircle2, AlertCircle, ArrowRight, User, Award, Check, X, RotateCcw, Wifi, WifiOff, ShieldAlert, KeyRound } from "lucide-react";
import { Exam, StudentSubmission } from "@/lib/types";
import {
  PublicClassRoster,
  formatSttSbd,
  loadStudentSession,
  saveStudentSession,
  clearStudentSession,
} from "@/lib/roster";
import { MathText } from "@/components/MathText";
import { OptionFigure, QuestionFigures } from "@/components/QuestionFigures";
import { playSfx, launchConfetti } from "@/lib/effects";
import { useStudentFontSize } from "@/lib/student-typography";

export default function StudentExamPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const examId = resolvedParams.id;
  const { classes: fontCls, cycleFont } = useStudentFontSize();

  const [exam, setExam] = useState<Exam | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Student identification
  const [hasStarted, setHasStarted] = useState(false);
  const [studentName, setStudentName] = useState("");
  const [studentClass, setStudentClass] = useState("12A1");
  const [studentStt, setStudentStt] = useState<number | undefined>(undefined);
  const [studentPin, setStudentPin] = useState("");
  const [rosterClasses, setRosterClasses] = useState<PublicClassRoster[]>([]);
  const [requiresPin, setRequiresPin] = useState(false);
  const [hasSavedSession, setHasSavedSession] = useState(false);

  // Answers & Timer
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [startedAt, setStartedAt] = useState<string>("");
  const [examCode, setExamCode] = useState<string>("101");

  // Submission & Result
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<StudentSubmission | null>(null);

  // Network & Focus Anti-Cheat Tracking
  const [isOnline, setIsOnline] = useState(true);
  const [tabSwitchCount, setTabSwitchCount] = useState(0);

  useEffect(() => {
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (!hasStarted || result) return;
    const onVisChange = () => {
      if (document.hidden) {
        setTabSwitchCount((c) => c + 1);
      }
    };
    document.addEventListener("visibilitychange", onVisChange);
    return () => document.removeEventListener("visibilitychange", onVisChange);
  }, [hasStarted, result]);

  useEffect(() => {
    const searchParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const classFromQuery = searchParams?.get("class");
    if (classFromQuery) {
      setStudentClass(classFromQuery);
    }

    // Check localStorage for auto-saved draft in case student refreshed (F5) or lost network
    let draft: {
      studentStt?: number;
      studentName?: string;
      studentClass?: string;
      code?: string;
      answers?: Record<string, unknown>;
      startedAt?: string;
      hasStarted?: boolean;
      tabSwitches?: number;
    } | null = null;
    try {
      const raw = localStorage.getItem(`lhs_exam_draft_${examId}`);
      if (raw) draft = JSON.parse(raw);
    } catch {
      // ignore storage errors
    }

    const savedSession = loadStudentSession();
    if (savedSession) {
      setStudentClass(savedSession.className);
      setStudentStt(savedSession.stt);
      setStudentName(savedSession.name);
      setStudentPin(savedSession.pin);
      setHasSavedSession(true);
    }

    const codes = ["101", "102", "103", "104"];
    const codeFromQuery = searchParams?.get("code");
    const chosenCode = codeFromQuery || draft?.code || codes[Math.floor(Math.random() * codes.length)];
    setExamCode(chosenCode);

    Promise.all([
      fetch(`/api/exams/${examId}?code=${encodeURIComponent(chosenCode)}`).then((r) => r.json()),
      fetch(`/api/exams/${examId}/roster`)
        .then((r) => r.json())
        .catch(() => ({ success: false })),
    ])
      .then(([data, rosterData]) => {
        if (rosterData?.success && Array.isArray(rosterData.classes)) {
          setRosterClasses(rosterData.classes);
          setRequiresPin(Boolean(rosterData.requiresPin));
          if (rosterData.classes.length > 0) {
            const preferredClass =
              rosterData.classes.find(
                (c: PublicClassRoster) =>
                  c.name.toLowerCase() ===
                  (classFromQuery || savedSession?.className || data?.exam?.targetClass || "").toLowerCase()
              ) || rosterData.classes[0];
            setStudentClass(preferredClass.name);
            const matchedStudent =
              preferredClass.students.find(
                (s: PublicClassRoster["students"][number]) => s.stt === savedSession?.stt
              ) || preferredClass.students[0];
            if (matchedStudent && (!savedSession || savedSession.className.toLowerCase() !== preferredClass.name.toLowerCase())) {
              setStudentStt(matchedStudent.stt);
              setStudentName(matchedStudent.name);
              setStudentPin("");
              setHasSavedSession(false);
            } else if (matchedStudent) {
              setStudentStt(matchedStudent.stt);
              setStudentName(matchedStudent.name);
            }
          }
        }

        if (!data.success) {
          setError(data.error || "Không tìm thấy đề thi");
        } else {
          setExam(data.exam);
          const totalSecs = data.exam.durationMinutes * 60;
          if (draft?.hasStarted && draft?.startedAt) {
            const elapsed = Math.floor((Date.now() - new Date(draft.startedAt).getTime()) / 1000);
            const remain = Math.max(0, totalSecs - elapsed);
            if (remain > 0) {
              if (typeof draft.studentStt === "number") setStudentStt(draft.studentStt);
              if (draft.studentName) setStudentName(draft.studentName);
              if (draft.studentClass) setStudentClass(draft.studentClass);
              if (draft.answers) setAnswers(draft.answers);
              if (typeof draft.tabSwitches === "number") setTabSwitchCount(draft.tabSwitches);
              setStartedAt(draft.startedAt);
              setTimeLeft(remain);
              setHasStarted(true);
              return;
            }
          }
          setTimeLeft(totalSecs);
          if (
            !classFromQuery &&
            !savedSession &&
            (!rosterData?.classes || rosterData.classes.length === 0) &&
            data.exam?.targetClass &&
            data.exam.targetClass !== "Toàn trường"
          ) {
            setStudentClass(data.exam.targetClass);
          }
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [examId]);

  // Auto-save exam progress to localStorage whenever student selects an answer
  useEffect(() => {
    if (!hasStarted || result) return;
    try {
      localStorage.setItem(
        `lhs_exam_draft_${examId}`,
        JSON.stringify({
          studentStt,
          studentName,
          studentClass,
          code: exam?.code || examCode,
          answers,
          startedAt,
          tabSwitches: tabSwitchCount,
          hasStarted: true,
        })
      );
    } catch {
      // ignore quota errors
    }
  }, [hasStarted, result, examId, studentStt, studentName, studentClass, exam?.code, examCode, answers, startedAt, tabSwitchCount]);

  // Countdown timer
  useEffect(() => {
    if (!hasStarted || result || timeLeft <= 0) return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          handleSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasStarted, result, timeLeft]);

  // Periodic heartbeat to report live online status and answering progress
  useEffect(() => {
    if (!hasStarted || result) return;

    const sendHeartbeat = () => {
      fetch(`/api/exams/${examId}/heartbeat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentStt,
          studentName,
          studentClass,
          examCode: exam?.code || examCode,
          tabSwitches: tabSwitchCount,
          answeredCount: Object.keys(answers).length,
          totalQuestions: exam?.questions?.length || 0,
        }),
      }).catch(() => {});
    };

    sendHeartbeat();
    const interval = setInterval(sendHeartbeat, 15_000);
    return () => clearInterval(interval);
  }, [hasStarted, result, examId, studentStt, studentName, studentClass, exam?.code, examCode, tabSwitchCount, answers, exam?.questions?.length]);

  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentName.trim()) return;
    if (requiresPin && !/^\d{4}$/.test(studentPin.trim())) {
      alert("Vui lòng nhập đúng mã PIN 4 chữ số của em!");
      return;
    }
    try {
      const res = await fetch(`/api/exams/${examId}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentStt,
          studentPin: studentPin.trim(),
          studentName,
          studentClass,
          examCode: exam?.code || examCode,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        alert(data.error || "Không thể bắt đầu làm bài");
        return;
      }
      if (typeof data.studentStt === "number") setStudentStt(data.studentStt);
      if (data.studentName) setStudentName(data.studentName);
      if (data.studentClass) setStudentClass(data.studentClass);
      if (requiresPin && (data.studentStt || studentStt)) {
        const prev = loadStudentSession();
        saveStudentSession({
          className: data.studentClass || studentClass,
          stt: data.studentStt || studentStt || 1,
          name: data.studentName || studentName,
          pin: studentPin.trim(),
          avatar: prev?.avatar || "🦊",
          savedAt: new Date().toISOString(),
        });
      }
      setStartedAt(data.startedAt);
      const serverMs = typeof data.serverNow === "number" ? data.serverNow : Date.parse(data.serverNow) || Date.now();
      const startMs = Date.parse(data.startedAt) || serverMs;
      const elapsed = Math.max(0, Math.floor((serverMs - startMs) / 1000));
      const totalDurationSec = Number(data.durationSeconds) || (exam?.durationMinutes || 45) * 60;
      const remain = Math.max(0, totalDurationSec - elapsed);
      setTimeLeft(remain);
      setHasStarted(true);
    } catch {
      alert("Lỗi kết nối máy chủ khi bắt đầu bài thi");
    }
  };

  const handleSelectMC = (qId: string, optId: string) => {
    setAnswers((prev) => ({ ...prev, [qId]: optId }));
  };

  const handleSelectTF = (qId: string, subId: string, value: boolean) => {
    setAnswers((prev) => {
      const current = (prev[qId] as Record<string, boolean> | undefined) || {};
      return {
        ...prev,
        [qId]: { ...current, [subId]: value },
      };
    });
  };

  const handleShortAnswer = (qId: string, val: string) => {
    setAnswers((prev) => ({ ...prev, [qId]: val }));
  };

  const handleSubmit = async () => {
    if (!exam || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/exams/${examId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentStt,
          studentName,
          studentClass,
          tabSwitches: tabSwitchCount,
          answers,
          startedAt,
          code: exam.code || examCode,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      try {
        localStorage.removeItem(`lhs_exam_draft_${examId}`);
      } catch {
        // ignore
      }
      setResult(data.submission);
      if (data.submission.score >= 8.0) {
        playSfx("victory");
        launchConfetti(4000);
      } else if (data.submission.score >= 5.0) {
        playSfx("correct");
      } else {
        playSfx("wrong");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert("Lỗi khi nộp bài: " + msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="text-xs font-semibold text-muted-foreground animate-pulse">
          Đang tải đề thi...
        </div>
      </div>
    );
  }

  if (error || !exam) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="p-6 rounded-2xl bg-card border border-border max-w-md w-full text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h2 className="text-base font-bold text-foreground">Không thể mở đề thi</h2>
          <p className="text-xs text-muted-foreground">{error || "Đề thi không tồn tại"}</p>
          <Link href="/teacher/dashboard" className="inline-block mt-3 px-4 py-2 bg-blue-600 text-white rounded-lg text-xs font-semibold">
            Về trang chủ
          </Link>
        </div>
      </div>
    );
  }

  // 1. Initial Screen: Enter student name
  if (!hasStarted) {
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center p-4">
        <div className="bg-card border border-border rounded-2xl p-6 sm:p-8 max-w-md w-full shadow-sm space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-xl mx-auto shadow-sm shadow-blue-500/20">
              ĐS
            </div>
            <h1 className="text-lg font-bold text-foreground leading-snug">{exam.title}</h1>
            <div className="flex items-center justify-center gap-3 text-xs text-muted-foreground">
              <span>Môn: {exam.subject}</span>
              <span>•</span>
              <span>{exam.questions.length} câu</span>
              <span>•</span>
              <span>{exam.durationMinutes} phút</span>
            </div>
          </div>

          <form onSubmit={handleStartExam} className="space-y-4">
            {requiresPin && rosterClasses.length > 0 ? (
              <>
                {hasSavedSession && studentStt ? (
                  <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/40 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs">
                        <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          Đã nhận diện thiết bị học sinh:
                        </div>
                        <div className="font-bold text-sm text-foreground mt-0.5">
                          #{formatSttSbd(studentStt)} • {studentName} ({studentClass})
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          clearStudentSession();
                          setHasSavedSession(false);
                          setStudentPin("");
                        }}
                        className="px-2.5 py-1 rounded-lg bg-background border border-border text-[11px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        Đổi học sinh
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground">Lớp học *</label>
                      <select
                        value={studentClass}
                        onChange={(e) => {
                          const nextCls = e.target.value;
                          setStudentClass(nextCls);
                          const found = rosterClasses.find((c) => c.name === nextCls);
                          if (found && found.students.length > 0) {
                            setStudentStt(found.students[0].stt);
                            setStudentName(found.students[0].name);
                          }
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        {rosterClasses.map((c) => (
                          <option key={c.id} value={c.name}>
                            Lớp {c.name} ({c.students.length} HS)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-blue-600" />
                        Chọn Số thứ tự & Họ tên học sinh *
                      </label>
                      <select
                        value={studentStt ?? ""}
                        onChange={(e) => {
                          const nextStt = Number(e.target.value);
                          setStudentStt(nextStt);
                          const activeCls = rosterClasses.find((c) => c.name === studentClass) || rosterClasses[0];
                          const st = activeCls?.students.find((s) => s.stt === nextStt);
                          if (st) setStudentName(st.name);
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        {(rosterClasses.find((c) => c.name === studentClass)?.students || []).map((st) => (
                          <option key={st.stt} value={st.stt}>
                            #{st.sbd} — {st.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                        Mã PIN 4 chữ số *
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        value={studentPin}
                        onChange={(e) => setStudentPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                        placeholder="Nhập mã PIN 4 số do GV cấp..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </>
                )}
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-blue-600" />
                    Họ và tên học sinh *
                  </label>
                  <input
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Nhập họ và tên của em..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Lớp học</label>
                  <input
                    type="text"
                    value={studentClass}
                    onChange={(e) => setStudentClass(e.target.value)}
                    placeholder="VD: 12A1"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </>
            )}

            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 text-xs space-y-1">
              <div className="font-semibold">Lưu ý khi làm bài:</div>
              <ul className="list-disc list-inside text-[11px] text-blue-700 dark:text-blue-300 space-y-0.5">
                <li>Thời gian bắt đầu đếm ngược ngay khi bấm &quot;Bắt đầu&quot;.</li>
                <li>Hệ thống tự động chấm điểm ngay sau khi nộp bài.</li>
              </ul>
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <span>Bắt đầu làm bài</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    );
  }

  // 2. Result Screen after submission
  if (result) {
    const isHigh = result.score >= 8.0;
    const isMedium = result.score >= 5.0 && result.score < 8.0;

    return (
      <div className="min-h-screen bg-muted/20 py-8 px-4 sm:px-6 max-w-4xl mx-auto space-y-6">
        {/* Score banner */}
        <div className="rounded-2xl border border-border bg-card p-6 sm:p-8 text-center space-y-4 shadow-xs">
          <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-950/80 text-blue-600 flex items-center justify-center mx-auto shadow-xs">
            <Award className="w-8 h-8" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-foreground">Kết quả làm bài của {result.studentName}</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Lớp {result.studentClass} · {exam.title}</p>
          </div>

          <div className="flex items-baseline justify-center gap-1 my-2">
            <span className="text-5xl font-black text-blue-600 tracking-tight">
              {result.score}
            </span>
            <span className="text-xl font-bold text-muted-foreground">/ 10</span>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-muted text-foreground">
            <span>
              {isHigh ? "🎉 Xếp loại Giỏi" : isMedium ? "👍 Xếp loại Khá" : "⚠️ Cần cố gắng thêm"}
            </span>
            <span>•</span>
            <span>Đúng {result.correctCount}/{result.totalQuestions} câu</span>
          </div>
        </div>

        {/* Detailed Solutions */}
        <div className="space-y-4">
          <h3 className="text-base font-bold text-foreground flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Lời giải chi tiết từng câu
          </h3>

          <div className="space-y-4">
            {result.details.map((item, idx) => {
              const q = exam.questions.find((x) => x.id === item.questionId);
              if (!q) return null;

              return (
                <div
                  key={item.questionId}
                  className={`p-5 rounded-2xl border bg-card text-xs space-y-3 ${
                    item.isCorrect ? "border-emerald-200 dark:border-emerald-900/50" : "border-rose-200 dark:border-rose-900/50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-foreground text-sm">Câu {idx + 1}</span>
                    <span className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] ${
                      item.needsManualGrade
                        ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                        : item.isCorrect 
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                    }`}>
                      {item.needsManualGrade ? "CHỜ THẦY/CÔ CHẤM TỰ LUẬN" : item.isCorrect ? "ĐÚNG" : "CHƯA ĐÚNG"} (+{item.earnedPoints}đ)
                    </span>
                  </div>

                  <div className="text-foreground text-sm font-medium whitespace-pre-wrap">
                    <MathText content={q.text} />
                  </div>

                  <QuestionFigures
                    imageUrl={q.imageUrl}
                    imageUrls={q.imageUrls}
                    questionNumber={idx + 1}
                  />

                  {/* Multiple Choice details */}
                  {q.type === "multiple_choice" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {q.options.map((opt) => {
                        const isUserChoice = item.userAnswer === opt.id;
                        const isCorrectOpt = q.correctAnswer === opt.id;

                        let style = "border-border bg-background";
                        if (isCorrectOpt) style = "border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 font-semibold";
                        else if (isUserChoice && !isCorrectOpt) style = "border-rose-500 bg-rose-50/60 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200";

                        return (
                          <div key={opt.id} className={`p-2.5 rounded-xl border flex items-center justify-between text-xs ${style}`}>
                            <span><strong>{opt.id}.</strong> <MathText content={opt.text} /></span>
                            {isCorrectOpt && <Check className="w-4 h-4 text-emerald-600" />}
                            {isUserChoice && !isCorrectOpt && <X className="w-4 h-4 text-rose-600" />}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* True/False details */}
                  {q.type === "true_false" && (
                    <div className="space-y-1.5 pt-1">
                      {q.subQuestions.map((sub) => {
                        const userVal = item.userAnswer ? (item.userAnswer as Record<string, boolean>)[sub.id] : undefined;
                        const isSubMatch = userVal === sub.isCorrect;
                        return (
                          <div key={sub.id} className="p-2.5 rounded-xl bg-muted/40 border border-border flex items-center justify-between text-xs">
                            <span className="max-w-md"><strong>{sub.id})</strong> <MathText content={sub.text} /></span>
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] text-muted-foreground">
                                Em chọn: <strong>{userVal === true ? "Đúng" : userVal === false ? "Sai" : "Chưa chọn"}</strong>
                              </span>
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                isSubMatch ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                              }`}>
                                Đáp án: {sub.isCorrect ? "Đúng" : "Sai"}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {item.explanation && (
                    <div className="p-3 rounded-xl bg-blue-50/60 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 text-xs">
                      <span className="font-bold">💡 Lời giải chi tiết:</span> <MathText content={item.explanation} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="text-center pt-4">
          <Link
            href="/teacher/dashboard"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Về Dashboard</span>
          </Link>
        </div>
      </div>
    );
  }

  // 3. Real Exam Taking Screen
  const answeredCount = Object.keys(answers).length;

  return (
    <div className="min-h-screen bg-muted/20 pb-20">
      {/* Sticky Exam Header */}
      <header className="sticky top-0 z-30 bg-background/95 backdrop-blur-md border-b border-border h-16 px-4 sm:px-8 flex items-center justify-between">
        <div>
          <h2 className="font-bold text-sm sm:text-base text-foreground truncate max-w-xs sm:max-w-md flex items-center gap-1.5">
            <span>{exam.title}</span>
            {exam.code && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-muted text-muted-foreground border border-border">
                Mã {exam.code}
              </span>
            )}
          </h2>
          <div className="text-xs text-muted-foreground">
            Học sinh: <strong className="text-foreground">{studentName}</strong> ({studentClass})
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <span
            title={isOnline ? "Kết nối mạng ổn định" : "Mất kết nối mạng — bài làm vẫn tự động lưu vào máy"}
            className={`hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border ${
              isOnline
                ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900"
                : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-900 animate-pulse"
            }`}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span>{isOnline ? "Trực tuyến" : "Ngoại tuyến"}</span>
          </span>

          <button
            type="button"
            onClick={cycleFont}
            className="px-2.5 py-1.5 rounded-xl bg-muted hover:bg-muted/80 text-foreground text-xs font-extrabold border border-border cursor-pointer shrink-0"
            title="Đổi cỡ chữ hiển thị (A / A+ / A++)"
            aria-label="Đổi cỡ chữ"
          >
            {fontCls.label}
          </button>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 font-mono text-sm font-bold border border-blue-200 dark:border-blue-900">
            <Clock className="w-4 h-4" />
            <span>{formatTime(timeLeft)}</span>
          </div>

          <button
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? "Đang nộp..." : "Nộp bài"}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-5">
        {!isOnline && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 text-xs font-semibold flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>Mất kết nối Internet! Em cứ tiếp tục làm bài bình thường — mọi đáp án đều được lưu nháp an toàn trên thiết bị và có thể nộp ngay khi có mạng lại.</span>
          </div>
        )}

        {tabSwitchCount > 0 && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200 text-xs font-semibold flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-amber-600" />
              <span>Cảnh báo giám sát phòng thi: Hệ thống ghi nhận em đã rời khỏi màn hình bài thi <strong>{tabSwitchCount} lần</strong>.</span>
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground pb-2 border-b border-border">
          <span>Tiến độ: <strong className="text-foreground">{answeredCount}/{exam.questions.length}</strong> câu • Mã đề: <strong className="text-foreground">{exam.code || examCode}</strong></span>
          <span className="text-emerald-600 dark:text-emerald-400 font-medium">✓ Đã lưu nháp tự động (an toàn khi tải lại trang)</span>
        </div>

        {/* Quick Question Palette (1..N) */}
        <div className="p-3.5 rounded-2xl bg-card border border-border shadow-2xs space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
            <span>Bảng câu hỏi nhanh (chạm để chuyển tới câu):</span>
            <span className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-blue-600 inline-block" /> Đã làm</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-muted border border-border inline-block" /> Chưa làm</span>
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {exam.questions.map((q, idx) => {
              const val = answers[q.id];
              const isDone =
                val !== undefined &&
                val !== "" &&
                (typeof val !== "object" || Object.keys(val as Record<string, unknown>).length > 0);
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => document.getElementById(`q-${q.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                  className={`w-8 h-8 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center border ${
                    isDone
                      ? "bg-blue-600 text-white border-blue-600 shadow-2xs"
                      : "bg-muted/60 hover:bg-muted text-foreground border-border"
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        </div>

        {/* Questions list */}
        <div className="space-y-6">
          {exam.questions.map((q, idx) => (
            <div id={`q-${q.id}`} key={q.id} className="p-5 sm:p-6 rounded-2xl bg-card border border-border shadow-2xs space-y-4 scroll-mt-20">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm sm:text-base text-foreground">
                    Câu {idx + 1}
                  </span>
                  {q.level && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                      [{q.level}]
                    </span>
                  )}
                  <span className="text-xs font-normal text-muted-foreground">
                    ({q.type === "multiple_choice" ? "Trắc nghiệm 4 lựa chọn" : q.type === "true_false" ? "Đúng/Sai BGD 2025" : q.type === "short_answer" ? "Trả lời ngắn" : "Tự luận"})
                  </span>
                </div>
                <span className="text-xs font-bold text-blue-600 font-mono">
                  {q.points} điểm
                </span>
              </div>

              <div className={`font-medium text-foreground whitespace-pre-wrap break-words overflow-x-auto ${fontCls.question}`}>
                <MathText content={q.text} />
              </div>

              {/* Question Image (if any) */}
              <QuestionFigures
                imageUrl={q.imageUrl}
                imageUrls={q.imageUrls}
                questionNumber={idx + 1}
              />

              {/* Multiple Choice options */}
              {q.type === "multiple_choice" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  {q.options.map((opt) => {
                    const isSelected = answers[q.id] === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelectMC(q.id, opt.id)}
                        className={`p-3.5 rounded-xl border text-left flex items-start gap-3 transition-colors cursor-pointer ${fontCls.option} ${
                          isSelected
                            ? "bg-blue-50 border-blue-500 text-blue-900 dark:bg-blue-950 dark:border-blue-700 dark:text-blue-100 font-medium"
                            : "border-border bg-background hover:bg-muted text-foreground"
                        }`}
                      >
                        <span className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 ${
                          isSelected ? "bg-blue-600 text-white" : "bg-muted text-muted-foreground"
                        }`}>
                          {opt.id}
                        </span>
                        <span className="flex-1 min-w-0">
                          {opt.text && (
                            <span className="block break-words overflow-x-auto">
                              <MathText content={opt.text} />
                            </span>
                          )}
                          <OptionFigure imageUrl={opt.imageUrl} optionId={opt.id} compact />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* True/False BGD 2025 options */}
              {q.type === "true_false" && (
                <div className="space-y-2.5 pt-1">
                  {q.subQuestions.map((sub) => {
                    const currentVal = (answers[q.id] as Record<string, boolean> | undefined)?.[sub.id];
                    return (
                      <div key={sub.id} className={`p-3.5 rounded-xl border border-border bg-background flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${fontCls.subQuestion}`}>
                        <span className="flex-1 min-w-0 break-words overflow-x-auto"><strong>{sub.id})</strong> <MathText content={sub.text} /></span>
                        <div className="flex items-center gap-2 shrink-0 justify-end">
                          <button
                            type="button"
                            onClick={() => handleSelectTF(q.id, sub.id, true)}
                            className={`px-3.5 py-2 rounded-lg font-bold text-xs sm:text-sm cursor-pointer transition-colors ${
                              currentVal === true
                                ? "bg-emerald-600 text-white"
                                : "bg-muted hover:bg-muted/80 text-muted-foreground"
                            }`}
                          >
                            Đúng
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSelectTF(q.id, sub.id, false)}
                            className={`px-3.5 py-2 rounded-lg font-bold text-xs sm:text-sm cursor-pointer transition-colors ${
                              currentVal === false
                                ? "bg-rose-600 text-white"
                                : "bg-muted hover:bg-muted/80 text-muted-foreground"
                            }`}
                          >
                            Sai
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Short Answer */}
              {q.type === "short_answer" && (
                <div className="pt-1">
                  <input
                    type="text"
                    value={(answers[q.id] as string) || ""}
                    onChange={(e) => handleShortAnswer(q.id, e.target.value)}
                    placeholder="Nhập câu trả lời của em tại đây..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}

              {/* Essay */}
              {q.type === "essay" && (
                <div className="pt-1">
                  <textarea
                    rows={4}
                    value={(answers[q.id] as string) || ""}
                    onChange={(e) => handleShortAnswer(q.id, e.target.value)}
                    placeholder="Trình bày lời giải hoặc câu trả lời tự luận tại đây..."
                    className="w-full p-3.5 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
                  />
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Bottom submit bar */}
        <div className="p-4 rounded-2xl bg-card border border-border flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            Đã làm {answeredCount}/{exam.questions.length} câu
          </span>
          <button
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? "Đang chấm điểm..." : "Hoàn thành và Nộp bài →"}
          </button>
        </div>
      </div>
    </div>
  );
}
