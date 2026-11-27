import test from "node:test";
import assert from "node:assert/strict";
import { parseExamText } from "../src/lib/parser";
import { inferQuestionTimeSec, applyBulkQuestionTimer } from "../src/lib/question-timer";

test("question-timer: maps NB->30s, TH->60s, VD->90s, VDC->120s and TF->120s", () => {
  assert.equal(inferQuestionTimeSec({ type: "multiple_choice", level: "NB" }), 30);
  assert.equal(inferQuestionTimeSec({ type: "multiple_choice", level: "TH" }), 60);
  assert.equal(inferQuestionTimeSec({ type: "short_answer", level: "VD" }), 90);
  assert.equal(inferQuestionTimeSec({ type: "multiple_choice", level: "VDC" }), 120);
  assert.equal(inferQuestionTimeSec({ type: "true_false", level: "NB" }), 120);
});

test("parser: extracts explicit [90s] / [45s] / [2p] inline timer tags and falls back to level defaults", () => {
  const raw = `
Câu 1. [NB] [45s] Đạo hàm của $x^3$ là:
<u>A.</u> $3x^2$
B. $x^2$
C. $3x$
D. $x^3$

Câu 2. [VD] Cho hàm số $y = x^3 - 3x$. Tìm giá trị cực đại.
Trả lời: [[2]]

Câu 3. [VDC] [2p] Bài toán tối ưu vận tốc.
Trả lời: [[15]]
`;
  const qs = parseExamText(raw);
  assert.equal(qs.length, 3);
  assert.equal(qs[0].timeLimitSec, 45);
  assert.ok(!qs[0].text.includes("[45s]"));
  assert.equal(qs[1].timeLimitSec, 90);
  assert.equal(qs[2].timeLimitSec, 120);

  const untimed = applyBulkQuestionTimer(qs, 0);
  assert.ok(untimed.every((q) => q.timeLimitSec === 0));
});
