import { NextResponse } from "next/server";
import { recordHeartbeat } from "@/lib/supabase";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!rateLimit(`hb:${clientIp(req)}`, 180, 60_000)) {
    return NextResponse.json({ success: false, error: "Quá nhiều yêu cầu, thử lại sau" }, { status: 429 });
  }

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const { studentName, studentClass, studentStt, answeredCount, totalQuestions, tabSwitches } = body;

  const name = typeof studentName === "string" ? studentName.trim().slice(0, 60) : "";
  if (!name) {
    return NextResponse.json({ success: false, error: "Thiếu tên học sinh" }, { status: 400 });
  }

  const cls = typeof studentClass === "string" ? studentClass.trim().slice(0, 20) : "";
  const stt = typeof studentStt === "number" && studentStt > 0 ? Math.floor(studentStt) : undefined;
  const tabs = typeof tabSwitches === "number" && tabSwitches >= 0 ? Math.floor(tabSwitches) : undefined;

  const attempt = recordHeartbeat(
    id,
    name,
    cls,
    typeof answeredCount === "number" ? answeredCount : undefined,
    typeof totalQuestions === "number" ? totalQuestions : undefined,
    { studentStt: stt, tabSwitches: tabs }
  );

  if (!attempt) {
    return NextResponse.json({ success: false, error: "Phiên làm bài không tồn tại" }, { status: 404 });
  }

  return NextResponse.json({ success: true, attempt });
}
