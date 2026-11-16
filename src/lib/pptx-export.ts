import JSZip from "jszip";
import type { Exam, Question } from "@/lib/types";

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Converts common LaTeX math expressions into clean, readable Unicode text for PowerPoint slides. */
export function latexToReadableText(input: string): string {
  if (!input) return "";
  return input
    .replace(/\$\$/g, "")
    .replace(/\$/g, "")
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)")
    .replace(/\\sqrt\{([^{}]+)\}/g, "√($1)")
    .replace(/\\cdot/g, "·")
    .replace(/\\times/g, "×")
    .replace(/\\div/g, "÷")
    .replace(/\\pm/g, "±")
    .replace(/\\le/g, "≤")
    .replace(/\\ge/g, "≥")
    .replace(/\\neq/g, "≠")
    .replace(/\\approx/g, "≈")
    .replace(/\\infty/g, "∞")
    .replace(/\\pi/g, "π")
    .replace(/\\alpha/g, "α")
    .replace(/\\beta/g, "β")
    .replace(/\\gamma/g, "γ")
    .replace(/\\Delta/g, "Δ")
    .replace(/\\delta/g, "δ")
    .replace(/\\theta/g, "θ")
    .replace(/\\varphi/g, "φ")
    .replace(/\\in/g, "∈")
    .replace(/\\notin/g, "∉")
    .replace(/\\subset/g, "⊂")
    .replace(/\\cup/g, "∪")
    .replace(/\\cap/g, "∩")
    .replace(/\\emptyset/g, "∅")
    .replace(/\\forall/g, "∀")
    .replace(/\\exists/g, "∃")
    .replace(/\\Rightarrow/g, "⇒")
    .replace(/\\Leftrightarrow/g, "⇔")
    .replace(/\\rightarrow/g, "→")
    .replace(/\\vec\{([^{}]+)\}/g, "$1⃗")
    .replace(/\\text\{([^{}]+)\}/g, "$1")
    .replace(/\\left/g, "")
    .replace(/\\right/g, "")
    .replace(/\{([^{}]+)\}/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

interface TextBoxSpec {
  x: number; // EMU (1 inch = 914400 EMU; 16:9 slide = 12192000 x 6858000)
  y: number;
  w: number;
  h: number;
  text: string;
  fontSizePt: number;
  bold?: boolean;
  colorHex?: string; // 6-char hex without #
  fillHex?: string;
  borderHex?: string;
  align?: "l" | "ctr" | "r";
}

function buildShapeXml(id: number, box: TextBoxSpec): string {
  const fillXml = box.fillHex
    ? `<a:solidFill><a:srgbClr val="${box.fillHex}"/></a:solidFill>`
    : `<a:noFill/>`;
  const borderXml = box.borderHex
    ? `<a:ln w="19050"><a:solidFill><a:srgbClr val="${box.borderHex}"/></a:solidFill></a:ln>`
    : `<a:ln><a:noFill/></a:ln>`;
  const lines = box.text.split("\n");
  const paragraphsXml = lines
    .map(
      (line) => `<a:p>
        <a:pPr algn="${box.align || "l"}"/>
        <a:r>
          <a:rPr lang="vi-VN" sz="${Math.round(box.fontSizePt * 100)}" b="${box.bold ? "1" : "0"}" dirty="0">
            <a:solidFill><a:srgbClr val="${box.colorHex || "F8FAFC"}"/></a:solidFill>
            <a:latin typeface="Segoe UI"/>
          </a:rPr>
          <a:t>${escapeXml(line)}</a:t>
        </a:r>
      </a:p>`
    )
    .join("");

  return `<p:sp>
    <p:nvSpPr>
      <p:cNvPr id="${id}" name="Shape ${id}"/>
      <p:cNvSpPr/>
      <p:nvPr/>
    </p:nvSpPr>
    <p:spPr>
      <a:xfrm><a:off x="${box.x}" y="${box.y}"/><a:ext cx="${box.w}" cy="${box.h}"/></a:xfrm>
      <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 6000"/></a:avLst></a:prstGeom>
      ${fillXml}
      ${borderXml}
    </p:spPr>
    <p:txBody>
      <a:bodyPr wrap="square" lIns="137160" tIns="91440" rIns="137160" bIns="91440" anchor="ctr"/>
      <a:lstStyle/>
      ${paragraphsXml}
    </p:txBody>
  </p:sp>`;
}

function buildSlideXml(bgHex: string, boxes: TextBoxSpec[]): string {
  const shapes = boxes.map((b, idx) => buildShapeXml(idx + 2, b)).join("\n");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bgHex}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      ${shapes}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
}

function buildQuestionSlideBoxes(q: Question, idx: number, total: number, showAnswer: boolean): TextBoxSpec[] {
  const boxes: TextBoxSpec[] = [];
  const levelTag = q.level ? ` · [${q.level}]` : "";
  const modeLabel = showAnswer ? "ĐÁP ÁN & LỜI GIẢI" : "ĐỀ BÀI";

  // Header badge
  boxes.push({
    x: 548640,
    y: 274320,
    w: 11094720,
    h: 548640,
    text: `Câu ${idx + 1} / ${total}${levelTag}   |   ${modeLabel}   (${q.points} điểm)`,
    fontSizePt: 16,
    bold: true,
    colorHex: showAnswer ? "34D399" : "60A5FA",
    fillHex: "1E293B",
    borderHex: showAnswer ? "10B981" : "334155",
  });

  // Question Text (24pt)
  boxes.push({
    x: 548640,
    y: 960120,
    w: 11094720,
    h: 2011680,
    text: latexToReadableText(q.text),
    fontSizePt: 24,
    bold: true,
    colorHex: "FFFFFF",
    fillHex: "0F172A",
    borderHex: "334155",
  });

  if (q.type === "multiple_choice") {
    const coords = [
      { x: 548640, y: 3154680 },
      { x: 6217920, y: 3154680 },
      { x: 548640, y: 4297680 },
      { x: 6217920, y: 4297680 },
    ];
    q.options.slice(0, 4).forEach((opt, i) => {
      const isCorrect = showAnswer && opt.id === q.correctAnswer;
      boxes.push({
        x: coords[i].x,
        y: coords[i].y,
        w: 5425440,
        h: 960120,
        text: `${opt.id}. ${latexToReadableText(opt.text)}`,
        fontSizePt: 20,
        bold: isCorrect,
        colorHex: "FFFFFF",
        fillHex: isCorrect ? "059669" : "1E293B",
        borderHex: isCorrect ? "34D399" : "475569",
      });
    });
  } else if (q.type === "true_false") {
    const lines = q.subQuestions
      .map((s) => `${s.id}) ${latexToReadableText(s.text)}${showAnswer ? (s.isCorrect ? "  →  [ĐÚNG ✓]" : "  →  [SAI ✕]") : ""}`)
      .join("\n");
    boxes.push({
      x: 548640,
      y: 3154680,
      w: 11094720,
      h: 2103120,
      text: lines,
      fontSizePt: 18,
      colorHex: "F1F5F9",
      fillHex: "1E293B",
      borderHex: "475569",
    });
  } else if (q.type === "short_answer") {
    boxes.push({
      x: 548640,
      y: 3154680,
      w: 11094720,
      h: 1200000,
      text: showAnswer ? `Đáp án đúng: ${q.correctAnswers.join(" hoặc ")}` : "Học sinh điền kết quả vào phiếu trả lời ngắn",
      fontSizePt: 22,
      bold: showAnswer,
      colorHex: showAnswer ? "34D399" : "CBD5E1",
      fillHex: showAnswer ? "064E3B" : "1E293B",
      borderHex: showAnswer ? "10B981" : "475569",
      align: "ctr",
    });
  } else {
    boxes.push({
      x: 548640,
      y: 3154680,
      w: 11094720,
      h: 1200000,
      text: "Câu hỏi tự luận — Học sinh trình bày chi tiết các bước giải.",
      fontSizePt: 20,
      colorHex: "CBD5E1",
      fillHex: "1E293B",
      borderHex: "475569",
      align: "ctr",
    });
  }

  if (showAnswer && q.explanation) {
    boxes.push({
      x: 548640,
      y: 5440680,
      w: 11094720,
      h: 1143000,
      text: `Lời giải: ${latexToReadableText(q.explanation)}`,
      fontSizePt: 16,
      colorHex: "DBEAFE",
      fillHex: "172554",
      borderHex: "3B82F6",
    });
  }

  return boxes;
}

export async function generateExamPptxBuffer(exam: Exam): Promise<Uint8Array> {
  const zip = new JSZip();

  const slides: string[] = [];
  // Slide 1: Cover
  slides.push(
    buildSlideXml("0F172A", [
      {
        x: 914400,
        y: 1600200,
        w: 10363200,
        h: 1828800,
        text: exam.title,
        fontSizePt: 34,
        bold: true,
        colorHex: "FFFFFF",
        align: "ctr",
      },
      {
        x: 1828800,
        y: 3657600,
        w: 8534400,
        h: 1097280,
        text: `Môn ${exam.subject} · ${exam.questions.length} câu hỏi · Thời gian: ${exam.durationMinutes} phút\nLớp Học Số (lophocso.edu.vn)`,
        fontSizePt: 20,
        colorHex: "93C5FD",
        fillHex: "1E293B",
        borderHex: "3B82F6",
        align: "ctr",
      },
    ])
  );

  // 2 slides per question: Question -> Answer & Explanation
  exam.questions.forEach((q, idx) => {
    slides.push(buildSlideXml("020617", buildQuestionSlideBoxes(q, idx, exam.questions.length, false)));
    slides.push(buildSlideXml("020617", buildQuestionSlideBoxes(q, idx, exam.questions.length, true)));
  });

  // [Content_Types].xml
  const slideOverrides = slides
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    )
    .join("\n");

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  ${slideOverrides}
</Types>`
  );

  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
  );

  const sldIdList = slides
    .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`)
    .join("\n");

  zip.file(
    "ppt/presentation.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>${sldIdList}</p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`
  );

  const presRels = slides
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`
    )
    .join("\n");

  zip.file(
    "ppt/_rels/presentation.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  <Relationship Id="rId${slides.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
  ${presRels}
</Relationships>`
  );

  zip.file(
    "ppt/slideMasters/slideMaster1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`
  );

  zip.file(
    "ppt/slideMasters/_rels/slideMaster1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`
  );

  zip.file(
    "ppt/slideLayouts/slideLayout1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
</p:sldLayout>`
  );

  zip.file(
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`
  );

  zip.file(
    "ppt/theme/theme1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office Theme">
  <a:themeElements>
    <a:clrScheme name="Office"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F497D"/></a:dk2><a:lt2><a:srgbClr val="EEECE1"/></a:lt2><a:accent1><a:srgbClr val="4F81BD"/></a:accent1><a:accent2><a:srgbClr val="C0504D"/></a:accent2><a:accent3><a:srgbClr val="9BBB59"/></a:accent3><a:accent4><a:srgbClr val="8064A2"/></a:accent4><a:accent5><a:srgbClr val="4BACC6"/></a:accent5><a:accent6><a:srgbClr val="F79646"/></a:accent6><a:hlink><a:srgbClr val="0000FF"/></a:hlink><a:folHlink><a:srgbClr val="800080"/></a:folHlink></a:clrScheme>
    <a:fontScheme name="Office"><a:majorFont><a:latin typeface="Segoe UI"/></a:majorFont><a:minorFont><a:latin typeface="Segoe UI"/></a:minorFont></a:fontScheme>
    <a:fmtScheme name="Office"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>
  </a:themeElements>
</a:theme>`
  );

  const slideRelXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`;

  slides.forEach((xml, i) => {
    zip.file(`ppt/slides/slide${i + 1}.xml`, xml);
    zip.file(`ppt/slides/_rels/slide${i + 1}.xml.rels`, slideRelXml);
  });

  return zip.generateAsync({ type: "uint8array" });
}
