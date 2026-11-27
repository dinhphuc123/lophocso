"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Library,
  Search,
  Sparkles,
  RefreshCw,
  CheckSquare,
  Square,
  FilePlus2,
  Clock,
  Filter,
} from "lucide-react";
import { GDPT2018_MATH_TOPICS_BY_GRADE } from "@/lib/matrix-calculator";
import { MathText } from "@/components/MathText";
import { QuestionFigures } from "@/components/QuestionFigures";
import type { Question, QuestionType } from "@/lib/types";

interface BankItem {
  id: string;
  contentHash: string;
  grade: "10" | "11" | "12";
  subject: string;
  topic: string;
  type: QuestionType;
  level: "NB" | "TH" | "VD" | "VDC";
  question: Question;
  createdAt: string;
}

export default function QuestionBankPage() {
  const router = useRouter();
  const [items, setItems] = useState<BankItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [creatingExam, setCreatingExam] = useState(false);

  const [grade, setGrade] = useState<string>("ALL");
  const [topic, setTopic] = useState<string>("ALL");
  const [type, setType] = useState<string>("ALL");
  const [level, setLevel] = useState<string>("ALL");
  const [search, setSearch] = useState<string>("");

  const [selectedHashes, setSelectedHashes] = useState<Set<string>>(new Set());
  const [newExamTitle, setNewExamTitle] = useState("Đề kiểm tra rút từ Ngân hàng Câu hỏi");

  const fetchBank = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (grade !== "ALL") params.set("grade", grade);
    if (topic !== "ALL") params.set("topic", topic);
    if (type !== "ALL") params.set("type", type);
    if (level !== "ALL") params.set("level", level);
    if (search.trim()) params.set("q", search.trim());

    fetch(`/api/question-bank?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.items)) {
          setItems(d.items);
        }
      })
      .finally(() => setLoading(false));
  }, [grade, topic, type, level, search]);

  useEffect(() => {
    fetchBank();
  }, [fetchBank]);

  const handleSyncAll = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/question-bank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_all_exams" }),
      });
      const data = await res.json();
      if (data.success) {
        fetchBank();
      }
    } finally {
      setSyncing(false);
    }
  };

  const toggleSelect = (hash: string) => {
    setSelectedHashes((prev) => {
      const next = new Set(prev);
      if (next.has(hash)) next.delete(hash);
      else next.add(hash);
      return next;
    });
  };

  const handleAutoDrawStandard = () => {
    // Pick up to 12 MC, 4 TF, 6 SA from currently filtered items
    const mc = items.filter((i) => i.type === "multiple_choice").slice(0, 12);
    const tf = items.filter((i) => i.type === "true_false").slice(0, 4);
    const sa = items.filter((i) => i.type === "short_answer").slice(0, 6);
    const picked = [...mc, ...tf, ...sa];
    if (picked.length === 0) {
      alert("Chưa có câu hỏi nào trong bộ lọc hiện tại để rút đề!");
      return;
    }
    setSelectedHashes(new Set(picked.map((p) => p.contentHash)));
  };

  const handleCreateExamFromSelected = async () => {
    const chosen = items
      .filter((i) => selectedHashes.has(i.contentHash))
      .map((i, idx) => ({ ...i.question, id: `q-${idx + 1}` }));

    if (chosen.length === 0) {
      alert("Vui lòng chọn ít nhất 1 câu hỏi từ ngân hàng!");
      return;
    }

    setCreatingExam(true);
    try {
      const res = await fetch("/api/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newExamTitle.trim() || "Đề kiểm tra từ Ngân hàng câu hỏi",
          subject: grade !== "ALL" ? `Toán học ${grade}` : "Toán học",
          grade: grade !== "ALL" ? grade : "12",
          targetClass: "Toàn trường",
          durationMinutes: 45,
          questions: chosen,
        }),
      });
      const data = await res.json();
      if (data.success && data.exam) {
        router.push(`/teacher/exams/${data.exam.id}/edit`);
      } else {
        alert(data.error || "Không thể tạo đề thi mới");
      }
    } finally {
      setCreatingExam(false);
    }
  };

  const allTopics =
    grade === "10" || grade === "11" || grade === "12"
      ? GDPT2018_MATH_TOPICS_BY_GRADE[grade]
      : [
          ...GDPT2018_MATH_TOPICS_BY_GRADE["12"],
          ...GDPT2018_MATH_TOPICS_BY_GRADE["11"],
          ...GDPT2018_MATH_TOPICS_BY_GRADE["10"],
        ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-20">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2">
            <Library className="w-6 h-6 text-blue-600" />
            <span>Ngân hàng Câu hỏi Tự động Tích lũy (GDPT 2018)</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Mỗi đề Word/Văn bản thầy/cô tải lên đều tự động khử trùng lặp SHA-256 và phân loại chuyên đề Toán 10–11–12 vào kho riêng.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSyncAll}
            disabled={syncing}
            className="px-3.5 py-2 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${syncing ? "animate-spin" : ""}`} />
            <span>{syncing ? "Đang đồng bộ..." : "Quét từ tất cả đề đã tạo"}</span>
          </button>
          <button
            type="button"
            onClick={handleAutoDrawStandard}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Bốc nhanh cấu trúc BGD (12-4-6)</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="p-4 rounded-2xl border border-border bg-card space-y-3 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo từ khóa, công thức hoặc chuyên đề..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-border bg-background text-xs font-medium"
            />
          </div>

          <select
            value={grade}
            onChange={(e) => {
              setGrade(e.target.value);
              setTopic("ALL");
            }}
            className="px-3 py-2 rounded-xl border border-border bg-background font-semibold"
          >
            <option value="ALL">Tất cả khối (10-11-12)</option>
            <option value="12">Khối 12</option>
            <option value="11">Khối 11</option>
            <option value="10">Khối 10</option>
          </select>

          <select
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="px-3 py-2 rounded-xl border border-border bg-background font-semibold"
          >
            <option value="ALL">Tất cả chuyên đề</option>
            {allTopics.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-border bg-background font-semibold"
            >
              <option value="ALL">Mọi dạng</option>
              <option value="multiple_choice">TN 4 chọn</option>
              <option value="true_false">Đúng/Sai</option>
              <option value="short_answer">Trả lời ngắn</option>
              <option value="essay">Tự luận</option>
            </select>

            <select
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-border bg-background font-semibold"
            >
              <option value="ALL">Mọi mức</option>
              <option value="NB">NB</option>
              <option value="TH">TH</option>
              <option value="VD">VD</option>
              <option value="VDC">VDC</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/60">
          <span className="flex items-center gap-1.5">
            <Filter className="w-3 h-3" />
            <span>
              Đang hiển thị <strong className="text-foreground">{items.length}</strong> câu hỏi duy nhất
            </span>
          </span>
          {selectedHashes.size > 0 && (
            <button
              type="button"
              onClick={() => setSelectedHashes(new Set())}
              className="text-rose-600 font-semibold hover:underline cursor-pointer"
            >
              Bỏ chọn ({selectedHashes.size} câu)
            </button>
          )}
        </div>
      </div>

      {/* Question List */}
      {loading ? (
        <div className="p-12 text-center text-xs text-muted-foreground">Đang tải ngân hàng câu hỏi...</div>
      ) : items.length === 0 ? (
        <div className="p-12 rounded-2xl border border-dashed border-border bg-card text-center space-y-3">
          <p className="text-sm font-bold text-foreground">Chưa có câu hỏi nào khớp bộ lọc</p>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Hãy tải lên một đề Word (.docx) ở mục Tạo đề thi mới hoặc bấm &ldquo;Quét từ tất cả đề đã tạo&rdquo; để tự động nạp kho câu hỏi.
          </p>
          <Link
            href="/teacher/exams/create"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold"
          >
            <span>+ Tải đề Word đầu tiên</span>
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item, idx) => {
            const isSelected = selectedHashes.has(item.contentHash);
            return (
              <div
                key={item.contentHash}
                onClick={() => toggleSelect(item.contentHash)}
                className={`p-4 rounded-2xl border transition-all cursor-pointer space-y-2.5 text-xs ${
                  isSelected
                    ? "border-blue-500 bg-blue-50/40 dark:bg-blue-950/30 shadow-xs"
                    : "border-border bg-card hover:border-blue-400/60"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {isSelected ? (
                      <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-muted-foreground shrink-0" />
                    )}
                    <span className="font-black text-foreground">#{idx + 1}</span>
                    <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 font-bold text-[10px]">
                      Toán {item.grade}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-muted text-foreground font-semibold text-[10px]">
                      {item.topic}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-bold text-[10px]">
                      [{item.level}]
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Clock className="w-3 h-3" />
                      {item.question.timeLimitSec || 60}s
                    </span>
                    <span>•</span>
                    <span>
                      {item.type === "multiple_choice"
                        ? "TN 4 chọn"
                        : item.type === "true_false"
                        ? "Đúng/Sai"
                        : item.type === "short_answer"
                        ? "Trả lời ngắn"
                        : "Tự luận"}
                    </span>
                  </div>
                </div>

                <div className="text-sm font-medium text-foreground whitespace-pre-wrap leading-relaxed pl-6">
                  <MathText content={item.question.text} />
                </div>

                <div className="pl-6">
                  <QuestionFigures
                    imageUrl={item.question.imageUrl}
                    imageUrls={item.question.imageUrls}
                    questionNumber={idx + 1}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Sticky Drawer to Create Exam from Selected */}
      {selectedHashes.size > 0 && (
        <div className="fixed bottom-4 left-4 right-4 lg:left-72 max-w-4xl mx-auto z-30 p-4 rounded-2xl bg-slate-900 text-white border border-slate-700 shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-blue-600 text-xs font-black shrink-0">
              Đã chọn {selectedHashes.size} câu
            </span>
            <input
              type="text"
              value={newExamTitle}
              onChange={(e) => setNewExamTitle(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              className="flex-1 px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-medium"
              placeholder="Đặt tên đề thi mới..."
            />
          </div>
          <button
            type="button"
            disabled={creatingExam}
            onClick={handleCreateExamFromSelected}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>{creatingExam ? "Đang tạo đề..." : "Đóng gói thành Đề thi mới →"}</span>
          </button>
        </div>
      )}
    </div>
  );
}
