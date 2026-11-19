import { Exam, Question, StudentSubmission } from "../types";

export type GradeDetail = StudentSubmission["details"][number];

/** "4,9" == "4.9" == " 4.90 ", "3 200" == "3200". Falls back to text compare when not numeric. */
export function matchShortAnswer(user: unknown, accepted: string[]): boolean {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, "").replace(/,/g, ".");
  const u = norm(String(user ?? ""));
  if (!u) return false;
  return accepted.some((a) => {
    const n = norm(a);
    if (!n) return false;
    if (n === u) return true;
    const nu = Number(u);
    const nn = Number(n);
    return Number.isFinite(nu) && Number.isFinite(nn) && Math.abs(nu - nn) < 1e-9;
  });
}

export interface QuestionGradingStrategy<T extends Question = Question> {
  readonly defaultPoints: number;
  grade(question: T, userAns: unknown, maxPoints: number): GradeDetail;
}

class MultipleChoiceGrader implements QuestionGradingStrategy<Extract<Question, { type: "multiple_choice" }>> {
  readonly defaultPoints = 0.25;

  grade(q: Extract<Question, { type: "multiple_choice" }>, userAns: unknown, maxPoints: number): GradeDetail {
    const ok = userAns === q.correctAnswer;
    return {
      questionId: q.id,
      maxPoints,
      explanation: q.explanation,
      isCorrect: ok,
      earnedPoints: ok ? maxPoints : 0,
      userAnswer: userAns ?? "Chưa làm",
      correctAnswer: q.correctAnswer,
    };
  }
}

class TrueFalseGrader implements QuestionGradingStrategy<Extract<Question, { type: "true_false" }>> {
  readonly defaultPoints = 1.0;
  private static readonly BGD_2025_RATIO = [0, 0.1, 0.25, 0.5, 1];

  grade(q: Extract<Question, { type: "true_false" }>, userAns: unknown, maxPoints: number): GradeDetail {
    const sub = (userAns as Record<string, boolean>) || {};
    const right = q.subQuestions.filter((s) => sub[s.id] === s.isCorrect).length;
    const ratio =
      q.subQuestions.length <= 4
        ? (TrueFalseGrader.BGD_2025_RATIO[right] ?? 1)
        : right === q.subQuestions.length
        ? 1
        : right / q.subQuestions.length;

    return {
      questionId: q.id,
      maxPoints,
      explanation: q.explanation,
      isCorrect: right === q.subQuestions.length && right > 0,
      earnedPoints: Number((ratio * maxPoints).toFixed(3)),
      userAnswer: sub,
      correctAnswer: Object.fromEntries(q.subQuestions.map((s) => [s.id, s.isCorrect])),
    };
  }
}

class ShortAnswerGrader implements QuestionGradingStrategy<Extract<Question, { type: "short_answer" }>> {
  readonly defaultPoints = 0.5;

  grade(q: Extract<Question, { type: "short_answer" }>, userAns: unknown, maxPoints: number): GradeDetail {
    const ok = matchShortAnswer(userAns, q.correctAnswers);
    return {
      questionId: q.id,
      maxPoints,
      explanation: q.explanation,
      isCorrect: ok,
      earnedPoints: ok ? maxPoints : 0,
      userAnswer: userAns ?? "Chưa làm",
      correctAnswer: q.correctAnswers.join(" hoặc "),
    };
  }
}

class EssayGrader implements QuestionGradingStrategy<Extract<Question, { type: "essay" }>> {
  readonly defaultPoints = 1.0;

  grade(q: Extract<Question, { type: "essay" }>, userAns: unknown, maxPoints: number): GradeDetail {
    return {
      questionId: q.id,
      maxPoints,
      explanation: q.explanation,
      isCorrect: false,
      earnedPoints: 0,
      userAnswer: userAns ?? "Chưa làm",
      correctAnswer: "Chờ giáo viên chấm",
      needsManualGrade: true,
    };
  }
}

export class ExamGrader {
  private readonly strategies: Record<Question["type"], QuestionGradingStrategy<never>> = {
    multiple_choice: new MultipleChoiceGrader() as QuestionGradingStrategy<never>,
    true_false: new TrueFalseGrader() as QuestionGradingStrategy<never>,
    short_answer: new ShortAnswerGrader() as QuestionGradingStrategy<never>,
    essay: new EssayGrader() as QuestionGradingStrategy<never>,
  };

  gradeQuestion(q: Question, userAns: unknown): GradeDetail {
    const strategy = this.strategies[q.type] as QuestionGradingStrategy<Question>;
    const maxPoints = q.points != null ? q.points : strategy.defaultPoints;
    return strategy.grade(q, userAns, maxPoints);
  }

  summarize(details: GradeDetail[]): { score: number; correctCount: number } {
    const earned = details.reduce((a, d) => a + d.earnedPoints, 0);
    const max = details.reduce((a, d) => a + d.maxPoints, 0);
    return {
      score: max > 0 ? Number(((earned / max) * 10).toFixed(2)) : 0,
      correctCount: details.filter((d) => d.isCorrect).length,
    };
  }

  gradeSubmission(
    exam: Exam,
    studentName: string,
    studentClass: string,
    userAnswers: Record<string, unknown>,
    startedAt: string
  ): StudentSubmission {
    const details = exam.questions.map((q) => this.gradeQuestion(q, userAnswers[q.id]));
    const { score, correctCount } = this.summarize(details);
    return {
      id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      examId: exam.id,
      studentName: studentName.trim(),
      studentClass: studentClass.trim(),
      startedAt,
      submittedAt: new Date().toISOString(),
      score,
      totalScore: 10,
      correctCount,
      totalQuestions: exam.questions.length,
      answers: userAnswers,
      details,
    };
  }
}

export const examGrader = new ExamGrader();
