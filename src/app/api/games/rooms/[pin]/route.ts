import { NextResponse } from "next/server";
import { getGameRoom, joinGameRoom, submitPlayerAnswer, updateRoomControl, viewRoom } from "@/lib/game-store";
import { teacherOnly } from "@/lib/auth";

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
      const { playerName, avatar, playerId } = body;
      // BUG10: validate playerName before passing to game store
      if (typeof playerName !== "string" || !playerName.trim()) {
        return NextResponse.json({ success: false, error: "Tên học sinh không được để trống" }, { status: 400 });
      }
      const safeName = playerName.trim().slice(0, 60);
      const safeAvatar = typeof avatar === "string" ? avatar.slice(0, 20) : undefined;
      const res = await joinGameRoom(pin, safeName, safeAvatar, typeof playerId === "string" ? playerId : undefined);
      return NextResponse.json({
        success: true,
        player: res.player,
        room: viewRoom(res.room),
      });
    }

    if (action === "answer") {
      const { playerId, questionIndex, answer } = body;
      // BUG11: validate playerId is a non-empty string (game-store already checks player exists in room)
      if (typeof playerId !== "string" || !playerId) {
        return NextResponse.json({ success: false, error: "Thiếu playerId" }, { status: 400 });
      }
      const res = await submitPlayerAnswer(pin, playerId, questionIndex, answer);
      return NextResponse.json({
        success: true,
        isCorrect: res.isCorrect,
        earnedScore: res.earnedScore,
        room: viewRoom(res.room),
      });
    }

    if (action === "control") {
      const authErr = await teacherOnly(req);
      if (authErr) return authErr;

      const { command } = body; // 'start' | 'next' | 'reveal' | 'end'
      const updated = await updateRoomControl(pin, command);
      return NextResponse.json({ success: true, room: viewRoom(updated) });
    }

    return NextResponse.json({ success: false, error: "Action không hợp lệ" }, { status: 400 });
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error }, { status: 500 });
  }
}
