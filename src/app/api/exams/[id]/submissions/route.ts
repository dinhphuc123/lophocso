import { NextResponse } from "next/server";
import { teacherOnly } from "@/lib/auth";
import { gradeSubmission } from "@/lib/grader";
import { shuffleExam } from "@/lib/shuffler";
import {
  getActiveAttempts,
  getExamWithFallback,
  getSubmissions,
  getSupabase,
  saveSubmission,
} from "@/lib/supabase";
import { StudentSubmission } from "@/lib/types";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await teacherOnly(req);
  if (denied) return denied;
  try {
    const { id } = await params;
    const exam = await getExamWithFallback(id);
    if (!exam) {
      return NextResponse.json({ success: false, error: "Đề thi không tồn tại" }, { status: 404 });
    }

    let submissions = getSubmissions(id);
    const supabase = getSupabase();
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from("submissions")
          .select("*")
          .eq("exam_id", id)
          .order("submitted_at", { ascending: false });

        if (!error && Array.isArray(data) && data.length > 0) {
          const localMap = new Map(submissions.map((s) => [s.id, s]));
          for (const row of data) {
            const subId = String(row.id);
            if (!localMap.has(subId)) {
              const details = Array.isArray(row.details) ? row.details : [];
              const mapped: StudentSubmission = {
                id: subId,
                examId: String(row.exam_id || id),
                studentStt: typeof row.student_stt === "number" ? row.student_stt : undefined,
                studentName: String(row.student_name || "Học sinh"),
                studentClass: String(row.class_name || "Tự do"),
                examCode: row.exam_code ? String(row.exam_code) : undefined,
                tabSwitches: typeof row.tab_switches === "number" ? row.tab_switches : 0,
                source: (row.source as StudentSubmission["source"]) || "online",
                startedAt: String(row.started_at || row.submitted_at || new Date().toISOString()),
                submittedAt: String(row.submitted_at || new Date().toISOString()),
                score: Number(row.score) || 0,
                totalScore: Number(row.total_score) || 10,
                correctCount: details.filter((d: { isCorrect?: boolean }) => d?.isCorrect).length,
                totalQuestions: exam.questions.length,
                answers: (row.answers && typeof row.answers === "object" ? row.answers : {}) as Record<string, unknown>,
                details,
              };
              saveSubmission(mapped);
              localMap.set(subId, mapped);
            }
          }
          submissions = Array.from(localMap.values());
        }
      } catch (err) {
        console.warn("Supabase fetch submissions fallback error:", err);
      }
    }

    return NextResponse.json({
      success: true,
      exam,
      submissions,
      activeAttempts: getActiveAttempts(id),
    });
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error }, { status: 500 });
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await teacherOnly(req);
  if (denied) return denied;
  try {
    const { id } = await params;
    const exam = await getExamWithFallback(id);
    if (!exam) {
      return NextResponse.json({ success: false, error: "Đề thi không tồn tại" }, { status: 404 });
    }

    const { studentName, studentClass, studentStt, answers, code, overrideScore, source } = await req.json();
    const name = typeof studentName === "string" && studentName.trim() ? studentName.trim() : "Học sinh OMR";
    const cls = typeof studentClass === "string" && studentClass.trim() ? studentClass.trim() : exam.targetClass || "12A1";
    const stt = typeof studentStt === "number" && studentStt > 0 ? Math.floor(studentStt) : undefined;
    const cleanAnswers = answers && typeof answers === "object" && !Array.isArray(answers) ? answers : {};
    const effectiveCode = typeof code === "string" && code.trim() ? code.trim() : "101";
    const targetExam = effectiveCode ? shuffleExam(exam, effectiveCode) : exam;

    const submission = gradeSubmission(targetExam, name, cls, cleanAnswers, new Date().toISOString());
    submission.studentStt = stt;
    submission.examCode = effectiveCode;
    submission.source = source || "omr";
    if (typeof overrideScore === "number" && Number.isFinite(overrideScore)) {
      submission.score = Math.min(10, Math.max(0, Number(overrideScore.toFixed(2))));
    }

    saveSubmission(submission);

    const supabase = getSupabase();
    if (supabase) {
      try {
        const fullPayload = {
          id: submission.id,
          exam_id: submission.examId,
          student_stt: submission.studentStt ?? null,
          student_name: submission.studentName,
          class_name: submission.studentClass,
          exam_code: submission.examCode || "101",
          source: submission.source || "omr",
          score: submission.score,
          total_score: submission.totalScore,
          answers: submission.answers,
          details: submission.details,
          started_at: submission.startedAt,
          submitted_at: submission.submittedAt,
        };
        const res = await supabase.from("submissions").upsert(fullPayload);
        if (res.error) {
          await supabase.from("submissions").upsert({
            id: submission.id,
            exam_id: submission.examId,
            student_name: submission.studentName,
            class_name: submission.studentClass,
            score: submission.score,
            total_score: submission.totalScore,
            answers: submission.answers,
            details: submission.details,
            started_at: submission.startedAt,
            submitted_at: submission.submittedAt,
          });
        }
      } catch (err) {
        console.error("Supabase OMR saveSubmission error:", err);
      }
    }

    return NextResponse.json({ success: true, submission });
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error }, { status: 500 });
  }
}
