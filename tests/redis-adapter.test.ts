import test from "node:test";
import assert from "node:assert/strict";
import {
  MemoryRoomAdapter,
  UpstashRoomAdapter,
  SupabaseRoomAdapter,
  mergeRooms,
  getGameRoomAdapter,
} from "../src/lib/redis-adapter";
import { GameRoom, viewRoom } from "../src/lib/game-store";

function makeDummyRoom(pin: string): GameRoom {
  return {
    pin,
    examId: "exam-test",
    examTitle: "Đề kiểm tra thử",
    mode: "arena",
    state: "lobby",
    currentQuestionIndex: 0,
    totalQuestions: 5,
    bossHp: 1000,
    maxBossHp: 1000,
    timeLimitSec: 30,
    questionStartedAt: 0,
    players: {},
    questions: [],
    createdAt: Date.now(),
  };
}

test("redis-adapter: MemoryRoomAdapter save, get, delete, pub/sub", async () => {
  const adapter = new MemoryRoomAdapter();
  const room = makeDummyRoom("999111");

  await adapter.save(room);
  const fetched = await adapter.get("999111");
  assert.equal(fetched?.pin, "999111");
  assert.equal(fetched?.examTitle, "Đề kiểm tra thử");

  let receivedPin = "";
  const unsub = adapter.subscribe("999111", (v) => {
    receivedPin = v.pin;
  });

  await adapter.publish("999111", viewRoom(room));
  assert.equal(receivedPin, "999111");

  unsub();
  await adapter.delete("999111");
  const afterDel = await adapter.get("999111");
  assert.equal(afterDel, undefined);
});

test("redis-adapter: UpstashRoomAdapter fallbacks gracefully without network", async () => {
  const badAdapter = new UpstashRoomAdapter("https://dummy.upstash.io", "bad-token");
  const room = makeDummyRoom("888222");

  // Should gracefully handle failure without crashing
  await badAdapter.save(room);
  const fetched = await badAdapter.get("888222");
  // Since network call fails, it falls back to memory store
  assert.equal(fetched?.pin, "888222");
});

test("redis-adapter: getGameRoomAdapter returns an active instance", () => {
  const instance = getGameRoomAdapter();
  assert.ok(instance);
  assert.ok(
    instance.name === "memory" ||
      instance.name === "redis-rest" ||
      instance.name === "redis-tcp" ||
      instance.name === "supabase"
  );
});

test("redis-adapter: mergeRooms preserves concurrent players and answers across serverless Lambdas", async () => {
  const lambdaA = makeDummyRoom("376628");
  lambdaA.state = "question";
  lambdaA.currentQuestionIndex = 0;
  lambdaA.maxBossHp = 1000;
  lambdaA.bossHp = 800;
  lambdaA.players["p1"] = {
    id: "p1",
    name: "HS 1",
    score: 200,
    streak: 1,
    lives: 3,
    crops: 0,
    correctCount: 1,
    lastAnswer: { questionIndex: 0, answer: "A", isCorrect: true, earnedScore: 200 },
  };

  // Lambda B had a stale snapshot of p1 (unanswered) when p2 submitted their answer
  const lambdaB = makeDummyRoom("376628");
  lambdaB.state = "question";
  lambdaB.currentQuestionIndex = 0;
  lambdaB.maxBossHp = 1000;
  lambdaB.bossHp = 820;
  lambdaB.players["p1"] = {
    id: "p1",
    name: "HS 1",
    score: 0,
    streak: 0,
    lives: 3,
    crops: 0,
    correctCount: 0,
  };
  lambdaB.players["p2"] = {
    id: "p2",
    name: "HS 2",
    score: 180,
    streak: 1,
    lives: 3,
    crops: 0,
    correctCount: 1,
    lastAnswer: { questionIndex: 0, answer: "A", isCorrect: true, earnedScore: 180 },
  };

  const merged = mergeRooms(lambdaA, lambdaB);
  assert.equal(Object.keys(merged.players).length, 2);
  assert.equal(merged.players["p1"].score, 200, "p1 answer from Lambda A must not be overwritten by stale Lambda B");
  assert.equal(merged.players["p1"].lastAnswer?.answer, "A");
  assert.equal(merged.players["p2"].score, 180, "p2 answer from Lambda B must be merged in");
  assert.equal(merged.bossHp, 620, "Boss HP must reflect combined damage (1000 - 200 - 180 = 620)");

  const supaAdapter = new SupabaseRoomAdapter();
  await supaAdapter.save(merged);
  const fetched = await supaAdapter.get("376628");
  assert.equal(fetched?.pin, "376628");
  assert.equal(Object.keys(fetched?.players || {}).length, 2);
});
