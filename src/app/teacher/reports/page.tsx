"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { BarChart3, ArrowLeft, TrendingUp, AlertCircle, Filter } from "lucide-react";
import { ClassRoom, DashboardStats, Exam } from "@/lib/types";

export default function TeacherReportsPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [exams, setExams] = useState<Exam[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [filterClass, setFilterClass] = useState<string>("ALL");
  const [filterExamId, setFilterExamId] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch("/api/exams").then((r) => r.json()),
      fetch("/api/classes").then((r) => r.json()),
    ])
      .then(([examsData, classesData]) => {
        if (examsData.success && examsData.exams) {
          setExams(examsData.exams);
        }
        if (classesData.success && classesData.classes) {
          setClasses(classesData.classes);
        }
      })
      .catch((err) => console.error(err));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (filterClass !== "ALL") params.set("class", filterClass);
    if (filterExamId !== "ALL") params.set("examId", filterExamId);

    fetch(`/api/stats?${params.toString()}`)
      .then((r) => r.json())
      .then((statsData) => {
        if (!cancelled && statsData.success && statsData.stats) {
          setStats(statsData.stats);
        }
      })
      .catch((err) => console.error(err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [filterClass, filterExamId]);

  const totalSubs = stats?.totalSubmissionsCount ?? stats?.weeklySubmissionsCount ?? 0;
  const avgScore = stats?.averageScore ?? 0;
  const bands = stats?.scoreBands ?? {
    excellentCount: 0,
    goodCount: 0,
    passCount: 0,
    failCount: 0,
    excellentPercent: 0,
    goodPercent: 0,
    passPercent: 0,
    failPercent: 0,
  };

  const passRate =
    totalSubs > 0
      ? Math.round(((bands.excellentCount + bands.goodCount + bands.passCount) / totalSubs) * 100)
      : 0;

  const distribution = [
    {
      label: "Giỏi (8.0 - 10.0)",
      count: bands.excellentCount,
      percent: totalSubs > 0 ? bands.excellentPercent : 0,
      color: "bg-emerald-500",
    },
    {
      label: "Khá (6.5 - 7.99)",
      count: bands.goodCount,
      percent: totalSubs > 0 ? bands.goodPercent : 0,
      color: "bg-blue-500",
    },
    {
      label: "Đạt / Trung bình (5.0 - 6.49)",
      count: bands.passCount,
      percent: totalSubs > 0 ? bands.passPercent : 0,
      color: "bg-amber-500",
    },
    {
      label: "Chưa đạt (< 5.0)",
      count: bands.failCount,
      percent: totalSubs > 0 ? bands.failPercent : 0,
      color: "bg-rose-500",
    },
  ];

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <Link
            href="/teacher/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Về Dashboard</span>
          </Link>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-blue-600" />
            <span>Báo cáo Phân tích Phổ điểm & Năng lực Học sinh</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Thống kê 100% từ dữ liệu bài nộp thực tế theo chuẩn đánh giá GDPT 2018 / BGD 2025.
          </p>
        </div>

        {/* Class & Exam Filter */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <Filter className="w-3.5 h-3.5" />
            <span>Lọc:</span>
          </div>
          <select
            value={filterClass}
            onChange={(e) => {
              setLoading(true);
              setFilterClass(e.target.value);
            }}
            className="px-3 py-1.5 rounded-xl border border-border bg-card text-xs font-semibold text-foreground"
          >
            <option value="ALL">Tất cả các lớp</option>
            {classes.map((c) => (
              <option key={c.id} value={c.name}>
                Lớp {c.name}
              </option>
            ))}
          </select>

          <select
            value={filterExamId}
            onChange={(e) => {
              setLoading(true);
              setFilterExamId(e.target.value);
            }}
            className="px-3 py-1.5 rounded-xl border border-border bg-card text-xs font-semibold text-foreground max-w-[220px]"
          >
            <option value="ALL">Tất cả đề kiểm tra</option>
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl border border-border bg-card">
          <div className="text-xs font-medium text-muted-foreground">Tổng số bài nộp</div>
          <div className="text-2xl font-black text-foreground mt-1">
            {loading ? "..." : totalSubs}{" "}
            <span className="text-xs font-normal text-muted-foreground">bài</span>
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">
            Trên tổng số {exams.length} đề ({exams.filter((e) => e.status === "open").length} đề đang mở)
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-border bg-card">
          <div className="text-xs font-medium text-muted-foreground">Điểm số trung bình</div>
          <div className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-1">
            {loading ? "..." : totalSubs > 0 ? avgScore.toFixed(1) : "0.0"}{" "}
            <span className="text-xs font-normal text-muted-foreground">/ 10</span>
          </div>
          <p className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
            <span>
              {totalSubs > 0
                ? `${stats?.weeklySubmissionsCount || 0} bài nộp trong 7 ngày qua`
                : "Chưa có lượt nộp bài"}
            </span>
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-border bg-card">
          <div className="text-xs font-medium text-muted-foreground">Tỷ lệ Đạt (≥ 5.0)</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {loading ? "..." : totalSubs > 0 ? `${passRate}%` : "0%"}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">
            {totalSubs > 0
              ? `${bands.excellentCount} HS Giỏi (${bands.excellentPercent}%) · ${bands.goodCount} HS Khá`
              : "Chờ học sinh nộp bài"}
          </p>
        </div>
      </div>

      {/* Real Distribution bars */}
      <div className="p-6 rounded-2xl border border-border bg-card space-y-4 shadow-xs">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div>
            <h3 className="font-bold text-sm text-foreground">Phổ điểm phân bố thực tế (4 mức chuẩn):</h3>
            <p className="text-xs text-muted-foreground">
              Đếm chính xác từng bài nộp ở các ngưỡng Giỏi / Khá / Đạt / Chưa đạt
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-muted-foreground">
            {totalSubs} bài nộp
          </span>
        </div>

        {totalSubs === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            Chưa có bài thi nào khớp bộ lọc hiện tại. Phổ điểm sẽ tự động cập nhật ngay khi học sinh nộp bài.
          </div>
        ) : (
          <div className="space-y-3.5">
            {distribution.map((bar, i) => (
              <div key={i} className="space-y-1">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-foreground">{bar.label}</span>
                  <span className="font-mono text-muted-foreground">
                    {bar.count} HS ({bar.percent}%)
                  </span>
                </div>
                <div className="h-2.5 w-full bg-muted rounded-full overflow-hidden">
                  <div
                    className={`h-full ${bar.color} rounded-full transition-all duration-500`}
                    style={{ width: `${bar.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Difficult Questions */}
      {stats?.difficultQuestions && stats.difficultQuestions.length > 0 && (
        <div className="p-6 rounded-2xl border border-border bg-card space-y-4 shadow-xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-rose-500" />
            <h3 className="font-bold text-sm text-foreground">
              Những câu hỏi học sinh sai nhiều nhất (ưu tiên chữa trên lớp)
            </h3>
          </div>
          <div className="divide-y divide-border">
            {stats.difficultQuestions.map((q, idx) => (
              <div key={idx} className="py-3 flex items-center justify-between gap-4 text-xs">
                <div>
                  <div className="font-bold text-foreground">
                    {q.examTitle} — {q.questionNo}
                  </div>
                  <div className="text-muted-foreground text-[11px] mt-0.5">{q.topic}</div>
                </div>
                <div className="text-right shrink-0">
                  <span className="font-bold text-rose-600">{q.wrongRate}</span>
                  <div className="text-[10px] text-muted-foreground">
                    tỷ lệ sai ({q.totalAnswers} lượt)
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
