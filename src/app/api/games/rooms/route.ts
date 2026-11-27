import { NextResponse } from "next/server";
import {
  createGameRoom,
  GameControlMode,
  GameMode,
  GamePacingMode,
  viewRoom,
} from "@/lib/game-store";
import { teacherOnly } from "@/lib/auth";
import { loadMergedClasses } from "@/app/api/classes/route";

export async function POST(req: Request) {
  const denied = await teacherOnly(req);
  if (denied) return denied;
  try {
    const body = await req.json();
    const {
      examId,
      arcadeGameId,
      arcadeQuestionCount = 12,
      mode = "arena",
      controlMode = "mobile_pin",
      pacingMode = "synchronized",
      rushDurationSec = 300,
      teamMode = false,
      className,
      questionTimers,
    } = body;

    const resolvedExamId =
      typeof arcadeGameId === "string" && arcadeGameId.trim()
        ? `arcade:${arcadeGameId.trim()}`
        : examId;

    if (!resolvedExamId) {
      return NextResponse.json({ success: false, error: "Thiếu mã đề thi examId" }, { status: 400 });
    }

    const VALID_MODES: GameMode[] = [
      "arena",
      "bomb",
      "race",
      "golden_bell",
      "mystery_box",
      "cyber_gates",
    ];
    if (!VALID_MODES.includes(mode)) {
      return NextResponse.json({ success: false, error: "Chế độ chơi không hợp lệ" }, { status: 400 });
    }

    const VALID_CONTROL: GameControlMode[] = ["mobile_pin", "tv_teams", "plickers_class"];
    const safeControl: GameControlMode = VALID_CONTROL.includes(controlMode)
      ? controlMode
      : "mobile_pin";

    const VALID_PACING: GamePacingMode[] = ["synchronized", "rush", "untimed"];
    const safePacing: GamePacingMode = VALID_PACING.includes(pacingMode)
      ? pacingMode
      : "synchronized";

    let initialRoster: Array<{ stt: number; name: string }> | undefined;
    if (safeControl === "plickers_class") {
      const classes = await loadMergedClasses();
      const targetCls =
        (typeof className === "string" && className
          ? classes.find((c) => c.name.toLowerCase() === className.toLowerCase())
          : undefined) || classes[0];
      if (targetCls?.roster && targetCls.roster.length > 0) {
        initialRoster = targetCls.roster.map((r) => ({ stt: r.stt, name: r.name }));
      }
    }

    const room = await createGameRoom(resolvedExamId, mode as GameMode, {
      controlMode: safeControl,
      pacingMode: safePacing,
      rushDurationSec: Number(rushDurationSec) || 300,
      teamMode: Boolean(teamMode),
      arcadeGameId: typeof arcadeGameId === "string" ? arcadeGameId.trim() : undefined,
      arcadeQuestionCount: Number(arcadeQuestionCount) || 12,
      className: typeof className === "string" ? className.trim() : undefined,
      initialRoster,
      questionTimers:
        questionTimers && typeof questionTimers === "object" ? questionTimers : undefined,
    });

    return NextResponse.json({ success: true, room: viewRoom(room) });
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error }, { status: 500 });
  }
}
