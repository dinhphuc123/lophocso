import test from "node:test";
import assert from "node:assert/strict";
import { GameRoomEngine } from "../src/lib/core/game-engine";
import { MemoryRoomAdapter } from "../src/lib/redis-adapter";
import type { Exam } from "../src/lib/types";

const SAMPLE_EXAM: Exam = {
  id: "exam_game_v2_test",
  title: "Đề Toán 12 Game V2",
  subject: "Toán học",
  status: "open",
  durationMinutes: 15,
  targetClass: "12A1",
  createdAt: new Date().toISOString(),
  questions: [
    {
      id: "q1",
      type: "multiple_choice",
      text: "Đạo hàm của $x^2$ là:",
      options: [
        { id: "A", text: "$2x$" },
        { id: "B", text: "$x$" },
        { id: "C", text: "$x^2$" },
        { id: "D", text: "$2$" },
      ],
      correctAnswer: "A",
      explanation: "$(x^2)' = 2x$",
      level: "NB",
      timeLimitSec: 30,
    },
    {
      id: "q2",
      type: "multiple_choice",
      text: "Tích phân $\\int_0^1 2x dx$ bằng:",
      options: [
        { id: "A", text: "$1$" },
        { id: "B", text: "$2$" },
        { id: "C", text: "$0$" },
        { id: "D", text: "$4$" },
      ],
      correctAnswer: "A",
      explanation: "$[x^2]_0^1 = 1$",
      level: "TH",
      timeLimitSec: 45,
    },
  ],
};

test("game-v2: 4-Team Mobile mode lets students self-select teams and aggregates Total Team Score", async () => {
  const adapter = new MemoryRoomAdapter();
  const engine = new GameRoomEngine(() => adapter);
  const room = engine.buildRoomFromExam(SAMPLE_EXAM, "race", {
    controlMode: "mobile_pin",
    pacingMode: "synchronized",
    teamMode: true,
  });
  room.pin = "888111";
  await adapter.save(room);

  const p1 = await engine.joinRoom(room.pin, "An", "fox", undefined, 1, "team_1");
  const p2 = await engine.joinRoom(room.pin, "Bình", "owl", undefined, 2, "team_1");
  const p3 = await engine.joinRoom(room.pin, "Chi", "cat", undefined, 3, "team_2");

  await engine.controlRoom(room.pin, "start");
  await engine.submitAnswer(room.pin, p1.player.id, 0, "A");
  await engine.submitAnswer(room.pin, p2.player.id, 0, "A");
  await engine.submitAnswer(room.pin, p3.player.id, 0, "B"); // wrong

  const updated = await engine.getRoom(room.pin);
  assert.ok(updated);
  const view = engine.toView(updated);
  assert.equal(view.teamMode, true);
  assert.ok(view.teamScores && view.teamScores.length === 4);

  const team1 = view.teamScores.find((t) => t.id === "team_1");
  const team2 = view.teamScores.find((t) => t.id === "team_2");
  assert.ok(team1 && team1.memberCount === 2 && team1.score > 0);
  assert.ok(team2 && team2.memberCount === 1 && team2.score === 0);
  assert.equal(view.teamScores[0].id, "team_1");
});

test("game-v2: Time Rush grants a random Power-up on streak >= 2 and enforces freeze immunity", async () => {
  const adapter = new MemoryRoomAdapter();
  const engine = new GameRoomEngine(() => adapter);
  const room = engine.buildRoomFromExam(SAMPLE_EXAM, "race", {
    controlMode: "mobile_pin",
    pacingMode: "rush",
    rushDurationSec: 180,
  });
  room.pin = "888222";
  await adapter.save(room);

  const p1 = await engine.joinRoom(room.pin, "An", "fox");
  const p2 = await engine.joinRoom(room.pin, "Bình", "owl");
  await engine.controlRoom(room.pin, "start");

  // 1st correct answer (streak = 1): no power-up yet (balanced anti-spam)
  await engine.submitAnswer(room.pin, p1.player.id, 0, "A");
  const afterFirst = await engine.getRoom(room.pin);
  assert.ok(afterFirst);
  assert.equal(afterFirst.players[p1.player.id].powerUp, undefined);

  // 2nd consecutive correct answer (streak = 2): grants power-up
  await engine.submitAnswer(room.pin, p1.player.id, 1, "A");
  const afterSecond = await engine.getRoom(room.pin);
  assert.ok(afterSecond);
  const me = afterSecond.players[p1.player.id];
  assert.ok(me.powerUp, "Should receive a random power-up on streak >= 2 in rush mode");

  const act = await engine.usePowerUp(room.pin, p1.player.id);
  assert.ok(act.banner.length > 0);
  assert.equal(act.room.players[p1.player.id].powerUp, undefined);

  // Verify freeze immunity: manually grant freeze twice to p1 targeting p2
  const current = await engine.getRoom(room.pin);
  assert.ok(current);
  current.players[p1.player.id].powerUp = "freeze";
  current.players[p2.player.id].hasShield = false;
  current.players[p2.player.id].frozenUntil = undefined;
  current.players[p2.player.id].freezeImmuneUntil = undefined;
  await adapter.save(current);

  const f1 = await engine.usePowerUp(room.pin, p1.player.id);
  assert.ok((f1.room.players[p2.player.id].frozenUntil ?? 0) > Date.now());
  assert.ok((f1.room.players[p2.player.id].freezeImmuneUntil ?? 0) > Date.now() + 8000);

  // Second freeze while p2 is immune must fallback to +80đ instead of permafrosting
  f1.room.players[p1.player.id].powerUp = "freeze";
  await adapter.save(f1.room);
  const f2 = await engine.usePowerUp(room.pin, p1.player.id);
  assert.ok(f2.banner.includes("miễn nhiễm"));
});

test("game-v2: Ended room reports hardestQuestions (Top 3 most-missed with explanation)", async () => {
  const adapter = new MemoryRoomAdapter();
  const engine = new GameRoomEngine(() => adapter);
  const room = engine.buildRoomFromExam(SAMPLE_EXAM, "bomb", {
    controlMode: "mobile_pin",
    pacingMode: "synchronized",
  });
  room.pin = "888333";
  await adapter.save(room);

  const p1 = await engine.joinRoom(room.pin, "An", "fox");
  const p2 = await engine.joinRoom(room.pin, "Bình", "owl");
  await engine.controlRoom(room.pin, "start");

  // Both miss Q0
  await engine.submitAnswer(room.pin, p1.player.id, 0, "B");
  await engine.submitAnswer(room.pin, p2.player.id, 0, "C");
  await engine.controlRoom(room.pin, "end");

  const ended = await engine.getRoom(room.pin);
  assert.ok(ended);
  const view = engine.toView(ended);
  assert.ok(view.hardestQuestions && view.hardestQuestions.length === 1);
  assert.equal(view.hardestQuestions[0].questionIndex, 0);
  assert.equal(view.hardestQuestions[0].wrongRate, 100);
  assert.equal(view.hardestQuestions[0].correctAnswer, "A");
  assert.equal(view.hardestQuestions[0].explanation, "$(x^2)' = 2x$");
});

test("game-v2: playerSecret prevents F12 playerId hijacking, never leaks in RoomView, and enforces Lobby Kick/Lock", async () => {
  const adapter = new MemoryRoomAdapter();
  const engine = new GameRoomEngine(() => adapter);
  const room = engine.buildRoomFromExam(SAMPLE_EXAM, "race", {
    controlMode: "mobile_pin",
    pacingMode: "synchronized",
  });
  room.pin = "888444";
  await adapter.save(room);

  const victim = await engine.joinRoom(room.pin, "Top 1 Chăm Học", "fox");
  assert.ok(victim.player.secret && victim.player.secret.length >= 20);

  // Public RoomView must NEVER expose player.secret
  const publicView = engine.toView(victim.room);
  assert.equal("secret" in publicView.players[0], false);

  // Secret verification passes for legitimate owner and fails for F12 attacker
  assert.equal(await engine.verifyPlayerSecret(room.pin, victim.player.id, victim.player.secret), true);
  assert.equal(await engine.verifyPlayerSecret(room.pin, victim.player.id, "forged-secret"), false);
  assert.equal(await engine.verifyPlayerSecret(room.pin, victim.player.id, undefined), false);

  // Attacker trying to join using victim.player.id without victim's secret gets a SEPARATE playerId, leaving victim untouched
  const attacker = await engine.joinRoom(room.pin, "Troll Rename", "wolf", victim.player.id, undefined, undefined, "wrong");
  assert.notEqual(attacker.player.id, victim.player.id);
  const checkAfter = await engine.getRoom(room.pin);
  assert.equal(checkAfter?.players[victim.player.id].name, "Top 1 Chăm Học");

  // Teacher kicks the troll player
  const afterKick = await engine.controlRoom(room.pin, "kick_player", { playerId: attacker.player.id });
  assert.equal(Boolean(afterKick.players[attacker.player.id]), false);
  assert.equal(Object.keys(afterKick.players).length, 1);

  // Teacher locks the room: new strangers are blocked, but legitimate victim can still reconnect on F5
  const locked = await engine.controlRoom(room.pin, "toggle_lock");
  assert.equal(engine.toView(locked).isLocked, true);
  await assert.rejects(() => engine.joinRoom(room.pin, "Late Stranger", "cat"), /khóa/);

  const reconnected = await engine.joinRoom(
    room.pin,
    "Top 1 Chăm Học",
    "fox",
    victim.player.id,
    undefined,
    undefined,
    victim.player.secret
  );
  assert.equal(reconnected.player.id, victim.player.id);
});

test("game-v2: Ended room computes whole-class Kahoot/Quizizz bonusAwards (Sharpshooter, Combo King, Iron Will)", async () => {
  const adapter = new MemoryRoomAdapter();
  const engine = new GameRoomEngine(() => adapter);
  const room = engine.buildRoomFromExam(SAMPLE_EXAM, "race", {
    controlMode: "mobile_pin",
    pacingMode: "rush",
    rushDurationSec: 180,
  });
  room.pin = "888555";
  await adapter.save(room);

  const p1 = await engine.joinRoom(room.pin, "An Xạ Thủ", "fox");
  const p2 = await engine.joinRoom(room.pin, "Bình Bền Bỉ", "owl");
  await engine.controlRoom(room.pin, "start");

  // p1 gets 2/2 correct (100% accuracy, streak 2)
  await engine.submitAnswer(room.pin, p1.player.id, 0, "A");
  await engine.submitAnswer(room.pin, p1.player.id, 1, "A");
  // p2 answers 2 questions (1 right, 1 wrong)
  await engine.submitAnswer(room.pin, p2.player.id, 0, "A");
  await engine.submitAnswer(room.pin, p2.player.id, 1, "B");

  const ended = await engine.controlRoom(room.pin, "end");
  const view = engine.toView(ended);
  assert.ok(view.bonusAwards && view.bonusAwards.length >= 2);
  assert.ok(view.bonusAwards.some((a) => a.id === "sharpshooter" && a.playerName === "An Xạ Thủ"));
  assert.ok(view.bonusAwards.some((a) => a.id === "combo_king" && a.playerName === "An Xạ Thủ"));
  assert.ok(view.bonusAwards.some((a) => a.id === "iron_will" && a.playerName === "Bình Bền Bỉ"));
});
