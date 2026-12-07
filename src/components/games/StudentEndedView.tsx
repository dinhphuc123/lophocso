"use client";

import Link from "next/link";
import type { PlayerView, RoomView } from "@/lib/game-store";
import { getAvatarInfo } from "@/lib/avatars";
import {
  computePlayerMastery,
  computeStudentLevel,
  loadStudentXp,
} from "@/lib/game-levels";

interface StudentEndedViewProps {
  room: RoomView;
  player: PlayerView;
}

export function StudentEndedView({ room, player }: StudentEndedViewProps) {
  const allPlayers: PlayerView[] = room.players ? [...room.players] : [];
  allPlayers.sort((a, b) => b.score - a.score);
  const myIdx = allPlayers.findIndex((p) => p.id === player.id);
  const myRank = myIdx >= 0 ? myIdx + 1 : 0;
  const abovePlayer = myIdx > 0 ? allPlayers[myIdx - 1] : null;
  const mastery = computePlayerMastery(
    player.correctCount ?? 0,
    player.answeredCount ?? 0,
    room.totalQuestions,
    room.pacingMode
  );
  const lvlInfo = computeStudentLevel(loadStudentXp());
  const peakStreak = player.maxStreak ?? player.streak ?? 0;

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(245,158,11,0.16),_transparent_55%),linear-gradient(to_bottom,#0f172a,#020617)] text-white flex flex-col justify-between p-4 sm:p-6 space-y-5">
      <div className="max-w-md mx-auto w-full space-y-4 my-auto">
        {/* Personal Achievement Certificate Card */}
        <div className="p-5 rounded-3xl bg-slate-900/95 border-2 border-amber-400/50 shadow-2xl space-y-4 text-center">
          <div className="flex items-center justify-between text-xs">
            <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 font-black text-amber-300">
              {myRank === 1
                ? "🥇 QUÁN QUÂN"
                : myRank === 2
                ? "🥈 Á QUÂN"
                : myRank === 3
                ? "🥉 HẠNG BA"
                : `HẠNG #${myRank || "-"} / ${allPlayers.length}`}
            </span>
            <span className={`px-2.5 py-1 rounded-full border font-black ${mastery.gradeCls}`}>
              Xếp loại: {mastery.grade}
            </span>
          </div>

          <div className="space-y-1">
            <div className="text-3xl">{getAvatarInfo(player.avatar).emoji}</div>
            <h2 className="text-xl font-black text-white">{player.name}</h2>
            <p className="text-[11px] text-slate-400 truncate">{room.examTitle}</p>
          </div>

          {/* Dual Metrics: Game Score vs 10-Point Academic Score */}
          <div className="grid grid-cols-3 gap-2">
            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800">
              <div className="text-[10px] font-bold text-slate-400 uppercase">Điểm Thi Đấu</div>
              <div className="text-lg font-black font-mono text-amber-300 mt-0.5">{player.score}</div>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-950/60 border border-emerald-500/40">
              <div className="text-[10px] font-bold text-emerald-300 uppercase">Thang 10</div>
              <div className="text-lg font-black font-mono text-emerald-200 mt-0.5">{mastery.score10}</div>
              <div className="text-[10px] text-emerald-300/80">
                {player.correctCount}/{mastery.denom} ({mastery.accuracyPct}%)
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800">
              <div className="text-[10px] font-bold text-slate-400 uppercase">Chuỗi Đỉnh</div>
              <div className="text-lg font-black font-mono text-orange-300 mt-0.5">🔥 ×{peakStreak}</div>
            </div>
          </div>

          {/* Persistent RPG Level & XP Progress Bar */}
          <div className="p-3 rounded-2xl bg-indigo-950/50 border border-indigo-500/30 text-left space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-indigo-200">
                {lvlInfo.icon} Cấp {lvlInfo.level} · {lvlInfo.title}
              </span>
              <span className="font-mono text-[11px] text-amber-300">
                {lvlInfo.totalXp} / {lvlInfo.nextLevelXp} XP
              </span>
            </div>
            <div className="h-2 w-full bg-slate-950 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-amber-300 rounded-full transition-all duration-700"
                style={{ width: `${lvlInfo.progressPct}%` }}
              />
            </div>
          </div>

          {/* Personalized Study Gap Nudge when accuracy < 80% */}
          {mastery.accuracyPct < 80 && room.examId && (
            <div className="p-3 rounded-2xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-100 text-left">
              <strong>📌 Gợi ý ôn tập cá nhân:</strong> Em còn{" "}
              <strong>{Math.max(1, mastery.denom - (player.correctCount ?? 0))} câu chưa vững</strong>. Bấm nút{" "}
              <span className="text-amber-300 font-bold">Ôn lại đề này 24/7</span> bên dưới để luyện riêng các câu sai kèm lời giải chi tiết!
            </div>
          )}

          {abovePlayer && (
            <div className="text-xs font-semibold text-amber-200">
              🚀 Chỉ cách #{myRank - 1} ({abovePlayer.name}) đúng{" "}
              <strong>{Math.max(1, abovePlayer.score - player.score)} điểm</strong> — bứt phá ở tiết sau nhé!
            </div>
          )}
        </div>

        {/* Class Top 5 Mini Leaderboard */}
        {allPlayers.length > 0 && (
          <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-2">
            <div className="text-xs font-black uppercase tracking-wider text-slate-300 text-left">
              🏆 Bảng Vàng Top 5 Lớp:
            </div>
            <div className="space-y-1.5">
              {allPlayers.slice(0, 5).map((p, idx) => {
                const isMe = p.id === player.id;
                const pm = computePlayerMastery(
                  p.correctCount ?? 0,
                  p.answeredCount ?? 0,
                  room.totalQuestions,
                  room.pacingMode
                );
                return (
                  <div
                    key={p.id}
                    className={`px-3 py-2 rounded-xl border flex items-center justify-between text-xs ${
                      isMe
                        ? "bg-amber-500/15 border-amber-400 text-amber-100 font-bold"
                        : "bg-slate-950/70 border-slate-800 text-slate-200"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 font-black">
                        {idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`}
                      </span>
                      <span>{getAvatarInfo(p.avatar).emoji}</span>
                      <span className="truncate">{p.name}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono">
                      <span className="text-[11px] text-emerald-300">{pm.score10}đ</span>
                      <span className="text-amber-300 font-bold">{p.score}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {room.examId && (
            <Link
              href={`/play/solo/${room.examId}?mode=${room.mode}`}
              className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-black text-xs uppercase tracking-wider text-center shadow-lg"
            >
              🎯 Ôn lại đề này 24/7
            </Link>
          )}
          <Link
            href="/play"
            className="w-full py-3.5 px-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs uppercase tracking-wider text-center"
          >
            Vào phòng PIN khác
          </Link>
        </div>
      </div>
    </div>
  );
}
