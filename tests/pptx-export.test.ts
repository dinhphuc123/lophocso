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
