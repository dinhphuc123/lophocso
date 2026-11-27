import { Exam, Question } from "../types";
import { getExamWithFallback } from "../supabase";
import { getCyberGatesPresetExam } from "../cyber-gates-presets";
import { ARCADE_GAMES, type MathArcadeGameId } from "../arcade-catalog";
import { generateMathArcadeSession } from "../math-arcade-generator";
import { toPublicQuestion } from "../sanitize";
import { matchShort } from "../grader";
import { inferQuestionTimeSec } from "../question-timer";
import { GameRoomAdapter, getGameRoomAdapter } from "../redis-adapter";
import type {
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

function buildArcadeSyntheticExam(arcadeGameId: MathArcadeGameId, count = 12): Exam {
  const game = ARCADE_GAMES.find((g) => g.id === arcadeGameId);
  const title = game ? `Math Arcade: ${game.title}` : `Math Arcade: ${arcadeGameId}`;
  const challenges = generateMathArcadeSession(arcadeGameId, Math.max(6, Math.min(25, count)), Date.now());
  const questions: Question[] = challenges.map((ch, idx) => ({
    id: `arc_${arcadeGameId}_${idx + 1}`,
    type: "multiple_choice",
    text: ch.promptLatex,
    options: ch.options.map((o) => ({ id: o.id, text: o.latex })),
    correctAnswer: ch.correctId,
    explanation: ch.explanationLatex,
    level: "TH",
    timeLimitSec: 25,
    imageUrl: ch.svgMarkup
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(ch.svgMarkup)}`
      : undefined,
  }));

  return {
    id: `arcade:${arcadeGameId}`,
    title,
    subject: "Toán học",
    status: "open",
    durationMinutes: 10,
    targetClass: "Toàn trường",
    createdAt: new Date().toISOString(),
    questions,
  };
}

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

  onAnswer(room: GameRoom, _player: GamePlayer, _isCorrect: boolean, earnedScore: number): void {
    room.bossHp = Math.max(0, room.bossHp - earnedScore);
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

  onReveal(_room: GameRoom, active: GamePlayer[], hasAnswered: (p: GamePlayer) => boolean): void {
    for (const p of active) {
      if (!(hasAnswered(p) && p.lastAnswer?.isCorrect)) {
        p.lives = Math.max(0, p.lives - 1);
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

export const GAME_MODE_STRATEGIES: Record<GameMode, GameModeStrategy> = {
  arena: new ArenaModeStrategy(),
  bomb: new BombModeStrategy(),
  race: new BaseModeStrategy("race", 40, 150, 50, 10, false),
  golden_bell: new GoldenBellModeStrategy(),
  mystery_box: new MysteryBoxModeStrategy(),
  cyber_gates: new CyberGatesModeStrategy(),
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
    if (q && typeof q.timeLimitSec === "number") {
      return q.timeLimitSec;
    }
    const strategy = this.getStrategy(room.mode);
    return q ? inferQuestionTimeSec({ type: q.type, level: q.level }) : strategy.timeLimitSec;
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
        { id: "team_1", name: "Tổ 1 (Đội Đỏ)", avatar: "dragon" },
        { id: "team_2", name: "Tổ 2 (Đội Xanh)", avatar: "shark" },
        { id: "team_3", name: "Tổ 3 (Đội Vàng)", avatar: "tiger" },
        { id: "team_4", name: "Tổ 4 (Đội Tím)", avatar: "eagle" },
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
    let exam: Exam | undefined;
    const arcadeId =
      opts.arcadeGameId || (examId.startsWith("arcade:") ? examId.slice("arcade:".length) : undefined);
    if (arcadeId) {
      exam = buildArcadeSyntheticExam(arcadeId as MathArcadeGameId, opts.arcadeQuestionCount || 12);
    } else {
      exam = getCyberGatesPresetExam(examId) || (await getExamWithFallback(examId));
    }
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
    const players = Object.values(room.players)
      .map<PlayerView>((p) => ({
        id: p.id,
        studentStt: p.studentStt,
        name: p.name,
        avatar: p.avatar || "fox",
        teamId: p.teamId,
        score: p.score,
        streak: p.streak,
        lives: p.lives,
        crops: p.crops,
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
      }))
      .sort((a, b) => b.score - a.score);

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
      teamScores,
      hardestQuestions,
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
      farmCrops: players.reduce((a, p) => a + p.crops, 0),
      winner: room.winner,
    };
  }

  async joinRoom(
    pin: string,
    playerName: string,
    avatar?: string,
    existingId?: string,
    studentStt?: number,
    teamId?: TeamId
  ): Promise<{ player: GamePlayer; room: GameRoom }> {
    return this.withRoomLock(pin, async () => {
      const room = await this.getAdapter().get(pin);
      if (!room || room.state === "ended") throw new Error("Phòng thi không tồn tại hoặc đã kết thúc");

      const validTeam: TeamId | undefined =
        teamId && TEAM_DEFS.some((t) => t.id === teamId) ? teamId : undefined;

      if (existingId && room.players[existingId]) {
        const p = room.players[existingId];
        if (avatar) p.avatar = avatar;
        if (typeof studentStt === "number") p.studentStt = studentStt;
        if (validTeam) p.teamId = validTeam;
        if (playerName.trim()) p.name = playerName.trim().slice(0, 40);
        await this.notify(room);
        return { player: p, room };
      }

      // Match by studentStt if pre-populated (e.g. Plickers roster or reconnect)
      if (typeof studentStt === "number" && studentStt > 0) {
        const byStt = Object.values(room.players).find((p) => p.studentStt === studentStt);
        if (byStt) {
          if (avatar) byStt.avatar = avatar;
          if (validTeam) byStt.teamId = validTeam;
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

      const player: GamePlayer = {
        id,
        studentStt,
        name,
        avatar: avatar || "fox",
        teamId: defaultTeam,
        score: 0,
        streak: 0,
        lives: strategy.initialLives,
        crops: 0,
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

      player.answeredCount = (player.answeredCount ?? 0) + 1;
      if (isCorrect) {
        player.streak += 1;
        player.correctCount = (player.correctCount ?? 0) + 1;
      } else {
        player.streak = 0;
        if (isRush && strategy.enforcesElimination) {
          player.lives = Math.max(0, player.lives - 1);
        }
      }

      let earnedScore = strategy.calculateScore(remainingRatio, player.streak, fraction);
      if (isCorrect && player.doubleNext) {
        earnedScore *= 2;
        player.doubleNext = false;
      }
      player.score += earnedScore;
      strategy.onAnswer?.(room, player, isCorrect, earnedScore);
      player.lastAnswer = { questionIndex: effectiveIndex, answer, isCorrect, earnedScore };

      // In Time Rush mode, every correct answer grants a random Power-up if slot is empty
      if (isRush && isCorrect && !player.powerUp) {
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
          if (player.hasShield) {
            player.hasShield = false;
            banner = `🛡️ Khiên của ${player.name} đã chặn đứng Bom Nổ!`;
          } else {
            player.score = Math.max(0, player.score - 150);
          }
          break;
        case "steal_25":
          if (victim) {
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
          if (victim && victim.score > player.score) {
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
          if (topOpponent && topOpponent.score > 0) {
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
          if (topOpponent) {
            if (topOpponent.hasShield) {
              topOpponent.hasShield = false;
              banner = `🛡️ ${topOpponent.name} dùng Khiên hóa giải Đóng Băng của ${player.name}!`;
            } else {
              topOpponent.frozenUntil = Date.now() + 5000;
              banner = `❄️ ${player.name} ĐÓNG BĂNG ${topOpponent.name} trong 5 giây!`;
            }
          } else {
            player.score += 80;
            banner = `❄️ ${player.name} nhận +80đ băng giá!`;
          }
          break;
      }

      room.lastEventBanner = banner;
      await this.notify(room);
      return { kind, banner, room };
    });
  }

  async controlRoom(
    pin: string,
    action: RoomControlCommand,
    payload: { seconds?: number; reviveCount?: number } = {}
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
      };

      if (action === "start") {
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
