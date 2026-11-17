"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Gamepad2, ArrowRight, Sparkles, QrCode, ArrowLeft, Flame } from "lucide-react";
import { GAME_AVATARS, getAvatarInfo } from "@/lib/avatars";

function PlayIndexForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlPin = searchParams.get("pin") || "";

  // Step 1: Nhập PIN | Step 2: Nhập Tên & Avatar
  const [step, setStep] = useState<1 | 2>(urlPin ? 2 : 1);
  const [pin, setPin] = useState(urlPin);
  const [name, setName] = useState("");
  const [selectedAvatar, setSelectedAvatar] = useState("fox");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (urlPin) {
      setPin(urlPin.trim());
      setStep(2);
    }
  }, [urlPin]);

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = pin.trim().replace(/\s+/g, "");
    if (!cleanPin || cleanPin.length < 5) {
      setError("Vui lòng nhập đúng mã PIN (5-8 ký tự số)");
      return;
    }
    setError(null);
    setStep(2);
  };

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = pin.trim().replace(/\s+/g, "");
    const cleanName = name.trim();

    if (!cleanPin || cleanPin.length < 5) {
      setError("Mã PIN không hợp lệ, hãy nhập lại");
      setStep(1);
      return;
    }
    if (!cleanName) {
      setError("Vui lòng nhập tên của em");
      return;
    }

    setLoading(true);
    router.push(`/play/${cleanPin}?name=${encodeURIComponent(cleanName)}&avatar=${selectedAvatar}`);
  };

  const chosenAvatarObj = getAvatarInfo(selectedAvatar);

  return (
    <div className="max-w-md w-full space-y-6 text-center">
      {/* Brand Header phong cách Kahoot sống động */}
      <div className="space-y-3">
        <div className="inline-flex items-center justify-center p-3 rounded-3xl bg-gradient-to-tr from-amber-500 via-orange-500 to-rose-500 text-white shadow-xl shadow-orange-500/30 animate-bounce duration-1000">
          <Gamepad2 className="w-10 h-10" />
        </div>
        <h1 className="text-3xl font-black tracking-tight text-white drop-shadow-md">
          LỚP HỌC SỐ
        </h1>
        <p className="text-xs text-indigo-200 font-medium">
          Đấu trường trắc nghiệm tương tác thời gian thực
        </p>
      </div>

      {urlPin && (
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400 text-emerald-300 text-xs font-bold">
          <QrCode className="w-3.5 h-3.5 text-emerald-400" />
          <span>Đã nhận phòng qua mã QR: #{urlPin}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-950/90 border border-rose-600 text-rose-200 text-xs font-bold animate-shake shadow-lg">
          {error}
        </div>
      )}

      {/* BƯỚC 1: NHẬP MÃ PIN */}
      {step === 1 && (
        <form onSubmit={handlePinSubmit} className="p-6 rounded-3xl bg-slate-900/90 border-2 border-indigo-500/40 shadow-2xl backdrop-blur-md space-y-5 animate-in fade-in zoom-in-95 duration-200">
          <div className="space-y-2">
            <label className="block text-xs font-black text-indigo-300 uppercase tracking-widest text-center">
              Mã PIN Game
            </label>
            <input
              type="text"
              required
              autoFocus
              maxLength={8}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                setError(null);
              }}
              placeholder="VD: 789201"
              className="w-full px-4 py-4 rounded-2xl bg-slate-950 border-2 border-indigo-500/50 text-center font-mono font-black text-3xl tracking-widest text-amber-400 focus:outline-none focus:border-amber-400 focus:ring-4 focus:ring-amber-400/20 placeholder:text-slate-600 placeholder:text-lg placeholder:tracking-normal placeholder:font-sans transition-all"
            />
          </div>

          <button
            type="submit"
            className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 active:scale-95 text-white font-black text-base uppercase tracking-wider shadow-lg shadow-orange-500/30 transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            <span>Vào phòng</span>
            <ArrowRight className="w-5 h-5" />
          </button>

          <p className="text-[11px] text-slate-400 text-center">
            Nhìn lên màn hình máy chiếu của Thầy/Cô để lấy mã PIN 6 số
          </p>
        </form>
      )}

      {/* BƯỚC 2: NHẬP BIỆT DANH & CHỌN LINH VẬT */}
      {step === 2 && (
        <form onSubmit={handleProfileSubmit} className="p-6 rounded-3xl bg-slate-900/90 border-2 border-indigo-500/40 shadow-2xl backdrop-blur-md space-y-5 animate-in fade-in zoom-in-95 duration-200 text-left">
          {/* Header PIN */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <button
              type="button"
              onClick={() => {
                setStep(1);
                setError(null);
              }}
              className="text-xs text-indigo-300 hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Đổi mã PIN</span>
            </button>
            <span className="font-mono text-xs font-black text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-lg border border-amber-500/30">
              PIN: {pin}
            </span>
          </div>

          {/* Linh vật to nhún nhảy xem trước */}
          <div className="flex flex-col items-center justify-center py-2 space-y-1">
            <div className="w-20 h-20 rounded-3xl bg-indigo-950/80 border-2 border-indigo-400/50 flex items-center justify-center text-4xl shadow-inner animate-bounce duration-700">
              {chosenAvatarObj.emoji}
            </div>
            <span className="text-xs font-bold text-amber-300">
              Linh vật: {chosenAvatarObj.name}
            </span>
          </div>

          {/* Nhập tên */}
          <div className="space-y-1.5">
            <label className="text-xs font-black text-indigo-200 uppercase tracking-wider block">
              Biệt danh của em:
            </label>
            <input
              type="text"
              required
              autoFocus
              maxLength={25}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              placeholder="VD: Minh Đức 12A1"
              className="w-full px-4 py-3.5 rounded-2xl bg-slate-950 border-2 border-indigo-500/40 text-center font-bold text-base text-white focus:outline-none focus:border-amber-400 focus:ring-4 focus:ring-amber-400/20 placeholder:text-slate-500 transition-all"
            />
          </div>

          {/* Bảng chọn Avatar */}
          <div className="space-y-1.5 pt-1">
            <label className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
              <span>Đổi linh vật khác:</span>
              <span className="text-[10px] text-slate-400 font-normal">Bấm để chọn</span>
            </label>
            <div className="grid grid-cols-4 gap-2">
              {GAME_AVATARS.map((av) => (
                <button
                  key={av.id}
                  type="button"
                  onClick={() => setSelectedAvatar(av.id)}
                  className={`p-2 rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                    selectedAvatar === av.id
                      ? "border-amber-400 bg-amber-500/25 scale-105 shadow-md shadow-amber-500/30"
                      : "border-slate-800 bg-slate-950 hover:border-slate-700 opacity-70 hover:opacity-100"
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

          {/* Nút Sẵn sàng chiến đấu */}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-600 hover:to-teal-600 active:scale-95 text-white font-black text-sm uppercase tracking-wider shadow-lg shadow-emerald-500/30 transition-all cursor-pointer flex items-center justify-center gap-2 mt-4 disabled:opacity-50"
          >
            {loading ? (
              <Sparkles className="w-5 h-5 animate-spin" />
            ) : (
              <>
                <Flame className="w-5 h-5 text-amber-300" />
                <span>Sẵn sàng tham chiến!</span>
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
    <div className="min-h-screen bg-gradient-to-b from-indigo-950 via-slate-950 to-slate-950 text-white flex flex-col justify-center items-center p-4">
      <Suspense fallback={<div className="text-white text-sm">Đang tải...</div>}>
        <PlayIndexForm />
      </Suspense>
    </div>
  );
}
