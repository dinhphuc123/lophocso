"use client";

import { useState, useEffect, use, useRef } from "react";
import Link from "next/link";
import { 
  Users, 
  Play, 
  ArrowRight, 
  CheckCircle2, 
  Crown, 
  Sparkles, 
  Flame,
  Volume2,
  VolumeX,
  Camera,
  Printer,
  Download,
  Award,
  X,
  QrCode,
  Maximize2,
  Trophy,
  Pause,
  PlusCircle,
  Lock,
  Unlock
} from "lucide-react";
import { RoomView, PlayerView, RoomControlCommand } from "@/lib/game-store";
import { getCyberGateStageMeta } from "@/lib/cyber-gates-presets";
import { CyberScenarioSvg, CyberShieldTray, speakVietnameseText, stopVietnameseSpeech } from "@/components/games/CyberGatesView";
import { GameStageVisualizer, TvTeamActionPanel } from "@/components/games/GameStages";
import { HostBonusPointsModal, HostLeaderboardModal } from "@/components/games/HostModals";
import { MathText } from "@/components/MathText";
import { OptionFigure, QuestionFigures, getQuestionImageList } from "@/components/QuestionFigures";
import { LEVEL_LABELS, questionTypeLabel } from "@/lib/student-typography";
import { QrCodeSvg } from "@/components/QrCodeSvg";
import { playSfx, launchConfetti, setSoundMuted, playLobbyBgm, playCountdownBgm, stopBgm } from "@/lib/effects";
import { getAvatarInfo } from "@/lib/avatars";
import { getGameCatalogItem } from "@/lib/game-catalog";
import {
  computeClassMasterySummary,
  computePlayerMastery,
  sortPlayersByRanking,
} from "@/lib/game-levels";

const CHOICE_THEMES: Record<string, { bg: string; bar: string }> = {
  A: { bg: "bg-red-600 hover:bg-red-700 border-red-500", bar: "bg-red-500" },
  B: { bg: "bg-blue-600 hover:bg-blue-700 border-blue-500", bar: "bg-blue-500" },
  C: { bg: "bg-amber-600 hover:bg-amber-700 border-amber-500", bar: "bg-amber-500" },
  D: { bg: "bg-emerald-600 hover:bg-emerald-700 border-emerald-500", bar: "bg-emerald-500" },
};

export default function GameHostPage({ params }: { params: Promise<{ pin: string }> }) {
  const { pin } = use(params);

  const [room, setRoom] = useState<RoomView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [clueOpen, setClueOpen] = useState(false);
  const [isSpeakingTts, setIsSpeakingTts] = useState(false);
  const [qrZoomOpen, setQrZoomOpen] = useState(false);
  const [leaderboardModalOpen, setLeaderboardModalOpen] = useState(false);
  const [podiumStep, setPodiumStep] = useState(0);
  const [showHardestModal, setShowHardestModal] = useState(false);
  const [hardestSlideIdx, setHardestSlideIdx] = useState(0);
  const [tvScale, setTvScale] = useState<0 | 1 | 2>(0);
  const [hideStageOnQuestion, setHideStageOnQuestion] = useState(false);
  const [rankingTab, setRankingTab] = useState<"game_score" | "mastery_10" | "teams">("game_score");

  const tvStemCls =
    tvScale === 2
      ? "text-[24pt] sm:text-[30pt]"
      : tvScale === 1
      ? "text-[21pt] sm:text-[26pt]"
      : "text-[18pt] sm:text-[23pt]";
  const tvOptionCls =
    tvScale === 2
      ? "text-[20pt] sm:text-[24pt]"
      : tvScale === 1
      ? "text-[18pt] sm:text-[21pt]"
      : "text-[15pt] sm:text-[18pt]";

  // Staggered Podium Top 3 Reveal (3 -> 2 -> 1) when match ends
  useEffect(() => {
    if (room?.state !== "ended") return;
    const t1 = setTimeout(() => setPodiumStep(1), 350);
    const t2 = setTimeout(() => setPodiumStep(2), 1150);
    const t3 = setTimeout(() => {
      setPodiumStep(3);
      launchConfetti();
    }, 2050);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [room?.state]);

  // Auto-save game results state
  const [autoSaveStatus, setAutoSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [autoSavedCount, setAutoSavedCount] = useState(0);
  const autoSaveDoneRef = useRef(false);

  // Bonus points & export modal states
  const [showBonusModal, setShowBonusModal] = useState(false);
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);
  const [selectedClass, setSelectedClass] = useState("");
  const [top1Bonus, setTop1Bonus] = useState(3);
  const [top2Bonus, setTop2Bonus] = useState(2);
  const [top3Bonus, setTop3Bonus] = useState(1);
  const [otherBonus, setOtherBonus] = useState(0);
  const [isSavingBonus, setIsSavingBonus] = useState(false);
  const [bonusSuccess, setBonusSuccess] = useState(false);

  useEffect(() => {
    fetch("/api/classes")
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.classes)) {
          const names = d.classes.map((c: { name: string }) => c.name);
          setAvailableClasses(names);
          if (names.length > 0) setSelectedClass(names[0]);
        }
      })
      .catch(() => {});
  }, []);

  const prevRoomState = useRef<string | null>(null);
  const prevBossHp = useRef<number | null>(null);

  // Sound & FX transitions
  useEffect(() => {
    if (!room) return;
    if (prevRoomState.current !== room.state) {
      if (room.state === "lobby") {
        playLobbyBgm();
      } else if (room.state === "question") {
        playCountdownBgm();
      } else if (room.state === "reveal") {
        stopBgm();
        playSfx(room.mode === "bomb" ? "explosion" : "correct");
      } else if (room.state === "ended") {
        stopBgm();
        playSfx("victory");
        launchConfetti(4500);
      }
    }
    prevRoomState.current = room.state;

    if (prevBossHp.current !== null && room.bossHp < prevBossHp.current) {
      playSfx("hit");
    }
    prevBossHp.current = room.bossHp;
  }, [room]);

  useEffect(() => {
    setClueOpen(false);
    setLeaderboardModalOpen(false);
    stopVietnameseSpeech();
    setIsSpeakingTts(false);
  }, [room?.currentQuestionIndex, room?.state]);

  // Auto-save results when game ends (runs once per session)
  useEffect(() => {
    if (room?.state !== "ended" || autoSaveDoneRef.current) return;
    autoSaveDoneRef.current = true;
    setAutoSaveStatus("saving");
    fetch(`/api/games/rooms/${pin}/save-results`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ className: selectedClass || "Lớp game" }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setAutoSaveStatus("saved");
          setAutoSavedCount(d.savedCount ?? 0);
        } else {
          setAutoSaveStatus("error");
        }
      })
      .catch(() => setAutoSaveStatus("error"));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.state]);

  useEffect(() => {
    return () => {
      stopBgm();
      stopVietnameseSpeech();
    };
  }, []);

  const toggleSound = () => {
    const next = !isMuted;
    setIsMuted(next);
    setSoundMuted(next);
  };

  const downloadMatchExcel = () => {
    if (!room) return;
    const sorted = sortPlayersByRanking(
      room.players || [],
      rankingTab === "mastery_10" ? "mastery_10" : "game_score",
      room.totalQuestions,
      room.pacingMode
    );
    const rows = [
      [
        "Hạng",
        "STT",
        "Họ và tên",
        "Tổ",
        "Cấp độ",
        "Điểm Thi Đấu",
        "Điểm Thực Lực (Thang 10)",
        "Tỷ lệ đúng (%)",
        "Xếp loại",
        "Số câu đúng",
        "Tổng câu",
        "Chuỗi đúng cao nhất",
      ],
      ...sorted.map((p, idx) => {
        const m = computePlayerMastery(
          p.correctCount ?? 0,
          p.answeredCount ?? 0,
          room.totalQuestions,
          room.pacingMode
        );
        return [
          idx + 1,
          p.studentStt ?? "",
          p.name,
          p.teamId ? p.teamId.replace("team_", "Tổ ") : "",
          `Lv.${p.level ?? 1} ${p.levelTitle || ""}`.trim(),
          p.score,
          m.score10,
          `${m.accuracyPct}%`,
          m.grade,
          p.correctCount ?? 0,
          m.denom,
          p.maxStreak ?? p.streak ?? 0,
        ];
      }),
    ];
    const csvContent = "\uFEFF" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Bang_diem_${room.examTitle.replace(/[^a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF]/g, "_")}_PIN_${pin}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveBonusPoints = async () => {
    if (!room || !selectedClass) return;
    setIsSavingBonus(true);
    try {
      const sorted = [...(room.players || [])].sort((a, b) => b.score - a.score);
      const payloadPlayers = sorted.map((p, idx) => {
        const rank = idx + 1;
        let bonus = otherBonus;
        if (rank === 1) bonus = top1Bonus;
        else if (rank === 2) bonus = top2Bonus;
        else if (rank === 3) bonus = top3Bonus;
        return {
          studentStt: p.studentStt,
          name: p.name,
          bonusScore: bonus,
          gameScore: p.score,
          rank,
        };
      });

      const res = await fetch("/api/games/bonus-points", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          className: selectedClass,
          gameTitle: room.examTitle,
          players: payloadPlayers,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setBonusSuccess(true);
        setTimeout(() => {
          setShowBonusModal(false);
          setBonusSuccess(false);
        }, 1500);
      } else {
        alert(data.error || "Không thể cộng điểm");
      }
    } catch {
      alert("Lỗi kết nối máy chủ");
    } finally {
      setIsSavingBonus(false);
    }
  };

  // Real-time SSE with polling fallback
  useEffect(() => {
    let es: EventSource | null = null;
    let fallbackTimer: NodeJS.Timeout | null = null;
    let consecutiveErrors = 0;

    // 0. Instant hydration from sessionStorage if room was just created in this browser tab
    try {
      const cached = sessionStorage.getItem(`dethiso_host_room_${pin}`);
      if (cached) {
        const parsed = JSON.parse(cached) as RoomView;
        if (parsed && parsed.pin === pin) {
          setRoom(parsed);
          setError(null);
          setLoading(false);
        }
      }
    } catch {}

    const applyRoom = (view: RoomView) => {
      consecutiveErrors = 0;
      setRoom(view);
      setError(null);
      setLoading(false);
      try {
        sessionStorage.setItem(`dethiso_host_room_${pin}`, JSON.stringify(view));
      } catch {}
    };

    const pollOnce = () => {
      fetch(`/api/games/rooms/${pin}`)
        .then((r) => r.json())
        .then((d) => {
          if (d.success && d.room) {
            applyRoom(d.room);
          } else if (d.error) {
            consecutiveErrors++;
            if (consecutiveErrors >= 3) {
              setError(d.error);
              setLoading(false);
            }
          }
        })
        .catch(() => {});
    };

    const stopPolling = () => {
      if (fallbackTimer) {
        clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
    };

    const startPolling = () => {
      if (fallbackTimer) return;
      fallbackTimer = setInterval(pollOnce, 2000);
    };

    // Immediate single fetch so view renders without waiting for SSE handshake
    pollOnce();

    try {
      es = new EventSource(`/api/games/rooms/${pin}/events`);
      es.onopen = () => {
        stopPolling();
      };
      es.onmessage = (e) => {
        stopPolling();
        try {
          const view = JSON.parse(e.data) as RoomView;
          applyRoom(view);
        } catch {
          // ignore malformed
        }
      };
      es.onerror = () => {
        // Close broken connection before switching to polling (memory leak fix)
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
  }, [pin]);

  const controlBusyRef = useRef(false);

  // Smooth 1-second local countdown synced to server remainingMs, pause & +time
  const [hostCountdown, setHostCountdown] = useState<number>(0);
  useEffect(() => {
    if (!room || room.state !== "question") {
      setHostCountdown(0);
      return;
    }
    setHostCountdown(Math.ceil((room.remainingMs ?? 0) / 1000));
    if (room.isPaused || room.pacingMode === "untimed" || room.timeLimitSec === 0) return;

    const timer = setInterval(() => {
      setHostCountdown((prev) => {
        const next = prev > 0 ? prev - 1 : 0;
        if (next > 0 && next <= 5) {
          playSfx("countdown");
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.currentQuestionIndex, room?.state, room?.isPaused, room?.remainingMs, room?.pacingMode]);

  const sendControl = async (command: RoomControlCommand, extra: Record<string, unknown> = {}) => {
    if (controlBusyRef.current) return;
    controlBusyRef.current = true;
    try {
      const res = await fetch(`/api/games/rooms/${pin}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "control", command, ...extra }),
      });
      const data = await res.json();
      if (data.success && data.room) {
        setRoom(data.room);
        setError(null);
      } else if (data.error) {
        alert(data.error);
      }
    } catch (e) {
      console.error(e);
    } finally {
      controlBusyRef.current = false;
    }
  };

  const handleTvTeamAnswer = async (teamId: string, choice: string) => {
    if (!room) return;
    try {
      const res = await fetch(`/api/games/rooms/${pin}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "answer",
          playerId: teamId,
          questionIndex: room.currentQuestionIndex,
          answer: choice,
        }),
      });
      const data = await res.json();
      if (data.success && data.room) setRoom(data.room);
    } catch {}
  };

  const handleHostOpenMysteryBox = async (boxIndex: number) => {
    if (!room || !room.players.length) return;
    const opener = room.players.find((p) => (p.pendingBoxOpens ?? 0) > 0) || room.players[0];
    try {
      const res = await fetch(`/api/games/rooms/${pin}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "open_box",
          playerId: opener.id,
          boxIndex,
        }),
      });
      const data = await res.json();
      if (data.success && data.room) setRoom(data.room);
    } catch {}
  };

  const handleHostReelGold = async (slotIndex: number) => {
    if (!room || !room.players.length) return;
    const miner = room.players.find((p) => (p.pendingHooks ?? 0) > 0) || room.players[0];
    try {
      const res = await fetch(`/api/games/rooms/${pin}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reel_gold",
          playerId: miner.id,
          slotIndex,
        }),
      });
      const data = await res.json();
      if (data.success && data.room) {
        playSfx("victory");
        setRoom(data.room);
      }
    } catch {}
  };

  // Presenter clicker / keyboard shortcuts (Space or ArrowRight advances stage)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (qrZoomOpen || showBonusModal) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space" || e.code === "ArrowRight") {
        if (!room) return;
        e.preventDefault();
        if (leaderboardModalOpen) {
          setLeaderboardModalOpen(false);
          void sendControl("next");
          return;
        }
        if (room.state === "lobby" && (room.players?.length ?? 0) > 0) void sendControl("start");
        else if (room.state === "question") void sendControl("reveal");
        else if (room.state === "reveal") void sendControl("next");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.state, room?.players?.length, qrZoomOpen, showBonusModal, leaderboardModalOpen]);

  if (loading && !room) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center text-sm">
        <Sparkles className="w-5 h-5 animate-spin text-amber-400 mr-2" />
        <span>Đang khởi tạo đấu trường lớp học...</span>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 space-y-4">
        <div className="text-xl font-bold text-rose-400">⚠️ {error || "Phòng không tồn tại"}</div>
        <Link href="/teacher/games" className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold hover:bg-slate-700">
          Về danh sách trò chơi
        </Link>
      </div>
    );
  }

  const playersList: PlayerView[] = room.players || [];
  const currentQ = room.question;
  const answeredCount = playersList.filter((p) => p.answered).length;
  const originUrl = typeof window !== "undefined" ? window.location.origin : "https://lophocso.edu.vn";
  const joinUrl = `${originUrl}/play?pin=${room.pin}`;

  const qrModalElement = qrZoomOpen ? (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={() => setQrZoomOpen(false)}
    >
      <div
        className="bg-slate-900 border-2 border-amber-400/80 rounded-3xl p-6 sm:p-8 max-w-lg w-full text-center space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2 text-amber-400 font-black text-base uppercase tracking-wider">
            <QrCode className="w-5 h-5" />
            <span>Quét Mã QR Để Vào Phòng Ngay</span>
          </div>
          <button
            type="button"
            onClick={() => setQrZoomOpen(false)}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex justify-center">
          <div className="p-4 bg-white rounded-3xl shadow-2xl border-4 border-amber-400">
            <QrCodeSvg value={joinUrl} size={320} />
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-xs uppercase tracking-widest text-slate-400">Hoặc nhập mã PIN tại {originUrl}/play</div>
          <div className="text-5xl sm:text-6xl font-black font-mono tracking-widest text-amber-400">
            {room.pin}
          </div>
        </div>
      </div>
    </div>
  ) : null;

  // ==========================================
  // VIEW 1: LOBBY
  // ==========================================
  if (room.state === "lobby") {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col justify-between p-6 sm:p-12">
        {/* Top Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <span className="text-3xl">
              {room.mode === "arena"
                ? "⚔️"
                : room.mode === "bomb"
                ? "💣"
                : room.mode === "mystery_box"
                ? "🎁"
                : room.mode === "race"
                ? "🏎️"
                : room.mode === "golden_bell"
                ? "🔔"
                : "🛡️"}
            </span>
            <div>
              <h1 className="text-lg sm:text-xl font-black text-amber-400 uppercase tracking-wider">
                {room.mode === "arena"
                  ? "Đấu Trường Hiệp Lực Hạ Boss"
                  : room.mode === "bomb"
                  ? "Gỡ Bom Sinh Tử"
                  : room.mode === "mystery_box"
                  ? "Chiếc Hộp Bí Ẩn (Bamboozle)"
                  : room.mode === "race"
                  ? "Đường Đua Tri Thức F1"
                  : room.mode === "golden_bell"
                  ? "Rung Chuông Vàng (50 Ghế)"
                  : "Mật Vụ Toán Học: Giải Mã 5 Cánh Cổng Bí Ẩn"}
              </h1>
              <p className="text-xs text-slate-400 line-clamp-1">{room.examTitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={`/teacher/games/scan/${pin}`}
              target="_blank"
              className="px-3 py-1.5 rounded-full bg-indigo-950/80 hover:bg-indigo-900 border border-indigo-700/60 text-indigo-300 text-xs font-semibold flex items-center gap-1.5 transition shadow-xs"
              title="Mở camera điện thoại quét thẻ trả lời của học sinh"
            >
              <Camera className="w-3.5 h-3.5 text-indigo-400" />
              <span>Quét thẻ Mobile</span>
            </Link>

            <Link
              href="/teacher/cards-print"
              target="_blank"
              className="px-3 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition shadow-xs"
              title="In thẻ trắc nghiệm giấy A4 cho học sinh"
            >
              <Printer className="w-3.5 h-3.5 text-slate-400" />
              <span>In thẻ A4</span>
            </Link>

            <button
              type="button"
              onClick={() => setTvScale((s) => ((s + 1) % 3) as 0 | 1 | 2)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-black cursor-pointer"
              title="Đổi cỡ chữ đề trên Tivi (A / A+ / A++)"
            >
              {tvScale === 0 ? "A" : tvScale === 1 ? "A+" : "A++"}
            </button>
            <button
              type="button"
              onClick={() => setHideStageOnQuestion((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                hideStageOnQuestion
                  ? "border-amber-400/60 bg-amber-500/20 text-amber-200"
                  : "border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300"
              }`}
              title="Thu gọn sân khấu game để ưu tiên diện tích cho đề Toán dài / hình vẽ lớn"
            >
              {hideStageOnQuestion ? "👁️ Hiện Sân Khấu" : "📐 Rộng Đề"}
            </button>
            <button
              type="button"
              onClick={toggleSound}
              className={`p-2 rounded-full border transition-colors cursor-pointer ${
                isMuted
                  ? "border-slate-800 bg-slate-900 text-slate-500 hover:text-slate-300"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20"
              }`}
              title={isMuted ? "Bật âm thanh" : "Tắt âm thanh"}
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <span className="px-3 py-1 rounded-full bg-slate-800 text-slate-300 text-xs font-semibold flex items-center gap-1.5">
              <Users className="w-4 h-4 text-amber-400" />
              <span>{playersList.length} Học sinh đã vào</span>
            </span>
          </div>
        </div>

        {/* Center: PIN & QR Code Callout */}
        <div className="my-auto py-6 text-center space-y-6">
          <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-6 items-center bg-slate-900/70 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl">
            {/* Left: Link & Huge PIN */}
            <div className="md:col-span-7 space-y-5 text-center md:text-left">
              <div className="space-y-2">
                <p className="text-xs sm:text-sm uppercase tracking-widest text-slate-400 font-semibold">
                  Cách 1 · Truy cập đường dẫn trên điện thoại:
                </p>
                <div className="inline-block px-5 py-2 rounded-2xl bg-slate-950 border border-slate-700 text-amber-300 font-mono text-lg sm:text-2xl font-bold tracking-wider">
                  {originUrl}/play
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-xs uppercase tracking-widest text-slate-400 font-semibold">
                  Và nhập mã PIN phòng thi:
                </div>
                <div className="text-6xl sm:text-8xl font-black tracking-widest font-mono text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400 drop-shadow-md select-all leading-none">
                  {room.pin}
                </div>
              </div>
            </div>

            {/* Right: Instant QR Scan Card */}
            <div className="md:col-span-5 flex flex-col items-center justify-center md:border-l border-slate-800 md:pl-6 space-y-2.5">
              <div className="text-xs uppercase tracking-wider font-extrabold text-emerald-400 flex items-center gap-1.5">
                <QrCode className="w-4 h-4" />
                <span>Cách 2 · Quét QR Vào Thẳng Phòng</span>
              </div>

              <button
                type="button"
                onClick={() => setQrZoomOpen(true)}
                className="group relative p-3 bg-white rounded-2xl shadow-xl border-4 border-amber-400/80 hover:border-amber-300 hover:scale-103 transition-all cursor-pointer"
                title="Bấm để phóng to Mã QR toàn màn hình cho học sinh cuối lớp"
              >
                <QrCodeSvg value={joinUrl} size={188} />
                <span className="mt-1.5 px-2.5 py-1 rounded-lg bg-slate-900/90 text-white text-[11px] font-bold flex items-center justify-center gap-1 group-hover:bg-amber-500 group-hover:text-slate-950 transition-colors">
                  <Maximize2 className="w-3 h-3" />
                  <span>Phóng to QR</span>
                </span>
              </button>

              <p className="text-[11px] text-slate-400">
                Mở Camera hoặc Zalo quét mã — tự điền sẵn PIN
              </p>
            </div>
          </div>

          {room.mode === "cyber_gates" && (
            <div className="max-w-3xl mx-auto p-4 rounded-2xl bg-cyan-950/60 border border-cyan-400/50 text-left space-y-3 shadow-lg">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                  <span>📡 Tín hiệu từ Chỉ huy Đội Đặc Nhiệm Toán Học:</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (isSpeakingTts) {
                      stopVietnameseSpeech();
                      setIsSpeakingTts(false);
                    } else {
                      setIsSpeakingTts(true);
                      speakVietnameseText(
                        `Chào mừng các Thám Tử Toán Học đến với chiến dịch ${room.examTitle}. Các em hãy nhập mã PIN ${room.pin.split("").join(" ")} để cùng vượt qua 5 Cánh Cổng Bí Ẩn, mở Kính Lúp Manh Mối và thu thập đủ 5 Mảnh Khiên Hộ Vệ nhé!`,
                        () => setIsSpeakingTts(false)
                      );
                    }
                  }}
                  className="px-3 py-1 rounded-full bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400 text-[11px] font-bold text-cyan-100 cursor-pointer"
                >
                  {isSpeakingTts ? "⏹️ Đang đọc... (Dừng)" : "🔊 Nghe lời dẫn nhiệm vụ"}
                </button>
              </div>
              <div className="grid grid-cols-5 gap-2 text-center">
                {Array.from({ length: Math.min(5, room.totalQuestions) }).map((_, idx) => {
                  const meta = getCyberGateStageMeta(room.examId, idx);
                  return (
                    <div key={idx} className="p-2 rounded-xl bg-slate-900/90 border border-cyan-500/30 text-[11px]">
                      <div className="text-lg">{meta.icon}</div>
                      <div className="font-extrabold text-cyan-300 truncate">Cổng #{idx + 1}</div>
                      <div className="text-[10px] text-slate-400 truncate">{meta.gateTitle.split(": ")[1] || meta.gateTitle}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Joined Players + Kahoot-style Lock & Kick Controls */}
          <div className="max-w-3xl mx-auto pt-4">
            <div className="text-xs font-semibold text-slate-400 mb-3 flex flex-wrap items-center justify-center gap-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-400" />
                <span>Danh sách học sinh sẵn sàng ({playersList.length}):</span>
              </div>
              <button
                type="button"
                onClick={() => sendControl("toggle_lock")}
                className={`px-3 py-1 rounded-full border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  room.isLocked
                    ? "bg-rose-950/80 border-rose-500 text-rose-200 hover:bg-rose-900"
                    : "bg-slate-900 border-slate-700 text-slate-300 hover:border-amber-400 hover:text-white"
                }`}
                title={room.isLocked ? "Mở khóa để học sinh tiếp tục vào phòng" : "Khóa phòng chặn người lạ vào thêm"}
              >
                {room.isLocked ? <Lock className="w-3.5 h-3.5 text-rose-400" /> : <Unlock className="w-3.5 h-3.5 text-emerald-400" />}
                <span>{room.isLocked ? "Đã khóa phòng (Bấm để mở)" : "Khóa phòng PIN"}</span>
              </button>
            </div>

            {playersList.length === 0 ? (
              <div className="p-6 rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 text-xs text-slate-500 animate-pulse">
                {room.isLocked
                  ? "🔒 Phòng đang khóa — bấm 'Đã khóa phòng' ở trên để mở cho học sinh vào."
                  : "Đang đợi các em học sinh nhập mã PIN..."}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-2.5 max-h-48 overflow-y-auto p-2">
                {playersList.map((p) => {
                  const av = getAvatarInfo(p.avatar);
                  return (
                    <div
                      key={p.id}
                      className="group px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-rose-500/60 text-xs font-bold text-slate-100 flex items-center gap-2 shadow-md animate-in fade-in zoom-in-95 duration-200"
                    >
                      <span className="text-base">{av.emoji}</span>
                      <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 text-[10px] font-extrabold text-indigo-200">
                        {p.levelIcon || "🌱"} Lv.{p.level ?? 1}
                      </span>
                      <span>{p.name}</span>
                      <button
                        type="button"
                        onClick={() => sendControl("kick_player", { playerId: p.id })}
                        title={`Mời "${p.name}" ra khỏi phòng (tên không phù hợp / spam)`}
                        aria-label={`Mời ${p.name} khỏi phòng`}
                        className="ml-0.5 p-0.5 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-950/80 opacity-60 group-hover:opacity-100 transition-all cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Lobby How-To-Play Banner for the whole class on TV */}
        {(() => {
          const info = getGameCatalogItem(room.mode);
          return (
            <div className="max-w-4xl mx-auto w-full p-4 rounded-2xl bg-slate-900/90 border border-indigo-500/40 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs sm:text-sm font-black text-amber-300 uppercase tracking-wider">
                  📖 Luật chơi nhanh: {info.icon} {info.name}
                </div>
                <span className="text-[11px] text-indigo-200 font-semibold">
                  💡 {info.proTip}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                {info.howToPlay.map((step, i) => (
                  <div
                    key={i}
                    className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-200 leading-relaxed flex items-start gap-2"
                  >
                    <span className="w-5 h-5 rounded-full bg-indigo-600 text-white font-black text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Footer Actions */}
        <div className="flex items-center justify-between border-t border-slate-800 pt-4">
          <Link
            href="/teacher/games"
            className="text-xs text-slate-400 hover:text-white transition-colors"
          >
            ← Hủy phòng
          </Link>

          <button
            type="button"
            onClick={() => sendControl("start")}
            disabled={playersList.length === 0}
            className="px-8 py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white font-black text-sm uppercase tracking-wider shadow-lg shadow-emerald-500/20 transition-all cursor-pointer flex items-center gap-2 disabled:opacity-50"
          >
            <Play className="w-4 h-4 fill-white" />
            <span>Bắt đầu trận đấu ({playersList.length} HS)</span>
          </button>
        </div>
        {qrModalElement}
      </div>
    );
  }

  // ==========================================
  // VIEW 2: GAMEPLAY (Question & Reveal)
  // ==========================================
  if (room.state === "question" || room.state === "reveal") {
    const isReveal = room.state === "reveal";
    const hpPercent = Math.max(0, Math.round((room.bossHp / room.maxBossHp) * 100));
    const activeBombSurvivors = playersList.filter((p) => (p.lives ?? 3) > 0);

    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col justify-between p-4 sm:p-8 space-y-4">
        {/* Game Mode HUD Header */}
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {/* Mode Arena: Boss HP */}
          {room.mode === "arena" && (
            <div className="flex items-center gap-4 flex-1 max-w-xl">
              <div className="text-3xl animate-bounce">🐲</div>
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-rose-400 flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5" />
                    RỒNG HẮC LONG (BOSS THỬ THÁCH)
                  </span>
                  <span className="font-mono text-amber-300">
                    {room.bossHp} / {room.maxBossHp} HP
                  </span>
                </div>
                <div className="h-4 w-full bg-slate-800 rounded-full overflow-hidden p-0.5 border border-slate-700">
                  <div
                    className="h-full bg-gradient-to-r from-rose-600 via-orange-500 to-amber-400 rounded-full transition-all duration-500"
                    style={{ width: `${hpPercent}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Mode Bomb */}
          {room.mode === "bomb" && (
            <div className="flex items-center gap-3">
              <span className="text-3xl animate-pulse">💣</span>
              <div>
                <div className="text-xs font-bold text-rose-400 uppercase tracking-widest">
                  Gỡ bom khẩn cấp ({activeBombSurvivors.length}/{playersList.length} còn sống)
                </div>
                <div className="text-sm font-black text-amber-300">
                  Mỗi câu sai hoặc hết giờ trừ 1 tim!
                </div>
              </div>
            </div>
          )}

          {/* Mode Mystery Box */}
          {room.mode === "mystery_box" && (
            <div className="flex items-center gap-3">
              <span className="text-3xl animate-bounce">🎁</span>
              <div>
                <div className="text-xs font-bold text-purple-400 uppercase tracking-widest">
                  Chiếc Hộp Bí Ẩn Bamboozle
                </div>
                <div className="text-sm font-black text-amber-300">
                  {room.lastEventBanner || "Làm đúng câu Toán để mở Hộp Bí Ẩn trên điện thoại!"}
                </div>
              </div>
            </div>
          )}

          {/* Mode Race: Đường đua tri thức F1 */}
          {room.mode === "race" && (
            <div className="flex items-center gap-3">
              <span className="text-3xl animate-pulse">🏎️</span>
              <div>
                <div className="text-xs font-bold text-blue-400 uppercase tracking-widest">
                  Đường Đua Tri Thức F1 (Về đích tốc độ)
                </div>
                <div className="text-sm font-black text-blue-200">
                  Top 1 đang dẫn đầu: {playersList[0]?.name || "Chưa có"} ({playersList[0]?.score || 0} km/h)
                </div>
              </div>
            </div>
          )}

          {/* Mode Golden Bell: Rung chuông vàng */}
          {room.mode === "golden_bell" && (
            <div className="flex items-center gap-3">
              <span className="text-3xl animate-bounce">🔔</span>
              <div>
                <div className="text-xs font-bold text-amber-400 uppercase tracking-widest">
                  Rung Chuông Vàng ({playersList.filter(p => (p.lives ?? 1) > 0).length}/{playersList.length} thí sinh trên sàn)
                </div>
                <div className="text-sm font-black text-amber-200">
                  {room.lastEventBanner || "Ai sẽ là người trụ lại cuối cùng rung chuông?"}
                </div>
              </div>
            </div>
          )}

          {/* Mode Cyber Gates: Mật Vụ Giải Mã 5 Cánh Cổng */}
          {room.mode === "cyber_gates" && (
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2.5">
                <span className="text-3xl animate-pulse">🛡️</span>
                <div>
                  <div className="text-xs font-extrabold text-cyan-400 uppercase tracking-widest">
                    Đội Đặc Nhiệm Toán Học · Giải Mã 5 Cánh Cổng
                  </div>
                  <div className="text-sm font-black text-amber-300">
                    {getCyberGateStageMeta(room.examId, room.currentQuestionIndex).gateTitle}
                  </div>
                </div>
              </div>
              <CyberShieldTray
                unlockedCount={room.currentQuestionIndex + (isReveal ? 1 : 0)}
                totalGates={Math.min(5, room.totalQuestions)}
              />
            </div>
          )}

          {/* Mode Farm: Nông Trại Tri Thức */}
          {room.mode === "farm" && (
            <div className="flex items-center gap-3">
              <span className="text-3xl animate-bounce">🌾</span>
              <div>
                <div className="text-xs font-bold text-emerald-400 uppercase tracking-widest">
                  Nông Trại Tri Thức · Nuôi Cây Đổi Mùa Vàng
                </div>
                <div className="text-sm font-black text-amber-300">
                  {room.lastEventBanner || "Trả lời đúng giúp cây tiến hóa lên Táo Kim Cương (+1200đ)!"}
                </div>
              </div>
            </div>
          )}

          {/* Mode Tower Defense: Thủ Thành Pháo Đài */}
          {room.mode === "tower_defense" && (
            <div className="flex items-center gap-3">
              <span className="text-3xl animate-bounce">🏰</span>
              <div>
                <div className="text-xs font-bold text-cyan-400 uppercase tracking-widest">
                  Thủ Thành Pháo Đài · Đợt Quái #{room.waveNumber ?? 1}
                </div>
                <div className="text-sm font-black text-amber-300">
                  {room.lastEventBanner || `Thành Trì Lớp Học: ${room.fortressHp ?? 1000}/${room.maxFortressHp ?? 1000} HP`}
                </div>
              </div>
            </div>
          )}

          {/* Mode Gold Miner: Đào Vàng Tri Thức */}
          {room.mode === "gold_miner" && (
            <div className="flex items-center gap-3">
              <span className="text-3xl animate-bounce">⛏️</span>
              <div>
                <div className="text-xs font-bold text-yellow-400 uppercase tracking-widest">
                  Đào Vàng Tri Thức · Hầm Mỏ Kim Cương
                </div>
                <div className="text-sm font-black text-amber-300">
                  {room.lastEventBanner || "Làm đúng câu Toán để thả Móc Câu gắp Kim Cương +500đ!"}
                </div>
              </div>
            </div>
          )}

          {/* Question Counter, Live Timer Controls & Submissions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {room.stageLevel && (
              <span
                className={`px-2.5 py-1 rounded-xl text-[11px] font-black uppercase tracking-wider shadow-sm ${room.stageLevel.badgeCls}`}
                title={room.stageLevel.name}
              >
                {room.stageLevel.icon} {room.stageLevel.shortLabel}
              </span>
            )}
            <button
              type="button"
              onClick={() => setTvScale((s) => ((s + 1) % 3) as 0 | 1 | 2)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-black cursor-pointer"
              title="Đổi cỡ chữ đề trên Tivi (A / A+ / A++)"
            >
              {tvScale === 0 ? "A" : tvScale === 1 ? "A+" : "A++"}
            </button>
            <button
              type="button"
              onClick={() => setHideStageOnQuestion((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                hideStageOnQuestion
                  ? "border-amber-400/60 bg-amber-500/20 text-amber-200"
                  : "border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300"
              }`}
              title="Thu gọn sân khấu game để ưu tiên diện tích cho đề Toán dài / hình vẽ lớn"
            >
              {hideStageOnQuestion ? "👁️ Hiện Sân Khấu" : "📐 Rộng Đề"}
            </button>
            <button
              type="button"
              onClick={toggleSound}
              className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                isMuted
                  ? "border-slate-800 bg-slate-900 text-slate-500 hover:text-slate-300"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20"
              }`}
              title={isMuted ? "Bật âm thanh" : "Tắt âm thanh"}
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            {!isReveal && (
              <div className="flex items-center gap-1.5 bg-slate-950/90 border border-slate-700 rounded-xl px-2.5 py-1">
                <span
                  className={`text-xs font-mono font-black ${
                    room.pacingMode === "untimed" || room.timeLimitSec === 0
                      ? "text-emerald-400"
                      : room.isPaused
                      ? "text-amber-400"
                      : hostCountdown <= 5
                      ? "text-rose-400 animate-pulse"
                      : "text-amber-300"
                  }`}
                >
                  {room.pacingMode === "untimed" || room.timeLimitSec === 0
                    ? "⏳ ∞ Tự do"
                    : room.isPaused
                    ? `⏸️ Tạm dừng (${hostCountdown}s)`
                    : `⏳ ${hostCountdown}s`}
                </span>

                {room.pacingMode !== "untimed" && room.timeLimitSec !== 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => sendControl(room.isPaused ? "resume" : "pause")}
                      className="px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer"
                      title={room.isPaused ? "Tiếp tục đếm ngược" : "Tạm dừng đồng hồ để giải thích đề"}
                    >
                      {room.isPaused ? <Play className="w-3 h-3 fill-emerald-400 text-emerald-400" /> : <Pause className="w-3 h-3" />}
                      <span>{room.isPaused ? "Tiếp tục" : "Dừng"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => sendControl("add_time", { seconds: room.pacingMode === "rush" ? 60 : 15 })}
                      className="px-2 py-0.5 rounded-lg bg-indigo-900/80 hover:bg-indigo-800 text-[11px] font-bold text-indigo-200 flex items-center gap-0.5 cursor-pointer"
                      title="Cộng thêm thời gian cho cả lớp"
                    >
                      <PlusCircle className="w-3 h-3" />
                      <span>{room.pacingMode === "rush" ? "+1p" : "+15s"}</span>
                    </button>
                    {room.pacingMode !== "rush" && (
                      <button
                        type="button"
                        onClick={() => sendControl("add_time", { seconds: 30 })}
                        className="px-2 py-0.5 rounded-lg bg-indigo-900/80 hover:bg-indigo-800 text-[11px] font-bold text-indigo-200 cursor-pointer"
                      >
                        +30s
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            <div className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">
              {room.pacingMode === "rush"
                ? `Đua tốc độ (${room.totalQuestions} câu)`
                : `Câu ${room.currentQuestionIndex + 1} / ${room.totalQuestions}`}
            </div>

            {room.pacingMode !== "rush" && (
              <div className="px-3 py-1.5 rounded-xl bg-blue-950 border border-blue-800 text-blue-200 text-xs font-bold flex items-center gap-2">
                <span>Đã khóa: {answeredCount}/{playersList.length}</span>
                <div className="w-16 h-1.5 rounded-full bg-slate-800 overflow-hidden hidden sm:block">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-300"
                    style={{
                      width: `${playersList.length > 0 ? Math.min(100, Math.round((answeredCount / playersList.length) * 100)) : 0}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Live Psychological Alerts (Overtake / Comeback / Harvest) & Classroom Cheer Ticker */}
        {(room.lastEventBanner || (room.recentCheers && room.recentCheers.length > 0)) && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 rounded-2xl bg-indigo-950/80 border border-indigo-500/40">
            {room.lastEventBanner ? (
              <div className="text-xs sm:text-sm font-black text-amber-300 flex items-center gap-1.5">
                <span>⚡</span>
                <span>{room.lastEventBanner}</span>
              </div>
            ) : (
              <span />
            )}
            {room.recentCheers && room.recentCheers.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {room.recentCheers.slice(-5).map((c) => (
                  <span
                    key={c.id}
                    className="px-2.5 py-1 rounded-full bg-slate-900/90 border border-amber-400/40 text-xs font-bold text-white animate-bounce"
                  >
                    {c.emoji} {c.playerName}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Animated THPT Stage Visualizer (collapsible via "📐 Rộng Đề" when math figure is tall) */}
        {!hideStageOnQuestion && (
          <GameStageVisualizer
            room={room}
            onRescueAll={() => sendControl("rescue")}
            onHostOpenMysteryBox={handleHostOpenMysteryBox}
            onHostReelGold={handleHostReelGold}
          />
        )}
        <TvTeamActionPanel room={room} onAwardTeamAnswer={handleTvTeamAnswer} />

        {/* Question Board */}
        {currentQ ? (
          <div className="my-auto max-w-5xl mx-auto w-full space-y-5 text-center py-2">
            {/* Cyber Gates 2-column Scenario + Clue Panel */}
            {room.mode === "cyber_gates" && (() => {
              const stageMeta = getCyberGateStageMeta(room.examId, room.currentQuestionIndex);
              return (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-left">
                  <div className="lg:col-span-5 p-4 rounded-2xl bg-slate-900/95 border border-cyan-500/40 space-y-3 shadow-lg">
                    <div className="flex items-center justify-between text-xs font-extrabold text-cyan-300 uppercase tracking-wider">
                      <span>🖥️ Mô phỏng {stageMeta.gateTitle}</span>
                      <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-amber-300">{stageMeta.icon} Cổng #{stageMeta.stageNumber}</span>
                    </div>
                    <CyberScenarioSvg svgType={stageMeta.svgType} />
                    <div className="p-2.5 rounded-xl bg-indigo-950/70 border border-amber-400/40 text-xs text-amber-100 italic">
                      💭 <strong>Gợi ý tư duy:</strong> {stageMeta.thinkingPrompt}
                    </div>
                  </div>

                  <div className="lg:col-span-7 flex flex-col justify-between p-4 rounded-2xl bg-slate-900/95 border border-cyan-500/40 space-y-3 shadow-lg">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                          📋 TÌNH HUỐNG &amp; CÂU HỎI NHIỆM VỤ:
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (isSpeakingTts) {
                                stopVietnameseSpeech();
                                setIsSpeakingTts(false);
                              } else {
                                setIsSpeakingTts(true);
                                speakVietnameseText(
                                  isReveal && room.explanation
                                    ? `${stageMeta.mentorPraise}. Giải thích: ${room.explanation}`
                                    : `${stageMeta.gateTitle}. ${currentQ.text}. Gợi ý: ${stageMeta.thinkingPrompt}`,
                                  () => setIsSpeakingTts(false)
                                );
                              }
                            }}
                            className="px-3 py-1 rounded-full bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400 text-[11px] font-bold text-cyan-100 cursor-pointer"
                          >
                            {isSpeakingTts ? "⏹️ Đang đọc..." : isReveal ? "🔊 Nghe Giải Mã" : "🔊 Nghe Đề Bài"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              playSfx("countdown");
                              setClueOpen((v) => !v);
                            }}
                            className="px-3 py-1 rounded-full bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400 text-[11px] font-bold text-amber-200 cursor-pointer"
                          >
                            🔍 {clueOpen ? "Ẩn Kính Lúp Manh Mối" : "Mở Kính Lúp Manh Mối"}
                          </button>
                        </div>
                      </div>

                      <div className="text-[20pt] sm:text-[24pt] font-bold leading-relaxed text-white pt-1">
                        <MathText content={currentQ.text} />
                      </div>
                    </div>

                    {clueOpen && (
                      <div className="p-3 rounded-xl bg-amber-950/75 border-2 border-amber-400 text-xs sm:text-sm text-amber-100 space-y-1 animate-in fade-in duration-200">
                        <div className="font-extrabold text-amber-300 uppercase text-xs">
                          🔍 KÍNH LÚP MANH MỐI PHÂN TÍCH:
                        </div>
                        <div>{stageMeta.clueText}</div>
                      </div>
                    )}

                    {isReveal && (
                      <div className="p-3 rounded-xl bg-emerald-950/80 border-2 border-emerald-400 flex items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="text-[11px] font-extrabold text-emerald-300 uppercase">
                            🔑 ĐÃ MỞ KHÓA CHÌA KHÓA VÀNG #{stageMeta.stageNumber} &amp; MẢNH KHIÊN {stageMeta.stageNumber}/5
                          </div>
                          <div className="text-xs sm:text-sm font-black text-amber-300">
                            🔐 {stageMeta.ruleCode}
                          </div>
                        </div>
                        <div className="text-3xl shrink-0">🔑🛡️</div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {room.mode !== "cyber_gates" && (() => {
              const figs = getQuestionImageList(currentQ.imageUrl, currentQ.imageUrls);
              const hasFigs = figs.length > 0;
              const isLongStem =
                (currentQ.text || "").length > 70 ||
                (currentQ.text || "").includes("\n") ||
                (currentQ.text || "").includes("|");
              const lvlBadge = currentQ.level ? LEVEL_LABELS[currentQ.level] : undefined;

              return (
                <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/95 border border-slate-700/80 shadow-2xl space-y-4 text-left">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/90">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-3 py-1 rounded-full bg-blue-600 text-white text-xs font-black tracking-wide">
                        CÂU {room.currentQuestionIndex + 1} / {room.totalQuestions}
                      </span>
                      {currentQ.level && (
                        <span
                          className={`px-2.5 py-0.5 rounded-full border text-xs font-bold ${
                            lvlBadge?.cls || "bg-amber-500/20 border-amber-400/50 text-amber-300"
                          }`}
                        >
                          {lvlBadge ? `${currentQ.level} · ${lvlBadge.label}` : currentQ.level}
                        </span>
                      )}
                      {currentQ.topic && (
                        <span className="px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 text-xs font-semibold">
                          {currentQ.topic}
                        </span>
                      )}
                    </div>
                    <span className="text-xs uppercase tracking-wider text-amber-400 font-extrabold">
                      {questionTypeLabel(currentQ.type)}
                    </span>
                  </div>

                  <div
                    className={
                      hasFigs
                        ? "grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
                        : ""
                    }
                  >
                    <div
                      className={`${hasFigs ? "lg:col-span-7" : ""} ${tvStemCls} font-bold leading-relaxed text-slate-50 whitespace-pre-wrap break-words overflow-x-auto ${
                        !hasFigs && !isLongStem ? "text-center" : "text-left"
                      }`}
                    >
                      <MathText content={currentQ.text} />
                    </div>
                    {hasFigs && (
                      <div className="lg:col-span-5 flex justify-center">
                        <QuestionFigures
                          imageUrl={currentQ.imageUrl}
                          imageUrls={currentQ.imageUrls}
                          questionNumber={room.currentQuestionIndex + 1}
                          variant="presentation"
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Multiple Choice Options */}
            {currentQ.type === "multiple_choice" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-left">
                {currentQ.options.map((opt) => {
                  const isCorrect = isReveal && opt.id === room.correct;
                  const theme = CHOICE_THEMES[opt.id] || { bg: "bg-slate-800", bar: "bg-slate-500" };

                  return (
                    <div
                      key={opt.id}
                      className={`p-4 sm:p-5 rounded-2xl border-2 text-white shadow-md flex items-center justify-between gap-3 transition-all ${
                        theme.bg
                      } ${isReveal && !isCorrect ? "opacity-30" : ""} ${
                        isReveal && isCorrect ? "ring-4 ring-white scale-[1.01] font-bold" : ""
                      }`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <span className="w-11 h-11 rounded-xl bg-black/25 border border-white/20 flex items-center justify-center font-black text-xl shrink-0 shadow-inner mt-0.5">
                          {opt.id}
                        </span>
                        <div className="min-w-0 flex-1 overflow-x-auto">
                          {opt.text && (
                            <div className={`${tvOptionCls} font-semibold leading-snug break-words`}>
                              <MathText content={opt.text} />
                            </div>
                          )}
                          <OptionFigure imageUrl={opt.imageUrl} optionId={opt.id} />
                        </div>
                      </div>

                      {isCorrect && (
                        <CheckCircle2 className="w-7 h-7 text-white shrink-0" />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* True / False 4-Statement Board (shown BOTH during Question and Reveal!) */}
            {currentQ.type === "true_false" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-left">
                {(currentQ.subQuestions || []).map((sub) => {
                  const correctMap =
                    isReveal && typeof room.correct === "object" && room.correct !== null
                      ? (room.correct as Record<string, boolean>)
                      : undefined;
                  const val = correctMap ? correctMap[sub.id] : undefined;
                  return (
                    <div
                      key={sub.id}
                      className={`p-4 sm:p-5 rounded-2xl border-2 flex items-start justify-between gap-3 ${
                        val === true
                          ? "bg-emerald-950/85 border-emerald-400 text-emerald-50"
                          : val === false
                          ? "bg-rose-950/85 border-rose-400 text-rose-50"
                          : "bg-slate-900/95 border-slate-700 text-slate-100"
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <span className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-300 font-black text-base flex items-center justify-center shrink-0 mt-0.5">
                          {sub.id})
                        </span>
                        <div className={`${tvOptionCls} font-semibold leading-snug break-words overflow-x-auto flex-1 min-w-0`}>
                          <MathText content={sub.text} />
                        </div>
                      </div>
                      {typeof val === "boolean" && (
                        <span
                          className={`px-3 py-1 rounded-xl font-black text-sm shrink-0 ${
                            val ? "bg-emerald-500 text-slate-950" : "bg-rose-500 text-white"
                          }`}
                        >
                          {val ? "✓ ĐÚNG" : "✕ SAI"}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Live Option Distribution Chart on Reveal */}
            {isReveal && currentQ.type === "multiple_choice" && room.optionCounts && (() => {
              const counts = room.optionCounts;
              const total = Object.values(counts).reduce((a, b) => a + b, 0);
              const maxCount = Math.max(1, ...Object.values(counts));
              return (
                <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-2.5">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-300 flex items-center justify-between">
                    <span>📊 Thống kê lựa chọn của lớp ({total} lượt trả lời)</span>
                  </div>
                  <div className="grid grid-cols-4 gap-3 items-end h-28 pt-1">
                    {(["A", "B", "C", "D"] as const).map((optId) => {
                      const cnt = counts[optId] || 0;
                      const pct = total > 0 ? Math.round((cnt / total) * 100) : 0;
                      const heightPct = total > 0 ? Math.max(10, Math.round((cnt / maxCount) * 100)) : 10;
                      const isCorrectOpt = optId === room.correct;
                      const theme = CHOICE_THEMES[optId];
                      return (
                        <div key={optId} className="flex flex-col items-center justify-end h-full gap-1">
                          <span className="text-xs font-bold text-slate-200">{cnt} ({pct}%)</span>
                          <div className="w-full max-w-[52px] bg-slate-800 rounded-t-lg h-16 flex items-end overflow-hidden">
                            <div
                              className={`w-full rounded-t-lg transition-all duration-500 ${isCorrectOpt ? "bg-emerald-400 ring-2 ring-white" : theme.bar}`}
                              style={{ height: `${heightPct}%` }}
                            />
                          </div>
                          <span className={`text-xs font-black ${isCorrectOpt ? "text-emerald-400 font-extrabold" : "text-slate-300"}`}>
                            {optId} {isCorrectOpt && "✓"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Short Answer Reveal */}
            {isReveal && currentQ.type === "short_answer" && (
              <div className="p-4 rounded-2xl bg-emerald-950/70 border border-emerald-800 text-emerald-200 text-sm font-bold text-center">
                🎯 Đáp án chấp nhận: <span className="font-mono text-white">{String(room.correct)}</span>
              </div>
            )}

            {/* Explanation */}
            {isReveal && room.explanation && (
              <div className="p-5 rounded-2xl bg-blue-950/80 border border-blue-800 text-blue-100 text-[16pt] sm:text-[18pt] leading-relaxed text-left">
                <strong>💡 Lời giải chi tiết:</strong>{" "}
                <MathText content={room.explanation} />
              </div>
            )}

            {/* Early Game-Over Alert Banner in Reveal */}
            {isReveal && room.mode === "arena" && room.bossHp <= 0 && (
              <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-950 via-teal-900 to-emerald-950 border-2 border-emerald-400 text-emerald-200 text-sm font-black text-center animate-pulse flex items-center justify-center gap-2">
                <Sparkles className="w-5 h-5 text-emerald-300" />
                <span>CHIẾN CÔNG VANG DỘI: CẢ LỚP ĐÃ CHUNG SỨC HẠ GỤC HOÀN TOÀN BOSS THỬ THÁCH!</span>
              </div>
            )}

            {isReveal && (room.mode === "bomb" || room.mode === "golden_bell") && playersList.filter((p) => (p.lives ?? 3) > 0).length === 0 && (
              <div className="p-4 rounded-2xl bg-rose-950/90 border-2 border-rose-500 text-rose-200 text-sm font-black text-center flex items-center justify-center gap-2">
                <span>💥 TẤT CẢ THÍ SINH ĐÃ BỊ LOẠI TRỰC TIẾP!</span>
              </div>
            )}

            {isReveal && room.mode === "golden_bell" && playersList.filter((p) => (p.lives ?? 1) > 0).length === 1 && (
              <div className="p-4 rounded-2xl bg-amber-950/90 border-2 border-amber-400 text-amber-200 text-sm font-black text-center flex items-center justify-center gap-2 animate-bounce">
                <span>👑 QUÁN QUÂN DUY NHẤT TRỤ LẠI TRÊN SÀN: {playersList.find((p) => (p.lives ?? 1) > 0)?.name}!</span>
              </div>
            )}
          </div>
        ) : (
          <div className="my-auto text-center text-slate-500">Đang tải câu hỏi...</div>
        )}

        {/* Host Control Bar */}
        <div className="flex items-center justify-between border-t border-slate-800 pt-4">
          <div className="flex items-center gap-3 text-xs text-slate-400">
            <span>
              PIN: <strong className="text-amber-400 font-mono text-sm">{room.pin}</strong>
            </span>
            <button
              type="button"
              onClick={() => setQrZoomOpen(true)}
              className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-300 font-semibold flex items-center gap-1.5 transition cursor-pointer"
              title="Hiện Mã QR cho học sinh vào muộn quét"
            >
              <QrCode className="w-3.5 h-3.5 text-amber-400" />
              <span>Mã QR</span>
            </button>
            <Link
              href={`/teacher/games/scan/${pin}`}
              target="_blank"
              className="px-2.5 py-1 rounded-lg bg-indigo-950 hover:bg-indigo-900 border border-indigo-700/60 text-indigo-300 font-semibold flex items-center gap-1.5 transition"
              title="Mở camera điện thoại quét thẻ trả lời của học sinh"
            >
              <Camera className="w-3.5 h-3.5 text-indigo-400" />
              <span>Quét thẻ ({answeredCount}/{playersList.length})</span>
            </Link>
          </div>

          <div className="flex items-center gap-3">
            {!isReveal ? (
              <button
                type="button"
                onClick={() => sendControl("reveal")}
                className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs uppercase tracking-wider transition-all cursor-pointer shadow-md"
              >
                Hiển thị đáp án đúng
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    playSfx("victory");
                    setLeaderboardModalOpen(true);
                  }}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-black text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 shadow-lg shadow-amber-500/20"
                >
                  <Trophy className="w-4 h-4" />
                  <span>Bảng xếp hạng Top 5</span>
                </button>
                {(() => {
                  const bossDefeated = room.mode === "arena" && room.bossHp <= 0;
                  const allEliminated =
                    (room.mode === "bomb" || room.mode === "golden_bell") &&
                    playersList.filter((p) => (p.lives ?? 3) > 0).length === 0;
                  const isLastQ = room.currentQuestionIndex + 1 >= room.totalQuestions;

                  let nextLabel = "Câu tiếp theo";
                  if (bossDefeated) nextLabel = "Boss đã gục! Xem chiến thắng";
                  else if (allEliminated) nextLabel = "Cả lớp đã bị loại! Xem tổng kết";
                  else if (isLastQ) nextLabel = "Xem tổng kết";

                  return (
                    <button
                      type="button"
                      onClick={() => sendControl("next")}
                      className={`px-6 py-2.5 rounded-xl text-white font-bold text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 shadow-md ${
                        bossDefeated || allEliminated
                          ? "bg-emerald-600 hover:bg-emerald-700 ring-2 ring-emerald-400"
                          : "bg-blue-600 hover:bg-blue-700"
                      }`}
                    >
                      <span>{nextLabel}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  );
                })()}
              </>
            )}
          </div>
        </div>
        {/* Kahoot-style Leaderboard Modal between questions */}
        {leaderboardModalOpen && (
          <HostLeaderboardModal
            currentQuestionIndex={room.currentQuestionIndex}
            totalQuestions={room.totalQuestions}
            players={playersList}
            onClose={() => setLeaderboardModalOpen(false)}
            onNext={() => {
              setLeaderboardModalOpen(false);
              void sendControl("next");
            }}
          />
        )}
        {qrModalElement}
      </div>
    );
  }

  // ==========================================
  // VIEW 3: PODIUM & LEADERBOARD (Ended)
  // ==========================================
  const rankedPlayers = sortPlayersByRanking(
    playersList,
    rankingTab === "mastery_10" ? "mastery_10" : "game_score",
    room.totalQuestions,
    room.pacingMode
  );
  const classSummary = computeClassMasterySummary(
    playersList,
    room.totalQuestions,
    room.pacingMode
  );
  const top1 = rankedPlayers[0];
  const top2 = rankedPlayers[1];
  const top3 = rankedPlayers[2];

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col justify-between p-6 sm:p-12 space-y-8">
      {/* Header */}
      <div className="text-center space-y-1">
        <h1 className="text-2xl sm:text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500">
          🎉 TỔNG KẾT TRẬN ĐẤU 🎉
        </h1>
        <p className="text-xs text-slate-400">{room.examTitle}</p>

        {/* Auto-save status banner */}
        <div className={`inline-flex items-center gap-2 mt-2 px-4 py-1.5 rounded-full text-xs font-bold border transition-all ${
          autoSaveStatus === "saving" ? "bg-amber-950/80 border-amber-600 text-amber-300 animate-pulse"
          : autoSaveStatus === "saved" ? "bg-emerald-950/80 border-emerald-600 text-emerald-300"
          : autoSaveStatus === "error" ? "bg-rose-950/80 border-rose-700 text-rose-300"
          : "bg-slate-900/80 border-slate-700 text-slate-400"
        }`}>
          {autoSaveStatus === "saving" && <><Sparkles className="w-3 h-3 animate-spin" /> Đang cộng Sao ĐGTX cho Top dẫn đầu...</>}
          {autoSaveStatus === "saved" && <><CheckCircle2 className="w-3 h-3" /> Đã thưởng Sao ĐGTX cho {autoSavedCount} học sinh (không tạo cột rác)!</>}
          {autoSaveStatus === "error" && <>⚠️ Chưa lưu Sao — dùng nút &quot;Thưởng Sao ĐGTX&quot; bên dưới</>}
          {autoSaveStatus === "idle" && <>⏳ Đang tổng kết Sao ĐGTX...</>}
        </div>

        {room.mode === "arena" && (
          <p className="text-sm font-bold text-emerald-400 pt-1">
            {room.winner === "class" ? "🏆 CẢ LỚP ĐÃ ĐÁNH BẠI ĐƯỢC BOSS RỒNG!" : "💀 BOSS RỒNG ĐÃ CHIẾN THẮNG!"}
          </p>
        )}
        {room.mode === "cyber_gates" && (
          <div className="max-w-3xl mx-auto mt-3 p-4 rounded-2xl bg-cyan-950/75 border-2 border-amber-400/70 text-left space-y-2 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <span>🛡️ CỔNG KHÁM PHÁ LỚN: LÁ CHẮN TOÁN HỌC ĐÃ KHÔI PHỤC (5/5 MẢNH KHIÊN)</span>
              </div>
              <span className="text-xs font-black text-emerald-300">🔑 5/5 Chìa Khóa Vàng</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-1">
              {Array.from({ length: Math.min(5, room.totalQuestions) }).map((_, idx) => {
                const meta = getCyberGateStageMeta(room.examId, idx);
                return (
                  <div key={idx} className="p-2 rounded-xl bg-slate-900/90 border border-cyan-500/40 text-[10px]">
                    <div className="font-extrabold text-amber-300">{meta.icon} Cổng #{idx + 1}</div>
                    <div className="text-slate-200 mt-0.5 leading-snug">{meta.ruleCode}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 4-Team Mobile Final Scoreboard */}
      {room.teamMode && room.teamScores && room.teamScores.length > 0 && (
        <div className="max-w-3xl mx-auto w-full p-4 rounded-2xl bg-slate-900/90 border border-indigo-500/40 space-y-2.5">
          <div className="text-xs font-extrabold uppercase tracking-wider text-indigo-300 text-center">
            🏆 Bảng Xếp Hạng Chung Cuộc 4 Tổ (Tổng Điểm Tổ)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {room.teamScores.map((t, idx) => (
              <div
                key={t.id}
                className={`p-3 rounded-xl border text-center ${
                  idx === 0
                    ? "bg-amber-950/60 border-amber-400 text-amber-200"
                    : "bg-slate-950/80 border-slate-800 text-slate-200"
                }`}
              >
                <div className="text-xs font-black">
                  #{idx + 1} {t.label}
                </div>
                <div className="text-lg font-mono font-black text-amber-300 mt-0.5">{t.score}đ</div>
                <div className="text-[10px] text-slate-400">{t.memberCount} thành viên</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Podium (Staggered Reveal: Top 3 -> Top 2 -> Top 1) */}
      <div className="max-w-2xl mx-auto w-full flex items-end justify-center gap-3 sm:gap-6 pt-8 pb-4">
        {/* Top 2: Silver */}
        {top2 && (
          <div
            className={`flex-1 flex flex-col items-center space-y-2 transition-all duration-700 ${
              podiumStep >= 2 ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
            }`}
          >
            <span className="text-3xl animate-bounce">{getAvatarInfo(top2.avatar).emoji}</span>
            <div className="text-xs font-bold text-slate-300 line-clamp-1">{top2.name}</div>
            <div className="text-xs font-mono text-amber-300">
              {top2.score} đ · {top2.correctCount}/{(top2.answeredCount ?? 0) || room.totalQuestions} câu
            </div>
            <div className="w-full h-32 bg-gradient-to-t from-slate-800 to-slate-700 rounded-t-2xl border-t-4 border-slate-400 flex items-center justify-center font-black text-2xl text-slate-300 shadow-lg">
              2
            </div>
          </div>
        )}

        {/* Top 1: Gold */}
        {top1 && (
          <div
            className={`flex-1 flex flex-col items-center space-y-2 relative -top-6 transition-all duration-700 ${
              podiumStep >= 3 ? "opacity-100 scale-100" : "opacity-0 scale-90 translate-y-10"
            }`}
          >
            <Crown className="w-8 h-8 text-amber-400 animate-bounce" />
            <span className="text-4xl animate-pulse">{getAvatarInfo(top1.avatar).emoji}</span>
            <div className="text-sm font-black text-amber-300 line-clamp-1">{top1.name}</div>
            <div className="text-xs font-mono text-amber-200 font-bold">
              {top1.score} đ · {top1.correctCount}/{(top1.answeredCount ?? 0) || room.totalQuestions} câu
            </div>
            <div className="w-full h-44 bg-gradient-to-t from-amber-600 to-amber-500 rounded-t-2xl border-t-4 border-amber-300 flex items-center justify-center font-black text-4xl text-white shadow-xl shadow-amber-500/20">
              1
            </div>
          </div>
        )}

        {/* Top 3: Bronze */}
        {top3 && (
          <div
            className={`flex-1 flex flex-col items-center space-y-2 transition-all duration-700 ${
              podiumStep >= 1 ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
            }`}
          >
            <span className="text-3xl animate-bounce">{getAvatarInfo(top3.avatar).emoji}</span>
            <div className="text-xs font-bold text-amber-700 line-clamp-1">{top3.name}</div>
            <div className="text-xs font-mono text-amber-300">
              {top3.score} đ · {top3.correctCount}/{(top3.answeredCount ?? 0) || room.totalQuestions} câu
            </div>
            <div className="w-full h-24 bg-gradient-to-t from-amber-950 to-amber-900 rounded-t-2xl border-t-4 border-amber-700 flex items-center justify-center font-black text-2xl text-amber-600 shadow-lg">
              3
            </div>
          </div>
        )}
      </div>

      {/* Special Kahoot/Quizizz Bonus Awards (Whole-Class Motivation) */}
      {room.bonusAwards && room.bonusAwards.length > 0 && (
        <div className="max-w-3xl mx-auto w-full grid grid-cols-1 sm:grid-cols-3 gap-3">
          {room.bonusAwards.map((aw) => (
            <div
              key={aw.id}
              className="p-3.5 rounded-2xl bg-gradient-to-br from-indigo-950/80 to-slate-900 border border-indigo-500/40 text-center space-y-1 shadow-lg"
            >
              <div className="text-2xl">{aw.icon}</div>
              <div className="text-[11px] font-black uppercase tracking-wider text-indigo-300">
                {aw.title}
              </div>
              <div className="text-sm font-black text-amber-300 flex items-center justify-center gap-1.5">
                <span>{getAvatarInfo(aw.avatar).emoji}</span>
                <span className="truncate">{aw.playerName}</span>
              </div>
              <div className="text-[10px] text-slate-400">{aw.subtitle}</div>
            </div>
          ))}
        </div>
      )}

      {/* Class Mastery Distribution & 3-Tab Ranking Switcher */}
      <div className="max-w-4xl mx-auto w-full space-y-4">
        {classSummary.total > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="p-3 rounded-2xl bg-slate-900 border border-indigo-500/40 text-center">
              <div className="text-[11px] font-bold text-indigo-300 uppercase">ĐTB Thực Lực</div>
              <div className="text-xl font-black font-mono text-white mt-0.5">
                {classSummary.avgScore10} <span className="text-xs text-slate-400">/ 10</span>
              </div>
              <div className="text-[10px] text-slate-400">TB đúng {classSummary.avgAccuracyPct}%</div>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-950/50 border border-emerald-500/40 text-center">
              <div className="text-[11px] font-bold text-emerald-300 uppercase">Giỏi (≥ 8.0)</div>
              <div className="text-xl font-black font-mono text-emerald-300 mt-0.5">{classSummary.gioi} HS</div>
              <div className="text-[10px] text-emerald-200/70">
                {Math.round((classSummary.gioi / classSummary.total) * 100)}% lớp
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-sky-950/50 border border-sky-500/40 text-center">
              <div className="text-[11px] font-bold text-sky-300 uppercase">Khá (6.5–7.9)</div>
              <div className="text-xl font-black font-mono text-sky-300 mt-0.5">{classSummary.kha} HS</div>
              <div className="text-[10px] text-sky-200/70">
                {Math.round((classSummary.kha / classSummary.total) * 100)}% lớp
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-amber-950/50 border border-amber-500/40 text-center">
              <div className="text-[11px] font-bold text-amber-300 uppercase">Đạt (5.0–6.4)</div>
              <div className="text-xl font-black font-mono text-amber-300 mt-0.5">{classSummary.dat} HS</div>
              <div className="text-[10px] text-amber-200/70">
                {Math.round((classSummary.dat / classSummary.total) * 100)}% lớp
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-rose-950/50 border border-rose-500/40 text-center col-span-2 sm:col-span-1">
              <div className="text-[11px] font-bold text-rose-300 uppercase">Cần cố gắng</div>
              <div className="text-xl font-black font-mono text-rose-300 mt-0.5">{classSummary.chuaDat} HS</div>
              <div className="text-[10px] text-rose-200/70">Dưới 5.0 điểm</div>
            </div>
          </div>
        )}

        {/* 3-Mode Ranking Switcher */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setRankingTab("game_score")}
            className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
              rankingTab === "game_score"
                ? "bg-amber-500 text-slate-950 shadow-lg"
                : "bg-slate-900 border border-slate-700 text-slate-300 hover:text-white"
            }`}
          >
            🏆 Xếp theo Điểm Thi Đấu
          </button>
          <button
            type="button"
            onClick={() => setRankingTab("mastery_10")}
            className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
              rankingTab === "mastery_10"
                ? "bg-emerald-500 text-slate-950 shadow-lg"
                : "bg-slate-900 border border-slate-700 text-slate-300 hover:text-white"
            }`}
          >
            🎯 Xếp theo Điểm Thực Lực (Thang 10)
          </button>
          {room.teamMode && room.teamScores && room.teamScores.length > 0 && (
            <button
              type="button"
              onClick={() => setRankingTab("teams")}
              className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                rankingTab === "teams"
                  ? "bg-indigo-500 text-white shadow-lg"
                  : "bg-slate-900 border border-slate-700 text-slate-300 hover:text-white"
              }`}
            >
              🚩 Bảng Tổng Sắp 4 Tổ
            </button>
          )}
        </div>
      </div>

      {/* Full Leaderboard Table */}
      {rankingTab === "teams" && room.teamScores ? (
        <div className="max-w-3xl mx-auto w-full rounded-2xl bg-slate-900 border border-indigo-500/40 p-5 space-y-3">
          <h3 className="text-xs font-black uppercase tracking-wider text-indigo-300">
            🚩 Bảng Tổng Sắp Thi Đua 4 Tổ:
          </h3>
          <div className="space-y-2.5">
            {room.teamScores.map((t, i) => (
              <div
                key={t.id}
                className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-center justify-between"
              >
                <div className="flex items-center gap-3">
                  <span className="text-2xl">{i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : "4️⃣"}</span>
                  <div>
                    <div className="text-sm font-black text-white">{t.label}</div>
                    <div className="text-xs text-slate-400">{t.memberCount} thành viên tham gia</div>
                  </div>
                </div>
                <div className="text-xl font-mono font-black text-amber-300">{t.score} điểm</div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="max-w-3xl mx-auto w-full rounded-2xl bg-slate-900 border border-slate-800 p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-300">
              {rankingTab === "mastery_10"
                ? "🎯 Bảng Xếp Hạng Thực Lực Khảo Thí (Thang 10 BGD):"
                : "🏆 Bảng Tổng Sắp Toàn Lớp:"}
            </h3>
            <span className="text-[11px] text-slate-400">{rankedPlayers.length} học sinh</span>
          </div>
          <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
            {rankedPlayers.map((p, idx) => {
              const av = getAvatarInfo(p.avatar);
              const m = computePlayerMastery(
                p.correctCount ?? 0,
                p.answeredCount ?? 0,
                room.totalQuestions,
                room.pacingMode
              );
              const peakStreak = p.maxStreak ?? p.streak ?? 0;
              return (
                <div
                  key={p.id}
                  className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-6 text-center font-black text-slate-300">
                      {idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`}
                    </span>
                    <span className="text-base">{av.emoji}</span>
                    <span className="font-bold text-white">{p.name}</span>
                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/30 text-[10px] font-bold text-indigo-200">
                      Lv.{p.level ?? 1}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${m.gradeCls}`}>
                      {m.score10}/10 · {m.grade} ({p.correctCount}/{m.denom})
                    </span>
                    {peakStreak >= 2 && (
                      <span className="text-[10px] font-bold text-orange-300">🔥×{peakStreak}</span>
                    )}
                  </div>
                  <div className="font-mono font-black text-sm text-amber-300">
                    {rankingTab === "mastery_10" ? `${m.score10} điểm (${p.score}đ)` : `${p.score} điểm`}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-center gap-3 pt-4">
        {room.hardestQuestions && room.hardestQuestions.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setHardestSlideIdx(0);
              setShowHardestModal(true);
            }}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-orange-600 hover:from-rose-700 hover:to-orange-700 text-xs font-black text-white transition-all cursor-pointer flex items-center gap-2 shadow-lg shadow-rose-600/25"
          >
            <Flame className="w-4 h-4" />
            <span>Chữa Top {room.hardestQuestions.length} Câu Sai Nhiều Nhất</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowBonusModal(true)}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-xs font-bold text-white transition-all cursor-pointer flex items-center gap-2 shadow-lg shadow-emerald-600/20"
        >
          <Award className="w-4 h-4" />
          <span>Thưởng thêm Sao ĐGTX lớp</span>
        </button>

        <button
          type="button"
          onClick={downloadMatchExcel}
          className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition-colors cursor-pointer flex items-center gap-2 border border-slate-700"
        >
          <Download className="w-4 h-4" />
          <span>Tải kết quả (Excel)</span>
        </button>

        <Link
          href="/teacher/games"
          className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white transition-colors"
        >
          Trận đấu mới
        </Link>
        <Link
          href="/teacher/exams"
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white transition-colors"
        >
          Về kho đề thi
        </Link>
      </div>

      {/* Top 3 Hardest Questions TV Review Modal */}
      {showHardestModal && room.hardestQuestions && room.hardestQuestions.length > 0 && (() => {
        const item = room.hardestQuestions[hardestSlideIdx] || room.hardestQuestions[0];
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="max-w-3xl w-full rounded-3xl bg-slate-900 border-2 border-rose-500/50 p-6 sm:p-8 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div>
                  <span className="px-2.5 py-1 rounded-full bg-rose-500/20 text-rose-300 text-[11px] font-black uppercase">
                    Chữa câu sai #{hardestSlideIdx + 1}/{room.hardestQuestions.length} · Tỷ lệ sai {item.wrongRate}% ({item.wrongCount}/{item.totalAttempts} lượt)
                  </span>
                  <h3 className="text-lg font-black text-white mt-1.5">
                    Câu {item.questionIndex + 1} trong đề
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowHardestModal(false)}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 cursor-pointer"
                >
                  Đóng ✕
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 text-base sm:text-lg text-slate-100 leading-relaxed">
                <MathText content={item.text} />
              </div>

              {item.options && item.options.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {item.options.map((opt) => {
                    const isRight = opt.id === item.correctAnswer;
                    return (
                      <div
                        key={opt.id}
                        className={`p-3 rounded-xl border text-sm flex items-start gap-2 ${
                          isRight
                            ? "bg-emerald-950/70 border-emerald-400 text-emerald-100 font-bold"
                            : "bg-slate-950/60 border-slate-800 text-slate-400"
                        }`}
                      >
                        <span className="font-black">{opt.id}.</span>
                        <MathText content={opt.text} />
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="p-4 rounded-2xl bg-emerald-950/40 border border-emerald-500/40 space-y-1.5">
                <div className="text-xs font-black uppercase tracking-wider text-emerald-400">
                  ✅ Đáp án đúng: {item.correctAnswer}
                </div>
                {item.explanation ? (
                  <div className="text-sm text-emerald-100 leading-relaxed">
                    <MathText content={item.explanation} />
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 italic">
                    (Câu này chưa có hướng dẫn giải [HDG] — GV có thể giảng trực tiếp trên bảng)
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={hardestSlideIdx === 0}
                  onClick={() => setHardestSlideIdx((i) => Math.max(0, i - 1))}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
                >
                  ← Câu trước
                </button>
                <button
                  type="button"
                  disabled={hardestSlideIdx >= room.hardestQuestions.length - 1}
                  onClick={() =>
                    setHardestSlideIdx((i) => Math.min((room.hardestQuestions?.length || 1) - 1, i + 1))
                  }
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
                >
                  Câu tiếp theo →
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Bonus Points Modal */}
      {showBonusModal && (
        <HostBonusPointsModal
          availableClasses={availableClasses}
          selectedClass={selectedClass}
          onSelectClass={setSelectedClass}
          top1Bonus={top1Bonus}
          setTop1Bonus={setTop1Bonus}
          top2Bonus={top2Bonus}
          setTop2Bonus={setTop2Bonus}
          top3Bonus={top3Bonus}
          setTop3Bonus={setTop3Bonus}
          otherBonus={otherBonus}
          setOtherBonus={setOtherBonus}
          isSavingBonus={isSavingBonus}
          bonusSuccess={bonusSuccess}
          onClose={() => setShowBonusModal(false)}
          onConfirm={handleSaveBonusPoints}
        />
      )}
    </div>
  );
}
