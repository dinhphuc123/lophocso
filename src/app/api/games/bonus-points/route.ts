import { NextResponse } from "next/server";
import { teacherOnly } from "@/lib/auth";
import { getSupabase, saveClass } from "@/lib/supabase";
import { loadMergedClasses } from "@/app/api/classes/route";
import { ParticipationLog } from "@/lib/types";

/**
 * POST /api/games/bonus-points
 *
 * V1 Clean ĐGTX Star Awarding:
 * Converts teacher-approved game rank rewards into `participationLogs` (`game_reward`)
 * on the selected class without creating fake `Exam` columns in the gradebook.
 */
export async function POST(req: Request) {
  const denied = await teacherOnly(req);
  if (denied) return denied;

  try {
    const body = await req.json();
    const { className, gameTitle, players } = body as {
      className: string;
      gameTitle: string;
      players: Array<{
        studentStt?: number;
        name: string;
        bonusScore: number;
        gameScore: number;
        rank: number;
      }>;
    };

    if (!className || !Array.isArray(players) || players.length === 0) {
      return NextResponse.json({ success: false, error: "Dữ liệu cộng Sao không hợp lệ" }, { status: 400 });
    }

    const allClasses = await loadMergedClasses();
    const targetClass = allClasses.find((c) => c.name.toLowerCase() === className.trim().toLowerCase());
    if (!targetClass) {
      return NextResponse.json({ success: false, error: "Không tìm thấy lớp học" }, { status: 404 });
    }

    const eligiblePlayers = players.filter((p) => p.bonusScore > 0);
    if (eligiblePlayers.length === 0) {
      return NextResponse.json({ success: true, awardedCount: 0 });
    }

    const nowIso = new Date().toISOString();
    const newLogs: ParticipationLog[] = eligiblePlayers.map((p, idx) => {
      const cleanName = p.name.replace(/^#\d+\s+/, "").trim();
      const stars = Math.max(1, Math.round(p.bonusScore));
      return {
        id: `plog-bonus-${Date.now().toString(36)}-${idx}`,
        classId: targetClass.id,
        studentStt: p.studentStt,
        studentName: cleanName,
        category: "game_reward",
        stars,
        note: `Thưởng Sao ĐGTX Game "${gameTitle || "Đấu trường lớp học"}" (Hạng #${p.rank})`,
        createdAt: nowIso,
      };
    });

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

    return NextResponse.json({
      success: true,
      awardedCount: newLogs.length,
      className: targetClass.name,
    });
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error }, { status: 500 });
  }
}
