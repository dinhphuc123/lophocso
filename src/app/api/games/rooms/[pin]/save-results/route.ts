import { NextResponse } from "next/server";
import { teacherOnly } from "@/lib/auth";
import { getGameRoom } from "@/lib/game-store";
import { saveSubmission, saveExam, getExamWithFallback } from "@/lib/db";
import { getSupabase } from "@/lib/supabase";
import { Exam, StudentSubmission } from "@/lib/types";

/**
 * POST /api/games/rooms/[pin]/save-results
 *
 * Automatically converts each player's game score to a grade-book submission.
 * Score formula: (playerScore / maxScore) × 10 (rounded to 1 decimal, min 0, max 10).
 * Creates a virtual "game exam" entry so the grade-book shows a named column.
 *
 * Teacher-only: requires auth cookie.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ pin: string }> }
) {
  const denied = await teacherOnly(req);
  if (denied) return denied;

  try {
    const { pin } = await params;
    const room = await getGameRoom(pin);

    if (!room) {
      return NextResponse.json({ success: false, error: "Phòng thi không tồn tại" }, { status: 404 });
    }
    if (room.state !== "ended") {
      return NextResponse.json({ success: false, error: "Trận đấu chưa kết thúc" }, { status: 400 });
    }

    const players = Object.values(room.players);
    if (players.length === 0) {
      return NextResponse.json({ success: false, error: "Không có học sinh nào trong phòng" }, { status: 400 });
    }

    // Determine class name from body (optional) or leave as "Game" fallback
    const body = await req.json().catch(() => ({}));
    const className: string = typeof body.className === "string" && body.className.trim()
      ? body.className.trim()
      : "Lớp game";

    // Calculate max score for normalisation
    const maxScore = Math.max(...players.map((p) => p.score), 1);

    // Create a virtual exam entry for the grade-book column
    const examId = `game-result-${pin}-${Date.now().toString(36)}`;
    const sourceExam = await getExamWithFallback(room.examId);
    const gameExam: Exam = {
      id: examId,
      title: `Kết quả game: ${room.examTitle}`,
      subject: sourceExam?.subject || "Trò chơi học tập",
      targetClass: className,
      durationMinutes: 0,
      status: "closed",
      createdAt: new Date().toISOString(),
      questions: [],
    };
    saveExam(gameExam);

    const supabase = getSupabase();
    if (supabase) {
      try {
        await supabase.from("exams").upsert({
          id: gameExam.id,
          title: gameExam.title,
          subject: gameExam.subject,
          grade: "12",
          status: gameExam.status,
          duration: 0,
          target_class: gameExam.targetClass,
          total_questions: 0,
          questions: [],
          created_at: gameExam.createdAt,
        });
      } catch (err) {
        console.warn("Supabase upsert gameExam error:", err);
      }
    }

    // Create one submission per player
    const nowIso = new Date().toISOString();
    const baseTs = Date.now().toString(36);
    let savedCount = 0;

    for (const player of players) {
      // Quy đổi: (điểm game / điểm cao nhất) × 10, giữ 1 chữ số thập phân
      const score10 = Math.max(0, Math.min(10, Number(((player.score / maxScore) * 10).toFixed(1))));

      const sub: StudentSubmission = {
        id: `sub-game-${baseTs}-${Math.random().toString(36).slice(2, 8)}`,
        examId,
        studentName: player.name,
        studentClass: className,
        score: score10,
        totalScore: 10,
        correctCount: player.correctCount ?? (player.lastAnswer?.isCorrect ? 1 : 0),
        totalQuestions: room.totalQuestions,
        answers: { gameScore: player.score, maxGameScore: maxScore, mode: room.mode },
        details: [],
        startedAt: nowIso,
        submittedAt: nowIso,
      };

      saveSubmission(sub);
      savedCount++;

      if (supabase) {
        try {
          await supabase.from("submissions").upsert({
            id: sub.id,
            exam_id: sub.examId,
            student_name: sub.studentName,
            class_name: sub.studentClass,
            score: sub.score,
            total_score: sub.totalScore,
            answers: sub.answers,
            details: [],
            started_at: sub.startedAt,
            submitted_at: sub.submittedAt,
          });
        } catch (err) {
          console.warn("Supabase upsert game submission error:", err);
        }
      }
    }

    return NextResponse.json({
      success: true,
      examId,
      savedCount,
      message: `Đã lưu kết quả ${savedCount} học sinh vào sổ điểm`,
    });
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error }, { status: 500 });
  }
}
