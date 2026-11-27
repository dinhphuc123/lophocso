"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Swords,
  Bomb,
  Sparkles,
  Play,
  Trophy,
  Bell,
  Gauge,
  Gamepad2,
  Clock,
  Presentation,
  Shield,
  Gift,
  Smartphone,
  Tv,
  QrCode,
  Share2,
} from "lucide-react";
import { ClassRoom, Exam } from "@/lib/types";
import { GameControlMode, GameMode, GamePacingMode } from "@/lib/game-store";
import { CYBER_GATES_PACKS } from "@/lib/cyber-gates-presets";
import { ARCADE_GAMES, ARCADE_CATEGORIES } from "@/lib/arcade-catalog";
import { inferQuestionTimeSec } from "@/lib/question-timer";

const VALID_MODES: GameMode[] = [
  "golden_bell",
  "race",
  "mystery_box",
  "arena",
  "bomb",
  "cyber_gates",
];

function GamesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedExamId = searchParams.get("examId");
  const modeParam = searchParams.get("mode") as GameMode | null;
  const tabParam = searchParams.get("tab") as "multiplayer" | "arcade" | null;

  const [activeTab, setActiveTab] = useState<"multiplayer" | "arcade">(
    tabParam === "arcade" ? "arcade" : "multiplayer"
  );
  const [selectedArcadeCat, setSelectedArcadeCat] = useState<string>("Tất cả");

  const [exams, setExams] = useState<Exam[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [selectedClassName, setSelectedClassName] = useState<string>("");
  const [selectedExamId, setSelectedExamId] = useState<string>(
    preselectedExamId || CYBER_GATES_PACKS[0].exam.id
  );
  const [selectedMode, setSelectedMode] = useState<GameMode>(
    modeParam && VALID_MODES.includes(modeParam) ? modeParam : "golden_bell"
  );
  const [controlMode, setControlMode] = useState<GameControlMode>("mobile_pin");
  const [pacingMode, setPacingMode] = useState<GamePacingMode>("synchronized");
  const [rushDurationMin, setRushDurationMin] = useState<number>(5);
  const [teamMode, setTeamMode] = useState<boolean>(false);
  const [questionTimers, setQuestionTimers] = useState<Record<string, number>>({});
  const [showTimerEditor, setShowTimerEditor] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedSolo, setCopiedSolo] = useState(false);

  const handleSelectMode = (mode: GameMode) => {
    setSelectedMode(mode);
    router.replace(`/teacher/games?mode=${mode}&tab=multiplayer`, { scroll: false });
  };

  const handleSwitchTab = (tab: "multiplayer" | "arcade") => {
    setActiveTab(tab);
    router.replace(`/teacher/games?tab=${tab}`, { scroll: false });
  };

  useEffect(() => {
    Promise.all([
      fetch("/api/exams").then((r) => r.json()).catch(() => ({ success: false })),
      fetch("/api/classes").then((r) => r.json()).catch(() => ({ success: false })),
    ]).then(([d, clsData]) => {
      if (d.success && Array.isArray(d.exams)) {
        setExams(d.exams);
        if (!preselectedExamId && d.exams.length > 0) {
          setSelectedExamId(d.exams[0].id);
        }
      }
      if (clsData.success && Array.isArray(clsData.classes) && clsData.classes.length > 0) {
        setClasses(clsData.classes);
        setSelectedClassName(clsData.classes[0].name);
      }
    });
  }, [preselectedExamId]);

  const activeExamObj: Exam | undefined =
    exams.find((e) => e.id === selectedExamId) ||
    CYBER_GATES_PACKS.find((p) => p.exam.id === selectedExamId)?.exam;

  // Hydrate per-question timer map whenever exam changes
  useEffect(() => {
    if (!activeExamObj) return;
    const nextMap: Record<string, number> = {};
    activeExamObj.questions
      .filter((q) => q.type !== "essay")
      .forEach((q) => {
        nextMap[q.id] =
          typeof q.timeLimitSec === "number"
            ? q.timeLimitSec
            : inferQuestionTimeSec({ type: q.type, level: q.level });
      });
    setQuestionTimers(nextMap);
  }, [activeExamObj]);

  const applyBulkTimers = (val: "smart" | number) => {
    if (!activeExamObj) return;
    const next: Record<string, number> = {};
    activeExamObj.questions
      .filter((q) => q.type !== "essay")
      .forEach((q) => {
        next[q.id] =
          val === "smart" ? inferQuestionTimeSec({ type: q.type, level: q.level }) : val;
      });
    setQuestionTimers(next);
  };

  const handleCreateRoom = async () => {
    if (!selectedExamId) {
      setError("Vui lòng chọn một đề thi để bắt đầu");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/games/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examId: selectedExamId,
          mode: selectedMode,
          controlMode,
          pacingMode: controlMode === "mobile_pin" ? pacingMode : pacingMode === "untimed" ? "untimed" : "synchronized",
          rushDurationSec: rushDurationMin * 60,
          teamMode: controlMode === "mobile_pin" ? teamMode : false,
          className: selectedClassName || undefined,
          questionTimers,
        }),
      });
      const data = await res.json();
      if (data.success && data.room) {
        try {
          sessionStorage.setItem(`dethiso_host_room_${data.room.pin}`, JSON.stringify(data.room));
        } catch {}
        router.push(`/teacher/games/host/${data.room.pin}`);
      } else {
        setError(data.error || "Không thể tạo phòng game");
      }
    } catch {
      setError("Lỗi kết nối máy chủ");
    } finally {
      setLoading(false);
    }
  };

  const copySoloLink = () => {
    if (!selectedExamId || typeof window === "undefined") return;
    const url = `${window.location.origin}/play/solo/${selectedExamId}?mode=${selectedMode}`;
    navigator.clipboard.writeText(url);
    setCopiedSolo(true);
    setTimeout(() => setCopiedSolo(false), 2500);
  };

  const handleCreateArcadeRoom = async (arcadeGameId: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/games/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          arcadeGameId,
          arcadeQuestionCount: 12,
          mode: "race",
          controlMode: "mobile_pin",
          pacingMode: "rush",
          rushDurationSec: 240,
          teamMode,
          className: selectedClassName || undefined,
        }),
      });
      const data = await res.json();
      if (data.success && data.room) {
        try {
          sessionStorage.setItem(`dethiso_host_room_${data.room.pin}`, JSON.stringify(data.room));
        } catch {}
        router.push(`/teacher/games/host/${data.room.pin}`);
      } else {
        setError(data.error || "Không thể tạo phòng PIN Arcade");
      }
    } catch {
      setError("Lỗi kết nối máy chủ");
    } finally {
      setLoading(false);
    }
  };

  const filteredArcadeGames =
    selectedArcadeCat === "Tất cả"
      ? ARCADE_GAMES
      : ARCADE_GAMES.filter((g) => g.category === selectedArcadeCat);

  const playableQuestions = (activeExamObj?.questions || []).filter((q) => q.type !== "essay");

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <Link
            href="/teacher/exams"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kho đề thi</span>
          </Link>
          <h2 className="text-xl sm:text-2xl font-black text-foreground flex items-center gap-2">
            <span>🎮 Trung Tâm Gamification Toán THPT V2</span>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
              V1 NÂNG CẤP
            </span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Đấu trường Điện thoại (Đồng bộ &amp; Đua Tốc Độ), Thẻ Plickers 50 mã, 4 Tổ trên Tivi, Giao bài Tự luyện 24/7 và Arcade Toán THPT.
          </p>
        </div>

        <div className="flex items-center p-1 bg-muted rounded-xl border border-border">
          <button
            type="button"
            onClick={() => handleSwitchTab("multiplayer")}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === "multiplayer"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Trophy className="w-3.5 h-3.5 text-amber-500" />
            <span>Đấu trường Đề thi</span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchTab("arcade")}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === "arcade"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5 text-emerald-500" />
            <span>Arcade Toán THPT (10-11-12)</span>
          </button>
        </div>
      </div>

      {activeTab === "multiplayer" ? (
        <>
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300 text-xs flex items-center justify-between">
              <span>{error}</span>
            </div>
          )}

          {/* 1. Choose Classroom Control Scenario */}
          <div className="space-y-3">
            <label className="text-sm font-bold text-foreground block">
              1. Chọn phương thức học sinh tham gia trên lớp:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div
                onClick={() => setControlMode("mobile_pin")}
                className={`p-4 rounded-2xl border-2 cursor-pointer transition-all space-y-1.5 ${
                  controlMode === "mobile_pin"
                    ? "border-blue-500 bg-blue-50/50 dark:bg-blue-950/30 shadow-xs"
                    : "border-border bg-card hover:border-blue-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <Smartphone className="w-5 h-5 text-blue-600" />
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-600 text-white">
                    PHỔ BIẾN NHẤT
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">Học sinh bấm Điện thoại (PIN / QR)</div>
                <p className="text-xs text-muted-foreground">
                  Quét QR đăng nhập 1-chạm bằng STT + PIN lớp. Hỗ trợ Đua Tốc Độ cá nhân hoặc Đồng bộ từng câu.
                </p>
              </div>

              <div
                onClick={() => setControlMode("plickers_class")}
                className={`p-4 rounded-2xl border-2 cursor-pointer transition-all space-y-1.5 ${
                  controlMode === "plickers_class"
                    ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30 shadow-xs"
                    : "border-border bg-card hover:border-indigo-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <QrCode className="w-5 h-5 text-indigo-600" />
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-600 text-white">
                    KHÔNG CẦN ĐT HS
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">Quét Thẻ Plickers Cả Lớp (50 Mã)</div>
                <p className="text-xs text-muted-foreground">
                  Nạp sẵn toàn bộ danh sách lớp vào phòng ngay lập tức. GV dùng điện thoại quét thẻ A•B•C•D.
                </p>
              </div>

              <div
                onClick={() => setControlMode("tv_teams")}
                className={`p-4 rounded-2xl border-2 cursor-pointer transition-all space-y-1.5 ${
                  controlMode === "tv_teams"
                    ? "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 shadow-xs"
                    : "border-border bg-card hover:border-emerald-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <Tv className="w-5 h-5 text-emerald-600" />
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-600 text-white">
                    SIÊU TỐC 0 THIẾT BỊ
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">4 Tổ Thi Đấu Trực Tiếp Trên Tivi</div>
                <p className="text-xs text-muted-foreground">
                  Tự tạo sẵn Tổ 1–4 trên màn hình Tivi. Đại diện tổ giơ tay trả lời và mở Hộp Bí Ẩn.
                </p>
              </div>
            </div>
          </div>

          {/* 2. Choose 5 THPT Stages */}
          <div className="space-y-3">
            <label className="text-sm font-bold text-foreground block">
              2. Chọn sân khấu trò chơi Toán THPT:
            </label>
            {controlMode === "mobile_pin" && (
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30 cursor-pointer">
                <div>
                  <div className="text-xs font-extrabold text-indigo-800 dark:text-indigo-200">
                    🚩 Bật chế độ Đấu 4 Tổ trên Điện thoại (Tổ 1 – Tổ 4)
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Học sinh tự chọn Tổ khi vào phòng PIN; điểm từng em cộng dồn vào Tổng điểm Tổ trên màn chiếu TV.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={teamMode}
                  onChange={(e) => setTeamMode(e.target.checked)}
                  className="w-5 h-5 accent-indigo-600 cursor-pointer shrink-0"
                />
              </label>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div
                onClick={() => handleSelectMode("golden_bell")}
                className={`p-4 rounded-2xl border-2 cursor-pointer space-y-2 transition-all ${
                  selectedMode === "golden_bell"
                    ? "border-amber-500 bg-amber-50/50 dark:bg-amber-950/30 shadow-sm"
                    : "border-border bg-card hover:border-amber-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <Bell className="w-6 h-6 text-amber-600" />
                  <span className="text-[10px] px-2 py-0.5 rounded bg-amber-600 text-white font-bold">
                    CÓ PHAO CỨU TRỢ
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">🔔 Rung Chuông Vàng (50 Ghế)</div>
                <p className="text-xs text-muted-foreground">
                  Sàn đấu 50 ghế theo STT lớp. Trả lời sai rời sàn, thầy/cô có nút tung Phao Cứu Trợ hồi sinh cả lớp!
                </p>
              </div>

              <div
                onClick={() => handleSelectMode("mystery_box")}
                className={`p-4 rounded-2xl border-2 cursor-pointer space-y-2 transition-all ${
                  selectedMode === "mystery_box"
                    ? "border-purple-500 bg-purple-50/50 dark:bg-purple-950/30 shadow-sm"
                    : "border-border bg-card hover:border-purple-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <Gift className="w-6 h-6 text-purple-600" />
                  <span className="text-[10px] px-2 py-0.5 rounded bg-purple-600 text-white font-bold">
                    MỚI · BAMBOOZLE
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">🎁 Chiếc Hộp Bí Ẩn (Mystery Box)</div>
                <p className="text-xs text-muted-foreground">
                  Làm đúng câu Toán được mở 1 trong 16 hộp trên điện thoại: +300đ, Nhân đôi, Cướp 25% điểm, Hoán đổi Top 1 hoặc Khiên!
                </p>
              </div>

              <div
                onClick={() => handleSelectMode("race")}
                className={`p-4 rounded-2xl border-2 cursor-pointer space-y-2 transition-all ${
                  selectedMode === "race"
                    ? "border-blue-500 bg-blue-50/50 dark:bg-blue-950/30 shadow-sm"
                    : "border-border bg-card hover:border-blue-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <Gauge className="w-6 h-6 text-blue-600" />
                  <span className="text-[10px] px-2 py-0.5 rounded bg-blue-600 text-white font-bold">
                    TỐC ĐỘ F1
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">🏎️ Đường Đua Đại Lộ F1</div>
                <p className="text-xs text-muted-foreground">
                  Đường đua 6 làn xe F1 trực tiếp trên Tivi. Chuỗi đúng liên tiếp kích hoạt lửa Nitro tăng tốc vượt mặt.
                </p>
              </div>

              <div
                onClick={() => handleSelectMode("arena")}
                className={`p-4 rounded-2xl border-2 cursor-pointer space-y-2 transition-all ${
                  selectedMode === "arena"
                    ? "border-rose-500 bg-rose-50/50 dark:bg-rose-950/30 shadow-sm"
                    : "border-border bg-card hover:border-rose-300"
                }`}
              >
                <Swords className="w-6 h-6 text-rose-600" />
                <div className="font-bold text-sm text-foreground">⚔️ Đấu Trường Hiệp Lực Hạ Boss</div>
                <p className="text-xs text-muted-foreground">
                  Cả lớp hợp lực công kích Rồng Hắc Long. Trả lời đúng trừ máu Boss theo tốc độ &amp; chuỗi Combo.
                </p>
              </div>

              <div
                onClick={() => handleSelectMode("cyber_gates")}
                className={`p-4 rounded-2xl border-2 cursor-pointer space-y-2 transition-all ${
                  selectedMode === "cyber_gates"
                    ? "border-cyan-500 bg-cyan-50/50 dark:bg-cyan-950/30 shadow-sm"
                    : "border-border bg-card hover:border-cyan-300"
                }`}
              >
                <Shield className="w-6 h-6 text-cyan-600" />
                <div className="font-bold text-sm text-foreground">🛡️ Giải Mã 5 Cánh Cổng Bí Ẩn</div>
                <p className="text-xs text-muted-foreground">
                  Hoạt động trên MỌI đề thi của giáo viên hoặc 3 bộ chuyên đề mô phỏng SVG + Kính Lúp Manh Mối.
                </p>
              </div>

              <div
                onClick={() => handleSelectMode("bomb")}
                className={`p-4 rounded-2xl border-2 cursor-pointer space-y-2 transition-all ${
                  selectedMode === "bomb"
                    ? "border-orange-500 bg-orange-50/50 dark:bg-orange-950/30 shadow-sm"
                    : "border-border bg-card hover:border-orange-300"
                }`}
              >
                <Bomb className="w-6 h-6 text-orange-600" />
                <div className="font-bold text-sm text-foreground">💣 Gỡ Bom Sinh Tử (3 Mạng)</div>
                <p className="text-xs text-muted-foreground">
                  Mỗi học sinh có 3 trái tim. Sai 1 câu mất 1 tim, kịch tính đến câu hỏi cuối cùng.
                </p>
              </div>
            </div>
          </div>

          {/* 3. Select Exam & Target Class */}
          <div className="p-5 rounded-2xl border border-border bg-card space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2 space-y-1.5">
                <label className="text-xs font-bold text-foreground">3. Chọn đề thi hoặc bộ câu hỏi:</label>
                <select
                  value={selectedExamId}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-xs font-semibold"
                >
                  {exams.length > 0 && (
                    <optgroup label="Kho đề thi của Thầy/Cô">
                      {exams.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.title} ({ex.questions?.length || 0} câu · Lớp {ex.targetClass})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Bộ Chuyên Đề 5 Cánh Cổng Có Sẵn">
                    {CYBER_GATES_PACKS.map((p) => (
                      <option key={p.exam.id} value={p.exam.id}>
                        [Mẫu] {p.exam.title} (5 câu)
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-foreground">Lớp học tham gia (nhận Sao ĐGTX):</label>
                <select
                  value={selectedClassName}
                  onChange={(e) => setSelectedClassName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-xs font-semibold"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.name}>
                      Lớp {c.name} ({c.students?.length || 0} HS)
                    </option>
                  ))}
                  {classes.length === 0 && <option value="12A1">Chưa tạo lớp (Mặc định 12A1)</option>}
                </select>
              </div>
            </div>

            {/* 4. Pacing & Question Timer Customizer */}
            <div className="pt-3 border-t border-border space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                  <Clock className="w-4 h-4 text-amber-600" />
                  <span>4. Chế độ nhịp độ &amp; Thời gian từng câu hỏi:</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setPacingMode("synchronized")}
                    className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer ${
                      pacingMode === "synchronized"
                        ? "bg-blue-600 text-white border-blue-600"
                        : "bg-background border-border text-muted-foreground"
                    }`}
                  >
                    Đồng bộ từng câu trên TV
                  </button>
                  {controlMode === "mobile_pin" && (
                    <button
                      type="button"
                      onClick={() => setPacingMode("rush")}
                      className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer ${
                        pacingMode === "rush"
                          ? "bg-purple-600 text-white border-purple-600"
                          : "bg-background border-border text-muted-foreground"
                      }`}
                    >
                      ⚡ Đua Tốc Độ Tự Do (Blooket Rush)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPacingMode("untimed")}
                    className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer ${
                      pacingMode === "untimed"
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-background border-border text-muted-foreground"
                    }`}
                  >
                    ∞ Không đếm ngược (GV tự bấm qua câu)
                  </button>
                </div>
              </div>

              {pacingMode === "rush" ? (
                <div className="p-3.5 rounded-xl bg-purple-50/60 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <span className="font-semibold text-purple-900 dark:text-purple-200">
                    Học sinh tự giải liên tục trên điện thoại để tích điểm &amp; mở hộp quà trong tổng thời gian:
                  </span>
                  <div className="flex items-center gap-2">
                    {[3, 5, 7, 10, 15].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setRushDurationMin(m)}
                        className={`px-3 py-1 rounded-lg font-bold cursor-pointer ${
                          rushDurationMin === m
                            ? "bg-purple-600 text-white"
                            : "bg-card border border-border text-foreground"
                        }`}
                      >
                        {m} phút
                      </button>
                    ))}
                  </div>
                </div>
              ) : pacingMode === "synchronized" ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-muted-foreground font-semibold">Áp dụng nhanh toàn đề:</span>
                      <button
                        type="button"
                        onClick={() => applyBulkTimers("smart")}
                        className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-bold cursor-pointer"
                      >
                        Theo mức độ (NB 30s · TH 60s · VD 90s · VDC 120s)
                      </button>
                      {[30, 45, 60, 90, 120].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => applyBulkTimers(sec)}
                          className="px-2 py-1 rounded-lg bg-muted hover:bg-muted/80 font-mono font-bold cursor-pointer"
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowTimerEditor(!showTimerEditor)}
                      className="text-blue-600 font-bold hover:underline cursor-pointer"
                    >
                      {showTimerEditor
                        ? "Ẩn chỉnh từng câu ▲"
                        : `Chỉnh riêng từng câu (${playableQuestions.length} câu) ▼`}
                    </button>
                  </div>

                  {showTimerEditor && playableQuestions.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 p-3 rounded-xl bg-muted/30 border border-border max-h-52 overflow-y-auto">
                      {playableQuestions.map((q, idx) => (
                        <div
                          key={q.id}
                          className="p-2 rounded-lg bg-card border border-border flex items-center justify-between gap-1 text-xs"
                        >
                          <span className="font-bold text-foreground">
                            C{idx + 1}{" "}
                            <span className="text-[10px] text-muted-foreground">
                              [{q.level || "TH"}]
                            </span>
                          </span>
                          <div className="flex items-center gap-0.5">
                            <input
                              type="number"
                              min={10}
                              max={600}
                              step={5}
                              value={questionTimers[q.id] ?? 60}
                              onChange={(e) =>
                                setQuestionTimers((prev) => ({
                                  ...prev,
                                  [q.id]: Math.max(10, Math.min(600, Number(e.target.value) || 60)),
                                }))
                              }
                              className="w-12 px-1 py-0.5 rounded border border-border bg-background font-mono font-bold text-center text-amber-600"
                            />
                            <span className="text-[10px] text-muted-foreground">s</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>

          {/* Launch Live Room OR Share Solo 24/7 Homework Link */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={copySoloLink}
                className="px-4 py-3 rounded-xl border border-indigo-300 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>
                  {copiedSolo
                    ? "✓ Đã chép link Tự luyện 24/7 (gửi Zalo lớp)!"
                    : "Lấy link Giao bài Game Tự luyện 24/7 tại nhà"}
                </span>
              </button>
              <Link
                href={`/play/solo/${selectedExamId}?mode=${selectedMode}`}
                target="_blank"
                className="px-3.5 py-3 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground"
              >
                Chơi thử Solo ↗
              </Link>
            </div>

            <button
              type="button"
              onClick={handleCreateRoom}
              disabled={loading || !selectedExamId}
              className="px-7 py-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-black text-xs sm:text-sm uppercase tracking-wider shadow-lg shadow-amber-500/20 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Sparkles className="w-4 h-4 animate-spin" />
                  <span>Đang mở phòng...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-white" />
                  <span>Mở Phòng Trực Tiếp Trên Tivi</span>
                </>
              )}
            </button>
          </div>
        </>
      ) : (
        /* TAB 2: THPT MATH ARCADE */
        <div className="space-y-5">
          <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-blue-500/10 to-indigo-500/10 border border-emerald-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                <Presentation className="w-4 h-4" />
                <span>5 Mini-Game Phản Xạ Toán THPT (Khối 10 · 11 · 12)</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Sinh đồ thị SVG &amp; công thức KaTeX động vô hạn. Hỗ trợ chế độ <strong>2 Đội Thi Đấu Trên Tivi</strong> hoặc học sinh tự đua Bảng Vàng trên điện thoại tại <code>/arcade</code>.
              </p>
            </div>
            <Link
              href="/arcade"
              target="_blank"
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 text-center"
            >
              Mở Cổng Học Sinh (/arcade) ↗
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {ARCADE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedArcadeCat(cat)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer border ${
                  selectedArcadeCat === cat
                    ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                    : "bg-card text-muted-foreground border-border hover:border-blue-300 hover:text-foreground"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredArcadeGames.map((game) => (
              <div
                key={game.id}
                className="group rounded-2xl border border-border bg-card hover:border-blue-400 hover:shadow-md transition-all p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${game.gradient} flex items-center justify-center text-2xl shadow-sm text-white`}
                    >
                      {game.emoji}
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-muted text-muted-foreground">
                      {game.grade}
                    </span>
                  </div>

                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                      {game.category}
                    </span>
                    <h3 className="font-bold text-sm text-foreground mt-0.5">{game.title}</h3>
                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                      {game.description}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleCreateArcadeRoom(game.id)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Smartphone className="w-3 h-3" />
                    <span>Tạo Phòng PIN</span>
                  </button>

                  <Link
                    href={`/teacher/games/arcade/${game.id}`}
                    className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors"
                  >
                    <Play className="w-3 h-3 fill-white" />
                    <span>Đấu 2 Đội TV</span>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function GamesHubPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Đang tải...</div>}>
      <GamesContent />
    </Suspense>
  );
}
