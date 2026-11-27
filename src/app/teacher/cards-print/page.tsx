"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Printer, Layers, Users } from "lucide-react";
import { generateCardSvg } from "@/lib/card-scanner";
import { ClassRoom } from "@/lib/types";

export default function CardsPrintPage() {
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>("GENERIC");
  const [numCards, setNumCards] = useState<number>(45);
  const [layoutMode, setLayoutMode] = useState<"2-per-page" | "4-per-page">("4-per-page");

  useEffect(() => {
    fetch("/api/classes")
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.classes) && d.classes.length > 0) {
          setClasses(d.classes);
          setSelectedClassId(d.classes[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const activeClass = classes.find((c) => c.id === selectedClassId) || null;

  const cards = activeClass && (activeClass.roster?.length || activeClass.students?.length)
    ? (activeClass.roster && activeClass.roster.length > 0
        ? activeClass.roster.slice(0, 50).map((r) => ({
            id: r.stt,
            name: r.name,
            svg: generateCardSvg(r.stt, r.name, activeClass.name),
          }))
        : activeClass.students.slice(0, 50).map((sName, idx) => ({
            id: idx + 1,
            name: sName,
            svg: generateCardSvg(idx + 1, sName, activeClass.name),
          })))
    : Array.from({ length: numCards }, (_, i) => ({
        id: i + 1,
        name: `Học sinh ${i + 1}`,
        svg: generateCardSvg(i + 1, `Học sinh ${i + 1}`),
      }));

  return (
    <div className="min-h-screen bg-background text-foreground p-4 sm:p-8">
      {/* Non-printable Control Header */}
      <div className="max-w-5xl mx-auto mb-8 print:hidden space-y-4">
        <div className="flex items-center justify-between">
          <Link
            href="/teacher/omr"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Về Trung tâm OMR &amp; Quét thẻ</span>
          </Link>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm transition"
            >
              <Printer className="w-4 h-4" />
              <span>In bộ thẻ ({cards.length} thẻ)</span>
            </button>
          </div>
        </div>

        <div className="bg-card border border-border p-5 rounded-2xl shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold flex items-center gap-2">
              <Layers className="w-5 h-5 text-blue-600" />
              <span>Bộ Thẻ Plickers ArUco 50 Mã Chuẩn Lớp Học THPT (A • B • C • D)</span>
            </h1>
            <p className="text-xs text-muted-foreground mt-1">
              In tên thật &amp; STT của từng học sinh trong lớp (tối đa 50 thẻ không trùng lặp). Quét đồng thời nhiều thẻ trong 1 khung hình camera.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 font-semibold">
              <Users className="w-3.5 h-3.5 text-blue-600" />
              <span>Lớp học:</span>
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-background font-bold"
              >
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    Lớp {cls.name} ({Math.min(50, cls.students?.length || 0)} HS)
                  </option>
                ))}
                <option value="GENERIC">Bộ thẻ đánh số tự do (1..50)</option>
              </select>
            </label>

            {selectedClassId === "GENERIC" && (
              <label className="flex items-center gap-1.5 font-medium">
                <span>Số lượng:</span>
                <select
                  value={numCards}
                  onChange={(e) => setNumCards(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-lg border border-border bg-background"
                >
                  <option value={30}>30 thẻ</option>
                  <option value={40}>40 thẻ</option>
                  <option value={45}>45 thẻ (Chuẩn THPT)</option>
                  <option value={50}>50 thẻ (Tối đa)</option>
                </select>
              </label>
            )}

            <label className="flex items-center gap-1.5 font-medium">
              <span>Bố cục:</span>
              <select
                value={layoutMode}
                onChange={(e) => setLayoutMode(e.target.value as "2-per-page" | "4-per-page")}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-background"
              >
                <option value="4-per-page">4 thẻ / trang A4 (Tiết kiệm)</option>
                <option value="2-per-page">2 thẻ / trang A4 (Khổ to quét xa 6m)</option>
              </select>
            </label>
          </div>
        </div>
      </div>

      {/* Printable Area */}
      <div className="max-w-5xl mx-auto">
        <div
          className={`grid gap-6 ${
            layoutMode === "4-per-page"
              ? "grid-cols-1 sm:grid-cols-2 print:grid-cols-2"
              : "grid-cols-1 print:grid-cols-1"
          }`}
        >
          {cards.map((c) => (
            <div
              key={c.id}
              className="p-4 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl flex flex-col items-center justify-center bg-white text-slate-900 print:border-slate-400 print:break-inside-avoid print:p-2"
            >
              <div
                dangerouslySetInnerHTML={{ __html: c.svg }}
                className="w-full flex items-center justify-center [&>svg]:max-w-[280px] [&>svg]:h-auto"
              />
              <div className="mt-2 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-center">
                Cắt theo viền nét đứt • Giơ chữ cái muốn chọn hướng lên trên
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
