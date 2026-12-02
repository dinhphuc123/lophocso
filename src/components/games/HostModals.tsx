"use client";

import { ArrowRight, Award, CheckCircle2, Flame, Sparkles, Trophy, X } from "lucide-react";
import { PlayerView } from "@/lib/game-store";
import { getAvatarInfo } from "@/lib/avatars";

interface HostLeaderboardModalProps {
  currentQuestionIndex: number;
  totalQuestions: number;
  players: PlayerView[];
  onClose: () => void;
  onNext: () => void;
}

export function HostLeaderboardModal({
  currentQuestionIndex,
  totalQuestions,
  players,
  onClose,
  onNext,
}: HostLeaderboardModalProps) {
  const rankMedals = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣"];
  const rankBg = [
    "bg-gradient-to-r from-amber-500/20 via-amber-500/10 to-transparent border-amber-400/80 shadow-amber-500/10",
    "bg-gradient-to-r from-slate-300/20 via-slate-300/10 to-transparent border-slate-300/80 shadow-slate-300/10",
    "bg-gradient-to-r from-amber-700/20 via-amber-700/10 to-transparent border-amber-600/80 shadow-amber-700/10",
    "bg-slate-950/80 border-slate-800",
    "bg-slate-950/80 border-slate-800",
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in zoom-in-95 duration-200">
      <div className="max-w-2xl w-full p-6 sm:p-8 rounded-3xl bg-slate-900 border-2 border-indigo-500/50 shadow-2xl space-y-6 text-center">
        <div className="space-y-1">
          <div className="text-xs font-bold text-amber-400 uppercase tracking-widest flex items-center justify-center gap-2">
            <Trophy className="w-4 h-4 text-amber-400" />
            <span>
              BẢNG XẾP HẠNG TOP 5 · SAU CÂU {currentQuestionIndex + 1}/{totalQuestions}
            </span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-white">Đỉnh Cao Tri Thức</h2>
        </div>

        <div className="space-y-2.5 max-w-lg mx-auto">
          {players.slice(0, 5).map((p, idx) => {
            const av = getAvatarInfo(p.avatar);
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between p-3.5 rounded-2xl border-2 transition-all shadow-md ${
                  rankBg[idx] || "bg-slate-950/80 border-slate-800"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="text-2xl w-8 text-center">{rankMedals[idx] || `#${idx + 1}`}</span>
                  <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center text-xl shadow-inner">
                    {av.emoji}
                  </div>
                  <div className="text-left">
                    <div className="text-base font-bold text-white leading-tight">{p.name}</div>
                    <div className="text-[11px] text-slate-300 font-medium">
                      Thực lực: Đúng {p.correctCount}/{(p.answeredCount ?? 0) || 0} câu (
                      {(p.answeredCount ?? 0) > 0
                        ? Math.round((p.correctCount / (p.answeredCount || 1)) * 100)
                        : 0}
                      %)
                    </div>
                    {p.streak > 1 && (
                      <div className="text-[11px] font-extrabold text-amber-400 flex items-center gap-1">
                        <Flame className="w-3 h-3 fill-amber-400" />
                        <span>Chuỗi ×{p.streak} đúng liên tiếp!</span>
                      </div>
                    )}
                  </div>
                </div>
                <div className="font-mono text-xl font-black text-amber-300 bg-black/40 px-3.5 py-1.5 rounded-xl border border-white/10">
                  {p.score} đ
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between border-t border-slate-800 pt-4 max-w-lg mx-auto">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
          >
            Quay lại xem đáp án
          </button>
          <button
            type="button"
            onClick={onNext}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-blue-500/20 cursor-pointer"
          >
            <span>{currentQuestionIndex + 1 < totalQuestions ? "Câu tiếp theo" : "Xem Tổng Kết"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

interface HostBonusPointsModalProps {
  availableClasses: string[];
  selectedClass: string;
  onSelectClass: (cls: string) => void;
  top1Bonus: number;
  setTop1Bonus: (v: number) => void;
  top2Bonus: number;
  setTop2Bonus: (v: number) => void;
  top3Bonus: number;
  setTop3Bonus: (v: number) => void;
  otherBonus: number;
  setOtherBonus: (v: number) => void;
  isSavingBonus: boolean;
  bonusSuccess: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function HostBonusPointsModal({
  availableClasses,
  selectedClass,
  onSelectClass,
  top1Bonus,
  setTop1Bonus,
  top2Bonus,
  setTop2Bonus,
  top3Bonus,
  setTop3Bonus,
  otherBonus,
  setOtherBonus,
  isSavingBonus,
  bonusSuccess,
  onClose,
  onConfirm,
}: HostBonusPointsModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden text-left space-y-4 p-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-emerald-400" />
            <h3 className="font-bold text-sm text-white">Thưởng Sao ĐGTX vào Sổ điểm lớp (Không tạo cột rác)</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {bonusSuccess ? (
          <div className="p-4 rounded-xl bg-emerald-950/60 border border-emerald-800 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
            <div className="font-bold text-sm text-emerald-300">Đã cộng Sao ĐGTX thành công!</div>
            <p className="text-xs text-emerald-400/80">Sao thưởng đã được ghi vào Nhật ký ĐGTX của lớp {selectedClass}.</p>
          </div>
        ) : (
          <div className="space-y-4 text-xs text-slate-300">
            <div className="space-y-1.5">
              <label className="font-bold text-white">1. Chọn lớp học nhận Sao ĐGTX:</label>
              {availableClasses.length > 0 ? (
                <select
                  value={selectedClass}
                  onChange={(e) => onSelectClass(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-semibold focus:outline-none focus:border-emerald-500"
                >
                  {availableClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      Lớp {cls}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="text-slate-400 italic">Chưa có lớp nào trong danh mục lớp học.</div>
              )}
            </div>

            <div className="space-y-2 pt-1">
              <label className="font-bold text-white">2. Số Sao ĐGTX thưởng theo thứ hạng (⭐):</label>
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <span className="text-[11px] text-amber-400 font-bold">🥇 Hạng 1 (Top 1)</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="10"
                    value={top1Bonus}
                    onChange={(e) => setTop1Bonus(Number(e.target.value))}
                    className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-mono font-bold"
                  />
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <span className="text-[11px] text-slate-300 font-bold">🥈 Hạng 2 (Top 2)</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="10"
                    value={top2Bonus}
                    onChange={(e) => setTop2Bonus(Number(e.target.value))}
                    className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-mono font-bold"
                  />
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <span className="text-[11px] text-amber-600 font-bold">🥉 Hạng 3 (Top 3)</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="10"
                    value={top3Bonus}
                    onChange={(e) => setTop3Bonus(Number(e.target.value))}
                    className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-mono font-bold"
                  />
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <span className="text-[11px] text-slate-400 font-bold">🎖️ Các bạn còn lại</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="10"
                    value={otherBonus}
                    onChange={(e) => setOtherBonus(Number(e.target.value))}
                    className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-mono font-bold"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isSavingBonus || !selectedClass}
                onClick={onConfirm}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                {isSavingBonus ? <Sparkles className="w-3.5 h-3.5 animate-spin" /> : null}
                <span>Xác nhận cộng điểm</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
