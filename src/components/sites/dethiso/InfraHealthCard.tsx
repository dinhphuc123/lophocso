"use client";

import { useState } from "react";
import { CheckCircle2, Database, RefreshCw, AlertTriangle } from "lucide-react";

interface HealthData {
  latencyMs: number;
  supabase: {
    configured: boolean;
    usingServiceRoleKey: boolean;
    reachable: boolean;
    examCount: number | null;
    error?: string;
  };
  realtime: {
    adapter: string;
    redisConfigured: boolean;
  };
}

export function InfraHealthCard() {
  const [checking, setChecking] = useState(false);
  const [health, setHealth] = useState<HealthData | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const runCheck = async () => {
    setChecking(true);
    setErr(null);
    try {
      const res = await fetch("/api/health");
      const data = await res.json();
      if (data.success) {
        setHealth(data);
      } else {
        setErr(data.error || "Không thể kiểm tra hạ tầng");
      }
    } catch {
      setErr("Lỗi kết nối máy chủ");
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="p-6 rounded-2xl border border-border bg-card space-y-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 flex items-center justify-center">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-base text-foreground">Hạ tầng Database &amp; Realtime</h3>
            <p className="text-xs text-muted-foreground">
              Kiểm tra trực tiếp kết nối Supabase PostgreSQL &amp; Upstash Redis
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={runCheck}
          disabled={checking}
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`} />
          <span>{checking ? "Đang kiểm tra..." : "Ping kết nối ngay"}</span>
        </button>
      </div>

      {err && (
        <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">{err}</div>
      )}

      {health && (
        <div className="p-4 rounded-xl bg-muted/40 border border-border text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Supabase Database:</span>
            <span
              className={`font-bold flex items-center gap-1 ${
                health.supabase.reachable ? "text-emerald-600" : "text-amber-600"
              }`}
            >
              {health.supabase.reachable ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Đã kết nối ({health.supabase.examCount ?? 0} đề · {health.latencyMs}ms)
                </>
              ) : (
                <>
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {health.supabase.configured
                    ? `Lỗi truy vấn: ${health.supabase.error || "RLS"}`
                    : "Chưa cấu hình (đang dùng bộ nhớ tạm)"}
                </>
              )}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Khóa bảo mật RLS (Service Role):</span>
            <span className={health.supabase.usingServiceRoleKey ? "font-bold text-emerald-600" : "font-bold text-amber-600"}>
              {health.supabase.usingServiceRoleKey ? "✓ Đã cấu hình Service Role Key" : "⚠️ Đang dùng Anon Key (khuyên thêm SUPABASE_SERVICE_ROLE_KEY)"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Đồng bộ Realtime phòng Game:</span>
            <span className={health.realtime.redisConfigured ? "font-bold text-emerald-600" : "font-bold text-amber-600"}>
              {health.realtime.redisConfigured
                ? `✓ Upstash Redis (${health.realtime.adapter})`
                : `Fallback (${health.realtime.adapter}) — khuyên thêm UPSTASH_REDIS_REST_URL cho lớp > 35 HS`}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
