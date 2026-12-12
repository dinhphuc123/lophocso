import { Exam, Question } from "../types";
import { getExamWithFallback } from "../supabase";
import { getCyberGatesPresetExam } from "../cyber-gates-presets";
import { toPublicQuestion } from "../sanitize";
import { matchShort } from "../grader";
import { inferQuestionTimeSec } from "../question-timer";
import { safeEqual } from "../auth";
import { GameRoomAdapter, getGameRoomAdapter } from "../redis-adapter";
import {
  CHEER_EMOJIS,
  CheerEmojiId,
  computeMatchStage,
  computeStudentLevel,
  FARM_CROP_TIERS,
  FARM_WEATHER_INFO,
  FarmWeatherKind,
  GOLD_MINE_VEINS,
  RpgClassId,
  SCARECROW_COST,
  TOWER_TIERS,
  TowerKind,
} from "../game-levels";
import type {
  BonusAwardSummary,
  CheerReactionItem,
  GameControlMode,
  GameMode,
  GamePacingMode,
  GamePlayer,
  GameRoom,
  HardestQuestionSummary,
  MysteryBoxItem,
  MysteryBoxItemKind,
  PlayerView,
  RoomCreateOptions,
  RoomControlCommand,
  RoomView,
  RushPowerUpKind,
  TeamId,
  TeamScoreSummary,
} from "../game-store";

const TEAM_DEFS: Array<{ id: TeamId; label: string; color: string }> = [
  { id: "team_1", label: "Tổ 1 (Đỏ)", color: "rose" },
  { id: "team_2", label: "Tổ 2 (Xanh)", color: "blue" },
  { id: "team_3", label: "Tổ 3 (Vàng)", color: "amber" },
  { id: "team_4", label: "Tổ 4 (Tím)", color: "purple" },
];

const RUSH_POWERUP_POOL: RushPowerUpKind[] = ["double", "shield", "steal_15", "freeze"];

export const BOMB_LIVES = 3;
const MAX_PLAYERS = 150;

const MYSTERY_ITEM_POOL: Array<{ kind: MysteryBoxItemKind; label: string }> = [
  { kind: "bonus_200", label: "💎 Kho Báu +200đ" },
  { kind: "bonus_300", label: "👑 Vương Miện +300đ" },
  { kind: "double", label: "⚡ Nhân Đôi Điểm (×2)" },
  { kind: "steal_25", label: "🦊 Cướp 25% Điểm Đối Thủ" },
  { kind: "swap", label: "🔄 Hoán Đổi Điểm Số" },
  { kind: "shield", label: "🛡️ Khiên Chống Cướp/Bom" },
  { kind: "bomb", label: "💣 Bom Nổ (-150đ)" },
  { kind: "bonus_200", label: "🎁 Hộp Vàng +200đ" },
];

export function generateMysteryBoxes(count = 16): MysteryBoxItem[] {
  const boxes: MysteryBoxItem[] = [];
  for (let i = 0; i < count; i++) {
    const template = MYSTERY_ITEM_POOL[(i * 5 + 3) % MYSTERY_ITEM_POOL.length];
    boxes.push({
      index: i,
      kind: template.kind,
      label: template.label,
      opened: false,
    });
  }
  return boxes;
}

// ---------------------------------------------------------------------------
// Strategy Pattern: One Strategy per THPT Game Mode
// ---------------------------------------------------------------------------
export interface GameModeStrategy {
  readonly mode: GameMode;
  readonly timeLimitSec: number;
  readonly initialLives: number;
  readonly enforcesElimination: boolean;
  calculateScore(remainingRatio: number, newStreak: number, fraction: number): number;
  onStart?(room: GameRoom, playerCount: number): void;
  onAnswer?(room: GameRoom, player: GamePlayer, isCorrect: boolean, earnedScore: number): void;
  onReveal?(room: GameRoom, active: GamePlayer[], hasAnswered: (p: GamePlayer) => boolean): void;
  isEarlyGameOver?(room: GameRoom, active: GamePlayer[]): boolean;
  resolveWinner?(room: GameRoom): "class" | "boss" | undefined;
}

class BaseModeStrategy implements GameModeStrategy {
  readonly initialLives: number = BOMB_LIVES;
  readonly enforcesElimination: boolean = false;

  constructor(
    public readonly mode: GameMode,
    public readonly timeLimitSec: number,
    private readonly speedWeight = 100,
    private readonly streakCap = 50,
    private readonly streakStep = 10,
    private readonly streakStartsAtOne = false
  ) {}

  calculateScore(remainingRatio: number, newStreak: number, fraction: number): number {
    if (fraction === 1) {
      const steps = this.streakStartsAtOne ? newStreak : Math.max(0, newStreak - 1);
      const streakBonus = Math.min(steps * this.streakStep, this.streakCap);
      return 100 + Math.round(this.speedWeight * remainingRatio) + streakBonus;
    }
    return Math.round(100 * fraction);
  }
}

class ArenaModeStrategy extends BaseModeStrategy {
  constructor() {
    super("arena", 45);
  }

  onStart(room: GameRoom, playerCount: number): void {
    room.maxBossHp = Math.max(500, playerCount * room.questions.length * 200);
    room.bossHp = room.maxBossHp;
  }

  onAnswer(room: GameRoom, player: GamePlayer, isCorrect: boolean, earnedScore: number): void {
    let damage = earnedScore;
    if (isCorrect) {
      const role: RpgClassId = player.rpgClass || "warrior";
      if (role === "warrior" && earnedScore >= 150) {
        damage = Math.round(earnedScore * 1.25);
        player.score += 25;
      } else if (role === "mage" && player.streak >= 2) {
        damage = earnedScore + 80;
        player.score += 20;
        room.lastEventBanner = `🧙 Pháp Sư ${player.name} nổ phép Chuỗi ×${player.streak} trừ thẳng ${damage} HP Boss!`;
      } else if (role === "healer") {
        player.score += 20;
        const allies = Object.values(room.players)
          .filter((p) => p.id !== player.id)
          .sort((a, b) => a.score - b.score);
        if (allies[0]) {
          allies[0].score += 30;
          allies[0].lastEventAt = Date.now();
          room.lastEventBanner = `💚 Y Sư ${player.name} buff Khiên Ánh Sáng +30đ khích lệ ${allies[0].name}!`;
        }
      }
    }
    const prevPct = Math.round((room.bossHp / Math.max(1, room.maxBossHp)) * 100);
    room.bossHp = Math.max(0, room.bossHp - damage);
    const nextPct = Math.round((room.bossHp / Math.max(1, room.maxBossHp)) * 100);
    if (prevPct > 40 && nextPct <= 40 && room.bossHp > 0) {
      room.lastEventBanner = `🔥 RỒNG HẮC LONG BƯỚC VÀO PHA CUỒNG NỘ (${nextPct}% HP)! Cả lớp dồn lực kết liễu!`;
    }
  }

  isEarlyGameOver(room: GameRoom): boolean {
    return room.bossHp <= 0;
  }

  resolveWinner(room: GameRoom): "class" | "boss" {
    return room.bossHp <= 0 ? "class" : "boss";
  }
}

class BombModeStrategy extends BaseModeStrategy {
  override readonly enforcesElimination = true;

  constructor() {
    super("bomb", 30);
  }

  onAnswer(room: GameRoom, player: GamePlayer, isCorrect: boolean): void {
    if (isCorrect && player.streak > 0 && player.streak % 3 === 0 && player.lives < BOMB_LIVES) {
      player.lives = Math.min(BOMB_LIVES, player.lives + 1);
      room.lastEventBanner = `🩹 SINH TỒN! ${player.name} đạt Chuỗi ×${player.streak} nhặt Túi Cứu Thương hồi +1 Tim (${player.lives}❤️)!`;
    }
  }

  onReveal(_room: GameRoom, active: GamePlayer[], hasAnswered: (p: GamePlayer) => boolean): void {
    const now = Date.now();
    for (const p of active) {
      if (!(hasAnswered(p) && p.lastAnswer?.isCorrect)) {
        p.lives = Math.max(0, p.lives - 1);
        p.lastEventAt = now;
      }
    }
  }

  isEarlyGameOver(_room: GameRoom, active: GamePlayer[]): boolean {
    return active.length === 0;
  }
}

class GoldenBellModeStrategy extends BaseModeStrategy {
  override readonly initialLives = 1;
  override readonly enforcesElimination = true;

  constructor() {
    super("golden_bell", 45);
  }

  onReveal(_room: GameRoom, active: GamePlayer[], hasAnswered: (p: GamePlayer) => boolean): void {
    for (const p of active) {
      if (!(hasAnswered(p) && p.lastAnswer?.isCorrect)) {
        p.lives = 0;
      }
    }
  }

  isEarlyGameOver(_room: GameRoom, active: GamePlayer[]): boolean {
    return active.length === 0;
  }
}

class MysteryBoxModeStrategy extends BaseModeStrategy {
  constructor() {
    super("mystery_box", 45, 80, 60, 15, false);
  }

  onStart(room: GameRoom): void {
    if (!room.mysteryBoxes || room.mysteryBoxes.length === 0) {
      room.mysteryBoxes = generateMysteryBoxes(16);
    }
  }

  onAnswer(_room: GameRoom, player: GamePlayer, isCorrect: boolean): void {
    if (isCorrect) {
      player.pendingBoxOpens = (player.pendingBoxOpens ?? 0) + 1;
    }
  }
}

class CyberGatesModeStrategy extends BaseModeStrategy {
  constructor() {
    super("cyber_gates", 60);
  }

  onAnswer(_room: GameRoom, player: GamePlayer, isCorrect: boolean): void {
    if (isCorrect) player.crops += 1;
  }
}

class FarmModeStrategy extends BaseModeStrategy {
  constructor() {
    super("farm", 45, 90, 60, 15, false);
  }

  onStart(room: GameRoom): void {
    room.farmWeather = "sunny";
  }

  onAnswer(room: GameRoom, player: GamePlayer, isCorrect: boolean): void {
    if (isCorrect) {
      const nextStage = Math.min(4, (player.cropStage ?? 0) + 1) as 0 | 1 | 2 | 3 | 4;
      player.cropStage = nextStage;
      player.crops = (player.crops ?? 0) + 1;
      if (player.streak >= 3 && !player.hasScarecrow) {
        player.hasScarecrow = true;
        room.lastEventBanner = `🎎 ${player.name} đạt Chuỗi ×${player.streak} và được tặng Bù Nhìn Bảo Vệ miễn phí!`;
      }
    }
  }

  onReveal(room: GameRoom, active: GamePlayer[]): void {
    if (room.farmWeather === "locust_storm") {
      let protectedCount = 0;
      let damagedCount = 0;
      for (const p of active) {
        if ((p.cropStage ?? 0) > 0) {
          if (p.hasScarecrow) {
            p.hasScarecrow = false;
            protectedCount += 1;
          } else {
            p.cropStage = Math.max(0, (p.cropStage ?? 0) - 1);
            damagedCount += 1;
          }
        }
      }
      if (protectedCount > 0 || damagedCount > 0) {
        room.lastEventBanner = `🦗 Bão Châu Chấu quét qua: ${protectedCount} ruộng có Bù Nhìn bình an, ${damagedCount} ruộng giảm 1 cấp cây!`;
      }
    }
  }
}

class TowerDefenseModeStrategy extends BaseModeStrategy {
  constructor() {
    super("tower_defense", 45, 90, 60, 15, false);
  }

  onStart(room: GameRoom): void {
    room.maxFortressHp = 1000;
    room.fortressHp = 1000;
    room.waveNumber = 1;
  }

  onAnswer(room: GameRoom, player: GamePlayer, isCorrect: boolean, earnedScore: number): void {
    if (isCorrect) {
      const nextTier = Math.min(4, (player.towerTier ?? 0) + 1) as 0 | 1 | 2 | 3 | 4;
      player.towerTier = nextTier;
      const kind: TowerKind = player.towerKind || "ice";
      let bonus = nextTier * 25;
      if (kind === "fire") bonus += 25;
      if (kind === "lightning" && earnedScore >= 150) bonus += 35;
      player.score += bonus;
      if (nextTier >= 3) {
        room.lastEventBanner = `🏰 ${player.name} hợp nhất thành công ${TOWER_TIERS[nextTier].icon} ${TOWER_TIERS[nextTier].name}!`;
      }
    } else if (room.pacingMode === "rush") {
      const iceCount = Object.values(room.players).filter(
        (p) => (p.towerKind || "ice") === "ice" && (p.towerTier ?? 0) >= 1
      ).length;
      const mult = 1 - Math.min(0.6, iceCount * 0.2);
      const leak = Math.max(8, Math.round(25 * mult));
      room.fortressHp = Math.max(0, (room.fortressHp ?? 1000) - leak);
    }
  }

  onReveal(room: GameRoom, active: GamePlayer[], hasAnswered: (p: GamePlayer) => boolean): void {
    if (active.length === 0) return;
    const leaked = active.filter((p) => !(hasAnswered(p) && p.lastAnswer?.isCorrect)).length;
    const iceTowers = active.filter(
      (p) => (p.towerKind || "ice") === "ice" && (p.towerTier ?? 0) >= 1
    ).length;
    const chillReduction = Math.min(0.6, iceTowers * 0.25);
    const rawDmg = Math.round((leaked / active.length) * 260);
    const waveDmg = Math.round(rawDmg * (1 - chillReduction));
    room.fortressHp = Math.max(0, (room.fortressHp ?? 1000) - waveDmg);
    const wave = room.waveNumber ?? 1;
    room.waveNumber = wave + 1;

    if (waveDmg === 0) {
      room.lastEventBanner = `🛡️ PHÒNG THỦ HOÀN HẢO Đợt #${wave}! Không một con quái nào chạm được Cổng Thành!`;
    } else {
      room.lastEventBanner = `⚔️ Đợt Quái #${wave}: Thành mất -${waveDmg} HP${
        iceTowers > 0 ? ` (❄️ ${iceTowers} Tháp Băng đã giảm ${Math.round(chillReduction * 100)}% sát thương!)` : ""
      } · Còn ${room.fortressHp}/1000 HP`;
    }
  }

  isEarlyGameOver(room: GameRoom): boolean {
    return (room.fortressHp ?? 1000) <= 0;
  }

  resolveWinner(room: GameRoom): "class" | "boss" {
    return (room.fortressHp ?? 1000) > 0 ? "class" : "boss";
  }
}

class GoldMinerModeStrategy extends BaseModeStrategy {
  constructor() {
    super("gold_miner", 45, 80, 50, 10, false);
  }

  onAnswer(_room: GameRoom, player: GamePlayer, isCorrect: boolean): void {
    if (isCorrect) {
      player.pendingHooks = (player.pendingHooks ?? 0) + 1;
    }
  }
}

export const GAME_MODE_STRATEGIES: Record<GameMode, GameModeStrategy> = {
  arena: new ArenaModeStrategy(),
  bomb: new BombModeStrategy(),
  race: new BaseModeStrategy("race", 40, 150, 50, 10, false),
  golden_bell: new GoldenBellModeStrategy(),
  mystery_box: new MysteryBoxModeStrategy(),
  cyber_gates: new CyberGatesModeStrategy(),
  farm: new FarmModeStrategy(),
  tower_defense: new TowerDefenseModeStrategy(),
  gold_miner: new GoldMinerModeStrategy(),
  // 4 specialized THPT Math pedagogical modes
  error_detective: new BaseModeStrategy("error_detective", 60, 150, 30, 40, false),
  math_match: new BaseModeStrategy("math_match", 40, 100, 80, 35, false),
  step_ladder: new BaseModeStrategy("step_ladder", 60, 120, 20, 50, false),
  tf_court: new BaseModeStrategy("tf_court", 90, 160, 20, 30, false),
  review_train: new BaseModeStrategy("review_train", 60, 120, 40, 30, false),
};

declare global {
  var __roomLocks: Map<string, Promise<void>> | undefined;
}

export class GameRoomEngine {
  private readonly locks: Map<string, Promise<void>>;

  constructor(private readonly getAdapter: () => GameRoomAdapter = getGameRoomAdapter) {
    this.locks = (globalThis.__roomLocks ??= new Map());
  }

  private getStrategy(mode: GameMode): GameModeStrategy {
    return GAME_MODE_STRATEGIES[mode] ?? GAME_MODE_STRATEGIES.arena;
  }

  private async withRoomLock<T>(pin: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(pin) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((r) => {
      release = r;
    });
    this.locks.set(pin, next);
    try {
      await prev;
      return await fn();
    } finally {
      release();
      if (this.locks.get(pin) === next) this.locks.delete(pin);
    }
  }

  private async notify(room: GameRoom): Promise<void> {
    const adapter = this.getAdapter();
    await adapter.save(room);
    await adapter.publish(room.pin, this.toView(room));
  }

  private activePlayers(room: GameRoom): GamePlayer[] {
    const strategy = this.getStrategy(room.mode);
    return Object.values(room.players).filter((p) => !strategy.enforcesElimination || p.lives > 0);
  }

  private hasAnswered(room: GameRoom, p: GamePlayer): boolean {
    if (room.pacingMode === "rush") return false;
    return p.lastAnswer?.questionIndex === room.currentQuestionIndex;
  }

  private computeRemainingMs(room: GameRoom): number {
    if (room.state !== "question") return 0;

    if (room.pacingMode === "untimed" || room.timeLimitSec === 0) {
      return 999_000; // ∞ Untimed mode
    }

    if (room.isPaused) {
      return Math.max(0, room.pausedRemainingMs ?? 0);
    }

    if (room.pacingMode === "rush") {
      const totalRushMs = (room.rushDurationSec || 300) * 1000 + (room.bonusTimeMs || 0);
      const started = room.rushStartedAt || room.questionStartedAt;
      return Math.max(0, totalRushMs - (Date.now() - started));
    }

    const totalMs = room.timeLimitSec * 1000 + (room.bonusTimeMs || 0);
    return Math.max(0, totalMs - (Date.now() - room.questionStartedAt));
  }

  private revealInternal(room: GameRoom): void {
    room.state = "reveal";
    room.isPaused = false;
    room.pausedRemainingMs = undefined;
    const strategy = this.getStrategy(room.mode);
    strategy.onReveal?.(room, this.activePlayers(room), (p) => this.hasAnswered(room, p));
  }

  private tickInternal(room: GameRoom): boolean {
    if (room.state !== "question") return false;
    if (room.isPaused) return false;

    if (room.pacingMode === "rush") {
      const rem = this.computeRemainingMs(room);
      if (rem <= 0) {
        room.state = "ended";
        const winner = this.getStrategy(room.mode).resolveWinner?.(room);
        if (winner) room.winner = winner;
        return true;
      }
      return false;
    }

    const isUntimed = room.pacingMode === "untimed" || room.timeLimitSec === 0;
    const timeUp = !isUntimed && this.computeRemainingMs(room) <= 0;
    const active = this.activePlayers(room);
    const allIn =
      room.controlMode !== "tv_teams" &&
      active.length > 0 &&
      active.every((p) => this.hasAnswered(room, p));

    if (!timeUp && !allIn) return false;
    this.revealInternal(room);
    return true;
  }

  private evaluateCorrectness(q: Question, answer: unknown): number {
    if (q.type === "multiple_choice") return answer === q.correctAnswer ? 1 : 0;
    if (q.type === "short_answer") return matchShort(answer, q.correctAnswers) ? 1 : 0;
    if (q.type === "true_false") {
      const given = (answer && typeof answer === "object" ? answer : {}) as Record<string, unknown>;
      const right = q.subQuestions.filter((s) => given[s.id] === s.isCorrect).length;
      return q.subQuestions.length ? right / q.subQuestions.length : 0;
    }
    return 0;
  }

  private resolveQuestionDurationSec(room: GameRoom, qIndex: number): number {
    if (room.pacingMode === "untimed") return 0;
    const q = room.questions[qIndex];
    const strategy = this.getStrategy(room.mode);
    const hasCustomTimer = Boolean(q && typeof q.timeLimitSec === "number");
    let baseSec = hasCustomTimer
      ? (q!.timeLimitSec as number)
      : q
      ? inferQuestionTimeSec({ type: q.type, level: q.level })
      : strategy.timeLimitSec;

    const isProtectedHard = Boolean(
      q && (q.type === "true_false" || q.level === "VD" || q.level === "VDC")
    );
    if (isProtectedHard && baseSec > 0) {
      baseSec = Math.max(baseSec, q!.level === "VDC" || q!.type === "true_false" ? 120 : 90);
    }

    // Survival Shrinking Safe Zone applies ONLY to NB/TH standard items — never rushes VD/VDC/TF
    if (room.mode === "bomb" && room.totalQuestions >= 3 && !isProtectedHard) {
      const stage = computeMatchStage(qIndex, room.totalQuestions).stage;
      if (stage === 3) return Math.max(12, Math.round(baseSec * 0.7));
      if (stage === 2) return Math.max(15, Math.round(baseSec * 0.85));
    }
    return baseSec;
  }

  private async generatePin(): Promise<string> {
    const adapter = this.getAdapter();
    let pin: string;
    let exists = false;
    do {
      pin = Math.floor(100000 + Math.random() * 900000).toString();
      exists = !!(await adapter.get(pin));
    } while (exists);
    return pin;
  }

  subscribe(pin: string, cb: (view: RoomView) => void): () => void {
    return this.getAdapter().subscribe(pin, cb);
  }

  buildRoomFromExam(exam: Exam, mode: GameMode, opts: RoomCreateOptions = {}): GameRoom {
    let questions = exam.questions
      .filter((q) => q.type !== "essay")
      .map((q) => ({ ...q }));

    if (questions.length === 0) {
      throw new Error("Đề không có câu nào chơi game được (chỉ có tự luận)");
    }

    if (opts.questionTimers && typeof opts.questionTimers === "object") {
      questions = questions.map((q, idx) => {
        const override = opts.questionTimers?.[q.id] ?? opts.questionTimers?.[String(idx)];
        if (typeof override === "number" && override >= 0) {
          return { ...q, timeLimitSec: Math.min(600, Math.round(override)) };
        }
        return q;
      });
    }

    const strategy = this.getStrategy(mode);
    const controlMode: GameControlMode = opts.controlMode || "mobile_pin";
    const pacingMode: GamePacingMode = opts.pacingMode || "synchronized";
    const rushDurationSec = Math.min(900, Math.max(60, Number(opts.rushDurationSec) || 300));
    const maxBossHp = Math.max(500, questions.length * 150);

    const players: Record<string, GamePlayer> = {};
    if (controlMode === "tv_teams") {
      const teamDefs = [
        { id: "team_1", name: "Tổ 1 (Đỏ)", avatar: "dragon" },
        { id: "team_2", name: "Tổ 2 (Xanh)", avatar: "eagle" },
        { id: "team_3", name: "Tổ 3 (Vàng)", avatar: "lion" },
        { id: "team_4", name: "Tổ 4 (Tím)", avatar: "wizard" },
      ];
      teamDefs.forEach((t, idx) => {
        players[t.id] = {
          id: t.id,
          studentStt: idx + 1,
          name: t.name,
          avatar: t.avatar,
          score: 0,
          streak: 0,
          lives: strategy.initialLives,
          crops: 0,
          correctCount: 0,
          answeredCount: 0,
        };
      });
    } else if (controlMode === "plickers_class" && Array.isArray(opts.initialRoster)) {
      opts.initialRoster.slice(0, 50).forEach((st) => {
        const pid = `card_p_${st.stt}`;
        players[pid] = {
          id: pid,
          studentStt: st.stt,
          name: `#${String(st.stt).padStart(2, "0")} ${st.name}`,
          avatar: "fox",
          score: 0,
          streak: 0,
          lives: strategy.initialLives,
          crops: 0,
          correctCount: 0,
          answeredCount: 0,
        };
      });
    }

    const firstLimitSec =
      pacingMode === "untimed"
        ? 0
        : typeof questions[0].timeLimitSec === "number"
        ? questions[0].timeLimitSec
        : strategy.timeLimitSec;

    return {
      pin: "000000",
      examId: exam.id,
      examTitle: exam.title,
      className: opts.className || (exam.targetClass !== "Toàn trường" ? exam.targetClass : undefined),
      mode,
      controlMode,
      pacingMode,
      rushDurationSec,
      teamMode: Boolean(opts.teamMode && controlMode === "mobile_pin"),
      fairPlay: Boolean(opts.fairPlay),
      questionStats: {},
      state: "lobby",
      currentQuestionIndex: 0,
      totalQuestions: questions.length,
      bossHp: maxBossHp,
      maxBossHp,
      timeLimitSec: firstLimitSec,
      questionStartedAt: 0,
      bonusTimeMs: 0,
      isPaused: false,
      mysteryBoxes: mode === "mystery_box" ? generateMysteryBoxes(16) : undefined,
      players,
      questions,
      createdAt: Date.now(),
    };
  }

  async createRoom(examId: string, mode: GameMode, opts: RoomCreateOptions = {}): Promise<GameRoom> {
    const exam = getCyberGatesPresetExam(examId) || (await getExamWithFallback(examId));
    if (!exam) throw new Error("Không tìm thấy đề thi");
    const room = this.buildRoomFromExam(exam, mode, opts);
    room.pin = await this.generatePin();
    await this.getAdapter().save(room);
    return room;
  }

  async getRoom(pin: string): Promise<GameRoom | undefined> {
    const room = await this.getAdapter().get(pin);
    if (room && this.tickInternal(room)) await this.notify(room);
    return room;
  }

  async tickRoom(pin: string): Promise<void> {
    await this.getRoom(pin);
  }

  toView(room: GameRoom): RoomView {
    const q = room.questions[room.currentQuestionIndex];
    const inPlay = room.state === "question" || room.state === "reveal";
    const now = Date.now();
    const players = Object.values(room.players)
      .map<PlayerView>((p) => {
        const lvl = computeStudentLevel((p.baseXp ?? 0) + Math.max(0, p.score));
        return {
          id: p.id,
          studentStt: p.studentStt,
          name: p.name,
          avatar: p.avatar || "fox",
          teamId: p.teamId,
          rpgClass: p.rpgClass,
          towerKind: p.towerKind,
          towerTier: p.towerTier ?? 0,
          pendingHooks: p.pendingHooks ?? 0,
          minedCount: p.minedCount ?? 0,
          score: p.score,
          streak: p.streak,
          maxStreak: Math.max(p.maxStreak ?? 0, p.streak ?? 0),
          comebackReady: Boolean(p.comebackReady),
          feverActive: p.streak >= 3,
          level: lvl.level,
          levelTitle: lvl.title,
          levelIcon: lvl.icon,
          lives: p.lives,
          crops: p.crops,
          cropStage: p.cropStage ?? 0,
          harvestedCount: p.harvestedCount ?? 0,
          hasScarecrow: Boolean(p.hasScarecrow),
          correctCount: p.correctCount ?? 0,
          answeredCount: p.answeredCount ?? 0,
          hasShield: p.hasShield,
          powerUp: p.powerUp,
          doubleNext: p.doubleNext,
          frozenUntil: p.frozenUntil,
          pendingBoxOpens: p.pendingBoxOpens ?? 0,
          rushQuestionIndex: p.rushQuestionIndex ?? 0,
          answered: this.hasAnswered(room, p),
          lastCorrect: this.hasAnswered(room, p) ? p.lastAnswer?.isCorrect : undefined,
          lastEarned: this.hasAnswered(room, p) ? p.lastAnswer?.earnedScore : undefined,
        };
      })
      .sort((a, b) => b.score - a.score);

    const rushElapsedRatio =
      room.pacingMode === "rush" && inPlay && (room.rushDurationSec || 300) > 0
        ? 1 - this.computeRemainingMs(room) / ((room.rushDurationSec || 300) * 1000)
        : undefined;
    const stageLevel = computeMatchStage(
      room.currentQuestionIndex,
      room.totalQuestions,
      rushElapsedRatio
    );
    const recentCheers = (room.recentCheers || []).filter((c) => now - c.at <= 10_000);

    let correct: unknown;
    let optionCounts: Record<string, number> | undefined;
    if (room.state === "reveal" && q) {
      correct =
        q.type === "multiple_choice"
          ? q.correctAnswer
          : q.type === "true_false"
          ? Object.fromEntries(q.subQuestions.map((s) => [s.id, s.isCorrect]))
          : q.type === "short_answer"
          ? q.correctAnswers.join(" hoặc ")
          : undefined;

      if (q.type === "multiple_choice") {
        optionCounts = { A: 0, B: 0, C: 0, D: 0 };
        for (const p of Object.values(room.players)) {
          if (this.hasAnswered(room, p) && typeof p.lastAnswer?.answer === "string") {
            const key = p.lastAnswer.answer.toUpperCase();
            if (key in optionCounts) optionCounts[key]++;
          }
        }
      }
    }

    const publicQuestions =
      room.pacingMode === "rush" && inPlay
        ? room.questions.map((item) => toPublicQuestion(item))
        : undefined;

    let teamScores: TeamScoreSummary[] | undefined;
    if (room.teamMode) {
      teamScores = TEAM_DEFS.map((t) => {
        const members = players.filter((p) => p.teamId === t.id);
        return {
          id: t.id,
          label: t.label,
          color: t.color,
          score: members.reduce((sum, m) => sum + m.score, 0),
          memberCount: members.length,
        };
      }).sort((a, b) => b.score - a.score);
    }

    let hardestQuestions: HardestQuestionSummary[] | undefined;
    if (room.state === "ended" && room.questionStats) {
      hardestQuestions = Object.entries(room.questionStats)
        .map(([idxStr, st]) => {
          const idx = Number(idxStr);
          const item = room.questions[idx];
          if (!item || st.wrong <= 0) return null;
          const total = st.correct + st.wrong;
          const correctStr =
            item.type === "multiple_choice"
              ? item.correctAnswer
              : item.type === "short_answer"
              ? item.correctAnswers.join(" hoặc ")
              : item.type === "true_false"
              ? item.subQuestions.map((s) => `${s.id.toUpperCase()}:${s.isCorrect ? "Đ" : "S"}`).join(" · ")
              : "";
          return {
            questionIndex: idx,
            text: item.text,
            options: item.type === "multiple_choice" ? item.options.map((o) => ({ id: o.id, text: o.text })) : undefined,
            correctAnswer: correctStr,
            explanation: item.explanation,
            wrongCount: st.wrong,
            totalAttempts: total,
            wrongRate: total > 0 ? Math.round((st.wrong / total) * 100) : 0,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .sort((a, b) => b.wrongRate - a.wrongRate || b.wrongCount - a.wrongCount)
        .slice(0, 3);
    }

    let bonusAwards: BonusAwardSummary[] | undefined;
    if (room.state === "ended" && players.length > 0) {
      const rawPlayers = Object.values(room.players);
      const awards: BonusAwardSummary[] = [];

      // 1. Sharpshooter: Highest accuracy with at least 2 answered questions
      const sharpCandidates = rawPlayers
        .filter((p) => (p.answeredCount ?? 0) >= 2 && (p.correctCount ?? 0) >= 2)
        .map((p) => ({
          p,
          acc: Math.round(((p.correctCount ?? 0) / Math.max(1, p.answeredCount ?? 1)) * 100),
        }))
        .sort((a, b) => b.acc - a.acc || (b.p.correctCount ?? 0) - (a.p.correctCount ?? 0));
      if (sharpCandidates[0] && sharpCandidates[0].acc >= 70) {
        const w = sharpCandidates[0];
        awards.push({
          id: "sharpshooter",
          icon: "🎯",
          title: "Xạ Thủ Bách Phát Bách Trúng",
          subtitle: `Chính xác ${w.acc}% (${w.p.correctCount}/${w.p.answeredCount} câu)`,
          playerName: w.p.name,
          avatar: w.p.avatar,
        });
      }

      // 2. Combo King: Longest streak (maxStreak >= 2)
      const comboCandidates = rawPlayers
        .map((p) => ({ p, best: Math.max(p.maxStreak ?? 0, p.streak ?? 0) }))
        .filter((x) => x.best >= 2)
        .sort((a, b) => b.best - a.best || b.p.score - a.p.score);
      if (comboCandidates[0]) {
        const w = comboCandidates[0];
        awards.push({
          id: "combo_king",
          icon: "⚡",
          title: "Chuỗi Combo Bất Bại",
          subtitle: `Liên tiếp ${w.best} câu đúng không trượt`,
          playerName: w.p.name,
          avatar: w.p.avatar,
        });
      }

      // 3. Iron Will / Rising Star: Most active outside Top 1 (or Top 1 if solo)
      const top1Id = players[0]?.id;
      const ironCandidates = rawPlayers
        .filter((p) => (rawPlayers.length > 1 ? p.id !== top1Id : true) && (p.answeredCount ?? 0) >= 1)
        .sort((a, b) => (b.answeredCount ?? 0) - (a.answeredCount ?? 0) || b.score - a.score);
      if (ironCandidates[0]) {
        const w = ironCandidates[0];
        awards.push({
          id: "iron_will",
          icon: "🚀",
          title: "Chiến Binh Bứt Tốc",
          subtitle: `Nỗ lực chinh phục ${w.answeredCount} câu (${w.score}đ)`,
          playerName: w.name,
          avatar: w.avatar,
        });
      }

      if (awards.length > 0) bonusAwards = awards;
    }

    return {
      pin: room.pin,
      examId: room.examId,
      examTitle: room.examTitle,
      className: room.className,
      mode: room.mode,
      controlMode: room.controlMode || "mobile_pin",
      pacingMode: room.pacingMode || "synchronized",
      rushDurationSec: room.rushDurationSec,
      teamMode: Boolean(room.teamMode),
      fairPlay: Boolean(room.fairPlay),
      isLocked: Boolean(room.isLocked),
      teamScores,
      hardestQuestions,
      bonusAwards,
      state: room.state,
      currentQuestionIndex: room.currentQuestionIndex,
      totalQuestions: room.totalQuestions,
      bossHp: room.bossHp,
      maxBossHp: room.maxBossHp,
      timeLimitSec: room.timeLimitSec,
      isPaused: Boolean(room.isPaused),
      remainingMs: this.computeRemainingMs(room),
      serverNow: Date.now(),
      question: inPlay && q ? toPublicQuestion(q) : null,
      rushQuestions: publicQuestions,
      correct,
      explanation: room.state === "reveal" ? q?.explanation : undefined,
      optionCounts,
      players,
      mysteryBoxes: room.mysteryBoxes?.map((b) => ({
        index: b.index,
        opened: b.opened,
        openedBy: b.openedBy,
        kind: b.opened ? b.kind : undefined,
        label: b.opened ? b.label : undefined,
      })),
      lastEventBanner: room.lastEventBanner,
      farmWeather: room.farmWeather,
      fortressHp: room.fortressHp,
      maxFortressHp: room.maxFortressHp,
      waveNumber: room.waveNumber,
      stageLevel,
      recentCheers,
      farmCrops: players.reduce((a, p) => a + p.crops, 0),
      winner: room.winner,
    };
  }

  async verifyPlayerSecret(pin: string, playerId: string, secret?: string): Promise<boolean> {
    const room = await this.getAdapter().get(pin);
    if (!room) return false;
    const player = room.players[playerId];
    if (!player) return false;
    // Legacy/pre-populated players without a secret yet cannot be spoofed remotely unless teacher-authenticated
    if (!player.secret) return false;
    if (!secret || typeof secret !== "string") return false;
    return safeEqual(player.secret, secret);
  }

  async joinRoom(
    pin: string,
    playerName: string,
    avatar?: string,
    existingId?: string,
    studentStt?: number,
    teamId?: TeamId,
    existingSecret?: string,
    baseXp?: number,
    rpgClass?: RpgClassId,
    towerKind?: TowerKind
  ): Promise<{ player: GamePlayer; room: GameRoom }> {
    return this.withRoomLock(pin, async () => {
      const room = await this.getAdapter().get(pin);
      if (!room || room.state === "ended") throw new Error("Phòng thi không tồn tại hoặc đã kết thúc");

      const validTeam: TeamId | undefined =
        teamId && TEAM_DEFS.some((t) => t.id === teamId) ? teamId : undefined;
      const validRpg: RpgClassId | undefined =
        rpgClass && ["warrior", "mage", "healer"].includes(rpgClass) ? rpgClass : undefined;
      const validTower: TowerKind | undefined =
        towerKind && ["ice", "fire", "lightning"].includes(towerKind) ? towerKind : undefined;
      const safeBaseXp =
        typeof baseXp === "number" && Number.isFinite(baseXp) && baseXp >= 0
          ? Math.min(250_000, Math.floor(baseXp))
          : undefined;

      // Reconnect existing player ONLY if secret matches (prevents F12 playerId hijacking)
      if (existingId && room.players[existingId]) {
        const p = room.players[existingId];
        const secretOk = !p.secret || (typeof existingSecret === "string" && safeEqual(p.secret, existingSecret));
        if (secretOk) {
          if (!p.secret) p.secret = crypto.randomUUID();
          if (avatar) p.avatar = avatar;
          if (typeof studentStt === "number") p.studentStt = studentStt;
          if (validTeam) p.teamId = validTeam;
          if (validRpg) p.rpgClass = validRpg;
          if (validTower) p.towerKind = validTower;
          if (typeof safeBaseXp === "number") p.baseXp = safeBaseXp;
          p.lastEventAt = Date.now();
          if (playerName.trim()) p.name = playerName.trim().slice(0, 40);
          await this.notify(room);
          return { player: p, room };
        }
        // Mismatched secret -> ignore existingId so attacker cannot overwrite victim
        existingId = undefined;
      }

      if (room.isLocked) {
        throw new Error("Phòng thi đã được Giáo viên khóa, không nhận thêm người mới!");
      }

      // Match by studentStt if pre-populated (e.g. Plickers roster or verified class PIN join)
      if (typeof studentStt === "number" && studentStt > 0) {
        const byStt = Object.values(room.players).find((p) => p.studentStt === studentStt);
        if (byStt) {
          if (!byStt.secret) byStt.secret = crypto.randomUUID();
          if (avatar) byStt.avatar = avatar;
          if (validTeam) byStt.teamId = validTeam;
          if (validRpg) byStt.rpgClass = validRpg;
          if (validTower) byStt.towerKind = validTower;
          if (typeof safeBaseXp === "number") byStt.baseXp = safeBaseXp;
          byStt.lastEventAt = Date.now();
          await this.notify(room);
          return { player: byStt, room };
        }
      }

      if (Object.keys(room.players).length >= MAX_PLAYERS) throw new Error("Phòng đã đầy");
      const base =
        playerName.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 35) ||
        `Học sinh ${Object.keys(room.players).length + 1}`;
      const taken = new Set(Object.values(room.players).map((p) => p.name));
      let name = base;
      for (let i = 2; taken.has(name); i++) name = `${base} (${i})`;

      const strategy = this.getStrategy(room.mode);
      const id =
        existingId && /^[a-zA-Z0-9_-]{3,40}$/.test(existingId)
          ? existingId
          : `p_${Math.random().toString(36).slice(2, 10)}`;

      const defaultTeam: TeamId | undefined = room.teamMode
        ? validTeam || TEAM_DEFS[Object.keys(room.players).length % TEAM_DEFS.length].id
        : undefined;
      const rpgPool: RpgClassId[] = ["warrior", "mage", "healer"];
      const defaultRpg: RpgClassId | undefined =
        room.mode === "arena"
          ? validRpg || rpgPool[Object.keys(room.players).length % rpgPool.length]
          : undefined;
      const towerPool: TowerKind[] = ["ice", "fire", "lightning"];
      const defaultTower: TowerKind | undefined =
        room.mode === "tower_defense"
          ? validTower || towerPool[Object.keys(room.players).length % towerPool.length]
          : undefined;

      const player: GamePlayer = {
        id,
        secret: crypto.randomUUID(),
        studentStt,
        name,
        avatar: avatar || "fox",
        teamId: defaultTeam,
        rpgClass: defaultRpg,
        towerKind: defaultTower,
        towerTier: 0,
        pendingHooks: 0,
        minedCount: 0,
        baseXp: safeBaseXp ?? 0,
        score: 0,
        streak: 0,
        maxStreak: 0,
        wrongStreak: 0,
        comebackReady: false,
        lives: strategy.initialLives,
        crops: 0,
        cropStage: 0,
        harvestedCount: 0,
        hasScarecrow: false,
        correctCount: 0,
        answeredCount: 0,
        rushQuestionIndex: 0,
      };
      room.players[player.id] = player;
      await this.notify(room);
      return { player, room };
    });
  }

  async submitAnswer(pin: string, playerId: string, questionIndex: number, answer: unknown) {
    return this.withRoomLock(pin, async () => {
      const room = await this.getAdapter().get(pin);
      if (!room) throw new Error("Phòng không tồn tại");
      if (this.tickInternal(room)) await this.notify(room);

      const player = room.players[playerId];
      if (!player) throw new Error("Người chơi không tồn tại");
      if (room.state !== "question") {
        throw new Error("Câu hỏi này đã đóng");
      }
      if (room.isPaused) {
        throw new Error("Giáo viên đang tạm dừng đồng hồ");
      }
      if (player.frozenUntil && Date.now() < player.frozenUntil) {
        throw new Error("Em đang bị đóng băng! Chờ vài giây nhé ❄️");
      }

      const isRush = room.pacingMode === "rush";
      if (!isRush && questionIndex !== room.currentQuestionIndex) {
        throw new Error("Câu hỏi này đã đóng");
      }

      const strategy = this.getStrategy(room.mode);
      if (strategy.enforcesElimination && player.lives <= 0) throw new Error("Em đã bị loại");
      if (!isRush && this.hasAnswered(room, player)) throw new Error("Em đã trả lời câu này rồi");

      const effectiveIndex = isRush
        ? Math.abs(questionIndex) % room.questions.length
        : questionIndex;
      const q = room.questions[effectiveIndex];
      const fraction = this.evaluateCorrectness(q, answer);
      const isCorrect = fraction === 1;

      if (!room.questionStats) room.questionStats = {};
      if (!room.questionStats[effectiveIndex]) {
        room.questionStats[effectiveIndex] = { correct: 0, wrong: 0 };
      }
      if (isCorrect) {
        room.questionStats[effectiveIndex].correct += 1;
      } else {
        room.questionStats[effectiveIndex].wrong += 1;
      }

      let remainingRatio = 0.75;
      if (!isRush && room.pacingMode !== "untimed" && room.timeLimitSec > 0) {
        const totalMs = room.timeLimitSec * 1000 + (room.bonusTimeMs || 0);
        const rem = this.computeRemainingMs(room);
        remainingRatio = Math.min(Math.max(rem / Math.max(1000, totalMs), 0), 1);
      }

      const allBefore = Object.values(room.players).sort((a, b) => b.score - a.score);
      const prevLeader = allBefore.length >= 2 && allBefore[0].score >= 150 ? allBefore[0] : undefined;

      player.answeredCount = (player.answeredCount ?? 0) + 1;
      const usedComeback = Boolean(isCorrect && player.comebackReady);
      if (isCorrect) {
        player.streak += 1;
        player.maxStreak = Math.max(player.maxStreak ?? 0, player.streak);
        player.correctCount = (player.correctCount ?? 0) + 1;
        player.wrongStreak = 0;
        player.comebackReady = false;
      } else {
        player.streak = 0;
        player.wrongStreak = (player.wrongStreak ?? 0) + 1;
        if (player.wrongStreak >= 2) {
          player.comebackReady = true;
        }
        if (isRush && strategy.enforcesElimination) {
          player.lives = Math.max(0, player.lives - 1);
        }
      }

      const rushElapsedRatio =
        isRush && (room.rushDurationSec || 300) > 0
          ? 1 - this.computeRemainingMs(room) / ((room.rushDurationSec || 300) * 1000)
          : undefined;
      const stageInfo = computeMatchStage(
        effectiveIndex,
        room.totalQuestions,
        rushElapsedRatio
      );

      let earnedScore = strategy.calculateScore(remainingRatio, player.streak, fraction);
      if (earnedScore > 0 && stageInfo.multiplier > 1) {
        earnedScore = Math.round(earnedScore * stageInfo.multiplier);
      }
      if (isCorrect && player.streak >= 3) {
        earnedScore += 40; // Fever Mode bonus
      }
      if (usedComeback) {
        earnedScore = Math.round(earnedScore * 1.5);
      }
      if (isCorrect && player.doubleNext) {
        earnedScore *= 2;
        player.doubleNext = false;
      }
      player.score += earnedScore;
      player.lastEventAt = Date.now();
      strategy.onAnswer?.(room, player, isCorrect, earnedScore);
      player.lastAnswer = { questionIndex: effectiveIndex, answer, isCorrect, earnedScore };

      if (isCorrect && prevLeader && prevLeader.id !== player.id && player.score > prevLeader.score) {
        room.lastEventBanner = `👑 SOÁN NGÔI! ${player.name} vừa vượt qua ${prevLeader.name} để chiếm Top 1!`;
      } else if (usedComeback) {
        room.lastEventBanner = `⭐ BỨT PHÁ TRỞ LẠI! ${player.name} kích hoạt Ngôi Sao Khích Lệ ×1.5 (+${earnedScore}đ)!`;
      }

      // In Time Rush mode, a 2+ correct streak grants a random Power-up if slot is empty (prevents spam)
      if (isRush && isCorrect && !player.powerUp && player.streak >= 2) {
        const pick = RUSH_POWERUP_POOL[Math.floor(Math.random() * RUSH_POWERUP_POOL.length)];
        player.powerUp = pick;
      }

      if (isRush) {
        player.rushQuestionIndex = ((player.rushQuestionIndex ?? 0) + 1) % room.questions.length;
      }

      this.tickInternal(room);
      await this.notify(room);
      return {
        isCorrect,
        earnedScore,
        explanation: isRush ? q.explanation : undefined,
        correctAnswer: isRush
          ? q.type === "multiple_choice"
            ? q.correctAnswer
            : q.type === "short_answer"
            ? q.correctAnswers[0]
            : undefined
          : undefined,
        room,
      };
    });
  }

  /** Interactive Bamboozle Mystery Box opening directly from student phone or TV host */
  async openMysteryBox(
    pin: string,
    playerId: string,
    boxIndex: number,
    targetPlayerId?: string
  ): Promise<{ item: MysteryBoxItem; banner: string; room: GameRoom }> {
    return this.withRoomLock(pin, async () => {
      const room = await this.getAdapter().get(pin);
      if (!room) throw new Error("Phòng không tồn tại");
      const player = room.players[playerId];
      if (!player) throw new Error("Không tìm thấy người chơi");

      if (!room.mysteryBoxes || room.mysteryBoxes.length === 0) {
        room.mysteryBoxes = generateMysteryBoxes(16);
      }

      // Refill board if all boxes were already opened
      if (room.mysteryBoxes.every((b) => b.opened)) {
        room.mysteryBoxes = generateMysteryBoxes(16);
      }

      const box = room.mysteryBoxes[boxIndex];
      if (!box || box.opened) {
        throw new Error("Hộp quà này đã có bạn mở trước rồi! Hãy chọn hộp khác.");
      }

      if (room.controlMode !== "tv_teams" && (player.pendingBoxOpens ?? 0) <= 0) {
        throw new Error("Em cần trả lời đúng câu hỏi để nhận lượt mở hộp!");
      }

      box.opened = true;
      box.openedBy = player.name;
      if ((player.pendingBoxOpens ?? 0) > 0) {
        player.pendingBoxOpens = (player.pendingBoxOpens ?? 0) - 1;
      }

      const others = Object.values(room.players)
        .filter((p) => p.id !== player.id)
        .sort((a, b) => b.score - a.score);
      const victim =
        (targetPlayerId ? others.find((p) => p.id === targetPlayerId) : undefined) || others[0];

      let banner = `${player.name} mở Hộp #${boxIndex + 1}: ${box.label}`;

      switch (box.kind) {
        case "bonus_200":
          player.score += 200;
          break;
        case "bonus_300":
          player.score += 300;
          break;
        case "double":
          player.score = Math.max(200, player.score * 2);
          break;
        case "shield":
          player.hasShield = true;
          break;
        case "bomb":
          if (room.fairPlay) {
            player.score += 100;
            banner = `⚖️ Công Bằng Học Thuật: ${player.name} mở Ô Cửa nhận +100đ Khuyến khích!`;
          } else if (player.hasShield) {
            player.hasShield = false;
            banner = `🛡️ Khiên của ${player.name} đã chặn đứng Bom Nổ!`;
          } else {
            player.score = Math.max(0, player.score - 150);
          }
          break;
        case "steal_25":
          if (room.fairPlay) {
            player.score += 200;
            banner = `⚖️ Công Bằng Học Thuật: ${player.name} nhận thưởng Tinh Thông +200đ (không trừ điểm bạn)!`;
          } else if (victim) {
            if (victim.hasShield) {
              victim.hasShield = false;
              banner = `🛡️ ${victim.name} dùng Khiên chặn pha cướp điểm của ${player.name}!`;
            } else {
              const stolen = Math.max(50, Math.round(victim.score * 0.25));
              victim.score = Math.max(0, victim.score - stolen);
              player.score += stolen;
              banner = `🦊 ${player.name} cướp +${stolen}đ từ ${victim.name}!`;
            }
          } else {
            player.score += 150;
          }
          break;
        case "swap":
          if (room.fairPlay) {
            player.score += 250;
            banner = `⚖️ Công Bằng Học Thuật: ${player.name} nhận thưởng Bứt Phá +250đ!`;
          } else if (victim && victim.score > player.score) {
            if (victim.hasShield) {
              victim.hasShield = false;
              banner = `🛡️ ${victim.name} dùng Khiên chặn Hoán Đổi Điểm của ${player.name}!`;
            } else {
              const tmp = player.score;
              player.score = victim.score;
              victim.score = tmp;
              banner = `🔄 ĐỊA CHẤN! ${player.name} hoán đổi điểm với Top 1 ${victim.name}!`;
            }
          } else {
            player.score += 200;
          }
          break;
      }

      room.lastEventBanner = banner;
      player.lastEventAt = Date.now();
      if (victim) victim.lastEventAt = Date.now();
      await this.notify(room);
      return { item: box, banner, room };
    });
  }

  /** Activate a Rush Power-up earned from answering correctly */
  async usePowerUp(
    pin: string,
    playerId: string
  ): Promise<{ kind: RushPowerUpKind; banner: string; room: GameRoom }> {
    return this.withRoomLock(pin, async () => {
      const room = await this.getAdapter().get(pin);
      if (!room) throw new Error("Phòng không tồn tại");
      if (room.state !== "question") throw new Error("Chỉ dùng vật phẩm khi đang thi đấu");

      const player = room.players[playerId];
      if (!player) throw new Error("Không tìm thấy người chơi");
      if (!player.powerUp) throw new Error("Em chưa có vật phẩm nào để kích hoạt");

      const kind = player.powerUp;
      player.powerUp = undefined;

      const others = Object.values(room.players)
        .filter((p) => p.id !== player.id)
        .sort((a, b) => b.score - a.score);
      const topOpponent = others[0];

      let banner = "";
      switch (kind) {
        case "double":
          player.doubleNext = true;
          banner = `⚡ ${player.name} kích hoạt NHÂN ĐÔI ĐIỂM (×2) cho câu tiếp theo!`;
          break;
        case "shield":
          player.hasShield = true;
          banner = `🛡️ ${player.name} bật KHIÊN BẢO VỆ chống cướp & đóng băng!`;
          break;
        case "steal_15":
          if (room.fairPlay) {
            player.score += 150;
            banner = `⚖️ ${player.name} nhận thưởng Tinh Thông +150đ (Chế độ Công Bằng)!`;
          } else if (topOpponent && topOpponent.score > 0) {
            if (topOpponent.hasShield) {
              topOpponent.hasShield = false;
              banner = `🛡️ ${topOpponent.name} dùng Khiên chặn pha cướp điểm của ${player.name}!`;
            } else {
              const stolen = Math.max(30, Math.round(topOpponent.score * 0.15));
              topOpponent.score = Math.max(0, topOpponent.score - stolen);
              player.score += stolen;
              banner = `🏴‍☠️ ${player.name} cướp +${stolen}đ từ Top 1 ${topOpponent.name}!`;
            }
          } else {
            player.score += 100;
            banner = `🏴‍☠️ ${player.name} mở rương thưởng +100đ!`;
          }
          break;
        case "freeze":
          if (room.fairPlay) {
            player.doubleNext = true;
            banner = `⚡ ${player.name} kích hoạt NHÂN ĐÔI ĐIỂM (×2) cho câu tiếp theo!`;
          } else if (topOpponent) {
            const now = Date.now();
            if (topOpponent.hasShield) {
              topOpponent.hasShield = false;
              banner = `🛡️ ${topOpponent.name} dùng Khiên hóa giải Đóng Băng của ${player.name}!`;
            } else if (topOpponent.freezeImmuneUntil && now < topOpponent.freezeImmuneUntil) {
              player.score += 80;
              banner = `❄️ ${topOpponent.name} đang miễn nhiễm đóng băng — ${player.name} nhận +80đ băng giá!`;
            } else {
              topOpponent.frozenUntil = now + 5000;
              topOpponent.freezeImmuneUntil = now + 13000; // 5s frozen + 8s post-freeze immunity
              banner = `❄️ ${player.name} ĐÓNG BĂNG ${topOpponent.name} trong 5 giây!`;
            }
          } else {
            player.score += 80;
            banner = `❄️ ${player.name} nhận +80đ băng giá!`;
          }
          break;
      }

      room.lastEventBanner = banner;
      player.lastEventAt = Date.now();
      if (topOpponent) topOpponent.lastEventAt = Date.now();
      await this.notify(room);
      return { kind, banner, room };
    });
  }

  /** Harvest evolved farm crop for gold points (2x during Golden Rain!) */
  async harvestCrop(
    pin: string,
    playerId: string
  ): Promise<{ harvestedStage: number; earnedScore: number; banner: string; room: GameRoom }> {
    return this.withRoomLock(pin, async () => {
      const room = await this.getAdapter().get(pin);
      if (!room) throw new Error("Phòng không tồn tại");
      if (room.mode !== "farm") throw new Error("Chỉ thu hoạch trong chế độ Nông Trại Tri Thức");
      const player = room.players[playerId];
      if (!player) throw new Error("Không tìm thấy người chơi");

      const stage = Math.min(4, Math.max(0, player.cropStage ?? 0)) as 0 | 1 | 2 | 3 | 4;
      if (stage === 0) {
        throw new Error("Ruộng đang trống — hãy trả lời đúng câu hỏi để gieo hạt trước nhé!");
      }

      const tier = FARM_CROP_TIERS[stage];
      const weatherBonus = room.farmWeather === "golden_rain" ? 2 : 1;
      const earnedScore = tier.harvestValue * weatherBonus;

      player.score += earnedScore;
      player.cropStage = 0;
      player.harvestedCount = (player.harvestedCount ?? 0) + 1;
      player.lastEventAt = Date.now();

      const banner =
        weatherBonus > 1
          ? `🌧️✨ MÙA VÀNG ×2! ${player.name} thu hoạch ${tier.icon} ${tier.name} nhận +${earnedScore}đ!`
          : `🌾 ${player.name} thu hoạch ${tier.icon} ${tier.name} nhận +${earnedScore}đ!`;

      room.lastEventBanner = banner;
      await this.notify(room);
      return { harvestedStage: stage, earnedScore, banner, room };
    });
  }

  /** Buy a Scarecrow shield to protect farm crops against Locust Storms */
  async buyScarecrow(
    pin: string,
    playerId: string
  ): Promise<{ banner: string; room: GameRoom }> {
    return this.withRoomLock(pin, async () => {
      const room = await this.getAdapter().get(pin);
      if (!room) throw new Error("Phòng không tồn tại");
      if (room.mode !== "farm") throw new Error("Chỉ mua Bù Nhìn trong chế độ Nông Trại");
      const player = room.players[playerId];
      if (!player) throw new Error("Không tìm thấy người chơi");
      if (player.hasScarecrow) {
        throw new Error("Ruộng của em đã có Bù Nhìn Bảo Vệ rồi!");
      }
      if (player.score < SCARECROW_COST) {
        throw new Error(`Cần tối thiểu ${SCARECROW_COST}đ để dựng Bù Nhìn (hoặc đạt Chuỗi ×3 để nhận miễn phí)!`);
      }

      player.score -= SCARECROW_COST;
      player.hasScarecrow = true;
      player.lastEventAt = Date.now();
      const banner = `🎎 ${player.name} vừa dựng Bù Nhìn Bảo Vệ nông sản trước Bão Châu Chấu!`;
      room.lastEventBanner = banner;
      await this.notify(room);
      return { banner, room };
    });
  }

  /** Gold Miner Claw Reel: awards points for the hooked ore vein (0..4) */
  async reelGoldMine(
    pin: string,
    playerId: string,
    slotIndex: number
  ): Promise<{ slot: number; earnedScore: number; veinName: string; veinIcon: string; banner: string; room: GameRoom }> {
    return this.withRoomLock(pin, async () => {
      const room = await this.getAdapter().get(pin);
      if (!room) throw new Error("Phòng không tồn tại");
      if (room.mode !== "gold_miner") throw new Error("Chỉ thả móc câu trong chế độ Đào Vàng Tri Thức");
      const player = room.players[playerId];
      if (!player) throw new Error("Không tìm thấy người chơi");

      if (room.controlMode !== "tv_teams" && (player.pendingHooks ?? 0) <= 0) {
        throw new Error("Em cần trả lời đúng câu Toán để nhận lượt Thả Ngoạm!");
      }

      const safeSlot = Math.min(4, Math.max(0, Math.floor(Number(slotIndex) || 0))) as 0 | 1 | 2 | 3 | 4;
      const vein = GOLD_MINE_VEINS[safeSlot];
      const mysteryPool = [180, 350, 450];
      const earnedScore = vein.isMystery
        ? mysteryPool[((player.minedCount ?? 0) + room.currentQuestionIndex) % mysteryPool.length]
        : vein.basePoints;

      if ((player.pendingHooks ?? 0) > 0) {
        player.pendingHooks = (player.pendingHooks ?? 0) - 1;
      }
      player.minedCount = (player.minedCount ?? 0) + 1;
      player.score += earnedScore;
      player.lastEventAt = Date.now();

      const banner = `⛏️ ${player.name} thả móc gắp trúng ${vein.icon} ${vein.name} (+${earnedScore}đ)!`;
      room.lastEventBanner = banner;
      await this.notify(room);
      return {
        slot: safeSlot,
        earnedScore,
        veinName: vein.name,
        veinIcon: vein.icon,
        banner,
        room,
      };
    });
  }

  /** Send a positive classroom cheer reaction to float onto the TV screen (3s cooldown anti-spam) */
  async sendCheer(
    pin: string,
    playerId: string,
    emojiId: CheerEmojiId
  ): Promise<{ cheer: CheerReactionItem; room: GameRoom }> {
    return this.withRoomLock(pin, async () => {
      const room = await this.getAdapter().get(pin);
      if (!room) throw new Error("Phòng không tồn tại");
      const player = room.players[playerId];
      if (!player) throw new Error("Không tìm thấy người chơi");

      const now = Date.now();
      if (player.lastCheerAt && now - player.lastCheerAt < 3000) {
        throw new Error("Hãy chờ 3 giây trước khi thả cảm xúc tiếp nhé!");
      }

      const found = CHEER_EMOJIS.find((e) => e.id === emojiId) || CHEER_EMOJIS[0];
      player.lastCheerAt = now;

      const cheer: CheerReactionItem = {
        id: `${playerId}_${now}`,
        playerName: player.name,
        emoji: found.emoji,
        label: found.label,
        at: now,
      };
      const existing = (room.recentCheers || []).filter((c) => now - c.at <= 10_000);
      room.recentCheers = [...existing.slice(-7), cheer];

      await this.notify(room);
      return { cheer, room };
    });
  }

  async controlRoom(
    pin: string,
    action: RoomControlCommand,
    payload: { seconds?: number; reviveCount?: number; playerId?: string } = {}
  ): Promise<GameRoom> {
    return this.withRoomLock(pin, async () => {
      const room = await this.getRoom(pin);
      if (!room) throw new Error("Phòng không tồn tại");
      const strategy = this.getStrategy(room.mode);

      const begin = (index: number) => {
        room.currentQuestionIndex = index;
        room.state = "question";
        room.timeLimitSec = this.resolveQuestionDurationSec(room, index);
        room.questionStartedAt = Date.now();
        room.bonusTimeMs = 0;
        room.isPaused = false;
        room.pausedRemainingMs = undefined;
        room.lastEventBanner = undefined;

        if (room.mode === "farm") {
          let nextWeather: FarmWeatherKind = "sunny";
          if (index > 0) {
            if (index === room.totalQuestions - 1 || index % 3 === 2) {
              nextWeather = "golden_rain";
            } else if (index >= 2 && index % 3 === 0) {
              nextWeather = "locust_storm";
            }
          }
          room.farmWeather = nextWeather;
          if (nextWeather !== "sunny") {
            const w = FARM_WEATHER_INFO[nextWeather];
            room.lastEventBanner = `${w.icon} DỰ BÁO THỜI TIẾT: ${w.name} — ${w.desc}`;
          }
        }
      };

      if (action === "toggle_lock") {
        room.isLocked = !room.isLocked;
        room.lastEventBanner = room.isLocked
          ? "🔒 Giáo viên đã khóa phòng thi (chặn người lạ vào thêm)"
          : "🔓 Giáo viên đã mở khóa phòng thi";
      } else if (action === "kick_player") {
        if (payload.playerId && room.players[payload.playerId]) {
          const kickedName = room.players[payload.playerId].name;
          delete room.players[payload.playerId];
          room.lastEventBanner = `🚫 Đã mời "${kickedName}" rời khỏi phòng thi`;
        }
      } else if (action === "start") {
        if (room.state !== "lobby") throw new Error("Trận đấu đã bắt đầu");
        const count = Object.keys(room.players).length;
        if (count === 0) throw new Error("Chưa có học sinh nào vào phòng");
        strategy.onStart?.(room, count);
        begin(0);
        if (room.pacingMode === "rush") {
          room.rushStartedAt = Date.now();
        }
      } else if (action === "pause") {
        if (room.state === "question" && !room.isPaused) {
          room.pausedRemainingMs = this.computeRemainingMs(room);
          room.isPaused = true;
        }
      } else if (action === "resume") {
        if (room.state === "question" && room.isPaused) {
          const rem = room.pausedRemainingMs ?? room.timeLimitSec * 1000;
          room.isPaused = false;
          room.pausedRemainingMs = undefined;
          room.bonusTimeMs = 0;
          if (room.pacingMode === "rush") {
            const totalRushMs = (room.rushDurationSec || 300) * 1000;
            room.rushStartedAt = Date.now() - (totalRushMs - rem);
          } else {
            room.questionStartedAt = Date.now() - (room.timeLimitSec * 1000 - rem);
          }
        }
      } else if (action === "add_time") {
        const addMs = Math.max(5, Math.min(300, Number(payload.seconds) || 15)) * 1000;
        if (room.state === "question") {
          if (room.isPaused) {
            room.pausedRemainingMs = (room.pausedRemainingMs ?? 0) + addMs;
          } else {
            room.bonusTimeMs = (room.bonusTimeMs || 0) + addMs;
          }
        }
      } else if (action === "rescue") {
        // Golden Bell / Bomb Lifeline: Rescue eliminated students back onto the floor!
        const eliminated = Object.values(room.players).filter((p) => p.lives <= 0);
        const maxRevive = payload.reviveCount && payload.reviveCount > 0 ? payload.reviveCount : eliminated.length;
        eliminated.slice(0, maxRevive).forEach((p) => {
          p.lives = 1;
        });
        room.lastRescuedAt = Date.now();
        room.lastEventBanner = `🛟 PHAO CỨU TRỢ! Giáo viên vừa cứu sống ${Math.min(
          eliminated.length,
          maxRevive
        )} thí sinh trở lại sàn thi đấu!`;
      } else if (action === "reveal") {
        if (room.pacingMode === "rush") {
          room.state = "ended";
        } else {
          if (room.state === "reveal") return room;
          if (room.state !== "question") throw new Error("Chưa có câu hỏi đang mở");
          this.revealInternal(room);
        }
      } else if (action === "next") {
        if (room.state !== "reveal") throw new Error("Hãy hiện đáp án trước khi sang câu tiếp");
        const earlyOver = strategy.isEarlyGameOver?.(room, this.activePlayers(room)) ?? false;
        if (!earlyOver && room.currentQuestionIndex + 1 < room.totalQuestions) {
          begin(room.currentQuestionIndex + 1);
        } else {
          room.state = "ended";
        }
      } else if (action === "end") {
        room.state = "ended";
      }

      if (room.state === "ended") {
        const winner = strategy.resolveWinner?.(room);
        if (winner) room.winner = winner;
      }

      await this.notify(room);
      return room;
    });
  }
}

export const gameEngine = new GameRoomEngine();
