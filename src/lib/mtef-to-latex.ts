/**
 * Pure TypeScript MathType OLE (CFBF / Equation Native / MTEF v5) -> LaTeX converter.
 * Zero external dependencies — safe for Next.js / Vercel Serverless.
 */

// ---------------------------------------------------------------------------
// 1. Minimal OLE2 / CFBF extractor for the "Equation Native" stream
// ---------------------------------------------------------------------------

const ENDOFCHAIN = 0xfffffffe;
const FREESECT = 0xffffffff;

function readU16(buf: Uint8Array, off: number): number {
  return buf[off] | (buf[off + 1] << 8);
}

function readU32(buf: Uint8Array, off: number): number {
  return (
    (buf[off] |
      (buf[off + 1] << 8) |
      (buf[off + 2] << 16) |
      (buf[off + 3] << 24)) >>>
    0
  );
}

/** Extract the "Equation Native" stream from a CFBF (.bin) buffer, or null if not found. */
export function extractEquationNativeStream(buf: Uint8Array): Uint8Array | null {
  if (buf.length < 512) return null;
  // CFBF magic: D0 CF 11 E0 A1 B1 1A E1
  if (
    buf[0] !== 0xd0 ||
    buf[1] !== 0xcf ||
    buf[2] !== 0x11 ||
    buf[3] !== 0xe0 ||
    buf[4] !== 0xa1 ||
    buf[5] !== 0xb1 ||
    buf[6] !== 0x1a ||
    buf[7] !== 0xe1
  ) {
    return null;
  }

  const sectorShift = readU16(buf, 30);
  const miniSectorShift = readU16(buf, 32);
  const sectorSize = 1 << sectorShift;
  const miniSectorSize = 1 << miniSectorShift;
  const firstDirSector = readU32(buf, 48);
  const miniStreamCutoff = readU32(buf, 56);
  const firstMiniFatSector = readU32(buf, 60);
  const firstDifatSector = readU32(buf, 68);

  const sectorOffset = (sec: number) => (sec + 1) * sectorSize;

  // Build DIFAT -> FAT sector list
  const fatSectors: number[] = [];
  for (let i = 0; i < 109; i++) {
    const s = readU32(buf, 76 + i * 4);
    if (s === FREESECT || s === ENDOFCHAIN) break;
    fatSectors.push(s);
  }
  let difatSec = firstDifatSector;
  let guard = 0;
  while (difatSec !== ENDOFCHAIN && difatSec !== FREESECT && guard++ < 64) {
    const off = sectorOffset(difatSec);
    if (off + sectorSize > buf.length) break;
    const entries = sectorSize / 4 - 1;
    for (let i = 0; i < entries; i++) {
      const s = readU32(buf, off + i * 4);
      if (s !== FREESECT && s !== ENDOFCHAIN) fatSectors.push(s);
    }
    difatSec = readU32(buf, off + entries * 4);
  }

  // Build FAT table
  const fat: number[] = [];
  for (const fs of fatSectors) {
    const off = sectorOffset(fs);
    if (off + sectorSize > buf.length) break;
    for (let i = 0; i < sectorSize; i += 4) {
      fat.push(readU32(buf, off + i));
    }
  }

  function readChain(startSec: number, maxBytes?: number): Uint8Array {
    const chunks: Uint8Array[] = [];
    let sec = startSec;
    let total = 0;
    let steps = 0;
    while (sec !== ENDOFCHAIN && sec !== FREESECT && steps++ < 10000) {
      const off = sectorOffset(sec);
      if (off + sectorSize > buf.length) break;
      chunks.push(buf.subarray(off, off + sectorSize));
      total += sectorSize;
      if (maxBytes !== undefined && total >= maxBytes) break;
      sec = fat[sec] ?? ENDOFCHAIN;
    }
    const out = new Uint8Array(maxBytes !== undefined ? Math.min(total, maxBytes) : total);
    let pos = 0;
    for (const c of chunks) {
      const take = Math.min(c.length, out.length - pos);
      out.set(c.subarray(0, take), pos);
      pos += take;
      if (pos >= out.length) break;
    }
    return out;
  }

  // Read Directory entries
  const dirBytes = readChain(firstDirSector);
  let rootStartSec = ENDOFCHAIN;
  let rootSize = 0;
  let eqStartSec = ENDOFCHAIN;
  let eqSize = 0;

  for (let off = 0; off + 128 <= dirBytes.length; off += 128) {
    const nameLen = readU16(dirBytes, off + 64);
    if (nameLen < 2 || nameLen > 64) continue;
    let name = "";
    for (let i = 0; i < nameLen - 2; i += 2) {
      name += String.fromCharCode(readU16(dirBytes, off + i));
    }
    const objType = dirBytes[off + 66];
    const startSec = readU32(dirBytes, off + 116);
    const size = readU32(dirBytes, off + 120);

    if (objType === 5) {
      rootStartSec = startSec;
      rootSize = size;
    } else if (name === "Equation Native") {
      eqStartSec = startSec;
      eqSize = size;
    }
  }

  if (eqStartSec === ENDOFCHAIN || eqSize === 0) return null;

  if (eqSize >= miniStreamCutoff) {
    return readChain(eqStartSec, eqSize);
  }

  // Read from MiniStream
  const miniStream = readChain(rootStartSec, rootSize);
  const miniFatBytes = readChain(firstMiniFatSector);
  const miniFat: number[] = [];
  for (let i = 0; i + 4 <= miniFatBytes.length; i += 4) {
    miniFat.push(readU32(miniFatBytes, i));
  }

  const out = new Uint8Array(eqSize);
  let sec = eqStartSec;
  let pos = 0;
  let steps = 0;
  while (sec !== ENDOFCHAIN && sec !== FREESECT && pos < eqSize && steps++ < 10000) {
    const off = sec * miniSectorSize;
    if (off + miniSectorSize > miniStream.length) break;
    const take = Math.min(miniSectorSize, eqSize - pos);
    out.set(miniStream.subarray(off, off + take), pos);
    pos += take;
    sec = miniFat[sec] ?? ENDOFCHAIN;
  }
  return out;
}

// ---------------------------------------------------------------------------
// 2. MTEF v5 Binary Reader & LaTeX Converter
// ---------------------------------------------------------------------------

// Record types
const REC_END = 0;
const REC_LINE = 1;
const REC_CHAR = 2;
const REC_TMPL = 3;
const REC_PILE = 4;
const REC_MATRIX = 5;
const REC_EMBELL = 6;
const REC_RULER = 7;
const REC_FONT_STYLE_DEF = 8;
const REC_SIZE = 9;
const REC_FULL = 10;
const REC_SUB = 11;
const REC_SUB2 = 12;
const REC_SYM = 13;
const REC_SUBSYM = 14;
const REC_COLOR = 15;
const REC_COLOR_DEF = 16;
const REC_FONT_DEF = 17;
const REC_EQN_PREFS = 18;
const REC_ENCODING_DEF = 19;

// Options flags
const XF_NUDGE = 0x08;
const XF_LSPACE = 0x04;
const XF_RULER = 0x02;
const XF_NULL = 0x01;
const XF_EMBELL = 0x01;
const XF_FUNCSTART = 0x02;
const XF_ENC_CHAR_8 = 0x04;
const XF_ENC_CHAR_16 = 0x10;
const XF_ENC_NO_MTCODE = 0x20;

// Unicode / MTCode -> LaTeX symbol map
const CHAR_MAP: Record<number, string> = {
  0x00a0: " ",
  0x00b0: "^\\circ ",
  0x00b1: "\\pm ",
  0x00b7: "\\cdot ",
  0x00d7: "\\times ",
  0x00f7: "\\div ",
  0x0393: "\\Gamma ",
  0x0394: "\\Delta ",
  0x0398: "\\Theta ",
  0x039b: "\\Lambda ",
  0x039e: "\\Xi ",
  0x03a0: "\\Pi ",
  0x03a3: "\\Sigma ",
  0x03a6: "\\Phi ",
  0x03a8: "\\Psi ",
  0x03a9: "\\Omega ",
  0x03b1: "\\alpha ",
  0x03b2: "\\beta ",
  0x03b3: "\\gamma ",
  0x03b4: "\\delta ",
  0x03b5: "\\varepsilon ",
  0x03b6: "\\zeta ",
  0x03b7: "\\eta ",
  0x03b8: "\\theta ",
  0x03bb: "\\lambda ",
  0x03bc: "\\mu ",
  0x03bd: "\\nu ",
  0x03be: "\\xi ",
  0x03c0: "\\pi ",
  0x03c1: "\\rho ",
  0x03c3: "\\sigma ",
  0x03c4: "\\tau ",
  0x03c6: "\\varphi ",
  0x03c7: "\\chi ",
  0x03c8: "\\psi ",
  0x03c9: "\\omega ",
  0x03d5: "\\phi ",
  0x2013: "-",
  0x2014: "-",
  0x2022: "\\cdot ",
  0x2026: "\\ldots ",
  0x2032: "'",
  0x2033: "''",
  0x2102: "\\mathbb{C}",
  0x2115: "\\mathbb{N}",
  0x211a: "\\mathbb{Q}",
  0x211d: "\\mathbb{R}",
  0x2124: "\\mathbb{Z}",
  0x2190: "\\leftarrow ",
  0x2192: "\\to ",
  0x2194: "\\leftrightarrow ",
  0x21d0: "\\Leftarrow ",
  0x21d2: "\\Rightarrow ",
  0x21d4: "\\Leftrightarrow ",
  0x2200: "\\forall ",
  0x2202: "\\partial ",
  0x2203: "\\exists ",
  0x2205: "\\varnothing ",
  0x2207: "\\nabla ",
  0x2208: "\\in ",
  0x2209: "\\notin ",
  0x2212: "-",
  0x2213: "\\mp ",
  0x2217: "*",
  0x2218: "\\circ ",
  0x2219: "\\cdot ",
  0x221a: "\\sqrt ",
  0x221e: "\\infty ",
  0x2220: "\\angle ",
  0x2225: "\\parallel ",
  0x2227: "\\wedge ",
  0x2228: "\\vee ",
  0x2229: "\\cap ",
  0x222a: "\\cup ",
  0x222b: "\\int ",
  0x2234: "\\therefore ",
  0x2235: "\\because ",
  0x223c: "\\sim ",
  0x2245: "\\cong ",
  0x2248: "\\approx ",
  0x2260: "\\ne ",
  0x2261: "\\equiv ",
  0x2264: "\\le ",
  0x2265: "\\ge ",
  0x226a: "\\ll ",
  0x226b: "\\gg ",
  0x2282: "\\subset ",
  0x2283: "\\supset ",
  0x2286: "\\subseteq ",
  0x2287: "\\supseteq ",
  0x22a5: "\\perp ",
  0x22c5: "\\cdot ",
  0x22ef: "\\cdots ",
  0x22ee: "\\vdots ",
  0x22f1: "\\ddots ",
  0x27e8: "\\langle ",
  0x27e9: "\\rangle ",
  0xef00: " ",
  0xef01: "\\,",
  0xef02: "\\,",
  0xef03: "\\;",
  0xef04: "\\quad ",
  0xef05: "\\qquad ",
};

// Embellishments (MTF_EMBELL)
function applyEmbell(base: string, emb: number): string {
  switch (emb) {
    case 2: return `\\dot{${base}}`;
    case 3: return `\\ddot{${base}}`;
    case 4: return `\\dddot{${base}}`;
    case 5: return `${base}'`;
    case 6: return `${base}''`;
    case 7: return `${base}'''`;
    case 8: return `\\tilde{${base}}`;
    case 9: return `\\hat{${base}}`;
    case 11: return `\\vec{${base}}`;
    case 12: return `\\overleftarrow{${base}}`;
    case 13: return `\\overleftrightarrow{${base}}`;
    case 17: return `\\overline{${base}}`;
    case 18: return `\\underline{${base}}`;
    case 20: return `\\widehat{${base}}`;
    default: return base;
  }
}

class MtefReader {
  pos: number;
  constructor(private buf: Uint8Array, startOffset: number) {
    this.pos = startOffset;
  }

  eof(): boolean {
    return this.pos >= this.buf.length;
  }

  u8(): number {
    if (this.pos >= this.buf.length) return 0;
    return this.buf[this.pos++];
  }

  u16(): number {
    const lo = this.u8();
    const hi = this.u8();
    return lo | (hi << 8);
  }

  s16(): number {
    const v = this.u16();
    return v >= 0x8000 ? v - 0x10000 : v;
  }

  cstr(): string {
    let s = "";
    while (this.pos < this.buf.length) {
      const b = this.buf[this.pos++];
      if (b === 0) break;
      s += String.fromCharCode(b);
    }
    return s;
  }

  skipNudge(): void {
    const dx = this.u8();
    const dy = this.u8();
    if (dx === 128 && dy === 128) {
      this.pos += 4; // 16-bit dx, dy
    }
  }

  readSignedInt(): number {
    const b = this.u8();
    return b - 128;
  }

  readVariation(): number {
    const b1 = this.u8();
    if (b1 & 0x80) {
      const b2 = this.u8();
      return (b1 & 0x7f) | (b2 << 8);
    }
    return b1;
  }

  skipRuler(): void {
    const nStops = this.u8();
    for (let i = 0; i < nStops; i++) {
      this.u8(); // type
      this.u16(); // offset
    }
  }

  skipDimensionArray(): void {
    const count = this.u8();
    let nibbleCount = 0;
    while (nibbleCount < count && !this.eof()) {
      const b = this.u8();
      const hi = (b >> 4) & 0x0f;
      const lo = b & 0x0f;
      if (hi === 0x0f) nibbleCount++;
      if (nibbleCount < count && lo === 0x0f) nibbleCount++;
    }
  }

  parseList(): string {
    const parts: string[] = [];
    let guard = 0;
    while (!this.eof() && guard++ < 5000) {
      const recType = this.u8();
      if (recType === REC_END) break;

      if (recType >= 100) {
        // Future / extended record — cannot safely skip unknown payload
        break;
      }

      switch (recType) {
        case REC_LINE: {
          parts.push(this.parseLine());
          break;
        }
        case REC_CHAR: {
          parts.push(this.parseChar());
          break;
        }
        case REC_TMPL: {
          parts.push(this.parseTemplate());
          break;
        }
        case REC_PILE: {
          parts.push(this.parsePile());
          break;
        }
        case REC_MATRIX: {
          parts.push(this.parseMatrix());
          break;
        }
        case REC_EMBELL: {
          const opt = this.u8();
          if (opt & XF_NUDGE) this.skipNudge();
          this.u8(); // embell type
          break;
        }
        case REC_RULER: {
          this.skipRuler();
          break;
        }
        case REC_FONT_STYLE_DEF: {
          this.u8(); // font_def_index
          this.u8(); // char_style
          break;
        }
        case REC_SIZE: {
          const lsize = this.u8();
          if (lsize === 101) {
            this.s16();
          } else if (lsize === 100) {
            this.u8();
            this.s16();
          } else {
            this.u8();
          }
          break;
        }
        case REC_FULL:
        case REC_SUB:
        case REC_SUB2:
        case REC_SYM:
        case REC_SUBSYM:
          // No payload
          break;
        case REC_COLOR: {
          this.u8(); // color_def_index
          break;
        }
        case REC_COLOR_DEF: {
          const opt = this.u8();
          const isCmyk = (opt & 0x01) !== 0;
          const isNamed = (opt & 0x04) !== 0;
          this.pos += isCmyk ? 8 : 6;
          if (isNamed) this.cstr();
          break;
        }
        case REC_FONT_DEF: {
          this.u8(); // enc_def_index
          this.cstr(); // font name
          break;
        }
        case REC_EQN_PREFS: {
          this.u8(); // options
          this.skipDimensionArray(); // sizes
          this.skipDimensionArray(); // spaces
          const styleCount = this.u8();
          for (let i = 0; i < styleCount; i++) {
            const c = this.u8();
            if (c !== 0) this.u8(); // char_style
          }
          break;
        }
        case REC_ENCODING_DEF: {
          this.cstr();
          break;
        }
        default:
          // Unknown record type — stop this list
          return parts.join("");
      }
    }
    return parts.join("");
  }

  parseLine(): string {
    const opt = this.u8();
    if (opt & XF_NUDGE) this.skipNudge();
    if (opt & XF_LSPACE) this.u16();
    if (opt & XF_RULER) this.skipRuler();
    if (opt & XF_NULL) return "";
    return this.parseList();
  }

  parseChar(): string {
    const opt = this.u8();
    if (opt & XF_NUDGE) this.skipNudge();
    const typeface = this.readSignedInt();
    let mtcode = 0;
    if (!(opt & XF_ENC_NO_MTCODE)) {
      mtcode = this.u16();
    }
    if (opt & XF_ENC_CHAR_8) {
      const fpos = this.u8();
      if (!mtcode) mtcode = fpos;
    }
    if (opt & XF_ENC_CHAR_16) {
      const fpos = this.u16();
      if (!mtcode) mtcode = fpos;
    }

    let ch = "";
    if (mtcode in CHAR_MAP) {
      ch = CHAR_MAP[mtcode];
    } else if (mtcode >= 0x20 && mtcode <= 0x7e) {
      ch = String.fromCharCode(mtcode);
      if (ch === "{") ch = "\\{";
      else if (ch === "}") ch = "\\}";
      else if (ch === "%") ch = "\\%";
      else if (ch === "#") ch = "\\#";
      else if (ch === "&") ch = "\\&";
      else if (ch === "$") ch = "\\$";
    } else if (mtcode >= 0x00c0 && mtcode <= 0x1ef9) {
      ch = String.fromCharCode(mtcode);
    }

    // Vector/bold style (typeface 5 = fnVECTOR)
    if (typeface === 5 && /^[A-Za-z]$/.test(ch)) {
      ch = `\\vec{${ch}}`;
    }

    // Embellishments list
    if (opt & XF_EMBELL) {
      const embells: number[] = [];
      let guard = 0;
      while (!this.eof() && guard++ < 20) {
        const rec = this.u8();
        if (rec === REC_END) break;
        if (rec === REC_EMBELL) {
          const eOpt = this.u8();
          if (eOpt & XF_NUDGE) this.skipNudge();
          embells.push(this.u8());
        }
      }
      for (const e of embells) {
        ch = applyEmbell(ch, e);
      }
    }

    // Suppress unused warning
    void XF_FUNCSTART;
    return ch;
  }

  readSlots(): string[] {
    const slots: string[] = [];
    let guard = 0;
    while (!this.eof() && guard++ < 100) {
      const rec = this.u8();
      if (rec === REC_END) break;
      switch (rec) {
        case REC_LINE:
          slots.push(this.parseLine());
          break;
        case REC_PILE:
          slots.push(this.parsePile());
          break;
        case REC_MATRIX:
          slots.push(this.parseMatrix());
          break;
        case REC_CHAR:
          // Fence templates emit delimiter CHARs after the main LINE slot; consume & ignore
          this.parseChar();
          break;
        case REC_TMPL:
          slots.push(this.parseTemplate());
          break;
        case REC_FULL:
        case REC_SUB:
        case REC_SUB2:
        case REC_SYM:
        case REC_SUBSYM:
          break;
        case REC_SIZE: {
          const lsize = this.u8();
          if (lsize === 101) this.s16();
          else if (lsize === 100) { this.u8(); this.s16(); }
          else this.u8();
          break;
        }
        case REC_COLOR:
          this.u8();
          break;
        case REC_FONT_STYLE_DEF:
          this.u8();
          this.u8();
          break;
        case REC_RULER:
          this.skipRuler();
          break;
        default:
          return slots;
      }
    }
    return slots;
  }

  parseTemplate(): string {
    const opt = this.u8();
    if (opt & XF_NUDGE) this.skipNudge();
    const selector = this.u8();
    const variation = this.readVariation();
    this.u8(); // template-specific options

    const slots = this.readSlots();
    const s0 = (slots[0] ?? "").trim();
    const s1 = (slots[1] ?? "").trim();
    const s2 = (slots[2] ?? "").trim();

    switch (selector) {
      // Fences: 0=angle, 1=paren, 2=brace, 3=brack, 4=bar, 5=dbar, 6=floor, 7=ceil
      case 0: return `\\langle ${s0} \\rangle`;
      case 1: return `\\left( ${s0} \\right)`;
      case 2: {
        // Left brace only (variation & 0x01) && !(variation & 0x02) -> cases!
        const hasLeft = (variation & 0x01) !== 0;
        const hasRight = (variation & 0x02) !== 0;
        if (hasLeft && !hasRight) return `\\left\\{ ${s0} \\right.`;
        if (!hasLeft && hasRight) return `\\left. ${s0} \\right\\}`;
        return `\\left\\{ ${s0} \\right\\}`;
      }
      case 3: return `\\left[ ${s0} \\right]`;
      case 4: return `\\left| ${s0} \\right|`;
      case 5: return `\\left\\| ${s0} \\right\\|`;
      case 6: return `\\lfloor ${s0} \\rfloor`;
      case 7: return `\\lceil ${s0} \\rceil`;

      // 10 = tmROOT (0 = sqrt, 1 = nthroot)
      case 10:
        return s1 ? `\\sqrt[${s1}]{${s0}}` : `\\sqrt{${s0}}`;

      // 11 = tmFRACT
      case 11:
        return `\\frac{${s0}}{${s1}}`;

      // 12 = tmUBAR, 13 = tmOBAR
      case 12: return `\\underline{${s0}}`;
      case 13: return `\\overline{${s0}}`;

      // 14 = tmARROW (vector over-arrow!)
      case 14: {
        // variation: 0 = right arrow (vec), 1 = left, 2 = leftright
        if (variation === 1) return `\\overleftarrow{${s0}}`;
        if (variation === 2) return `\\overleftrightarrow{${s0}}`;
        return s0.length <= 1 ? `\\vec{${s0}}` : `\\overrightarrow{${s0}}`;
      }

      // 15 = tmINTEG
      case 15: {
        const lower = s1 ? `_{${s1}}` : "";
        const upper = s2 ? `^{${s2}}` : "";
        return `\\int${lower}${upper} ${s0}`;
      }

      // 16 = tmSUM, 17 = tmPROD
      case 16: {
        const lower = s1 ? `_{${s1}}` : "";
        const upper = s2 ? `^{${s2}}` : "";
        return `\\sum${lower}${upper} ${s0}`;
      }
      case 17: {
        const lower = s1 ? `_{${s1}}` : "";
        const upper = s2 ? `^{${s2}}` : "";
        return `\\prod${lower}${upper} ${s0}`;
      }

      // 21 = tmLIM
      case 21:
        return s1 ? `\\lim_{${s1}} ${s0}` : `\\lim ${s0}`;

      // 22 = tmHBRACE, 23 = tmHBRACK
      case 22:
        return variation === 0 ? `\\underbrace{${s0}}_{${s1}}` : `\\overbrace{${s0}}^{${s1}}`;

      // 27 = tmSUB, 28 = tmSUP, 29 = tmSUBSUP
      // In MTEF v5, tmSUP emits slot[0]=NULL (subscript) and slot[1]=superscript
      case 27: return `_{${s0 || s1}}`;
      case 28: return `^{${s1 || s0}}`;
      case 29: {
        const sub = s0 ? `_{${s0}}` : "";
        const sup = s1 ? `^{${s1}}` : "";
        return `${sub}${sup}`;
      }

      // 31 = tmARROW / vector over-arrow in MathType MTEF v5
      case 31:
        return s0.length <= 1 ? `\\vec{${s0}}` : `\\overrightarrow{${s0}}`;
      case 32: return `\\overset{\\frown}{${s0}}`;

      // 33 = tmJSLOOP / tmBOX / fallback
      default:
        return slots.filter(Boolean).join(" ");
    }
  }

  parsePile(): string {
    const opt = this.u8();
    if (opt & XF_NUDGE) this.skipNudge();
    this.u8(); // halign
    this.u8(); // valign
    if (opt & XF_RULER) this.skipRuler();
    const lines = this.readSlots().filter((l) => l.trim().length > 0);
    if (lines.length === 0) return "";
    if (lines.length === 1) return lines[0];
    return `\\begin{aligned} ${lines.join(" \\\\ ")} \\end{aligned}`;
  }

  parseMatrix(): string {
    const opt = this.u8();
    if (opt & XF_NUDGE) this.skipNudge();
    this.u8(); // valign
    this.u8(); // h_just
    this.u8(); // v_just
    const rows = this.u8();
    const cols = this.u8();
    // Row & col partition lines (2 bits each, packed into bytes)
    const rowPartBytes = Math.ceil((rows + 1) / 4);
    const colPartBytes = Math.ceil((cols + 1) / 4);
    this.pos += rowPartBytes + colPartBytes;

    const cells = this.readSlots();
    if (rows === 0 || cols === 0) return cells.join(" ");
    const rowStrs: string[] = [];
    for (let r = 0; r < rows; r++) {
      const rowCells: string[] = [];
      for (let c = 0; c < cols; c++) {
        rowCells.push((cells[r * cols + c] ?? "").trim());
      }
      rowStrs.push(rowCells.join(" & "));
    }
    return `\\begin{matrix} ${rowStrs.join(" \\\\ ")} \\end{matrix}`;
  }
}

/**
 * Convert a MathType OLE `.bin` buffer (CFBF containing "Equation Native") to a LaTeX string.
 * Returns empty string if the buffer is not a valid MathType equation.
 */
export function mtefOleToLatex(oleBuffer: Uint8Array): string {
  const native = extractEquationNativeStream(oleBuffer);
  if (!native || native.length < 35) return "";

  // EQNOLEFILEHDR: first 2 bytes = cbHdr (usually 28)
  const cbHdr = readU16(native, 0);
  if (cbHdr < 12 || cbHdr >= native.length) return "";

  const mtefVer = native[cbHdr];
  if (mtefVer !== 5) return ""; // MTEF v5 (MathType 4.x - 7.x)

  const reader = new MtefReader(native, cbHdr + 5); // skip ver, platform, product, prodVer, prodSubVer
  reader.cstr(); // application key (e.g. "DSMT7")
  reader.u8(); // equation options

  const raw = reader.parseList();
  return raw
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}
