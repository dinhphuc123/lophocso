import test from "node:test";
import assert from "node:assert/strict";
import { GameRoomEngine } from "../src/lib/core/game-engine";
import { MemoryRoomAdapter } from "../src/lib/redis-adapter";
import { recommendStageForExam } from "../src/lib/game-catalog";
import {
  computeClassMasterySummary,
  computePlayerMastery,
  sortPlayersByRanking,
} from "../src/lib/game-levels";
import type { Exam } from "../src/lib/types";

const EXAM_3Q: Exam = {
  id: "exam_opengame_modes",
  title: "Đề Thủ Thành & Đào Vàng",
  subject: "Toán học",
  status: "open",
  durationMinutes: 15,
  targetClass: "12A1",
  createdAt: new Date().toISOString(),
  questions: [0, 1, 2].map((i) => ({
    id: `q${i + 1}`,
    type: "multiple_choice" as const,
    text: `Câu ${i + 1}: $2x = ${2 * (i + 1)}$`,
    options: [
      { id: "A", text: `${i + 1}` },
      { id: "B", text: "0" },
      { id: "C", text: "-1" },
      { id: "D", text: "99" },
    ],
    correctAnswer: "A",
    level: "NB" as const,
    timeLimitSec: 40,
  })),
};

test("tower_defense: merges player towers Lv.1->Lv.2 and Ice Tower reduces leaked wave damage to Fortress", async () => {
  const adapter = new MemoryRoomAdapter();
  const engine = new GameRoomEngine(() => adapter);
  const room = engine.buildRoomFromExam(EXAM_3Q, "tower_defense", {
    controlMode: "mobile_pin",
    pacingMode: "synchronized",
  });
  room.pin = "661100";
  await adapter.save(room);

  const icePlayer = await engine.joinRoom(
    room.pin,
    "Băng Thủ",
    "fox",
    undefined,
    1,
    undefined,
    undefined,
    0,
    undefined,
    "ice"
  );
  const firePlayer = await engine.joinRoom(
    room.pin,
    "Hỏa Thủ",
    "dragon",
    undefined,
    2,
    undefined,
    undefined,
    0,
    undefined,
    "fire"
  );

  const started = await engine.controlRoom(room.pin, "start");
  assert.equal(started.fortressHp, 1000);
  assert.equal(started.waveNumber, 1);

  // Q0: icePlayer answers right (towerTier -> 1), firePlayer misses (1/2 leaked = 130 raw dmg, reduced 25% by 1 Ice Tower -> 98 dmg)
  await engine.submitAnswer(room.pin, icePlayer.player.id, 0, "A");
  await engine.submitAnswer(room.pin, firePlayer.player.id, 0, "B");

  const afterWave1 = await engine.getRoom(room.pin);
  assert.ok(afterWave1);
  assert.equal(afterWave1.players[icePlayer.player.id].towerTier, 1);
  assert.equal(afterWave1.fortressHp, 1000 - Math.round(130 * 0.75));
  assert.equal(afterWave1.waveNumber, 2);

  // Q1: both answer right -> 0 leaked damage, icePlayer merges to Lv.2!
  await engine.controlRoom(room.pin, "next");
  await engine.submitAnswer(room.pin, icePlayer.player.id, 1, "A");
  await engine.submitAnswer(room.pin, firePlayer.player.id, 1, "A");

  const afterWave2 = await engine.getRoom(room.pin);
  assert.equal(afterWave2?.players[icePlayer.player.id].towerTier, 2);
  assert.equal(afterWave2?.fortressHp, afterWave1.fortressHp);
});

test("gold_miner: correct answer grants pendingHooks, reelGoldMine awards Diamond +500 and blocks unhooked reels", async () => {
  const adapter = new MemoryRoomAdapter();
  const engine = new GameRoomEngine(() => adapter);
  const room = engine.buildRoomFromExam(EXAM_3Q, "gold_miner", {
    controlMode: "mobile_pin",
    pacingMode: "rush",
    rushDurationSec: 300,
  });
  room.pin = "662200";
  await adapter.save(room);

  const miner = await engine.joinRoom(room.pin, "Thợ Mỏ Vàng", "panda");
  await engine.controlRoom(room.pin, "start");

  // Cannot reel before earning a hook
  await assert.rejects(() => engine.reelGoldMine(room.pin, miner.player.id, 2), /trả lời đúng/);

  // Answer Q0 right -> earns 1 hook
  await engine.submitAnswer(room.pin, miner.player.id, 0, "A");
  const afterAns = await engine.getRoom(room.pin);
  assert.equal(afterAns?.players[miner.player.id].pendingHooks, 1);
  const scoreBeforeReel = afterAns!.players[miner.player.id].score;

  // Reel slot 2 (Center Diamond -> +500đ)
  const reel = await engine.reelGoldMine(room.pin, miner.player.id, 2);
  assert.equal(reel.earnedScore, 500);
  assert.equal(reel.room.players[miner.player.id].pendingHooks, 0);
  assert.equal(reel.room.players[miner.player.id].minedCount, 1);
  assert.equal(reel.room.players[miner.player.id].score, scoreBeforeReel + 500);
});

test("thpt-pedagogy: Fair-Play disables stealing/bombs, VD/VDC timers never shrink in Survival, and Advisor detects hard exams", async () => {
  const hardExam: Exam = {
    ...EXAM_3Q,
    id: "exam_hard_vdc",
    questions: [
      { ...EXAM_3Q.questions[0], id: "h1", level: "NB", timeLimitSec: 40 },
      { ...EXAM_3Q.questions[1], id: "h2", level: "VD", timeLimitSec: 60 },
      { ...EXAM_3Q.questions[2], id: "h3", level: "VDC", timeLimitSec: 60 },
    ],
  };

  const rec = recommendStageForExam(hardExam.questions);
  assert.equal(rec.recommendedMode, "arena");
  assert.equal(rec.recommendedPacing, "untimed");
  assert.equal(rec.recommendedFairPlay, true);

  const adapter = new MemoryRoomAdapter();
  const engine = new GameRoomEngine(() => adapter);
  const survRoom = engine.buildRoomFromExam(hardExam, "bomb", {
    controlMode: "mobile_pin",
    pacingMode: "synchronized",
    fairPlay: true,
  });
  survRoom.pin = "663300";
  await adapter.save(survRoom);

  const p1 = await engine.joinRoom(survRoom.pin, "Học Sinh Giỏi", "fox");
  const p2 = await engine.joinRoom(survRoom.pin, "Học Sinh Khá", "owl");
  await engine.controlRoom(survRoom.pin, "start");

  await engine.submitAnswer(survRoom.pin, p1.player.id, 0, "A");
  await engine.submitAnswer(survRoom.pin, p2.player.id, 0, "A");
  const q1Room = await engine.controlRoom(survRoom.pin, "next");
  // Q1 is VD -> guaranteed >= 90s even in Stage 2 Survival!
  assert.ok(q1Room.timeLimitSec >= 90, `VD timer should be >= 90s, got ${q1Room.timeLimitSec}`);

  await engine.submitAnswer(survRoom.pin, p1.player.id, 1, "A");
  await engine.submitAnswer(survRoom.pin, p2.player.id, 1, "A");
  const q2Room = await engine.controlRoom(survRoom.pin, "next");
  // Q2 is VDC -> guaranteed >= 120s even in Stage 3 Survival!
  assert.ok(q2Room.timeLimitSec >= 120, `VDC timer should be >= 120s, got ${q2Room.timeLimitSec}`);

  // Verify Fair-Play blocks steal_15 from deducting leader's score
  const cur = await engine.getRoom(survRoom.pin);
  assert.ok(cur);
  cur.players[p1.player.id].score = 1000;
  cur.players[p2.player.id].powerUp = "steal_15";
  const prevP2Score = cur.players[p2.player.id].score;
  await adapter.save(cur);

  const afterPower = await engine.usePowerUp(survRoom.pin, p2.player.id);
  assert.equal(afterPower.room.players[p1.player.id].score, 1000, "Leader must NOT lose points in Fair-Play mode");
  assert.equal(afterPower.room.players[p2.player.id].score, prevP2Score + 150);
});

test("post-game-ranking: computes 10-point mastery grades, class bands, and dual ranking sort", () => {
  const sample = [
    { id: "lucky", score: 2400, correctCount: 6, answeredCount: 10 },   // 6.0 -> Đạt, high game score
    { id: "scholar", score: 1500, correctCount: 9, answeredCount: 10 }, // 9.0 -> Giỏi, higher mastery
    { id: "mid", score: 900, correctCount: 7, answeredCount: 10 },      // 7.0 -> Khá
    { id: "low", score: 300, correctCount: 4, answeredCount: 10 },      // 4.0 -> Cần cố gắng
  ];

  assert.equal(computePlayerMastery(9, 10, 10).grade, "Giỏi");
  assert.equal(computePlayerMastery(9, 10, 10).score10, 9.0);

  const byGame = sortPlayersByRanking(sample, "game_score", 10);
  assert.equal(byGame[0].id, "lucky");

  const byMastery = sortPlayersByRanking(sample, "mastery_10", 10);
  assert.equal(byMastery[0].id, "scholar");

  const summary = computeClassMasterySummary(sample, 10);
  assert.equal(summary.gioi, 1);
  assert.equal(summary.kha, 1);
  assert.equal(summary.dat, 1);
  assert.equal(summary.chuaDat, 1);
  assert.equal(summary.avgScore10, 6.5);
});
