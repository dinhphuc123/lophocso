import { NextResponse } from "next/server";
import { getDashboardStatsWithSupabase } from "@/lib/supabase";
import { teacherOnly } from "@/lib/auth";

export async function GET(req: Request) {
  const denied = await teacherOnly(req);
  if (denied) return denied;
  try {
    const stats = await getDashboardStatsWithSupabase();
    return NextResponse.json({ success: true, stats });
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error }, { status: 500 });
  }
}
