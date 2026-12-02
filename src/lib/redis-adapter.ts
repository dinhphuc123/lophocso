import { EventEmitter } from "node:events";
import net from "node:net";
import tls from "node:tls";
import { GamePlayer, GameRoom, RoomView } from "./game-store";
import { getSupabase } from "./supabase";

const ROOM_TTL_SEC = 2 * 60 * 60; // 2 hours
const ROOM_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export interface GameRoomAdapter {
  name: "memory" | "redis-tcp" | "redis-rest" | "supabase";
  get(pin: string): Promise<GameRoom | undefined>;
  save(room: GameRoom): Promise<void>;
  delete(pin: string): Promise<void>;
  publish(pin: string, view: RoomView): Promise<void>;
  subscribe(pin: string, cb: (view: RoomView) => void): () => void;
}

/**
 * Deterministically merges two snapshots of the same GameRoom across serverless
 * instances so concurrent player joins, answer submissions, and host state
 * transitions never overwrite each other.
 */
export function mergeRooms(cur: GameRoom | undefined, incoming: GameRoom): GameRoom {
  if (!cur) return incoming;
  const mergedPlayers: Record<string, GamePlayer> = { ...(cur.players || {}) };
  for (const [pid, incP] of Object.entries(incoming.players || {})) {
    const curP = mergedPlayers[pid];
    if (!curP) {
      mergedPlayers[pid] = incP;
      continue;
    }
    const curQ = curP.lastAnswer?.questionIndex ?? -1;
    const incQ = incP.lastAnswer?.questionIndex ?? -1;
    const curAnsweredCount = curP.answeredCount ?? 0;
    const incAnsweredCount = incP.answeredCount ?? 0;
    const curEv = curP.lastEventAt ?? 0;
    const incEv = incP.lastEventAt ?? 0;
    const incIsNewer =
      incEv > curEv ||
      (incEv === curEv && (incQ > curQ || (incQ === curQ && incAnsweredCount >= curAnsweredCount)));
    const newer = incIsNewer ? incP : curP;
    mergedPlayers[pid] = {
      ...newer,
      score: incEv !== curEv ? newer.score : Math.max(curP.score ?? 0, incP.score ?? 0),
      correctCount: Math.max(curP.correctCount ?? 0, incP.correctCount ?? 0),
      answeredCount: Math.max(curAnsweredCount, incAnsweredCount),
      crops: Math.max(curP.crops ?? 0, incP.crops ?? 0),
      lives:
        incoming.lastRescuedAt && (!cur.lastRescuedAt || incoming.lastRescuedAt > cur.lastRescuedAt)
          ? incP.lives
          : incEv !== curEv
          ? newer.lives
          : Math.min(curP.lives ?? 3, incP.lives ?? 3),
    };
  }

  const stateRank = (r: GameRoom) => {
    if (r.state === "lobby") return -1;
    if (r.state === "ended") return 1_000_000;
    return r.currentQuestionIndex * 10 + (r.state === "reveal" ? 5 : 1);
  };
  const newerRoom = stateRank(cur) > stateRank(incoming) ? cur : incoming;
  const maxBossHp = Math.max(cur.maxBossHp || 500, incoming.maxBossHp || 500);
  const totalDamage = Object.values(mergedPlayers).reduce((sum, p) => sum + Math.max(0, p.score || 0), 0);
  const bossHp =
    newerRoom.mode === "arena" && newerRoom.state !== "lobby"
      ? Math.max(0, Math.min(cur.bossHp ?? maxBossHp, incoming.bossHp ?? maxBossHp, maxBossHp - totalDamage))
      : newerRoom.bossHp;
  const maxFortressHp = Math.max(cur.maxFortressHp || 1000, incoming.maxFortressHp || 1000);
  const fortressHp =
    newerRoom.mode === "tower_defense" && newerRoom.state !== "lobby"
      ? Math.max(0, Math.min(cur.fortressHp ?? maxFortressHp, incoming.fortressHp ?? maxFortressHp))
      : newerRoom.fortressHp;

  return {
    ...newerRoom,
    maxBossHp,
    bossHp,
    maxFortressHp,
    fortressHp,
    players: mergedPlayers,
  };
}

// -------------------------------------------------------------
// 1. IN-MEMORY ADAPTER (Default: zero config, local classroom)
// -------------------------------------------------------------
declare global {
  var __gameRoomsMap: Map<string, GameRoom> | undefined;
  var __gameRoomEmitter: EventEmitter | undefined;
}

export class MemoryRoomAdapter implements GameRoomAdapter {
  readonly name = "memory";
  private rooms: Map<string, GameRoom>;
  private emitter: EventEmitter;

  constructor() {
    this.rooms = (globalThis.__gameRoomsMap ??= new Map<string, GameRoom>());
    this.emitter = (globalThis.__gameRoomEmitter ??= Object.assign(new EventEmitter(), {}));
    this.emitter.setMaxListeners(0);
  }

  async get(pin: string): Promise<GameRoom | undefined> {
    return this.rooms.get(pin);
  }

  async save(room: GameRoom): Promise<void> {
    this.rooms.set(room.pin, room);
  }

  async delete(pin: string): Promise<void> {
    this.rooms.delete(pin);
  }

  async publish(pin: string, view: RoomView): Promise<void> {
    this.emitter.emit(`room:${pin}`, view);
  }

  subscribe(pin: string, cb: (view: RoomView) => void): () => void {
    const handler = (view: RoomView) => cb(view);
    this.emitter.on(`room:${pin}`, handler);
    return () => this.emitter.off(`room:${pin}`, handler);
  }
}

// -------------------------------------------------------------
// 2. UPSTASH / REST REDIS ADAPTER (Edge & Serverless friendly)
// -------------------------------------------------------------
export class UpstashRoomAdapter implements GameRoomAdapter {
  readonly name = "redis-rest";
  private url: string;
  private token: string;
  private memoryFallback: MemoryRoomAdapter;

  constructor(url: string, token: string) {
    this.url = url.replace(/\/$/, "");
    this.token = token;
    this.memoryFallback = new MemoryRoomAdapter();
  }

  private async command(...args: (string | number)[]): Promise<unknown> {
    const res = await fetch(`${this.url}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
    });
    if (!res.ok) throw new Error(`Upstash error: ${res.statusText}`);
    const data = await res.json();
    return data.result;
  }

  async get(pin: string): Promise<GameRoom | undefined> {
    try {
      const data = await this.command("GET", `dethiso:room:${pin}`);
      if (!data) return undefined;
      return typeof data === "string" ? JSON.parse(data) : (data as GameRoom);
    } catch {
      return this.memoryFallback.get(pin);
    }
  }

  async save(room: GameRoom): Promise<void> {
    await this.memoryFallback.save(room);
    try {
      const key = `dethiso:room:${room.pin}`;
      const roomJson = JSON.stringify(room);

      const luaScript = `
local stored = redis.call('GET', KEYS[1])
if stored == false then
  redis.call('SET', KEYS[1], ARGV[1], 'EX', tonumber(ARGV[2]))
  return 'NEW'
end
local ok, cur = pcall(cjson.decode, stored)
if not ok then
  redis.call('SET', KEYS[1], ARGV[1], 'EX', tonumber(ARGV[2]))
  return 'RESET'
end
local ok2, incoming = pcall(cjson.decode, ARGV[1])
if not ok2 then return 'BAD_JSON' end
if type(cur.players) ~= 'table' then cur.players = {} end
if type(incoming.players) == 'table' then
  for pid, pdata in pairs(incoming.players) do
    cur.players[pid] = pdata
  end
end
cur.state = incoming.state
if incoming.bossHp ~= nil then cur.bossHp = incoming.bossHp end
if incoming.maxBossHp ~= nil then cur.maxBossHp = incoming.maxBossHp end
if incoming.winner ~= nil then cur.winner = incoming.winner end
if incoming.timeLimitSec ~= nil then cur.timeLimitSec = incoming.timeLimitSec end
if incoming.bonusTimeMs ~= nil then cur.bonusTimeMs = incoming.bonusTimeMs end
if incoming.isPaused ~= nil then cur.isPaused = incoming.isPaused end
if incoming.pausedRemainingMs ~= nil then cur.pausedRemainingMs = incoming.pausedRemainingMs end
if incoming.lastRescuedAt ~= nil then cur.lastRescuedAt = incoming.lastRescuedAt end
if incoming.mysteryBoxes ~= nil then cur.mysteryBoxes = incoming.mysteryBoxes end
cur.currentQuestionIndex = incoming.currentQuestionIndex
cur.questionStartedAt = incoming.questionStartedAt
redis.call('SET', KEYS[1], cjson.encode(cur), 'EX', tonumber(ARGV[2]))
return 'MERGED'
`.trim();

      await this.command("EVAL", luaScript, 1, key, roomJson, String(ROOM_TTL_SEC));
    } catch {
      // memory fallback already saved
    }
  }

  async delete(pin: string): Promise<void> {
    await this.memoryFallback.delete(pin);
    try {
      await this.command("DEL", `dethiso:room:${pin}`);
    } catch {
      // ignore
    }
  }

  async publish(pin: string, view: RoomView): Promise<void> {
    await this.memoryFallback.publish(pin, view);
    try {
      await this.command("PUBLISH", `dethiso:channel:${pin}`, JSON.stringify(view));
    } catch {
      // ignore
    }
  }

  subscribe(pin: string, cb: (view: RoomView) => void): () => void {
    return this.memoryFallback.subscribe(pin, cb);
  }
}

// -------------------------------------------------------------
// 3. TCP REDIS ADAPTER (Native Node.js 'net' / 'tls' - 0 deps)
// -------------------------------------------------------------
export class TcpRedisAdapter implements GameRoomAdapter {
  readonly name = "redis-tcp";
  private redisUrl: string;
  private memoryFallback: MemoryRoomAdapter;

  constructor(redisUrl: string) {
    this.redisUrl = redisUrl;
    this.memoryFallback = new MemoryRoomAdapter();
  }

  private execute(commandArgs: string[]): Promise<string | null> {
    return new Promise((resolve, reject) => {
      try {
        const parsed = new URL(this.redisUrl);
        const isTls = parsed.protocol === "rediss:";
        const port = parseInt(parsed.port, 10) || 6379;
        const host = parsed.hostname || "127.0.0.1";
        const password = parsed.password;

        const socket = isTls
          ? tls.connect({ host, port, rejectUnauthorized: false })
          : net.createConnection({ host, port });

        socket.setTimeout(3000);

        let buffer = "";
        socket.on("data", (chunk) => {
          buffer += chunk.toString("utf-8");
          if (buffer.endsWith("\r\n")) {
            socket.end();
          }
        });

        socket.on("end", () => {
          if (buffer.startsWith("$-1")) {
            resolve(null);
          } else if (buffer.startsWith("$")) {
            const lines = buffer.split("\r\n");
            resolve(lines[1] ?? null);
          } else if (buffer.startsWith("+")) {
            resolve(buffer.slice(1).trim());
          } else {
            resolve(buffer.trim());
          }
        });

        socket.on("error", (err) => {
          socket.destroy();
          reject(err);
        });

        socket.on("timeout", () => {
          socket.destroy();
          reject(new Error("Redis socket timeout"));
        });

        socket.on("connect", () => {
          const send = (args: string[]) => {
            const resp = `*${args.length}\r\n` + args.map((a) => `$${Buffer.byteLength(a)}\r\n${a}\r\n`).join("");
            socket.write(resp);
          };

          if (password) {
            send(["AUTH", password]);
          }
          send(commandArgs);
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  async get(pin: string): Promise<GameRoom | undefined> {
    try {
      const raw = await this.execute(["GET", `dethiso:room:${pin}`]);
      if (!raw) return this.memoryFallback.get(pin);
      return JSON.parse(raw);
    } catch {
      return this.memoryFallback.get(pin);
    }
  }

  async save(room: GameRoom): Promise<void> {
    await this.memoryFallback.save(room);
    try {
      await this.execute(["SET", `dethiso:room:${room.pin}`, JSON.stringify(room), "EX", String(ROOM_TTL_SEC)]);
    } catch {
      // fallback saved in memory
    }
  }

  async delete(pin: string): Promise<void> {
    await this.memoryFallback.delete(pin);
    try {
      await this.execute(["DEL", `dethiso:room:${pin}`]);
    } catch {
      // ignore
    }
  }

  async publish(pin: string, view: RoomView): Promise<void> {
    await this.memoryFallback.publish(pin, view);
    try {
      await this.execute(["PUBLISH", `dethiso:channel:${pin}`, JSON.stringify(view)]);
    } catch {
      // ignore
    }
  }

  subscribe(pin: string, cb: (view: RoomView) => void): () => void {
    return this.memoryFallback.subscribe(pin, cb);
  }
}

// -------------------------------------------------------------
// 4. SUPABASE ADAPTER (Dedicated `public.game_rooms` table)
// -------------------------------------------------------------
export class SupabaseRoomAdapter implements GameRoomAdapter {
  readonly name = "supabase";
  private memoryFallback: MemoryRoomAdapter;

  constructor() {
    this.memoryFallback = new MemoryRoomAdapter();
  }

  private extractRoomFromRow(data: Record<string, unknown> | null): GameRoom | undefined {
    if (!data) return undefined;
    // Prefer dedicated room_data JSONB column
    if (data.room_data && typeof data.room_data === "object" && "pin" in data.room_data) {
      const r = data.room_data as GameRoom;
      if (r.createdAt && Date.now() - r.createdAt > ROOM_TTL_MS) return undefined;
      r.players = r.players || {};
      return r;
    }
    // Fallback when stored inside questions[0] of game_rooms
    if (Array.isArray(data.questions) && data.questions.length > 0) {
      const first = data.questions[0];
      if (first && typeof first === "object" && "pin" in first && "questions" in first) {
        const r = first as GameRoom;
        if (r.createdAt && Date.now() - r.createdAt > ROOM_TTL_MS) return undefined;
        r.players = r.players || {};
        return r;
      }
    }
    return undefined;
  }

  async get(pin: string): Promise<GameRoom | undefined> {
    const supabase = getSupabase();
    if (!supabase) return this.memoryFallback.get(pin);
    try {
      const { data, error } = await supabase
        .from("game_rooms")
        .select("*")
        .eq("pin", pin)
        .maybeSingle();
      if (!error && data) {
        const remote = this.extractRoomFromRow(data as Record<string, unknown>);
        if (remote) {
          const local = await this.memoryFallback.get(pin);
          const merged = mergeRooms(local, remote);
          await this.memoryFallback.save(merged);
          return merged;
        }
      }
    } catch {
      // fall back to local memory on network glitch
    }
    return this.memoryFallback.get(pin);
  }

  async save(room: GameRoom): Promise<void> {
    const localCur = await this.memoryFallback.get(room.pin);
    let merged = mergeRooms(localCur, room);
    await this.memoryFallback.save(merged);

    const supabase = getSupabase();
    if (!supabase) return;

    try {
      const { data } = await supabase
        .from("game_rooms")
        .select("*")
        .eq("pin", room.pin)
        .maybeSingle();
      const remoteCur = this.extractRoomFromRow((data as Record<string, unknown>) || null);
      if (remoteCur) {
        merged = mergeRooms(remoteCur, merged);
        await this.memoryFallback.save(merged);
      }

      const nowIso = new Date().toISOString();
      const createdIso = new Date(merged.createdAt || Date.now()).toISOString();
      const fullRecord = {
        pin: merged.pin,
        mode: merged.mode,
        exam_id: merged.examId.startsWith("preset-") ? null : merged.examId,
        state: merged.state,
        current_question_index: merged.currentQuestionIndex,
        room_data: merged,
        questions: [merged],
        players: merged.players,
        created_at: createdIso,
        updated_at: nowIso,
      };
      const res1 = await supabase.from("game_rooms").upsert(fullRecord);
      if (res1.error) {
        // Fallback if `room_data` column has not been migrated yet on `game_rooms`
        await supabase.from("game_rooms").upsert({
          pin: merged.pin,
          mode: merged.mode,
          state: merged.state,
          current_question_index: merged.currentQuestionIndex,
          questions: [merged],
          players: merged.players,
          created_at: createdIso,
          updated_at: nowIso,
        });
      }

      if (merged.state === "lobby" && Object.keys(merged.players).length === 0) {
        const cutoff = new Date(Date.now() - ROOM_TTL_MS).toISOString();
        void supabase.from("game_rooms").delete().lt("created_at", cutoff);
      }
    } catch {
      // memory fallback already saved
    }
  }

  async delete(pin: string): Promise<void> {
    await this.memoryFallback.delete(pin);
    const supabase = getSupabase();
    if (!supabase) return;
    try {
      await supabase.from("game_rooms").delete().eq("pin", pin);
    } catch {
      // ignore
    }
  }

  async publish(pin: string, view: RoomView): Promise<void> {
    await this.memoryFallback.publish(pin, view);
  }

  subscribe(pin: string, cb: (view: RoomView) => void): () => void {
    return this.memoryFallback.subscribe(pin, cb);
  }
}

// -------------------------------------------------------------
// 5. FACTORY: AUTO-SELECT ADAPTER BASED ON ENVIRONMENT
// -------------------------------------------------------------
declare global {
  var __gameRoomAdapter: GameRoomAdapter | undefined;
}

export function getGameRoomAdapter(): GameRoomAdapter {
  if (globalThis.__gameRoomAdapter) return globalThis.__gameRoomAdapter;

  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (upstashUrl && upstashToken) {
    return (globalThis.__gameRoomAdapter = new UpstashRoomAdapter(upstashUrl, upstashToken));
  }

  const redisUrl = process.env.REDIS_URL;
  if (redisUrl) {
    return (globalThis.__gameRoomAdapter = new TcpRedisAdapter(redisUrl));
  }

  if (getSupabase()) {
    return (globalThis.__gameRoomAdapter = new SupabaseRoomAdapter());
  }

  return (globalThis.__gameRoomAdapter = new MemoryRoomAdapter());
}
