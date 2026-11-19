import { Exam, Question } from "./types";
import { toPublicQuestion } from "./sanitize";
import { BOMB_LIVES, GAME_MODE_STRATEGIES, GameRoomEngine, gameEngine } from "./core/game-engine";

export type PublicQuestion = ReturnType<typeof toPublicQuestion>;

export { BOMB_LIVES, GAME_MODE_STRATEGIES, GameRoomEngine, gameEngine };

export type GameMode = "arena" | "bomb" | "farm" | "race" | "golden_bell" | "dance" | "cyber_gates";
export type RoomState = "lobby" | "question" | "reveal" | "ended";

export interface GamePlayer {
  id: string;
  name: string;
  avatar?: string;
  score: number;
  streak: number;
  lives: number;
  crops: number;
  correctCount: number;
  lastAnswer?: { questionIndex: number; answer?: unknown; isCorrect: boolean; earnedScore: number };
}

export interface GameRoom {
  pin: string;
  examId: string;
  examTitle: string;
  mode: GameMode;
  state: RoomState;
  currentQuestionIndex: number;
  totalQuestions: number;
  bossHp: number;
  maxBossHp: number;
  timeLimitSec: number;
  questionStartedAt: number;
  players: Record<string, GamePlayer>;
  questions: Question[];
  winner?: "class" | "boss";
  createdAt: number;
}

export interface PlayerView
  extends Pick<GamePlayer, "id" | "name" | "avatar" | "score" | "streak" | "lives" | "crops" | "correctCount"> {
  answered: boolean;
  lastCorrect?: boolean;
  lastEarned?: number;
}

/** What clients receive: current question without answer key; the answer only appears at reveal. */
export interface RoomView {
  pin: string;
  examId: string;
  examTitle: string;
  mode: GameMode;
  state: RoomState;
  currentQuestionIndex: number;
  totalQuestions: number;
  bossHp: number;
  maxBossHp: number;
  timeLimitSec: number;
  remainingMs: number;
  serverNow: number;
  question: PublicQuestion | null;
  correct?: unknown;
  explanation?: string;
  optionCounts?: Record<string, number>;
  players: PlayerView[];
  farmCrops: number;
  winner?: "class" | "boss";
}

// ---------------------------------------------------------------------------
// Backward-Compatible Functional Facade (delegates to OOP gameEngine)
// ---------------------------------------------------------------------------
export const subscribeRoom = (pin: string, cb: (view: RoomView) => void): (() => void) =>
  gameEngine.subscribe(pin, cb);

export const createRoomFromExam = (exam: Exam, mode: GameMode): GameRoom =>
  gameEngine.buildRoomFromExam(exam, mode);

export const createGameRoom = (examId: string, mode: GameMode): Promise<GameRoom> =>
  gameEngine.createRoom(examId, mode);

export const getGameRoom = (pin: string): Promise<GameRoom | undefined> =>
  gameEngine.getRoom(pin);

export const tickRoom = (pin: string): Promise<void> =>
  gameEngine.tickRoom(pin);

export const viewRoom = (room: GameRoom): RoomView =>
  gameEngine.toView(room);

export const joinGameRoom = (
  pin: string,
  playerName: string,
  avatar?: string,
  existingId?: string
): Promise<{ player: GamePlayer; room: GameRoom }> =>
  gameEngine.joinRoom(pin, playerName, avatar, existingId);

export const submitPlayerAnswer = (
  pin: string,
  playerId: string,
  questionIndex: number,
  answer: unknown
) => gameEngine.submitAnswer(pin, playerId, questionIndex, answer);

export const updateRoomControl = (
  pin: string,
  action: "start" | "next" | "reveal" | "end"
): Promise<GameRoom> => gameEngine.controlRoom(pin, action);
