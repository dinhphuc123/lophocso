import test from "node:test";
import assert from "node:assert/strict";
import { ARCADE_GAMES, ARCADE_CATEGORIES } from "../src/lib/arcade-catalog";
import { generateMathArcadeSession } from "../src/lib/math-arcade-generator";
import { CYBER_GATES_PACKS, getCyberGatesPresetExam, getCyberGateStageMeta } from "../src/lib/cyber-gates-presets";
import { createGameRoom, joinGameRoom, submitPlayerAnswer, updateRoomControl } from "../src/lib/game-store";

test("arcade: catalog includes the 5 pure THPT Math Arcade games (Grades 10-12) and generates dynamic SVG/KaTeX challenges", () => {
  assert.equal(ARCADE_GAMES.length, 5);

  const expectedIds = [
    "doan-do-thi",
    "bang-bien-thien",
    "vong-tron-luong-giac",
    "vecto-oxyz",
    "dao-ham-nguyen-ham",
  ] as const;

  for (const id of expectedIds) {
    const game = ARCADE_GAMES.find((g) => g.id === id);
    assert.ok(game, `Missing THPT Math Arcade game: ${id}`);
    assert.ok(game.gradeMin >= 10, `All games must target THPT >= Grade 10, got ${game.gradeMin}`);
    assert.ok(ARCADE_CATEGORIES.includes(game.category));

    const challenges = generateMathArcadeSession(id, 6, 2026);
    assert.equal(challenges.length, 6);
    for (const ch of challenges) {
      assert.equal(ch.options.length, 4);
      assert.ok(["A", "B", "C", "D"].includes(ch.correctId));
      assert.ok(ch.explanationLatex.length > 10);
    }
  }

  // Verify visual SVG games actually emit dynamic <svg> markup
  const graphQs = generateMathArcadeSession("doan-do-thi", 3, 42);
  assert.ok(graphQs.every((q) => q.svgMarkup?.includes("<svg")));
  const bbtQs = generateMathArcadeSession("bang-bien-thien", 3, 42);
  assert.ok(bbtQs.every((q) => q.svgMarkup?.includes("<svg")));
  const circleQs = generateMathArcadeSession("vong-tron-luong-giac", 3, 42);
  assert.ok(circleQs.every((q) => q.svgMarkup?.includes("<svg")));
});

test("cyber_gates: 3 preset THPT packs have 5 stages, clues, and work in multiplayer PIN mode", async () => {
  assert.equal(CYBER_GATES_PACKS.length, 3);
  for (const pack of CYBER_GATES_PACKS) {
    assert.equal(pack.exam.questions.length, 5);
    assert.equal(pack.stages.length, 5);
    assert.ok(getCyberGatesPresetExam(pack.exam.id));
    for (let i = 0; i < 5; i++) {
      const meta = getCyberGateStageMeta(pack.exam.id, i);
      assert.equal(meta.stageNumber, i + 1);
      assert.ok(meta.clueText.length > 10);
      assert.ok(meta.ruleCode.length > 5);
    }
  }

  const presetId = CYBER_GATES_PACKS[0].exam.id;
  const room = await createGameRoom(presetId, "cyber_gates");
  assert.equal(room.mode, "cyber_gates");
  assert.equal(room.totalQuestions, 5);

  const joined = await joinGameRoom(room.pin, "Thám Tử Minh Khôi", "fox");
  await updateRoomControl(room.pin, "start");

  const ansRes = await submitPlayerAnswer(room.pin, joined.player.id, 0, "A");
  assert.equal(ansRes.isCorrect, true);
  assert.equal(ansRes.room.players[joined.player.id].crops, 1);
});
