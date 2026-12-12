"use client";

import { useState, useMemo } from "react";
import { RotateCcw, CheckCircle2, Bookmark, ChevronLeft, ChevronRight, ArrowLeft, Eye } from "lucide-react";
import type { PublicExam } from "@/lib/types";
import { MathText } from "@/components/MathText";
import { QuestionFigures } from "@/components/QuestionFigures";

interface SoloFlashcardsStudyProps {
  exam: PublicExam;
  onExit: () => void;
}

export function SoloFlashcardsStudy({ exam, onExit }: SoloFlashcardsStudyProps) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [mastered, setMastered] = useState<Record<string, boolean>>({});
  const [reviewLater, setReviewLater] = useState<Record<string, boolean>>({});
  const [onlyReview, setOnlyReview] = useState(false);

  const deck = useMemo(() => {
    const base = exam.questions.filter((q) => q.type !== "essay");
    if (!onlyReview) return base;
    const filtered = base.filter((q) => reviewLater[q.id] || !mastered[q.id]);
    return filtered.length > 0 ? filtered : base;
  }, [exam.questions, onlyReview, reviewLater, mastered]);

  const safeIdx = Math.min(index, Math.max(0, deck.length - 1));
  const card = deck[safeIdx];
  const masteredCount = Object.values(mastered).filter(Boolean).length;
  const totalCount = exam.questions.filter((q) => q.type !== "essay").length;

  const go = (delta: number) => {
    setFlipped(false);
    setIndex((prev) => (prev + delta + deck.length) % Math.max(1, deck.length));
  };

  if (!card) {
    return (
      <div className="max-w-xl mx-auto p-6 rounded-3xl bg-card border border-border text-center space-y-3">
        <p className="text-sm text-muted-foreground">Đề thi chưa có câu hỏi trắc nghiệm để lật thẻ.</p>
        <button type="button" onClick={onExit} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer">
          Quay lại
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-4 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Quay lại Tự luyện</span>
        </button>

        <div className="flex items-center gap-2 text-xs font-bold">
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
            ✓ Đã thuộc {masteredCount}/{totalCount}
          </span>
          <button
            type="button"
            onClick={() => {
              setOnlyReview((v) => !v);
              setIndex(0);
              setFlipped(false);
            }}
            className={`px-2.5 py-1 rounded-full border cursor-pointer transition ${
              onlyReview
                ? "bg-amber-500 text-slate-950 border-amber-400"
                : "bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700"
            }`}
          >
            {onlyReview ? "Đang lọc: Cần ôn" : "Lọc thẻ chưa thuộc"}
          </button>
        </div>
      </div>

      {/* Flashcard body */}
      <div
        onClick={() => setFlipped((f) => !f)}
        className="min-h-[300px] p-6 sm:p-8 rounded-3xl bg-slate-900 border-2 border-indigo-500/40 shadow-xl cursor-pointer flex flex-col justify-between gap-5 transition-all hover:border-indigo-400"
      >
        <div className="flex items-center justify-between text-xs font-bold text-indigo-300">
          <span>
            🃏 THẺ {safeIdx + 1} / {deck.length} · {flipped ? "MẶT SAU (PHƯƠNG ÁN / GỢI Ý)" : "MẶT TRƯỚC (ĐỀ BÀI)"}
          </span>
          <span className="inline-flex items-center gap-1 text-slate-400">
            <Eye className="w-3.5 h-3.5" />
            Chạm để lật
          </span>
        </div>

        {!flipped ? (
          <div className="space-y-4 text-white text-base sm:text-lg leading-relaxed">
            <MathText content={card.text} />
            <QuestionFigures imageUrl={card.imageUrl} imageUrls={card.imageUrls} questionNumber={safeIdx + 1} />
          </div>
        ) : (
          <div className="space-y-3 text-slate-100 text-sm sm:text-base">
            {card.type === "multiple_choice" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {card.options.map((o) => (
                  <div key={o.id} className="p-3 rounded-xl bg-slate-800/90 border border-slate-700 flex items-start gap-2">
                    <span className="font-black text-amber-300 shrink-0">{o.id}.</span>
                    <div className="min-w-0">
                      <MathText content={o.text} />
                    </div>
                  </div>
                ))}
              </div>
            )}
            {card.type === "true_false" && (
              <div className="space-y-2">
                {card.subQuestions.map((s) => (
                  <div key={s.id} className="p-3 rounded-xl bg-slate-800/90 border border-slate-700 flex items-start gap-2">
                    <span className="font-black text-cyan-300 shrink-0">{s.id})</span>
                    <MathText content={s.text} />
                  </div>
                ))}
              </div>
            )}
            {card.type === "short_answer" && (
              <div className="p-4 rounded-xl bg-slate-800/90 border border-slate-700 text-amber-200 text-xs sm:text-sm">
                Câu Trả Lời Ngắn — hãy tự giải ra nháp rồi chuyển sang chế độ <strong>Tự luyện chấm điểm</strong> để kiểm tra kết quả chính xác!
              </div>
            )}
          </div>
        )}

        <div className="text-[11px] text-slate-400 text-center">
          Mẹo: Tự nhẩm cách giải trong đầu trước khi chạm lật thẻ hoặc đánh dấu bên dưới.
        </div>
      </div>

      {/* Spaced-review controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={() => go(-1)}
          className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Trước</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setReviewLater((p) => ({ ...p, [card.id]: true }));
              setMastered((p) => ({ ...p, [card.id]: false }));
              go(1);
            }}
            className="px-4 py-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-300 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>Ôn lại sau</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMastered((p) => ({ ...p, [card.id]: true }));
              setReviewLater((p) => ({ ...p, [card.id]: false }));
              go(1);
            }}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Đã thuộc</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => go(1)}
          className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
        >
          <span>Tiếp</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="text-center">
        <button
          type="button"
          onClick={() => {
            setMastered({});
            setReviewLater({});
            setOnlyReview(false);
            setIndex(0);
            setFlipped(false);
          }}
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Đặt lại tiến độ bộ thẻ</span>
        </button>
      </div>
    </div>
  );
}
