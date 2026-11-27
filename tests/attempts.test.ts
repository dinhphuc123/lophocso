import test from "node:test";
import assert from "node:assert/strict";
import {
  startAttempt,
  recordHeartbeat,
  getActiveAttempts,
  saveSubmission,
  saveExam,
  getExamWithFallback,
  hasSubmittedExam,
} from "../src/lib/supabase";
import { StudentSubmission, Exam } from "../src/lib/types";

test("attempts: starts an attempt and lists in getActiveAttempts", () => {
  const examId = `exam-test-${Date.now()}`;
  const studentName = "Nguyễn Văn Online";
  const studentClass = "12A1";

  const res = startAttempt(examId, studentName, studentClass, { studentStt: 5, examCode: "102" });
  assert.ok("attempt" in res);
  assert.equal(res.attempt.studentName, studentName);
  assert.equal(res.attempt.studentStt, 5);
  assert.equal(res.attempt.examCode, "102");
  assert.equal(res.attempt.submitted, false);

  const activeList = getActiveAttempts(examId);
  assert.ok(activeList.some((a) => a.studentName === studentName));
});

test("attempts: updates heartbeat, answeredCount, and monotonic tabSwitches", () => {
  const examId = `exam-test-${Date.now()}`;
  const studentName = "Trần Thị Trắc Nghiệm";
  const studentClass = "12A2";

  startAttempt(examId, studentName, studentClass, { studentStt: 12 });
  const updated = recordHeartbeat(examId, studentName, studentClass, 5, 20, { studentStt: 12, tabSwitches: 3 });
  assert.ok(updated);
  assert.equal(updated.answeredCount, 5);
  assert.equal(updated.totalQuestions, 20);
  assert.equal(updated.tabSwitches, 3);

  // Refreshing tab on client sending tabSwitches=1 must NOT decrease server recorded tabSwitches=3
  const afterRefresh = recordHeartbeat(examId, studentName, studentClass, 6, 20, { studentStt: 12, tabSwitches: 1 });
  assert.equal(afterRefresh?.tabSwitches, 3);
});

test("attempts: blocks duplicate start/submit after submission is saved", async () => {
  const examId = `exam-test-${Date.now()}`;
  const studentName = "Lê Hoàn Thành";
  const studentClass = "12A3";

  startAttempt(examId, studentName, studentClass, { studentStt: 8 });
  assert.ok(getActiveAttempts(examId).some((a) => a.studentName === studentName));

  const sub: StudentSubmission = {
    id: `sub-${Date.now()}`,
    examId,
    studentStt: 8,
    studentName,
    studentClass,
    tabSwitches: 2,
    startedAt: new Date().toISOString(),
    submittedAt: new Date().toISOString(),
    score: 9.0,
    totalScore: 10,
    correctCount: 18,
    totalQuestions: 20,
    answers: {},
    details: [],
  };

  saveSubmission(sub);
  const activeAfter = getActiveAttempts(examId);
  assert.equal(activeAfter.some((a) => a.studentName === studentName), false);
  assert.equal(await hasSubmittedExam(examId, studentName, studentClass, 8), true);
  assert.deepEqual(startAttempt(examId, studentName, studentClass, { studentStt: 8 }), { error: "submitted" });
});

test("getExamWithFallback: finds exam in memory cache", async () => {
  const examId = `exam-cache-${Date.now()}`;
  const mockExam: Exam = {
    id: examId,
    title: "Đề kiểm tra bộ nhớ đệm",
    subject: "Toán 12",
    targetClass: "12A1",
    durationMinutes: 45,
    status: "open",
    createdAt: new Date().toISOString(),
    questions: [],
  };

  saveExam(mockExam);
  const found = await getExamWithFallback(examId);
  assert.ok(found);
  assert.equal(found.id, examId);
  assert.equal(found.title, mockExam.title);
});
