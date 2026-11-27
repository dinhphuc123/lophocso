/**
 * ArUco 4x4_50 marker bit patterns (ID 1 -> 50)
 * Deterministically constructed with minimum rotational Hamming distance >= 3
 * across all 50 markers and all 4 rotations (0°, 90°, 180°, 270°), excluding self-rotational collisions.
 *
 * Each marker has a 4x4 binary payload (16 bits) surrounded by a 1-bit black border (total 6x6 grid).
 * When rotated:
 *   Top edge upright = 'A' (rotation 0)
 *   Rotated 90 deg clockwise = 'B' (rotation 1)
 *   Rotated 180 deg = 'C' (rotation 2)
 *   Rotated 270 deg = 'D' (rotation 3)
 */

export interface StudentCard {
  id: number;
  bits: number[][]; // 4x4 matrix of 0 (black) and 1 (white)
}

function uint16To4x4(val: number): number[][] {
  const mat: number[][] = [];
  for (let r = 0; r < 4; r++) {
    const row: number[] = [];
    const word = (val >> ((3 - r) * 4)) & 0xf;
    for (let c = 0; c < 4; c++) {
      row.push((word >> (3 - c)) & 1);
    }
    mat.push(row);
  }
  return mat;
}

function mat4x4ToUint16(mat: number[][]): number {
  let val = 0;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      val = (val << 1) | (mat[r][c] & 1);
    }
  }
  return val >>> 0;
}

function popcount16(x: number): number {
  let v = x & 0xffff;
  let c = 0;
  while (v) {
    v &= v - 1;
    c++;
  }
  return c;
}

function buildCollisionFree50Patterns(): number[][] {
  const chosenRotations: number[][] = [];
  const patterns: number[][] = [];

  // Deterministic pseudo-random traversal over 16-bit space so patterns have balanced black/white density (5..11 white bits)
  let seed = 0x5a17;
  const candidates: number[] = [];
  for (let i = 1; i < 0xfffe; i++) {
    seed = (seed * 73 + 41) & 0xffff;
    const ones = popcount16(seed);
    if (ones >= 5 && ones <= 11) {
      candidates.push(seed);
    }
  }

  for (const cand of candidates) {
    if (patterns.length >= 50) break;
    let m = uint16To4x4(cand);
    const rots: number[] = [];
    for (let r = 0; r < 4; r++) {
      rots.push(mat4x4ToUint16(m));
      m = rotateMatrix90(m);
    }

    // 1. Self-rotation check: every non-zero rotation of this marker must have Hamming distance >= 3 from itself
    let selfOk = true;
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        if (popcount16(rots[i] ^ rots[j]) < 3) {
          selfOk = false;
          break;
        }
      }
      if (!selfOk) break;
    }
    if (!selfOk) continue;

    // 2. Cross-marker check: distance >= 3 against all 4 rotations of all previously selected markers
    let crossOk = true;
    for (const prevRots of chosenRotations) {
      for (let r = 0; r < 4; r++) {
        if (popcount16(rots[0] ^ prevRots[r]) < 3) {
          crossOk = false;
          break;
        }
      }
      if (!crossOk) break;
    }
    if (!crossOk) continue;

    chosenRotations.push(rots);
    patterns.push([
      (cand >> 12) & 0xf,
      (cand >> 8) & 0xf,
      (cand >> 4) & 0xf,
      cand & 0xf,
    ]);
  }

  return patterns;
}

/**
 * Rotates a square N x N matrix 90 degrees clockwise.
 */
export function rotateMatrix90(mat: number[][]): number[][] {
  const n = mat.length;
  return Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => mat[n - 1 - c][r])
  );
}

// 50 collision-free 4x4 marker patterns (rotational Hamming distance >= 3)
export const ARUCO_4X4_PATTERNS: number[][] = buildCollisionFree50Patterns();

/**
 * Returns a 6x6 matrix (including 1-cell black border) for student card ID (1..50).
 * Value 0 = black cell, 1 = white cell.
 */
export function getCardMatrix(studentId: number): number[][] {
  const idx = Math.max(0, (studentId - 1) % ARUCO_4X4_PATTERNS.length);
  const rowWords = ARUCO_4X4_PATTERNS[idx];
  const grid: number[][] = Array.from({ length: 6 }, () => Array(6).fill(0));

  for (let r = 0; r < 4; r++) {
    const word = rowWords[r];
    for (let c = 0; c < 4; c++) {
      grid[r + 1][c + 1] = (word >> (3 - c)) & 1;
    }
  }
  return grid;
}

function escapeSvgText(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Generates an inline SVG string for the student card.
 * Labels A, B, C, D are placed at the 4 edges (subtle gray text so students don't peek easily from afar).
 * Top edge = A, Right edge = B, Bottom edge = C, Left edge = D.
 */
export function generateCardSvg(
  studentId: number,
  studentName = `Học sinh ${studentId}`,
  className = ""
): string {
  const matrix = getCardMatrix(studentId);
  const cellSize = 24;
  const gridOffset = 38;
  const totalGridSize = 6 * cellSize; // 144
  const cardSize = gridOffset * 2 + totalGridSize; // 220

  let cellsSvg = "";
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const isWhite = matrix[r][c] === 1;
      const x = gridOffset + c * cellSize;
      const y = gridOffset + r * cellSize;
      cellsSvg += `<rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" fill="${isWhite ? "#ffffff" : "#0f172a"}" />`;
    }
  }

  const sttStr = String(studentId).padStart(2, "0");
  const label = className
    ? `#${sttStr} • ${escapeSvgText(studentName)} (${escapeSvgText(className)})`
    : `#${sttStr} • ${escapeSvgText(studentName)}`;

  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${cardSize} ${cardSize}" width="${cardSize}" height="${cardSize}" class="student-card-svg font-sans">
      <rect width="${cardSize}" height="${cardSize}" fill="#ffffff" stroke="#cbd5e1" stroke-width="2" rx="12" />
      
      <!-- Top: A -->
      <g transform="translate(${cardSize / 2}, 22)">
        <text text-anchor="middle" font-size="15" font-weight="900" fill="#2563eb">▲ A</text>
      </g>
      <!-- Right: B -->
      <g transform="translate(${cardSize - 20}, ${cardSize / 2}) rotate(90)">
        <text text-anchor="middle" font-size="15" font-weight="900" fill="#16a34a">▲ B</text>
      </g>
      <!-- Bottom: C -->
      <g transform="translate(${cardSize / 2}, ${cardSize - 10}) rotate(180)">
        <text text-anchor="middle" font-size="15" font-weight="900" fill="#d97706">▲ C</text>
      </g>
      <!-- Left: D -->
      <g transform="translate(20, ${cardSize / 2}) rotate(-90)">
        <text text-anchor="middle" font-size="15" font-weight="900" fill="#dc2626">▲ D</text>
      </g>

      <!-- Center 6x6 ArUco Marker -->
      <g>
        ${cellsSvg}
      </g>

      <!-- Student Roster Info Tag -->
      <text x="${cardSize / 2}" y="${cardSize - 25}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#475569">
        ${label}
      </text>
    </svg>
  `.trim();
}

export interface DecodedCardResult {
  studentId: number;
  choice: "A" | "B" | "C" | "D";
  distance: number;
  bbox?: { x: number; y: number; width: number; height: number };
}

const ROTATION_CHOICES: ("A" | "B" | "C" | "D")[] = ["A", "B", "C", "D"];

/**
 * Matches an observed 6x6 binary grid (0 = black, 1 = white) against the 50 student card patterns
 * across all 4 rotations (0=A, 90°=B, 180°=C, 270°=D).
 * Since minimum Hamming distance across all 50x4 patterns is >= 3, allowing maxHammingDistance = 1
 * guarantees zero false cross-collisions even under 1-bit glare/shadow error.
 */
export function matchCardMatrix(
  grid6x6: number[][],
  maxHammingDistance = 1
): DecodedCardResult | null {
  if (grid6x6.length !== 6 || grid6x6.some((row) => row.length !== 6)) return null;

  let borderErrors = 0;
  for (let i = 0; i < 6; i++) {
    if (grid6x6[0][i] !== 0) borderErrors++;
    if (grid6x6[5][i] !== 0) borderErrors++;
    if (i > 0 && i < 5) {
      if (grid6x6[i][0] !== 0) borderErrors++;
      if (grid6x6[i][5] !== 0) borderErrors++;
    }
  }
  if (borderErrors > 3) return null;

  let best: DecodedCardResult | null = null;

  for (let id = 1; id <= ARUCO_4X4_PATTERNS.length; id++) {
    let candidate = getCardMatrix(id);
    for (let rot = 0; rot < 4; rot++) {
      let dist = 0;
      for (let r = 1; r <= 4; r++) {
        for (let c = 1; c <= 4; c++) {
          if (grid6x6[r][c] !== candidate[r][c]) dist++;
        }
      }
      if (dist <= maxHammingDistance && (!best || dist < best.distance)) {
        best = {
          studentId: id,
          choice: ROTATION_CHOICES[rot],
          distance: dist,
        };
        if (dist === 0) return best;
      }
      candidate = rotateMatrix90(candidate);
    }
  }

  return best;
}

/**
 * Samples a 6x6 binary matrix from an RGBA image patch using local mean adaptive thresholding.
 */
export function decodeRgbaPatchTo6x6(
  rgba: Uint8ClampedArray | number[],
  width: number,
  height: number
): number[][] {
  return decodeGraySubRectTo6x6(
    rgbaToGray(rgba, width, height),
    width,
    height,
    0,
    0,
    width,
    height
  );
}

function rgbaToGray(rgba: Uint8ClampedArray | number[], width: number, height: number): Float32Array {
  const gray = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    gray[i] = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
  }
  return gray;
}

function decodeGraySubRectTo6x6(
  gray: Float32Array,
  imgW: number,
  imgH: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): number[][] {
  let sumAll = 0;
  let totalPixels = 0;
  const xEnd = Math.min(imgW, rx + rw);
  const yEnd = Math.min(imgH, ry + rh);
  for (let y = Math.max(0, ry); y < yEnd; y++) {
    const rowOff = y * imgW;
    for (let x = Math.max(0, rx); x < xEnd; x++) {
      sumAll += gray[rowOff + x];
      totalPixels++;
    }
  }
  const threshold = totalPixels > 0 ? sumAll / totalPixels : 128;

  const grid: number[][] = Array.from({ length: 6 }, () => Array(6).fill(0));
  const cellW = rw / 6;
  const cellH = rh / 6;

  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const x0 = Math.floor(rx + (c + 0.22) * cellW);
      const x1 = Math.max(x0 + 1, Math.floor(rx + (c + 0.78) * cellW));
      const y0 = Math.floor(ry + (r + 0.22) * cellH);
      const y1 = Math.max(y0 + 1, Math.floor(ry + (r + 0.78) * cellH));
      let cellSum = 0;
      let count = 0;
      for (let y = Math.max(0, y0); y < y1 && y < imgH; y++) {
        const rowOff = y * imgW;
        for (let x = Math.max(0, x0); x < x1 && x < imgW; x++) {
          cellSum += gray[rowOff + x];
          count++;
        }
      }
      const cellMean = count > 0 ? cellSum / count : 0;
      grid[r][c] = cellMean > threshold ? 1 : 0;
    }
  }
  return grid;
}

/**
 * Multi-card classroom detector:
 * Uses integral-image adaptive binarization + connected dark-frame bounding-box finder
 * so a single 720p/1080p sweep detects multiple Plickers cards simultaneously across the frame.
 */
export function detectCardsInFrame(
  rgba: Uint8ClampedArray | number[],
  width: number,
  height: number
): DecodedCardResult[] {
  if (width < 24 || height < 24) return [];
  const gray = rgbaToGray(rgba, width, height);

  // 1. Integral image for O(1) local window average thresholding
  const stride = width + 1;
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    for (let x = 0; x < width; x++) {
      rowSum += gray[y * width + x];
      integral[(y + 1) * stride + (x + 1)] = integral[y * stride + (x + 1)] + rowSum;
    }
  }

  const winR = Math.max(8, Math.floor(Math.min(width, height) / 16));
  const darkMask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - winR);
    const y1 = Math.min(height, y + winR + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - winR);
      const x1 = Math.min(width, x + winR + 1);
      const area = (x1 - x0) * (y1 - y0);
      const sum =
        integral[y1 * stride + x1] -
        integral[y0 * stride + x1] -
        integral[y1 * stride + x0] +
        integral[y0 * stride + x0];
      const localMean = sum / area;
      // Pixel is dark if noticeably darker than local neighborhood
      if (gray[y * width + x] < localMean - 12) {
        darkMask[y * width + x] = 1;
      }
    }
  }

  // 2. Connected components over dark pixels (the continuous 1-cell black outer border of each 6x6 ArUco card forms 1 connected component!)
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  const minSide = Math.max(18, Math.floor(Math.min(width, height) * 0.04));
  const maxSide = Math.floor(Math.min(width, height) * 0.92);

  const detectedByStudent = new Map<number, DecodedCardResult>();

  for (let startY = 0; startY < height; startY += 2) {
    for (let startX = 0; startX < width; startX += 2) {
      const startIdx = startY * width + startX;
      if (!darkMask[startIdx] || visited[startIdx]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = startIdx;
      visited[startIdx] = 1;

      let minX = startX;
      let maxX = startX;
      let minY = startY;
      let maxY = startY;

      while (head < tail) {
        const curr = queue[head++];
        const cy = Math.floor(curr / width);
        const cx = curr - cy * width;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        // 4-neighbor expansion
        if (cx > 0) {
          const n = curr - 1;
          if (darkMask[n] && !visited[n]) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
        if (cx + 1 < width) {
          const n = curr + 1;
          if (darkMask[n] && !visited[n]) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
        if (cy > 0) {
          const n = curr - width;
          if (darkMask[n] && !visited[n]) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
        if (cy + 1 < height) {
          const n = curr + width;
          if (darkMask[n] && !visited[n]) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      if (bw < minSide || bh < minSide || bw > maxSide || bh > maxSide) continue;

      const aspect = bw / bh;
      if (aspect < 0.65 || aspect > 1.5) continue;

      const grid6x6 = decodeGraySubRectTo6x6(gray, width, height, minX, minY, bw, bh);
      const match = matchCardMatrix(grid6x6, 1);
      if (match) {
        const prev = detectedByStudent.get(match.studentId);
        if (!prev || match.distance < prev.distance) {
          detectedByStudent.set(match.studentId, {
            ...match,
            bbox: { x: minX, y: minY, width: bw, height: bh },
          });
        }
      }
    }
  }

  // Fallback: also test full frame if a tightly cropped single-card patch was passed
  if (detectedByStudent.size === 0 && Math.abs(width - height) <= width * 0.25) {
    const fullGrid = decodeGraySubRectTo6x6(gray, width, height, 0, 0, width, height);
    const single = matchCardMatrix(fullGrid, 1);
    if (single) {
      detectedByStudent.set(single.studentId, {
        ...single,
        bbox: { x: 0, y: 0, width, height },
      });
    }
  }

  return Array.from(detectedByStudent.values()).sort((a, b) => a.studentId - b.studentId);
}
