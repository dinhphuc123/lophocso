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
  Heart,
  Volume2,
  VolumeX,
  Camera,
  Printer,
  Download,
  Award,
  BookOpen,
  X,
  QrCode,
  Maximize2,
  Trophy
} from "lucide-react";
import { RoomView, PlayerView } from "@/lib/game-store";
import { getCyberGateStageMeta, CYBER_GATES_PACKS } from "@/lib/cyber-gates-presets";
import { CyberScenarioSvg, CyberShieldTray, speakVietnameseText, stopVietnameseSpeech } from "@/components/games/CyberGatesView";
import { MathText } from "@/components/MathText";
import { QrCodeSvg } from "@/components/QrCodeSvg";
import { playSfx, launchConfetti, setSoundMuted, playLobbyBgm, playCountdownBgm, stopBgm } from "@/lib/effects";
import { getAvatarInfo } from "@/lib/avatars";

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

  // Auto-save game results state
  const [autoSaveStatus, setAutoSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [autoSavedCount, setAutoSavedCount] = useState(0);
  const autoSaveDoneRef = useRef(false);

  // Bonus points & export modal states
  const [showBonusModal, setShowBonusModal] = useState(false);
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);
  const [selectedClass, setSelectedClass] = useState("");
  const [top1Bonus, setTop1Bonus] = useState(2.0);
  const [top2Bonus, setTop2Bonus] = useState(1.5);
  const [top3Bonus, setTop3Bonus] = useState(1.0);
  const [otherBonus, setOtherBonus] = useState(0.5);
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
    const sorted = [...(room.players || [])].sort((a, b) => b.score - a.score);
    const rows = [
      ["Hạng", "Tên học sinh", "Linh vật", "Điểm số", "Số câu đúng", "Chuỗi đúng cao nhất", "Số mạng còn lại"],
      ...sorted.map((p, idx) => [
        idx + 1,
        p.name,
        getAvatarInfo(p.avatar).name,
        p.score,
        p.correctCount ?? 0,
        p.streak,
        p.lives ?? 3,
      ]),
    ];
    const csvContent = "\uFEFF" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Bang_diem_game_${room.examTitle.replace(/[^a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF]/g, "_")}_PIN_${pin}.csv`;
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

    const startPolling = () => {
      if (fallbackTimer) return;
      fallbackTimer = setInterval(pollOnce, 1500);
    };

    // Immediate fetch so view renders without waiting for SSE initial handshake
    pollOnce();
    startPolling();

    try {
      es = new EventSource(`/api/games/rooms/${pin}/events`);
      es.onmessage = (e) => {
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
      if (fallbackTimer) clearInterval(fallbackTimer);
    };
  }, [pin]);

  const controlBusyRef = useRef(false);

  // Smooth 1-second local countdown synced to server remainingMs
  const [hostCountdown, setHostCountdown] = useState<number>(0);
  useEffect(() => {
    if (!room || room.state !== "question") {
      setHostCountdown(0);
      return;
    }
    setHostCountdown(Math.ceil((room.remainingMs ?? 0) / 1000));
    const timer = setInterval(() => {
      setHostCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.currentQuestionIndex, room?.state]);

  const sendControl = async (command: "start" | "next" | "reveal" | "end") => {
    if (controlBusyRef.current) return;
    controlBusyRef.current = true;
    try {
      const res = await fetch(`/api/games/rooms/${pin}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "control", command }),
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
                : room.mode === "farm"
                ? "🌾"
                : room.mode === "race"
                ? "🏎️"
                : room.mode === "golden_bell"
                ? "🔔"
                : room.mode === "cyber_gates"
                ? "🛡️"
                : "💃"}
            </span>
            <div>
              <h1 className="text-lg sm:text-xl font-black text-amber-400 uppercase tracking-wider">
                {room.mode === "arena"
                  ? "Đấu Trường RPG"
                  : room.mode === "bomb"
                  ? "Gỡ Bom Sinh Tử"
                  : room.mode === "farm"
                  ? "Nông Trại Vui Vẻ"
                  : room.mode === "race"
                  ? "Đường Đua Tri Thức F1"
                  : room.mode === "golden_bell"
                  ? "Rung Chuông Vàng"
                  : room.mode === "cyber_gates"
                  ? "Mật Vụ Toán Học: Giải Mã 5 Cánh Cổng Bí Ẩn"
                  : "Vũ Điệu Tri Thức"}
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

          {/* Joined Players */}
          <div className="max-w-3xl mx-auto pt-4">
            <div className="text-xs font-semibold text-slate-400 mb-3 flex items-center justify-center gap-2">
              <Users className="w-4 h-4 text-emerald-400" />
              <span>Danh sách học sinh sẵn sàng ({playersList.length}):</span>
            </div>

            {playersList.length === 0 ? (
              <div className="p-6 rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 text-xs text-slate-500 animate-pulse">
                Đang đợi các em học sinh nhập mã PIN...
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-2.5 max-h-48 overflow-y-auto p-2">
                {playersList.map((p) => {
                  const av = getAvatarInfo(p.avatar);
                  return (
                    <div
                      key={p.id}
                      className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700/80 text-xs font-bold text-slate-100 flex items-center gap-2 shadow-md animate-in fade-in zoom-in-95 duration-200"
                    >
                      <span className="text-base">{av.emoji}</span>
                      <span>{p.name}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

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

          {/* Mode Farm */}
          {room.mode === "farm" && (
            <div className="flex items-center gap-3">
              <span className="text-3xl animate-bounce">🥕</span>
              <div>
                <div className="text-xs font-bold text-emerald-400 uppercase tracking-widest">
                  Nông trại trù phú
                </div>
                <div className="text-sm font-black text-emerald-300">
                  Tổng nông sản thu hoạch: {room.farmCrops} 🌾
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
                  Rung Chuông Vàng ({playersList.filter(p => (p.lives ?? 3) > 0).length}/{playersList.length} thí sinh trên sàn)
                </div>
                <div className="text-sm font-black text-amber-200">
                  Ai sẽ là người trụ lại cuối cùng rung chuông?
                </div>
              </div>
            </div>
          )}

          {/* Mode Dance: Vũ điệu tri thức */}
          {room.mode === "dance" && (
            <div className="flex items-center gap-3">
              <span className="text-3xl animate-bounce">💃</span>
              <div>
                <div className="text-xs font-bold text-purple-400 uppercase tracking-widest">
                  Vũ Điệu Tri Thức (Combo Dance Fever)
                </div>
                <div className="text-sm font-black text-purple-200">
                  Chuỗi combo cao nhất: {Math.max(0, ...playersList.map(p => p.streak || 0))} Hits 🔥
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

          {/* Question Counter & Submissions */}
          <div className="flex items-center gap-3 shrink-0">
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
            {!isReveal && hostCountdown > 0 && (
              <div
                className={`px-3.5 py-1.5 rounded-xl border text-xs font-mono font-black transition-colors ${
                  hostCountdown <= 5
                    ? "bg-rose-950 border-rose-500 text-rose-300 animate-pulse"
                    : "bg-amber-950 border-amber-800 text-amber-300"
                }`}
              >
                ⏳ {hostCountdown}s
              </div>
            )}

            <div className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">
              Câu {room.currentQuestionIndex + 1} / {room.totalQuestions}
            </div>

            <div className="px-3 py-1.5 rounded-xl bg-blue-950 border border-blue-800 text-blue-300 text-xs font-bold">
              Đã nộp: {answeredCount}/{playersList.length}
            </div>
          </div>
        </div>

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

            {room.mode !== "cyber_gates" && (
              <div className="p-6 sm:p-8 rounded-3xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
                <div className="text-xs uppercase tracking-widest text-amber-400 font-bold">
                  {currentQ.level && `[${currentQ.level}] · `}
                  {currentQ.type === "multiple_choice"
                    ? "Chọn 1 đáp án đúng"
                    : currentQ.type === "true_false"
                    ? "Đúng / Sai"
                    : "Trả lời ngắn"}
                </div>

                <div className="text-[20pt] sm:text-[24pt] font-bold leading-relaxed text-slate-100">
                  <MathText content={currentQ.text} />
                </div>

                {currentQ.imageUrl && (
                  <div className="flex justify-center pt-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={currentQ.imageUrl}
                      alt="Hình minh họa"
                      className="max-h-60 rounded-xl bg-white p-2 border border-slate-700 shadow-md object-contain"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Multiple Choice Options */}
            {currentQ.type === "multiple_choice" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-left">
                {currentQ.options.map((opt) => {
                  const isCorrect = isReveal && opt.id === room.correct;
                  const theme = CHOICE_THEMES[opt.id] || { bg: "bg-slate-800", bar: "bg-slate-500" };

                  return (
                    <div
                      key={opt.id}
                      className={`p-4 sm:p-5 rounded-2xl border-2 text-white shadow-md flex items-center justify-between transition-all ${
                        theme.bg
                      } ${isReveal && !isCorrect ? "opacity-30" : ""} ${
                        isReveal && isCorrect ? "ring-4 ring-white scale-102 font-bold" : ""
                      }`}
                    >
                      <div className="flex items-center gap-3.5">
                        <span className="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center font-black text-xl shrink-0 shadow-inner">
                          {opt.id}
                        </span>
                        <span className="text-[18pt] sm:text-[20pt] font-semibold leading-snug">
                          <MathText content={opt.text} />
                        </span>
                      </div>

                      {isCorrect && (
                        <CheckCircle2 className="w-6 h-6 text-white shrink-0" />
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

            {/* True / False Reveal */}
            {isReveal && currentQ.type === "true_false" && typeof room.correct === "object" && room.correct !== null && (
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 text-left space-y-2">
                <div className="text-xs font-bold text-amber-400 uppercase">Đáp án Đúng/Sai:</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {Object.entries(room.correct as Record<string, boolean>).map(([stmtId, val]) => (
                    <div key={stmtId} className="p-2 rounded-xl bg-slate-800 flex items-center justify-between text-xs font-bold">
                      <span>Ý {stmtId}:</span>
                      <span className={val ? "text-emerald-400" : "text-rose-400"}>
                        {val ? "ĐÚNG" : "SAI"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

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
          <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="max-w-2xl w-full p-6 sm:p-8 rounded-3xl bg-slate-900 border-2 border-indigo-500/50 shadow-2xl space-y-6 text-center">
              <div className="space-y-1">
                <div className="text-xs font-bold text-amber-400 uppercase tracking-widest flex items-center justify-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-400" />
                  <span>BẢNG XẾP HẠNG TOP 5 · SAU CÂU {room.currentQuestionIndex + 1}/{room.totalQuestions}</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-black text-white">
                  Đỉnh Cao Tri Thức
                </h2>
              </div>

              {/* Top 5 list */}
              <div className="space-y-2.5 max-w-lg mx-auto">
                {playersList.slice(0, 5).map((p, idx) => {
                  const av = getAvatarInfo(p.avatar);
                  const rankMedals = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣"];
                  const rankBg = [
                    "bg-gradient-to-r from-amber-500/20 via-amber-500/10 to-transparent border-amber-400/80 shadow-amber-500/10",
                    "bg-gradient-to-r from-slate-300/20 via-slate-300/10 to-transparent border-slate-300/80 shadow-slate-300/10",
                    "bg-gradient-to-r from-amber-700/20 via-amber-700/10 to-transparent border-amber-600/80 shadow-amber-700/10",
                    "bg-slate-950/80 border-slate-800",
                    "bg-slate-950/80 border-slate-800",
                  ];
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between p-3.5 rounded-2xl border-2 transition-all shadow-md ${rankBg[idx] || "bg-slate-950/80 border-slate-800"}`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-2xl w-8 text-center">{rankMedals[idx] || `#${idx + 1}`}</span>
                        <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center text-xl shadow-inner">
                          {av.emoji}
                        </div>
                        <div className="text-left">
                          <div className="text-base font-bold text-white leading-tight">{p.name}</div>
                          {p.streak > 1 && (
                            <div className="text-[11px] font-extrabold text-amber-400 flex items-center gap-1">
                              <Flame className="w-3 h-3 fill-amber-400" />
                              <span>Chuỗi ×{p.streak} đúng liên tiếp!</span>
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="font-mono text-xl font-black text-amber-300 bg-black/40 px-3.5 py-1.5 rounded-xl border border-white/10">
                        {p.score} đ
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Action buttons */}
              <div className="flex items-center justify-between border-t border-slate-800 pt-4 max-w-lg mx-auto">
                <button
                  type="button"
                  onClick={() => setLeaderboardModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
                >
                  Quay lại xem đáp án
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLeaderboardModalOpen(false);
                    sendControl("next");
                  }}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-blue-500/20 cursor-pointer"
                >
                  <span>{room.currentQuestionIndex + 1 < room.totalQuestions ? "Câu tiếp theo" : "Xem Tổng Kết"}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}
        {qrModalElement}
      </div>
    );
  }

  // ==========================================
  // VIEW 3: PODIUM & LEADERBOARD (Ended)
  // ==========================================
  const top1 = playersList[0];
  const top2 = playersList[1];
  const top3 = playersList[2];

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
          {autoSaveStatus === "saving" && <><Sparkles className="w-3 h-3 animate-spin" /> Đang tự động lưu kết quả vào sổ điểm...</>}
          {autoSaveStatus === "saved" && <><CheckCircle2 className="w-3 h-3" /> Đã tự động lưu {autoSavedCount} kết quả vào sổ điểm!</>}
          {autoSaveStatus === "error" && <>⚠️ Chưa lưu được — dùng nút &quot;Cộng điểm&quot; bên dưới</>}
          {autoSaveStatus === "idle" && <>⏳ Đang xử lý kết quả...</>}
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

      {/* Podium */}
      <div className="max-w-2xl mx-auto w-full flex items-end justify-center gap-3 sm:gap-6 pt-8 pb-4">
        {/* Top 2: Silver */}
        {top2 && (
          <div className="flex-1 flex flex-col items-center space-y-2">
            <span className="text-3xl animate-bounce">{getAvatarInfo(top2.avatar).emoji}</span>
            <div className="text-xs font-bold text-slate-300 line-clamp-1">{top2.name}</div>
            <div className="text-xs font-mono text-amber-300">{top2.score} đ</div>
            <div className="w-full h-32 bg-gradient-to-t from-slate-800 to-slate-700 rounded-t-2xl border-t-4 border-slate-400 flex items-center justify-center font-black text-2xl text-slate-300 shadow-lg">
              2
            </div>
          </div>
        )}

        {/* Top 1: Gold */}
        {top1 && (
          <div className="flex-1 flex flex-col items-center space-y-2 relative -top-6">
            <Crown className="w-8 h-8 text-amber-400 animate-bounce" />
            <span className="text-4xl animate-pulse">{getAvatarInfo(top1.avatar).emoji}</span>
            <div className="text-sm font-black text-amber-300 line-clamp-1">{top1.name}</div>
            <div className="text-xs font-mono text-amber-200 font-bold">{top1.score} đ</div>
            <div className="w-full h-44 bg-gradient-to-t from-amber-600 to-amber-500 rounded-t-2xl border-t-4 border-amber-300 flex items-center justify-center font-black text-4xl text-white shadow-xl shadow-amber-500/20">
              1
            </div>
          </div>
        )}

        {/* Top 3: Bronze */}
        {top3 && (
          <div className="flex-1 flex flex-col items-center space-y-2">
            <span className="text-3xl animate-bounce">{getAvatarInfo(top3.avatar).emoji}</span>
            <div className="text-xs font-bold text-amber-700 line-clamp-1">{top3.name}</div>
            <div className="text-xs font-mono text-amber-300">{top3.score} đ</div>
            <div className="w-full h-24 bg-gradient-to-t from-amber-950 to-amber-900 rounded-t-2xl border-t-4 border-amber-700 flex items-center justify-center font-black text-2xl text-amber-600 shadow-lg">
              3
            </div>
          </div>
        )}
      </div>

      {/* Full Leaderboard Table */}
      <div className="max-w-xl mx-auto w-full rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-2">
        <h3 className="text-xs font-bold uppercase text-slate-400 mb-2">Bảng tổng sắp toàn lớp:</h3>
        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
          {playersList.map((p, idx) => {
            const av = getAvatarInfo(p.avatar);
            return (
              <div
                key={p.id}
                className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="w-5 text-center font-bold text-slate-400">#{idx + 1}</span>
                  <span className="text-base">{av.emoji}</span>
                  <span className="font-semibold text-slate-200">{p.name}</span>
                  {room.mode === "bomb" && (
                    <span className="flex items-center text-rose-400 text-[10px]">
                      <Heart className="w-3 h-3 fill-rose-500 inline mr-0.5" /> {p.lives}
                    </span>
                  )}
                  {room.mode === "farm" && (
                    <span className="text-emerald-400 text-[10px]">
                      🌾 {p.crops}
                    </span>
                  )}
                  {room.mode === "cyber_gates" && (
                    <span className="text-amber-300 text-[10px] font-bold">
                      🔑 {p.crops}/5 Khiên
                    </span>
                  )}
                </div>
                <span className="font-mono font-bold text-amber-400">{p.score} điểm</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-center gap-3 pt-4">
        <button
          type="button"
          onClick={() => setShowBonusModal(true)}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-xs font-bold text-white transition-all cursor-pointer flex items-center gap-2 shadow-lg shadow-emerald-600/20"
        >
          <Award className="w-4 h-4" />
          <span>Cộng điểm vào Sổ điểm lớp</span>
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

      {/* Bonus Points Modal */}
      {showBonusModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden text-left space-y-4 p-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-emerald-400" />
                <h3 className="font-bold text-sm text-white">Cộng điểm thưởng vào Sổ điểm lớp</h3>
              </div>
              <button
                onClick={() => setShowBonusModal(false)}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {bonusSuccess ? (
              <div className="p-4 rounded-xl bg-emerald-950/60 border border-emerald-800 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                <div className="font-bold text-sm text-emerald-300">Đã cộng điểm vào Sổ điểm thành công!</div>
                <p className="text-xs text-emerald-400/80">Điểm đã được ghi nhận trong danh sách lớp {selectedClass}.</p>
              </div>
            ) : (
              <div className="space-y-4 text-xs text-slate-300">
                <div className="space-y-1.5">
                  <label className="font-bold text-white">1. Chọn lớp học nhận điểm:</label>
                  {availableClasses.length > 0 ? (
                    <select
                      value={selectedClass}
                      onChange={(e) => setSelectedClass(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-semibold focus:outline-none focus:border-emerald-500"
                    >
                      {availableClasses.map((cls) => (
                        <option key={cls} value={cls}>
                          Lớp {cls}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="text-slate-400 italic">Chưa có lớp nào trong danh mục lớp học.</div>
                  )}
                </div>

                <div className="space-y-2 pt-1">
                  <label className="font-bold text-white">2. Mức điểm thưởng (thang 10):</label>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                      <span className="text-[11px] text-amber-400 font-bold">🥇 Hạng 1 (Top 1)</span>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="10"
                        value={top1Bonus}
                        onChange={(e) => setTop1Bonus(Number(e.target.value))}
                        className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-mono font-bold"
                      />
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                      <span className="text-[11px] text-slate-300 font-bold">🥈 Hạng 2 (Top 2)</span>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="10"
                        value={top2Bonus}
                        onChange={(e) => setTop2Bonus(Number(e.target.value))}
                        className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-mono font-bold"
                      />
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                      <span className="text-[11px] text-amber-600 font-bold">🥉 Hạng 3 (Top 3)</span>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="10"
                        value={top3Bonus}
                        onChange={(e) => setTop3Bonus(Number(e.target.value))}
                        className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-mono font-bold"
                      />
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                      <span className="text-[11px] text-slate-400 font-bold">🎖️ Học sinh còn lại</span>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="10"
                        value={otherBonus}
                        onChange={(e) => setOtherBonus(Number(e.target.value))}
                        className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-mono font-bold"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowBonusModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    disabled={isSavingBonus || !selectedClass}
                    onClick={handleSaveBonusPoints}
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {isSavingBonus ? <Sparkles className="w-3.5 h-3.5 animate-spin" /> : null}
                    <span>Xác nhận cộng điểm</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
