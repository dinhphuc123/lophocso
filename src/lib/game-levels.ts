export interface StudentLevelInfo {
  level: number;
  title: string;
  icon: string;
  badgeCls: string;
  totalXp: number;
  levelFloorXp: number;
  nextLevelXp: number;
  progressPct: number;
}

export interface MatchStageInfo {
  stage: 1 | 2 | 3;
  name: string;
  shortLabel: string;
  multiplier: number;
  icon: string;
  badgeCls: string;
}

export type FarmWeatherKind = "sunny" | "golden_rain" | "locust_storm";

export interface FarmCropTier {
  stage: 0 | 1 | 2 | 3 | 4;
  icon: string;
  name: string;
  harvestValue: number;
  nextHint: string;
}

export const FARM_CROP_TIERS: Record<0 | 1 | 2 | 3 | 4, FarmCropTier> = {
  0: {
    stage: 0,
    icon: "🟫",
    name: "Đất Trống Màu Mỡ",
    harvestValue: 0,
    nextHint: "Trả lời đúng để gieo Mầm Xanh!",
  },
  1: {
    stage: 1,
    icon: "🌱",
    name: "Mầm Xanh Non",
    harvestValue: 120,
    nextHint: "Nuôi tiếp lên 🌾 Lúa Vàng (+300đ)!",
  },
  2: {
    stage: 2,
    icon: "🌾",
    name: "Lúa Vàng Trĩu Hạt",
    harvestValue: 300,
    nextHint: "Nuôi tiếp lên 🍓 Dâu Tây Đỏ (+650đ)!",
  },
  3: {
    stage: 3,
    icon: "🍓",
    name: "Dâu Tây Phú Quý",
    harvestValue: 650,
    nextHint: "Chỉ 1 câu đúng nữa lên 🍎 Táo Kim Cương (+1200đ)!",
  },
  4: {
    stage: 4,
    icon: "🍎",
    name: "Táo Kim Cương Hoàng Gia",
    harvestValue: 1200,
    nextHint: "Đạt cấp tối đa — Thu hoạch ngay để nhận siêu thưởng!",
  },
};

export const FARM_WEATHER_INFO: Record<
  FarmWeatherKind,
  { icon: string; name: string; desc: string; cls: string }
> = {
  sunny: {
    icon: "☀️",
    name: "Nắng Ấm Thuận Hòa",
    desc: "Thời tiết đẹp, nông sản lớn nhanh mỗi khi trả lời đúng.",
    cls: "bg-amber-950/70 border-amber-400/50 text-amber-200",
  },
  golden_rain: {
    icon: "🌧️✨",
    name: "Mưa Vàng Phù Sa (×2 Thu Hoạch)",
    desc: "Ai bấm Thu Hoạch ngay trong lúc Mưa Vàng sẽ được NHÂN ĐÔI sản lượng!",
    cls: "bg-emerald-950/80 border-emerald-400 text-emerald-200",
  },
  locust_storm: {
    icon: "🦗🌪️",
    name: "Cảnh Báo Bão Châu Chấu!",
    desc: "Cuối câu này, ruộng không có 🎎 Bù Nhìn Bảo Vệ sẽ bị giảm 1 cấp cây!",
    cls: "bg-rose-950/80 border-rose-400 text-rose-200",
  },
};

export const SCARECROW_COST = 150;

export const CHEER_EMOJIS = [
  { id: "fire", emoji: "🔥", label: "Quyết tâm" },
  { id: "clap", emoji: "👏", label: "Tuyệt vời" },
  { id: "rocket", emoji: "🚀", label: "Bứt phá" },
  { id: "brain", emoji: "🧠", label: "Căng não" },
] as const;

export type CheerEmojiId = (typeof CHEER_EMOJIS)[number]["id"];

export type RpgClassId = "warrior" | "mage" | "healer";

export const RPG_CLASSES: Record<
  RpgClassId,
  { id: RpgClassId; icon: string; name: string; desc: string; cls: string }
> = {
  warrior: {
    id: "warrior",
    icon: "⚔️",
    name: "Kiếm Sĩ",
    desc: "Chí mạng ×1.25 sát thương Boss khi chốt đáp án trong nửa đầu thời gian.",
    cls: "border-rose-500 bg-rose-950/70 text-rose-200",
  },
  mage: {
    id: "mage",
    icon: "🧙",
    name: "Pháp Sư",
    desc: "Đạt Chuỗi ≥ 2 nổ phép trừ thẳng thêm 80 HP Boss & +20đ.",
    cls: "border-purple-500 bg-purple-950/70 text-purple-200",
  },
  healer: {
    id: "healer",
    icon: "💚",
    name: "Y Sư",
    desc: "Mỗi câu đúng buff +30đ khích lệ cho đồng đội đang thấp điểm nhất.",
    cls: "border-emerald-500 bg-emerald-950/70 text-emerald-200",
  },
};

export type TowerKind = "ice" | "fire" | "lightning";

export const TOWER_KINDS: Record<
  TowerKind,
  { id: TowerKind; icon: string; name: string; desc: string; cls: string }
> = {
  ice: {
    id: "ice",
    icon: "❄️",
    name: "Tháp Băng Hàn",
    desc: "Làm chậm đợt quái, giảm 25% sát thương quái lọt vào Thành Trì lớp.",
    cls: "border-cyan-400 bg-cyan-950/75 text-cyan-200",
  },
  fire: {
    id: "fire",
    icon: "🔥",
    name: "Tháp Hỏa Pháo",
    desc: "Đạn nổ lan dọn đàn quái đông, cộng thêm +25đ sát thương diện rộng.",
    cls: "border-orange-400 bg-orange-950/75 text-orange-200",
  },
  lightning: {
    id: "lightning",
    icon: "⚡",
    name: "Tháp Lôi Điện",
    desc: "Bắn tỉa chí mạng Thủ Lĩnh Quái khi chốt nhanh, thưởng nóng +35đ.",
    cls: "border-amber-400 bg-amber-950/75 text-amber-200",
  },
};

export const TOWER_TIERS: Record<0 | 1 | 2 | 3 | 4, { tier: number; icon: string; name: string }> = {
  0: { tier: 0, icon: "🧱", name: "Nền Móng" },
  1: { tier: 1, icon: "🗼", name: "Chòi Canh Lv.1" },
  2: { tier: 2, icon: "🏰", name: "Pháo Đài Lv.2" },
  3: { tier: 3, icon: "🔮", name: "Ma Tháp Lv.3" },
  4: { tier: 4, icon: "👑", name: "Thần Tháp Lv.4" },
};

export interface GoldMineVein {
  slot: 0 | 1 | 2 | 3 | 4;
  icon: string;
  name: string;
  basePoints: number;
  isMystery?: boolean;
}

export const GOLD_MINE_VEINS: GoldMineVein[] = [
  { slot: 0, icon: "🪙", name: "Cục Vàng Lớn", basePoints: 300 },
  { slot: 1, icon: "🪨", name: "Đá Quặng Nặng", basePoints: 80 },
  { slot: 2, icon: "💎", name: "Kim Cương Hoàng Gia", basePoints: 500 },
  { slot: 3, icon: "🧧", name: "Túi Thần Kỳ Bí Ẩn", basePoints: 250, isMystery: true },
  { slot: 4, icon: "👑", name: "Vàng Ròng Nguyên Khối", basePoints: 320 },
];

const STUDENT_XP_STORAGE_KEY = "lhs_student_xp_v1";

/**
 * Computes student RPG Level (1..30+) from cumulative XP.
 * Smooth curve: Level L requires 250 * (L - 1) * (1 + 0.12 * (L - 1)) XP.
 */
export function xpThresholdForLevel(level: number): number {
  if (level <= 1) return 0;
  const n = level - 1;
  return Math.round(250 * n * (1 + 0.12 * n));
}

export function computeStudentLevel(rawXp = 0): StudentLevelInfo {
  const totalXp = Math.max(0, Math.floor(rawXp));
  let level = 1;
  while (level < 50 && totalXp >= xpThresholdForLevel(level + 1)) {
    level += 1;
  }

  const levelFloorXp = xpThresholdForLevel(level);
  const nextLevelXp = xpThresholdForLevel(level + 1);
  const span = Math.max(1, nextLevelXp - levelFloorXp);
  const progressPct = Math.min(100, Math.max(0, Math.round(((totalXp - levelFloorXp) / span) * 100)));

  if (level >= 30) {
    return {
      level,
      title: "Đại Kiện Tướng",
      icon: "🐉",
      badgeCls: "bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950",
      totalXp,
      levelFloorXp,
      nextLevelXp,
      progressPct,
    };
  }
  if (level >= 20) {
    return {
      level,
      title: "Kiện Tướng",
      icon: "👑",
      badgeCls: "bg-amber-500/25 border border-amber-400 text-amber-200",
      totalXp,
      levelFloorXp,
      nextLevelXp,
      progressPct,
    };
  }
  if (level >= 15) {
    return {
      level,
      title: "Thần Đồng",
      icon: "💎",
      badgeCls: "bg-cyan-500/25 border border-cyan-400 text-cyan-200",
      totalXp,
      levelFloorXp,
      nextLevelXp,
      progressPct,
    };
  }
  if (level >= 10) {
    return {
      level,
      title: "Cao Thủ",
      icon: "🔥",
      badgeCls: "bg-rose-500/25 border border-rose-400 text-rose-200",
      totalXp,
      levelFloorXp,
      nextLevelXp,
      progressPct,
    };
  }
  if (level >= 6) {
    return {
      level,
      title: "Chiến Binh",
      icon: "⚡",
      badgeCls: "bg-purple-500/25 border border-purple-400 text-purple-200",
      totalXp,
      levelFloorXp,
      nextLevelXp,
      progressPct,
    };
  }
  if (level >= 3) {
    return {
      level,
      title: "Học Giả",
      icon: "📘",
      badgeCls: "bg-blue-500/25 border border-blue-400 text-blue-200",
      totalXp,
      levelFloorXp,
      nextLevelXp,
      progressPct,
    };
  }
  return {
    level,
    title: "Tân Binh",
    icon: "🌱",
    badgeCls: "bg-emerald-500/20 border border-emerald-400/50 text-emerald-200",
    totalXp,
    levelFloorXp,
    nextLevelXp,
    progressPct,
  };
}

/**
 * Computes the in-match Stage Level (Khởi động x1 -> Tăng tốc x1.5 -> Về đích Bùng nổ x2)
 * based on question progress or Rush elapsed ratio.
 */
export function computeMatchStage(
  currentIndex: number,
  totalQuestions: number,
  rushElapsedRatio?: number
): MatchStageInfo {
  const ratio =
    typeof rushElapsedRatio === "number"
      ? Math.min(1, Math.max(0, rushElapsedRatio))
      : totalQuestions > 1
      ? currentIndex / totalQuestions
      : 0;

  if (totalQuestions >= 3 && ratio >= 0.72) {
    return {
      stage: 3,
      name: "Chặng 3 · Về Đích Bùng Nổ",
      shortLabel: "LV.3 VỀ ĐÍCH ×2",
      multiplier: 2.0,
      icon: "🚀",
      badgeCls: "bg-gradient-to-r from-rose-500 to-amber-500 text-white",
    };
  }

  if (totalQuestions >= 2 && ratio >= 0.38) {
    return {
      stage: 2,
      name: "Chặng 2 · Tăng Tốc Bứt Phá",
      shortLabel: "LV.2 TĂNG TỐC ×1.5",
      multiplier: 1.5,
      icon: "⚡",
      badgeCls: "bg-amber-500/20 border border-amber-400 text-amber-300",
    };
  }

  return {
    stage: 1,
    name: "Chặng 1 · Khởi Động",
    shortLabel: "LV.1 KHỞI ĐỘNG ×1",
    multiplier: 1.0,
    icon: "🎯",
    badgeCls: "bg-emerald-500/20 border border-emerald-400/60 text-emerald-300",
  };
}

export function loadStudentXp(): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = Number(window.localStorage.getItem(STUDENT_XP_STORAGE_KEY) || "0");
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  } catch {
    return 0;
  }
}

export function addStudentXp(delta: number): number {
  if (typeof window === "undefined") return 0;
  const clean = Math.max(0, Math.floor(delta));
  const next = loadStudentXp() + clean;
  try {
    window.localStorage.setItem(STUDENT_XP_STORAGE_KEY, String(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export type MasteryGrade = "Giỏi" | "Khá" | "Đạt" | "Cần cố gắng";

export interface PlayerMasteryMetrics {
  denom: number;
  accuracyPct: number;
  score10: number;
  grade: MasteryGrade;
  gradeCls: string;
}

export function computePlayerMastery(
  correctCount = 0,
  answeredCount = 0,
  totalQuestions = 1,
  pacingMode?: string
): PlayerMasteryMetrics {
  const denom =
    pacingMode === "rush"
      ? Math.max(1, totalQuestions, answeredCount)
      : Math.max(1, totalQuestions || answeredCount);
  const accuracyPct = Math.min(100, Math.max(0, Math.round((correctCount / denom) * 100)));
  const score10 = Number(((accuracyPct / 100) * 10).toFixed(1));

  if (score10 >= 8.0) {
    return {
      denom,
      accuracyPct,
      score10,
      grade: "Giỏi",
      gradeCls: "bg-emerald-500/20 border-emerald-400/60 text-emerald-300",
    };
  }
  if (score10 >= 6.5) {
    return {
      denom,
      accuracyPct,
      score10,
      grade: "Khá",
      gradeCls: "bg-sky-500/20 border-sky-400/60 text-sky-300",
    };
  }
  if (score10 >= 5.0) {
    return {
      denom,
      accuracyPct,
      score10,
      grade: "Đạt",
      gradeCls: "bg-amber-500/20 border-amber-400/60 text-amber-300",
    };
  }
  return {
    denom,
    accuracyPct,
    score10,
    grade: "Cần cố gắng",
    gradeCls: "bg-rose-500/20 border-rose-400/60 text-rose-300",
  };
}

export interface ClassMasterySummary {
  total: number;
  avgScore10: number;
  avgAccuracyPct: number;
  gioi: number;
  kha: number;
  dat: number;
  chuaDat: number;
}

export function computeClassMasterySummary(
  players: Array<{ correctCount?: number; answeredCount?: number }>,
  totalQuestions: number,
  pacingMode?: string
): ClassMasterySummary {
  if (!players.length) {
    return { total: 0, avgScore10: 0, avgAccuracyPct: 0, gioi: 0, kha: 0, dat: 0, chuaDat: 0 };
  }
  let sum10 = 0;
  let sumAcc = 0;
  let gioi = 0;
  let kha = 0;
  let dat = 0;
  let chuaDat = 0;

  for (const p of players) {
    const m = computePlayerMastery(p.correctCount ?? 0, p.answeredCount ?? 0, totalQuestions, pacingMode);
    sum10 += m.score10;
    sumAcc += m.accuracyPct;
    if (m.grade === "Giỏi") gioi += 1;
    else if (m.grade === "Khá") kha += 1;
    else if (m.grade === "Đạt") dat += 1;
    else chuaDat += 1;
  }

  return {
    total: players.length,
    avgScore10: Number((sum10 / players.length).toFixed(1)),
    avgAccuracyPct: Math.round(sumAcc / players.length),
    gioi,
    kha,
    dat,
    chuaDat,
  };
}

export function sortPlayersByRanking<
  T extends { score: number; correctCount?: number; answeredCount?: number }
>(
  players: T[],
  mode: "game_score" | "mastery_10",
  totalQuestions: number,
  pacingMode?: string
): T[] {
  const copy = [...players];
  if (mode === "mastery_10") {
    return copy.sort((a, b) => {
      const ma = computePlayerMastery(a.correctCount ?? 0, a.answeredCount ?? 0, totalQuestions, pacingMode);
      const mb = computePlayerMastery(b.correctCount ?? 0, b.answeredCount ?? 0, totalQuestions, pacingMode);
      return mb.score10 - ma.score10 || (b.correctCount ?? 0) - (a.correctCount ?? 0) || b.score - a.score;
    });
  }
  return copy.sort((a, b) => b.score - a.score || (b.correctCount ?? 0) - (a.correctCount ?? 0));
}
