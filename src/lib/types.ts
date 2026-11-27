export type QuestionType = "multiple_choice" | "true_false" | "short_answer" | "essay";

export interface QuestionOption {
  id: "A" | "B" | "C" | "D";
  text: string;
  imageUrl?: string;
}

export interface MultipleChoiceQuestion {
  id: string;
  type: "multiple_choice";
  text: string;
  options: QuestionOption[];
  correctAnswer: "A" | "B" | "C" | "D";
  /** true when the source file gave no underline / answer key, so correctAnswer is only a placeholder */
  answerUnknown?: boolean;
  explanation?: string;
  level?: "NB" | "TH" | "VD" | "VDC" | string;
  topic?: string;
  imageUrl?: string;
  imageUrls?: string[];
  points?: number;
  timeLimitSec?: number;
}

export interface TrueFalseSubQuestion {
  id: "a" | "b" | "c" | "d";
  text: string;
  level?: "NB" | "TH" | "VD" | "VDC" | string;
  isCorrect: boolean; // true = Đúng, false = Sai
}

export interface TrueFalseQuestion {
  id: string;
  type: "true_false";
  text: string;
  subQuestions: TrueFalseSubQuestion[];
  explanation?: string;
  level?: "NB" | "TH" | "VD" | "VDC" | string;
  topic?: string;
  imageUrl?: string;
  imageUrls?: string[];
  points?: number;
  timeLimitSec?: number;
}

export interface ShortAnswerQuestion {
  id: string;
  type: "short_answer";
  text: string;
  correctAnswers: string[];
  explanation?: string;
  level?: "NB" | "TH" | "VD" | "VDC" | string;
  topic?: string;
  imageUrl?: string;
  imageUrls?: string[];
  points?: number;
  timeLimitSec?: number;
}

export interface EssayQuestion {
  id: string;
  type: "essay";
  text: string;
  explanation?: string;
  level?: "NB" | "TH" | "VD" | "VDC" | string;
  topic?: string;
  imageUrl?: string;
  imageUrls?: string[];
  points?: number;
  timeLimitSec?: number;
}

export type Question = MultipleChoiceQuestion | TrueFalseQuestion | ShortAnswerQuestion | EssayQuestion;

// What a student / game player may see: never the answer key or the solution.
type Common = "id" | "text" | "level" | "topic" | "imageUrl" | "imageUrls" | "points" | "timeLimitSec";
export type PublicQuestion =
  | Pick<MultipleChoiceQuestion, Common | "type" | "options">
  | (Pick<TrueFalseQuestion, Common | "type"> & { subQuestions: Omit<TrueFalseSubQuestion, "isCorrect">[] })
  | Pick<ShortAnswerQuestion, Common | "type">
  | Pick<EssayQuestion, Common | "type">;

export interface Exam {
  id: string;
  code?: string;
  title: string;
  subject: string;
  grade?: string;
  targetClass: string;
  durationMinutes: number;
  deadline?: string;
  status: "open" | "grading" | "draft" | "closed";
  createdAt: string;
  questions: Question[];
}

export type PublicExam = Omit<Exam, "questions"> & { questions: PublicQuestion[] };

/** One student's started attempt; the server owns startedAt so the timer cannot be spoofed. */
export interface Attempt {
  examId: string;
  key: string; // normalized stt or name|class
  studentStt?: number;
  studentName: string;
  studentClass: string;
  examCode?: string;
  startedAt: string;
  lastActiveAt?: string;
  answeredCount?: number;
  totalQuestions?: number;
  tabSwitches?: number;
  submitted: boolean;
}

export interface ClassStudent {
  stt: number; // 1..50
  name: string;
  pin: string; // 4-digit PIN
  sbd?: string;
}

export interface ClassGroup {
  id: string;
  name: string;
  color?: string;
  leader?: string;
  members: string[];
}

export type ActivityCategory = "speech" | "group_work" | "presentation" | "game_reward" | "bonus_other";

export interface ParticipationLog {
  id: string;
  classId: string;
  studentStt?: number;
  studentName: string;
  category: ActivityCategory;
  stars: number;
  groupId?: string;
  groupName?: string;
  isPresenter?: boolean;
  note?: string;
  createdAt: string;
}

export interface ParticipationConfig {
  starsPerPointRatio: number; // default: 1 star = 0.25 bonus points
  maxBonusPerExam: number;    // default: max +2.0 bonus points applied per regular exam (capped at 10.0)
  standaloneColumnStars: number; // default: 20 stars = 10.0 standalone ĐGTX score
  targetExamId?: string;      // specific exam ID or "auto"
  speechDefaultStars: number;
  groupWorkDefaultStars: number;
  presentationMemberStars: number;
  presentationSpeakerStars: number;
}

export interface ClassRoom {
  id: string;
  name: string;
  grade?: string;
  students: string[];
  roster?: ClassStudent[];
  groups?: ClassGroup[];
  participationLogs?: ParticipationLog[];
  participationConfig?: ParticipationConfig;
}

export type SubmissionSource = "online" | "omr" | "game" | "dgtx";

export interface StudentSubmission {
  id: string;
  examId: string;
  studentStt?: number;
  studentName: string;
  studentClass: string;
  examCode?: string;
  tabSwitches?: number;
  source?: SubmissionSource;
  startedAt: string;
  submittedAt: string;
  score: number; // Thang 10
  totalScore: number;
  correctCount: number;
  totalQuestions: number;
  answers: Record<string, unknown>;
  details: {
    questionId: string;
    isCorrect: boolean;
    earnedPoints: number;
    maxPoints: number;
    userAnswer: unknown;
    correctAnswer: unknown;
    explanation?: string;
    /** essay answers wait for the teacher to enter points */
    needsManualGrade?: boolean;
    teacherFeedback?: string;
  }[];
}

export interface ScoreBandSummary {
  excellentCount: number; // >= 8.0
  goodCount: number;      // 6.5 - 7.99
  passCount: number;      // 5.0 - 6.49
  failCount: number;      // < 5.0
  excellentPercent: number;
  goodPercent: number;
  passPercent: number;
  failPercent: number;
}

export interface DashboardStats {
  totalSubmissionsCount: number;
  weeklySubmissionsCount: number;
  weeklyChangePercent: number;
  averageScore: number;
  highScorePercent: number; // >= 8.0
  goodScorePercent: number; // 6.5 - 7.99
  passScorePercent: number; // 5.0 - 6.49
  lowScorePercent: number;  // < 5.0
  scoreBands: ScoreBandSummary;
  activeStudentsNow: number;
  pendingGradingCount: number;
  expiringExamsCount: number;
  draftExamsCount: number;
  dailySubmissions: { day: string; count: number; height: string }[];
  difficultQuestions: {
    examTitle: string;
    questionNo: string;
    topic: string;
    wrongRate: string;
    totalAnswers: number;
  }[];
  liveSessions?: {
    name: string;
    class: string;
    exam: string;
    progress: string;
    time: string;
    tabSwitches?: number;
    status: "active" | "submitted" | "warning";
  }[];
}

export interface GameLeaderboardEntry {
  id: string;
  targetId: string;
  targetType: "exam" | "arcade";
  mode: string;
  className: string;
  studentStt: number;
  studentName: string;
  avatar: string;
  bestScore: number;
  bestAccuracy: number;
  bestTimeMs: number;
  attemptsCount: number;
  starRewarded: boolean;
  updatedAt: string;
}
