import test from "node:test";
import assert from "node:assert/strict";
import {
  createRoomFromExam,
  joinGameRoom,
  openMysteryBoxInRoom,
  submitPlayerAnswer,
  updateRoomControl,
  viewRoom,
  GameRoom,
} from "../src/lib/game-store";
import type { Exam } from "../src/lib/types";

function seedRoom(room: GameRoom): void {
  const map: Map<string, GameRoom> = (
    (globalThis as unknown as { __gameRoomsMap?: Map<string, GameRoom> }).__gameRoomsMap ??= new Map()
  );
  map.set(room.pin, room);
  (
    (globalThis as unknown as { __roomLocks?: Map<string, Promise<void>> }).__roomLocks ??= new Map()
  ).delete(room.pin);
}

const sampleExam: Exam = {
  id: "exam-timer-test",
  title: "Đề test bộ đếm giờ Game V2",
  subject: "Toán 12",
  targetClass: "12A1",
  durationMinutes: 45,
  status: "open",
  createdAt: new Date().toISOString(),
  questions: [
    {
      id: "q1",
      type: "multiple_choice",
      text: "Câu NB 30s",
      level: "NB",
      timeLimitSec: 30,
      options: [
        { id: "A", text: "1" },
        { id: "B", text: "2" },
        { id: "C", text: "3" },
        { id: "D", text: "4" },
      ],
      correctAnswer: "A",
    },
    {
      id: "q2",
      type: "multiple_choice",
      text: "Câu VDC 120s",
      level: "VDC",
      timeLimitSec: 120,
      options: [
        { id: "A", text: "1" },
        { id: "B", text: "2" },
        { id: "C", text: "3" },
        { id: "D", text: "4" },
      ],
      correctAnswer: "B",
    },
  ],
};

test("game-timer: supports per-question timeLimitSec, live pause/resume, and +15s/+30s add_time without drift", async () => {
  const room = createRoomFromExam(sampleExam, "race", {
    questionTimers: { q1: 45, q2: 120 },
  });
  room.pin = "888001";
  seedRoom(room);

  await joinGameRoom("888001", "HS 1", "fox");
  await joinGameRoom("888001", "HS 2", "cat");
  await updateRoomControl("888001", "start");

  const v1 = viewRoom(room);
  assert.equal(v1.timeLimitSec, 45);
  assert.ok(v1.remainingMs > 43_000 && v1.remainingMs <= 45_000);

  // Teacher pauses timer
  const paused = await updateRoomControl("888001", "pause");
  assert.equal(paused.isPaused, true);
  const frozenMs = viewRoom(paused).remainingMs;

  // Add +30s while paused
  const added = await updateRoomControl("888001", "add_time", { seconds: 30 });
  const afterAddMs = viewRoom(added).remainingMs;
  assert.ok(Math.abs(afterAddMs - (frozenMs + 30_000)) < 50);

  // Resume timer -> remainingMs stays ~ frozenMs + 30_000
  const resumed = await updateRoomControl("888001", "resume");
  assert.equal(resumed.isPaused, false);
  const resumedMs = viewRoom(resumed).remainingMs;
  assert.ok(Math.abs(resumedMs - afterAddMs) < 150);

  // Reveal & move to Q2 -> Q2 uses 120s
  await updateRoomControl("888001", "reveal");
  const q2Room = await updateRoomControl("888001", "next");
  assert.equal(q2Room.timeLimitSec, 120);
});

test("game-timer: supports Blooket-style Time Rush mode and interactive Mystery Box opening", async () => {
  const rushRoom = createRoomFromExam(sampleExam, "mystery_box", {
    pacingMode: "rush",
    rushDurationSec: 300,
  });
  rushRoom.pin = "888002";
  seedRoom(rushRoom);

  const { player: p1 } = await joinGameRoom("888002", "Minh", "fox");
  const { player: p2 } = await joinGameRoom("888002", "Lan", "panda");
  p2.score = 600;

  await updateRoomControl("888002", "start");
  const view = viewRoom(rushRoom);
  assert.equal(view.pacingMode, "rush");
  assert.equal(view.rushQuestions?.length, 2);

  // In Rush mode, p1 can answer Q0, Q1, and cycle back to Q0 continuously!
  await submitPlayerAnswer("888002", p1.id, 0, "A");
  await submitPlayerAnswer("888002", p1.id, 1, "B");
  const res3 = await submitPlayerAnswer("888002", p1.id, 2, "A");
  assert.equal(res3.isCorrect, true);
  assert.equal(res3.room.players[p1.id].pendingBoxOpens, 3);

  // Open a Mystery Box on phone
  const boxRes = await openMysteryBoxInRoom("888002", p1.id, 0, p2.id);
  assert.equal(boxRes.item.opened, true);
  assert.equal(boxRes.room.players[p1.id].pendingBoxOpens, 2);
});
