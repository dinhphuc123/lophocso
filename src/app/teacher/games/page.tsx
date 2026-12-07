"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Swords,
  Sparkles,
  Play,
  Bell,
  Gauge,
  Clock,
  Gift,
  Smartphone,
  Tv,
  QrCode,
  Share2,
  Sprout,
  Flame,
  Castle,
  Pickaxe,
} from "lucide-react";
import { ClassRoom, Exam } from "@/lib/types";
import { GameControlMode, GameMode, GamePacingMode } from "@/lib/game-store";
import { CYBER_GATES_PACKS } from "@/lib/cyber-gates-presets";
import { inferQuestionTimeSec } from "@/lib/question-timer";
import { GAME_CATALOG, getGameCatalogItem, recommendStageForExam } from "@/lib/game-catalog";

const VALID_MODES: GameMode[] = [
  "golden_bell",
  "race",
  "mystery_box",
  "arena",
  "farm",
  "bomb",
  "tower_defense",
  "gold_miner",
];

function GamesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedExamId = searchParams.get("examId");
  const modeParam = searchParams.get("mode") as GameMode | null;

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
  const [fairPlay, setFairPlay] = useState<boolean>(true);
  const [questionTimers, setQuestionTimers] = useState<Record<string, number>>({});
  const [showTimerEditor, setShowTimerEditor] = useState(false);

  const [loading, setLoading] = useState(false);
  const [seedingSample, setSeedingSample] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedSolo, setCopiedSolo] = useState(false);

  const handleSelectMode = (mode: GameMode) => {
    setSelectedMode(mode);
    router.replace(`/teacher/games?mode=${mode}`, { scroll: false });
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

  const handleSeedSampleExam = async () => {
    setSeedingSample(true);
    setError(null);
    try {
      const res = await fetch("/api/exams/seed-sample", { method: "POST" });
      const d = await res.json();
      if (d.success && d.exam) {
        setExams((prev) => [d.exam, ...prev]);
        setSelectedExamId(d.exam.id);
      } else {
        setError(d.error || "Không thể tạo đề mẫu");
      }
    } catch {
      setError("Lỗi kết nối máy chủ");
    } finally {
      setSeedingSample(false);
    }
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
          fairPlay,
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

  const playableQuestions = (activeExamObj?.questions || []).filter((q) => q.type !== "essay");

  return (
    <div className="max-w-5xl mx-auto space-y-7 pb-8">
      <div className="p-5 sm:p-6 rounded-3xl bg-card border border-border/80 shadow-navy-sm flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <Link
            href="/teacher/exams"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-blue-600 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kho đề thi</span>
          </Link>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground flex flex-wrap items-center gap-2.5">
            <span>🏛️ Trung Tâm Đấu Trường Học Thuật THPT</span>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200/80 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800">
              CHUẨN SƯ PHẠM BGD 2025
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            8 hình thức tổ chức tiết học chuyên nghiệp · Tự động bảo vệ giờ làm nháp câu VD–VDC · Đánh giá kép Điểm thi đấu &amp; Thực lực (%).
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 dark:bg-rose-950 dark:border-rose-900 dark:text-rose-300 text-xs font-semibold flex items-center justify-between">
          <span>{error}</span>
        </div>
      )}

          {/* 1. Choose Classroom Control Scenario */}
          <div className="space-y-3">
            <label className="text-sm font-extrabold text-foreground flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold inline-flex items-center justify-center">1</span>
              <span>Chọn phương thức học sinh tham gia trên lớp</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div
                onClick={() => setControlMode("mobile_pin")}
                className={`p-4 sm:p-5 rounded-2xl border-2 cursor-pointer transition-all space-y-2 shadow-navy-sm ${
                  controlMode === "mobile_pin"
                    ? "border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 ring-2 ring-blue-600/15"
                    : "border-border/80 bg-card hover:border-blue-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-9 h-9 rounded-xl bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-600 text-white">
                    PHỔ BIẾN NHẤT
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">Học sinh bấm Điện thoại (PIN / QR)</div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Quét QR đăng nhập 1-chạm bằng STT + PIN lớp. Hỗ trợ Đua Tốc Độ cá nhân hoặc Đồng bộ từng câu.
                </p>
              </div>

              <div
                onClick={() => setControlMode("plickers_class")}
                className={`p-4 sm:p-5 rounded-2xl border-2 cursor-pointer transition-all space-y-2 shadow-navy-sm ${
                  controlMode === "plickers_class"
                    ? "border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 ring-2 ring-indigo-600/15"
                    : "border-border/80 bg-card hover:border-indigo-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-600 text-white">
                    KHÔNG CẦN ĐT HS
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">Quét Thẻ Plickers Cả Lớp (50 Mã)</div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Nạp sẵn toàn bộ danh sách lớp vào phòng ngay lập tức. GV dùng điện thoại quét thẻ A•B•C•D.
                </p>
              </div>

              <div
                onClick={() => setControlMode("tv_teams")}
                className={`p-4 sm:p-5 rounded-2xl border-2 cursor-pointer transition-all space-y-2 shadow-navy-sm ${
                  controlMode === "tv_teams"
                    ? "border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40 ring-2 ring-emerald-600/15"
                    : "border-border/80 bg-card hover:border-emerald-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                    <Tv className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-600 text-white">
                    SIÊU TỐC 0 THIẾT BỊ
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">4 Tổ Thi Đấu Trực Tiếp Trên Tivi</div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Tự tạo sẵn Tổ 1–4 trên màn hình Tivi. Đại diện tổ giơ tay trả lời và mở Hộp Bí Ẩn.
                </p>
              </div>
            </div>
          </div>

          {/* 2. Choose 5 THPT Stages */}
          <div className="space-y-3">
            <label className="text-sm font-bold text-foreground block">
              2. Chọn hình thức tổ chức hoạt động học thuật THPT:
            </label>

            {/* Smart THPT Pedagogical Advisor based on selected exam */}
            {activeExamObj && (() => {
              const rec = recommendStageForExam(activeExamObj.questions);
              const recInfo = getGameCatalogItem(rec.recommendedMode);
              return (
                <div className="p-3.5 rounded-2xl border border-emerald-300/80 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/25 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5 flex-1 min-w-[240px]">
                    <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                      ✨ Gợi ý Sư phạm tự động cho đề &quot;{activeExamObj.title}&quot;:
                    </div>
                    <div className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                      {rec.reason}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMode(rec.recommendedMode);
                      setPacingMode(rec.recommendedPacing);
                      setFairPlay(rec.recommendedFairPlay);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer shrink-0"
                  >
                    Áp dụng ({recInfo.icon} {recInfo.shortName})
                  </button>
                </div>
              );
            })()}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {controlMode === "mobile_pin" && (
                <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30 cursor-pointer">
                  <div>
                    <div className="text-xs font-extrabold text-indigo-800 dark:text-indigo-200">
                      🚩 Chế độ Thi Đấu 4 Tổ (Tổ 1 – Tổ 4)
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Điểm cá nhân cộng dồn vào Tổng điểm Tổ trên màn chiếu Tivi.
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

              <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-amber-300/80 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/25 cursor-pointer">
                <div>
                  <div className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
                    ⚖️ Chế độ Công Bằng Học Thuật (Khuyên bật khi Ôn thi / Dự giờ)
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Tắt mọi hiệu ứng Cướp điểm / Hoán đổi điểm / Đóng băng bạn học; chỉ giữ thưởng nỗ lực làm đúng.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={fairPlay}
                  onChange={(e) => setFairPlay(e.target.checked)}
                  className="w-5 h-5 accent-amber-600 cursor-pointer shrink-0"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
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
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-600 text-white font-bold">
                    {GAME_CATALOG.race.badge}
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">
                  {GAME_CATALOG.race.icon} {GAME_CATALOG.race.name}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {GAME_CATALOG.race.tagline}
                </p>
              </div>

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
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-600 text-white font-bold">
                    {GAME_CATALOG.golden_bell.badge}
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">
                  {GAME_CATALOG.golden_bell.icon} {GAME_CATALOG.golden_bell.name}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {GAME_CATALOG.golden_bell.tagline}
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
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-600 text-white font-bold">
                    {GAME_CATALOG.mystery_box.badge}
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">
                  {GAME_CATALOG.mystery_box.icon} {GAME_CATALOG.mystery_box.name}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {GAME_CATALOG.mystery_box.tagline}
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
                <div className="flex items-center justify-between">
                  <Swords className="w-6 h-6 text-rose-600" />
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-600 text-white font-bold">
                    {GAME_CATALOG.arena.badge}
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">
                  {GAME_CATALOG.arena.icon} {GAME_CATALOG.arena.name}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {GAME_CATALOG.arena.tagline}
                </p>
              </div>

              <div
                onClick={() => handleSelectMode("farm")}
                className={`p-4 rounded-2xl border-2 cursor-pointer space-y-2 transition-all ${
                  selectedMode === "farm"
                    ? "border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/30 shadow-sm"
                    : "border-border bg-card hover:border-emerald-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <Sprout className="w-6 h-6 text-emerald-600" />
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-emerald-600 text-white font-bold">
                    {GAME_CATALOG.farm.badge}
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">
                  {GAME_CATALOG.farm.icon} {GAME_CATALOG.farm.name}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {GAME_CATALOG.farm.tagline}
                </p>
              </div>

              <div
                onClick={() => handleSelectMode("bomb")}
                className={`p-4 rounded-2xl border-2 cursor-pointer space-y-2 transition-all ${
                  selectedMode === "bomb"
                    ? "border-orange-500 bg-orange-50/60 dark:bg-orange-950/30 shadow-sm"
                    : "border-border bg-card hover:border-orange-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <Flame className="w-6 h-6 text-orange-600" />
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-orange-600 text-white font-bold">
                    {GAME_CATALOG.bomb.badge}
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">
                  {GAME_CATALOG.bomb.icon} {GAME_CATALOG.bomb.name}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {GAME_CATALOG.bomb.tagline}
                </p>
              </div>

              <div
                onClick={() => handleSelectMode("tower_defense")}
                className={`p-4 rounded-2xl border-2 cursor-pointer space-y-2 transition-all ${
                  selectedMode === "tower_defense"
                    ? "border-cyan-500 bg-cyan-50/60 dark:bg-cyan-950/30 shadow-sm"
                    : "border-border bg-card hover:border-cyan-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <Castle className="w-6 h-6 text-cyan-600" />
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-cyan-600 text-white font-bold">
                    {GAME_CATALOG.tower_defense.badge}
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">
                  {GAME_CATALOG.tower_defense.icon} {GAME_CATALOG.tower_defense.name}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {GAME_CATALOG.tower_defense.tagline}
                </p>
              </div>

              <div
                onClick={() => handleSelectMode("gold_miner")}
                className={`p-4 rounded-2xl border-2 cursor-pointer space-y-2 transition-all ${
                  selectedMode === "gold_miner"
                    ? "border-yellow-500 bg-yellow-50/60 dark:bg-yellow-950/30 shadow-sm"
                    : "border-border bg-card hover:border-yellow-400"
                }`}
              >
                <div className="flex items-center justify-between">
                  <Pickaxe className="w-6 h-6 text-yellow-600" />
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-yellow-600 text-white font-bold">
                    {GAME_CATALOG.gold_miner.badge}
                  </span>
                </div>
                <div className="font-bold text-sm text-foreground">
                  {GAME_CATALOG.gold_miner.icon} {GAME_CATALOG.gold_miner.name}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {GAME_CATALOG.gold_miner.tagline}
                </p>
              </div>
            </div>

            {/* Selected Game How-To-Play Preview */}
            {(() => {
              const info = getGameCatalogItem(selectedMode);
              return (
                <div className="p-4 sm:p-5 rounded-2xl bg-blue-50/60 dark:bg-blue-950/25 border border-blue-200/80 dark:border-blue-900/60 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs sm:text-sm font-extrabold text-blue-900 dark:text-blue-200">
                      📖 Thể lệ &amp; Phương pháp tổ chức: {info.icon} {info.name}
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-600/10 border border-blue-400/40 text-[11px] font-bold text-blue-800 dark:text-blue-200">
                      🎯 {info.pedagogyFit}
                    </span>
                  </div>
                  <ol className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-decimal list-inside">
                    {info.howToPlay.map((step, i) => (
                      <li key={i} className="leading-relaxed">
                        {step}
                      </li>
                    ))}
                  </ol>
                  <div className="text-xs font-semibold text-blue-700 dark:text-blue-300 pt-1">
                    💡 Mẹo chơi: {info.proTip}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* 3. Select Exam & Target Class */}
          <div className="p-5 rounded-2xl border border-border bg-card space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-foreground">3. Chọn đề thi hoặc bộ câu hỏi:</label>
                  <button
                    type="button"
                    disabled={seedingSample}
                    onClick={handleSeedSampleExam}
                    className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-950 border border-blue-200 dark:border-blue-800 text-[11px] font-bold text-blue-700 dark:text-blue-300 cursor-pointer disabled:opacity-50"
                  >
                    {seedingSample ? "Đang nạp..." : "⚡ Nạp Đề Toán 12 Mẫu BGD 2025"}
                  </button>
                </div>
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
