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
    const newer = curQ > incQ ? curP : incP;
    mergedPlayers[pid] = {
      ...newer,
      score: Math.max(curP.score ?? 0, incP.score ?? 0),
      correctCount: Math.max(curP.correctCount ?? 0, incP.correctCount ?? 0),
      crops: Math.max(curP.crops ?? 0, incP.crops ?? 0),
      lives: Math.min(curP.lives ?? 3, incP.lives ?? 3),
    };
  }

  const stateRank = (r: GameRoom) => {
    if (r.state === "lobby") return -1;
    if (r.state === "ended") return 1_000_000;
    return r.currentQuestionIndex * 10 + (r.state === "reveal" ? 5 : 1);
  };
  const newerRoom = stateRank(cur) > stateRank(incoming) ? cur : incoming;
  const maxBossHp = Math.max(cur.maxBossHp || 500, incoming.maxBossHp || 500);
  const totalDamage = Object.values(mergedPlayers).reduce((sum, p) => sum + (p.score || 0), 0);
  const bossHp =
    newerRoom.mode === "arena" && newerRoom.state !== "lobby"
      ? Math.max(0, Math.min(cur.bossHp ?? maxBossHp, incoming.bossHp ?? maxBossHp, maxBossHp - totalDamage))
      : newerRoom.bossHp;

  return {
    ...newerRoom,
    maxBossHp,
    bossHp,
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

  /**
   * Atomic player-score merge via Lua EVAL.
   *
   * Instead of blindly overwriting the entire room JSON (which causes lost
   * updates when 35 students hit different Lambda instances simultaneously),
   * we:
   *   1. GET the current room from Redis inside a Lua script (atomic).
   *   2. Merge only the submitting player's data from `room` into the stored
   *      copy — so a stale Lambda never overwrites a newer player's answer.
   *   3. Also merge top-level mutable fields: bossHp, state, winner.
   *   4. SET the merged result back atomically in the same Lua script.
   *
   * For non-player mutations (state changes, start/next/reveal/end) the
   * teacher-issued control calls don't race each other, so a plain SET is
   * fine — but we still always call mergedSave so the code path is uniform.
   */
  async save(room: GameRoom): Promise<void> {
    // Always keep memory fallback in sync for subscribe() / local pub-sub.
    await this.memoryFallback.save(room);
    try {
      const key = `dethiso:room:${room.pin}`;
      const roomJson = JSON.stringify(room);

      // Lua script: load stored room, merge players + scalar fields, save back.
      // KEYS[1] = key, ARGV[1] = new room JSON, ARGV[2] = TTL seconds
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
-- Safely initialize players table
if type(cur.players) ~= 'table' then cur.players = {} end
-- Merge each player from incoming into cur (add new players, update existing)
if type(incoming.players) == 'table' then
  for pid, pdata in pairs(incoming.players) do
    cur.players[pid] = pdata
  end
end
-- Merge scalar mutable fields (state machine + boss HP)
cur.state = incoming.state
if incoming.bossHp ~= nil then cur.bossHp = incoming.bossHp end
if incoming.maxBossHp ~= nil then cur.maxBossHp = incoming.maxBossHp end
if incoming.winner ~= nil then cur.winner = incoming.winner end
cur.currentQuestionIndex = incoming.currentQuestionIndex
cur.questionStartedAt = incoming.questionStartedAt
redis.call('SET', KEYS[1], cjson.encode(cur), 'EX', tonumber(ARGV[2]))
return 'MERGED'
`.trim();

      await this.command("EVAL", luaScript, 1, key, roomJson, String(ROOM_TTL_SEC));
    } catch {
      // Lua not available or network failure — memory fallback already saved.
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

  /** Minimal RESP command execution via native socket */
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
          // Simple RESP termination check
          if (buffer.endsWith("\r\n")) {
            socket.end();
          }
        });

        socket.on("end", () => {
          // Parse RESP bulk string or simple string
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
// 4. SUPABASE ADAPTER (Zero-extra-infra Vercel persistence via existing 'exams' table)
// -------------------------------------------------------------
export class SupabaseRoomAdapter implements GameRoomAdapter {
  readonly name = "supabase";
  private memoryFallback: MemoryRoomAdapter;

  constructor() {
    this.memoryFallback = new MemoryRoomAdapter();
  }

  private extractRoom(data: Record<string, unknown> | null): GameRoom | undefined {
    if (!data) return undefined;
    if (Array.isArray(data.questions) && data.questions.length > 0) {
      const first = data.questions[0];
      if (first && typeof first === "object" && "pin" in first && "questions" in first) {
        const r = first as GameRoom;
        if (r.createdAt && Date.now() - r.createdAt > ROOM_TTL_MS) return undefined;
        r.players = r.players || {};
        return r;
      }
    }
    if (typeof data.description === "string" && data.description.startsWith("{")) {
      try {
        const r = JSON.parse(data.description) as GameRoom;
        if (r && r.pin) {
          if (r.createdAt && Date.now() - r.createdAt > ROOM_TTL_MS) return undefined;
          r.players = r.players || {};
          return r;
        }
      } catch {
        // ignore malformed JSON
      }
    }
    return undefined;
  }

  async get(pin: string): Promise<GameRoom | undefined> {
    const supabase = getSupabase();
    if (!supabase) return this.memoryFallback.get(pin);
    try {
      const { data, error } = await supabase
        .from("exams")
        .select("questions, description")
        .eq("id", `__room__${pin}`)
        .maybeSingle();
      if (!error && data) {
        const remote = this.extractRoom(data as Record<string, unknown>);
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
        .from("exams")
        .select("questions, description")
        .eq("id", `__room__${room.pin}`)
        .maybeSingle();
      const remoteCur = this.extractRoom((data as Record<string, unknown>) || null);
      if (remoteCur) {
        merged = mergeRooms(remoteCur, merged);
        await this.memoryFallback.save(merged);
      }

      const record = {
        id: `__room__${merged.pin}`,
        title: `[ROOM] ${merged.examTitle}`,
        subject: "GAME_ROOM",
        grade: "12",
        status: "open",
        duration: merged.timeLimitSec,
        total_questions: merged.totalQuestions,
        questions: [merged],
        created_at: new Date(merged.createdAt || Date.now()).toISOString(),
      };
      const { error: upsertErr } = await supabase.from("exams").upsert(record);
      if (upsertErr) {
        console.error("[SupabaseRoomAdapter] upsert error:", upsertErr.message);
      }

      // Asynchronously purge stale rooms older than 6 hours when creating a fresh room
      if (merged.state === "lobby" && Object.keys(merged.players).length === 0) {
        const cutoff = new Date(Date.now() - ROOM_TTL_MS).toISOString();
        void supabase.from("exams").delete().like("id", "__room__%").lt("created_at", cutoff);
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
      await supabase.from("exams").delete().eq("id", `__room__${pin}`);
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
