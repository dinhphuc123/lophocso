"use client";

import { Suspense, useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  LockKeyhole,
  Eye,
  EyeOff,
  KeyRound,
  ArrowLeft,
  Layers,
  Gamepad2,
  Camera,
  ShieldCheck,
} from "lucide-react";

function LoginForm() {
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [hasCustomPw, setHasCustomPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/auth/login")
      .then((r) => r.json())
      .then((d) => {
        if (d.hasCustomPassword) setHasCustomPw(true);
      })
      .catch(() => {});
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: password.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      setBusy(false);
      if (!data.success) {
        return setError(data.error || "Sai mật khẩu");
      }
      // Force direct navigation so the new auth cookie is reliably sent
      const target = next && next.startsWith("/teacher") ? next : "/teacher/dashboard";
      window.location.href = target;
    } catch {
      setBusy(false);
      setError("Lỗi kết nối máy chủ");
    }
  };

  const handleFillDefault = () => {
    setPassword("giaovien");
    setError(null);
  };

  return (
    <form
      onSubmit={submit}
      className="w-full max-w-md mx-auto bg-card border border-border/80 rounded-3xl p-7 sm:p-8 space-y-5 shadow-navy-lg"
    >
      <div className="space-y-2">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm shadow-blue-600/20">
          <LockKeyhole className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-extrabold text-foreground tracking-tight">Đăng nhập Giáo viên</h2>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Truy cập kho đề thi, ma trận CV 7991, sổ sao ĐGTX và phòng Game PIN trực tiếp.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 dark:bg-rose-950/60 dark:border-rose-800 dark:text-rose-300 text-xs space-y-1"
        >
          <div className="font-bold">{error}</div>
          {!hasCustomPw && (
            <div className="text-[11px] opacity-90">
              Gợi ý: Mật khẩu mặc định là <strong>giaovien</strong> (hỗ trợ cả gõ dấu <strong>giáo viên</strong>).
            </div>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-semibold text-foreground">
          <label htmlFor="password-input">Mật khẩu quản trị</label>
          {!hasCustomPw && (
            <button
              type="button"
              onClick={handleFillDefault}
              className="text-[11px] text-blue-600 hover:text-blue-700 dark:text-blue-400 font-bold cursor-pointer"
            >
              Điền nhanh &quot;giaovien&quot;
            </button>
          )}
        </div>

        <div className="relative">
          <input
            id="password-input"
            type={showPassword ? "text" : "password"}
            required
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Nhập mật khẩu giáo viên..."
            className="w-full pl-4 pr-11 py-3 rounded-xl border border-input bg-background text-sm font-normal focus:outline-hidden focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            tabIndex={-1}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground cursor-pointer"
            title={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {!hasCustomPw && (
          <p className="text-[11px] text-muted-foreground">
            Mật khẩu thử nghiệm mặc định:{" "}
            <code className="px-1.5 py-0.5 rounded bg-muted font-bold text-foreground">giaovien</code>
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={busy}
        className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold disabled:opacity-60 cursor-pointer shadow-sm shadow-blue-600/20 transition-all flex items-center justify-center gap-2"
      >
        <KeyRound className="w-4 h-4" />
        <span>{busy ? "Đang xác thực..." : "Đăng nhập vào bảng điều khiển"}</span>
      </button>

      <div className="pt-3 text-center border-t border-border/60">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Quay về trang chủ</span>
        </Link>
      </div>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-aurora-soft flex items-center justify-center p-4 sm:p-8">
      <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Left Column: Workflow Showcase (orders below form on mobile) */}
        <div className="lg:col-span-6 order-2 lg:order-1 space-y-6">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white font-black text-xl shadow-sm">
              L
            </div>
            <div>
              <div className="font-black text-lg text-foreground leading-none">Lớp Học Số</div>
              <div className="text-[11px] font-semibold text-muted-foreground mt-0.5">
                Khảo thí BGD 2025 &amp; Game Lớp học
              </div>
            </div>
          </Link>

          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-black text-foreground leading-snug tracking-tight">
              Từ file Word <span className="text-blue-600 dark:text-blue-400">.docx</span> đến tiết dạy tương tác trong{" "}
              <span className="text-emerald-600 dark:text-emerald-400">30 giây</span>
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Không quảng cáo, không giới hạn sĩ số lớp. Mọi dữ liệu đề thi và điểm số thuộc toàn quyền kiểm soát của Thầy/Cô.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="p-3.5 rounded-2xl bg-card/75 backdrop-blur-sm border border-border/70 flex items-center gap-3 shadow-navy-sm">
              <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div className="text-xs">
                <div className="font-bold text-foreground">Bóc tách công thức KaTeX &amp; Hình vẽ</div>
                <div className="text-muted-foreground">Tự tạo ma trận CV 7991 &amp; đảo 4 mã đề in A4.</div>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-card/75 backdrop-blur-sm border border-border/70 flex items-center gap-3 shadow-navy-sm">
              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Gamepad2 className="w-4 h-4" />
              </div>
              <div className="text-xs">
                <div className="font-bold text-foreground">4 Sân khấu Game PIN &amp; Plickers 50 mã</div>
                <div className="text-muted-foreground">Đấu 4 Tổ, Blooket Rush Power-ups &amp; Chữa Top 3 câu sai.</div>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-card/75 backdrop-blur-sm border border-border/70 flex items-center gap-3 shadow-navy-sm">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Camera className="w-4 h-4" />
              </div>
              <div className="text-xs">
                <div className="font-bold text-foreground">Chấm OMR Camera &amp; Tự luyện 24/7</div>
                <div className="text-muted-foreground">Tự động cộng Sao ĐGTX và Phục thù câu sai chuẩn Quizizz.</div>
              </div>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 text-[11px] font-semibold text-muted-foreground">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Bảo mật Cookie HMAC-SHA256 · PBKDF2 · AES-256-GCM</span>
          </div>
        </div>

        {/* Right Column: Login Card (orders first on mobile) */}
        <div className="lg:col-span-6 order-1 lg:order-2">
          <Suspense fallback={<div className="text-xs text-muted-foreground text-center">Đang tải...</div>}>
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
