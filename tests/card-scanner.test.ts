import test from "node:test";
import assert from "node:assert/strict";
import {
  ARUCO_4X4_PATTERNS,
  getCardMatrix,
  rotateMatrix90,
  matchCardMatrix,
  decodeRgbaPatchTo6x6,
  detectCardsInFrame,
} from "../src/lib/card-scanner";

test("card-scanner: provides 50 distinct markers and decodes all 50 x 4 rotations with zero collisions", () => {
  assert.equal(ARUCO_4X4_PATTERNS.length, 50);

  const choices: ("A" | "B" | "C" | "D")[] = ["A", "B", "C", "D"];
  for (let id = 1; id <= 50; id++) {
    let m = getCardMatrix(id);
    for (let rot = 0; rot < 4; rot++) {
      const decoded = matchCardMatrix(m, 1);
      assert.ok(decoded, `Card #${id} rot ${rot} must decode`);
      assert.equal(decoded.studentId, id);
      assert.equal(decoded.choice, choices[rot]);
      assert.equal(decoded.distance, 0);
      m = rotateMatrix90(m);
    }
  }

  // Verify 1-bit noise tolerance on card #48 rotated 180 deg -> C
  const m48C = rotateMatrix90(rotateMatrix90(getCardMatrix(48)));
  m48C[2][3] = m48C[2][3] === 1 ? 0 : 1;
  const noisy = matchCardMatrix(m48C, 1);
  assert.deepEqual(noisy, { studentId: 48, choice: "C", distance: 1 });
});

test("card-scanner: detectCardsInFrame simultaneously detects multiple Plickers cards in one classroom frame", () => {
  const W = 400;
  const H = 260;
  const rgba = new Uint8ClampedArray(W * H * 4);
  // Fill classroom background with bright gray-white (235)
  for (let i = 0; i < W * H; i++) {
    rgba[i * 4] = 235;
    rgba[i * 4 + 1] = 235;
    rgba[i * 4 + 2] = 235;
    rgba[i * 4 + 3] = 255;
  }

  const stampCard = (ox: number, oy: number, cellPx: number, mat: number[][]) => {
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        const val = mat[r][c] === 1 ? 245 : 18;
        for (let dy = 0; dy < cellPx; dy++) {
          for (let dx = 0; dx < cellPx; dx++) {
            const idx = ((oy + r * cellPx + dy) * W + (ox + c * cellPx + dx)) * 4;
            rgba[idx] = val;
            rgba[idx + 1] = val;
            rgba[idx + 2] = val;
          }
        }
      }
    }
  };

  // Stamp 4 different student cards simultaneously at different positions & rotations
  stampCard(25, 30, 10, getCardMatrix(3)); // #3 -> A
  stampCard(130, 35, 10, rotateMatrix90(getCardMatrix(19))); // #19 -> B
  stampCard(250, 30, 10, rotateMatrix90(rotateMatrix90(getCardMatrix(37)))); // #37 -> C
  stampCard(180, 150, 10, rotateMatrix90(rotateMatrix90(rotateMatrix90(getCardMatrix(50))))); // #50 -> D

  const detected = detectCardsInFrame(rgba, W, H);
  assert.equal(detected.length, 4);
  assert.deepEqual(
    detected.map((d) => ({ id: d.studentId, choice: d.choice })),
    [
      { id: 3, choice: "A" },
      { id: 19, choice: "B" },
      { id: 37, choice: "C" },
      { id: 50, choice: "D" },
    ]
  );

  // Also verify single patch helper still works
  const allWhite = Array.from({ length: 6 }, () => Array(6).fill(1));
  assert.equal(matchCardMatrix(allWhite), null);
  assert.equal(decodeRgbaPatchTo6x6(rgba, 60, 60).length, 6);
});
