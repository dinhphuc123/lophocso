import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { Attempt, ClassRoom, DashboardStats, Exam, StudentSubmission } from "./types";
import {
  AttemptMeta,
  AttemptTracker,
  ClassRepository,
  DashboardAnalyticsService,
  ExamRepository,
  SubmissionRepository,
} from "./core/repositories";

let client: SupabaseClient | null = null;

export function isUsingServiceRoleKey(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY);
}

export function getSupabase(): SupabaseClient | null {
  if (client) return client;

  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Server-only Service Role Key is strongly preferred so RLS stays locked against anon clients.
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    return null;
  }

  try {
    client = createClient(url, key, {
      auth: {
        persistSession: false,
      },
    });
    return client;
  } catch (err) {
    console.warn("Failed to initialize Supabase client:", err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// OOP Singleton Repositories & Services
// ---------------------------------------------------------------------------
export const examRepository = new ExamRepository(getSupabase);
export const attemptTracker = new AttemptTracker(getSupabase);
export const submissionRepository = new SubmissionRepository(attemptTracker);
export const classRepository = new ClassRepository();
export const dashboardService = new DashboardAnalyticsService(getSupabase, examRepository, attemptTracker);

// ---------------------------------------------------------------------------
// Backward-Compatible Functional Facade
// ---------------------------------------------------------------------------
export const getExams = (): Exam[] => examRepository.findAllLocal();
export const getExamById = (id: string): Exam | undefined => examRepository.findByIdLocal(id);
export const saveExam = (exam: Exam): Exam => examRepository.saveLocal(exam);
export const deleteExam = (id: string): boolean => examRepository.deleteLocal(id);
export const getExamWithFallback = (id: string): Promise<Exam | undefined> =>
  examRepository.findByIdWithFallback(id);

export const getSubmissions = (examId?: string): StudentSubmission[] =>
  submissionRepository.findAllLocal(examId);
export const saveSubmission = (submission: StudentSubmission): StudentSubmission =>
  submissionRepository.saveLocal(submission);
export const updateSubmission = (
  id: string,
  fn: (s: StudentSubmission) => StudentSubmission
): StudentSubmission | undefined => submissionRepository.updateLocal(id, fn);

export const startAttempt = (examId: string, name: string, cls: string, meta?: AttemptMeta) =>
  attemptTracker.start(examId, name, cls, meta);
export const startAttemptWithSupabase = (examId: string, name: string, cls: string, meta?: AttemptMeta) =>
  attemptTracker.startWithSupabase(examId, name, cls, meta);
export const recordHeartbeat = (
  examId: string,
  name: string,
  cls: string,
  answeredCount?: number,
  totalQuestions?: number,
  meta?: AttemptMeta
): Attempt | undefined => attemptTracker.heartbeat(examId, name, cls, answeredCount, totalQuestions, meta);
export const getActiveAttempts = (examId?: string): Attempt[] => attemptTracker.findActive(examId);
export const getAttempt = (examId: string, name: string, cls: string, studentStt?: number): Attempt | undefined =>
  attemptTracker.findOne(examId, name, cls, studentStt);
export const getAttemptWithSupabase = (
  examId: string,
  name: string,
  cls: string,
  studentStt?: number
): Promise<Attempt | undefined> => attemptTracker.findOneWithSupabase(examId, name, cls, studentStt);
export const hasSubmittedExam = (
  examId: string,
  name: string,
  cls: string,
  studentStt?: number
): Promise<boolean> => attemptTracker.hasSubmittedInSupabase(examId, name, cls, studentStt);

export const getClasses = (): ClassRoom[] => classRepository.findAllLocal();
export const saveClass = (c: ClassRoom): ClassRoom => classRepository.saveLocal(c);
export const deleteClass = (id: string): boolean => classRepository.deleteLocal(id);

export const getDashboardStats = (
  customExams?: Exam[],
  customSubs?: StudentSubmission[],
  filterClass?: string,
  filterExamId?: string
): DashboardStats => dashboardService.compute(customExams, customSubs, filterClass, filterExamId);
export const getDashboardStatsWithSupabase = (
  filterClass?: string,
  filterExamId?: string
): Promise<DashboardStats> => dashboardService.computeWithSupabase(filterClass, filterExamId);
