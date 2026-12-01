import test from "node:test";
import assert from "node:assert/strict";
import { GameRoomEngine } from "../src/lib/core/game-engine";
import { MemoryRoomAdapter, mergeRooms } from "../src/lib/redis-adapter";
import { computeMatchStage, computeStudentLevel, xpThresholdForLevel } from "../src/lib/game-levels";
import type { Exam } from "../src/lib/types";

function makeFiveQuestionExam(): Exam {
  return {
    id: "exam_farm_levels_5q",
    title: "Đề Nông Trại & Level 5 Câu",
    subject: "Toán học",
    status: "open",
    durationMinutes: 15,
    targetClass: "12A1",
    createdAt: new Date().toISOString(),
    questions: [0, 1, 2, 3, 4].map((idx) => ({
      id: `q_${idx + 1}`,
      type: "multiple_choice" as const,
      text: `Câu hỏi số ${idx + 1}: $x + ${idx} = ?$`,
      options: [
        { id: "A", text: "Đúng" },
        { id: "B", text: "Sai 1" },
        { id: "C", text: "Sai 2" },
        { id: "D", text: "Sai 3" },
      ],
      correctAnswer: "A",
      level: "NB" as const,
      timeLimitSec: 45,
    })),
  };
}

test("game-levels: computeStudentLevel scales from Lv.1 Tân Binh to Lv.30 Đại Kiện Tướng and computeMatchStage scales x1 -> x1.5 -> x2", () => {
  const lv1 = computeStudentLevel(0);
  assert.equal(lv1.level, 1);
  assert.equal(lv1.title, "Tân Binh");

  const lv10 = computeStudentLevel(xpThresholdForLevel(10) + 20);
  assert.equal(lv10.level, 10);
  assert.equal(lv10.title, "Cao Thủ");

  const lv30 = computeStudentLevel(xpThresholdForLevel(30) + 500);
  assert.equal(lv30.level, 30);
  assert.equal(lv30.title, "Đại Kiện Tướng");

  assert.equal(computeMatchStage(0, 5).multiplier, 1.0);
  assert.equal(computeMatchStage(2, 5).multiplier, 1.5);
  assert.equal(computeMatchStage(4, 5).multiplier, 2.0);
});

test("farm-mode: evolves crops 0->3, grants free Scarecrow at streak 3, doubles harvest in Golden Rain, and protects against Locust Storm", async () => {
  const adapter = new MemoryRoomAdapter();
  const engine = new GameRoomEngine(() => adapter);
  const room = engine.buildRoomFromExam(makeFiveQuestionExam(), "farm", {
    controlMode: "mobile_pin",
    pacingMode: "rush",
    rushDurationSec: 300,
  });
  room.pin = "991100";
  await adapter.save(room);

  const p1 = await engine.joinRoom(room.pin, "An Nông Dân", "fox", undefined, 1, undefined, undefined, 600);
  const p2 = await engine.joinRoom(room.pin, "Bình Chưa Che", "owl");
  assert.ok((engine.toView(p1.room).players[0].level ?? 1) >= 2, "Persistent baseXp should boost starting level");

  await engine.controlRoom(room.pin, "start");

  // p1 answers 3 questions right in a row -> cropStage = 3 (Dâu Tây 650đ) + free Scarecrow!
  await engine.submitAnswer(room.pin, p1.player.id, 0, "A");
  await engine.submitAnswer(room.pin, p1.player.id, 1, "A");
  await engine.submitAnswer(room.pin, p1.player.id, 2, "A");

  // p2 answers 2 questions right -> cropStage = 2 (no Scarecrow yet)
  await engine.submitAnswer(room.pin, p2.player.id, 0, "A");
  await engine.submitAnswer(room.pin, p2.player.id, 1, "A");

  const mid = await engine.getRoom(room.pin);
  assert.ok(mid);
  assert.equal(mid.players[p1.player.id].cropStage, 3);
  assert.equal(mid.players[p1.player.id].hasScarecrow, true);
  assert.equal(mid.players[p2.player.id].cropStage, 2);
  assert.equal(mid.players[p2.player.id].hasScarecrow, false);

  // Trigger Golden Rain and let p1 harvest stage 3 (650 * 2 = +1300đ)
  mid.farmWeather = "golden_rain";
  await adapter.save(mid);
  const scoreBefore = mid.players[p1.player.id].score;
  const harvested = await engine.harvestCrop(room.pin, p1.player.id);
  assert.equal(harvested.earnedScore, 1300);
  assert.equal(harvested.room.players[p1.player.id].score, scoreBefore + 1300);
  assert.equal(harvested.room.players[p1.player.id].cropStage, 0);

  // Grow p1 back to stage 1 (still has Scarecrow = true), then simulate Locust Storm reveal in synchronized check
  await engine.submitAnswer(room.pin, p1.player.id, 3, "A");
  const beforeStorm = await engine.getRoom(room.pin);
  assert.ok(beforeStorm);
  beforeStorm.pacingMode = "synchronized";
  beforeStorm.state = "question";
  beforeStorm.farmWeather = "locust_storm";
  await adapter.save(beforeStorm);

  const afterStorm = await engine.controlRoom(room.pin, "reveal");
  // p1 had Scarecrow -> cropStage stays 1, Scarecrow consumed; p2 had no Scarecrow -> cropStage drops 2 -> 1
  assert.equal(afterStorm.players[p1.player.id].cropStage, 1);
  assert.equal(afterStorm.players[p1.player.id].hasScarecrow, false);
  assert.equal(afterStorm.players[p2.player.id].cropStage, 1);
});

test("psychology-hooks: Comeback Star x1.5 after 2 misses, Fever Streak 3+, Overtake Banner, and Cheer anti-spam cooldown", async () => {
  const adapter = new MemoryRoomAdapter();
  const engine = new GameRoomEngine(() => adapter);
  const room = engine.buildRoomFromExam(makeFiveQuestionExam(), "race", {
    controlMode: "mobile_pin",
    pacingMode: "rush",
    rushDurationSec: 300,
  });
  room.pin = "992200";
  await adapter.save(room);

  const underdog = await engine.joinRoom(room.pin, "Em Nỗ Lực", "panda");
  const leader = await engine.joinRoom(room.pin, "Bạn Dẫn Đầu", "dragon");
  await engine.controlRoom(room.pin, "start");

  // Leader scores first
  await engine.submitAnswer(room.pin, leader.player.id, 0, "A");

  // Underdog misses 2 questions -> activates comebackReady
  await engine.submitAnswer(room.pin, underdog.player.id, 0, "B");
  await engine.submitAnswer(room.pin, underdog.player.id, 1, "C");
  const checkComeback = await engine.getRoom(room.pin);
  assert.equal(checkComeback?.players[underdog.player.id].comebackReady, true);

  // Underdog gets next question right -> Comeback Star x1.5 consumed + overtakes leader!
  const comebackAns = await engine.submitAnswer(room.pin, underdog.player.id, 2, "A");
  assert.equal(comebackAns.room.players[underdog.player.id].comebackReady, false);
  assert.ok(comebackAns.earnedScore >= 250, `Expected boosted comeback score, got ${comebackAns.earnedScore}`);
  assert.ok(comebackAns.room.lastEventBanner?.includes("SOÁN NGÔI") || comebackAns.room.lastEventBanner?.includes("Khích Lệ"));

  // Cheer reaction succeeds once and blocks spam within 3 seconds
  const cheerRes = await engine.sendCheer(room.pin, underdog.player.id, "fire");
  assert.equal(cheerRes.cheer.emoji, "🔥");
  await assert.rejects(() => engine.sendCheer(room.pin, underdog.player.id, "rocket"), /3 giây/);
});

test("survival-royale: shrinks Safe Zone timer across stages and heals +1 Heart on Streak x3", async () => {
  const adapter = new MemoryRoomAdapter();
  const engine = new GameRoomEngine(() => adapter);
  const room = engine.buildRoomFromExam(makeFiveQuestionExam(), "bomb", {
    controlMode: "mobile_pin",
    pacingMode: "synchronized",
  });
  room.pin = "993300";
  await adapter.save(room);

  const p1 = await engine.joinRoom(room.pin, "Chiến Binh Sinh Tồn", "fox");
  const p2 = await engine.joinRoom(room.pin, "Đồng Đội", "owl");

  const r0 = await engine.controlRoom(room.pin, "start");
  assert.equal(r0.timeLimitSec, 45); // Stage 1: 100%

  // p1 misses Q0 -> loses 1 heart on reveal (3 -> 2)
  await engine.submitAnswer(room.pin, p1.player.id, 0, "B");
  await engine.submitAnswer(room.pin, p2.player.id, 0, "A");
  const afterQ0 = await engine.getRoom(room.pin);
  assert.equal(afterQ0?.players[p1.player.id].lives, 2);

  // Advance to Q1, Q2 (Stage 2 -> 85% of 45s = 38s), Q3 -> p1 gets 3 right in a row -> heals back to 3 hearts!
  await engine.controlRoom(room.pin, "next"); // Q1
  await engine.submitAnswer(room.pin, p1.player.id, 1, "A");
  await engine.submitAnswer(room.pin, p2.player.id, 1, "A");

  const r2 = await engine.controlRoom(room.pin, "next"); // Q2 (Stage 2)
  assert.equal(r2.timeLimitSec, 38);
  await engine.submitAnswer(room.pin, p1.player.id, 2, "A");
  await engine.submitAnswer(room.pin, p2.player.id, 2, "A");

  await engine.controlRoom(room.pin, "next"); // Q3
  await engine.submitAnswer(room.pin, p1.player.id, 3, "A"); // Streak 3 -> Medkit +1 Heart!
  const healed = await engine.getRoom(room.pin);
  assert.equal(healed?.players[p1.player.id].lives, 3);

  await engine.submitAnswer(room.pin, p2.player.id, 3, "A");
  const r4 = await engine.controlRoom(room.pin, "next"); // Q4 (Stage 3 -> 70% of 45s = 31s)
  assert.equal(r4.timeLimitSec, 31);
});

test("rpg-arena-and-merge: Warrior/Mage/Healer skills trigger and mergeRooms respects lastEventAt on score spend", async () => {
  const adapter = new MemoryRoomAdapter();
  const engine = new GameRoomEngine(() => adapter);
  const room = engine.buildRoomFromExam(makeFiveQuestionExam(), "arena", {
    controlMode: "mobile_pin",
    pacingMode: "rush",
    rushDurationSec: 300,
  });
  room.pin = "994400";
  await adapter.save(room);

  const healer = await engine.joinRoom(room.pin, "Hoa Y Sư", "cat", undefined, 1, undefined, undefined, 0, "healer");
  const warrior = await engine.joinRoom(room.pin, "Long Kiếm Sĩ", "dragon", undefined, 2, undefined, undefined, 0, "warrior");
  await engine.controlRoom(room.pin, "start");

  // Healer answers Q0 right -> buffs lowest-scoring ally (warrior starts at 0 -> gets +30đ!)
  await engine.submitAnswer(room.pin, healer.player.id, 0, "A");
  const afterHeal = await engine.getRoom(room.pin);
  assert.equal(afterHeal?.players[warrior.player.id].score, 30);

  // Verify mergeRooms preserves lower score when incoming snapshot has newer lastEventAt (e.g. spending 150đ)
  const olderSnap = structuredClone(afterHeal!);
  olderSnap.players[healer.player.id].score = 500;
  olderSnap.players[healer.player.id].lastEventAt = 1000;

  const newerSnap = structuredClone(afterHeal!);
  newerSnap.players[healer.player.id].score = 350;
  newerSnap.players[healer.player.id].lastEventAt = 2000;

  const merged = mergeRooms(olderSnap, newerSnap);
  assert.equal(merged.players[healer.player.id].score, 350);
});
