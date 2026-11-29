"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Gamepad2, ArrowRight, Sparkles, QrCode, ArrowLeft, Flame, KeyRound, UserCheck } from "lucide-react";
import { GAME_AVATARS, getAvatarInfo } from "@/lib/avatars";
import {
  PublicClassRoster,
  clearStudentSession,
  formatSttSbd,
  loadStudentSession,
  saveStudentSession,
} from "@/lib/roster";

function PlayIndexForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlPin = searchParams.get("pin") || "";

  const [step, setStep] = useState<1 | 2>(urlPin ? 2 : 1);
  const [pin, setPin] = useState(urlPin.trim());

  const [rosterClasses, setRosterClasses] = useState<PublicClassRoster[]>([]);
  const [loginMode, setLoginMode] = useState<"roster" | "guest">("guest");
  const initialSession = typeof window !== "undefined" ? loadStudentSession() : null;
  const [hasSavedSession, setHasSavedSession] = useState<boolean>(Boolean(initialSession));

  const [className, setClassName] = useState(initialSession?.className || "");
  const [studentStt, setStudentStt] = useState<number>(initialSession?.stt || 1);
  const [studentPin, setStudentPin] = useState(initialSession?.pin || "");
  const [name, setName] = useState(initialSession?.name || "");
  const [selectedAvatar, setSelectedAvatar] = useState(initialSession?.avatar || "fox");

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const saved = loadStudentSession();
    fetch("/api/classes/public-roster")
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.classes) && d.classes.length > 0) {
          setRosterClasses(d.classes);
          setLoginMode("roster");
          const preferred =
            d.classes.find(
              (c: PublicClassRoster) => c.name.toLowerCase() === (saved?.className || "").toLowerCase()
            ) || d.classes[0];
          setClassName(preferred.name);
          const st =
            preferred.students.find((s: PublicClassRoster["students"][number]) => s.stt === saved?.stt) ||
            preferred.students[0];
          if (st) {
            setStudentStt(st.stt);
            setName(st.name);
          }
        }
      })
      .catch(() => {});
  }, []);

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = pin.trim().replace(/\s+/g, "");
    if (!cleanPin || cleanPin.length < 5) {
      setError("Vui lòng nhập đúng mã PIN phòng (6 chữ số)");
      return;
    }
    setError(null);
    setStep(2);
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanRoomPin = pin.trim().replace(/\s+/g, "");
    if (!cleanRoomPin || cleanRoomPin.length < 5) {
      setError("Mã PIN phòng không hợp lệ");
      setStep(1);
      return;
    }

    if (loginMode === "roster" && rosterClasses.length > 0) {
      if (!/^\d{4}$/.test(studentPin.trim())) {
        setError("Vui lòng nhập đúng mã PIN cá nhân 4 chữ số của em!");
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/games/rooms/${cleanRoomPin}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "join",
            className,
            studentStt,
            studentPin: studentPin.trim(),
            playerName: `#${formatSttSbd(studentStt)} ${name}`,
            avatar: selectedAvatar,
          }),
        });
        const data = await res.json();
        if (!data.success) {
          setError(data.error || "Không thể vào phòng");
          setLoading(false);
          return;
        }
        saveStudentSession({
          className,
          stt: studentStt,
          name,
          pin: studentPin.trim(),
          avatar: selectedAvatar,
          savedAt: new Date().toISOString(),
        });
        try {
          sessionStorage.setItem(`dethiso_player_${cleanRoomPin}`, data.player.id);
          if (data.playerSecret) {
            sessionStorage.setItem(`dethiso_secret_${cleanRoomPin}`, data.playerSecret);
          }
        } catch {}
        router.push(
          `/play/${cleanRoomPin}?name=${encodeURIComponent(data.player.name)}&avatar=${selectedAvatar}&stt=${studentStt}`
        );
      } catch {
        setError("Lỗi kết nối máy chủ");
        setLoading(false);
      }
      return;
    }

    const cleanName = name.trim();
    if (!cleanName) {
      setError("Vui lòng nhập tên của em");
      return;
    }
    setLoading(true);
    router.push(`/play/${cleanRoomPin}?name=${encodeURIComponent(cleanName)}&avatar=${selectedAvatar}`);
  };

  const chosenAvatarObj = getAvatarInfo(selectedAvatar);
  const activeRosterClass = rosterClasses.find((c) => c.name === className) || rosterClasses[0];

  return (
    <div className="max-w-md w-full space-y-6 text-center">
      <div className="space-y-2">
        <div className="inline-flex items-center justify-center p-3 rounded-3xl bg-gradient-to-tr from-amber-500 via-orange-500 to-rose-500 text-white shadow-xl shadow-orange-500/30">
          <Gamepad2 className="w-9 h-9" />
        </div>
        <h1 className="text-3xl font-black tracking-tight text-white">LỚP HỌC SỐ</h1>
        <p className="text-xs text-indigo-200 font-medium">
          Đấu trường Toán THPT tương tác trên điện thoại
        </p>
      </div>

      {urlPin && (
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400 text-emerald-300 text-xs font-bold">
          <QrCode className="w-3.5 h-3.5 text-emerald-400" />
          <span>Đã nhận phòng qua mã QR: #{urlPin}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-950/90 border border-rose-600 text-rose-200 text-xs font-bold shadow-lg">
          {error}
        </div>
      )}

      {step === 1 && (
        <form
          onSubmit={handlePinSubmit}
          className="p-6 rounded-3xl bg-slate-900/90 border-2 border-indigo-500/40 shadow-2xl space-y-5"
        >
          <div className="space-y-2">
            <label className="block text-xs font-black text-indigo-300 uppercase tracking-widest text-center">
              Mã PIN Phòng Trên Tivi (6 số)
            </label>
            <input
              type="text"
              inputMode="numeric"
              required
              autoFocus
              maxLength={8}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                setError(null);
              }}
              placeholder="VD: 789201"
              className="w-full px-4 py-4 rounded-2xl bg-slate-950 border-2 border-indigo-500/50 text-center font-mono font-black text-3xl tracking-widest text-amber-400 focus:outline-none focus:border-amber-400"
            />
          </div>

          <button
            type="submit"
            className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-black text-base uppercase tracking-wider shadow-lg cursor-pointer flex items-center justify-center gap-2"
          >
            <span>Tiếp tục</span>
            <ArrowRight className="w-5 h-5" />
          </button>
        </form>
      )}

      {step === 2 && (
        <form
          onSubmit={handleProfileSubmit}
          className="p-6 rounded-3xl bg-slate-900/90 border-2 border-indigo-500/40 shadow-2xl space-y-4 text-left"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <button
              type="button"
              onClick={() => {
                setStep(1);
                setError(null);
              }}
              className="text-xs text-indigo-300 hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Đổi PIN phòng</span>
            </button>
            <span className="font-mono text-xs font-black text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-lg border border-amber-500/30">
              PHÒNG: {pin}
            </span>
          </div>

          {rosterClasses.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold">
              <button
                type="button"
                onClick={() => setLoginMode("roster")}
                className={`py-1.5 rounded-lg cursor-pointer ${
                  loginMode === "roster" ? "bg-indigo-600 text-white" : "text-slate-400"
                }`}
              >
                Theo Danh Sách Lớp (+Sao)
              </button>
              <button
                type="button"
                onClick={() => setLoginMode("guest")}
                className={`py-1.5 rounded-lg cursor-pointer ${
                  loginMode === "guest" ? "bg-indigo-600 text-white" : "text-slate-400"
                }`}
              >
                Nhập Biệt Danh Tự Do
              </button>
            </div>
          )}

          {loginMode === "roster" && rosterClasses.length > 0 ? (
            hasSavedSession ? (
              <div className="p-3.5 rounded-2xl bg-emerald-950/60 border border-emerald-500/50 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-emerald-300 text-xs font-bold">
                    <UserCheck className="w-4 h-4" />
                    <span>Đăng nhập 1-chạm đã lưu:</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      clearStudentSession();
                      setHasSavedSession(false);
                      setStudentPin("");
                    }}
                    className="text-[11px] text-slate-300 underline cursor-pointer"
                  >
                    Đổi học sinh
                  </button>
                </div>
                <div className="text-sm font-black text-white">
                  #{formatSttSbd(studentStt)} • {name} (Lớp {className})
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label className="font-bold text-slate-300">Lớp:</label>
                    <select
                      value={className}
                      onChange={(e) => {
                        const cls = e.target.value;
                        setClassName(cls);
                        const found = rosterClasses.find((c) => c.name === cls);
                        if (found?.students[0]) {
                          setStudentStt(found.students[0].stt);
                          setName(found.students[0].name);
                        }
                      }}
                      className="w-full px-2.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                    >
                      {rosterClasses.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-span-2 space-y-1">
                    <label className="font-bold text-slate-300">STT &amp; Họ tên:</label>
                    <select
                      value={studentStt}
                      onChange={(e) => {
                        const stt = Number(e.target.value);
                        setStudentStt(stt);
                        const st = activeRosterClass?.students.find((s) => s.stt === stt);
                        if (st) setName(st.name);
                      }}
                      className="w-full px-2.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                    >
                      {(activeRosterClass?.students || []).map((st) => (
                        <option key={st.stt} value={st.stt}>
                          #{st.sbd} — {st.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-amber-300 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Mã PIN cá nhân 4 số:</span>
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    required
                    value={studentPin}
                    onChange={(e) => setStudentPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    placeholder="Nhập 4 chữ số PIN của em..."
                    className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-indigo-500/40 text-center font-mono text-lg tracking-widest text-white"
                  />
                </div>
              </div>
            )
          ) : (
            <div className="space-y-1.5">
              <label className="text-xs font-black text-indigo-200 uppercase tracking-wider block">
                Biệt danh của em:
              </label>
              <input
                type="text"
                required
                maxLength={25}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Minh Đức 12A1"
                className="w-full px-4 py-3 rounded-2xl bg-slate-950 border-2 border-indigo-500/40 text-center font-bold text-base text-white"
              />
            </div>
          )}

          {/* Avatar selector */}
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-300">
                Linh vật: <strong className="text-amber-300">{chosenAvatarObj.emoji} {chosenAvatarObj.name}</strong>
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {GAME_AVATARS.map((av) => (
                <button
                  key={av.id}
                  type="button"
                  onClick={() => setSelectedAvatar(av.id)}
                  className={`p-2 rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                    selectedAvatar === av.id
                      ? "border-amber-400 bg-amber-500/25 scale-105"
                      : "border-slate-800 bg-slate-950 opacity-70 hover:opacity-100"
                  }`}
                >
                  <span className="text-xl">{av.emoji}</span>
                  <span className="text-[9px] font-bold text-slate-300 truncate w-full text-center">
                    {av.name.split(" ")[0]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 text-white font-black text-sm uppercase tracking-wider shadow-lg cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? (
              <Sparkles className="w-5 h-5 animate-spin" />
            ) : (
              <>
                <Flame className="w-5 h-5 text-amber-300" />
                <span>Vào Đấu Trường Ngay!</span>
              </>
            )}
          </button>
        </form>
      )}
    </div>
  );
}

export default function PlayIndexPage() {
  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(59,130,246,0.22),_transparent_55%),linear-gradient(to_bottom,#0f172a,#020617)] text-white flex flex-col justify-center items-center p-4 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <Suspense fallback={<div className="text-slate-300 text-sm font-medium">Đang tải phòng đấu trường...</div>}>
        <PlayIndexForm />
      </Suspense>
    </div>
  );
}
