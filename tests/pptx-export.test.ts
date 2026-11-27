import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { generateExamPptxBuffer, latexToReadableText } from "../src/lib/pptx-export";
import type { Exam } from "../src/lib/types";

test("pptx-export: latexToReadableText converts common math symbols cleanly", () => {
  const out = latexToReadableText("$\\frac{a}{b} + \\sqrt{x} \\ge 0$");
  assert.equal(out, "(a)/(b) + √(x) ≥ 0");
});

test("pptx-export: generates valid .pptx zip with cover slide and 2 slides per question", async () => {
  const exam: Exam = {
    id: "test-pptx",
    title: "Đề kiểm tra Giải tích 12",
    subject: "Toán",
    durationMinutes: 45,
    targetClass: "12A1",
    status: "open",
    createdAt: new Date().toISOString(),
    questions: [
      {
        id: "q1",
        type: "multiple_choice",
        text: "Tìm đạo hàm của $y = x^2$",
        points: 1,
        level: "NB",
        options: [
          { id: "A", text: "$2x$" },
          { id: "B", text: "$x$" },
          { id: "C", text: "$x^2$" },
          { id: "D", text: "$2$" },
        ],
        correctAnswer: "A",
        explanation: "Áp dụng công thức $(x^n)' = nx^{n-1}$.",
      },
    ],
  };

  const buf = await generateExamPptxBuffer(exam);
  const zip = await JSZip.loadAsync(buf);

  assert.ok(zip.file("[Content_Types].xml"));
  assert.ok(zip.file("ppt/presentation.xml"));
  assert.ok(zip.file("ppt/slides/slide1.xml"));
  assert.ok(zip.file("ppt/slides/slide2.xml"));
  assert.ok(zip.file("ppt/slides/slide3.xml"));
  assert.equal(zip.file("ppt/slides/slide4.xml"), null);

  const slide2 = await zip.file("ppt/slides/slide2.xml")!.async("string");
  assert.ok(slide2.includes("ĐỀ BÀI"));
  const slide3 = await zip.file("ppt/slides/slide3.xml")!.async("string");
  assert.ok(slide3.includes("ĐÁP ÁN &amp; LỜI GIẢI"));
});

test("pptx-export: embeds question figures into ppt/media and slide <p:pic> XML", async () => {
  // Minimal valid 1x1 PNG Base64
  const tinyPngDataUri =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

  const exam: Exam = {
    id: "test-pptx-img",
    title: "Đề có hình vẽ đồ thị",
    subject: "Toán 12",
    durationMinutes: 45,
    targetClass: "12A1",
    status: "open",
    createdAt: new Date().toISOString(),
    questions: [
      {
        id: "q-img-1",
        type: "multiple_choice",
        text: "Cho đồ thị hàm số như hình vẽ bên:",
        imageUrl: tinyPngDataUri,
        points: 0.25,
        level: "TH",
        timeLimitSec: 60,
        options: [
          { id: "A", text: "$a > 0$" },
          { id: "B", text: "$a < 0$" },
          { id: "C", text: "$a = 0$" },
          { id: "D", text: "$a = 1$" },
        ],
        correctAnswer: "A",
      },
    ],
  };

  const buf = await generateExamPptxBuffer(exam);
  const zip = await JSZip.loadAsync(buf);

  assert.ok(zip.file("ppt/media/image1.png"), "Expected embedded PNG inside ppt/media/");
  const slide2Xml = await zip.file("ppt/slides/slide2.xml")!.async("string");
  const slide2Rels = await zip.file("ppt/slides/_rels/slide2.xml.rels")!.async("string");
  assert.ok(slide2Xml.includes("<p:pic>"), "Expected <p:pic> element on question slide");
  assert.ok(slide2Rels.includes("../media/image1.png"), "Expected image relationship in slide2.xml.rels");
});

test("pptx-export: latexToReadableText keeps \int, \leq, \left/\right, sums, limits and scripts intact", () => {
  assert.equal(latexToReadableText("$\\int_0^1 2x\\,dx$"), "∫₀¹ 2x dx");
  assert.equal(latexToReadableText("$x \\leq 3 \\Rightarrow \\left(x+1\\right)$"), "x ≤ 3 ⇒ (x+1)");
  assert.equal(latexToReadableText("$a \\geq b, c \\notin A$"), "a ≥ b, c ∉ A");
  assert.equal(latexToReadableText("$\\sum_{i=1}^{n} i^2$"), "∑ᵢ₌₁ⁿ i²");
  assert.equal(latexToReadableText("$\\lim_{x\\to 0} \\frac{\\sin x}{x}$"), "lim_(x→ 0) (sin x)/(x)");
  assert.equal(latexToReadableText("$\\sqrt[3]{8} + x^{n+1}$"), "∛(8) + xⁿ⁺¹");
});
