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
  getGameRoom,
  viewRoom,
  GameRoom,
  GamePlayer,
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
  const g = globalThis as unknown as {
    __gameRoomsMap?: Map<string, GameRoom>;
    __roomLocks?: Map<string, Promise<void>>;
  };
  const map: Map<string, GameRoom> = (g.__gameRoomsMap ??= new Map());
  map.set(room.pin, room);
  (g.__roomLocks ??= new Map()).delete(room.pin);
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
  const successes = results.filter((r) => r.status === "fulfilled") as PromiseFulfilledResult<{
    isCorrect: boolean;
    earnedScore: number;
  }>[];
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
  const fulfilled = results.filter((r) => r.status === "fulfilled") as PromiseFulfilledResult<{
    player: GamePlayer;
  }>[];
  const ids = new Set(fulfilled.map((r) => r.value.player.id));
  assert.equal(ids.size, 10, `Expected 10 unique player IDs, got ${ids.size}`);

  // All names unique (mutex prevents duplicate name suffix collisions)
  const names = fulfilled.map((r) => r.value.player.name);
  const uniqueNames = new Set(names);
  assert.equal(uniqueNames.size, 10, `Duplicate names detected: ${JSON.stringify(names)}`);
});

test("game-concurrent: 35 students all selecting the EXACT SAME answer simultaneously without crashing and each answer is preserved", async () => {
  const exam = makeExam("exam-conc-same-answer");
  const room: GameRoom = createRoomFromExam(exam, "race");
  room.pin = "777038";
  seedRoom(room);

  const NUM_STUDENTS = 35;
  const playerIds: string[] = [];
  for (let i = 0; i < NUM_STUDENTS; i++) {
    const { player } = await joinGameRoom("777038", `Học sinh ${i + 1}`, "fox");
    playerIds.push(player.id);
  }

  // Question 0 starts (correctAnswer is "A")
  await updateRoomControl("777038", "start");

  // All 35 students submit "A" at the EXACT same millisecond
  const round1Results = await Promise.allSettled(
    playerIds.map((id) => submitPlayerAnswer("777038", id, 0, "A"))
  );

  // 1. Verify 0 errors, 0 crashes
  const rejections1 = round1Results.filter((r) => r.status === "rejected");
  assert.equal(rejections1.length, 0, `Expected 0 crashes/rejections, got ${rejections1.length}`);

  // 2. Reveal answer on host
  await updateRoomControl("777038", "reveal");

  // 3. Check room state and individual player answers
  const updatedRoom = await getGameRoom("777038");
  assert.ok(updatedRoom, "Room must exist");

  // Every single student's answer must be recorded individually as "A"
  for (const pid of playerIds) {
    const playerObj: GamePlayer | undefined = updatedRoom!.players[pid];
    assert.ok(playerObj, `Player ${pid} must exist in room`);
    assert.ok(playerObj.lastAnswer, `Player ${pid} must have lastAnswer recorded`);
    assert.equal(playerObj.lastAnswer.answer, "A", `Player ${pid} answer must be "A"`);
    assert.equal(playerObj.lastAnswer.isCorrect, true, `Player ${pid} must be marked correct`);
    assert.ok(playerObj.score > 0, `Player ${pid} score must be greater than 0`);
  }

  // 4. Verify option distribution count has exactly 35 for "A" and 0 for B, C, D
  const view1 = viewRoom(updatedRoom);
  assert.ok(view1, "Room view must exist");
  assert.equal(view1.optionCounts?.A, 35, `Option A must have 35 votes, got ${view1.optionCounts?.A}`);
  assert.equal(view1.optionCounts?.B, 0, "Option B must have 0 votes");
  assert.equal(view1.optionCounts?.C, 0, "Option C must have 0 votes");
  assert.equal(view1.optionCounts?.D, 0, "Option D must have 0 votes");

  // 5. Question 1 (Next Question: correctAnswer is "B")
  await updateRoomControl("777038", "next");

  // All 35 students now pick the SAME WRONG answer ("C") simultaneously
  const round2Results = await Promise.allSettled(
    playerIds.map((id) => submitPlayerAnswer("777038", id, 1, "C"))
  );

  const rejections2 = round2Results.filter((r) => r.status === "rejected");
  assert.equal(rejections2.length, 0, `Expected 0 crashes on round 2, got ${rejections2.length}`);

  await updateRoomControl("777038", "reveal");
  const roomAfterRound2 = await getGameRoom("777038");
  assert.ok(roomAfterRound2, "Room after round 2 must exist");

  const view2 = viewRoom(roomAfterRound2);
  assert.ok(view2, "Room view 2 must exist");
  assert.equal(view2.optionCounts?.C, 35, `Option C must have 35 votes, got ${view2.optionCounts?.C}`);
  assert.equal(view2.optionCounts?.A, 0, "Option A must have 0 votes");
  assert.equal(view2.optionCounts?.B, 0, "Option B must have 0 votes");
  assert.equal(view2.optionCounts?.D, 0, "Option D must have 0 votes");

  for (const pid of playerIds) {
    const playerObj: GamePlayer | undefined = roomAfterRound2!.players[pid];
    assert.equal(playerObj?.lastAnswer?.answer, "C", `Player ${pid} answer must be recorded as "C"`);
    assert.equal(playerObj?.lastAnswer?.isCorrect, false, `Player ${pid} must be marked incorrect`);
    assert.equal(playerObj?.streak, 0, `Player ${pid} streak must reset to 0`);
  }
});

test("game-concurrent: arena boss HP scales with 35 students so game continues smoothly across questions", async () => {
  const exam = makeExam("exam-conc-arena-35");
  const room: GameRoom = createRoomFromExam(exam, "arena");
  room.pin = "777039";
  seedRoom(room);

  const NUM_STUDENTS = 35;
  const playerIds: string[] = [];
  for (let i = 0; i < NUM_STUDENTS; i++) {
    const { player } = await joinGameRoom("777039", `Thí sinh ${i + 1}`, "panda");
    playerIds.push(player.id);
  }

  // When game starts with 35 players, boss HP scales up (35 * 2 questions * 200 = 14000 HP)
  await updateRoomControl("777039", "start");
  const startedRoom = await getGameRoom("777039");
  assert.equal(startedRoom?.maxBossHp, 14000, `Boss HP must scale to 14000 for 35 players, got ${startedRoom?.maxBossHp}`);
  assert.equal(startedRoom?.bossHp, 14000);

  // All 35 students hit question 0 correctly with "A"
  await Promise.all(playerIds.map((id) => submitPlayerAnswer("777039", id, 0, "A")));

  // Boss took damage but is NOT dead yet
  const roomQ1 = await getGameRoom("777039");
  assert.ok(roomQ1!.bossHp > 0, `Boss must still have HP remaining after Q1, remaining: ${roomQ1!.bossHp}`);

  // Next question must transition cleanly without ending game prematurely
  await updateRoomControl("777039", "next");
  const roomQ2 = await getGameRoom("777039");
  assert.equal(roomQ2?.state, "question", "Must successfully move to Question 2");
  assert.equal(roomQ2?.currentQuestionIndex, 1, "Must be on Question 2 (index 1)");

  // All 35 students answer question 1
  await Promise.all(playerIds.map((id) => submitPlayerAnswer("777039", id, 1, "B")));

  // Next after question 1 (last question) ends the game as victory for the class
  await updateRoomControl("777039", "next");
  const finalRoom = await getGameRoom("777039");
  assert.equal(finalRoom?.state, "ended", "Game ends after completing all questions");
  assert.equal(finalRoom?.winner, "class", "Class wins the arena battle");
});

test("game-modes: golden_bell starts with 1 life, eliminates on wrong answer, rejects eliminated submissions", async () => {
  const exam = makeExam("exam-golden-bell");
  const room: GameRoom = createRoomFromExam(exam, "golden_bell");
  room.pin = "777040";
  seedRoom(room);

  const { player: p1 } = await joinGameRoom("777040", "Thí sinh 1", "fox");
  const { player: p2 } = await joinGameRoom("777040", "Thí sinh 2", "cat");

  assert.equal(p1.lives, 1, "Golden Bell contestants must start with exactly 1 life");
  assert.equal(p2.lives, 1, "Golden Bell contestants must start with exactly 1 life");

  await updateRoomControl("777040", "start");

  // Q0: p1 answers correctly (A), p2 answers incorrectly (B)
  await submitPlayerAnswer("777040", p1.id, 0, "A");
  await submitPlayerAnswer("777040", p2.id, 0, "B");

  // Both submitted -> lazy tick auto-reveals
  const roomAfterQ0 = await getGameRoom("777040");
  assert.equal(roomAfterQ0?.state, "reveal");
  assert.equal(roomAfterQ0?.players[p1.id].lives, 1, "Correct contestant remains on floor with 1 life");
  assert.equal(roomAfterQ0?.players[p2.id].lives, 0, "Wrong contestant eliminated with 0 lives");

  // Next question
  await updateRoomControl("777040", "next");

  // Eliminated player attempts to answer Q1 -> must be rejected
  await assert.rejects(
    () => submitPlayerAnswer("777040", p2.id, 1, "B"),
    /Em đã bị loại/
  );

  // Surviving player answers Q1 correctly
  await submitPlayerAnswer("777040", p1.id, 1, "B");
  await updateRoomControl("777040", "next");

  const endedRoom = await getGameRoom("777040");
  assert.equal(endedRoom?.state, "ended");
  assert.equal(endedRoom?.players[p1.id].lives, 1);
});

test("game-modes: mystery_box awards box opens on correct answer and golden_bell rescue revives eliminated contestants", async () => {
  const exam = makeExam("exam-mystery-rescue");

  // 1. Test Mystery Box (Bamboozle)
  const boxRoom: GameRoom = createRoomFromExam(exam, "mystery_box");
  boxRoom.pin = "777041";
  seedRoom(boxRoom);

  const { player: opener } = await joinGameRoom("777041", "Minh Anh", "fox");
  const { player: rival } = await joinGameRoom("777041", "Hoàng Nam", "tiger");
  rival.score = 400;
  await updateRoomControl("777041", "start");

  await submitPlayerAnswer("777041", opener.id, 0, "A");
  const afterAns = await getGameRoom("777041");
  assert.equal(afterAns?.players[opener.id].pendingBoxOpens, 1, "Correct answer grants 1 mystery box open");

  // 2. Test Golden Bell Rescue Lifeline
  const bellRoom: GameRoom = createRoomFromExam(exam, "golden_bell");
  bellRoom.pin = "777042";
  seedRoom(bellRoom);

  const { player: pElim } = await joinGameRoom("777042", "Thí sinh A", "rabbit");
  await updateRoomControl("777042", "start");

  // Wrong answer eliminates pElim
  await submitPlayerAnswer("777042", pElim.id, 0, "D");
  const afterWrong = await getGameRoom("777042");
  assert.equal(afterWrong?.players[pElim.id].lives, 0);

  // Teacher activates Phao Cứu Trợ -> revives pElim back to 1 life!
  await updateRoomControl("777042", "rescue");
  const afterRescue = await getGameRoom("777042");
  assert.equal(afterRescue?.players[pElim.id].lives, 1, "Rescue lifeline must restore 1 life");
});

test("game-modes: correctCount accurately tracks total correct answers across questions", async () => {
  const exam = makeExam("exam-correct-count");
  const room: GameRoom = createRoomFromExam(exam, "race");
  room.pin = "777043";
  seedRoom(room);

  const { player } = await joinGameRoom("777043", "Chiến Binh", "fox");
  assert.equal(player.correctCount, 0);

  await updateRoomControl("777043", "start");

  // Q0: correct (A)
  await submitPlayerAnswer("777043", player.id, 0, "A");
  const r1 = await getGameRoom("777043");
  assert.equal(r1?.players[player.id].correctCount, 1);

  // Q1: wrong (A, correct is B)
  await updateRoomControl("777043", "next");
  await submitPlayerAnswer("777043", player.id, 1, "A");
  const r2 = await getGameRoom("777043");
  assert.equal(r2?.players[player.id].correctCount, 1, "correctCount must stay 1 after wrong answer on Q1");

  const view = viewRoom(r2!);
  const pView = view.players.find((p) => p.id === player.id);
  assert.equal(pView?.correctCount, 1);
});
