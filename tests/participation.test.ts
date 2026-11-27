import test from "node:test";
import assert from "node:assert/strict";
import {
  applyBonusToStudentExams,
  computeStudentParticipation,
  DEFAULT_PARTICIPATION_CONFIG,
  generateBalancedGroups,
} from "../src/lib/participation";
import { computeScoreBands } from "../src/lib/core/repositories";
import { ParticipationLog } from "../src/lib/types";

test("participation: generateBalancedGroups splits students evenly into N groups", () => {
  const students = ["An", "Bình", "Châu", "Dũng", "Em", "Giang", "Hà", "Hải"];
  const groups = generateBalancedGroups(students, 4, false);
  assert.equal(groups.length, 4);
  assert.equal(groups[0].members.length, 2);
  assert.equal(groups[3].members.length, 2);
  assert.equal(groups[0].leader, "An");
});

test("participation: computeStudentParticipation sums speech, group_work and presentation stars and distinguishes duplicate names by studentStt", () => {
  const groups = generateBalancedGroups(["Nguyễn Văn An", "Trần Thị Bích"], 2, false);
  const logs: ParticipationLog[] = [
    {
      id: "l1",
      classId: "c1",
      studentStt: 1,
      studentName: "Nguyễn Văn An",
      category: "speech",
      stars: 2,
      createdAt: "2026-01-01",
    },
    {
      id: "l2",
      classId: "c1",
      studentStt: 1,
      studentName: "nguyễn văn an",
      category: "group_work",
      stars: 1,
      groupName: "Tổ 1",
      createdAt: "2026-01-01",
    },
    {
      id: "l3",
      classId: "c1",
      studentStt: 1,
      studentName: "Nguyễn Văn An",
      category: "presentation",
      stars: 2,
      isPresenter: true,
      createdAt: "2026-01-01",
    },
    {
      id: "l4-dup-name",
      classId: "c1",
      studentStt: 22, // Another student also named Nguyễn Văn An!
      studentName: "Nguyễn Văn An",
      category: "speech",
      stars: 5,
      createdAt: "2026-01-01",
    },
  ];

  const bd1 = computeStudentParticipation("Nguyễn Văn An", logs, groups, DEFAULT_PARTICIPATION_CONFIG, 1);
  assert.equal(bd1.speechStars, 2);
  assert.equal(bd1.groupWorkStars, 1);
  assert.equal(bd1.presentationStars, 2);
  assert.equal(bd1.totalStars, 5);
  assert.equal(bd1.totalBonusPoints, 1.25);
  assert.equal(bd1.standaloneScore10, 2.5);
  assert.equal(bd1.groupName, "Tổ 1");

  const bd22 = computeStudentParticipation("Nguyễn Văn An", logs, groups, DEFAULT_PARTICIPATION_CONFIG, 22);
  assert.equal(bd22.totalStars, 5);
  assert.equal(bd22.speechStars, 5);
});

test("participation: applyBonusToStudentExams caps exam score at 10.0, respects maxBonusPerExam, and rolls over remainder", () => {
  const logs: ParticipationLog[] = [
    {
      id: "l1",
      classId: "c1",
      studentName: "Lê Hoàng Nam",
      category: "speech",
      stars: 12,
      createdAt: "2026-01-01",
    },
  ];

  const result = applyBonusToStudentExams(
    "Lê Hoàng Nam",
    ["ex1", "ex2"],
    { ex1: 9.0, ex2: 7.0 },
    logs,
    [],
    {
      ...DEFAULT_PARTICIPATION_CONFIG,
      starsPerPointRatio: 0.25,
      maxBonusPerExam: 1.5,
    }
  );

  assert.equal(result.examAdjustments.ex1.bonusApplied, 1.0);
  assert.equal(result.examAdjustments.ex1.finalScore, 10.0);
  assert.equal(result.examAdjustments.ex2.bonusApplied, 1.5);
  assert.equal(result.examAdjustments.ex2.finalScore, 8.5);
  assert.equal(result.totalBonusApplied, 2.5);
  assert.equal(result.remainingBankedBonus, 0.5);
  assert.equal(result.rawAvgScore, 8.0);
  assert.equal(result.finalAvgScore, 9.25);
});

test("analytics: computeScoreBands counts real Giỏi / Khá / Đạt / Chưa đạt distributions without fake ratios", () => {
  const bands = computeScoreBands([
    { score: 9.5 },
    { score: 8.0 },
    { score: 7.25 },
    { score: 6.5 },
    { score: 5.0 },
    { score: 4.75 },
  ]);
  assert.equal(bands.excellentCount, 2);
  assert.equal(bands.goodCount, 2);
  assert.equal(bands.passCount, 1);
  assert.equal(bands.failCount, 1);
  assert.equal(bands.excellentPercent, 33);
  assert.equal(bands.goodPercent, 33);
  assert.equal(bands.passPercent, 17);
  assert.equal(bands.failPercent, 17);
});
