import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GAME_MODE_STRATEGIES, GameRoomEngine } from "../src/lib/core/game-engine";
import { GAME_CATALOG } from "../src/lib/game-catalog";
import { CYBER_GATES_PACKS } from "../src/lib/cyber-gates-presets";
import type { GameMode } from "../src/lib/game-store";

describe("specialized-math-games: 4 new THPT Math modes", () => {
  const modes: GameMode[] = ["error_detective", "math_match", "step_ladder", "tf_court", "review_train"];

  it("registers strategy and catalog metadata for all 4 specialized Math modes", () => {
    for (const mode of modes) {
      assert.ok(GAME_MODE_STRATEGIES[mode], `Missing strategy for ${mode}`);
      const cat = GAME_CATALOG[mode];
      assert.ok(cat && cat.name.length > 0 && cat.howToPlay.length >= 3, `Missing catalog for ${mode}`);
    }
  });

  it("creates rooms and scores answers cleanly across all 4 specialized Math modes", async () => {
    const engine = new GameRoomEngine();
    const packExam = CYBER_GATES_PACKS[0].exam;
    const firstQ = packExam.questions[0];
    const correctAns = firstQ.type === "multiple_choice" ? firstQ.correctAnswer : "A";

    for (const mode of modes) {
      const room = await engine.createRoom(packExam.id, mode);
      assert.equal(room.mode, mode);
      const joined = await engine.joinRoom(room.pin, "Nguyễn Văn A");
      await engine.controlRoom(room.pin, "start");
      const result = await engine.submitAnswer(room.pin, joined.player.id, 0, correctAns);
      assert.equal(result.isCorrect, true);
      assert.ok(result.earnedScore > 0, `${mode} should award positive points`);
    }
  });
});
