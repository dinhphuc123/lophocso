/**
 * Canonical A4 OMR Answer Sheet Geometry (`800 x 1120` px coordinate system)
 * Shared 1-to-1 between:
 *  1. Printable A4 SVG Answer Sheet (`generateOmrSheetSvg`)
 *  2. Offline Homography Computer Vision Scanner (`omr-vision.ts`)
 *  3. Synthetic Perspective Test Generator (`tests/omr-vision.test.ts`)
 *
 * Layout sections inside the 4 corner fiducial squares:
 *  - Corner Fiducials (32x32 solid black squares centered at (40,40), (760,40), (760,1080), (40,1080))
 *  - Header Band (y = 55..235):
 *      • Student STT (2 digits: Tens 0..5, Units 0..9 -> 01..50)
 *      • Exam Code (1-of-4 bubbles: 101, 102, 103, 104)
 *  - Part I (y = 265..555): 12 Multiple Choice questions (2 columns x 6 rows, A/B/C/D)
 *  - Part II (y = 590..785): 4 True/False questions (4 columns Q1..Q4, rows a/b/c/d with Đ/S)
 *  - Part III (y = 820..1055): 6 Short Answer grids (6 blocks Q1..Q6, 4 columns x 12 symbols `-, ., 0..9`)
 */

export const OMR_CANONICAL_W = 800;
export const OMR_CANONICAL_H = 1120;
export const OMR_FIDUCIAL_SIZE = 32;
export const OMR_BUBBLE_RADIUS = 7.5;

export const OMR_FIDUCIAL_CENTERS = {
  topLeft: { x: 40, y: 40 },
  topRight: { x: 760, y: 40 },
  bottomRight: { x: 760, y: 1080 },
  bottomLeft: { x: 40, y: 1080 },
} as const;

export const OMR_EXAM_CODES = ["101", "102", "103", "104"] as const;
export const OMR_SA_SYMBOLS = ["-", ".", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

export interface BubblePoint {
  x: number;
  y: number;
  r: number;
  label: string;
}

/** Student STT 2-digit bubble coordinates: tens (0..5), units (0..9) */
export function getSttBubbleCoords(): {
  tens: Array<BubblePoint & { digit: number }>;
  units: Array<BubblePoint & { digit: number }>;
} {
  const tens = Array.from({ length: 6 }, (_, d) => ({
    digit: d,
    label: String(d),
    x: 470,
    y: 96 + d * 21,
    r: OMR_BUBBLE_RADIUS,
  }));
  const units = Array.from({ length: 10 }, (_, d) => ({
    digit: d,
    label: String(d),
    x: 515 + (d >= 5 ? 28 : 0),
    y: 96 + (d % 5) * 24,
    r: OMR_BUBBLE_RADIUS,
  }));
  return { tens, units };
}

/** Exam Code bubbles: 101, 102, 103, 104 */
export function getExamCodeBubbleCoords(): Array<BubblePoint & { code: string }> {
  return OMR_EXAM_CODES.map((code, idx) => ({
    code,
    label: code,
    x: 650,
    y: 104 + idx * 28,
    r: OMR_BUBBLE_RADIUS,
  }));
}

/** Part I: 12 Multiple Choice questions (Q1..Q6 left col, Q7..Q12 right col) */
export function getPart1BubbleCoords(): Record<
  number,
  Record<"A" | "B" | "C" | "D", BubblePoint>
> {
  const out: Record<number, Record<"A" | "B" | "C" | "D", BubblePoint>> = {};
  const opts: ("A" | "B" | "C" | "D")[] = ["A", "B", "C", "D"];

  for (let q = 1; q <= 12; q++) {
    const col = q <= 6 ? 0 : 1;
    const row = (q - 1) % 6;
    const baseX = col === 0 ? 155 : 515;
    const y = 312 + row * 38;
    const rowMap = {} as Record<"A" | "B" | "C" | "D", BubblePoint>;
    opts.forEach((opt, oIdx) => {
      rowMap[opt] = {
        x: baseX + oIdx * 48,
        y,
        r: OMR_BUBBLE_RADIUS,
        label: opt,
      };
    });
    out[q] = rowMap;
  }
  return out;
}

/** Part II: 4 True/False questions (Q1..Q4 across, sub-items a,b,c,d down, Đ / S bubbles) */
export function getPart2BubbleCoords(): Record<
  number,
  Record<"a" | "b" | "c" | "d", { trueBubble: BubblePoint; falseBubble: BubblePoint }>
> {
  const out: Record<
    number,
    Record<"a" | "b" | "c" | "d", { trueBubble: BubblePoint; falseBubble: BubblePoint }>
  > = {};
  const subs: ("a" | "b" | "c" | "d")[] = ["a", "b", "c", "d"];

  for (let q = 1; q <= 4; q++) {
    const baseX = 95 + (q - 1) * 168;
    const qMap = {} as Record<
      "a" | "b" | "c" | "d",
      { trueBubble: BubblePoint; falseBubble: BubblePoint }
    >;
    subs.forEach((sub, sIdx) => {
      const y = 642 + sIdx * 34;
      qMap[sub] = {
        trueBubble: { x: baseX + 52, y, r: OMR_BUBBLE_RADIUS, label: "Đ" },
        falseBubble: { x: baseX + 94, y, r: OMR_BUBBLE_RADIUS, label: "S" },
      };
    });
    out[q] = qMap;
  }
  return out;
}

/** Part III: 6 Short Answer blocks, each has 4 character columns x 12 symbol rows (`-`, `.`, `0`..`9`) */
export function getPart3BubbleCoords(): Record<
  number,
  Array<Array<BubblePoint & { symbol: string }>>
> {
  const out: Record<number, Array<Array<BubblePoint & { symbol: string }>>> = {};
  for (let q = 1; q <= 6; q++) {
    const blockX = 72 + (q - 1) * 112;
    const cols: Array<Array<BubblePoint & { symbol: string }>> = [];
    for (let c = 0; c < 4; c++) {
      const x = blockX + 18 + c * 22;
      const colBubbles = OMR_SA_SYMBOLS.map((sym, rIdx) => ({
        symbol: sym,
        label: sym,
        x,
        y: 862 + rIdx * 16.5,
        r: 5.8,
      }));
      cols.push(colBubbles);
    }
    out[q] = cols;
  }
  return out;
}

/**
 * Generates a print-ready A4 SVG string matching the exact canonical coordinates above,
 * including the 4 solid black corner fiducials for Homography alignment.
 */
export function generateOmrSheetSvg(opts?: {
  examTitle?: string;
  className?: string;
}): string {
  const title = (opts?.examTitle || "BÀI KIỂM TRA ĐỊNH KỲ MÔN TOÁN THPT").replace(/[<>&"]/g, "");
  const cls = (opts?.className || "........").replace(/[<>&"]/g, "");

  const fHalf = OMR_FIDUCIAL_SIZE / 2;
  const fiducialsSvg = Object.values(OMR_FIDUCIAL_CENTERS)
    .map(
      (c) =>
        `<rect x="${c.x - fHalf}" y="${c.y - fHalf}" width="${OMR_FIDUCIAL_SIZE}" height="${OMR_FIDUCIAL_SIZE}" fill="#000000" />`
    )
    .join("\n");

  const stt = getSttBubbleCoords();
  const codes = getExamCodeBubbleCoords();
  const p1 = getPart1BubbleCoords();
  const p2 = getPart2BubbleCoords();
  const p3 = getPart3BubbleCoords();

  const drawBubble = (b: BubblePoint, fontSize = 8.5) =>
    `<g><circle cx="${b.x}" cy="${b.y}" r="${b.r}" fill="#ffffff" stroke="#334155" stroke-width="1.2"/><text x="${b.x}" y="${b.y + fontSize * 0.35}" text-anchor="middle" font-size="${fontSize}" font-weight="700" fill="#475569">${b.label}</text></g>`;

  const sttSvg = [
    ...stt.tens.map((b) => drawBubble(b)),
    ...stt.units.map((b) => drawBubble(b)),
  ].join("");

  const codeSvg = codes
    .map(
      (b) =>
        `<g><text x="${b.x - 32}" y="${b.y + 4}" font-size="10" font-weight="700" fill="#0f172a">${b.code}</text><circle cx="${b.x}" cy="${b.y}" r="${b.r}" fill="#ffffff" stroke="#334155" stroke-width="1.2"/></g>`
    )
    .join("");

  let p1Svg = "";
  for (let q = 1; q <= 12; q++) {
    const first = p1[q].A;
    p1Svg += `<text x="${first.x - 36}" y="${first.y + 4}" font-size="11" font-weight="800" fill="#0f172a">Câu ${q}</text>`;
    (["A", "B", "C", "D"] as const).forEach((k) => {
      p1Svg += drawBubble(p1[q][k], 9);
    });
  }

  let p2Svg = "";
  for (let q = 1; q <= 4; q++) {
    const first = p2[q].a.trueBubble;
    p2Svg += `<text x="${first.x - 42}" y="618" font-size="11" font-weight="800" fill="#0f172a">Câu ${q} (Đ / S)</text>`;
    (["a", "b", "c", "d"] as const).forEach((sub) => {
      const row = p2[q][sub];
      p2Svg += `<text x="${row.trueBubble.x - 28}" y="${row.trueBubble.y + 4}" font-size="10.5" font-weight="700" fill="#1e293b">${sub})</text>`;
      p2Svg += drawBubble(row.trueBubble, 8.5);
      p2Svg += drawBubble(row.falseBubble, 8.5);
    });
  }

  let p3Svg = "";
  for (let q = 1; q <= 6; q++) {
    const cols = p3[q];
    const x0 = cols[0][0].x - 14;
    p3Svg += `<rect x="${x0}" y="832" width="96" height="222" rx="6" fill="none" stroke="#cbd5e1" stroke-width="1"/>`;
    p3Svg += `<text x="${x0 + 48}" y="846" text-anchor="middle" font-size="10" font-weight="800" fill="#0f172a">Câu ${q}</text>`;
    cols.forEach((col) => {
      col.forEach((b) => {
        p3Svg += drawBubble(b, 7);
      });
    });
  }

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${OMR_CANONICAL_W} ${OMR_CANONICAL_H}" width="100%" class="omr-a4-svg font-sans bg-white">
  <rect width="${OMR_CANONICAL_W}" height="${OMR_CANONICAL_H}" fill="#ffffff"/>
  ${fiducialsSvg}

  <!-- Header -->
  <rect x="68" y="58" width="355" height="168" rx="8" fill="none" stroke="#94a3b8" stroke-width="1.2"/>
  <text x="82" y="82" font-size="13" font-weight="900" fill="#0f172a">PHIẾU TRẢ LỜI TRẮC NGHIỆM CHUẨN 2025</text>
  <text x="82" y="102" font-size="10" font-weight="700" fill="#334155">${title}</text>
  <text x="82" y="130" font-size="10.5" fill="#1e293b">Họ và tên: ...........................................................</text>
  <text x="82" y="156" font-size="10.5" fill="#1e293b">Lớp: ${cls}          STT danh sách lớp (01–50): .......</text>
  <text x="82" y="182" font-size="9.5" fill="#475569">Lưu ý: Tô kín ô tròn bằng bút chì đen 2B, không gạch chéo.</text>
  <text x="82" y="204" font-size="9.5" font-weight="700" fill="#dc2626">Giữ sạch 4 ô vuông đen định vị ở 4 góc phiếu!</text>

  <!-- STT Box -->
  <rect x="438" y="58" width="136" height="168" rx="8" fill="none" stroke="#94a3b8" stroke-width="1.2"/>
  <text x="506" y="76" text-anchor="middle" font-size="10" font-weight="800" fill="#0f172a">STT HỌC SINH (01-50)</text>
  <text x="470" y="86" text-anchor="middle" font-size="8" fill="#64748b">Chục</text>
  <text x="529" y="86" text-anchor="middle" font-size="8" fill="#64748b">Đơn vị</text>
  ${sttSvg}

  <!-- Exam Code Box -->
  <rect x="588" y="58" width="144" height="168" rx="8" fill="none" stroke="#94a3b8" stroke-width="1.2"/>
  <text x="660" y="78" text-anchor="middle" font-size="10" font-weight="800" fill="#0f172a">MÃ ĐỀ THI</text>
  ${codeSvg}

  <!-- Part I -->
  <rect x="68" y="246" width="664" height="295" rx="8" fill="none" stroke="#94a3b8" stroke-width="1.2"/>
  <text x="84" y="268" font-size="11.5" font-weight="900" fill="#1d4ed8">PHẦN I. TRẮC NGHIỆM 4 PHƯƠNG ÁN (12 câu — Mỗi câu chọn 1 đáp án)</text>
  ${p1Svg}

  <!-- Part II -->
  <rect x="68" y="558" width="664" height="226" rx="8" fill="none" stroke="#94a3b8" stroke-width="1.2"/>
  <text x="84" y="580" font-size="11.5" font-weight="900" fill="#1d4ed8">PHẦN II. TRẮC NGHIỆM ĐÚNG / SAI (4 câu — Tô Đ hoặc S cho từng ý a, b, c, d)</text>
  ${p2Svg}

  <!-- Part III -->
  <rect x="60" y="800" width="680" height="262" rx="8" fill="none" stroke="#94a3b8" stroke-width="1.2"/>
  <text x="76" y="820" font-size="11.5" font-weight="900" fill="#1d4ed8">PHẦN III. TRẢ LỜI NGẮN (6 câu — Tô từ trái sang phải dấu '-', dấu '.' và chữ số)</text>
  ${p3Svg}
</svg>`.trim();
}
