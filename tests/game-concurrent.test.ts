/**
 * Concurrency test – verifies that 35 students can submit answers
 * simultaneously without hitting "Phòng không tồn tại" or losing scores.
 *
 * The in-memory adapter serialises writes through the per-room mutex in
 * game-store.ts, so every player answer must be preserved.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  createRoomFromExam,
  joinGameRoom,
  submitPlayerAnswer,
  updateRoomControl,
  GameRoom,
} from "../src/lib/game-store";
import { Exam } from "../src/lib/types";

function makeExam(id: string): Exam {
  return {
    id,
    title: "Đề kiểm tra đồng thời",
    subject: "Toán",
    grade: 12,
    duration: 45,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    questions: [
      {
        id: "q1",
        type: "multiple_choice",
        content: "1 + 1 = ?",
        points: 1,
        correctAnswer: "A",
        options: [
          { id: "A", content: "2" },
          { id: "B", content: "3" },
          { id: "C", content: "4" },
          { id: "D", content: "5" },
        ],
      },
      {
        id: "q2",
        type: "multiple_choice",
        content: "2 + 2 = ?",
        points: 1,
        correctAnswer: "B",
        options: [
          { id: "A", content: "3" },
          { id: "B", content: "4" },
          { id: "C", content: "5" },
          { id: "D", content: "6" },
        ],
      },
    ],
  } as unknown as Exam;
}

/**
 * Directly seed the global MemoryRoomAdapter map (used by game-store) with a room.
 * MemoryRoomAdapter reads from globalThis.__gameRoomsMap; seeding it here makes
 * the room visible to adapter.get() without needing a real database.
 */
function seedRoom(room: GameRoom): void {
  const map: Map<string, GameRoom> = ((globalThis as any).__gameRoomsMap ??= new Map());
  map.set(room.pin, room);
  // Also reset per-room locks for a clean test
  ((globalThis as any).__roomLocks ??= new Map()).delete(room.pin);
}

test("game-concurrent: 35 students submitting simultaneously don't get room-not-found or lose scores", async () => {
  const exam = makeExam("exam-conc-35");
  const room: GameRoom = createRoomFromExam(exam, "arena");
  room.pin = "777035";
  seedRoom(room);

  const NUM_STUDENTS = 35;
  const playerIds: string[] = [];
  for (let i = 0; i < NUM_STUDENTS; i++) {
    const { player } = await joinGameRoom("777035", `Học sinh ${i + 1}`, "fox");
    playerIds.push(player.id);
  }

  await updateRoomControl("777035", "start");

  // All 35 students answer concurrently – correct answer is "A"
  const results = await Promise.allSettled(
    playerIds.map((id) => submitPlayerAnswer("777035", id, 0, "A"))
  );

  // No "phòng không tồn tại" errors allowed
  const roomNotFoundErrors = results
    .filter((r) => r.status === "rejected")
    .map((r) => (r as PromiseRejectedResult).reason?.message ?? "")
    .filter((e) => e.includes("không tồn tại"));

  assert.deepEqual(roomNotFoundErrors, [], `Room-not-found errors: ${JSON.stringify(roomNotFoundErrors)}`);

  // All 35 submissions should have succeeded (each player is unique, no duplicate answers)
  const successes = results.filter((r) => r.status === "fulfilled") as PromiseFulfilledResult<any>[];
  assert.equal(successes.length, NUM_STUDENTS, `Only ${successes.length}/${NUM_STUDENTS} submissions succeeded`);

  for (const s of successes) {
    assert.ok(s.value.isCorrect === true, "Correct answer must be marked isCorrect");
    assert.ok(s.value.earnedScore > 0, "Must earn points for a correct answer");
  }
});

test("game-concurrent: duplicate answer from same player is rejected gracefully", async () => {
  const exam = makeExam("exam-conc-dup");
  const room: GameRoom = createRoomFromExam(exam, "arena");
  room.pin = "777036";
  seedRoom(room);

  const { player } = await joinGameRoom("777036", "An", "cat");
  await updateRoomControl("777036", "start");

  // Send the same answer 5 times concurrently from the same player
  const results = await Promise.allSettled(
    Array.from({ length: 5 }, () => submitPlayerAnswer("777036", player.id, 0, "A"))
  );

  const fulfilled = results.filter((r) => r.status === "fulfilled");
  const rejected = results
    .filter((r) => r.status === "rejected")
    .map((r) => (r as PromiseRejectedResult).reason?.message ?? "");

  // Exactly one should succeed; the rest should be "already answered" or "closed"
  assert.equal(fulfilled.length, 1, `Expected 1 success, got ${fulfilled.length}`);
  assert.ok(
    rejected.every((e) => e.includes("đã trả lời") || e.includes("đóng")),
    `Unexpected rejection reasons: ${JSON.stringify(rejected)}`
  );
});

test("game-concurrent: 10 students joining simultaneously don't create duplicate IDs", async () => {
  const exam = makeExam("exam-conc-join");
  const room: GameRoom = createRoomFromExam(exam, "arena");
  room.pin = "777037";
  seedRoom(room);

  // 10 students join concurrently
  const results = await Promise.allSettled(
    Array.from({ length: 10 }, (_, i) => joinGameRoom("777037", `Học sinh ${i + 1}`, "fox"))
  );

  // All joins must succeed
  const errors = results.filter((r) => r.status === "rejected");
  assert.deepEqual(errors, [], `Join errors: ${JSON.stringify(errors.map((e) => (e as PromiseRejectedResult).reason?.message))}`);

  // 10 unique player IDs
  const fulfilled = results.filter((r) => r.status === "fulfilled") as PromiseFulfilledResult<any>[];
  const ids = new Set(fulfilled.map((r) => r.value.player.id));
  assert.equal(ids.size, 10, `Expected 10 unique player IDs, got ${ids.size}`);

  // All names unique (mutex prevents duplicate name suffix collisions)
  const names = fulfilled.map((r) => r.value.player.name);
  const uniqueNames = new Set(names);
  assert.equal(uniqueNames.size, 10, `Duplicate names detected: ${JSON.stringify(names)}`);
});
