"use client";

import { useState, useMemo } from "react";
import { X, Shuffle, Users, RotateCcw, Sparkles } from "lucide-react";
import type { ClassRoom } from "@/lib/types";

interface ClassroomPickerModalProps {
  open: boolean;
  onClose: () => void;
  classes: ClassRoom[];
  initialClassName?: string;
}

export function ClassroomPickerModal({
  open,
  onClose,
  classes,
  initialClassName,
}: ClassroomPickerModalProps) {
  const [tab, setTab] = useState<"student" | "teams">("student");
  const [selectedClass, setSelectedClass] = useState<string>(
    initialClassName || classes[0]?.name || ""
  );
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [currentPick, setCurrentPick] = useState<{ stt?: number; name: string } | null>(null);
  const [spinning, setSpinning] = useState(false);

  const [teamCount, setTeamCount] = useState<number>(4);
  const [teams, setTeams] = useState<Array<Array<{ stt?: number; name: string }>>>([]);

  const roster = useMemo(() => {
    const cls = classes.find((c) => c.name === selectedClass) ?? classes[0];
    if (cls && cls.students && cls.students.length > 0) {
      return cls.students.map((name, idx) => ({
        id: `${cls.id}-${idx + 1}`,
        stt: idx + 1,
        name,
      }));
    }
    return Array.from({ length: 12 }, (_, i) => ({
      id: `demo-${i + 1}`,
      stt: i + 1,
      name: `Học sinh số ${i + 1}`,
    }));
  }, [classes, selectedClass]);

  if (!open) return null;

  const remaining = roster.filter((s) => !pickedIds.includes(s.id));

  const handleSpinStudent = () => {
    const pool = remaining.length > 0 ? remaining : roster;
    if (pool.length === 0) return;
    if (remaining.length === 0) setPickedIds([]);

    setSpinning(true);
    let ticks = 0;
    const timer = setInterval(() => {
      const rand = pool[Math.floor(Math.random() * pool.length)];
      setCurrentPick({ stt: rand.stt, name: rand.name });
      ticks++;
      if (ticks >= 12) {
        clearInterval(timer);
        const winner = pool[Math.floor(Math.random() * pool.length)];
        setCurrentPick({ stt: winner.stt, name: winner.name });
        setPickedIds((prev) => (remaining.length === 0 ? [winner.id] : [...prev, winner.id]));
        setSpinning(false);
      }
    }, 65);
  };

  const handleSplitTeams = () => {
    const shuffled = [...roster];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const buckets: Array<Array<{ stt?: number; name: string }>> = Array.from(
      { length: teamCount },
      () => []
    );
    shuffled.forEach((s, idx) => {
      buckets[idx % teamCount].push({ stt: s.stt, name: s.name });
    });
    setTeams(buckets);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-3xl bg-card border border-border shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-extrabold text-base text-foreground">
            <Sparkles className="w-5 h-5 text-amber-500" />
            <span>🎡 Quay Gọi Tên &amp; Chia Tổ (0 cần đề thi)</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl bg-muted p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setTab("student")}
                className={`px-3.5 py-1.5 rounded-lg cursor-pointer transition ${
                  tab === "student" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
                }`}
              >
                🎡 Quay gọi tên
              </button>
              <button
                type="button"
                onClick={() => setTab("teams")}
                className={`px-3.5 py-1.5 rounded-lg cursor-pointer transition ${
                  tab === "teams" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
                }`}
              >
                🚩 Chia tổ cân bằng
              </button>
            </div>

            {classes.length > 0 && (
              <select
                value={selectedClass || classes[0]?.name}
                onChange={(e) => {
                  setSelectedClass(e.target.value);
                  setPickedIds([]);
                  setCurrentPick(null);
                  setTeams([]);
                }}
                className="px-3 py-1.5 rounded-xl border border-border bg-background text-xs font-bold text-foreground"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.name}>
                    Lớp {c.name} ({c.students?.length || 0} HS)
                  </option>
                ))}
              </select>
            )}
          </div>

          {tab === "student" ? (
            <div className="space-y-4">
              <div className="p-8 rounded-2xl bg-gradient-to-br from-indigo-950 via-slate-900 to-blue-950 border-2 border-indigo-500/40 text-center space-y-2">
                <div className="text-xs font-bold uppercase tracking-widest text-indigo-300">
                  {spinning ? "Đang quay ngẫu nhiên..." : "Học sinh được chọn"}
                </div>
                <div className="text-2xl sm:text-3xl font-black text-white min-h-[2.5rem] flex items-center justify-center">
                  {currentPick ? (
                    <span>
                      {currentPick.stt ? `STT ${currentPick.stt} · ` : ""}
                      {currentPick.name}
                    </span>
                  ) : (
                    <span className="text-slate-400 text-lg">Bấm nút bên dưới để quay gọi tên</span>
                  )}
                </div>
                <div className="text-xs text-slate-400">
                  Còn lại chưa gọi: <strong className="text-amber-300">{remaining.length}</strong> / {roster.length} học sinh
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={spinning}
                  onClick={handleSpinStudent}
                  className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-extrabold flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  <Shuffle className="w-4 h-4" />
                  <span>{spinning ? "Đang quay..." : "Quay gọi 1 học sinh"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPickedIds([]);
                    setCurrentPick(null);
                  }}
                  className="px-4 py-2.5 rounded-xl border border-border bg-card hover:bg-muted text-xs font-bold text-muted-foreground flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Đặt lại vòng quay</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-muted/50 border border-border">
                <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                  <Users className="w-4 h-4 text-blue-600" />
                  <span>Số tổ muốn chia:</span>
                  {[2, 3, 4, 5, 6].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setTeamCount(n)}
                      className={`w-8 h-8 rounded-lg font-extrabold cursor-pointer ${
                        teamCount === n
                          ? "bg-blue-600 text-white"
                          : "bg-card border border-border text-foreground hover:bg-muted"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleSplitTeams}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Chia {teamCount} tổ ngay</span>
                </button>
              </div>

              {teams.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {teams.map((members, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-2xl border border-border bg-background space-y-2"
                    >
                      <div className="text-xs font-extrabold text-blue-600 dark:text-blue-400 flex items-center justify-between">
                        <span>🚩 TỔ {idx + 1}</span>
                        <span className="text-muted-foreground">{members.length} HS</span>
                      </div>
                      <ul className="space-y-1 text-xs text-foreground">
                        {members.map((m, mi) => (
                          <li key={mi} className="truncate">
                            {m.stt ? `${m.stt}. ` : ""}
                            {m.name}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
