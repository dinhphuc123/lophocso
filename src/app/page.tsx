"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  FileText,
  ArrowRight,
  Sparkles,
  Gamepad2,
  GraduationCap,
  Layers,
  Printer,
  Users,
  QrCode,
  Camera,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";

type FeatureCategory = "all" | "exam" | "game";

const FEATURE_CARDS = [
  {
    id: "docx",
    category: "exam" as const,
    icon: Layers,
    iconBg: "bg-blue-600 text-white",
    cardBg: "bg-sky-50/75 dark:bg-card border-sky-200/70 dark:border-border",
    title: "Trích xuất Word .docx chuẩn Toán",
    desc: "Tự động đọc công thức OMML sang KaTeX, giữ nguyên bảng 2 cột, hình vẽ và cảnh báo thông minh nếu câu hỏi bị thiếu hình.",
  },
  {
    id: "matrix",
    category: "exam" as const,
    icon: Printer,
    iconBg: "bg-amber-600 text-white",
    cardBg: "bg-amber-50/75 dark:bg-card border-amber-200/70 dark:border-border",
    title: "Trộn 4 mã đề & Ma trận CV 7991",
    desc: "Đảo ngẫu nhiên câu hỏi, phương án kèm phiếu soi đáp án A-B-C-D, bản đặc tả và chấm bài đủ 4 dạng chuẩn BGD 2025.",
  },
  {
    id: "pin_game",
    category: "game" as const,
    icon: Gamepad2,
    iconBg: "bg-indigo-600 text-white",
    cardBg: "bg-indigo-50/75 dark:bg-card border-indigo-200/70 dark:border-border",
    title: "Game Phòng PIN 4 Sân Khấu V2",
    desc: "Đua F1, Rung Chuông Vàng 50 ghế, Chiếc Hộp Bí Ẩn, Boss RPG. Hỗ trợ Đấu 4 Tổ, Blooket Rush Power-ups và Chữa Top 3 câu sai.",
  },
  {
    id: "plickers",
    category: "game" as const,
    icon: QrCode,
    iconBg: "bg-emerald-600 text-white",
    cardBg: "bg-emerald-50/75 dark:bg-card border-emerald-200/70 dark:border-border",
    title: "Plickers 50 Mã & 4 Tổ Trên Tivi",
    desc: "Tổ chức trò chơi tương tác cả lớp ngay cả khi không dùng điện thoại HS: quét thẻ A-B-C-D bằng camera hoặc 4 Tổ giơ tay trên Tivi.",
  },
  {
    id: "omr",
    category: "exam" as const,
    icon: Camera,
    iconBg: "bg-rose-600 text-white",
    cardBg: "bg-rose-50/75 dark:bg-card border-rose-200/70 dark:border-border",
    title: "Chấm phiếu OMR & Giám sát Online",
    desc: "Chấm phiếu trắc nghiệm giấy bằng camera điện thoại, đồng thời hỗ trợ thi online chống chuyển tab và khóa nộp đúp.",
  },
  {
    id: "classes",
    category: "game" as const,
    icon: Users,
    iconBg: "bg-teal-600 text-white",
    cardBg: "bg-teal-50/75 dark:bg-card border-teal-200/70 dark:border-border",
    title: "Sổ Sao ĐGTX & Tự luyện 24/7",
    desc: "Nhập lớp từ Excel, cấp STT + PIN 4 số riêng, tự động cộng Sao ĐGTX khi HS tự luyện đạt ≥ 80% và phục thù câu sai.",
  },
];

export default function HomePage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"exam" | "game">("exam");
  const [featureFilter, setFeatureFilter] = useState<FeatureCategory>("all");
  const [examCode, setExamCode] = useState("");
  const [gamePin, setGamePin] = useState("");

  const handleJoinExam = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = examCode.trim();
    if (!clean) return;
    router.push(`/exam/${clean}`);
  };

  const handleJoinGame = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = gamePin.trim();
    if (!clean) return;
    router.push(`/play/${clean}`);
  };

  const visibleFeatures =
    featureFilter === "all"
      ? FEATURE_CARDS
      : FEATURE_CARDS.filter((f) => f.category === featureFilter);

  return (
    <div className="min-h-screen bg-aurora-soft text-foreground flex flex-col">
      {/* Floating Pill Sticky Header */}
      <div className="sticky top-0 z-40 px-4 pt-3">
        <header className="max-w-6xl mx-auto px-4 sm:px-5 h-16 rounded-2xl border border-border/80 bg-card/85 backdrop-blur-md shadow-navy-sm flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-sm font-black text-lg">
              L
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-base tracking-tight text-foreground">Lớp Học Số</span>
              <span className="text-[10px] font-bold text-blue-700 bg-blue-50 dark:bg-blue-950/70 dark:text-blue-300 border border-blue-200 dark:border-blue-800 px-2 py-0.5 rounded-full">
                BGD 2025
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-xs font-bold text-muted-foreground">
            <a href="#tinh-nang" className="hover:text-foreground transition-colors">
              Tính năng
            </a>
            <Link href="/play" className="hover:text-foreground transition-colors">
              Vào phòng PIN
            </Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/teacher/dashboard"
              className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer shadow-sm shadow-blue-600/20 transition-all flex items-center gap-1.5"
            >
              <GraduationCap className="w-4 h-4" />
              <span>Dành cho Giáo viên</span>
            </Link>
          </div>
        </header>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl mx-auto w-full px-4 py-10 md:py-16 space-y-16">
        {/* 2-Column Balanced Hero */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-7 space-y-5 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-card/90 border border-blue-200/80 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-bold shadow-2xs">
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
              <span>Tiện ích Dạy học &amp; Khảo thí THPT · 100% Không quảng cáo</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-foreground leading-[1.15]">
              Lớp Học Số <br />
              <span className="text-blue-600 dark:text-blue-400">Dạy học tiện lợi.</span>{" "}
              <span className="text-emerald-600 dark:text-emerald-400">Khảo thí thông minh.</span>
            </h1>

            <p className="text-sm sm:text-base text-muted-foreground leading-relaxed max-w-xl mx-auto lg:mx-0">
              Chuyển đổi đề Word <code>.docx</code> giữ nguyên công thức Toán KaTeX &amp; hình vẽ, trộn mã đề chuẩn cấu trúc Bộ Giáo dục 2025, chấm phiếu OMR và khuấy động lớp học với 4 sân khấu Game PIN chuẩn quốc tế.
            </p>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 pt-1 text-xs font-semibold text-foreground/80">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Miễn phí &amp; Không quảng cáo</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Chuẩn 4 phần BGD 2025</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                <span>Chạy được cả lớp 0 điện thoại</span>
              </span>
            </div>
          </div>

          {/* Elevated Student Quick-Entry Card */}
          <div className="lg:col-span-5">
            <div className="w-full max-w-md mx-auto p-6 sm:p-7 rounded-3xl border border-border/80 bg-card shadow-navy-lg space-y-5">
              <div className="space-y-1">
                <div className="text-[11px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  Cổng vào nhanh Học sinh
                </div>
                <h2 className="text-lg font-extrabold text-foreground">
                  Nhập mã để bắt đầu ngay
                </h2>
              </div>

              {/* Tab selector */}
              <div className="flex items-center p-1 bg-muted rounded-xl text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setActiveTab("exam")}
                  className={`flex-1 py-2 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    activeTab === "exam"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-blue-600" />
                  <span>Làm bài kiểm tra</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("game")}
                  className={`flex-1 py-2 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    activeTab === "game"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Gamepad2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Vào đấu trí (PIN)</span>
                </button>
              </div>

              {activeTab === "exam" ? (
                <form onSubmit={handleJoinExam} className="space-y-3">
                  <input
                    type="text"
                    placeholder="Nhập mã đề thi (VD: de-xxxx)"
                    value={examCode}
                    onChange={(e) => setExamCode(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-input bg-background text-sm focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                    required
                  />
                  <button
                    type="submit"
                    className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm cursor-pointer shadow-sm shadow-blue-600/20 transition-all flex items-center justify-center gap-2"
                  >
                    <span>Vào phòng thi</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={handleJoinGame} className="space-y-3">
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Nhập mã Game PIN (6 chữ số)"
                    value={gamePin}
                    onChange={(e) => setGamePin(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-input bg-background text-sm font-mono tracking-widest text-center focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                    required
                  />
                  <button
                    type="submit"
                    className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm cursor-pointer shadow-sm shadow-emerald-600/20 transition-all flex items-center justify-center gap-2"
                  >
                    <span>Tham gia đấu trí</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}

              <p className="text-[11px] text-muted-foreground text-center leading-relaxed">
                Học sinh cũng có thể bấm trực tiếp đường link Zalo hoặc quét mã QR trên màn chiếu của Thầy/Cô.
              </p>
            </div>
          </div>
        </section>

        {/* Feature Showcase Section with Category Filter */}
        <section id="tinh-nang" className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="text-[11px] font-black uppercase tracking-widest text-blue-600 dark:text-blue-400">
                Hệ sinh thái toàn diện
              </div>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">
                Mọi công cụ giáo viên THPT cần trong 1 nơi
              </h2>
            </div>

            <div className="inline-flex items-center p-1 rounded-full bg-card border border-border shadow-2xs self-start sm:self-auto text-xs font-bold">
              {(
                [
                  { id: "all", label: "Tất cả" },
                  { id: "exam", label: "Khảo thí BGD" },
                  { id: "game", label: "Game lớp học" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFeatureFilter(tab.id)}
                  className={`px-3.5 py-1.5 rounded-full transition-all cursor-pointer ${
                    featureFilter === tab.id
                      ? "bg-blue-600 text-white shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleFeatures.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.id}
                  className={`p-6 rounded-3xl border shadow-navy-sm hover:-translate-y-0.5 transition-all space-y-3.5 ${item.cardBg}`}
                >
                  <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shadow-sm ${item.iconBg}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-extrabold text-base text-foreground">{item.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border/70 bg-card/60 py-6 text-center text-xs text-muted-foreground">
        <p>© 2025–2026 Lớp Học Số · Nền tảng Khảo thí BGD 2025 &amp; Game Phòng PIN Lớp Học.</p>
      </footer>
    </div>
  );
}
