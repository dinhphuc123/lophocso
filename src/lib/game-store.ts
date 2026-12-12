import { Exam, Question } from "./types";
import { toPublicQuestion } from "./sanitize";
import { BOMB_LIVES, GAME_MODE_STRATEGIES, GameRoomEngine, gameEngine, generateMysteryBoxes } from "./core/game-engine";
import type { CheerEmojiId, FarmWeatherKind, MatchStageInfo, RpgClassId, TowerKind } from "./game-levels";

export type PublicQuestion = ReturnType<typeof toPublicQuestion>;

export { BOMB_LIVES, GAME_MODE_STRATEGIES, GameRoomEngine, gameEngine, generateMysteryBoxes };

export type GameMode =
  | "arena"
  | "bomb"
  | "race"
  | "golden_bell"
  | "mystery_box"
  | "cyber_gates"
  | "farm"
  | "tower_defense"
  | "gold_miner"
  | "error_detective"
  | "math_match"
  | "step_ladder"
  | "tf_court"
  | "review_train";
export type GameControlMode = "mobile_pin" | "tv_teams" | "plickers_class";
export type GamePacingMode = "synchronized" | "rush" | "untimed";
export type RoomState = "lobby" | "question" | "reveal" | "ended";
export type TeamId = "team_1" | "team_2" | "team_3" | "team_4";
export type RushPowerUpKind = "double" | "shield" | "steal_15" | "freeze";
export type RoomControlCommand =
  | "start"
  | "next"
  | "reveal"
  | "end"
  | "pause"
  | "resume"
  | "add_time"
  | "rescue"
  | "toggle_lock"
  | "kick_player";

export interface BonusAwardSummary {
  id: string;
  icon: string;
  title: string;
  subtitle: string;
  playerName: string;
  avatar?: string;
}

export interface TeamScoreSummary {
  id: TeamId;
  label: string;
  color: string;
  score: number;
  memberCount: number;
}

export interface HardestQuestionSummary {
  questionIndex: number;
  text: string;
  options?: Array<{ id: string; text: string }>;
  correctAnswer: string;
  explanation?: string;
  wrongCount: number;
  totalAttempts: number;
  wrongRate: number;
}

export type MysteryBoxItemKind =
  | "bonus_200"
  | "bonus_300"
  | "double"
  | "steal_25"
  | "swap"
  | "shield"
  | "bomb";

export interface MysteryBoxItem {
  index: number;
  kind: MysteryBoxItemKind;
  label: string;
  opened: boolean;
  openedBy?: string;
}

export interface RoomCreateOptions {
  controlMode?: GameControlMode;
  pacingMode?: GamePacingMode;
  rushDurationSec?: number;
  teamMode?: boolean;
  fairPlay?: boolean;
  className?: string;
  initialRoster?: Array<{ stt: number; name: string }>;
  questionTimers?: Record<string, number>;
}

export interface CheerReactionItem {
  id: string;
  playerName: string;
  emoji: string;
  label: string;
  at: number;
}

export interface GamePlayer {
  id: string;
  secret?: string;
  studentStt?: number;
  name: string;
  avatar?: string;
  teamId?: TeamId;
  rpgClass?: RpgClassId;
  towerKind?: TowerKind;
  towerTier?: number;
  pendingHooks?: number;
  minedCount?: number;
  baseXp?: number;
  score: number;
  streak: number;
  maxStreak?: number;
  wrongStreak?: number;
  comebackReady?: boolean;
  lives: number;
  crops: number;
  cropStage?: number;
  harvestedCount?: number;
  hasScarecrow?: boolean;
  correctCount: number;
  answeredCount?: number;
  hasShield?: boolean;
  powerUp?: RushPowerUpKind;
  doubleNext?: boolean;
  frozenUntil?: number;
  freezeImmuneUntil?: number;
  pendingBoxOpens?: number;
  rushQuestionIndex?: number;
  lastCheerAt?: number;
  lastEventAt?: number;
  lastAnswer?: { questionIndex: number; answer?: unknown; isCorrect: boolean; earnedScore: number };
}

export interface GameRoom {
  pin: string;
  examId: string;
  examTitle: string;
  className?: string;
  mode: GameMode;
  controlMode?: GameControlMode;
  pacingMode?: GamePacingMode;
  rushDurationSec?: number;
  rushStartedAt?: number;
  teamMode?: boolean;
  fairPlay?: boolean;
  isLocked?: boolean;
  questionStats?: Record<number, { correct: number; wrong: number }>;
  state: RoomState;
  currentQuestionIndex: number;
  totalQuestions: number;
  bossHp: number;
  maxBossHp: number;
  timeLimitSec: number;
  questionStartedAt: number;
  bonusTimeMs?: number;
  isPaused?: boolean;
  pausedRemainingMs?: number;
  lastRescuedAt?: number;
  lastEventBanner?: string;
  farmWeather?: FarmWeatherKind;
  fortressHp?: number;
  maxFortressHp?: number;
  waveNumber?: number;
  recentCheers?: CheerReactionItem[];
  mysteryBoxes?: MysteryBoxItem[];
  players: Record<string, GamePlayer>;
  questions: Question[];
  winner?: "class" | "boss";
  createdAt: number;
}

export interface PlayerView
  extends Pick<
    GamePlayer,
    | "id"
    | "studentStt"
    | "name"
    | "avatar"
    | "teamId"
    | "rpgClass"
    | "towerKind"
    | "towerTier"
    | "pendingHooks"
    | "minedCount"
    | "score"
    | "streak"
    | "maxStreak"
    | "comebackReady"
    | "lives"
    | "crops"
    | "cropStage"
    | "harvestedCount"
    | "hasScarecrow"
    | "correctCount"
    | "answeredCount"
    | "hasShield"
    | "powerUp"
    | "doubleNext"
    | "frozenUntil"
    | "pendingBoxOpens"
    | "rushQuestionIndex"
  > {
  answered: boolean;
  feverActive?: boolean;
  level?: number;
  levelTitle?: string;
  levelIcon?: string;
  lastCorrect?: boolean;
  lastEarned?: number;
}

/** What clients receive: current question without answer key; the answer only appears at reveal. */
export interface RoomView {
  pin: string;
  examId: string;
  examTitle: string;
  className?: string;
  mode: GameMode;
  controlMode: GameControlMode;
  pacingMode: GamePacingMode;
  rushDurationSec?: number;
  teamMode?: boolean;
  fairPlay?: boolean;
  isLocked: boolean;
  teamScores?: TeamScoreSummary[];
  hardestQuestions?: HardestQuestionSummary[];
  bonusAwards?: BonusAwardSummary[];
  state: RoomState;
  currentQuestionIndex: number;
  totalQuestions: number;
  bossHp: number;
  maxBossHp: number;
  timeLimitSec: number;
  isPaused: boolean;
  remainingMs: number;
  serverNow: number;
  question: PublicQuestion | null;
  rushQuestions?: PublicQuestion[];
  correct?: unknown;
  explanation?: string;
  optionCounts?: Record<string, number>;
  players: PlayerView[];
  mysteryBoxes?: Array<{
    index: number;
    opened: boolean;
    openedBy?: string;
    kind?: MysteryBoxItemKind;
    label?: string;
  }>;
  lastEventBanner?: string;
  farmWeather?: FarmWeatherKind;
  fortressHp?: number;
  maxFortressHp?: number;
  waveNumber?: number;
  stageLevel?: MatchStageInfo;
  recentCheers?: CheerReactionItem[];
  farmCrops: number;
  winner?: "class" | "boss";
}

// ---------------------------------------------------------------------------
// Backward-Compatible Functional Facade (delegates to OOP gameEngine)
// ---------------------------------------------------------------------------
export const subscribeRoom = (pin: string, cb: (view: RoomView) => void): (() => void) =>
  gameEngine.subscribe(pin, cb);

export const createRoomFromExam = (exam: Exam, mode: GameMode, opts?: RoomCreateOptions): GameRoom =>
  gameEngine.buildRoomFromExam(exam, mode, opts);

export const createGameRoom = (
  examId: string,
  mode: GameMode,
  opts?: RoomCreateOptions
): Promise<GameRoom> => gameEngine.createRoom(examId, mode, opts);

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
  existingId?: string,
  studentStt?: number,
  teamId?: TeamId,
  existingSecret?: string,
  baseXp?: number,
  rpgClass?: RpgClassId,
  towerKind?: TowerKind
): Promise<{ player: GamePlayer; room: GameRoom }> =>
  gameEngine.joinRoom(pin, playerName, avatar, existingId, studentStt, teamId, existingSecret, baseXp, rpgClass, towerKind);

export const verifyPlayerSecretInRoom = (
  pin: string,
  playerId: string,
  secret?: string
): Promise<boolean> => gameEngine.verifyPlayerSecret(pin, playerId, secret);

export const submitPlayerAnswer = (
  pin: string,
  playerId: string,
  questionIndex: number,
  answer: unknown
) => gameEngine.submitAnswer(pin, playerId, questionIndex, answer);

export const openMysteryBoxInRoom = (
  pin: string,
  playerId: string,
  boxIndex: number,
  targetPlayerId?: string
) => gameEngine.openMysteryBox(pin, playerId, boxIndex, targetPlayerId);

export const activateRushPowerUpInRoom = (
  pin: string,
  playerId: string
) => gameEngine.usePowerUp(pin, playerId);

export const harvestFarmCropInRoom = (
  pin: string,
  playerId: string
) => gameEngine.harvestCrop(pin, playerId);

export const buyFarmScarecrowInRoom = (
  pin: string,
  playerId: string
) => gameEngine.buyScarecrow(pin, playerId);

export const reelGoldMineInRoom = (
  pin: string,
  playerId: string,
  slotIndex: number
) => gameEngine.reelGoldMine(pin, playerId, slotIndex);

export const sendCheerInRoom = (
  pin: string,
  playerId: string,
  emojiId: CheerEmojiId
) => gameEngine.sendCheer(pin, playerId, emojiId);

export const updateRoomControl = (
  pin: string,
  action: RoomControlCommand,
  payload?: { seconds?: number; reviveCount?: number; playerId?: string }
): Promise<GameRoom> => gameEngine.controlRoom(pin, action, payload);
