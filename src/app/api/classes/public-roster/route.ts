import { NextResponse } from "next/server";
import { loadMergedClasses } from "@/app/api/classes/route";
import { toPublicClassRoster, verifyClassStudentPin } from "@/lib/roster";
import { clientIp, rateLimit } from "@/lib/rate-limit";

/**
 * Public endpoint for student devices:
 * - GET: returns class list + student `{ stt, name, sbd }` WITHOUT exposing any PINs.
 * - POST: verifies `{ className, stt, pin }` in constant time with rate limiting.
 */
export async function GET(req: Request) {
  const targetClass = new URL(req.url).searchParams.get("class")?.trim();
  const all = await loadMergedClasses();
  const filtered =
    targetClass && targetClass !== "Toàn trường"
      ? all.filter((c) => c.name.toLowerCase() === targetClass.toLowerCase())
      : all;

  return NextResponse.json({
    success: true,
    classes: filtered.map(toPublicClassRoster),
  });
}

export async function POST(req: Request) {
  if (!rateLimit(`pinverify:${clientIp(req)}`, 30, 60_000)) {
    return NextResponse.json(
      { success: false, error: "Thử sai quá nhiều lần, vui lòng đợi 1 phút" },
      { status: 429 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const className = typeof body.className === "string" ? body.className.trim() : "";
  const stt = Number(body.stt);
  const pin = typeof body.pin === "string" ? body.pin.trim() : "";

  if (!className || !Number.isFinite(stt) || stt <= 0 || !pin) {
    return NextResponse.json(
      { success: false, error: "Vui lòng chọn Lớp, Tên học sinh và nhập Mã PIN 4 số" },
      { status: 400 }
    );
  }

  const all = await loadMergedClasses();
  const cls = all.find((c) => c.name.toLowerCase() === className.toLowerCase());
  if (!cls) {
    return NextResponse.json({ success: false, error: "Không tìm thấy lớp học" }, { status: 404 });
  }

  const matched = verifyClassStudentPin(cls, stt, pin);
  if (!matched) {
    return NextResponse.json(
      { success: false, error: "Mã PIN 4 số không đúng. Em hãy kiểm tra lại mã PIN thầy/cô cấp!" },
      { status: 401 }
    );
  }

  return NextResponse.json({
    success: true,
    student: {
      classId: cls.id,
      className: cls.name,
      stt: matched.stt,
      name: matched.name,
      sbd: matched.sbd,
    },
  });
}
