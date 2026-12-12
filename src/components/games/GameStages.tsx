"use client";

import { useEffect, useRef, useState } from "react";
import { Flame, Gift, Shield, Sparkles, Trophy, Zap } from "lucide-react";
import { RoomView } from "@/lib/game-store";
import { getAvatarInfo } from "@/lib/avatars";
import {
  FARM_CROP_TIERS,
  FARM_WEATHER_INFO,
  GOLD_MINE_VEINS,
  RPG_CLASSES,
  TOWER_KINDS,
  TOWER_TIERS,
} from "@/lib/game-levels";

interface GameStageVisualizerProps {
  room: RoomView;
  onRescueAll?: () => void;
  onHostOpenMysteryBox?: (boxIndex: number) => void;
  onHostReelGold?: (slotIndex: number) => void;
}

export function GoldMinerClawWidget({
  pendingHooks,
  onReel,
  compact = false,
}: {
  pendingHooks: number;
  onReel: (slotIndex: number) => Promise<void> | void;
  compact?: boolean;
}) {
  const [angleDeg, setAngleDeg] = useState(0);
  const [reelingSlot, setReelingSlot] = useState<number | null>(null);
  const angleRef = useRef(0);

  useEffect(() => {
    if (pendingHooks <= 0 || reelingSlot !== null) return;
    let raf = 0;
    const start = performance.now();
    const loop = (now: number) => {
      const t = (now - start) / 1000;
      const deg = Math.sin(t * 2.7) * 52;
      angleRef.current = deg;
      setAngleDeg(deg);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [pendingHooks, reelingSlot]);

  if (pendingHooks <= 0) return null;

  // Map pendulum angle (-52..+52) into 5 ore slots (0..4); center (-11..+11) hits Diamond!
  const degToSlot = (deg: number): number => {
    if (deg < -30) return 0;
    if (deg < -11) return 1;
    if (deg <= 11) return 2;
    if (deg <= 30) return 3;
    return 4;
  };

  const aimedSlot = reelingSlot !== null ? reelingSlot : degToSlot(angleDeg);

  const handleDropClaw = async () => {
    if (reelingSlot !== null) return;
    const locked = degToSlot(angleRef.current);
    setReelingSlot(locked);
    try {
      await onReel(locked);
    } finally {
      setTimeout(() => setReelingSlot(null), 700);
    }
  };

  return (
    <div className="p-3.5 rounded-2xl bg-gradient-to-b from-amber-950/90 via-stone-950 to-slate-950 border-2 border-amber-400/80 space-y-2.5 text-center shadow-xl max-w-sm mx-auto w-full">
      <div className="flex items-center justify-between text-xs font-black text-amber-300">
        <span>⛏️ Hầm Mỏ Tri Thức ({pendingHooks} lượt thả móc)</span>
        <span className="text-[11px] text-emerald-300">Ngắm trúng: {GOLD_MINE_VEINS[aimedSlot].icon}</span>
      </div>

      {/* Underground Mine Shaft + Swinging Pendulum Claw */}
      <div className={`relative ${compact ? "h-28" : "h-32"} rounded-xl bg-stone-900/90 border border-amber-500/30 overflow-hidden flex flex-col justify-between p-2`}>
        <div className="flex justify-center">
          <div
            style={{
              transform: `rotate(${ -angleDeg }deg)`,
              transformOrigin: "top center",
            }}
            className="flex flex-col items-center transition-transform duration-75"
          >
            <div className="w-3 h-3 rounded-full bg-amber-400 border border-white" />
            <div
              className={`w-0.5 bg-amber-300 transition-all duration-300 ${
                reelingSlot !== null ? "h-16" : "h-7"
              }`}
            />
            <span className="text-base leading-none -mt-1">⚓</span>
          </div>
        </div>

        <div className="grid grid-cols-5 gap-1 pt-2">
          {GOLD_MINE_VEINS.map((v) => {
            const active = aimedSlot === v.slot;
            return (
              <div
                key={v.slot}
                className={`py-1 rounded-lg border text-center transition-all ${
                  active
                    ? "bg-amber-500/30 border-amber-300 scale-105 shadow-md"
                    : "bg-stone-950/80 border-stone-800 opacity-80"
                }`}
              >
                <div className="text-base leading-none">{v.icon}</div>
                <div className="text-[9px] font-black text-amber-200 mt-0.5">
                  {v.isMystery ? "Bí ẩn" : `+${v.basePoints}`}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        disabled={reelingSlot !== null}
        onClick={handleDropClaw}
        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-500 hover:to-orange-600 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg active:scale-95 transition cursor-pointer disabled:opacity-60"
      >
        {reelingSlot !== null ? "⚓ Đang kéo quặng vàng lên..." : "⛏️ CHẠM THẢ NGOẠM NGAY!"}
      </button>
    </div>
  );
}

export function GameStageVisualizer({
  room,
  onRescueAll,
  onHostOpenMysteryBox,
  onHostReelGold,
}: GameStageVisualizerProps) {
  const players = room.players || [];

  // 1. GOLDEN BELL — 50-seat Classroom Arena Floor + Rescue Lifeline
  if (room.mode === "golden_bell") {
    const alive = players.filter((p) => (p.lives ?? 1) > 0);
    const eliminated = players.filter((p) => (p.lives ?? 1) <= 0);

    return (
      <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-950/70 via-slate-900 to-amber-950/70 border border-amber-500/40 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-300">
            <span className="text-xl animate-bounce">🔔</span>
            <span>
              Đấu Trường 100: {alive.length}/{players.length} thí sinh đang giữ vị trí trên sàn
            </span>
          </div>
          {eliminated.length > 0 && onRescueAll && (
            <button
              type="button"
              onClick={onRescueAll}
              className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-lg cursor-pointer animate-pulse"
            >
              <span>🛟 Tung Phao Cứu Trợ ({eliminated.length} HS)</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
          {players.slice(0, 50).map((p, idx) => {
            const isAlive = (p.lives ?? 1) > 0;
            const seatLabel = p.studentStt ? String(p.studentStt).padStart(2, "0") : String(idx + 1).padStart(2, "0");
            return (
              <div
                key={p.id}
                title={`${p.name} (${p.score}đ)`}
                className={`p-1.5 rounded-xl border text-center transition-all ${
                  isAlive
                    ? p.answered
                      ? "bg-emerald-950/90 border-emerald-400 text-emerald-200 scale-102"
                      : "bg-amber-950/60 border-amber-500/50 text-amber-200"
                    : "bg-slate-950/80 border-slate-800 text-slate-600 opacity-45 grayscale"
                }`}
              >
                <div className="text-[10px] font-mono font-black">#{seatLabel}</div>
                <div className="text-sm leading-none my-0.5">{getAvatarInfo(p.avatar).emoji}</div>
                <div className="text-[9px] font-bold truncate">{p.name.replace(/^#\d+\s*/, "")}</div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 2. F1 KNOWLEDGE RACE — Multi-lane Animated Track with Nitro Flames
  // If 4-team mode is on in race, skip the individual track and fall through to teamMode block below
  if (room.mode === "race" && !room.teamMode) {
    const topRacers = players.slice(0, 6);
    const maxScore = Math.max(500, ...(players.map((p) => p.score)));

    return (
      <div className="p-4 rounded-2xl bg-slate-900/95 border border-blue-500/40 space-y-2.5">
        <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-blue-300">
          <span className="flex items-center gap-1.5">
            <span>🏁 Khởi Động Tốc Độ · Đường Đua Tri Thức</span>
          </span>
          <span className="text-[11px] text-amber-300">🏁 Đích: {maxScore} km</span>
        </div>

        <div className="space-y-1.5">
          {topRacers.map((p, idx) => {
            const progress = Math.min(92, Math.max(4, Math.round((p.score / maxScore) * 92)));
            const hasNitro = p.streak >= 2;
            return (
              <div
                key={p.id}
                className="relative h-8 rounded-xl bg-slate-950 border border-slate-800 overflow-hidden flex items-center px-2"
              >
                <div className="absolute inset-y-0 right-3 border-r-2 border-dashed border-amber-400/50" />
                <span className="text-[10px] font-mono font-bold text-slate-400 w-28 truncate z-10">
                  #{idx + 1} {p.name}
                </span>
                <div className="flex-1 relative h-full flex items-center">
                  <div
                    className="transition-all duration-700 ease-out flex items-center gap-1"
                    style={{ marginLeft: `${progress}%` }}
                  >
                    {hasNitro && <Flame className="w-3.5 h-3.5 text-orange-400 fill-amber-400 animate-ping" />}
                    <span className="text-lg">🏎️</span>
                  </div>
                </div>
                <span className="text-[11px] font-mono font-black text-amber-300 z-10 ml-2">
                  {p.score}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 3. BAMBOOZLE MYSTERY BOX — 16 Interactive Treasure/Steal/Swap Boxes
  if (room.mode === "mystery_box" && room.mysteryBoxes) {
    return (
      <div className="p-4 rounded-2xl bg-gradient-to-r from-purple-950/70 via-slate-900 to-indigo-950/70 border border-purple-500/40 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-purple-300">
            <Gift className="w-4 h-4 text-amber-400" />
            <span>🎯 Ô Cửa Bí Mật (16 Ô Chiến Thuật{room.fairPlay ? " · ⚖️ Chế độ Công Bằng Học Thuật" : ""})</span>
          </div>
          {room.lastEventBanner && (
            <span className="px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400 text-amber-200 text-xs font-black animate-bounce">
              {room.lastEventBanner}
            </span>
          )}
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
          {room.mysteryBoxes.map((box) => (
            <button
              key={box.index}
              type="button"
              disabled={box.opened || !onHostOpenMysteryBox}
              onClick={() => onHostOpenMysteryBox?.(box.index)}
              className={`p-2 rounded-xl border text-center transition-all ${
                box.opened
                  ? "bg-slate-950/90 border-slate-800 text-slate-400"
                  : "bg-gradient-to-br from-purple-700/80 to-indigo-800/80 hover:from-purple-600 hover:to-indigo-700 border-amber-400/60 text-white cursor-pointer shadow-md hover:scale-105"
              }`}
            >
              {box.opened ? (
                <div className="space-y-0.5">
                  <div className="text-[10px] font-bold text-amber-300 truncate">{box.label}</div>
                  <div className="text-[9px] text-slate-500 truncate">{box.openedBy}</div>
                </div>
              ) : (
                <div className="py-1">
                  <div className="text-base">🎁</div>
                  <div className="text-[10px] font-black text-amber-300">Hộp #{box.index + 1}</div>
                </div>
              )}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // 4. ARENA BOSS BATTLE — Boss HP Bar + Top Damage Dealers
  if (room.mode === "tower_defense") {
    const fHp = room.fortressHp ?? 1000;
    const maxFHp = room.maxFortressHp ?? 1000;
    const pct = Math.max(0, Math.round((fHp / Math.max(1, maxFHp)) * 100));
    const iceCnt = players.filter((p) => (p.towerKind || "ice") === "ice").length;
    const fireCnt = players.filter((p) => p.towerKind === "fire").length;
    const boltCnt = players.filter((p) => p.towerKind === "lightning").length;

    return (
      <div className="p-4 rounded-2xl bg-gradient-to-r from-cyan-950/75 via-slate-900 to-indigo-950/75 border border-cyan-500/40 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-cyan-300">
            <span className="text-xl animate-bounce">🛡️</span>
            <span>
              Vượt Chướng Ngại Vật · Đợt Thử Thách #{room.waveNumber ?? 1}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs font-bold">
            <span className="text-slate-300">
              {TOWER_KINDS.ice.icon} {iceCnt} · {TOWER_KINDS.fire.icon} {fireCnt} · {TOWER_KINDS.lightning.icon} {boltCnt}
            </span>
            <span className="font-mono font-black text-amber-300">
              Thành Trì: {fHp}/{maxFHp} HP ({pct}%)
            </span>
          </div>
        </div>

        <div className="h-3.5 w-full bg-slate-950 rounded-full overflow-hidden p-0.5 border border-slate-700">
          <div
            className="h-full bg-gradient-to-r from-cyan-500 via-emerald-400 to-amber-300 rounded-full transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-8 gap-2">
          {players.slice(0, 24).map((p) => {
            const tier = Math.min(4, Math.max(0, p.towerTier ?? 0)) as 0 | 1 | 2 | 3 | 4;
            const kind = TOWER_KINDS[p.towerKind || "ice"];
            return (
              <div
                key={p.id}
                className="p-2 rounded-xl bg-slate-950/85 border border-slate-800 text-center"
              >
                <div className="flex items-center justify-between text-[9px] font-bold text-slate-400">
                  <span>{kind.icon}</span>
                  <span>Lv.{tier}</span>
                </div>
                <div className="text-xl leading-none my-1">{TOWER_TIERS[tier].icon}</div>
                <div className="text-[10px] font-bold text-slate-200 truncate">{p.name.replace(/^#\d+\s*/, "")}</div>
                <div className="text-[10px] font-mono font-black text-amber-300">{p.score}đ</div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (room.mode === "gold_miner") {
    return (
      <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-950/80 via-stone-900 to-yellow-950/70 border border-amber-500/40 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-300">
            <span className="text-xl animate-bounce">💎</span>
            <span>Chinh Phục Đỉnh Cao · Định Tâm Mốc Thưởng</span>
          </div>
          <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
            {GOLD_MINE_VEINS.map((v) => (
              <span key={v.slot} className="px-2 py-0.5 rounded-lg bg-stone-950/80 border border-amber-500/30">
                {v.icon} {v.isMystery ? "?" : `+${v.basePoints}`}
              </span>
            ))}
          </div>
        </div>

        {room.controlMode === "tv_teams" && onHostReelGold ? (
          <GoldMinerClawWidget pendingHooks={1} onReel={onHostReelGold} compact />
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-8 gap-2">
            {players.slice(0, 24).map((p) => (
              <div
                key={p.id}
                className="p-2 rounded-xl bg-stone-950/85 border border-amber-500/30 text-center"
              >
                <div className="flex items-center justify-between text-[9px] font-bold text-amber-300">
                  <span>⛏️×{p.minedCount ?? 0}</span>
                  {(p.pendingHooks ?? 0) > 0 && <span className="animate-ping">⚓</span>}
                </div>
                <div className="text-lg leading-none my-1">{getAvatarInfo(p.avatar).emoji}</div>
                <div className="text-[10px] font-bold text-slate-200 truncate">{p.name.replace(/^#\d+\s*/, "")}</div>
                <div className="text-[10px] font-mono font-black text-amber-300">{p.score}đ</div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (room.mode === "farm") {
    const weather = FARM_WEATHER_INFO[room.farmWeather || "sunny"];
    return (
      <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-950/80 via-slate-900 to-amber-950/60 border border-emerald-500/40 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-300">
            <span className="text-xl animate-bounce">🌱</span>
            <span>Tích Lũy Kiến Thức Toàn Lớp · 4 Bậc Trưởng Thành</span>
          </div>
          <div className={`px-3 py-1 rounded-full border text-xs font-black flex items-center gap-1.5 ${weather.cls}`}>
            <span>{weather.icon}</span>
            <span>{weather.name}</span>
          </div>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-8 gap-2">
          {players.slice(0, 32).map((p) => {
            const stage = Math.min(4, Math.max(0, p.cropStage ?? 0)) as 0 | 1 | 2 | 3 | 4;
            const crop = FARM_CROP_TIERS[stage];
            return (
              <div
                key={p.id}
                className={`p-2 rounded-xl border text-center transition-all ${
                  stage >= 3
                    ? "bg-amber-950/80 border-amber-400 text-amber-100 shadow-md shadow-amber-500/10"
                    : stage >= 1
                    ? "bg-emerald-950/80 border-emerald-500/60 text-emerald-100"
                    : "bg-slate-950/80 border-slate-800 text-slate-300"
                }`}
              >
                <div className="flex items-center justify-between text-[9px] font-bold text-slate-400">
                  <span>Lv.{p.level ?? 1}</span>
                  <span>{p.hasScarecrow ? "🎎" : p.feverActive ? "🔥" : ""}</span>
                </div>
                <div className="text-xl leading-none my-1">{crop.icon}</div>
                <div className="text-[10px] font-bold truncate">{p.name.replace(/^#\d+\s*/, "")}</div>
                <div className="text-[10px] font-mono font-black text-amber-300">{p.score}đ</div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (room.mode === "arena") {
    const hpPercent = Math.max(0, Math.round((room.bossHp / Math.max(1, room.maxBossHp)) * 100));
    const enraged = hpPercent > 0 && hpPercent <= 40;
    const warriors = players.filter((p) => (p.rpgClass || "warrior") === "warrior").length;
    const mages = players.filter((p) => p.rpgClass === "mage").length;
    const healers = players.filter((p) => p.rpgClass === "healer").length;
    return (
      <div
        className={`p-4 rounded-2xl border space-y-2.5 transition-all ${
          enraged
            ? "bg-gradient-to-r from-rose-950 via-red-950 to-amber-950/80 border-rose-500 shadow-lg shadow-rose-500/20"
            : "bg-slate-900/95 border-rose-500/40"
        }`}
      >
        <div className="flex items-center gap-4">
          <div className={`text-4xl ${enraged ? "animate-ping" : "animate-bounce"}`}>
            {room.bossHp <= 0 ? "💀" : enraged ? "🔥" : "🐲"}
          </div>
          <div className="flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
              <span className="text-rose-300 flex items-center gap-1.5 uppercase tracking-wider">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  {enraged ? "🔥 RỒNG HẮC LONG CUỒNG NỘ!" : "RỒNG HẮC LONG · TỔ ĐỘI NHẬP VAI"}
                </span>
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-300">
                  {RPG_CLASSES.warrior.icon} {warriors} · {RPG_CLASSES.mage.icon} {mages} · {RPG_CLASSES.healer.icon} {healers}
                </span>
                <span className="font-mono text-amber-300">
                  {room.bossHp} / {room.maxBossHp} HP ({hpPercent}%)
                </span>
              </div>
            </div>
            <div className="h-4 w-full bg-slate-950 rounded-full overflow-hidden p-0.5 border border-slate-700">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  enraged
                    ? "bg-gradient-to-r from-red-600 via-rose-500 to-yellow-300"
                    : "bg-gradient-to-r from-rose-600 via-orange-500 to-amber-400"
                }`}
                style={{ width: `${hpPercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 4.5. SURVIVAL ROYALE — Shrinking Zone & 3 Hearts + Medkit Heal
  if (room.mode === "bomb") {
    const alive = players.filter((p) => (p.lives ?? 3) > 0);
    const eliminated = players.filter((p) => (p.lives ?? 3) <= 0);
    const secs = Math.max(0, Math.ceil((room.remainingMs || 0) / 1000));
    const danger = secs > 0 && secs <= 10;

    return (
      <div
        className={`p-4 rounded-2xl border space-y-3 transition-all ${
          danger
            ? "bg-gradient-to-r from-rose-950 via-red-950 to-rose-950 border-rose-500 shadow-lg shadow-rose-500/20"
            : "bg-gradient-to-r from-slate-900 via-rose-950/50 to-slate-900 border-rose-500/40"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-xs font-extrabold uppercase tracking-wider text-rose-300">
            <span className={`text-2xl ${danger ? "animate-ping" : "animate-bounce"}`}>⏱️</span>
            <span>
              Bản Lĩnh Phòng Thi: {alive.length}/{players.length} học sinh bảo toàn vị thế
            </span>
          </div>
          {eliminated.length > 0 && onRescueAll && (
            <button
              type="button"
              onClick={onRescueAll}
              className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-slate-950 font-black text-xs cursor-pointer shadow-lg"
            >
              🛟 Cứu trợ +1 Tim ({eliminated.length} HS)
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-8 gap-2">
          {players.slice(0, 40).map((p) => {
            const lives = p.lives ?? 3;
            const isDead = lives <= 0;
            return (
              <div
                key={p.id}
                className={`p-2 rounded-xl border text-center transition-all ${
                  isDead
                    ? "bg-slate-950/90 border-slate-800 text-slate-600 opacity-50 grayscale"
                    : p.answered
                    ? "bg-emerald-950/80 border-emerald-400 text-emerald-200"
                    : "bg-slate-950/70 border-rose-500/40 text-slate-200"
                }`}
              >
                <div className="text-[10px] font-bold truncate">{p.name}</div>
                <div className="text-xs mt-1 tracking-tighter">
                  {isDead ? "💥" : "❤️".repeat(Math.min(3, lives))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 5. 4-TEAM MOBILE SCOREBOARD OR RUSH LIVE TOP BAR
  if (room.teamMode && room.teamScores && room.teamScores.length > 0) {
    const colorMap: Record<string, string> = {
      rose: "border-rose-500/60 bg-rose-950/50 text-rose-200",
      blue: "border-blue-500/60 bg-blue-950/50 text-blue-200",
      amber: "border-amber-500/60 bg-amber-950/50 text-amber-200",
      purple: "border-purple-500/60 bg-purple-950/50 text-purple-200",
    };
    return (
      <div className="p-3.5 rounded-2xl bg-slate-900/95 border border-indigo-500/40 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-400" />
            <span>Bảng Đua 4 Tổ Trên Điện Thoại (Tổng Điểm Tổ)</span>
          </span>
          {room.lastEventBanner && (
            <span className="px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400 text-amber-200 text-xs font-black animate-pulse">
              {room.lastEventBanner}
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {room.teamScores.map((t, idx) => (
            <div
              key={t.id}
              className={`p-3 rounded-xl border-2 flex items-center justify-between ${
                colorMap[t.color] || "border-slate-700 bg-slate-950 text-white"
              }`}
            >
              <div>
                <div className="text-[11px] font-black uppercase">
                  #{idx + 1} {t.label}
                </div>
                <div className="text-[10px] opacity-80">{t.memberCount} thành viên</div>
              </div>
              <div className="text-lg font-mono font-black">{t.score}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (room.pacingMode === "rush" && players.length > 0) {
    return (
      <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-indigo-500/40 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-400" />
            <span>Đua Tốc Độ Cá Nhân (Blooket Rush + Power-up):</span>
          </span>
          {room.lastEventBanner && (
            <span className="px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400 text-amber-200 text-xs font-black animate-bounce">
              {room.lastEventBanner}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {players.slice(0, 5).map((p, idx) => (
            <span
              key={p.id}
              className="px-2.5 py-1 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold text-slate-200 flex items-center gap-1.5"
            >
              <span className="text-amber-400">#{idx + 1}</span>
              <span>{p.name}</span>
              {p.hasShield && <Shield className="w-3 h-3 text-cyan-400" />}
              <span className="font-mono text-emerald-400">{p.score}đ</span>
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (
    room.mode === "error_detective" ||
    room.mode === "math_match" ||
    room.mode === "step_ladder" ||
    room.mode === "tf_court"
  ) {
    const meta = {
      error_detective: {
        icon: "🔍",
        title: "THÁM TỬ SAI LẦM · SOI BẪY TOÁN HỌC",
        accent: "border-rose-500/40 bg-gradient-to-r from-slate-950 via-rose-950/50 to-slate-950",
        barColor: "from-rose-500 to-amber-400",
        metric: (correct: number, total: number) => `Phát hiện ${correct}/${total} bẫy`,
      },
      math_match: {
        icon: "🧩",
        title: "GHÉP ĐÔI TOÁN HỌC · PHẢN XẠ TRỰC QUAN",
        accent: "border-cyan-500/40 bg-gradient-to-r from-slate-950 via-cyan-950/50 to-slate-950",
        barColor: "from-cyan-400 to-blue-500",
        metric: (correct: number, total: number) => `Ghép chuẩn ${correct}/${total} cặp`,
      },
      step_ladder: {
        icon: "🪜",
        title: "NẤC THANG TƯ DUY · PHÂN HÓA NB ➔ TH ➔ VD",
        accent: "border-emerald-500/40 bg-gradient-to-r from-slate-950 via-emerald-950/50 to-slate-950",
        barColor: "from-emerald-400 to-teal-400",
        metric: (correct: number, total: number) => `Bậc ${correct}/${total}`,
      },
      tf_court: {
        icon: "⚖️",
        title: "TÒA ÁN ĐÚNG – SAI · CHUẨN PHẦN II BGD 2025",
        accent: "border-indigo-500/40 bg-gradient-to-r from-slate-950 via-indigo-950/50 to-slate-950",
        barColor: "from-indigo-400 to-violet-400",
        metric: (correct: number, total: number) => `Phán quyết ${correct}/${total}`,
      },
    }[room.mode];

    const topPlayers = [...room.players].sort((a, b) => b.score - a.score).slice(0, 6);
    const totalQ = Math.max(1, room.totalQuestions);

    return (
      <div className={`p-4 rounded-2xl border-2 ${meta.accent} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold tracking-wider text-white">
          <span>{meta.icon} {meta.title}</span>
          <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-amber-300 font-mono">
            Câu {Math.min(room.currentQuestionIndex + 1, totalQ)}/{totalQ} · {room.players.filter((p) => p.answered).length}/{room.players.length} đã chốt
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {topPlayers.map((p, idx) => {
            const correct = p.correctCount ?? 0;
            const pct = Math.min(100, Math.round((correct / totalQ) * 100));
            return (
              <div key={p.id} className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-white truncate">#{idx + 1} {p.name}</span>
                  <span className="font-mono text-amber-300 shrink-0">{p.score}đ</span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div className={`h-full bg-gradient-to-r ${meta.barColor} transition-all duration-500`} style={{ width: `${pct}%` }} />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>{meta.metric(correct, totalQ)}</span>
                  {p.streak >= 2 && <span className="text-amber-400 font-bold">🔥 x{p.streak}</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (room.mode === "review_train") {
    const stations = ["Khởi Hành", "Ga 1", "Ga 2", "Ga 3", "Ga 4", "Ga 5", "Ga 6", "Về Đích"];
    const totalQ = Math.max(1, room.totalQuestions);
    const totalCorrect = room.players.reduce((sum, p) => sum + (p.correctCount ?? 0), 0);
    const avgCorrect = room.players.length > 0 ? totalCorrect / room.players.length : 0;
    const progressPct = Math.min(100, Math.round(((room.currentQuestionIndex + (room.state === "reveal" ? 1 : 0)) / totalQ) * 100));
    const currentStationIdx = Math.min(stations.length - 1, Math.floor((progressPct / 100) * (stations.length - 1)));
    const distanceKm = Math.round(avgCorrect * 125 + progressPct * 4);

    return (
      <div className="p-4 rounded-2xl border-2 border-amber-500/40 bg-gradient-to-r from-slate-950 via-amber-950/35 to-slate-950 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold tracking-wider text-white">
          <span>🚂 CHUYẾN TÀU ÔN TẬP · 8 GA HÀNH TRÌNH</span>
          <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 font-mono">
            {distanceKm} km · {stations[currentStationIdx]} ({room.players.filter((p) => p.answered).length}/{room.players.length} đã chốt)
          </span>
        </div>

        {/* 8-station railway track */}
        <div className="relative pt-4 pb-1 px-2">
          <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-amber-500 via-orange-400 to-emerald-400 transition-all duration-700"
              style={{ width: `${Math.max(6, progressPct)}%` }}
            />
          </div>
          <div className="mt-2 grid grid-cols-8 gap-1 text-center">
            {stations.map((st, idx) => (
              <div
                key={st}
                className={`text-[10px] font-bold truncate ${
                  idx === currentStationIdx
                    ? "text-amber-300"
                    : idx < currentStationIdx
                    ? "text-emerald-400"
                    : "text-slate-500"
                }`}
              >
                {idx === currentStationIdx ? "🚂 " : idx < currentStationIdx ? "✓ " : ""}
                {st}
              </div>
            ))}
          </div>
        </div>

        {room.state === "reveal" && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-xs font-semibold text-emerald-200 flex items-center justify-between gap-2">
            <span>⏸️ Nhịp Dừng Sư Phạm: Thầy/Cô dành 20–30 giây chốt nhanh công thức &amp; lỗi sai câu vừa rồi trước khi cho tàu chạy tiếp!</span>
          </div>
        )}
      </div>
    );
  }

  return null;
}

export function TvTeamActionPanel({
  room,
  onAwardTeamAnswer,
}: {
  room: RoomView;
  onAwardTeamAnswer: (teamId: string, choice: string) => void;
}) {
  if (room.controlMode !== "tv_teams" || room.state !== "question" || !room.question) return null;
  if (room.question.type !== "multiple_choice") return null;

  return (
    <div className="p-4 rounded-2xl bg-slate-900/95 border-2 border-indigo-500/50 space-y-2.5">
      <div className="text-xs font-extrabold uppercase tracking-wider text-indigo-300 flex items-center justify-between">
        <span className="flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 text-amber-400" />
          <span>Chế độ 4 Tổ Trên Tivi (0 Thiết Bị HS) — Giáo viên bấm chọn đáp án của từng Tổ:</span>
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {room.players.map((team) => (
          <div
            key={team.id}
            className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-left"
          >
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-white truncate">{team.name}</span>
              <span className="font-mono text-amber-300">{team.score}đ</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(["A", "B", "C", "D"] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  disabled={team.answered}
                  onClick={() => onAwardTeamAnswer(team.id, ch)}
                  className={`py-1.5 rounded-lg font-black text-xs cursor-pointer transition ${
                    team.answered
                      ? "bg-slate-800 text-slate-500 cursor-not-allowed"
                      : "bg-indigo-600 hover:bg-indigo-500 text-white"
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
