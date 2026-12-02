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
  buyFarmScarecrowInRoom,
  harvestFarmCropInRoom,
  reelGoldMineInRoom,
  sendCheerInRoom,
  verifyPlayerSecretInRoom,
  viewRoom,
} from "@/lib/game-store";
import type { CheerEmojiId, RpgClassId, TowerKind } from "@/lib/game-levels";
import { isTeacher, teacherOnly } from "@/lib/auth";
import { clientIp, rateLimit } from "@/lib/rate-limit";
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
    const ip = clientIp(req);
    // School Wi-Fi NAT friendly rate limit (600 req/min per room-IP allows 50 students simultaneously while stopping DoS floods)
    if (!rateLimit(`room:${pin}:${ip}`, 600, 60_000)) {
      return NextResponse.json({ success: false, error: "Quá nhiều yêu cầu, vui lòng thử lại sau giây lát" }, { status: 429 });
    }

    const body = await req.json();
    const { action } = body;

    if (action === "join") {
      if (!rateLimit(`join:${pin}:${ip}`, 80, 60_000)) {
        return NextResponse.json({ success: false, error: "Tốc độ vào phòng quá nhanh, thử lại sau 1 phút" }, { status: 429 });
      }
      const { playerName, avatar, playerId, playerSecret, studentStt, studentPin, className, teamId, baseXp, rpgClass, towerKind } = body;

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
            if (!rateLimit(`badpin:${pin}:${ip}`, 15, 60_000)) {
              return NextResponse.json(
                { success: false, error: "Nhập sai PIN quá nhiều lần, vui lòng đợi 1 phút!" },
                { status: 429 }
              );
            }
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
      const safeRpgClass =
        typeof rpgClass === "string" && ["warrior", "mage", "healer"].includes(rpgClass)
          ? (rpgClass as RpgClassId)
          : undefined;
      const safeTowerKind =
        typeof towerKind === "string" && ["ice", "fire", "lightning"].includes(towerKind)
          ? (towerKind as TowerKind)
          : undefined;
      const res = await joinGameRoom(
        pin,
        resolvedName,
        safeAvatar,
        typeof playerId === "string" ? playerId : undefined,
        resolvedStt,
        safeTeamId,
        typeof playerSecret === "string" ? playerSecret : undefined,
        typeof baseXp === "number" ? baseXp : undefined,
        safeRpgClass,
        safeTowerKind
      );
      const roomView = viewRoom(res.room);
      const publicMe = roomView.players.find((p) => p.id === res.player.id) || res.player;
      return NextResponse.json({
        success: true,
        player: publicMe,
        playerSecret: res.player.secret,
        room: roomView,
      });
    }

    if (action === "answer") {
      const { playerId, playerSecret, questionIndex, answer } = body;
      if (typeof playerId !== "string" || !playerId) {
        return NextResponse.json({ success: false, error: "Thiếu playerId" }, { status: 400 });
      }
      const teacherBypass = await isTeacher(req);
      if (!teacherBypass && !(await verifyPlayerSecretInRoom(pin, playerId, playerSecret))) {
        return NextResponse.json(
          { success: false, error: "Phiên người chơi không hợp lệ hoặc đã hết hạn" },
          { status: 403 }
        );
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
      const { playerId, playerSecret, boxIndex, targetPlayerId } = body;
      if (typeof playerId !== "string" || typeof boxIndex !== "number") {
        return NextResponse.json({ success: false, error: "Thiếu thông tin mở hộp" }, { status: 400 });
      }
      const teacherBypass = await isTeacher(req);
      if (!teacherBypass && !(await verifyPlayerSecretInRoom(pin, playerId, playerSecret))) {
        return NextResponse.json(
          { success: false, error: "Phiên người chơi không hợp lệ hoặc đã hết hạn" },
          { status: 403 }
        );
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
      const { playerId, playerSecret } = body;
      if (typeof playerId !== "string" || !playerId) {
        return NextResponse.json({ success: false, error: "Thiếu playerId" }, { status: 400 });
      }
      const teacherBypass = await isTeacher(req);
      if (!teacherBypass && !(await verifyPlayerSecretInRoom(pin, playerId, playerSecret))) {
        return NextResponse.json(
          { success: false, error: "Phiên người chơi không hợp lệ hoặc đã hết hạn" },
          { status: 403 }
        );
      }
      const res = await activateRushPowerUpInRoom(pin, playerId);
      return NextResponse.json({
        success: true,
        kind: res.kind,
        banner: res.banner,
        room: viewRoom(res.room),
      });
    }

    if (action === "harvest_crop") {
      const { playerId, playerSecret } = body;
      if (typeof playerId !== "string" || !playerId) {
        return NextResponse.json({ success: false, error: "Thiếu playerId" }, { status: 400 });
      }
      const teacherBypass = await isTeacher(req);
      if (!teacherBypass && !(await verifyPlayerSecretInRoom(pin, playerId, playerSecret))) {
        return NextResponse.json(
          { success: false, error: "Phiên người chơi không hợp lệ hoặc đã hết hạn" },
          { status: 403 }
        );
      }
      const res = await harvestFarmCropInRoom(pin, playerId);
      return NextResponse.json({
        success: true,
        harvestedStage: res.harvestedStage,
        earnedScore: res.earnedScore,
        banner: res.banner,
        room: viewRoom(res.room),
      });
    }

    if (action === "buy_scarecrow") {
      const { playerId, playerSecret } = body;
      if (typeof playerId !== "string" || !playerId) {
        return NextResponse.json({ success: false, error: "Thiếu playerId" }, { status: 400 });
      }
      const teacherBypass = await isTeacher(req);
      if (!teacherBypass && !(await verifyPlayerSecretInRoom(pin, playerId, playerSecret))) {
        return NextResponse.json(
          { success: false, error: "Phiên người chơi không hợp lệ hoặc đã hết hạn" },
          { status: 403 }
        );
      }
      const res = await buyFarmScarecrowInRoom(pin, playerId);
      return NextResponse.json({
        success: true,
        banner: res.banner,
        room: viewRoom(res.room),
      });
    }

    if (action === "reel_gold") {
      const { playerId, playerSecret, slotIndex } = body;
      if (typeof playerId !== "string" || !playerId) {
        return NextResponse.json({ success: false, error: "Thiếu playerId" }, { status: 400 });
      }
      const teacherBypass = await isTeacher(req);
      if (!teacherBypass && !(await verifyPlayerSecretInRoom(pin, playerId, playerSecret))) {
        return NextResponse.json(
          { success: false, error: "Phiên người chơi không hợp lệ hoặc đã hết hạn" },
          { status: 403 }
        );
      }
      const res = await reelGoldMineInRoom(pin, playerId, Number(slotIndex) || 0);
      return NextResponse.json({
        success: true,
        slot: res.slot,
        earnedScore: res.earnedScore,
        veinName: res.veinName,
        veinIcon: res.veinIcon,
        banner: res.banner,
        room: viewRoom(res.room),
      });
    }

    if (action === "cheer") {
      const { playerId, playerSecret, emojiId } = body;
      if (typeof playerId !== "string" || !playerId) {
        return NextResponse.json({ success: false, error: "Thiếu playerId" }, { status: 400 });
      }
      const teacherBypass = await isTeacher(req);
      if (!teacherBypass && !(await verifyPlayerSecretInRoom(pin, playerId, playerSecret))) {
        return NextResponse.json(
          { success: false, error: "Phiên người chơi không hợp lệ hoặc đã hết hạn" },
          { status: 403 }
        );
      }
      const safeEmoji: CheerEmojiId =
        typeof emojiId === "string" && ["fire", "clap", "rocket", "brain"].includes(emojiId)
          ? (emojiId as CheerEmojiId)
          : "fire";
      const res = await sendCheerInRoom(pin, playerId, safeEmoji);
      return NextResponse.json({
        success: true,
        cheer: res.cheer,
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
        playerId: typeof body.playerId === "string" ? body.playerId : undefined,
      });
      return NextResponse.json({ success: true, room: viewRoom(updated) });
    }

    return NextResponse.json({ success: false, error: "Action không hợp lệ" }, { status: 400 });
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err);
    const status = error.includes("khóa")
      ? 423
      : error.includes("không tồn tại")
      ? 404
      : error.includes("đầy") || error.includes("đã đóng") || error.includes("tạm dừng")
      ? 409
      : 400;
    return NextResponse.json({ success: false, error }, { status });
  }
}
