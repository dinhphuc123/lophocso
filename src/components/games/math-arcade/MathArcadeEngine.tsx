"use client";

import { useState, useEffect } from "react";
import { Trophy, RotateCcw, Users, User, Flame, CheckCircle2, XCircle, Star } from "lucide-react";
import { ArcadeGame } from "@/lib/arcade-catalog";
import { ArcadeChallenge, generateMathArcadeSession } from "@/lib/math-arcade-generator";
import { GameLeaderboardEntry } from "@/lib/types";
import { formatSttSbd, loadStudentSession } from "@/lib/roster";
import { MathText } from "@/components/MathText";
import { launchConfetti, playSfx, setSoundMuted } from "@/lib/effects";

interface MathArcadeEngineProps {
  game: ArcadeGame;
  sound?: boolean;
  defaultMode?: "solo" | "duel_tv" | "endless_60s";
  onComplete?: () => void;
}

export function MathArcadeEngine({
  game,
  sound = true,
  defaultMode = "solo",
  onComplete,
}: MathArcadeEngineProps) {
  const [playMode, setPlayMode] = useState<"solo" | "duel_tv" | "endless_60s">(defaultMode);
  const [challenges, setChallenges] = useState<ArcadeChallenge[]>(() =>
    generateMathArcadeSession(game.id, 6)
  );
  const [idx, setIdx] = useState(0);
  const [startedAt] = useState(() => Date.now());
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [timeLeft, setTimeLeft] = useState(60);
  const [timeDeltaBanner, setTimeDeltaBanner] = useState<string | null>(null);

  // 2-Team TV Duel state
  const [teamScores, setTeamScores] = useState<[number, number]>([0, 0]);
  const [activeTeam, setActiveTeam] = useState<0 | 1>(0);

  const [pickedOption, setPickedOption] = useState<"A" | "B" | "C" | "D" | null>(null);
  const [finished, setFinished] = useState(false);
  const [leaderboard, setLeaderboard] = useState<GameLeaderboardEntry[]>([]);
  const [starMsg, setStarMsg] = useState<string | null>(null);

  useEffect(() => {
    setSoundMuted(!sound);
  }, [sound]);

  useEffect(() => {
    fetch(`/api/games/leaderboard?targetId=${encodeURIComponent(game.id)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.entries)) setLeaderboard(d.entries);
      })
      .catch(() => {});
  }, [game.id]);

  useEffect(() => {
    if (playMode !== "endless_60s" || finished) return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setFinished(true);
          playSfx("victory");
          launchConfetti(2500);
          onComplete?.();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [playMode, finished, onComplete]);

  const restartSession = (nextMode: "solo" | "duel_tv" | "endless_60s" = playMode) => {
    setPlayMode(nextMode);
    setChallenges(generateMathArcadeSession(game.id, nextMode === "endless_60s" ? 12 : 6, Date.now()));
    setIdx(0);
    setScore(0);
    setStreak(0);
    setCorrectCount(0);
    setAnsweredCount(0);
    setTimeLeft(60);
    setTimeDeltaBanner(null);
    setTeamScores([0, 0]);
    setActiveTeam(0);
    setPickedOption(null);
    setFinished(false);
    setStarMsg(null);
  };

  const current = challenges[idx];

  const handleSelectOption = (optId: "A" | "B" | "C" | "D") => {
    if (pickedOption || !current) return;
    setPickedOption(optId);
    setAnsweredCount((n) => n + 1);
    const isRight = optId === current.correctId;

    if (isRight) {
      playSfx("correct");
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setCorrectCount((c) => c + 1);
      const comboMult = nextStreak >= 6 ? 3 : nextStreak >= 3 ? 2 : 1;
      const pts = playMode === "endless_60s" ? 100 * comboMult : 150 + nextStreak * 25;
      setScore((s) => s + pts);
      if (playMode === "duel_tv") {
        setTeamScores((prev) =>
          activeTeam === 0 ? [prev[0] + pts, prev[1]] : [prev[0], prev[1] + pts]
        );
      }
      if (playMode === "endless_60s") {
        setTimeLeft((t) => Math.min(90, t + 2));
        setTimeDeltaBanner(`+2s · Combo ×${comboMult}`);
        setTimeout(() => {
          setPickedOption(null);
          setTimeDeltaBanner(null);
          setIdx((prev) => {
            if (prev + 3 >= challenges.length) {
              setChallenges((c) => [...c, ...generateMathArcadeSession(game.id, 8, Date.now() + prev)]);
            }
            return prev + 1;
          });
        }, 500);
      }
    } else {
      playSfx("wrong");
      setStreak(0);
      if (playMode === "endless_60s") {
        setTimeLeft((t) => Math.max(0, t - 3));
        setTimeDeltaBanner("-3s · Mất Combo");
        setTimeout(() => {
          setPickedOption(null);
          setTimeDeltaBanner(null);
          setIdx((prev) => prev + 1);
        }, 650);
      }
    }
  };

  const handleNext = async () => {
    if (idx + 1 < challenges.length) {
      setPickedOption(null);
      // Blur any focused answer button so focus ring doesn't persist across questions
      if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      if (playMode === "duel_tv") {
        setActiveTeam(activeTeam === 0 ? 1 : 0);
      }
      setIdx(idx + 1);
      return;
    }

    setFinished(true);
    playSfx("victory");
    launchConfetti(3000);
    onComplete?.();

    // Auto-submit solo score if student has saved device session
    if (playMode === "solo") {
      const saved = loadStudentSession();
      const acc = Math.round((correctCount / challenges.length) * 100);
      try {
        const res = await fetch("/api/games/leaderboard", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetId: game.id,
            targetType: "arcade",
            targetTitle: game.title,
            mode: "arcade",
            className: saved?.className || "Tự do",
            studentStt: saved?.stt || 0,
            studentPin: saved?.pin || undefined,
            studentName: saved?.name || "Khách",
            avatar: saved?.avatar || "fox",
            score,
            accuracyPercent: acc,
            timeMs: Math.max(1000, Date.now() - startedAt),
          }),
        });
        const data = await res.json();
        if (data.success) {
          if (Array.isArray(data.leaderboard)) setLeaderboard(data.leaderboard);
          if (data.starJustAwarded) {
            setStarMsg(`🎉 Đạt ${acc}% chính xác — Em vừa nhận +1 Sao ĐGTX vào lớp ${saved?.className}!`);
          }
        }
      } catch {}
    }
  };

  if (finished) {
    const denom = playMode === "endless_60s" ? Math.max(1, answeredCount) : challenges.length;
    const acc = Math.round((correctCount / denom) * 100);
    return (
      <div className="w-full max-w-2xl mx-auto space-y-5 text-center py-4">
        <div className="p-6 rounded-3xl bg-slate-900 text-white border-2 border-amber-400/60 space-y-3 shadow-xl">
          <Trophy className="w-12 h-12 text-amber-400 mx-auto" />
          {playMode === "duel_tv" ? (
            <>
              <h3 className="text-2xl font-black">
                {teamScores[0] > teamScores[1]
                  ? "🏆 ĐỘI ĐỎ CHIẾN THẮNG!"
                  : teamScores[1] > teamScores[0]
                  ? "🏆 ĐỘI XANH CHIẾN THẮNG!"
                  : "🤝 HAI ĐỘI HÒA NHAU KỊCH TÍNH!"}
              </h3>
              <div className="grid grid-cols-2 gap-3 max-w-sm mx-auto pt-2">
                <div className="p-3 rounded-2xl bg-rose-950/70 border border-rose-500">
                  <div className="text-xs font-bold text-rose-300">ĐỘI ĐỎ</div>
                  <div className="text-2xl font-black font-mono">{teamScores[0]}đ</div>
                </div>
                <div className="p-3 rounded-2xl bg-blue-950/70 border border-blue-500">
                  <div className="text-xs font-bold text-blue-300">ĐỘI XANH</div>
                  <div className="text-2xl font-black font-mono">{teamScores[1]}đ</div>
                </div>
              </div>
            </>
          ) : (
            <>
              <h3 className="text-2xl font-black">Hoàn thành {game.title}!</h3>
              <div className="text-4xl font-black font-mono text-amber-400">{score} điểm</div>
              <p className="text-xs text-slate-300">
                Trả lời đúng <strong>{correctCount}/{playMode === "endless_60s" ? answeredCount : challenges.length}</strong> câu ({acc}%)
              </p>
              {starMsg && (
                <div className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400 text-emerald-300 text-xs font-black">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                  <span>{starMsg}</span>
                </div>
              )}
            </>
          )}

          <div className="pt-3 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => restartSession(playMode)}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Chơi ván mới (Đề sinh mới 100%)</span>
            </button>
          </div>
        </div>

        {leaderboard.length > 0 && (
          <div className="p-4 rounded-2xl border border-border bg-card text-left space-y-2">
            <div className="text-xs font-black uppercase text-muted-foreground">
              Bảng Vàng Kỷ Lục {game.title}:
            </div>
            <div className="space-y-1.5">
              {leaderboard.slice(0, 5).map((e, i) => (
                <div key={e.id} className="p-2 rounded-xl bg-muted/40 flex items-center justify-between text-xs">
                  <span className="font-bold text-foreground">
                    #{i + 1} {e.studentStt > 0 ? `[#${formatSttSbd(e.studentStt)}] ` : ""}
                    {e.studentName} ({e.className})
                  </span>
                  <span className="font-mono font-black text-blue-600">{e.bestScore}đ</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full max-w-3xl mx-auto space-y-4">
      {/* Mode Switcher & Live HUD */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border text-xs">
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-muted border border-border">
          <button
            type="button"
            onClick={() => restartSession("solo")}
            className={`px-3 py-1 rounded-lg font-bold flex items-center gap-1 cursor-pointer ${
              playMode === "solo" ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground"
            }`}
          >
            <User className="w-3.5 h-3.5 text-blue-600" />
            <span>Đua Kỷ Lục Cá Nhân</span>
          </button>
          <button
            type="button"
            onClick={() => restartSession("endless_60s")}
            className={`px-3 py-1 rounded-lg font-bold flex items-center gap-1 cursor-pointer ${
              playMode === "endless_60s" ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground"
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-orange-500" />
            <span>Sinh Tồn 60s Combo</span>
          </button>
          <button
            type="button"
            onClick={() => restartSession("duel_tv")}
            className={`px-3 py-1 rounded-lg font-bold flex items-center gap-1 cursor-pointer ${
              playMode === "duel_tv" ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground"
            }`}
          >
            <Users className="w-3.5 h-3.5 text-rose-600" />
            <span>Thi Đấu 2 Đội Trên Tivi</span>
          </button>
        </div>

        {playMode === "endless_60s" && (
          <div className="flex items-center gap-2 font-mono font-black">
            <span
              className={`px-2.5 py-1 rounded-lg ${
                timeLeft <= 10 ? "bg-rose-600 text-white animate-pulse" : "bg-amber-500/20 text-amber-600 dark:text-amber-300"
              }`}
            >
              ⏱️ {timeLeft}s
            </span>
            {timeDeltaBanner && (
              <span className={`text-[11px] font-black ${timeDeltaBanner.startsWith("-") ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                {timeDeltaBanner}
              </span>
            )}
          </div>
        )}

        <div className="flex items-center gap-3 font-bold">
          <span className="text-muted-foreground">
            Câu {idx + 1}/{challenges.length}
          </span>
          {playMode === "duel_tv" ? (
            <div className="flex items-center gap-2">
              <span
                className={`px-2.5 py-1 rounded-lg font-mono ${
                  activeTeam === 0
                    ? "bg-rose-600 text-white ring-2 ring-rose-400"
                    : "bg-rose-500/15 text-rose-600"
                }`}
              >
                Đội Đỏ: {teamScores[0]}
              </span>
              <span
                className={`px-2.5 py-1 rounded-lg font-mono ${
                  activeTeam === 1
                    ? "bg-blue-600 text-white ring-2 ring-blue-400"
                    : "bg-blue-500/15 text-blue-600"
                }`}
              >
                Đội Xanh: {teamScores[1]}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              {streak > 1 && (
                <span className="text-amber-600 flex items-center gap-0.5">
                  <Flame className="w-3.5 h-3.5 fill-amber-500" /> ×{streak}
                </span>
              )}
              <span className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-mono">
                {score} đ
              </span>
            </div>
          )}
        </div>
      </div>

      {playMode === "duel_tv" && (
        <div
          className={`p-2 rounded-xl text-center text-xs font-black uppercase tracking-wider ${
            activeTeam === 0
              ? "bg-rose-500/15 text-rose-600 border border-rose-500/30"
              : "bg-blue-500/15 text-blue-600 border border-blue-500/30"
          }`}
        >
          ⚡ Lượt trả lời của {activeTeam === 0 ? "ĐỘI ĐỎ (Tổ 1-2)" : "ĐỘI XANH (Tổ 3-4)"}
        </div>
      )}

      {/* Challenge Prompt + Dynamic SVG */}
      <div className="p-5 rounded-2xl bg-slate-900 text-white border border-slate-800 space-y-4 shadow-md">
        <div className="text-sm sm:text-base font-bold leading-relaxed">
          <MathText content={current.promptLatex} />
        </div>

        {current.svgMarkup && (
          <div
            dangerouslySetInnerHTML={{ __html: current.svgMarkup }}
            className="flex justify-center"
          />
        )}
      </div>

      {/* 4 Options */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {current.options.map((opt) => {
          const isPicked = pickedOption === opt.id;
          const isCorrect = opt.id === current.correctId;
          let cls =
            "border-border bg-card hover:border-blue-500 text-foreground cursor-pointer";

          if (pickedOption) {
            if (isCorrect) {
              cls =
                "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 font-bold";
            } else if (isPicked && !isCorrect) {
              cls =
                "border-rose-500 bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200";
            } else {
              cls = "border-border bg-muted/40 opacity-55";
            }
          }

          return (
            <button
              key={opt.id}
              type="button"
              disabled={Boolean(pickedOption)}
              onClick={() => handleSelectOption(opt.id)}
              className={`p-4 rounded-2xl border-2 text-left flex items-center justify-between gap-3 transition-all ${cls}`}
            >
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-blue-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                  {opt.id}
                </span>
                <span className="text-sm font-medium">
                  <MathText content={opt.latex} />
                </span>
              </div>
              {pickedOption && isCorrect && (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              )}
              {pickedOption && isPicked && !isCorrect && (
                <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
              )}
            </button>
          );
        })}
      </div>

      {/* Instant KaTeX Explanation & Next Button */}
      {pickedOption && (
        <div className="p-4 rounded-2xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <div className="font-black text-blue-900 dark:text-blue-200">
              {pickedOption === current.correctId ? "✓ Chính xác!" : `✕ Đáp án đúng là ${current.correctId}`}
            </div>
            <div className="text-blue-800 dark:text-blue-300 leading-relaxed">
              <MathText content={current.explanationLatex} />
            </div>
          </div>
          <button
            type="button"
            onClick={handleNext}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs shrink-0 cursor-pointer"
          >
            {idx + 1 < challenges.length ? "Câu tiếp theo →" : "Xem tổng kết →"}
          </button>
        </div>
      )}
    </div>
  );
}
