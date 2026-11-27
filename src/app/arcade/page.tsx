"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Clock, Play, Gamepad2 } from "lucide-react";
import { ARCADE_GAMES, ARCADE_CATEGORIES } from "@/lib/arcade-catalog";

export default function StudentArcadePage() {
  const [selectedCat, setSelectedCat] = useState<string>("Tất cả");

  const filteredGames =
    selectedCat === "Tất cả"
      ? ARCADE_GAMES
      : ARCADE_GAMES.filter((g) => g.category === selectedCat);

  return (
    <div className="min-h-screen bg-background text-foreground py-8 px-4 sm:px-6">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-border">
          <div className="space-y-1">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Trang chủ Lớp Học Số</span>
            </Link>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight flex items-center gap-2.5">
              <span>🎯 Phòng Luyện Phản Xạ Toán THPT (Arcade)</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 font-bold">
                GDPT 2018
              </span>
            </h1>
            <p className="text-sm text-muted-foreground">
              5 trò chơi phản xạ tốc độ cao với đồ thị SVG &amp; công thức KaTeX sinh tự động vô hạn. Đạt &ge; 80% nhận ngay +1 Sao ĐGTX!
            </p>
          </div>

          <Link
            href="/play"
            className="px-4 py-2 rounded-xl bg-card border border-border hover:bg-muted text-xs font-bold text-foreground transition-all flex items-center gap-2 shadow-xs"
          >
            <Gamepad2 className="w-4 h-4 text-blue-600" />
            <span>Đấu trường PIN với lớp</span>
          </Link>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
          {ARCADE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCat(cat)}
              className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                selectedCat === cat
                  ? "bg-blue-600 text-white shadow-xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredGames.map((g) => (
            <div
              key={g.id}
              className="rounded-2xl border border-border bg-card overflow-hidden hover:shadow-lg transition-all flex flex-col justify-between group"
            >
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${g.gradient} flex items-center justify-center text-xl text-white shadow-xs`}>
                    {g.emoji}
                  </div>
                  <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {g.duration} • {g.grades}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] uppercase font-bold text-blue-600 dark:text-blue-400">
                    {g.category}
                  </span>
                  <h3 className="text-lg font-extrabold text-foreground mt-0.5">
                    {g.title}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                    {g.description}
                  </p>
                </div>

                <div className="pt-2 text-[11px] text-muted-foreground/90 border-t border-border/50">
                  🎯 {g.objective}
                </div>
              </div>

              <div className="p-4 pt-0">
                <Link
                  href={`/arcade/${g.id}`}
                  className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Bắt đầu luyện phản xạ</span>
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
