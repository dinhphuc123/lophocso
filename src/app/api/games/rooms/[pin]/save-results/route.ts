import { NextResponse } from "next/server";
import { teacherOnly } from "@/lib/auth";
import { getGameRoom } from "@/lib/game-store";
import { getSupabase, saveClass } from "@/lib/supabase";
import { loadMergedClasses } from "@/app/api/classes/route";
import { ParticipationLog } from "@/lib/types";

/**
 * POST /api/games/rooms/[pin]/save-results
 *
 * V1 Clean Gradebook Integration:
 * Does NOT pollute `exams` with fake 0-question game exams!
 * Instead, awards ĐGTX Participation Stars (`game_reward`) directly into the target class's
 * `participationLogs` (Top 1: +3 stars, Top 2: +2 stars, Top 3 & players >= 50% correct: +1 star).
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

    const body = await req.json().catch(() => ({}));
    const requestedClass =
      (typeof body.className === "string" && body.className.trim()) || room.className || "";

    const allClasses = await loadMergedClasses();
    const targetClass =
      allClasses.find((c) => c.name.toLowerCase() === requestedClass.toLowerCase()) || allClasses[0];

    if (!targetClass) {
      return NextResponse.json({
        success: true,
        savedCount: 0,
        message: "Chưa tạo lớp học để ghi Sao ĐGTX (không tạo cột điểm rác).",
      });
    }

    const sorted = Object.values(room.players).sort((a, b) => b.score - a.score);
    const nowIso = new Date().toISOString();
    const newLogs: ParticipationLog[] = [];

    sorted.forEach((p, idx) => {
      const rank = idx + 1;
      const accuracy = room.totalQuestions > 0 ? (p.correctCount || 0) / room.totalQuestions : 0;
      let stars = 0;
      if (rank === 1 && p.score > 0) stars = 3;
      else if (rank === 2 && p.score > 0) stars = 2;
      else if ((rank === 3 && p.score > 0) || accuracy >= 0.5) stars = 1;

      if (stars > 0) {
        const cleanName = p.name.replace(/^#\d+\s+/, "").trim();
        newLogs.push({
          id: `plog-game-${pin}-${idx}-${Date.now().toString(36)}`,
          classId: targetClass.id,
          studentStt: p.studentStt,
          studentName: cleanName,
          category: "game_reward",
          stars,
          note: `Thưởng Game "${room.examTitle}" (Hạng #${rank})`,
          createdAt: nowIso,
        });
      }
    });

    if (newLogs.length > 0) {
      const updated = {
        ...targetClass,
        participationLogs: [...newLogs, ...(targetClass.participationLogs || [])],
      };
      saveClass(updated);
      const supabase = getSupabase();
      if (supabase) {
        try {
          await supabase
            .from("classes")
            .update({ participation_logs: updated.participationLogs })
            .eq("id", updated.id);
        } catch {}
      }
    }

    return NextResponse.json({
      success: true,
      savedCount: newLogs.length,
      className: targetClass.name,
      message: `Đã thưởng Sao ĐGTX cho ${newLogs.length} học sinh lớp ${targetClass.name}!`,
    });
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error }, { status: 500 });
  }
}
