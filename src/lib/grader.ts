import { Exam, StudentSubmission } from "./types";
import { ExamGrader, GradeDetail, examGrader, matchShortAnswer } from "./core/exam-grader";

export { ExamGrader, examGrader };
export const matchShort = matchShortAnswer;

export const summarize = (details: GradeDetail[]): { score: number; correctCount: number } =>
  examGrader.summarize(details);

export const gradeSubmission = (
  exam: Exam,
  studentName: string,
  studentClass: string,
  userAnswers: Record<string, unknown>,
  startedAt: string
): StudentSubmission =>
  examGrader.gradeSubmission(exam, studentName, studentClass, userAnswers, startedAt);
