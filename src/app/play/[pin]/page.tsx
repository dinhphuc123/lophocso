"use client";

import { useState, useEffect, use, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { 
  Check, 
  X, 
  Sparkles, 
  Flame, 
  Trophy, 
  Send,
  Heart,
  Volume2,
  VolumeX,
  Gift,
  Shield,
} from "lucide-react";
import { RoomView, PlayerView, PublicQuestion } from "@/lib/game-store";
import { getCyberGateStageMeta } from "@/lib/cyber-gates-presets";
import { CyberShieldTray } from "@/components/games/CyberGatesView";
import { GoldMinerClawWidget } from "@/components/games/GameStages";
import { playSfx, playComboSfx, launchConfetti, triggerHaptic, setSoundMuted } from "@/lib/effects";
import { getAvatarInfo } from "@/lib/avatars";
import { MathText } from "@/components/MathText";
import { OptionFigure, QuestionFigures } from "@/components/QuestionFigures";
import { LEVEL_LABELS, questionTypeLabel, useStudentFontSize, shouldStackChoices } from "@/lib/student-typography";
import { getGameCatalogItem, POWERUP_INFO } from "@/lib/game-catalog";
import {
  addStudentXp,
  CHEER_EMOJIS,
  CheerEmojiId,
  computePlayerMastery,
  computeStudentLevel,
  FARM_CROP_TIERS,
  FARM_WEATHER_INFO,
  loadStudentXp,
  RPG_CLASSES,
  RpgClassId,
  SCARECROW_COST,
  TOWER_KINDS,
  TOWER_TIERS,
  TowerKind,
} from "@/lib/game-levels";

const CHOICE_THEMES: Record<string, { bg: string }> = {
  A: { bg: "bg-red-600 active:bg-red-700 shadow-red-600/30" },
  B: { bg: "bg-blue-600 active:bg-blue-700 shadow-blue-600/30" },
  C: { bg: "bg-amber-600 active:bg-amber-700 shadow-amber-600/30" },
  D: { bg: "bg-emerald-600 active:bg-emerald-700 shadow-emerald-600/30" },
};

function PlaySessionContent({ pin }: { pin: string }) {
  const searchParams = useSearchParams();
  const { classes: fontCls, cycleFont } = useStudentFontSize();
  const [spectatorPick, setSpectatorPick] = useState<string | null>(null);
  const [peekStemWhileWaiting, setPeekStemWhileWaiting] = useState(false);
  const [thinkGuardLeft, setThinkGuardLeft] = useState(0);
  const initialName = searchParams.get("name") || "";
  const initialAvatar = searchParams.get("avatar") || "fox";
  const initialStt = searchParams.get("stt") ? Number(searchParams.get("stt")) : undefined;

  const [room, setRoom] = useState<RoomView | null>(null);
  const [player, setPlayer] = useState<PlayerView | null>(null);
  const [playerSecret, setPlayerSecret] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // User input states
  const [selectedAnswer, setSelectedAnswer] = useState<unknown>(null);
  const [hasSubmittedThisQ, setHasSubmittedThisQ] = useState(false);
  const [shortAnswerInput, setShortAnswerInput] = useState("");
  const [tfAnswers, setTfAnswers] = useState<Record<string, boolean>>({});
  const [studentClueOpen, setStudentClueOpen] = useState(false);
  const [rushFeedback, setRushFeedback] = useState<{
    isCorrect: boolean;
    earnedScore: number;
    explanation?: string;
    correctAnswer?: string;
  } | null>(null);
  const [boxToast, setBoxToast] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  const toggleSound = () => {
    const nextMuted = !muted;
    setSoundMuted(nextMuted);
    setMuted(nextMuted);
  };

  const joinInFlightRef = useRef(false);

  // 1. Join room (persisting player id & anti-spoofing secret per browser tab via sessionStorage)
  useEffect(() => {
    if (joinInFlightRef.current) return;
    joinInFlightRef.current = true;

    const storageKey = `dethiso_player_${pin}`;
    const secretKey = `dethiso_secret_${pin}`;
    const savedId = typeof window !== "undefined" ? sessionStorage.getItem(storageKey) : null;
    const savedSecret = typeof window !== "undefined" ? sessionStorage.getItem(secretKey) : null;

    const join = async () => {
      try {
        const res = await fetch(`/api/games/rooms/${pin}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "join",
            playerId: savedId || undefined,
            playerSecret: savedSecret || undefined,
            studentStt: initialStt,
            playerName: initialName || (savedId ? "Học sinh" : `Học sinh ${Math.floor(10 + Math.random() * 90)}`),
            avatar: initialAvatar,
            baseXp: loadStudentXp(),
          }),
        });
        const data = await res.json();
        if (data.success && data.player && data.room) {
          setPlayer(data.player);
          if (Number(data.earnedScore) > 0) {
          addStudentXp(Number(data.earnedScore));
        }
        setRoom(data.room);
          const sec = typeof data.playerSecret === "string" ? data.playerSecret : savedSecret;
          if (sec) setPlayerSecret(sec);
          try {
            sessionStorage.setItem(storageKey, data.player.id);
            if (sec) sessionStorage.setItem(secretKey, sec);
          } catch {}
        } else {
          joinInFlightRef.current = false;
          setError(data.error || "Không thể tham gia phòng");
        }
      } catch {
        joinInFlightRef.current = false;
        setError("Lỗi kết nối máy chủ");
      } finally {
        setLoading(false);
      }
    };

    join();
  }, [pin, initialName, initialAvatar, initialStt]);

  // 2. Real-time updates via SSE with on-demand polling fallback (stops polling whenever SSE is healthy)
  useEffect(() => {
    if (!player) return;

    let es: EventSource | null = null;
    let fallbackTimer: NodeJS.Timeout | null = null;

    const syncRoom = (view: RoomView) => {
      setRoom(view);
      const me = view.players?.find((p) => p.id === player.id);
      if (me) {
        setPlayer(me);
        if (me.answered) setHasSubmittedThisQ(true);
      } else if (view.state === "lobby") {
        // Kicked by teacher from lobby
        try {
          sessionStorage.removeItem(`dethiso_player_${pin}`);
          sessionStorage.removeItem(`dethiso_secret_${pin}`);
        } catch {}
        setPlayer(null);
        setError("Giáo viên đã mời bạn rời khỏi phòng chờ. Vui lòng đặt tên nghiêm túc và vào lại nhé!");
      }
    };

    const stopPolling = () => {
      if (fallbackTimer) {
        clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
    };

    const startPolling = () => {
      if (fallbackTimer) return;
      fallbackTimer = setInterval(() => {
        fetch(`/api/games/rooms/${pin}`)
          .then((r) => r.json())
          .then((d) => {
            if (d.success && d.room) syncRoom(d.room);
          })
          .catch(() => {});
      }, 2200);
    };

    try {
      es = new EventSource(`/api/games/rooms/${pin}/events`);
      es.onopen = () => {
        stopPolling();
      };
      es.onmessage = (e) => {
        stopPolling();
        try {
          const view = JSON.parse(e.data) as RoomView;
          syncRoom(view);
        } catch {}
      };
      es.onerror = () => {
        // Close broken connection before switching to polling to avoid memory leak
        es?.close();
        es = null;
        startPolling();
      };
    } catch {
      startPolling();
    }

    return () => {
      es?.close();
      stopPolling();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, player?.id]);

  // Reset answers when question advances
  const currentIdx = room?.currentQuestionIndex ?? -1;
  const [prevIdx, setPrevIdx] = useState<number>(-1);
  useEffect(() => {
    if (currentIdx !== prevIdx) {
      setPrevIdx(currentIdx);
      setSelectedAnswer(null);
      setHasSubmittedThisQ(player?.answered ?? false);
      setShortAnswerInput("");
      setTfAnswers({});
      setStudentClueOpen(false);
      setPeekStemWhileWaiting(false);
    }
  }, [currentIdx, prevIdx, player?.answered]);

  // Audio, haptic & confetti transitions for student
  const prevRoomState = useRef<string | null>(null);
  useEffect(() => {
    if (!room) return;
    if (prevRoomState.current && prevRoomState.current !== room.state) {
      if (room.state === "reveal") {
        if (player?.lastCorrect) {
          playComboSfx(player.streak || 1);
          triggerHaptic("correct");
        } else {
          playSfx("wrong");
          triggerHaptic("wrong");
        }
      } else if (room.state === "question") {
        playSfx("countdown");
        triggerHaptic("tap");
      } else if (room.state === "ended") {
        playSfx("victory");
        const allPlayers = room.players ? [...room.players] : [];
        allPlayers.sort((a, b) => b.score - a.score);
        const myRank = allPlayers.findIndex((p) => p.id === player?.id) + 1;
        if (myRank <= 3 && myRank > 0) {
          launchConfetti(4000);
        }
      }
    }
    prevRoomState.current = room.state;
  }, [room, player]);

  // Countdown timer (client-side, synced with server remainingMs, pause & +time)
  const [countdown, setCountdown] = useState<number>(0);
  useEffect(() => {
    if (!room || room.state !== "question") {
      setCountdown(0);
      return;
    }
    setCountdown(Math.ceil((room.remainingMs ?? 0) / 1000));
    if (room.isPaused || room.pacingMode === "untimed" || room.timeLimitSec === 0) return;
    const interval = setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.currentQuestionIndex, room?.state, room?.isPaused, room?.remainingMs, room?.pacingMode]);

  // 4-second Anti-Insta-Guess Think Guard for VD/VDC questions
  const activeGuardQ =
    room?.pacingMode === "rush" && room.rushQuestions?.length
      ? room.rushQuestions[(player?.rushQuestionIndex ?? 0) % room.rushQuestions.length]
      : room?.question;
  const activeGuardKey =
    room?.state === "question" && activeGuardQ
      ? `${activeGuardQ.id}:${player?.rushQuestionIndex ?? room?.currentQuestionIndex}`
      : "";
  const isHardQuestion = activeGuardQ?.level === "VD" || activeGuardQ?.level === "VDC";

  useEffect(() => {
    if (!activeGuardKey || !isHardQuestion || player?.answered) {
      const clearT = setTimeout(() => setThinkGuardLeft(0), 0);
      return () => clearTimeout(clearT);
    }
    const started = Date.now();
    const initT = setTimeout(() => setThinkGuardLeft(4), 0);
    const iv = setInterval(() => {
      const rem = Math.max(0, 4 - Math.floor((Date.now() - started) / 1000));
      setThinkGuardLeft(rem);
      if (rem <= 0) clearInterval(iv);
    }, 250);
    return () => {
      clearTimeout(initT);
      clearInterval(iv);
    };
  }, [activeGuardKey, isHardQuestion, player?.answered]);

  // Submit Answer (supports both Synchronized and Blooket Time Rush)
  const handleAnswer = async (ans: unknown) => {
    const isRush = room?.pacingMode === "rush";
    if (!player || !room || room.state !== "question" || room.isPaused) return;
    if (thinkGuardLeft > 0) return;
    if (!isRush && hasSubmittedThisQ) return;

    const qIdx = isRush ? (player.rushQuestionIndex ?? 0) : room.currentQuestionIndex;
    triggerHaptic("tap");
    setSelectedAnswer(ans);
    if (!isRush) setHasSubmittedThisQ(true);

    try {
      const res = await fetch(`/api/games/rooms/${pin}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "answer",
          playerId: player.id,
          playerSecret: playerSecret || undefined,
          questionIndex: qIdx,
          answer: ans,
        }),
      });
      const data = await res.json();
      if (data.success && data.room) {
        if (typeof data.isCorrect === "boolean") {
          triggerHaptic(data.isCorrect ? "correct" : "wrong");
          if (data.isCorrect) {
            const nextStreak =
              data.room?.players?.find((p: PlayerView) => p.id === player.id)?.streak || 1;
            playComboSfx(nextStreak);
          } else {
            playSfx("wrong");
          }
        }
        if (Number(data.earnedScore) > 0) {
          addStudentXp(Number(data.earnedScore));
        }
        setRoom(data.room);
        const me = data.room.players?.find((p: PlayerView) => p.id === player.id);
        if (me) setPlayer(me);
        if (isRush) {
          setShortAnswerInput("");
          setTfAnswers({});
          setSelectedAnswer(null);
          setRushFeedback({
            isCorrect: Boolean(data.isCorrect),
            earnedScore: Number(data.earnedScore) || 0,
            explanation: data.explanation,
            correctAnswer: data.correctAnswer ? String(data.correctAnswer) : undefined,
          });
        }
      } else {
        setHasSubmittedThisQ(false);
        if (data.error) alert(data.error);
      }
    } catch (e) {
      setHasSubmittedThisQ(false);
      console.error(e);
    }
  };

  const handleOpenMysteryBox = async (boxIndex: number) => {
    if (!player || !room) return;
    try {
      const res = await fetch(`/api/games/rooms/${pin}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "open_box",
          playerId: player.id,
          playerSecret: playerSecret || undefined,
          boxIndex,
        }),
      });
      const data = await res.json();
      if (data.success && data.room) {
        playSfx("victory");
        setBoxToast(data.banner || "Đã mở Hộp Bí Ẩn!");
        if (Number(data.earnedScore) > 0) {
          addStudentXp(Number(data.earnedScore));
        }
        setRoom(data.room);
        const me = data.room.players?.find((p: PlayerView) => p.id === player.id);
        if (me) setPlayer(me);
        setTimeout(() => setBoxToast(null), 3500);
      } else if (data.error) {
        alert(data.error);
      }
    } catch {}
  };

  const handleHarvestFarmCrop = async () => {
    if (!player || !room) return;
    try {
      const res = await fetch(`/api/games/rooms/${pin}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "harvest_crop",
          playerId: player.id,
          playerSecret: playerSecret || undefined,
        }),
      });
      const data = await res.json();
      if (data.success && data.room) {
        playSfx("victory");
        if (Number(data.earnedScore) > 0) addStudentXp(Number(data.earnedScore));
        setBoxToast(data.banner || `Đã thu hoạch +${data.earnedScore}đ!`);
        setRoom(data.room);
        const me = data.room.players?.find((p: PlayerView) => p.id === player.id);
        if (me) setPlayer(me);
        setTimeout(() => setBoxToast(null), 3500);
      } else if (data.error) {
        alert(data.error);
      }
    } catch {}
  };

  const handleBuyScarecrow = async () => {
    if (!player || !room) return;
    try {
      const res = await fetch(`/api/games/rooms/${pin}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "buy_scarecrow",
          playerId: player.id,
          playerSecret: playerSecret || undefined,
        }),
      });
      const data = await res.json();
      if (data.success && data.room) {
        playSfx("correct");
        setBoxToast(data.banner || "Đã dựng Bù Nhìn Bảo Vệ!");
        setRoom(data.room);
        const me = data.room.players?.find((p: PlayerView) => p.id === player.id);
        if (me) setPlayer(me);
        setTimeout(() => setBoxToast(null), 3500);
      } else if (data.error) {
        alert(data.error);
      }
    } catch {}
  };

  const handleReelGold = async (slotIndex: number) => {
    if (!player || !room) return;
    triggerHaptic("correct");
    try {
      const res = await fetch(`/api/games/rooms/${pin}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reel_gold",
          playerId: player.id,
          playerSecret: playerSecret || undefined,
          slotIndex,
        }),
      });
      const data = await res.json();
      if (data.success && data.room) {
        playSfx("victory");
        if (Number(data.earnedScore) > 0) addStudentXp(Number(data.earnedScore));
        setBoxToast(data.banner || `Gắp trúng +${data.earnedScore}đ!`);
        setRoom(data.room);
        const me = data.room.players?.find((p: PlayerView) => p.id === player.id);
        if (me) setPlayer(me);
        setTimeout(() => setBoxToast(null), 3500);
      } else if (data.error) {
        alert(data.error);
      }
    } catch {}
  };

  const handleSendCheer = async (emojiId: CheerEmojiId) => {
    if (!player || !room) return;
    triggerHaptic("tap");
    try {
      const res = await fetch(`/api/games/rooms/${pin}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "cheer",
          playerId: player.id,
          playerSecret: playerSecret || undefined,
          emojiId,
        }),
      });
      const data = await res.json();
      if (data.success && data.room) {
        setRoom(data.room);
      }
    } catch {}
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center text-sm p-4 text-center">
        <Sparkles className="w-5 h-5 animate-spin text-amber-400 mr-2" />
        <span>Đang kết nối vào phòng thi...</span>
      </div>
    );
  }

  if (error || !room || !player) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 space-y-4 text-center">
        <div className="text-xl font-bold text-rose-400">⚠️ {error || "Phòng không tồn tại"}</div>
        <Link href="/play" className="px-5 py-2.5 rounded-xl bg-slate-800 text-xs font-semibold hover:bg-slate-700">
          Nhập lại mã PIN
        </Link>
      </div>
    );
  }

  const isRushMode = room.pacingMode === "rush";
  const currentQ: PublicQuestion | null =
    isRushMode && room.rushQuestions && room.rushQuestions.length > 0
      ? room.rushQuestions[(player.rushQuestionIndex ?? 0) % room.rushQuestions.length]
      : room.question;
  const isEliminated = (room.mode === "bomb" || room.mode === "golden_bell") && (player.lives ?? 3) <= 0;

  // ==========================================
  // VIEW: LOBBY
  // ==========================================
  if (room.state === "lobby") {
    const av = getAvatarInfo(player.avatar);
    return (
      <div className="min-h-screen bg-gradient-to-b from-indigo-950 via-slate-950 to-slate-950 text-white flex flex-col justify-between p-6 text-center select-none">
        <div className="flex items-center justify-between text-xs text-indigo-300 font-mono">
          <span className="font-bold">MÃ PIN: {pin}</span>
          <button
            type="button"
            onClick={toggleSound}
            className="p-2 rounded-xl bg-slate-900 border border-indigo-500/40 text-indigo-300 hover:text-white transition-colors cursor-pointer"
            title={muted ? "Bật âm thanh" : "Tắt âm thanh"}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
          </button>
        </div>

        <div className="space-y-5 my-auto">
          <div className={`w-28 h-28 rounded-3xl bg-gradient-to-tr ${av.color} mx-auto flex items-center justify-center text-6xl shadow-2xl shadow-indigo-500/30 animate-bounce duration-1000`}>
            {av.emoji}
          </div>

          <div className="space-y-2">
            <h2 className="text-3xl font-black text-white">{player.name}</h2>
            <div className="inline-block px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-xs text-amber-300 font-bold">
              {av.name} · {av.desc}
            </div>
            <p className="text-sm text-emerald-400 font-black flex items-center justify-center gap-2 pt-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
              <span>Bạn đã vào phòng!</span>
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-900/90 border border-indigo-500/30 text-xs text-indigo-200 max-w-xs mx-auto leading-relaxed shadow-lg">
            👀 Thấy tên mình trên màn hình máy chiếu của Thầy/Cô chưa? Hãy quan sát máy chiếu để sẵn sàng trả lời!
          </div>

          {room.teamMode && (
            <div className="max-w-xs mx-auto p-3.5 rounded-2xl bg-slate-900/95 border border-amber-500/40 space-y-2.5 text-left">
              <div className="text-xs font-black text-amber-300 text-center uppercase tracking-wider">
                🚩 Chọn Tổ thi đấu của em:
              </div>
              <div className="grid grid-cols-2 gap-2">
                {([
                  { id: "team_1", label: "🔴 Tổ 1 (Đỏ)", cls: "border-rose-500 bg-rose-950/60 text-rose-200" },
                  { id: "team_2", label: "🔵 Tổ 2 (Xanh)", cls: "border-blue-500 bg-blue-950/60 text-blue-200" },
                  { id: "team_3", label: "🟡 Tổ 3 (Vàng)", cls: "border-amber-500 bg-amber-950/60 text-amber-200" },
                  { id: "team_4", label: "🟣 Tổ 4 (Tím)", cls: "border-purple-500 bg-purple-950/60 text-purple-200" },
                ] as const).map((t) => {
                  const active = player.teamId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await fetch(`/api/games/rooms/${pin}`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              action: "join",
                              playerId: player.id,
                              playerSecret: playerSecret || undefined,
                              playerName: player.name,
                              avatar: player.avatar,
                              studentStt: player.studentStt,
                              teamId: t.id,
                            }),
                          });
                          const d = await res.json();
                          if (d.success && d.player && d.room) {
                            setPlayer(d.player);
                            setRoom(d.room);
                          }
                        } catch {}
                      }}
                      className={`py-2 px-2.5 rounded-xl border-2 text-xs font-black transition cursor-pointer ${
                        active ? `${t.cls} ring-2 ring-white` : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500"
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3-Class RPG Role Selector in Lobby when mode === "arena" */}
          {room.mode === "arena" && (
            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-rose-500/40 space-y-2 max-w-sm mx-auto text-left">
              <div className="text-xs font-black text-rose-300 text-center">
                ⚔️ Chọn Hệ Nhập Vai Công Kích Boss:
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(["warrior", "mage", "healer"] as RpgClassId[]).map((cid) => {
                  const role = RPG_CLASSES[cid];
                  const active = (player.rpgClass || "warrior") === cid;
                  return (
                    <button
                      key={cid}
                      type="button"
                      onClick={async () => {
                        triggerHaptic("tap");
                        try {
                          const res = await fetch(`/api/games/rooms/${pin}`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              action: "join",
                              playerId: player.id,
                              playerSecret: playerSecret || undefined,
                              playerName: player.name,
                              avatar: player.avatar,
                              rpgClass: cid,
                            }),
                          });
                          const d = await res.json();
                          if (d.success && d.player && d.room) {
                            setPlayer(d.player);
                            setRoom(d.room);
                          }
                        } catch {}
                      }}
                      className={`p-2 rounded-xl border-2 text-center transition cursor-pointer ${
                        active
                          ? `${role.cls} ring-2 ring-amber-300`
                          : "border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      <div className="text-xl leading-none">{role.icon}</div>
                      <div className="text-[11px] font-black mt-1">{role.name}</div>
                    </button>
                  );
                })}
              </div>
              <div className="text-[11px] text-amber-200 font-semibold text-center pt-0.5">
                {RPG_CLASSES[player.rpgClass || "warrior"].desc}
              </div>
            </div>
          )}

          {/* 3-Tower Specialty Selector in Lobby when mode === "tower_defense" */}
          {room.mode === "tower_defense" && (
            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-cyan-500/40 space-y-2 max-w-sm mx-auto text-left">
              <div className="text-xs font-black text-cyan-300 text-center">
                🏰 Chọn Hệ Pháo Đài Thủ Thành:
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(["ice", "fire", "lightning"] as TowerKind[]).map((tid) => {
                  const tk = TOWER_KINDS[tid];
                  const active = (player.towerKind || "ice") === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      onClick={async () => {
                        triggerHaptic("tap");
                        try {
                          const res = await fetch(`/api/games/rooms/${pin}`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              action: "join",
                              playerId: player.id,
                              playerSecret: playerSecret || undefined,
                              playerName: player.name,
                              avatar: player.avatar,
                              towerKind: tid,
                            }),
                          });
                          const d = await res.json();
                          if (d.success && d.player && d.room) {
                            setPlayer(d.player);
                            setRoom(d.room);
                          }
                        } catch {}
                      }}
                      className={`p-2 rounded-xl border-2 text-center transition cursor-pointer ${
                        active
                          ? `${tk.cls} ring-2 ring-amber-300`
                          : "border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      <div className="text-xl leading-none">{tk.icon}</div>
                      <div className="text-[11px] font-black mt-1">{tk.name.replace("Tháp ", "")}</div>
                    </button>
                  );
                })}
              </div>
              <div className="text-[11px] text-amber-200 font-semibold text-center pt-0.5">
                {TOWER_KINDS[player.towerKind || "ice"].desc}
              </div>
            </div>
          )}

          {/* Student Level Badge & Quick Cheer Reaction Bar */}
          <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-emerald-500/40 space-y-2.5 max-w-sm mx-auto">
            <div className="flex items-center justify-between text-xs">
              <span className="font-black text-emerald-300">
                {player.levelIcon || "🌱"} Cấp {player.level ?? 1} · {player.levelTitle || "Tân Binh"}
              </span>
              <span className="text-[11px] text-slate-400">Thả cảm xúc lên Tivi:</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {CHEER_EMOJIS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSendCheer(c.id)}
                  className="py-2 rounded-xl bg-slate-950 hover:bg-indigo-950 border border-slate-800 hover:border-amber-400 text-center transition active:scale-95 cursor-pointer"
                >
                  <div className="text-lg leading-none">{c.emoji}</div>
                  <div className="text-[10px] font-bold text-slate-300 mt-1">{c.label}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Student Lobby How-To-Play Card */}
          {(() => {
            const info = getGameCatalogItem(room.mode);
            return (
              <div className="p-4 rounded-2xl bg-slate-900/90 border border-indigo-500/40 text-left space-y-2 max-w-sm mx-auto">
                <div className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                  <span>📖 Cách chơi: {info.icon} {info.shortName}</span>
                </div>
                <ol className="space-y-1 text-xs text-slate-200 list-decimal list-inside leading-relaxed">
                  {info.howToPlay.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
                <div className="text-[11px] font-semibold text-indigo-300 pt-1">
                  💡 {info.proTip}
                </div>
              </div>
            );
          })()}
        </div>

        <div className="text-[11px] text-indigo-400/80">
          Lớp Học Số · Đấu trường Toán THPT tương tác
        </div>
      </div>
    );
  }

  // ==========================================
  // VIEW: REVEAL
  // ==========================================
  if (room.state === "reveal") {
    const isCorrect = player.lastCorrect ?? false;
    const earned = player.lastEarned ?? 0;
    const allPlayers: PlayerView[] = room.players ? [...room.players] : [];
    allPlayers.sort((a, b) => b.score - a.score);
    const myRank = allPlayers.findIndex((p) => p.id === player.id) + 1;
    const correctOpt = typeof room.correct === "string" ? room.correct : null;

    return (
      <div className={`min-h-screen text-white flex flex-col justify-between p-6 text-center select-none transition-all duration-500 ${
        isCorrect 
          ? "bg-gradient-to-b from-emerald-600 via-emerald-800 to-slate-950" 
          : "bg-gradient-to-b from-rose-600 via-rose-900 to-slate-950"
      }`}>
        <div className="flex items-center justify-between text-xs opacity-90 font-mono">
          <span className="font-bold">CÂU {room.currentQuestionIndex + 1} / {room.totalQuestions}</span>
          <button
            type="button"
            onClick={toggleSound}
            className="p-1.5 rounded-lg bg-black/20 hover:bg-black/40 transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>

        <div className="space-y-4 my-auto animate-in zoom-in-75 duration-300">
          <div className={`w-28 h-28 rounded-full mx-auto flex items-center justify-center text-5xl shadow-2xl ${
            isCorrect ? "bg-white text-emerald-600" : "bg-white text-rose-600"
          }`}>
            {isCorrect ? <Check className="w-16 h-16 stroke-[3.5]" /> : <X className="w-16 h-16 stroke-[3.5]" />}
          </div>

          <div className="space-y-2">
            <h2 className="text-4xl font-black tracking-tight drop-shadow-md">
              {isCorrect ? "CHÍNH XÁC! 🎉" : "CHƯA ĐÚNG RỒI! 😢"}
            </h2>

            {isCorrect ? (
              <div className="space-y-2">
                <div className="text-lg font-black text-amber-300 flex items-center justify-center gap-2 drop-shadow">
                  <Flame className="w-5 h-5 fill-amber-300 text-amber-400" />
                  <span>+{earned} ĐIỂM (Chuỗi 🔥 ×{player.streak})</span>
                </div>
                {room.mode === "cyber_gates" && (
                  <div className="p-3 rounded-2xl bg-emerald-900/80 border border-amber-400/60 max-w-xs mx-auto space-y-1">
                    <div className="text-xs font-extrabold text-amber-300">
                      🔑 +1 Chìa Khóa Vàng &amp; Mảnh Khiên ({player.crops}/5)
                    </div>
                    <div className="text-[11px] text-emerald-100 font-semibold">
                      {getCyberGateStageMeta(room.examId, room.currentQuestionIndex).ruleCode}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {correctOpt && (
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/20 backdrop-blur-md text-white text-sm font-bold">
                    <span>Đáp án đúng:</span>
                    <span className="font-mono text-amber-300 font-black text-base">
                      {correctOpt}
                    </span>
                  </div>
                )}
                <p className="text-xs opacity-90 max-w-xs mx-auto">
                  {room.mode === "bomb"
                    ? "💥 Bạn bị nổ bom và mất 1 tim!"
                    : room.mode === "golden_bell"
                    ? "🔔 Bạn rời sàn thi đấu — chờ Thầy/Cô tung Phao Cứu Trợ!"
                    : "Đừng nản lòng, hãy tập trung bứt phá ở câu tiếp theo!"}
                </p>
              </div>
            )}
          </div>

          {/* Farm Harvest & Scarecrow Panel on Reveal */}
          {room.mode === "farm" && (() => {
            const stage = Math.min(4, Math.max(0, player.cropStage ?? 0)) as 0 | 1 | 2 | 3 | 4;
            const crop = FARM_CROP_TIERS[stage];
            const weather = FARM_WEATHER_INFO[room.farmWeather || "sunny"];
            const yieldPts = crop.harvestValue * (room.farmWeather === "golden_rain" ? 2 : 1);
            return (
              <div className="p-4 rounded-2xl bg-emerald-950/90 border-2 border-emerald-400/70 max-w-sm mx-auto space-y-2.5 text-left">
                <div className="flex items-center justify-between text-xs font-black text-emerald-200">
                  <span>🌾 Ruộng của em: {crop.icon} {crop.name}</span>
                  <span>{player.hasScarecrow ? "🎎 Có Bù Nhìn" : ""}</span>
                </div>
                <div className="text-[11px] text-amber-200 font-semibold">
                  {weather.icon} {weather.name} · {crop.nextHint}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={stage === 0}
                    onClick={handleHarvestFarmCrop}
                    className="py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-slate-950 font-black text-xs cursor-pointer"
                  >
                    Thu hoạch +{yieldPts}đ
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(player.hasScarecrow) || player.score < SCARECROW_COST}
                    onClick={handleBuyScarecrow}
                    className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-emerald-400/50 disabled:opacity-40 text-emerald-200 font-bold text-xs cursor-pointer"
                  >
                    {player.hasScarecrow ? "🎎 Đã bảo vệ" : `🎎 Bù Nhìn (${SCARECROW_COST}đ)`}
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Gold Miner Swinging Claw on Student Phone during Reveal */}
          {room.mode === "gold_miner" && (player.pendingHooks ?? 0) > 0 && (
            <GoldMinerClawWidget pendingHooks={player.pendingHooks ?? 0} onReel={handleReelGold} />
          )}

          {/* Mystery Box Picker on Student Phone if earned */}
          {room.mode === "mystery_box" && (player.pendingBoxOpens ?? 0) > 0 && room.mysteryBoxes && (
            <div className="p-4 rounded-2xl bg-purple-950/90 border-2 border-amber-400 max-w-sm mx-auto space-y-2.5 text-left">
              <div className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                <Gift className="w-4 h-4" />
                <span>🎁 Em có {player.pendingBoxOpens} lượt mở Hộp Bí Ẩn! Chạm chọn 1 hộp:</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {room.mysteryBoxes.map((b) => (
                  <button
                    key={b.index}
                    type="button"
                    disabled={b.opened}
                    onClick={() => handleOpenMysteryBox(b.index)}
                    className={`py-2 rounded-xl text-xs font-black border ${
                      b.opened
                        ? "bg-slate-900 border-slate-800 text-slate-600"
                        : "bg-gradient-to-br from-purple-600 to-indigo-600 border-amber-300 text-white cursor-pointer active:scale-95"
                    }`}
                  >
                    {b.opened ? "Đã mở" : `#${b.index + 1}`}
                  </button>
                ))}
              </div>
            </div>
          )}

          {boxToast && (
            <div className="p-3 rounded-xl bg-amber-500 text-slate-950 text-xs font-black max-w-xs mx-auto">
              {boxToast}
            </div>
          )}

          {/* KaTeX [HDG] Explanation directly on student phone */}
          {room.explanation && (
            <div className={`p-4 rounded-2xl bg-slate-950/90 border border-white/20 max-w-md mx-auto text-left space-y-1.5 overflow-x-auto ${fontCls.explanation}`}>
              <div className="text-xs font-black text-amber-300 uppercase tracking-wider">💡 Hướng dẫn giải chi tiết:</div>
              <div className="text-slate-100 whitespace-pre-wrap break-words">
                <MathText content={room.explanation} />
              </div>
            </div>
          )}

          {/* Rank & Score Banner (with Kahoot-style rank-gap motivation) */}
          <div className="p-4 rounded-2xl bg-black/40 border border-white/20 max-w-xs mx-auto space-y-1.5 backdrop-blur-md shadow-xl">
            <div className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center justify-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber-300" />
              <span>Đang xếp Hạng #{myRank} trên {allPlayers.length} bạn</span>
            </div>
            <div className="text-xs font-mono font-bold text-slate-200">
              Tổng điểm hiện tại: <span className="text-amber-300 text-base">{player.score}</span> điểm
            </div>
            {myRank === 1 && allPlayers.length > 1 && (
              <div className="text-[11px] font-bold text-emerald-300 pt-1">
                👑 Đang dẫn đầu! Hơn #{2} ({allPlayers[1].name}) +{player.score - allPlayers[1].score}đ
              </div>
            )}
            {myRank > 1 && allPlayers[myRank - 2] && (
              <div className="text-[11px] font-bold text-sky-300 pt-1">
                🔥 Còn {Math.max(1, allPlayers[myRank - 2].score - player.score)}đ để vượt #{myRank - 1} ({allPlayers[myRank - 2].name})!
              </div>
            )}
          </div>
        </div>

        <div className="text-xs opacity-75 animate-pulse font-medium">
          Quan sát máy chiếu để xem bảng xếp hạng cả lớp...
        </div>
      </div>
    );
  }

  // ==========================================
  // VIEW: ENDED — Student Personal Achievement Card + XP Bar + Top 5 + Solo Retry
  // ==========================================
  if (room.state === "ended") {
    const allPlayers: PlayerView[] = room.players ? [...room.players] : [];
    allPlayers.sort((a, b) => b.score - a.score);
    const myIdx = allPlayers.findIndex((p) => p.id === player.id);
    const myRank = myIdx >= 0 ? myIdx + 1 : 0;
    const abovePlayer = myIdx > 0 ? allPlayers[myIdx - 1] : null;
    const mastery = computePlayerMastery(
      player.correctCount ?? 0,
      player.answeredCount ?? 0,
      room.totalQuestions,
      room.pacingMode
    );
    const lvlInfo = computeStudentLevel(loadStudentXp());
    const peakStreak = player.maxStreak ?? player.streak ?? 0;

    return (
      <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(245,158,11,0.16),_transparent_55%),linear-gradient(to_bottom,#0f172a,#020617)] text-white flex flex-col justify-between p-4 sm:p-6 space-y-5">
        <div className="max-w-md mx-auto w-full space-y-4 my-auto">
          {/* Personal Achievement Certificate Card */}
          <div className="p-5 rounded-3xl bg-slate-900/95 border-2 border-amber-400/50 shadow-2xl space-y-4 text-center">
            <div className="flex items-center justify-between text-xs">
              <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 font-black text-amber-300">
                {myRank === 1 ? "🥇 QUÁN QUÂN" : myRank === 2 ? "🥈 Á QUÂN" : myRank === 3 ? "🥉 HẠNG BA" : `HẠNG #${myRank || "-"} / ${allPlayers.length}`}
              </span>
              <span className={`px-2.5 py-1 rounded-full border font-black ${mastery.gradeCls}`}>
                Xếp loại: {mastery.grade}
              </span>
            </div>

            <div className="space-y-1">
              <div className="text-3xl">{getAvatarInfo(player.avatar).emoji}</div>
              <h2 className="text-xl font-black text-white">{player.name}</h2>
              <p className="text-[11px] text-slate-400 truncate">{room.examTitle}</p>
            </div>

            {/* Dual Metrics: Game Score vs 10-Point Academic Score */}
            <div className="grid grid-cols-3 gap-2">
              <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Điểm Thi Đấu</div>
                <div className="text-lg font-black font-mono text-amber-300 mt-0.5">{player.score}</div>
              </div>
              <div className="p-3 rounded-2xl bg-emerald-950/60 border border-emerald-500/40">
                <div className="text-[10px] font-bold text-emerald-300 uppercase">Thang 10</div>
                <div className="text-lg font-black font-mono text-emerald-200 mt-0.5">{mastery.score10}</div>
                <div className="text-[10px] text-emerald-300/80">
                  {player.correctCount}/{mastery.denom} ({mastery.accuracyPct}%)
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Chuỗi Đỉnh</div>
                <div className="text-lg font-black font-mono text-orange-300 mt-0.5">🔥 ×{peakStreak}</div>
              </div>
            </div>

            {/* Persistent RPG Level & XP Progress Bar */}
            <div className="p-3 rounded-2xl bg-indigo-950/50 border border-indigo-500/30 text-left space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-indigo-200">
                  {lvlInfo.icon} Cấp {lvlInfo.level} · {lvlInfo.title}
                </span>
                <span className="font-mono text-[11px] text-amber-300">
                  {lvlInfo.totalXp} / {lvlInfo.nextLevelXp} XP
                </span>
              </div>
              <div className="h-2 w-full bg-slate-950 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-amber-300 rounded-full transition-all duration-700"
                  style={{ width: `${lvlInfo.progressPct}%` }}
                />
              </div>
            </div>

            {abovePlayer && (
              <div className="text-xs font-semibold text-amber-200">
                🚀 Chỉ cách #{myRank - 1} ({abovePlayer.name}) đúng{" "}
                <strong>{Math.max(1, abovePlayer.score - player.score)} điểm</strong> — bứt phá ở tiết sau nhé!
              </div>
            )}
          </div>

          {/* Class Top 5 Mini Leaderboard */}
          {allPlayers.length > 0 && (
            <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-2">
              <div className="text-xs font-black uppercase tracking-wider text-slate-300 text-left">
                🏆 Bảng Vàng Top 5 Lớp:
              </div>
              <div className="space-y-1.5">
                {allPlayers.slice(0, 5).map((p, idx) => {
                  const isMe = p.id === player.id;
                  const pm = computePlayerMastery(
                    p.correctCount ?? 0,
                    p.answeredCount ?? 0,
                    room.totalQuestions,
                    room.pacingMode
                  );
                  return (
                    <div
                      key={p.id}
                      className={`px-3 py-2 rounded-xl border flex items-center justify-between text-xs ${
                        isMe
                          ? "bg-amber-500/15 border-amber-400 text-amber-100 font-bold"
                          : "bg-slate-950/70 border-slate-800 text-slate-200"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-5 font-black">
                          {idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`}
                        </span>
                        <span>{getAvatarInfo(p.avatar).emoji}</span>
                        <span className="truncate">{p.name}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 font-mono">
                        <span className="text-[11px] text-emerald-300">{pm.score10}đ</span>
                        <span className="text-amber-300 font-bold">{p.score}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Action Buttons: Solo 24/7 Redemption Practice + Join Another Room */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {room.examId && (
              <Link
                href={`/play/solo/${room.examId}?mode=${room.mode}`}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-black text-xs uppercase tracking-wider text-center shadow-lg"
              >
                🎯 Ôn lại đề này 24/7
              </Link>
            )}
            <Link
              href="/play"
              className="w-full py-3.5 px-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs uppercase tracking-wider text-center"
            >
              Vào phòng PIN khác
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // VIEW: ELIMINATED (Bomb / Golden Bell)
  // ==========================================
  if (isEliminated) {
    const isGoldenBell = room.mode === "golden_bell";
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col justify-between p-6 text-center space-y-4">
        <div className={`text-xs font-bold uppercase tracking-widest ${isGoldenBell ? "text-amber-400" : "text-rose-400"}`}>
          {isGoldenBell ? "Rung chuông vàng" : "Gỡ bom sinh tử"}
        </div>
        <div className="space-y-4 my-auto">
          <div className="text-6xl animate-bounce">{isGoldenBell ? "🔔" : "💥"}</div>
          <h2 className={`text-2xl font-black ${isGoldenBell ? "text-amber-400" : "text-rose-400"}`}>
            {isGoldenBell ? "BẠN ĐÃ BỊ LOẠI!" : "BẠN ĐÃ HẾT TIM!"}
          </h2>
          <p className="text-xs text-slate-400 max-w-xs mx-auto">
            {isGoldenBell
              ? "Em trả lời sai và rời sân đấu. Hãy nhìn lên màn hình cổ vũ các bạn còn lại!"
              : "Em đã bị nổ bom 3 lần. Giờ hãy nhìn lên màn hình cổ vũ các bạn còn lại nhé!"}
          </p>
          <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 text-xs font-mono text-amber-300">
            Điểm tích lũy: {player.score} điểm
          </div>

          {/* Spectator Practice Mode while waiting for Phao Cứu Trợ */}
          {currentQ && currentQ.type === "multiple_choice" && (
            <div className="p-3.5 rounded-2xl bg-slate-900/95 border border-indigo-500/40 text-left space-y-2.5 max-w-sm mx-auto">
              <div className="text-[11px] font-black text-indigo-300 uppercase tracking-wider">
                👀 Khán giả Luyện tập (Chờ Phao Cứu Trợ)
              </div>
              <div className={`text-white font-medium break-words overflow-x-auto ${fontCls.option}`}>
                <MathText content={currentQ.text} />
              </div>
              <div className="grid grid-cols-4 gap-2">
                {(["A", "B", "C", "D"] as const).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setSpectatorPick(`${room.currentQuestionIndex}:${ch}`)}
                    className={`py-2 rounded-xl font-black text-sm border transition cursor-pointer ${
                      spectatorPick === `${room.currentQuestionIndex}:${ch}`
                        ? "bg-amber-500 border-amber-300 text-slate-950"
                        : "bg-slate-950 border-slate-700 text-slate-200 hover:border-indigo-400"
                    }`}
                  >
                    {ch}
                  </button>
                ))}
              </div>
              {spectatorPick?.startsWith(`${room.currentQuestionIndex}:`) && (
                <div className="text-[11px] text-amber-300 font-semibold">
                  Em dự đoán đáp án <strong>{spectatorPick.split(":")[1]}</strong> — cùng xem đáp án trên Tivi nhé!
                </div>
              )}
            </div>
          )}

          {/* Live leaderboard for spectators */}
          <div className="mt-4 max-w-xs mx-auto space-y-1.5 max-h-48 overflow-y-auto">
            {room.players
              .filter((p) => (p.lives ?? 0) > 0)
              .sort((a, b) => b.score - a.score)
              .map((p, i) => (
                <div key={p.id} className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs">
                  <span className="text-slate-400 font-bold">#{i + 1}</span>
                  <span className="text-slate-200 font-semibold flex-1 text-left ml-2 truncate">{p.name}</span>
                  <span className="font-mono text-amber-300">{p.score} đ</span>
                </div>
              ))}
          </div>
        </div>
        <div className="text-[11px] text-slate-600">Khảo Thí Số · Chế độ khán giả</div>
      </div>
    );
  }

  // ==========================================
  // VIEW: QUESTION (Gameplay Answering)
  // ==========================================
  // timerPct/timerColor computed from top-level countdown state
  const timerPct = room.timeLimitSec > 0 ? (countdown / room.timeLimitSec) * 100 : 0;
  const timerColor = timerPct > 50 ? "bg-emerald-500" : timerPct > 25 ? "bg-amber-500" : "bg-rose-500";
  const isFrozen = Boolean(player.frozenUntil && room.serverNow < player.frozenUntil);

  const POWERUP_META: Record<string, { label: string; cls: string }> = {
    double: { label: "⚡ Kích hoạt Nhân đôi ×2", cls: "from-amber-500 to-orange-600 text-slate-950" },
    shield: { label: "🛡️ Bật Khiên Bảo Vệ", cls: "from-cyan-500 to-blue-600 text-white" },
    steal_15: { label: "🏴‍☠️ Cướp 15% điểm Top 1", cls: "from-rose-500 to-pink-600 text-white" },
    freeze: { label: "❄️ Đóng băng Top 1 (5s)", cls: "from-sky-400 to-indigo-600 text-white" },
  };

  const handleActivatePowerUp = async () => {
    if (!player.powerUp) return;
    try {
      const res = await fetch(`/api/games/rooms/${pin}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "use_powerup", playerId: player.id, playerSecret: playerSecret || undefined }),
      });
      const data = await res.json();
      if (data.success && data.room) {
        if (Number(data.earnedScore) > 0) {
          addStudentXp(Number(data.earnedScore));
        }
        setRoom(data.room);
        const me = data.room.players?.find((p: PlayerView) => p.id === player.id);
        if (me) setPlayer(me);
        setBoxToast(data.banner || "Đã kích hoạt vật phẩm!");
        setTimeout(() => setBoxToast(null), 3500);
        playSfx("correct");
      }
    } catch {}
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col justify-between p-4 space-y-4 select-none relative">
      {isFrozen && (
        <div className="fixed inset-0 z-50 bg-sky-950/85 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center space-y-3">
          <div className="text-6xl animate-bounce">❄️</div>
          <div className="text-2xl font-black text-sky-200">EM ĐANG BỊ ĐÓNG BĂNG!</div>
          <p className="text-xs text-sky-300">Đối thủ vừa tung kỹ năng đóng băng em trong 5 giây...</p>
        </div>
      )}

      {player.powerUp && POWERUP_META[player.powerUp] && (
        <button
          type="button"
          onClick={handleActivatePowerUp}
          className={`w-full py-2.5 px-4 rounded-2xl bg-gradient-to-r ${POWERUP_META[player.powerUp].cls} font-black text-xs shadow-lg animate-pulse cursor-pointer flex flex-col items-center justify-center gap-0.5`}
        >
          <span className="flex items-center gap-1.5 uppercase tracking-wider">
            <Sparkles className="w-4 h-4" />
            <span>{POWERUP_META[player.powerUp].label} (Bấm dùng ngay!)</span>
          </span>
          {POWERUP_INFO[player.powerUp] && (
            <span className="text-[11px] font-semibold opacity-90 normal-case">
              {POWERUP_INFO[player.powerUp].desc}
            </span>
          )}
        </button>
      )}

      {boxToast && (
        <div className="p-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black text-center">
          {boxToast}
        </div>
      )}
      {/* Top Status Bar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-bold pb-2 border-b border-slate-800">
          <div className="flex items-center gap-1.5">
            <span className="text-amber-400">
              Câu {isRushMode ? (player.rushQuestionIndex ?? 0) + 1 : room.currentQuestionIndex + 1} / {room.totalQuestions}
            </span>
            {room.stageLevel && (
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${room.stageLevel.badgeCls}`}>
                {room.stageLevel.icon} {room.stageLevel.shortLabel}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {/* Mode-specific HUD */}
            {room.mode === "tower_defense" && (
              <span className="text-cyan-300 font-bold text-xs flex items-center gap-1">
                <span>{TOWER_KINDS[player.towerKind || "ice"].icon}</span>
                <span>{TOWER_TIERS[Math.min(4, Math.max(0, player.towerTier ?? 0)) as 0 | 1 | 2 | 3 | 4].icon}</span>
              </span>
            )}
            {room.mode === "gold_miner" && (
              <span className="text-amber-300 font-bold text-xs">
                ⛏️ {player.pendingHooks ?? 0} móc
              </span>
            )}
            {room.mode === "farm" && (
              <span className="text-emerald-300 font-bold text-xs flex items-center gap-1">
                <span>{FARM_CROP_TIERS[Math.min(4, Math.max(0, player.cropStage ?? 0)) as 0 | 1 | 2 | 3 | 4].icon}</span>
                {player.hasScarecrow && <span>🎎</span>}
              </span>
            )}
            {room.mode === "bomb" && (
              <span className="flex items-center text-rose-400">
                {Array.from({ length: player.lives ?? 3 }).map((_, i) => (
                  <Heart key={i} className="w-3.5 h-3.5 fill-rose-500 inline" />
                ))}
              </span>
            )}
            {room.mode === "golden_bell" && (
              <span className="text-amber-400 font-bold">🔔 {player.lives ?? 1} mạng</span>
            )}
            {room.mode === "mystery_box" && (
              <span className="text-purple-300 font-bold text-xs flex items-center gap-1">
                {player.hasShield && <Shield className="w-3.5 h-3.5 text-cyan-400" />}
                <span>🎁 {player.pendingBoxOpens ?? 0}</span>
              </span>
            )}
            {room.mode === "race" && (
              <span className="text-blue-400 font-bold text-xs">🏎️ {player.score} km/h</span>
            )}
            {room.mode === "cyber_gates" && (
              <CyberShieldTray unlockedCount={player.crops ?? 0} totalGates={Math.min(5, room.totalQuestions)} />
            )}
            <button
              type="button"
              onClick={cycleFont}
              className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:text-white text-[11px] font-extrabold cursor-pointer"
              title="Đổi cỡ chữ hiển thị (A / A+ / A++)"
              aria-label="Đổi cỡ chữ"
            >
              {fontCls.label}
            </button>
            <button
              type="button"
              onClick={toggleSound}
              className="p-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-400 hover:text-white"
              title={muted ? "Bật âm thanh" : "Tắt âm thanh"}
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5 text-amber-400" />}
            </button>
            <span className="text-slate-300 flex items-center gap-1">
              <span className="text-[10px] text-emerald-300 font-black">Lv.{player.level ?? 1}</span>
              <span>{player.name}</span>
            </span>
            <span className="font-mono text-amber-300 bg-slate-900 px-2 py-0.5 rounded-md border border-slate-800">
              {player.score} đ
            </span>
          </div>
        </div>

        {/* Countdown Timer Bar */}
        <div className="flex items-center gap-2">
          <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-1000 ${timerColor}`}
              style={{ width: `${timerPct}%` }}
            />
          </div>
          <span className={`text-xs font-black font-mono min-w-10 text-right ${room.isPaused ? "text-amber-400" : countdown <= 5 ? "text-rose-400 animate-pulse" : "text-slate-300"}`}>
            {room.pacingMode === "untimed" || room.timeLimitSec === 0
              ? "∞"
              : room.isPaused
              ? "⏸️"
              : `${countdown}s`}
          </span>
        </div>

        {room.isPaused && (
          <div className="p-2.5 rounded-xl bg-amber-950/80 border border-amber-500 text-amber-200 text-xs font-bold text-center">
            ⏸️ Giáo viên đang tạm dừng đồng hồ để giải thích — chờ mở lại nhé!
          </div>
        )}

        {/* Psychological Boost Pills: Comeback Star x1.5 & Fever Streak 3+ */}
        {player.comebackReady && (
          <div className="px-3 py-2 rounded-xl bg-gradient-to-r from-indigo-950 to-purple-950 border border-amber-400/70 text-amber-200 text-xs font-bold flex items-center justify-between">
            <span>🛟 Ngôi Sao Khích Lệ đang bật: Đúng câu này được ×1.5 điểm!</span>
            <span>⭐ ×1.5</span>
          </div>
        )}
        {player.feverActive && !player.comebackReady && (
          <div className="px-3 py-2 rounded-xl bg-gradient-to-r from-orange-950 to-rose-950 border border-orange-400/70 text-orange-200 text-xs font-bold flex items-center justify-between">
            <span>🔥 Hào Quang Chuỗi Lửa ×{player.streak}: Cộng nóng +40đ mỗi câu đúng!</span>
            <span>🔥 FEVER</span>
          </div>
        )}

        {/* Farm quick harvest bar during Gameplay (especially useful in Rush or Golden Rain!) */}
        {room.mode === "farm" && (player.cropStage ?? 0) > 0 && (() => {
          const stage = Math.min(4, Math.max(0, player.cropStage ?? 0)) as 0 | 1 | 2 | 3 | 4;
          const crop = FARM_CROP_TIERS[stage];
          const yieldPts = crop.harvestValue * (room.farmWeather === "golden_rain" ? 2 : 1);
          return (
            <div className="p-2.5 rounded-2xl bg-emerald-950/85 border border-emerald-500/50 flex items-center justify-between gap-2 text-xs">
              <div className="truncate font-bold text-emerald-200">
                {crop.icon} {crop.name} {room.farmWeather === "golden_rain" ? "· 🌧️ Mưa Vàng ×2!" : ""}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {!player.hasScarecrow && player.score >= SCARECROW_COST && (
                  <button
                    type="button"
                    onClick={handleBuyScarecrow}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 border border-emerald-400/40 text-[11px] font-bold text-emerald-200 cursor-pointer"
                  >
                    🎎 Bù Nhìn
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleHarvestFarmCrop}
                  className="px-3 py-1 rounded-lg bg-amber-500 text-slate-950 font-black text-[11px] cursor-pointer"
                >
                  Thu hoạch +{yieldPts}đ
                </button>
              </div>
            </div>
          );
        })()}

        {/* In Rush mode, let student drop Gold Miner Claw right away when earned */}
        {isRushMode && room.mode === "gold_miner" && (player.pendingHooks ?? 0) > 0 && (
          <GoldMinerClawWidget pendingHooks={player.pendingHooks ?? 0} onReel={handleReelGold} compact />
        )}

        {/* In Rush mode, let student open Mystery Box right away when earned */}
        {isRushMode && room.mode === "mystery_box" && (player.pendingBoxOpens ?? 0) > 0 && room.mysteryBoxes && (
          <div className="p-3 rounded-2xl bg-purple-950/90 border border-amber-400 space-y-2">
            <div className="text-xs font-black text-amber-300">
              🎁 Có {player.pendingBoxOpens} lượt mở Hộp Bí Ẩn! Chọn ngay:
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {room.mysteryBoxes.slice(0, 8).map((b) => (
                <button
                  key={b.index}
                  type="button"
                  disabled={b.opened}
                  onClick={() => handleOpenMysteryBox(b.index)}
                  className={`py-1.5 rounded-lg text-[11px] font-black border ${
                    b.opened
                      ? "bg-slate-900 border-slate-800 text-slate-600"
                      : "bg-purple-600 border-amber-300 text-white cursor-pointer"
                  }`}
                >
                  {b.opened ? "Xong" : `Hộp #${b.index + 1}`}
                </button>
              ))}
            </div>
          </div>
        )}

        {isRushMode && rushFeedback && (
          <div
            onClick={() => setRushFeedback(null)}
            className={`p-2.5 rounded-xl border text-xs flex items-center justify-between cursor-pointer ${
              rushFeedback.isCorrect
                ? "bg-emerald-950/80 border-emerald-500 text-emerald-200"
                : "bg-rose-950/80 border-rose-500 text-rose-200"
            }`}
          >
            <span className="font-bold">
              {rushFeedback.isCorrect
                ? `✓ Chính xác! +${rushFeedback.earnedScore}đ`
                : `✕ Chưa đúng${rushFeedback.correctAnswer ? ` (ĐA: ${rushFeedback.correctAnswer})` : ""}`}
            </span>
            <span className="text-[10px] opacity-75">Tiếp tục câu kế →</span>
          </div>
        )}
      </div>

      {/* When answer submitted: waiting state */}
      {hasSubmittedThisQ ? (
        <div className="my-auto w-full max-w-md mx-auto text-center space-y-4 animate-in fade-in-50 duration-200">
          <div className="w-24 h-24 rounded-3xl bg-indigo-950/80 border-2 border-amber-400 text-amber-300 mx-auto flex items-center justify-center shadow-xl shadow-amber-400/20 animate-pulse">
            {typeof selectedAnswer === "string" ? (
              <span className="text-4xl font-black">{selectedAnswer}</span>
            ) : (
              <Check className="w-10 h-10 text-emerald-400 stroke-[3]" />
            )}
          </div>
          <div className="space-y-1.5">
            <h3 className="text-2xl font-black text-white">Đã gửi câu trả lời!</h3>
            <p className="text-xs text-indigo-200">Hãy quan sát màn hình máy chiếu để xem kết quả...</p>
            <div className="pt-2 flex items-center justify-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-bounce" />
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-bounce [animation-delay:0.2s]" />
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-bounce [animation-delay:0.4s]" />
            </div>
          </div>

          {currentQ && (
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => setPeekStemWhileWaiting((v) => !v)}
                className="px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-amber-300 cursor-pointer"
              >
                {peekStemWhileWaiting ? "Ẩn đề bài" : "📖 Xem lại đề vừa làm"}
              </button>
              {peekStemWhileWaiting && (
                <div className={`p-4 rounded-2xl bg-slate-900/95 border border-slate-700 text-left text-white whitespace-pre-wrap break-words overflow-x-auto space-y-2.5 ${fontCls.question}`}>
                  <MathText content={currentQ.text} />
                  {(currentQ.imageUrl || (currentQ.imageUrls && currentQ.imageUrls.length > 0)) && (
                    <QuestionFigures
                      imageUrl={currentQ.imageUrl}
                      imageUrls={currentQ.imageUrls}
                      questionNumber={room.currentQuestionIndex + 1}
                      variant="presentation"
                    />
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* Action buttons for answering */
        <div className="my-auto w-full max-w-md mx-auto space-y-3">
          {/* Question text display with International Exam Header */}
          {currentQ && (() => {
            const qNum = (isRushMode ? (player.rushQuestionIndex ?? 0) : room.currentQuestionIndex) + 1;
            const lvl = currentQ.level ? LEVEL_LABELS[currentQ.level] : undefined;
            return (
              <div className="p-4 rounded-2xl bg-slate-900/95 border border-slate-700/90 text-white space-y-3 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 border-b border-slate-800 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white font-black">
                      Câu {qNum}
                    </span>
                    {currentQ.level && (
                      <span className={`px-2 py-0.5 rounded-md border font-bold ${lvl?.cls || "bg-amber-500/20 border-amber-400/50 text-amber-300"}`}>
                        {lvl ? `${currentQ.level} · ${lvl.label}` : currentQ.level}
                      </span>
                    )}
                  </div>
                  <span className="text-slate-400 font-semibold">
                    {questionTypeLabel(currentQ.type)}
                  </span>
                </div>
                <div className={`font-medium whitespace-pre-wrap break-words overflow-x-auto ${fontCls.question}`}>
                  <MathText content={currentQ.text} className="block" />
                </div>
                {(currentQ.imageUrl || (currentQ.imageUrls && currentQ.imageUrls.length > 0)) && (
                  <QuestionFigures
                    imageUrl={currentQ.imageUrl}
                    imageUrls={currentQ.imageUrls}
                    questionNumber={qNum}
                    variant="presentation"
                  />
                )}
              </div>
            );
          })()}
          {room.mode === "cyber_gates" && (() => {
            const meta = getCyberGateStageMeta(room.examId, room.currentQuestionIndex);
            return (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-cyan-950/75 border border-cyan-500/40 text-xs">
                  <span className="font-extrabold text-cyan-300 truncate">
                    {meta.icon} {meta.gateTitle}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic("tap");
                      setStudentClueOpen((v) => !v);
                    }}
                    className="px-2.5 py-1 rounded-full bg-amber-500/25 border border-amber-400 text-[11px] font-bold text-amber-200 shrink-0 cursor-pointer"
                  >
                    🔍 {studentClueOpen ? "Ẩn Manh Mối" : "Kính Lúp Manh Mối"}
                  </button>
                </div>
                {studentClueOpen && (
                  <div className="p-3 rounded-2xl bg-amber-950/85 border border-amber-400 text-xs text-amber-100 leading-relaxed">
                    <strong className="text-amber-300">🔍 Manh mối:</strong> {meta.clueText}
                  </div>
                )}
              </div>
            );
          })()}

          {/* 4-second Anti-Insta-Guess Notice on VD/VDC Questions */}
          {thinkGuardLeft > 0 && (
            <div className="p-2.5 rounded-xl bg-amber-950/85 border border-amber-400 text-amber-200 text-xs font-bold text-center animate-pulse">
              ✏️ Câu {currentQ?.level} cần tư duy — Hãy đọc kỹ đề &amp; nháp trước khi chốt ({thinkGuardLeft}s)...
            </div>
          )}

          {/* MULTIPLE CHOICE — Smart Auto-Layout (1-col for formulas/long text, 2-col for short answers) */}
          {(!currentQ || currentQ.type === "multiple_choice") && (() => {
            const stacked = shouldStackChoices(currentQ?.options);
            return (
              <div className={stacked ? "grid grid-cols-1 gap-2.5" : "grid grid-cols-2 gap-3"}>
                {(["A", "B", "C", "D"] as const).map((ch) => {
                  const theme = CHOICE_THEMES[ch];
                  const optObj = currentQ?.options?.find((o) => o.id === ch);
                  const optText = optObj?.text;

                  if (stacked) {
                    return (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => handleAnswer(ch)}
                        className={`${theme.bg} rounded-2xl text-white font-semibold min-h-[3.75rem] flex items-center gap-3 px-3.5 py-3 text-left shadow-lg active:scale-[0.98] transition-transform cursor-pointer`}
                      >
                        <span className="w-9 h-9 rounded-xl bg-black/20 border border-white/20 flex items-center justify-center text-lg font-black shrink-0">
                          {ch}
                        </span>
                        <span className="flex-1 min-w-0">
                          {optText && (
                            <span className={`block break-words overflow-x-auto ${fontCls.option}`}>
                              <MathText content={optText} />
                            </span>
                          )}
                          <OptionFigure imageUrl={optObj?.imageUrl} optionId={ch} compact />
                        </span>
                      </button>
                    );
                  }

                  return (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => handleAnswer(ch)}
                      className={`${theme.bg} rounded-3xl text-white font-bold min-h-[5.5rem] flex flex-col items-center justify-center gap-1.5 px-3 py-3 shadow-lg active:scale-95 transition-transform cursor-pointer`}
                    >
                      <span className="text-2xl font-black leading-none">{ch}</span>
                      {optText && (
                        <span className={`font-semibold text-center break-words opacity-95 ${fontCls.compactOption}`}>
                          <MathText content={optText} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })()}

          {/* TRUE / FALSE */}
          {currentQ?.type === "true_false" && (
            <div className="space-y-4 p-4 rounded-3xl bg-slate-900 border border-slate-800">
              <div className="text-xs font-bold text-amber-400 uppercase text-center">
                Chọn Đúng / Sai cho từng ý:
              </div>
              <div className="space-y-2.5">
                {(currentQ.subQuestions ?? []).map((stmt) => {
                  const val = tfAnswers[stmt.id];
                  return (
                    <div key={stmt.id} className="flex flex-col gap-2 p-3 rounded-2xl bg-slate-950 border border-slate-800">
                      <div className="flex items-start gap-2">
                        <span className="font-extrabold text-sm text-amber-400 uppercase shrink-0 mt-0.5">Ý {stmt.id})</span>
                        {stmt.text && (
                          <span className={`text-slate-100 flex-1 min-w-0 break-words overflow-x-auto ${fontCls.subQuestion}`}>
                            <MathText content={stmt.text} />
                          </span>
                        )}
                      </div>
                      <div className="flex gap-2 justify-end">
                        <button
                          type="button"
                          onClick={() => setTfAnswers({ ...tfAnswers, [stmt.id]: true })}
                          className={`px-4 py-2 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                            val === true ? "bg-emerald-500 text-white" : "bg-slate-800 text-slate-300"
                          }`}
                        >
                          Đúng
                        </button>
                        <button
                          type="button"
                          onClick={() => setTfAnswers({ ...tfAnswers, [stmt.id]: false })}
                          className={`px-4 py-2 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                            val === false ? "bg-rose-500 text-white" : "bg-slate-800 text-slate-300"
                          }`}
                        >
                          Sai
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={Object.keys(tfAnswers).length < (currentQ.subQuestions?.length ?? 4)}
                onClick={() => handleAnswer(tfAnswers)}
                className="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-black text-sm uppercase tracking-wider disabled:opacity-50 cursor-pointer"
              >
                Xác nhận nộp bài Đúng/Sai
              </button>
            </div>
          )}

          {/* SHORT ANSWER */}
          {currentQ?.type === "short_answer" && (
            <div className="space-y-4 p-4 rounded-3xl bg-slate-900 border border-slate-800 text-center">
              <label className="text-xs font-bold text-slate-300">
                Nhập kết quả hoặc số câu trả lời:
              </label>
              <input
                type="text"
                autoFocus
                value={shortAnswerInput}
                onChange={(e) => setShortAnswerInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && shortAnswerInput.trim()) {
                    e.preventDefault();
                    handleAnswer(shortAnswerInput.trim());
                  }
                }}
                placeholder="VD: 4.9 hoặc 43"
                className="w-full px-4 py-3.5 rounded-2xl bg-slate-950 border-2 border-slate-700 text-center font-bold text-xl text-white focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                disabled={!shortAnswerInput.trim()}
                onClick={() => handleAnswer(shortAnswerInput.trim())}
                className="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <span>Gửi đáp án</span>
                <Send className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Footer hint */}
      <div className="text-center text-[10px] text-slate-600">
        Khảo Thí Số · Bấm nhanh để nhận thêm điểm bạo kích tốc độ!
      </div>
    </div>
  );
}

export default function PlayRoomPage({ params }: { params: Promise<{ pin: string }> }) {
  const resolvedParams = use(params);
  const pin = resolvedParams.pin;

  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">Đang tải...</div>}>
      <PlaySessionContent pin={pin} />
    </Suspense>
  );
}
