"use client";

import { useState, useEffect, use, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Gamepad2,
  Trophy,
  Sparkles,
  Clock,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Star,
  KeyRound,
  ArrowRight,
  Send,
} from "lucide-react";
import { GameLeaderboardEntry, PublicExam } from "@/lib/types";
import {
  PublicClassRoster,
  formatSttSbd,
  loadStudentSession,
  saveStudentSession,
} from "@/lib/roster";
import { GAME_AVATARS, getAvatarInfo } from "@/lib/avatars";
import { MathText } from "@/components/MathText";
import { OptionFigure, QuestionFigures } from "@/components/QuestionFigures";
import { SoloFlashcardsStudy } from "@/components/games/SoloFlashcardsStudy";
import { launchConfetti, playSfx } from "@/lib/effects";
import { LEVEL_LABELS, questionTypeLabel, useStudentFontSize } from "@/lib/student-typography";

function SoloGameContent({ examId }: { examId: string }) {
  const searchParams = useSearchParams();
  const modeParam = searchParams.get("mode") || "race";
  const studyParam = searchParams.get("study");
  const { classes: fontCls, cycleFont } = useStudentFontSize();

  const [exam, setExam] = useState<PublicExam | null>(null);
  const [rosterClasses, setRosterClasses] = useState<PublicClassRoster[]>([]);
  const [leaderboard, setLeaderboard] = useState<GameLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Student identity
  const [phase, setPhase] = useState<"setup" | "playing" | "finished" | "flashcards">(
    studyParam === "flashcards" ? "flashcards" : "setup"
  );
  const [className, setClassName] = useState("12A1");
  const [studentStt, setStudentStt] = useState<number>(1);
  const [studentPin, setStudentPin] = useState("");
  const [studentName, setStudentName] = useState("");
  const [avatar, setAvatar] = useState("fox");

  // Gameplay state
  const [qIndex, setQIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [shortInput, setShortInput] = useState("");
  const [tfInput, setTfInput] = useState<Record<string, boolean>>({});
  const [startedAtMs, setStartedAtMs] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Result state
  const [submitting, setSubmitting] = useState(false);
  const [myEntry, setMyEntry] = useState<GameLeaderboardEntry | null>(null);
  const [starAwarded, setStarAwarded] = useState(false);
  const [gradedDetails, setGradedDetails] = useState<
    Array<{ questionId: string; isCorrect: boolean; explanation?: string; correctAnswer?: unknown }>
  >([]);

  // Quizizz-style Redemption Mode (retry missed questions only)
  const [redemptionIds, setRedemptionIds] = useState<string[] | null>(null);
  const [redemptionResult, setRedemptionResult] = useState<{
    isCorrect: boolean;
    correctAnswer?: unknown;
    explanation?: string;
  } | null>(null);
  const [redeemedCount, setRedeemedCount] = useState(0);

  useEffect(() => {
    const saved = loadStudentSession();
    if (saved) {
      setClassName(saved.className);
      setStudentStt(saved.stt);
      setStudentName(saved.name);
      setStudentPin(saved.pin);
      if (saved.avatar) setAvatar(saved.avatar);
    }

    Promise.all([
      fetch(`/api/exams/${examId}`).then((r) => r.json()),
      fetch(`/api/exams/${examId}/roster`)
        .then((r) => r.json())
        .catch(() => ({ success: false })),
      fetch(`/api/games/leaderboard?targetId=${encodeURIComponent(examId)}`)
        .then((r) => r.json())
        .catch(() => ({ success: false })),
    ])
      .then(([exData, rosData, lbData]) => {
        if (!exData.success || !exData.exam) {
          setError(exData.error || "Không tìm thấy đề tự luyện");
        } else {
          const playableQs = (exData.exam.questions || []).filter(
            (q: { type: string }) => q.type !== "essay"
          );
          setExam({ ...exData.exam, questions: playableQs });
        }

        if (rosData.success && Array.isArray(rosData.classes) && rosData.classes.length > 0) {
          setRosterClasses(rosData.classes);
          const pref =
            rosData.classes.find(
              (c: PublicClassRoster) => c.name.toLowerCase() === (saved?.className || "").toLowerCase()
            ) || rosData.classes[0];
          setClassName(pref.name);
          const st =
            pref.students.find((s: PublicClassRoster["students"][number]) => s.stt === saved?.stt) ||
            pref.students[0];
          if (st) {
            setStudentStt(st.stt);
            setStudentName(st.name);
          }
        }

        if (lbData.success && Array.isArray(lbData.entries)) {
          setLeaderboard(lbData.entries);
        }
      })
      .catch(() => setError("Lỗi kết nối máy chủ"))
      .finally(() => setLoading(false));
  }, [examId]);

  useEffect(() => {
    if (phase !== "playing") return;
    const t = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAtMs) / 1000));
    }, 1000);
    return () => clearInterval(t);
  }, [phase, startedAtMs]);

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    if (rosterClasses.length > 0 && !/^\d{4}$/.test(studentPin.trim())) {
      alert("Vui lòng nhập mã PIN cá nhân 4 chữ số của em!");
      return;
    }
    if (!studentName.trim()) {
      alert("Vui lòng nhập họ tên của em!");
      return;
    }
    if (rosterClasses.length > 0) {
      saveStudentSession({
        className,
        stt: studentStt,
        name: studentName,
        pin: studentPin.trim(),
        avatar,
        savedAt: new Date().toISOString(),
      });
    }
    setRedemptionIds(null);
    setRedemptionResult(null);
    setRedeemedCount(0);
    setAnswers({});
    setQIndex(0);
    setStartedAtMs(Date.now());
    setElapsedSec(0);
    setPhase("playing");
  };

  const activeQuestions =
    exam && redemptionIds && redemptionIds.length > 0
      ? exam.questions.filter((q) => redemptionIds.includes(q.id))
      : exam?.questions || [];

  const startRedemption = () => {
    const missed = gradedDetails.filter((d) => !d.isCorrect).map((d) => d.questionId);
    if (missed.length === 0) return;
    setRedemptionIds(missed);
    setRedemptionResult(null);
    setRedeemedCount(0);
    setShortInput("");
    setTfInput({});
    setQIndex(0);
    setPhase("playing");
  };

  const advanceRedemption = () => {
    setRedemptionResult(null);
    setShortInput("");
    setTfInput({});
    if (qIndex + 1 < activeQuestions.length) {
      setQIndex(qIndex + 1);
    } else {
      setRedemptionIds(null);
      setPhase("finished");
      playSfx("victory");
    }
  };

  const commitQuestionAnswer = async (val: unknown) => {
    if (!exam) return;
    const currentQ = activeQuestions[qIndex];
    if (!currentQ) return;

    // If inside Redemption Retry Mode: check immediately against gradedDetails key without overwriting official score
    if (redemptionIds) {
      const refDetail = gradedDetails.find((d) => d.questionId === currentQ.id);
      const expected = refDetail?.correctAnswer;
      let right = false;
      if (typeof expected === "string" && typeof val === "string") {
        right = val.trim().toLowerCase() === expected.trim().toLowerCase();
      } else if (expected && typeof expected === "object" && val && typeof val === "object") {
        right = JSON.stringify(val) === JSON.stringify(expected);
      }
      playSfx(right ? "correct" : "wrong");
      if (right) {
        setRedeemedCount((c) => c + 1);
        setGradedDetails((prev) =>
          prev.map((d) => (d.questionId === currentQ.id ? { ...d, isCorrect: true } : d))
        );
      }
      setRedemptionResult({
        isCorrect: right,
        correctAnswer: expected,
        explanation: refDetail?.explanation,
      });
      return;
    }

    const nextAnswers = { ...answers, [currentQ.id]: val };
    setAnswers(nextAnswers);
    setShortInput("");
    setTfInput({});

    if (qIndex + 1 < exam.questions.length) {
      playSfx("countdown");
      setQIndex(qIndex + 1);
      return;
    }

    // Finish & submit to Leaderboard API
    setSubmitting(true);
    try {
      const timeMs = Math.max(1000, Date.now() - startedAtMs);
      const res = await fetch("/api/games/leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetId: examId,
          targetType: "exam",
          mode: modeParam,
          className,
          studentStt: rosterClasses.length > 0 ? studentStt : 0,
          studentPin: studentPin.trim(),
          studentName,
          avatar,
          answers: nextAnswers,
          timeMs,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        alert(data.error || "Không thể ghi nhận kết quả");
        setPhase("setup");
        return;
      }
      setMyEntry(data.entry);
      setStarAwarded(Boolean(data.starJustAwarded));
      setGradedDetails(Array.isArray(data.details) ? data.details : []);
      if (Array.isArray(data.leaderboard)) setLeaderboard(data.leaderboard);
      setPhase("finished");
      playSfx("victory");
      if (data.entry.bestAccuracy >= 80) launchConfetti(3500);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center text-sm">
        <Sparkles className="w-5 h-5 animate-spin text-amber-400 mr-2" />
        <span>Đang mở Đấu trường Tự luyện 24/7...</span>
      </div>
    );
  }

  if (error || !exam || exam.questions.length === 0) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 space-y-4">
        <div className="text-lg font-bold text-rose-400">⚠️ {error || "Đề không có câu hỏi tự luyện"}</div>
        <Link href="/" className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-bold">
          Về trang chủ
        </Link>
      </div>
    );
  }

  const activeRoster = rosterClasses.find((c) => c.name === className) || rosterClasses[0];

  if (phase === "flashcards") {
    return (
      <div className="min-h-screen bg-gradient-to-b from-indigo-950 via-slate-950 to-slate-950 text-white p-4 sm:p-8">
        <SoloFlashcardsStudy exam={exam} onExit={() => setPhase("setup")} />
      </div>
    );
  }

  if (phase === "setup") {
    return (
      <div className="min-h-screen bg-gradient-to-b from-indigo-950 via-slate-950 to-slate-950 text-white p-4 sm:p-8">
        <div className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Login & Launch */}
          <form
            onSubmit={handleStart}
            className="lg:col-span-7 p-6 rounded-3xl bg-slate-900/95 border-2 border-indigo-500/40 space-y-4 shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center">
                <Gamepad2 className="w-7 h-7 text-white" />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                  GAME TỰ LUYỆN 24/7 TẠI NHÀ
                </span>
                <h1 className="text-lg font-black text-white leading-snug mt-0.5">{exam.title}</h1>
                <p className="text-xs text-slate-400">
                  {exam.questions.length} thử thách · Đạt &ge; 80% lần đầu tự động nhận <strong>+1 Sao ĐGTX ⭐</strong>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPhase("flashcards")}
              className="w-full py-2.5 px-4 rounded-2xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-indigo-200 text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <span>🃏 Lật Thẻ Flashcards Tự Học (Ôn lại / Đã thuộc — Không tính giờ)</span>
            </button>

            {rosterClasses.length > 0 ? (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label className="font-bold text-slate-300">Lớp:</label>
                    <select
                      value={className}
                      onChange={(e) => {
                        const cls = e.target.value;
                        setClassName(cls);
                        const f = rosterClasses.find((c) => c.name === cls);
                        if (f?.students[0]) {
                          setStudentStt(f.students[0].stt);
                          setStudentName(f.students[0].name);
                        }
                      }}
                      className="w-full px-2.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                    >
                      {rosterClasses.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-span-2 space-y-1">
                    <label className="font-bold text-slate-300">Chọn STT &amp; Họ tên:</label>
                    <select
                      value={studentStt}
                      onChange={(e) => {
                        const stt = Number(e.target.value);
                        setStudentStt(stt);
                        const st = activeRoster?.students.find((s) => s.stt === stt);
                        if (st) setStudentName(st.name);
                      }}
                      className="w-full px-2.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                    >
                      {(activeRoster?.students || []).map((s) => (
                        <option key={s.stt} value={s.stt}>
                          #{s.sbd} — {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-amber-300 flex items-center gap-1">
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Mã PIN 4 số cá nhân (chống giả mạo kỷ lục):</span>
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    required
                    value={studentPin}
                    onChange={(e) => setStudentPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    placeholder="Nhập mã PIN 4 số của em..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-center font-mono text-base tracking-widest text-white"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 text-xs">
                <input
                  type="text"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="Lớp (12A1)"
                  className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                />
                <input
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Nhập họ tên của em..."
                  className="col-span-2 px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                />
              </div>
            )}

            <div className="grid grid-cols-4 gap-2 pt-1">
              {GAME_AVATARS.map((av) => (
                <button
                  key={av.id}
                  type="button"
                  onClick={() => setAvatar(av.id)}
                  className={`p-2 rounded-xl border text-center cursor-pointer ${
                    avatar === av.id
                      ? "border-amber-400 bg-amber-500/20"
                      : "border-slate-800 bg-slate-950 opacity-70"
                  }`}
                >
                  <div className="text-xl">{av.emoji}</div>
                </button>
              ))}
            </div>

            <button
              type="submit"
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-slate-950 font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-lg"
            >
              <span>Bắt đầu chinh phục kỷ lục</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Right: Live Class Hall of Fame */}
          <div className="lg:col-span-5 p-6 rounded-3xl bg-slate-900/90 border border-amber-500/40 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Trophy className="w-4 h-4" />
                <span>Bảng Vàng Kỷ Lục Lớp</span>
              </h2>
              <span className="text-[11px] text-slate-400">{leaderboard.length} kỷ lục</span>
            </div>

            {leaderboard.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Chưa có ai lập kỷ lục cho đề này. Hãy là người đầu tiên chiếm Top 1!
              </div>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {leaderboard.slice(0, 15).map((item, idx) => (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="font-black text-amber-400 w-5">#{idx + 1}</span>
                      <span>{getAvatarInfo(item.avatar).emoji}</span>
                      <div className="truncate">
                        <div className="font-bold text-white truncate">
                          {item.studentStt > 0 ? `#${formatSttSbd(item.studentStt)} ` : ""}
                          {item.studentName}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Đúng {item.bestAccuracy}% · {Math.round(item.bestTimeMs / 1000)}s · {item.attemptsCount} lượt
                        </div>
                      </div>
                    </div>
                    <span className="font-mono font-black text-emerald-400 shrink-0">
                      {item.bestScore}đ
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (phase === "finished") {
    return (
      <div className="min-h-screen bg-slate-950 text-white p-4 sm:p-8">
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="p-6 rounded-3xl bg-slate-900 border-2 border-amber-400/60 text-center space-y-3 shadow-2xl">
            <Trophy className="w-12 h-12 text-amber-400 mx-auto" />
            <h2 className="text-2xl font-black text-white">Hoàn thành thử thách!</h2>
            <div className="text-4xl font-black font-mono text-amber-400">
              {myEntry?.bestScore || 0} <span className="text-sm text-slate-400">điểm kỷ lục</span>
            </div>
            <div className="text-xs text-slate-300">
              Độ chính xác cao nhất: <strong>{myEntry?.bestAccuracy ?? 0}%</strong> · Số lượt thử:{" "}
              <strong>{myEntry?.attemptsCount ?? 1}</strong>
            </div>

            {starAwarded ? (
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-500/20 border border-emerald-400 text-emerald-300 text-xs font-black">
                <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                <span>Chúc mừng! Em vừa được cộng +1 Sao ĐGTX vào Sổ điểm lớp {className}!</span>
              </div>
            ) : myEntry?.starRewarded ? (
              <div className="text-[11px] text-emerald-400 font-semibold">
                ✓ Đề này em đã nhận +1 Sao ĐGTX trước đó (chơi lại thoải mái để phá kỷ lục Bảng Vàng!)
              </div>
            ) : (
              <div className="text-[11px] text-amber-300 font-semibold">
                💡 Hãy đạt độ chính xác từ 80% trở lên để nhận ngay +1 Sao ĐGTX tự động nhé!
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              {gradedDetails.some((d) => !d.isCorrect) && (
                <button
                  type="button"
                  onClick={startRedemption}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-lg animate-pulse"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    Phục thù {gradedDetails.filter((d) => !d.isCorrect).length} câu vừa sai (Ôn lại ngay)
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPhase("setup")}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Chơi lại phá kỷ lục</span>
              </button>
              <Link
                href="/"
                className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs"
              >
                Về trang chủ
              </Link>
            </div>
            {redeemedCount > 0 && (
              <div className="text-xs font-bold text-emerald-400">
                🎯 Tuyệt vời! Em đã phục thù thành công {redeemedCount} câu sai trong phiên này!
              </div>
            )}
          </div>

          {/* Solutions Review */}
          <div className="space-y-3">
            <h3 className="text-sm font-black uppercase tracking-wider text-slate-300">
              Xem lại Đáp án &amp; Lời giải chi tiết [HDG]:
            </h3>
            {exam.questions.map((q, idx) => {
              const det = gradedDetails.find((d) => d.questionId === q.id);
              return (
                <div
                  key={q.id}
                  className={`p-4 rounded-2xl border bg-slate-900 space-y-2 text-xs ${
                    det?.isCorrect ? "border-emerald-500/50" : "border-rose-500/50"
                  }`}
                >
                  <div className="flex items-center justify-between font-bold">
                    <span className="text-white">Câu {idx + 1}</span>
                    {det?.isCorrect ? (
                      <span className="text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4" /> ĐÚNG
                      </span>
                    ) : (
                      <span className="text-rose-400 flex items-center gap-1">
                        <XCircle className="w-4 h-4" /> CHƯA ĐÚNG (ĐA: {JSON.stringify(det?.correctAnswer)})
                      </span>
                    )}
                  </div>
                  <div className="text-slate-200 text-sm">
                    <MathText content={q.text} />
                  </div>
                  {det?.explanation && (
                    <div className="p-3 rounded-xl bg-blue-950/60 border border-blue-800 text-blue-100">
                      <strong>💡 Lời giải:</strong> <MathText content={det.explanation} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // Playing view (normal or Redemption retry)
  const currentQ = activeQuestions[qIndex] || exam.questions[0];

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col justify-between p-4 sm:p-6">
      <div className="max-w-xl mx-auto w-full flex items-center justify-between pb-3 border-b border-slate-800 text-xs font-bold">
        <span className={redemptionIds ? "text-orange-400" : "text-amber-400"}>
          {redemptionIds
            ? `🔥 Phục thù câu sai ${qIndex + 1} / ${activeQuestions.length}`
            : `Thử thách ${qIndex + 1} / ${exam.questions.length}`}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={cycleFont}
            className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:text-white text-[11px] font-extrabold cursor-pointer"
            title="Đổi cỡ chữ hiển thị (A / A+ / A++)"
            aria-label="Đổi cỡ chữ"
          >
            {fontCls.label}
          </button>
          <span className="flex items-center gap-1.5 font-mono text-emerald-300">
            <Clock className="w-3.5 h-3.5" />
            {elapsedSec}s
          </span>
        </div>
      </div>

      <div className="max-w-xl mx-auto w-full my-auto py-6 space-y-4">
        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800 space-y-3 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800 text-[11px]">
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white font-black">
                Câu {qIndex + 1}
              </span>
              {currentQ.level && (
                <span className={`px-2 py-0.5 rounded-md border font-bold ${LEVEL_LABELS[currentQ.level]?.cls || "bg-amber-500/20 border-amber-400/50 text-amber-300"}`}>
                  {LEVEL_LABELS[currentQ.level] ? `${currentQ.level} · ${LEVEL_LABELS[currentQ.level].label}` : currentQ.level}
                </span>
              )}
            </div>
            <span className="text-slate-400 font-semibold">{questionTypeLabel(currentQ.type)}</span>
          </div>
          <div className={`font-semibold text-white whitespace-pre-wrap break-words ${fontCls.question}`}>
            <MathText content={currentQ.text} />
          </div>
          <QuestionFigures
            imageUrl={currentQ.imageUrl}
            imageUrls={currentQ.imageUrls}
            questionNumber={qIndex + 1}
            variant="presentation"
          />
        </div>

        {redemptionResult ? (
          <div
            className={`p-5 rounded-3xl border-2 space-y-3 ${
              redemptionResult.isCorrect
                ? "bg-emerald-950/70 border-emerald-400 text-emerald-100"
                : "bg-rose-950/70 border-rose-400 text-rose-100"
            }`}
          >
            <div className="text-base font-black">
              {redemptionResult.isCorrect
                ? "🎉 Phục thù thành công! Em đã nắm vững câu này!"
                : `💡 Chưa chính xác — Đáp án đúng: ${JSON.stringify(redemptionResult.correctAnswer)}`}
            </div>
            {redemptionResult.explanation && (
              <div className={`p-3.5 rounded-xl bg-slate-950/80 border border-white/15 text-slate-100 overflow-x-auto ${fontCls.explanation}`}>
                <strong>Hướng dẫn giải:</strong> <MathText content={redemptionResult.explanation} />
              </div>
            )}
            <button
              type="button"
              onClick={advanceRedemption}
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs uppercase cursor-pointer"
            >
              {qIndex + 1 < activeQuestions.length ? "Sang câu phục thù tiếp theo →" : "Hoàn tất Phục thù →"}
            </button>
          </div>
        ) : (
          <>
        {currentQ.type === "multiple_choice" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {currentQ.options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={submitting}
                onClick={() => commitQuestionAnswer(opt.id)}
                className="p-4 rounded-2xl bg-slate-900 hover:bg-indigo-950 border-2 border-slate-700 hover:border-amber-400 text-left flex items-center gap-3 cursor-pointer transition-all"
              >
                <span className="w-9 h-9 rounded-xl bg-indigo-600 text-white font-black flex items-center justify-center shrink-0">
                  {opt.id}
                </span>
                <span className="flex-1 min-w-0">
                  {opt.text && (
                    <span className={`block font-semibold text-white break-words overflow-x-auto ${fontCls.option}`}>
                      <MathText content={opt.text} />
                    </span>
                  )}
                  <OptionFigure imageUrl={opt.imageUrl} optionId={opt.id} compact />
                </span>
              </button>
            ))}
          </div>
        )}

        {currentQ.type === "true_false" && (
          <div className="p-4 rounded-3xl bg-slate-900 border border-slate-800 space-y-3">
            {currentQ.subQuestions.map((s) => (
              <div key={s.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <span className={`flex-1 min-w-0 break-words text-slate-100 overflow-x-auto ${fontCls.subQuestion}`}>
                  <strong className="text-amber-400">{s.id})</strong> <MathText content={s.text} />
                </span>
                <div className="flex gap-2 shrink-0 justify-end">
                  <button
                    type="button"
                    onClick={() => setTfInput({ ...tfInput, [s.id]: true })}
                    className={`px-4 py-1.5 rounded-lg text-sm font-bold cursor-pointer ${
                      tfInput[s.id] === true ? "bg-emerald-600 text-white" : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    Đúng
                  </button>
                  <button
                    type="button"
                    onClick={() => setTfInput({ ...tfInput, [s.id]: false })}
                    className={`px-4 py-1.5 rounded-lg text-sm font-bold cursor-pointer ${
                      tfInput[s.id] === false ? "bg-rose-600 text-white" : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    Sai
                  </button>
                </div>
              </div>
            ))}
            <button
              type="button"
              disabled={submitting || Object.keys(tfInput).length < currentQ.subQuestions.length}
              onClick={() => commitQuestionAnswer(tfInput)}
              className="w-full py-3 rounded-xl bg-amber-500 text-slate-950 font-black text-xs uppercase cursor-pointer disabled:opacity-50"
            >
              Xác nhận câu Đúng/Sai →
            </button>
          </div>
        )}

        {currentQ.type === "short_answer" && (
          <div className="p-4 rounded-3xl bg-slate-900 border border-slate-800 space-y-3">
            <input
              type="text"
              value={shortInput}
              onChange={(e) => setShortInput(e.target.value)}
              placeholder="Nhập đáp số (VD: 12.5 hoặc -3)..."
              className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-center font-mono text-lg font-bold"
            />
            <button
              type="button"
              disabled={submitting || !shortInput.trim()}
              onClick={() => commitQuestionAnswer(shortInput.trim())}
              className="w-full py-3 rounded-xl bg-amber-500 text-slate-950 font-black text-xs uppercase flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <span>Xác nhận đáp số</span>
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
          </>
        )}
      </div>

      <div className="text-center text-[11px] text-slate-500">
        Đấu trường Tự luyện 24/7 · Lớp Học Số
      </div>
    </div>
  );
}

export default function SoloPlayPage({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = use(params);
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">Đang tải...</div>}>
      <SoloGameContent examId={examId} />
    </Suspense>
  );
}
