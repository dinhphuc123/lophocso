import test from "node:test";
import assert from "node:assert/strict";
import { generateQuestionSolutionAi, generateSimilarQuestionAi } from "../src/lib/gemini-ai";
import type { MultipleChoiceQuestion } from "../src/lib/types";

const sampleMc: MultipleChoiceQuestion = {
  id: "q-orig",
  type: "multiple_choice",
  text: "Tìm đạo hàm của hàm số $y = x^3 + 2x$.",
  options: [
    { id: "A", text: "$3x^2 + 2$" },
    { id: "B", text: "$x^2 + 2$" },
    { id: "C", text: "$3x^2$" },
    { id: "D", text: "$3x + 2$" },
  ],
  correctAnswer: "A",
  level: "NB",
};

test("gemini-ai: generateQuestionSolutionAi parses structured JSON Schema solution cleanly", async () => {
  const mockFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    explanation: "Áp dụng công thức $(x^n)' = nx^{n-1}$, ta có $y' = 3x^2 + 2$. Chọn A.",
                    verifiedAnswer: "A",
                    level: "NB",
                    topic: "Đạo hàm & Quy tắc tính đạo hàm",
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200 }
    );

  const res = await generateQuestionSolutionAi(sampleMc, "fake-key-1234567890", mockFetch);
  assert.equal(res.verifiedAnswer, "A");
  assert.equal(res.level, "NB");
  assert.ok(res.explanation.includes("3x^2 + 2"));
});

test("gemini-ai: generateSimilarQuestionAi builds valid number-swapped Question with inferred timer", async () => {
  const mockFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    text: "Tìm đạo hàm của hàm số $y = x^4 - 5x$.",
                    level: "TH",
                    topic: "Đạo hàm & Quy tắc tính đạo hàm",
                    explanation: "Ta có $y' = 4x^3 - 5$. Chọn B.",
                    options: [
                      { id: "A", text: "$4x^3$" },
                      { id: "B", text: "$4x^3 - 5$" },
                      { id: "C", text: "$x^3 - 5$" },
                      { id: "D", text: "$4x^2 - 5$" },
                    ],
                    correctAnswer: "B",
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200 }
    );

  const cloned = await generateSimilarQuestionAi(sampleMc, "fake-key-1234567890", mockFetch);
  assert.equal(cloned.type, "multiple_choice");
  if (cloned.type === "multiple_choice") {
    assert.equal(cloned.correctAnswer, "B");
    assert.equal(cloned.options.length, 4);
  }
  assert.equal(cloned.timeLimitSec, 60); // TH -> 60s
});
