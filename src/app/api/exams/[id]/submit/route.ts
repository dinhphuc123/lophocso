import { NextResponse } from "next/server";
import { gradeSubmission } from "@/lib/grader";
import { shuffleExam } from "@/lib/shuffler";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import {
  getAttemptWithSupabase,
  getExamWithFallback,
  getSupabase,
  hasSubmittedExam,
  saveSubmission,
} from "@/lib/supabase";

const GRACE_MS = 60_000; // network + auto-submit slack

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    if (!rateLimit(`submit:${clientIp(req)}`, 120, 60_000)) {
      return NextResponse.json({ success: false, error: "Quá nhiều yêu cầu, thử lại sau" }, { status: 429 });
    }
    const { id } = await params;
    const exam = await getExamWithFallback(id);
    if (!exam) {
      return NextResponse.json({ success: false, error: "Đề thi không tồn tại" }, { status: 404 });
    }
    if (exam.status !== "open") {
      return NextResponse.json({ success: false, error: "Đề thi chưa mở hoặc đã đóng" }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const {
      studentName,
      studentClass,
      studentStt,
      answers,
      code,
      tabSwitches: clientTabs,
      startedAt: clientStartedAt,
    } = body;

    const name = typeof studentName === "string" ? studentName.trim() : "";
    if (!name) {
      return NextResponse.json({ success: false, error: "Vui lòng nhập họ và tên học sinh" }, { status: 400 });
    }
    const cls = typeof studentClass === "string" ? studentClass.trim().slice(0, 20) : "";
    const stt = typeof studentStt === "number" && studentStt > 0 ? Math.floor(studentStt) : undefined;

    // 1. Check duplicate submission across both RAM and Supabase (survives Serverless cold-starts)
    if (await hasSubmittedExam(id, name, cls, stt)) {
      return NextResponse.json({ success: false, error: "Em đã nộp bài này rồi" }, { status: 409 });
    }

    const attempt = await getAttemptWithSupabase(id, name, cls, stt);
    if (attempt?.submitted) {
      return NextResponse.json({ success: false, error: "Em đã nộp bài này rồi" }, { status: 409 });
    }

    // 2. Server-owned startedAt takes precedence over clientStartedAt
    const validClientStart =
      typeof clientStartedAt === "string" && Number.isFinite(Date.parse(clientStartedAt))
        ? clientStartedAt
        : new Date().toISOString();
    const cappedClientStart =
      Date.parse(validClientStart) > Date.now() ? new Date().toISOString() : validClientStart;
    const effectiveStartedAt = attempt?.startedAt || cappedClientStart;

    if (Date.now() - Date.parse(effectiveStartedAt) > exam.durationMinutes * 60_000 + GRACE_MS) {
      return NextResponse.json({ success: false, error: "Đã hết thời gian làm bài" }, { status: 403 });
    }

    const clean = answers && typeof answers === "object" && !Array.isArray(answers) ? answers : {};
    const effectiveCode =
      (typeof code === "string" && code.trim()) || attempt?.examCode || "101";
    const targetExam = effectiveCode ? shuffleExam(exam, effectiveCode) : exam;

    const submission = gradeSubmission(
      targetExam,
      attempt?.studentName || name,
      attempt?.studentClass || cls || "Tự do",
      clean,
      effectiveStartedAt
    );

    const effectiveStt = attempt?.studentStt ?? stt;
    const effectiveTabSwitches = Math.max(
      attempt?.tabSwitches ?? 0,
      typeof clientTabs === "number" && clientTabs >= 0 ? Math.floor(clientTabs) : 0
    );

    submission.studentStt = effectiveStt;
    submission.examCode = effectiveCode;
    submission.tabSwitches = effectiveTabSwitches;
    submission.source = "online";

    saveSubmission(submission);

    const supabase = getSupabase();
    if (supabase) {
      try {
        const fullRow = {
          id: submission.id,
          exam_id: submission.examId,
          student_stt: submission.studentStt ?? null,
          student_name: submission.studentName,
          class_name: submission.studentClass,
          exam_code: submission.examCode || "101",
          tab_switches: submission.tabSwitches ?? 0,
          source: "online",
          score: submission.score,
          total_score: submission.totalScore,
          answers: submission.answers,
          details: submission.details,
          started_at: submission.startedAt,
          submitted_at: submission.submittedAt,
        };
        const res = await supabase.from("submissions").upsert(fullRow);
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
        console.error("Supabase saveSubmission error:", err);
      }
    }

    return NextResponse.json({ success: true, submission });
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error }, { status: 500 });
  }
}
