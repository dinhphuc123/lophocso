import test from "node:test";
import assert from "node:assert/strict";
import { clearLeaderboardsForTests, listLeaderboardEntries, recordLeaderboardAttempt } from "../src/lib/leaderboard";
import { ensureClassRoster } from "../src/lib/roster";
import { getClasses, saveClass } from "../src/lib/supabase";

test("leaderboard: verifies student PIN, updates high score, and awards +1 ĐGTX star AT MOST ONCE on >= 80% accuracy", async () => {
  clearLeaderboardsForTests();

  const testCls = ensureClassRoster({
    id: "cls-solo-12a1",
    name: "12A1-SoloTest",
    grade: "12",
    students: ["Nguyễn Minh Quân", "Trần Thu Hà"],
    participationLogs: [],
  });
  saveClass(testCls);
  const quan = testCls.roster![0];

  // 1. Wrong PIN must be rejected
  await assert.rejects(
    () =>
      recordLeaderboardAttempt({
        targetId: "exam-solo-1",
        targetType: "exam",
        targetTitle: "Đề Hàm Số 12",
        mode: "race",
        className: "12A1-SoloTest",
        studentStt: 1,
        studentPin: "0000",
        studentName: quan.name,
        avatar: "fox",
        score: 500,
        accuracyPercent: 90,
        timeMs: 25_000,
      }),
    /Mã PIN 4 chữ số không đúng/
  );

  // 2. First attempt at 60% accuracy (< 80%) -> records score, NO star yet
  const attempt1 = await recordLeaderboardAttempt({
    targetId: "exam-solo-1",
    targetType: "exam",
    targetTitle: "Đề Hàm Số 12",
    mode: "race",
    className: "12A1-SoloTest",
    studentStt: 1,
    studentPin: quan.pin,
    studentName: quan.name,
    avatar: "fox",
    score: 600,
    accuracyPercent: 60,
    timeMs: 30_000,
  });
  assert.equal(attempt1.starJustAwarded, false);
  assert.equal(attempt1.entry.starRewarded, false);

  // 3. Second attempt reaches 85% accuracy -> awards +1 ĐGTX Star!
  const attempt2 = await recordLeaderboardAttempt({
    targetId: "exam-solo-1",
    targetType: "exam",
    targetTitle: "Đề Hàm Số 12",
    mode: "race",
    className: "12A1-SoloTest",
    studentStt: 1,
    studentPin: quan.pin,
    studentName: quan.name,
    avatar: "fox",
    score: 1200,
    accuracyPercent: 85,
    timeMs: 22_000,
  });
  assert.equal(attempt2.starJustAwarded, true);
  assert.equal(attempt2.entry.starRewarded, true);
  assert.equal(attempt2.entry.bestScore, 1200);
  assert.equal(attempt2.entry.attemptsCount, 2);

  // 4. Third attempt reaches 100% accuracy and higher score -> updates high score, NO duplicate star!
  const attempt3 = await recordLeaderboardAttempt({
    targetId: "exam-solo-1",
    targetType: "exam",
    targetTitle: "Đề Hàm Số 12",
    mode: "race",
    className: "12A1-SoloTest",
    studentStt: 1,
    studentPin: quan.pin,
    studentName: quan.name,
    avatar: "fox",
    score: 1600,
    accuracyPercent: 100,
    timeMs: 18_000,
  });
  assert.equal(attempt3.starJustAwarded, false);
  assert.equal(attempt3.entry.bestScore, 1600);
  assert.equal(attempt3.entry.attemptsCount, 3);

  const savedCls = getClasses().find((c) => c.id === "cls-solo-12a1")!;
  const soloLogs = (savedCls.participationLogs || []).filter((l) => l.studentStt === 1);
  assert.equal(soloLogs.length, 1, "Must award +1 ĐGTX star at most once even after unlimited replays");
  assert.equal(soloLogs[0].stars, 1);

  const board = await listLeaderboardEntries("exam-solo-1", "12A1-SoloTest");
  assert.equal(board.length, 1);
  assert.equal(board[0].bestScore, 1600);
});
