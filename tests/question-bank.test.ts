import test from "node:test";
import assert from "node:assert/strict";
import {
  clearLocalQuestionBankForTests,
  computeQuestionHash,
  drawExamQuestionsFromBank,
  indexExamQuestionsIntoBank,
  queryQuestionBank,
} from "../src/lib/question-bank";
import { inferMathTopic } from "../src/lib/matrix-calculator";
import type { Exam } from "../src/lib/types";

test("matrix-calculator: inferMathTopic classifies GDPT 2018 Toán 10-11-12 topics accurately", () => {
  assert.equal(
    inferMathTopic({ text: "Tính tích phân $\\int_0^1 x^2 dx$." }, "12"),
    "Nguyên hàm - Tích phân & Ứng dụng"
  );
  assert.equal(
    inferMathTopic({ text: "Trong không gian Oxyz, cho mặt phẳng $(P): 2x - y + z = 0$." }, "12"),
    "Vectơ & Phương pháp tọa độ không gian Oxyz"
  );
  assert.equal(
    inferMathTopic({ text: "Cho cấp số cộng $(u_n)$ có công sai $d = 3$." }, "11"),
    "Dãy số, Cấp số cộng & Cấp số nhân"
  );
  assert.equal(
    inferMathTopic({ text: "Tìm hệ số của $x^3$ trong khai triển nhị thức Newton $(1+2x)^5$." }, "10"),
    "Đại số tổ hợp & Nhị thức Newton"
  );
});

test("question-bank: deduplicates identical questions by SHA-256 contentHash and draws balanced exam", async () => {
  clearLocalQuestionBankForTests();

  const exam1: Exam = {
    id: "de-qb-1",
    title: "Kiểm tra Toán 12",
    subject: "Toán 12",
    targetClass: "12A1",
    durationMinutes: 45,
    status: "open",
    createdAt: new Date().toISOString(),
    questions: [
      {
        id: "q1",
        type: "multiple_choice",
        text: "Hàm số $y = x^3 - 3x$ đồng biến trên khoảng nào?",
        options: [
          { id: "A", text: "$(1; +\\infty)$" },
          { id: "B", text: "$(-1; 1)$" },
          { id: "C", text: "$(-\\infty; 1)$" },
          { id: "D", text: "$\\mathbb{R}$" },
        ],
        correctAnswer: "A",
        level: "TH",
      },
      {
        id: "q2",
        type: "short_answer",
        text: "Tính tích phân $\\int_0^2 2x dx$.",
        correctAnswers: ["4"],
        level: "NB",
      },
    ],
  };

  await indexExamQuestionsIntoBank(exam1);
  // Re-indexing with different question IDs should deduplicate cleanly
  await indexExamQuestionsIntoBank({
    ...exam1,
    id: "de-qb-2",
    questions: exam1.questions.map((q, i) => ({ ...q, id: `dup-${i}` })),
  });

  const all = await queryQuestionBank({ grade: "12" });
  assert.equal(all.length, 2);
  assert.equal(computeQuestionHash(exam1.questions[0]), computeQuestionHash({ ...exam1.questions[0], id: "other" }));

  const drawn = await drawExamQuestionsFromBank({
    grade: "12",
    multipleChoiceCount: 1,
    trueFalseCount: 0,
    shortAnswerCount: 1,
  });
  assert.equal(drawn.length, 2);
});
