import { NextResponse } from "next/server";
import { listLeaderboardEntries, recordLeaderboardAttempt } from "@/lib/leaderboard";
import { getExamWithFallback } from "@/lib/supabase";
import { getCyberGatesPresetExam } from "@/lib/cyber-gates-presets";
import { gradeSubmission } from "@/lib/grader";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const targetId = url.searchParams.get("targetId") || "";
  const className = url.searchParams.get("class") || undefined;
  if (!targetId) {
    return NextResponse.json({ success: false, error: "Thiếu targetId" }, { status: 400 });
  }
  const entries = await listLeaderboardEntries(targetId, className);
  return NextResponse.json({ success: true, entries });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const targetId = String(body.targetId || "").trim();
    const targetType = body.targetType === "arcade" ? "arcade" : "exam";

    if (!targetId) {
      return NextResponse.json({ success: false, error: "Thiếu targetId" }, { status: 400 });
    }

    let computedScore = Number(body.score) || 0;
    let computedAccuracy = Number(body.accuracyPercent) || 0;
    let targetTitle = typeof body.targetTitle === "string" ? body.targetTitle : targetId;
    let revealDetails: unknown = undefined;

    // For Solo Exam games, grade server-side so answers are never leaked before completion
    if (targetType === "exam" && body.answers && typeof body.answers === "object") {
      const exam = getCyberGatesPresetExam(targetId) || (await getExamWithFallback(targetId));
      if (!exam) {
        return NextResponse.json({ success: false, error: "Không tìm thấy đề tự luyện" }, { status: 404 });
      }
      targetTitle = exam.title;
      const playableExam = {
        ...exam,
        questions: exam.questions.filter((q) => q.type !== "essay"),
      };
      const graded = gradeSubmission(
        playableExam,
        String(body.studentName || "Học sinh"),
        String(body.className || "Tự do"),
        body.answers as Record<string, unknown>,
        new Date().toISOString()
      );
      computedAccuracy =
        graded.totalQuestions > 0
          ? Number(((graded.correctCount / graded.totalQuestions) * 100).toFixed(1))
          : 0;
      const speedBonus = Math.max(
        0,
        Math.round(playableExam.questions.length * 60 - Math.min(3600, (Number(body.timeMs) || 60000) / 1000))
      );
      computedScore = graded.correctCount * 200 + speedBonus * 2;
      revealDetails = graded.details;
    }

    const res = await recordLeaderboardAttempt({
      targetId,
      targetType,
      targetTitle,
      mode: String(body.mode || "race"),
      className: String(body.className || "Tự do"),
      studentStt: Number(body.studentStt) || 0,
      studentPin: typeof body.studentPin === "string" ? body.studentPin : undefined,
      studentName: String(body.studentName || "Học sinh"),
      avatar: String(body.avatar || "fox"),
      score: computedScore,
      accuracyPercent: computedAccuracy,
      timeMs: Number(body.timeMs) || 30_000,
    });

    const leaderboard = await listLeaderboardEntries(targetId, res.entry.className);

    return NextResponse.json({
      success: true,
      entry: res.entry,
      starJustAwarded: res.starJustAwarded,
      details: revealDetails,
      leaderboard,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}
