import {
  OMR_CANONICAL_H,
  OMR_CANONICAL_W,
  OMR_FIDUCIAL_CENTERS,
  getExamCodeBubbleCoords,
  getPart1BubbleCoords,
  getPart2BubbleCoords,
  getPart3BubbleCoords,
  getSttBubbleCoords,
} from "./omr-layout";

export interface Point2D {
  x: number;
  y: number;
}

export interface OmrCorners {
  topLeft: Point2D;
  topRight: Point2D;
  bottomRight: Point2D;
  bottomLeft: Point2D;
}

export interface OmrVisionScanResult {
  cornersFound: boolean;
  corners: OmrCorners;
  stt: number | null;
  sbd: string;
  examCode: string;
  part1Choices: Record<number, "A" | "B" | "C" | "D" | "">;
  part2Choices: Record<number, Record<"a" | "b" | "c" | "d", boolean | null>>;
  part3Answers: Record<number, string>;
  lowConfidenceItems: string[];
  elapsedMs: number;
}

/**
 * Solves an 8x8 linear system (Direct Linear Transform) to compute the 3x3 Homography matrix `H`
 * mapping canonical sheet coordinates `(u, v)` -> observed camera pixel coordinates `(x, y)`.
 * Doing inverse mapping (`canonical -> source`) lets us bilinearly sample the camera image directly
 * without allocating a full warped image buffer if not needed, or warp cleanly without holes.
 */
export function computeHomographyMatrix(
  src: [Point2D, Point2D, Point2D, Point2D],
  dst: [Point2D, Point2D, Point2D, Point2D]
): Float64Array {
  // Solve A * h = b where h = [h0, h1, h2, h3, h4, h5, h6, h7], h8 = 1
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const { x: u, y: v } = src[i];
    const { x, y } = dst[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }

  // Gaussian elimination with partial pivoting (8x8)
  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(A[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(A[r][col]);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      [A[col], A[pivotRow]] = [A[pivotRow], A[col]];
      [b[col], b[pivotRow]] = [b[pivotRow], b[col]];
    }

    const pivot = A[col][col] || 1e-12;
    for (let r = col + 1; r < n; r++) {
      const factor = A[r][col] / pivot;
      for (let c = col; c < n; c++) {
        A[r][c] -= factor * A[col][c];
      }
      b[r] -= factor * b[col];
    }
  }

  const h = new Float64Array(9);
  h[8] = 1;
  for (let r = n - 1; r >= 0; r--) {
    let sum = b[r];
    for (let c = r + 1; c < n; c++) {
      sum -= A[r][c] * h[c];
    }
    h[r] = sum / (A[r][r] || 1e-12);
  }
  return h;
}

export function projectPointHomography(H: Float64Array, u: number, v: number): Point2D {
  const denom = H[6] * u + H[7] * v + H[8] || 1e-9;
  return {
    x: (H[0] * u + H[1] * v + H[2]) / denom,
    y: (H[3] * u + H[4] * v + H[5]) / denom,
  };
}

/**
 * Detects the 4 solid black corner fiducials in a grayscale image using integral-image
 * adaptive thresholding and connected-component centroid search near the 4 quadrants.
 */
export function detectCornerFiducials(
  gray: Float32Array,
  width: number,
  height: number
): { found: boolean; corners: OmrCorners } {
  const stride = width + 1;
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    for (let x = 0; x < width; x++) {
      rowSum += gray[y * width + x];
      integral[(y + 1) * stride + (x + 1)] = integral[y * stride + (x + 1)] + rowSum;
    }
  }

  const winR = Math.max(12, Math.floor(Math.min(width, height) / 18));
  const dark = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - winR);
    const y1 = Math.min(height, y + winR + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - winR);
      const x1 = Math.min(width, x + winR + 1);
      const area = (x1 - x0) * (y1 - y0);
      const localMean =
        (integral[y1 * stride + x1] -
          integral[y0 * stride + x1] -
          integral[y1 * stride + x0] +
          integral[y0 * stride + x0]) /
        area;
      if (gray[y * width + x] < localMean - 22) {
        dark[y * width + x] = 1;
      }
    }
  }

  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  const minDim = Math.max(8, Math.floor(Math.min(width, height) * 0.015));
  const maxDim = Math.floor(Math.min(width, height) * 0.14);

  const candidates: Array<{ cx: number; cy: number; area: number }> = [];

  for (let sy = 0; sy < height; sy += 2) {
    for (let sx = 0; sx < width; sx += 2) {
      const sIdx = sy * width + sx;
      if (!dark[sIdx] || visited[sIdx]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = sIdx;
      visited[sIdx] = 1;

      let minX = sx;
      let maxX = sx;
      let minY = sy;
      let maxY = sy;
      let sumX = 0;
      let sumY = 0;

      while (head < tail) {
        const curr = queue[head++];
        const y = Math.floor(curr / width);
        const x = curr - y * width;
        sumX += x;
        sumY += y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;

        if (x > 0 && dark[curr - 1] && !visited[curr - 1]) {
          visited[curr - 1] = 1;
          queue[tail++] = curr - 1;
        }
        if (x + 1 < width && dark[curr + 1] && !visited[curr + 1]) {
          visited[curr + 1] = 1;
          queue[tail++] = curr + 1;
        }
        if (y > 0 && dark[curr - width] && !visited[curr - width]) {
          visited[curr - width] = 1;
          queue[tail++] = curr - width;
        }
        if (y + 1 < height && dark[curr + width] && !visited[curr + width]) {
          visited[curr + width] = 1;
          queue[tail++] = curr + width;
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      if (bw < minDim || bh < minDim || bw > maxDim || bh > maxDim) continue;

      const aspect = bw / bh;
      const fillRatio = tail / (bw * bh);
      // Solid black square fiducials have high fill ratio (>= 0.52) and roughly square aspect
      if (aspect >= 0.55 && aspect <= 1.8 && fillRatio >= 0.5) {
        candidates.push({
          cx: sumX / tail,
          cy: sumY / tail,
          area: tail,
        });
      }
    }
  }

  const pickNearestCorner = (tx: number, ty: number): Point2D | null => {
    let best: { cx: number; cy: number; score: number } | null = null;
    for (const c of candidates) {
      // Quadrant check so a dark blob in the center doesn't impersonate a corner
      const dx = c.cx - tx;
      const dy = c.cy - ty;
      const dist = Math.hypot(dx, dy);
      if (dist > Math.hypot(width, height) * 0.42) continue;
      if (!best || dist < best.score) {
        best = { cx: c.cx, cy: c.cy, score: dist };
      }
    }
    return best ? { x: best.cx, y: best.cy } : null;
  };

  const tl = pickNearestCorner(0, 0);
  const tr = pickNearestCorner(width - 1, 0);
  const br = pickNearestCorner(width - 1, height - 1);
  const bl = pickNearestCorner(0, height - 1);

  if (tl && tr && br && bl) {
    return {
      found: true,
      corners: { topLeft: tl, topRight: tr, bottomRight: br, bottomLeft: bl },
    };
  }

  // Fallback proportional margins if fiducials were cropped out
  return {
    found: false,
    corners: {
      topLeft: { x: width * 0.05, y: height * 0.036 },
      topRight: { x: width * 0.95, y: height * 0.036 },
      bottomRight: { x: width * 0.95, y: height * 0.964 },
      bottomLeft: { x: width * 0.05, y: height * 0.964 },
    },
  };
}

function bilinearSampleGray(gray: Float32Array, width: number, height: number, x: number, y: number): number {
  const cx = Math.max(0, Math.min(width - 1.001, x));
  const cy = Math.max(0, Math.min(height - 1.001, y));
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const dx = cx - x0;
  const dy = cy - y0;
  const i00 = gray[y0 * width + x0];
  const i10 = gray[y0 * width + x0 + 1];
  const i01 = gray[(y0 + 1) * width + x0];
  const i11 = gray[(y0 + 1) * width + x0 + 1];
  return (1 - dy) * ((1 - dx) * i00 + dx * i10) + dy * ((1 - dx) * i01 + dx * i11);
}

/**
 * Computes normalized darkness score of a bubble at canonical `(u, v, r)` by comparing
 * its inner core intensity against its immediate outer paper ring (`1.5r .. 2.1r`).
 * Returns a darkness contrast score in `[0..1]` (`0` = empty white bubble, `> 0.22` = shaded 2B pencil).
 */
function measureBubbleFillScore(
  warpedGray: Float32Array,
  u: number,
  v: number,
  r: number
): number {
  const innerR = r * 0.72;
  const outerR1 = r * 1.35;
  const outerR2 = r * 1.95;

  let innerSum = 0;
  let innerCount = 0;
  let ringSum = 0;
  let ringCount = 0;

  const minY = Math.max(0, Math.floor(v - outerR2));
  const maxY = Math.min(OMR_CANONICAL_H - 1, Math.ceil(v + outerR2));
  const minX = Math.max(0, Math.floor(u - outerR2));
  const maxX = Math.min(OMR_CANONICAL_W - 1, Math.ceil(u + outerR2));

  for (let y = minY; y <= maxY; y++) {
    const dy = y - v;
    for (let x = minX; x <= maxX; x++) {
      const dx = x - u;
      const d2 = dx * dx + dy * dy;
      const val = warpedGray[y * OMR_CANONICAL_W + x];
      if (d2 <= innerR * innerR) {
        innerSum += val;
        innerCount++;
      } else if (d2 >= outerR1 * outerR1 && d2 <= outerR2 * outerR2) {
        ringSum += val;
        ringCount++;
      }
    }
  }

  const innerMean = innerCount > 0 ? innerSum / innerCount : 255;
  const paperMean = ringCount > 0 ? Math.max(120, ringSum / ringCount) : 240;
  return Math.max(0, (paperMean - innerMean) / paperMean);
}

/**
 * Full offline Computer Vision OMR scanner:
 * 1. Converts RGBA frame to luminance
 * 2. Detects 4 corner fiducials
 * 3. Warps perspective into canonical `800 x 1120` space via 3x3 Homography
 * 4. Scores STT (01..50), Exam Code (101..104), Part I (12 MC), Part II (4x4 TF), Part III (6 SA)
 */
export function scanOmrImageRgba(
  rgba: Uint8ClampedArray | number[],
  width: number,
  height: number
): OmrVisionScanResult {
  const t0 = performance.now();

  const gray = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    gray[i] = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
  }

  const { found: cornersFound, corners } = detectCornerFiducials(gray, width, height);

  const canonicalSrc: [Point2D, Point2D, Point2D, Point2D] = [
    OMR_FIDUCIAL_CENTERS.topLeft,
    OMR_FIDUCIAL_CENTERS.topRight,
    OMR_FIDUCIAL_CENTERS.bottomRight,
    OMR_FIDUCIAL_CENTERS.bottomLeft,
  ];
  const observedDst: [Point2D, Point2D, Point2D, Point2D] = [
    corners.topLeft,
    corners.topRight,
    corners.bottomRight,
    corners.bottomLeft,
  ];

  const H = computeHomographyMatrix(canonicalSrc, observedDst);

  // Warp into canonical 800 x 1120 grayscale image
  const warped = new Float32Array(OMR_CANONICAL_W * OMR_CANONICAL_H);
  for (let v = 0; v < OMR_CANONICAL_H; v++) {
    const rowOff = v * OMR_CANONICAL_W;
    const h0v = H[1] * v + H[2];
    const h3v = H[4] * v + H[5];
    const h6v = H[7] * v + H[8];
    for (let u = 0; u < OMR_CANONICAL_W; u++) {
      const denom = H[6] * u + h6v || 1e-9;
      const sx = (H[0] * u + h0v) / denom;
      const sy = (H[3] * u + h3v) / denom;
      warped[rowOff + u] = bilinearSampleGray(gray, width, height, sx, sy);
    }
  }

  const lowConfidenceItems: string[] = [];
  if (!cornersFound) {
    lowConfidenceItems.push("Không tìm thấy đủ 4 ô vuông đen ở 4 góc — hãy chụp thẳng và đủ 4 góc giấy A4.");
  }

  const MIN_FILL = 0.2;
  const MIN_MARGIN = 0.08;

  // 1. Decode Student STT (01..50)
  const sttCoords = getSttBubbleCoords();
  const pickBest = <T>(
    items: T[],
    getCoord: (it: T) => { x: number; y: number; r: number }
  ): { best: T | null; secondScore: number; bestScore: number } => {
    let best: T | null = null;
    let bestScore = -1;
    let secondScore = -1;
    for (const it of items) {
      const c = getCoord(it);
      const sc = measureBubbleFillScore(warped, c.x, c.y, c.r);
      if (sc > bestScore) {
        secondScore = bestScore;
        bestScore = sc;
        best = it;
      } else if (sc > secondScore) {
        secondScore = sc;
      }
    }
    return { best, bestScore, secondScore };
  };

  const tensRes = pickBest(sttCoords.tens, (x) => x);
  const unitsRes = pickBest(sttCoords.units, (x) => x);
  let stt: number | null = null;
  if (tensRes.best && tensRes.bestScore >= MIN_FILL && unitsRes.best && unitsRes.bestScore >= MIN_FILL) {
    const val = tensRes.best.digit * 10 + unitsRes.best.digit;
    if (val >= 1 && val <= 60) stt = val;
  } else if (unitsRes.best && unitsRes.bestScore >= MIN_FILL) {
    // Allow students who only shaded units digit (1..9) without shading 0 in tens
    if (unitsRes.best.digit >= 1) stt = unitsRes.best.digit;
  }
  if (!stt) {
    lowConfidenceItems.push("STT Học sinh (chưa tô rõ hàng chục/đơn vị)");
  }
  const sbd = stt ? String(stt).padStart(2, "0") : "01";

  // 2. Decode Exam Code (101..104)
  const codeCoords = getExamCodeBubbleCoords();
  const codeRes = pickBest(codeCoords, (x) => x);
  let examCode = "101";
  if (codeRes.best && codeRes.bestScore >= MIN_FILL) {
    examCode = codeRes.best.code;
  } else {
    lowConfidenceItems.push("Mã đề thi (mặc định 101 — cần kiểm tra lại)");
  }

  // 3. Decode Part I (12 MC)
  const p1Coords = getPart1BubbleCoords();
  const part1Choices: Record<number, "A" | "B" | "C" | "D" | ""> = {};
  for (let q = 1; q <= 12; q++) {
    const entries = (["A", "B", "C", "D"] as const).map((opt) => ({
      opt,
      ...p1Coords[q][opt],
    }));
    const res = pickBest(entries, (x) => x);
    if (!res.best || res.bestScore < MIN_FILL) {
      part1Choices[q] = "";
      lowConfidenceItems.push(`Phần I - Câu ${q} (bỏ trống hoặc tô quá mờ)`);
    } else if (res.bestScore - res.secondScore < MIN_MARGIN) {
      part1Choices[q] = res.best.opt;
      lowConfidenceItems.push(`Phần I - Câu ${q} (nghi tô 2 đáp án / tẩy xóa)`);
    } else {
      part1Choices[q] = res.best.opt;
    }
  }

  // 4. Decode Part II (4 TF x 4 sub-items)
  const p2Coords = getPart2BubbleCoords();
  const part2Choices: Record<number, Record<"a" | "b" | "c" | "d", boolean | null>> = {};
  for (let q = 1; q <= 4; q++) {
    const qRes: Record<"a" | "b" | "c" | "d", boolean | null> = {
      a: null,
      b: null,
      c: null,
      d: null,
    };
    (["a", "b", "c", "d"] as const).forEach((sub) => {
      const { trueBubble, falseBubble } = p2Coords[q][sub];
      const tScore = measureBubbleFillScore(warped, trueBubble.x, trueBubble.y, trueBubble.r);
      const fScore = measureBubbleFillScore(warped, falseBubble.x, falseBubble.y, falseBubble.r);
      const maxS = Math.max(tScore, fScore);
      const diff = Math.abs(tScore - fScore);
      if (maxS < MIN_FILL) {
        qRes[sub] = null;
        lowConfidenceItems.push(`Phần II - Câu ${q}${sub} (chưa tô)`);
      } else if (diff < MIN_MARGIN) {
        qRes[sub] = tScore >= fScore;
        lowConfidenceItems.push(`Phần II - Câu ${q}${sub} (tô trùng Đ và S)`);
      } else {
        qRes[sub] = tScore > fScore;
      }
    });
    part2Choices[q] = qRes;
  }

  // 5. Decode Part III (6 Short Answer x 4 columns)
  const p3Coords = getPart3BubbleCoords();
  const part3Answers: Record<number, string> = {};
  for (let q = 1; q <= 6; q++) {
    const cols = p3Coords[q];
    let chars = "";
    for (let c = 0; c < cols.length; c++) {
      const res = pickBest(cols[c], (x) => x);
      if (res.best && res.bestScore >= MIN_FILL) {
        if (res.bestScore - res.secondScore < MIN_MARGIN) {
          lowConfidenceItems.push(`Phần III - Câu ${q} cột ${c + 1} (tô mờ/trùng)`);
        }
        chars += res.best.symbol;
      }
    }
    part3Answers[q] = chars;
  }

  return {
    cornersFound,
    corners,
    stt,
    sbd,
    examCode,
    part1Choices,
    part2Choices,
    part3Answers,
    lowConfidenceItems,
    elapsedMs: Math.round((performance.now() - t0) * 10) / 10,
  };
}
