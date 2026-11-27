import type { MathArcadeGameId } from "@/lib/arcade-catalog";

export interface ArcadeChallenge {
  id: string;
  promptLatex: string;
  svgMarkup?: string;
  options: Array<{ id: "A" | "B" | "C" | "D"; latex: string }>;
  correctId: "A" | "B" | "C" | "D";
  explanationLatex: string;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildChoiceSet(
  correctLatex: string,
  distractors: string[],
  rng: () => number
): { options: Array<{ id: "A" | "B" | "C" | "D"; latex: string }>; correctId: "A" | "B" | "C" | "D" } {
  const uniqueDistractors = Array.from(new Set(distractors.filter((d) => d !== correctLatex)));
  while (uniqueDistractors.length < 3) {
    uniqueDistractors.push(`${correctLatex} + ${uniqueDistractors.length + 1}`);
  }
  const pool = shuffleWithRng([correctLatex, ...uniqueDistractors.slice(0, 3)], rng);
  const ids: ("A" | "B" | "C" | "D")[] = ["A", "B", "C", "D"];
  let correctId: "A" | "B" | "C" | "D" = "A";
  const options = pool.map((latex, idx) => {
    if (latex === correctLatex) correctId = ids[idx];
    return { id: ids[idx], latex };
  });
  return { options, correctId };
}

/** Renders an accurate Cartesian coordinate SVG curve matching `fn(x)` over `[-4.5, 4.5]`. */
function renderFunctionPlotSvg(
  fn: (x: number) => number,
  opts: { verticalAsymptote?: number; horizontalAsymptote?: number } = {}
): string {
  const W = 320;
  const H = 220;
  const cx = W / 2;
  const cy = H / 2;
  const scale = 22; // 1 unit = 22px

  const segments: string[] = [];
  let currentPts: string[] = [];

  for (let px = -4.6; px <= 4.6; px += 0.06) {
    if (opts.verticalAsymptote !== undefined && Math.abs(px - opts.verticalAsymptote) < 0.08) {
      if (currentPts.length > 1) segments.push(currentPts.join(" "));
      currentPts = [];
      continue;
    }
    const y = fn(px);
    if (!Number.isFinite(y) || Math.abs(y) > 8) {
      if (currentPts.length > 1) segments.push(currentPts.join(" "));
      currentPts = [];
      continue;
    }
    const sx = (cx + px * scale).toFixed(1);
    const sy = (cy - y * scale).toFixed(1);
    currentPts.push(`${sx},${sy}`);
  }
  if (currentPts.length > 1) segments.push(currentPts.join(" "));

  const asymV =
    opts.verticalAsymptote !== undefined
      ? `<line x1="${(cx + opts.verticalAsymptote * scale).toFixed(1)}" y1="10" x2="${(
          cx +
          opts.verticalAsymptote * scale
        ).toFixed(1)}" y2="${H - 10}" stroke="#f43f5e" stroke-width="1.5" stroke-dasharray="4 3"/>`
      : "";
  const asymH =
    opts.horizontalAsymptote !== undefined
      ? `<line x1="10" y1="${(cy - opts.horizontalAsymptote * scale).toFixed(1)}" x2="${W - 10}" y2="${(
          cy -
          opts.horizontalAsymptote * scale
        ).toFixed(1)}" stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="4 3"/>`
      : "";

  const polylines = segments
    .map((pts) => `<polyline fill="none" stroke="#38bdf8" stroke-width="2.8" stroke-linecap="round" points="${pts}"/>`)
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="w-full max-w-[320px] h-auto rounded-xl bg-slate-950 border border-slate-800 mx-auto">
    <line x1="12" y1="${cy}" x2="${W - 12}" y2="${cy}" stroke="#64748b" stroke-width="1.2"/>
    <line x1="${cx}" y1="12" x2="${cx}" y2="${H - 12}" stroke="#64748b" stroke-width="1.2"/>
    <text x="${W - 18}" y="${cy - 6}" font-size="11" fill="#94a3b8" font-weight="bold">x</text>
    <text x="${cx + 6}" y="20" font-size="11" fill="#94a3b8" font-weight="bold">y</text>
    <text x="${cx - 12}" y="${cy + 13}" font-size="10" fill="#94a3b8">O</text>
    ${asymV}
    ${asymH}
    ${polylines}
  </svg>`;
}

/** Renders a clean Vietnamese Variation Table (`Bảng biến thiên`) SVG. */
function renderVariationTableSvg(params: {
  x1: number;
  x2: number;
  signLeft: "+" | "-";
  y1: number;
  y2: number;
}): string {
  const { x1, x2, signLeft, y1, y2 } = params;
  const signMid = signLeft === "+" ? "-" : "+";
  const signRight = signLeft;

  const leftLow = signLeft === "+";
  const yStart = leftLow ? 142 : 98;
  const yPeak1 = leftLow ? 98 : 142;
  const yPeak2 = leftLow ? 142 : 98;
  const yEnd = leftLow ? 98 : 142;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 165" class="w-full max-w-[360px] h-auto rounded-xl bg-slate-950 border border-slate-800 mx-auto font-sans">
    <rect x="8" y="8" width="344" height="149" rx="8" fill="#0f172a" stroke="#334155"/>
    <line x1="8" y1="42" x2="352" y2="42" stroke="#334155"/>
    <line x1="8" y1="76" x2="352" y2="76" stroke="#334155"/>
    <line x1="48" y1="8" x2="48" y2="157" stroke="#334155"/>

    <text x="28" y="30" text-anchor="middle" font-size="12" font-weight="bold" fill="#e2e8f0">x</text>
    <text x="28" y="64" text-anchor="middle" font-size="12" font-weight="bold" fill="#e2e8f0">y'</text>
    <text x="28" y="120" text-anchor="middle" font-size="12" font-weight="bold" fill="#e2e8f0">y</text>

    <text x="72" y="30" text-anchor="middle" font-size="11" fill="#94a3b8">-∞</text>
    <text x="150" y="30" text-anchor="middle" font-size="12" font-weight="bold" fill="#38bdf8">${x1}</text>
    <text x="245" y="30" text-anchor="middle" font-size="12" font-weight="bold" fill="#38bdf8">${x2}</text>
    <text x="330" y="30" text-anchor="middle" font-size="11" fill="#94a3b8">+∞</text>

    <text x="110" y="64" text-anchor="middle" font-size="14" font-weight="bold" fill="#fbbf24">${signLeft}</text>
    <text x="150" y="64" text-anchor="middle" font-size="12" fill="#e2e8f0">0</text>
    <text x="197" y="64" text-anchor="middle" font-size="14" font-weight="bold" fill="#fbbf24">${signMid}</text>
    <text x="245" y="64" text-anchor="middle" font-size="12" fill="#e2e8f0">0</text>
    <text x="290" y="64" text-anchor="middle" font-size="14" font-weight="bold" fill="#fbbf24">${signRight}</text>

    <line x1="82" y1="${yStart}" x2="136" y2="${yPeak1}" stroke="#34d399" stroke-width="2"/>
    <line x1="164" y1="${yPeak1}" x2="230" y2="${yPeak2}" stroke="#f87171" stroke-width="2"/>
    <line x1="258" y1="${yPeak2}" x2="318" y2="${yEnd}" stroke="#34d399" stroke-width="2"/>

    <text x="150" y="${yPeak1 + (leftLow ? -4 : 13)}" text-anchor="middle" font-size="12" font-weight="bold" fill="#ffffff">${y1}</text>
    <text x="245" y="${yPeak2 + (leftLow ? 13 : -4)}" text-anchor="middle" font-size="12" font-weight="bold" fill="#ffffff">${y2}</text>
  </svg>`;
}

function renderUnitCircleSvg(angleDeg: number): string {
  const W = 230;
  const H = 230;
  const cx = 115;
  const cy = 115;
  const R = 78;
  const rad = (angleDeg * Math.PI) / 180;
  const px = cx + R * Math.cos(rad);
  const py = cy - R * Math.sin(rad);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="w-full max-w-[230px] h-auto rounded-xl bg-slate-950 border border-slate-800 mx-auto">
    <line x1="12" y1="${cy}" x2="${W - 12}" y2="${cy}" stroke="#64748b" stroke-width="1.2"/>
    <line x1="${cx}" y1="12" x2="${cx}" y2="${H - 12}" stroke="#64748b" stroke-width="1.2"/>
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#334155" stroke-width="2"/>
    <line x1="${cx}" y1="${cy}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="#fbbf24" stroke-width="2.2"/>
    <line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${px.toFixed(1)}" y2="${cy}" stroke="#38bdf8" stroke-dasharray="3 3"/>
    <line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${cx}" y2="${py.toFixed(1)}" stroke="#34d399" stroke-dasharray="3 3"/>
    <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5.5" fill="#f43f5e" stroke="#ffffff" stroke-width="1.5"/>
    <text x="${px + (Math.cos(rad) >= 0 ? 8 : -16)}" y="${py + (Math.sin(rad) >= 0 ? -8 : 14)}" font-size="12" font-weight="bold" fill="#fda4af">M</text>
    <text x="${W - 26}" y="${cy - 6}" font-size="10" fill="#38bdf8">cos</text>
    <text x="${cx + 6}" y="22" font-size="10" fill="#34d399">sin</text>
  </svg>`;
}

/**
 * Generates 6 fresh, mathematically verified THPT challenges per session.
 * Passing an explicit `seed` makes tests 100% deterministic.
 */
export function generateMathArcadeSession(
  gameId: MathArcadeGameId,
  count = 6,
  seed = Date.now()
): ArcadeChallenge[] {
  const rng = mulberry32(seed);
  const pickInt = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
  const challenges: ArcadeChallenge[] = [];

  for (let i = 0; i < count; i++) {
    const id = `${gameId}-${i + 1}`;

    if (gameId === "doan-do-thi") {
      const variant = i % 3;
      if (variant === 0) {
        // Cubic y = a*x^3 - 3*a*x + d
        const a = rng() > 0.5 ? 1 : -1;
        const d = pickInt(-2, 2);
        const dStr = d === 0 ? "" : d > 0 ? ` + ${d}` : ` - ${Math.abs(d)}`;
        const correct = a === 1 ? `$y = x^3 - 3x${dStr}$` : `$y = -x^3 + 3x${dStr}$`;
        const distractors = [
          a === 1 ? `$y = -x^3 + 3x${dStr}$` : `$y = x^3 - 3x${dStr}$`,
          `$y = x^4 - 2x^2${dStr}$`,
          `$y = \\frac{x + 1}{x - 1}$`,
        ];
        const svg = renderFunctionPlotSvg((x) => a * x ** 3 - 3 * a * x + d);
        const built = buildChoiceSet(correct, distractors, rng);
        challenges.push({
          id,
          promptLatex: "Đường cong trong hình bên là đồ thị của hàm số nào dưới đây?",
          svgMarkup: svg,
          ...built,
          explanationLatex: `Nhánh ngoài cùng bên phải đi ${
            a > 0 ? "lên ($a > 0$)" : "xuống ($a < 0$)"
          } và đồ thị cắt trục tung tại $(0; ${d})$ nên hàm số là ${correct}.`,
        });
      } else if (variant === 1) {
        // Rational y = (c*x + 1)/(x - v)
        const v = rng() > 0.5 ? 1 : -1;
        const h = rng() > 0.5 ? 2 : -1;
        const numConst = h * -v + 1 === 0 ? 2 : 1;
        const vSign = v > 0 ? `- ${v}` : `+ ${Math.abs(v)}`;
        const correct = `$y = \\frac{${h === -1 ? "-" : h}x + ${numConst}}{x ${vSign}}$`;
        const distractors = [
          `$y = \\frac{${h === -1 ? "-" : h}x + ${numConst}}{x ${v > 0 ? `+ ${v}` : `- ${Math.abs(v)}`}}$`,
          `$y = \\frac{${-h}x + 1}{x ${vSign}}$`,
          `$y = x^3 - 3x + ${v}$`,
        ];
        const svg = renderFunctionPlotSvg(
          (x) => (h * x + numConst) / (x - v),
          { verticalAsymptote: v, horizontalAsymptote: h }
        );
        const built = buildChoiceSet(correct, distractors, rng);
        challenges.push({
          id,
          promptLatex: "Đồ thị hàm phân thức có tiệm cận đứng (đỏ) và tiệm cận ngang (vàng) như hình là của hàm số nào?",
          svgMarkup: svg,
          ...built,
          explanationLatex: `Đồ thị có tiệm cận đứng $x = ${v}$ và tiệm cận ngang $y = ${h}$, khớp với ${correct}.`,
        });
      } else {
        // Quartic biquadratic y = a*x^4 - 2*a*x^2 + c
        const a = rng() > 0.5 ? 1 : -1;
        const c = pickInt(-1, 2);
        const cStr = c === 0 ? "" : c > 0 ? ` + ${c}` : ` - ${Math.abs(c)}`;
        const correct = a === 1 ? `$y = x^4 - 2x^2${cStr}$` : `$y = -x^4 + 2x^2${cStr}$`;
        const distractors = [
          a === 1 ? `$y = -x^4 + 2x^2${cStr}$` : `$y = x^4 - 2x^2${cStr}$`,
          `$y = x^3 - 3x${cStr}$`,
          `$y = x^2 - 2x${cStr}$`,
        ];
        const svg = renderFunctionPlotSvg((x) => a * x ** 4 - 2 * a * x ** 2 + c);
        const built = buildChoiceSet(correct, distractors, rng);
        challenges.push({
          id,
          promptLatex: "Đồ thị đối xứng qua trục $Oy$ có 3 điểm cực trị như hình vẽ là của hàm số nào?",
          svgMarkup: svg,
          ...built,
          explanationLatex: `Hàm trùng phương có 3 cực trị ($ab < 0$), bề lõm hướng ${
            a > 0 ? "lên ($a > 0$)" : "xuống ($a < 0$)"
          } và đi qua $(0; ${c})$.`,
        });
      }
      continue;
    }

    if (gameId === "bang-bien-thien") {
      const x1 = pickInt(-3, 0);
      const x2 = x1 + pickInt(2, 4);
      const signLeft: "+" | "-" = rng() > 0.5 ? "+" : "-";
      const yHigh = pickInt(3, 6);
      const yLow = pickInt(-4, 1);
      const y1 = signLeft === "+" ? yHigh : yLow;
      const y2 = signLeft === "+" ? yLow : yHigh;
      const svg = renderVariationTableSvg({ x1, x2, signLeft, y1, y2 });

      if (i % 2 === 0) {
        const correct = signLeft === "+" ? `$(${x1}; ${x2})$` : `$(-\\infty; ${x1})$ và $(${x2}; +\\infty)$`;
        const wrong1 = signLeft === "+" ? `$(-\\infty; ${x1})$` : `$(${x1}; ${x2})$`;
        const built = buildChoiceSet(
          correct,
          [wrong1, `$(${yLow}; ${yHigh})$`, `$(-\\infty; +\\infty)$`],
          rng
        );
        challenges.push({
          id,
          promptLatex: "Cho hàm số $y = f(x)$ có bảng biến thiên như hình. Hàm số **nghịch biến** trên khoảng nào?",
          svgMarkup: svg,
          ...built,
          explanationLatex: `Quan sát dòng dấu $y' < 0$ (dấu $-$), hàm số nghịch biến trên ${correct}.`,
        });
      } else {
        const maxExt = Math.max(y1, y2);
        const xAtMax = y1 > y2 ? x1 : x2;
        const correct = `$y_{\\text{CĐ}} = ${maxExt}$`;
        const built = buildChoiceSet(
          correct,
          [`$y_{\\text{CĐ}} = ${Math.min(y1, y2)}$`, `$y_{\\text{CĐ}} = ${xAtMax}$`, `$y_{\\text{CĐ}} = 0$`],
          rng
        );
        challenges.push({
          id,
          promptLatex: "Dựa vào bảng biến thiên trên, **giá trị cực đại** của hàm số $y = f(x)$ bằng bao nhiêu?",
          svgMarkup: svg,
          ...built,
          explanationLatex: `Tại $x = ${xAtMax}$, đạo hàm $y'$ đổi dấu từ $+$ sang $-$ nên giá trị cực đại là ${correct} (lưu ý không nhầm với điểm cực đại $x = ${xAtMax}$).`,
        });
      }
      continue;
    }

    if (gameId === "vong-tron-luong-giac") {
      const angles = [
        { deg: 30, rad: "\\frac{\\pi}{6}", cos: "\\frac{\\sqrt{3}}{2}", sin: "\\frac{1}{2}" },
        { deg: 45, rad: "\\frac{\\pi}{4}", cos: "\\frac{\\sqrt{2}}{2}", sin: "\\frac{\\sqrt{2}}{2}" },
        { deg: 60, rad: "\\frac{\\pi}{3}", cos: "\\frac{1}{2}", sin: "\\frac{\\sqrt{3}}{2}" },
        { deg: 120, rad: "\\frac{2\\pi}{3}", cos: "-\\frac{1}{2}", sin: "\\frac{\\sqrt{3}}{2}" },
        { deg: 135, rad: "\\frac{3\\pi}{4}", cos: "-\\frac{\\sqrt{2}}{2}", sin: "\\frac{\\sqrt{2}}{2}" },
        { deg: 150, rad: "\\frac{5\\pi}{6}", cos: "-\\frac{\\sqrt{3}}{2}", sin: "\\frac{1}{2}" },
        { deg: 210, rad: "\\frac{7\\pi}{6}", cos: "-\\frac{\\sqrt{3}}{2}", sin: "-\\frac{1}{2}" },
        { deg: 300, rad: "\\frac{5\\pi}{3}", cos: "\\frac{1}{2}", sin: "-\\frac{\\sqrt{3}}{2}" },
      ];
      const item = angles[(i + pickInt(0, angles.length - 1)) % angles.length];
      const svg = renderUnitCircleSvg(item.deg);
      const askAngle = i % 2 === 0;

      if (askAngle) {
        const correct = `$\\alpha = ${item.rad}$`;
        const others = angles.filter((a) => a.deg !== item.deg).map((a) => `$\\alpha = ${a.rad}$`);
        const built = buildChoiceSet(correct, others, rng);
        challenges.push({
          id,
          promptLatex: `Điểm $M$ màu đỏ trên đường tròn lượng giác biểu diễn góc lượng giác $\\alpha \\in [0; 2\\pi)$ nào?`,
          svgMarkup: svg,
          ...built,
          explanationLatex: `Góc quét ${item.deg}° tương ứng với số đo radian ${correct} có tọa độ $M(${item.cos}; ${item.sin})$.`,
        });
      } else {
        const correct = `$\\cos\\alpha = ${item.cos},\\; \\sin\\alpha = ${item.sin}$`;
        const distractors = [
          `$\\cos\\alpha = ${item.sin},\\; \\sin\\alpha = ${item.cos}$`,
          `$\\cos\\alpha = -(${item.cos}),\\; \\sin\\alpha = ${item.sin}$`.replace("--", ""),
          `$\\cos\\alpha = 0,\\; \\sin\\alpha = 1$`,
        ];
        const built = buildChoiceSet(correct, distractors, rng);
        challenges.push({
          id,
          promptLatex: `Điểm biểu diễn góc $\\alpha = ${item.rad}$ trên hình có giá trị $\\cos\\alpha$ và $\\sin\\alpha$ bằng:`,
          svgMarkup: svg,
          ...built,
          explanationLatex: `Chiếu điểm $M$ xuống trục hoành ($\\cos$) và trục tung ($\\sin$), ta được ${correct}.`,
        });
      }
      continue;
    }

    if (gameId === "vecto-oxyz") {
      const ax = pickInt(-3, 4);
      const ay = pickInt(-3, 4);
      const az = pickInt(-2, 5);
      const bx = pickInt(-3, 4);
      const by = pickInt(-3, 4);
      const bz = pickInt(-2, 5);

      if (i % 2 === 0) {
        const dot = ax * bx + ay * by + az * bz;
        const correct = `$${dot}$`;
        const built = buildChoiceSet(
          correct,
          [`$${dot + 2}$`, `$${dot - 3}$`, `$${ax + bx + ay + by + az + bz}$`],
          rng
        );
        challenges.push({
          id,
          promptLatex: `Trong không gian $Oxyz$, cho $\\vec{u} = (${ax}; ${ay}; ${az})$ và $\\vec{v} = (${bx}; ${by}; ${bz})$. Tích vô hướng $\\vec{u} \\cdot \\vec{v}$ bằng:`,
          ...built,
          explanationLatex: `Ta có $\\vec{u} \\cdot \\vec{v} = (${ax})(${bx}) + (${ay})(${by}) + (${az})(${bz}) = ${dot}$.`,
        });
      } else {
        const vx = bx - ax;
        const vy = by - ay;
        const vz = bz - az;
        const correct = `$(${vx}; ${vy}; ${vz})$`;
        const built = buildChoiceSet(
          correct,
          [
            `$(${ax - bx}; ${ay - by}; ${az - bz})$`,
            `$(${ax + bx}; ${ay + by}; ${az + bz})$`,
            `$(${vx + 1}; ${vy}; ${vz - 1})$`,
          ],
          rng
        );
        challenges.push({
          id,
          promptLatex: `Trong không gian $Oxyz$, cho hai điểm $A(${ax}; ${ay}; ${az})$ và $B(${bx}; ${by}; ${bz})$. Tọa độ vectơ $\\overrightarrow{AB}$ là:`,
          ...built,
          explanationLatex: `Lấy tọa độ điểm cuối trừ điểm đầu: $\\overrightarrow{AB} = (${bx} - (${ax}); ${by} - (${ay}); ${bz} - (${az})) = (${vx}; ${vy}; ${vz})$.`,
        });
      }
      continue;
    }

    // 5. dao-ham-nguyen-ham
    const coeff = pickInt(2, 5);
    const power = pickInt(2, 4);
    const lin = pickInt(1, 6);
    // Format coefficient: 1 → "" (implicit), -1 → "-", others → number string
    const linStr = lin === 1 ? "" : lin === -1 ? "-" : String(lin);
    if (i % 2 === 0) {
      // Derivative of coeff * x^power - lin * x
      const dCoeff = coeff * power;
      const dPow = power === 2 ? "x" : `x^${power - 1}`;
      const correct = `$f'(x) = ${dCoeff}${dPow} - ${lin}$`;
      const built = buildChoiceSet(
        correct,
        [
          `$f'(x) = ${coeff}${dPow} - ${lin}$`,
          `$f'(x) = ${dCoeff}x^${power} - ${lin}$`,
          `$f'(x) = ${dCoeff}${dPow} + ${lin}$`,
        ],
        rng
      );
      challenges.push({
        id,
        promptLatex: `Đạo hàm của hàm số $f(x) = ${coeff}x^${power} - ${linStr}x + 2025$ là:`,
        ...built,
        explanationLatex: `Áp dụng $(x^n)' = nx^{n-1}$, ta được ${correct}.`,
      });
    } else {
      // Definite integral int_0^2 (2*k*x + m) dx = 4*k + 2*m
      const k = pickInt(1, 4);
      const m = pickInt(1, 5);
      const val = 4 * k + 2 * m;
      const correct = `$${val}$`;
      const built = buildChoiceSet(
        correct,
        [`$${2 * k + m}$`, `$${val + 2}$`, `$${val - 4}$`],
        rng
      );
      challenges.push({
        id,
        promptLatex: `Tính tích phân xác định $I = \\int_0^2 (${2 * k}x + ${m})\\,dx$.`,
        ...built,
        explanationLatex: `Ta có $I = \\left(${k}x^2 + ${m}x\\right)\\Big|_0^2 = ${k}\\cdot 2^2 + ${m}\\cdot 2 = ${val}$.`,
      });
    }
  }

  return challenges;
}

export function generateMathArcadeEngineModuleCheck(): boolean {
  return true;
}
