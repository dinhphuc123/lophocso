import { NextResponse } from "next/server";
import {
  getGameRoom,
  joinGameRoom,
  openMysteryBoxInRoom,
  RoomControlCommand,
  submitPlayerAnswer,
  TeamId,
  updateRoomControl,
  activateRushPowerUpInRoom,
  viewRoom,
} from "@/lib/game-store";
import { teacherOnly } from "@/lib/auth";
import { loadMergedClasses } from "@/app/api/classes/route";
import { verifyClassStudentPin } from "@/lib/roster";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ pin: string }> }
) {
  const { pin } = await params;
  const room = await getGameRoom(pin);

  if (!room) {
    return NextResponse.json({ success: false, error: "Phòng thi không tồn tại" }, { status: 404 });
  }

  return NextResponse.json({ success: true, room: viewRoom(room) });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ pin: string }> }
) {
  try {
    const { pin } = await params;
    const body = await req.json();
    const { action } = body;

    if (action === "join") {
      const { playerName, avatar, playerId, studentStt, studentPin, className, teamId } = body;

      let resolvedName = typeof playerName === "string" ? playerName.trim().slice(0, 60) : "";
      let resolvedStt = typeof studentStt === "number" ? studentStt : undefined;

      // Optional 4-digit PIN verification against class roster when joining with Class + STT + PIN
      if (resolvedStt && typeof studentPin === "string" && studentPin.trim()) {
        const classes = await loadMergedClasses();
        const targetCls = classes.find(
          (c) => c.name.toLowerCase() === String(className || "").trim().toLowerCase()
        );
        if (targetCls) {
          const verified = verifyClassStudentPin(targetCls, resolvedStt, studentPin);
          if (!verified) {
            return NextResponse.json(
              { success: false, error: "Mã PIN 4 số của học sinh không chính xác!" },
              { status: 401 }
            );
          }
          resolvedName = `#${String(verified.stt).padStart(2, "0")} ${verified.name}`;
          resolvedStt = verified.stt;
        }
      }

      if (!resolvedName) {
        return NextResponse.json({ success: false, error: "Tên học sinh không được để trống" }, { status: 400 });
      }

      const safeAvatar = typeof avatar === "string" ? avatar.slice(0, 20) : undefined;
      const safeTeamId =
        typeof teamId === "string" && ["team_1", "team_2", "team_3", "team_4"].includes(teamId)
          ? (teamId as TeamId)
          : undefined;
      const res = await joinGameRoom(
        pin,
        resolvedName,
        safeAvatar,
        typeof playerId === "string" ? playerId : undefined,
        resolvedStt,
        safeTeamId
      );
      return NextResponse.json({
        success: true,
        player: res.player,
        room: viewRoom(res.room),
      });
    }

    if (action === "answer") {
      const { playerId, questionIndex, answer } = body;
      if (typeof playerId !== "string" || !playerId) {
        return NextResponse.json({ success: false, error: "Thiếu playerId" }, { status: 400 });
      }
      const res = await submitPlayerAnswer(pin, playerId, Number(questionIndex) || 0, answer);
      return NextResponse.json({
        success: true,
        isCorrect: res.isCorrect,
        earnedScore: res.earnedScore,
        explanation: res.explanation,
        correctAnswer: res.correctAnswer,
        room: viewRoom(res.room),
      });
    }

    if (action === "open_box") {
      const { playerId, boxIndex, targetPlayerId } = body;
      if (typeof playerId !== "string" || typeof boxIndex !== "number") {
        return NextResponse.json({ success: false, error: "Thiếu thông tin mở hộp" }, { status: 400 });
      }
      const res = await openMysteryBoxInRoom(
        pin,
        playerId,
        boxIndex,
        typeof targetPlayerId === "string" ? targetPlayerId : undefined
      );
      return NextResponse.json({
        success: true,
        item: res.item,
        banner: res.banner,
        room: viewRoom(res.room),
      });
    }

    if (action === "use_powerup") {
      const { playerId } = body;
      if (typeof playerId !== "string" || !playerId) {
        return NextResponse.json({ success: false, error: "Thiếu playerId" }, { status: 400 });
      }
      const res = await activateRushPowerUpInRoom(pin, playerId);
      return NextResponse.json({
        success: true,
        kind: res.kind,
        banner: res.banner,
        room: viewRoom(res.room),
      });
    }

    if (action === "control") {
      const authErr = await teacherOnly(req);
      if (authErr) return authErr;

      const command = body.command as RoomControlCommand;
      const updated = await updateRoomControl(pin, command, {
        seconds: typeof body.seconds === "number" ? body.seconds : undefined,
        reviveCount: typeof body.reviveCount === "number" ? body.reviveCount : undefined,
      });
      return NextResponse.json({ success: true, room: viewRoom(updated) });
    }

    return NextResponse.json({ success: false, error: "Action không hợp lệ" }, { status: 400 });
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error }, { status: 500 });
  }
}
