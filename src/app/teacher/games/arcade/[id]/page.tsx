"use client";

import { use, useState } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Volume2, VolumeX, Maximize2, Minimize2, Sparkles, BookOpen, Clock, Users } from "lucide-react";
import { ARCADE_GAMES } from "@/lib/arcade-catalog";
import { MathArcadeEngine } from "@/components/games/math-arcade/MathArcadeEngine";

export default function ArcadeGamePage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const game = ARCADE_GAMES.find((g) => g.id === resolvedParams.id);

  const [sound, setSound] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  if (!game) {
    notFound();
  }

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      setIsFullscreen(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-border">
        <div className="flex items-center gap-3">
          <Link
            href="/teacher/games?tab=arcade"
            className="p-2 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors inline-flex items-center gap-1.5 text-sm font-medium"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kho Arcade Toán THPT</span>
          </Link>
          <span className="text-border">|</span>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400">
            {game.category}
          </span>
          <span className="text-xs text-muted-foreground font-medium">
            {game.grades} • ~{game.minutes} phút
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setSound(!sound)}
            className={`p-2 rounded-lg border text-sm font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
              sound
                ? "bg-muted border-border text-foreground hover:bg-muted/80"
                : "bg-background border-border text-muted-foreground hover:bg-muted"
            }`}
          >
            {sound ? <Volume2 className="w-4 h-4 text-emerald-500" /> : <VolumeX className="w-4 h-4 text-muted-foreground" />}
            <span className="text-xs">{sound ? "Âm thanh: Bật" : "Âm thanh: Tắt"}</span>
          </button>

          <button
            onClick={toggleFullscreen}
            className="p-2 rounded-lg border border-border bg-background hover:bg-muted text-foreground transition-colors inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span>{isFullscreen ? "Thu nhỏ" : "Toàn màn hình (F11)"}</span>
          </button>
        </div>
      </div>

      <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden p-4 sm:p-6 md:p-8">
        <div className="text-center mb-6">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
            {game.emoji} {game.title}
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground mt-1">
            {game.description}
          </p>
        </div>

        <MathArcadeEngine game={game} sound={sound} defaultMode="duel_tv" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-5 rounded-xl border border-border bg-card space-y-2.5">
          <div className="flex items-center gap-2 text-blue-600 font-semibold text-sm">
            <BookOpen className="w-4 h-4" />
            <span>Mục tiêu chương trình GDPT 2018</span>
          </div>
          <p className="text-sm text-foreground leading-relaxed">{game.objective}</p>
          <div className="text-xs text-muted-foreground pt-1 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>Thời lượng: {game.minutes} phút khởi động đầu tiết.</span>
          </div>
        </div>

        <div className="p-5 rounded-xl border border-border bg-card space-y-2.5">
          <div className="flex items-center gap-2 text-amber-500 font-semibold text-sm">
            <Sparkles className="w-4 h-4" />
            <span>Gợi ý tổ chức trên lớp</span>
          </div>
          <p className="text-sm text-foreground leading-relaxed">{game.instructions}</p>
          <div className="text-xs text-muted-foreground pt-1 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            <span>Mặc định bật sẵn chế độ Thi Đấu 2 Đội (Đội Đỏ vs Đội Xanh) cho máy chiếu Tivi.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
