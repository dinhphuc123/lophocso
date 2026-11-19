import { Exam, Question } from "../types";
import { getExamWithFallback } from "../supabase";
import { getCyberGatesPresetExam } from "../cyber-gates-presets";
import { toPublicQuestion } from "../sanitize";
import { matchShort } from "../grader";
import { GameRoomAdapter, getGameRoomAdapter } from "../redis-adapter";
import type { GameMode, GamePlayer, GameRoom, PlayerView, RoomView } from "../game-store";

export const BOMB_LIVES = 3;
const MAX_PLAYERS = 150;

// ---------------------------------------------------------------------------
// Strategy Pattern: One Strategy per Game Mode (Open/Closed Principle)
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
    super("arena", 30);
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
    super("bomb", 20);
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
    super("golden_bell", 25);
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

class HarvestModeStrategy extends BaseModeStrategy {
  constructor(mode: "farm" | "cyber_gates", timeLimitSec: number) {
    super(mode, timeLimitSec);
  }

  onAnswer(_room: GameRoom, player: GamePlayer, isCorrect: boolean): void {
    if (isCorrect) player.crops += 1;
  }
}

export const GAME_MODE_STRATEGIES: Record<GameMode, GameModeStrategy> = {
  arena: new ArenaModeStrategy(),
  bomb: new BombModeStrategy(),
  farm: new HarvestModeStrategy("farm", 30),
  race: new BaseModeStrategy("race", 20, 150, 50, 10, false),
  golden_bell: new GoldenBellModeStrategy(),
  dance: new BaseModeStrategy("dance", 15, 100, 100, 20, true),
  cyber_gates: new HarvestModeStrategy("cyber_gates", 45),
};

// ---------------------------------------------------------------------------
// Per-Room Mutex & Core GameRoomEngine Class
// ---------------------------------------------------------------------------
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
    return p.lastAnswer?.questionIndex === room.currentQuestionIndex;
  }

  private revealInternal(room: GameRoom): void {
    room.state = "reveal";
    const strategy = this.getStrategy(room.mode);
    strategy.onReveal?.(room, this.activePlayers(room), (p) => this.hasAnswered(room, p));
  }

  private tickInternal(room: GameRoom): boolean {
    if (room.state !== "question") return false;
    const timeUp = Date.now() - room.questionStartedAt >= room.timeLimitSec * 1000;
    const active = this.activePlayers(room);
    const allIn = active.length > 0 && active.every((p) => this.hasAnswered(room, p));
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

  buildRoomFromExam(exam: Exam, mode: GameMode): GameRoom {
    const questions = exam.questions.filter((q) => q.type !== "essay");
    if (questions.length === 0) throw new Error("Đề không có câu nào chơi game được (chỉ có tự luận)");
    const strategy = this.getStrategy(mode);
    const maxBossHp = Math.max(500, questions.length * 150);
    return {
      pin: "000000",
      examId: exam.id,
      examTitle: exam.title,
      mode,
      state: "lobby",
      currentQuestionIndex: 0,
      totalQuestions: questions.length,
      bossHp: maxBossHp,
      maxBossHp,
      timeLimitSec: strategy.timeLimitSec,
      questionStartedAt: 0,
      players: {},
      questions,
      createdAt: Date.now(),
    };
  }

  async createRoom(examId: string, mode: GameMode): Promise<GameRoom> {
    const exam = getCyberGatesPresetExam(examId) || (await getExamWithFallback(examId));
    if (!exam) throw new Error("Không tìm thấy đề thi");
    const room = this.buildRoomFromExam(exam, mode);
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
        name: p.name,
        avatar: p.avatar || "fox",
        score: p.score,
        streak: p.streak,
        lives: p.lives,
        crops: p.crops,
        correctCount: p.correctCount ?? 0,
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

    return {
      pin: room.pin,
      examId: room.examId,
      examTitle: room.examTitle,
      mode: room.mode,
      state: room.state,
      currentQuestionIndex: room.currentQuestionIndex,
      totalQuestions: room.totalQuestions,
      bossHp: room.bossHp,
      maxBossHp: room.maxBossHp,
      timeLimitSec: room.timeLimitSec,
      remainingMs:
        room.state === "question" ? Math.max(0, room.timeLimitSec * 1000 - (Date.now() - room.questionStartedAt)) : 0,
      serverNow: Date.now(),
      question: inPlay && q ? toPublicQuestion(q) : null,
      correct,
      explanation: room.state === "reveal" ? q?.explanation : undefined,
      optionCounts,
      players,
      farmCrops: players.reduce((a, p) => a + p.crops, 0),
      winner: room.winner,
    };
  }

  async joinRoom(
    pin: string,
    playerName: string,
    avatar?: string,
    existingId?: string
  ): Promise<{ player: GamePlayer; room: GameRoom }> {
    return this.withRoomLock(pin, async () => {
      const room = await this.getAdapter().get(pin);
      if (!room || room.state === "ended") throw new Error("Phòng thi không tồn tại hoặc đã kết thúc");

      if (existingId && room.players[existingId]) {
        if (avatar && !room.players[existingId].avatar) room.players[existingId].avatar = avatar;
        return { player: room.players[existingId], room };
      }

      if (Object.keys(room.players).length >= MAX_PLAYERS) throw new Error("Phòng đã đầy");
      const base =
        playerName.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 30) ||
        `Học sinh ${Object.keys(room.players).length + 1}`;
      const taken = new Set(Object.values(room.players).map((p) => p.name));
      let name = base;
      for (let i = 2; taken.has(name); i++) name = `${base} (${i})`;

      const strategy = this.getStrategy(room.mode);
      const player: GamePlayer = {
        id: `p_${Math.random().toString(36).slice(2, 10)}`,
        name,
        avatar: avatar || "fox",
        score: 0,
        streak: 0,
        lives: strategy.initialLives,
        crops: 0,
        correctCount: 0,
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
      if (room.state !== "question" || questionIndex !== room.currentQuestionIndex) {
        throw new Error("Câu hỏi này đã đóng");
      }
      const strategy = this.getStrategy(room.mode);
      if (strategy.enforcesElimination && player.lives <= 0) throw new Error("Em đã bị loại");
      if (this.hasAnswered(room, player)) throw new Error("Em đã trả lời câu này rồi");

      const q = room.questions[questionIndex];
      const fraction = this.evaluateCorrectness(q, answer);
      const isCorrect = fraction === 1;
      const elapsed = Date.now() - room.questionStartedAt;
      const remainingRatio = Math.min(Math.max(1 - elapsed / (room.timeLimitSec * 1000), 0), 1);

      if (isCorrect) {
        player.streak += 1;
        player.correctCount = (player.correctCount ?? 0) + 1;
      } else {
        player.streak = 0;
      }

      const earnedScore = strategy.calculateScore(remainingRatio, player.streak, fraction);
      player.score += earnedScore;
      strategy.onAnswer?.(room, player, isCorrect, earnedScore);
      player.lastAnswer = { questionIndex, answer, isCorrect, earnedScore };

      this.tickInternal(room);
      await this.notify(room);
      return { isCorrect, earnedScore, room };
    });
  }

  async controlRoom(pin: string, action: "start" | "next" | "reveal" | "end"): Promise<GameRoom> {
    return this.withRoomLock(pin, async () => {
      const room = await this.getRoom(pin);
      if (!room) throw new Error("Phòng không tồn tại");
      const strategy = this.getStrategy(room.mode);

      const begin = (index: number) => {
        room.currentQuestionIndex = index;
        room.state = "question";
        room.questionStartedAt = Date.now();
      };

      if (action === "start") {
        if (room.state !== "lobby") throw new Error("Trận đấu đã bắt đầu");
        const count = Object.keys(room.players).length;
        if (count === 0) throw new Error("Chưa có học sinh nào vào phòng");
        strategy.onStart?.(room, count);
        begin(0);
      } else if (action === "reveal") {
        if (room.state === "reveal") return room;
        if (room.state !== "question") throw new Error("Chưa có câu hỏi đang mở");
        this.revealInternal(room);
      } else if (action === "next") {
        if (room.state !== "reveal") throw new Error("Hãy hiện đáp án trước khi sang câu tiếp");
        const earlyOver = strategy.isEarlyGameOver?.(room, this.activePlayers(room)) ?? false;
        if (!earlyOver && room.currentQuestionIndex + 1 < room.totalQuestions) {
          begin(room.currentQuestionIndex + 1);
        } else {
          room.state = "ended";
        }
      } else {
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
