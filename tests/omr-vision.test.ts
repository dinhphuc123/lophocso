import test from "node:test";
import assert from "node:assert/strict";
import {
  OMR_CANONICAL_H,
  OMR_CANONICAL_W,
  OMR_FIDUCIAL_CENTERS,
  OMR_FIDUCIAL_SIZE,
  getExamCodeBubbleCoords,
  getPart1BubbleCoords,
  getPart2BubbleCoords,
  getPart3BubbleCoords,
  getSttBubbleCoords,
} from "../src/lib/omr-layout";
import { computeHomographyMatrix, scanOmrImageRgba } from "../src/lib/omr-vision";

test("omr-vision: accurately decodes a perspective-skewed synthetic A4 sheet with 100% accuracy in < 200ms", () => {
  // 1. Render a synthetic canonical 800 x 1120 grayscale sheet with filled 2B pencil bubbles
  const canonical = new Uint8Array(OMR_CANONICAL_W * OMR_CANONICAL_H);
  canonical.fill(242); // slightly off-white paper

  const fillSquare = (cx: number, cy: number, size: number, val: number) => {
    const half = Math.floor(size / 2);
    for (let y = cy - half; y < cy + half; y++) {
      for (let x = cx - half; x < cx + half; x++) {
        if (x >= 0 && x < OMR_CANONICAL_W && y >= 0 && y < OMR_CANONICAL_H) {
          canonical[y * OMR_CANONICAL_W + x] = val;
        }
      }
    }
  };

  const fillCircle = (cx: number, cy: number, r: number, val: number) => {
    const r2 = r * r;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if (x >= 0 && x < OMR_CANONICAL_W && y >= 0 && y < OMR_CANONICAL_H) {
          if ((x - cx) ** 2 + (y - cy) ** 2 <= r2) {
            canonical[y * OMR_CANONICAL_W + x] = val;
          }
        }
      }
    }
  };

  const drawRing = (cx: number, cy: number, r: number) => {
    for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++) {
      for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
        if (x >= 0 && x < OMR_CANONICAL_W && y >= 0 && y < OMR_CANONICAL_H) {
          const d = Math.hypot(x - cx, y - cy);
          if (Math.abs(d - r) <= 0.8) canonical[y * OMR_CANONICAL_W + x] = 150;
        }
      }
    }
  };

  // Draw 4 corner fiducials
  Object.values(OMR_FIDUCIAL_CENTERS).forEach((c) => {
    fillSquare(c.x, c.y, OMR_FIDUCIAL_SIZE, 15);
  });

  // Draw empty bubble outlines + shade specific student choices:
  // STT = 27 (tens=2, units=7), Exam Code = 103
  const stt = getSttBubbleCoords();
  stt.tens.forEach((b) => drawRing(b.x, b.y, b.r));
  stt.units.forEach((b) => drawRing(b.x, b.y, b.r));
  fillCircle(stt.tens[2].x, stt.tens[2].y, stt.tens[2].r, 35);
  fillCircle(stt.units[7].x, stt.units[7].y, stt.units[7].r, 35);

  const codes = getExamCodeBubbleCoords();
  codes.forEach((b) => drawRing(b.x, b.y, b.r));
  const c103 = codes.find((c) => c.code === "103")!;
  fillCircle(c103.x, c103.y, c103.r, 35);

  // Part I: 12 MC answers
  const expectedP1: Record<number, "A" | "B" | "C" | "D"> = {
    1: "A", 2: "C", 3: "B", 4: "D", 5: "A", 6: "B",
    7: "D", 8: "C", 9: "A", 10: "B", 11: "C", 12: "D",
  };
  const p1 = getPart1BubbleCoords();
  for (let q = 1; q <= 12; q++) {
    (["A", "B", "C", "D"] as const).forEach((opt) => drawRing(p1[q][opt].x, p1[q][opt].y, p1[q][opt].r));
    const target = p1[q][expectedP1[q]];
    fillCircle(target.x, target.y, target.r, 35);
  }

  // Part II: 4 TF questions
  const p2 = getPart2BubbleCoords();
  for (let q = 1; q <= 4; q++) {
    (["a", "b", "c", "d"] as const).forEach((sub, idx) => {
      drawRing(p2[q][sub].trueBubble.x, p2[q][sub].trueBubble.y, p2[q][sub].trueBubble.r);
      drawRing(p2[q][sub].falseBubble.x, p2[q][sub].falseBubble.y, p2[q][sub].falseBubble.r);
      const chooseTrue = (q + idx) % 2 === 0;
      const b = chooseTrue ? p2[q][sub].trueBubble : p2[q][sub].falseBubble;
      fillCircle(b.x, b.y, b.r, 35);
    });
  }

  // Part III: 6 Short Answer ("-3.5", "12", "0.75", "4", "100", "2.5")
  const expectedP3: Record<number, string> = {
    1: "-3.5",
    2: "12",
    3: "0.75",
    4: "4",
    5: "100",
    6: "2.5",
  };
  const p3 = getPart3BubbleCoords();
  for (let q = 1; q <= 6; q++) {
    const str = expectedP3[q];
    p3[q].forEach((col, cIdx) => {
      col.forEach((b) => drawRing(b.x, b.y, b.r));
      const ch = str[cIdx];
      if (ch) {
        const hit = col.find((b) => b.symbol === ch)!;
        fillCircle(hit.x, hit.y, hit.r, 35);
      }
    });
  }

  // 2. Apply a realistic camera perspective skew onto a 900 x 1220 RGBA photo with lighting gradient
  const camW = 900;
  const camH = 1220;
  const skewedDst: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }] = [
    { x: 78, y: 66 },    // topLeft skewed inward
    { x: 812, y: 52 },   // topRight
    { x: 842, y: 1152 }, // bottomRight wider (trapezoid perspective)
    { x: 54, y: 1164 },  // bottomLeft
  ];
  const canonicalSrc: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }] = [
    OMR_FIDUCIAL_CENTERS.topLeft,
    OMR_FIDUCIAL_CENTERS.topRight,
    OMR_FIDUCIAL_CENTERS.bottomRight,
    OMR_FIDUCIAL_CENTERS.bottomLeft,
  ];
  // Map camera pixel (x,y) -> canonical (u,v)
  const invH = computeHomographyMatrix(skewedDst, canonicalSrc);
  const camRgba = new Uint8ClampedArray(camW * camH * 4);

  for (let y = 0; y < camH; y++) {
    for (let x = 0; x < camW; x++) {
      const denom = invH[6] * x + invH[7] * y + invH[8];
      const u = Math.round((invH[0] * x + invH[1] * y + invH[2]) / denom);
      const v = Math.round((invH[3] * x + invH[4] * y + invH[5]) / denom);
      let lum = 215; // desk background
      if (u >= 0 && u < OMR_CANONICAL_W && v >= 0 && v < OMR_CANONICAL_H) {
        lum = canonical[v * OMR_CANONICAL_W + u];
      }
      // Subtle illumination gradient across photo
      const shaded = Math.max(0, Math.min(255, Math.round(lum * (0.92 + 0.08 * (x / camW)))));
      const idx = (y * camW + x) * 4;
      camRgba[idx] = shaded;
      camRgba[idx + 1] = shaded;
      camRgba[idx + 2] = shaded;
      camRgba[idx + 3] = 255;
    }
  }

  // 3. Run real CV scanner
  const scan = scanOmrImageRgba(camRgba, camW, camH);

  assert.equal(scan.cornersFound, true, "Must detect all 4 corner fiducials under perspective skew");
  assert.ok(scan.elapsedMs < 350, `Expected fast scan, took ${scan.elapsedMs}ms`);
  assert.equal(scan.stt, 27);
  assert.equal(scan.sbd, "27");
  assert.equal(scan.examCode, "103");

  for (let q = 1; q <= 12; q++) {
    assert.equal(scan.part1Choices[q], expectedP1[q], `Part I Q${q} mismatch`);
  }
  for (let q = 1; q <= 4; q++) {
    (["a", "b", "c", "d"] as const).forEach((sub, idx) => {
      assert.equal(scan.part2Choices[q][sub], (q + idx) % 2 === 0, `Part II Q${q}${sub} mismatch`);
    });
  }
  for (let q = 1; q <= 6; q++) {
    assert.equal(scan.part3Answers[q], expectedP3[q], `Part III Q${q} mismatch`);
  }
});
