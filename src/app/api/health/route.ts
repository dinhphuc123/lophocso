import { NextResponse } from "next/server";
import { teacherOnly } from "@/lib/auth";
import { getSupabase, isUsingServiceRoleKey } from "@/lib/supabase";
import { getGameRoomAdapter } from "@/lib/redis-adapter";

export async function GET(req: Request) {
  const denied = await teacherOnly(req);
  if (denied) return denied;

  const t0 = Date.now();
  const supabase = getSupabase();
  const adapter = getGameRoomAdapter();

  let supabaseReachable = false;
  let supabaseError: string | undefined;
  let examCount: number | null = null;

  if (supabase) {
    try {
      const { count, error } = await supabase
        .from("exams")
        .select("id", { count: "exact", head: true });
      if (error) {
        supabaseError = error.message;
      } else {
        supabaseReachable = true;
        examCount = count ?? 0;
      }
    } catch (err: unknown) {
      supabaseError = err instanceof Error ? err.message : String(err);
    }
  }

  return NextResponse.json({
    success: true,
    latencyMs: Date.now() - t0,
    supabase: {
      configured: Boolean(supabase),
      usingServiceRoleKey: isUsingServiceRoleKey(),
      reachable: supabaseReachable,
      examCount,
      error: supabaseError,
    },
    realtime: {
      adapter: adapter.name,
      redisConfigured: Boolean(
        (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) ||
          process.env.REDIS_URL
      ),
    },
  });
}
