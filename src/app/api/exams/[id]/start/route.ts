import { NextResponse } from "next/server";
import { getExamWithFallback, startAttemptWithSupabase } from "@/lib/supabase";
import { loadMergedClasses } from "@/app/api/classes/route";
import { verifyClassStudentPin } from "@/lib/roster";
import { clientIp, rateLimit } from "@/lib/rate-limit";

/** Student starts (or resumes) an attempt; verifies 4-digit PIN when class roster exists. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!rateLimit(`start:${clientIp(req)}`, 120, 60_000)) {
    return NextResponse.json({ success: false, error: "Quá nhiều yêu cầu, thử lại sau" }, { status: 429 });
  }
  const { id } = await params;
  const exam = await getExamWithFallback(id);
  if (!exam) {
    return NextResponse.json({ success: false, error: "Đề thi không tồn tại" }, { status: 404 });
  }
  if (exam.status === "draft" || exam.status === "closed") {
    return NextResponse.json({ success: false, error: "Đề thi chưa mở hoặc đã đóng" }, { status: 403 });
  }
  const body = await req.json().catch(() => ({}));
  const { studentName, studentClass, studentStt, pin, examCode } = body;

  let effectiveName = typeof studentName === "string" ? studentName.trim().slice(0, 60) : "";
  const effectiveClass = typeof studentClass === "string" ? studentClass.trim().slice(0, 20) : "";
  let effectiveStt = typeof studentStt === "number" && studentStt > 0 ? Math.floor(studentStt) : undefined;
  const code = typeof examCode === "string" && examCode.trim() ? examCode.trim().slice(0, 10) : "101";

  // Check if the chosen class (or exam's targetClass) has an official roster requiring PIN verification
  const allClasses = await loadMergedClasses();
  const matchedClass = allClasses.find(
    (c) =>
      c.name.toLowerCase() === (effectiveClass || exam.targetClass || "").toLowerCase() &&
      (c.roster?.length || 0) > 0
  );

  if (matchedClass) {
    if (!effectiveStt || typeof pin !== "string" || !pin.trim()) {
      return NextResponse.json(
        { success: false, error: "Vui lòng chọn tên trong danh sách lớp và nhập Mã PIN 4 số" },
        { status: 401 }
      );
    }
    const verified = verifyClassStudentPin(matchedClass, effectiveStt, pin);
    if (!verified) {
      return NextResponse.json(
        { success: false, error: "Mã PIN 4 số không chính xác. Vui lòng kiểm tra lại!" },
        { status: 401 }
      );
    }
    effectiveName = verified.name;
    effectiveStt = verified.stt;
  }

  if (!effectiveName) {
    return NextResponse.json({ success: false, error: "Vui lòng nhập họ và tên học sinh" }, { status: 400 });
  }

  const res = await startAttemptWithSupabase(id, effectiveName, matchedClass?.name || effectiveClass, {
    studentStt: effectiveStt,
    examCode: code,
  });
  if ("error" in res) {
    return NextResponse.json({ success: false, error: "Em đã nộp bài này rồi" }, { status: 409 });
  }
  return NextResponse.json({
    success: true,
    studentName: effectiveName,
    studentClass: matchedClass?.name || effectiveClass,
    studentStt: effectiveStt,
    startedAt: res.attempt.startedAt,
    resumed: res.resumed,
    tabSwitches: res.attempt.tabSwitches ?? 0,
    durationSeconds: (exam.durationMinutes || 45) * 60,
    serverNow: new Date().toISOString(),
  });
}
