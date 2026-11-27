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

test("game-v2: Time Rush grants a random Power-up on correct answer and activates it cleanly", async () => {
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

  await engine.submitAnswer(room.pin, p1.player.id, 0, "A");
  const afterAns = await engine.getRoom(room.pin);
  assert.ok(afterAns);
  const me = afterAns.players[p1.player.id];
  assert.ok(me.powerUp, "Should receive a random power-up after a correct answer in rush mode");

  const act = await engine.usePowerUp(room.pin, p1.player.id);
  assert.ok(act.banner.length > 0);
  assert.equal(act.room.players[p1.player.id].powerUp, undefined);
  assert.ok(p2.player.id);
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

test("game-v2: Arcade PIN room generates playable THPT Math questions directly from arcadeGameId", async () => {
  const adapter = new MemoryRoomAdapter();
  const engine = new GameRoomEngine(() => adapter);
  const room = await engine.createRoom("arcade:doan-do-thi", "race", {
    controlMode: "mobile_pin",
    pacingMode: "rush",
    arcadeGameId: "doan-do-thi",
    arcadeQuestionCount: 10,
  });

  assert.equal(room.totalQuestions, 10);
  assert.ok(room.examTitle.includes("Đoán Đồ Thị"));
  assert.equal(room.questions[0].type, "multiple_choice");
});
