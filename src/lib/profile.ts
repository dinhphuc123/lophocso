import fs from "node:fs";
import path from "node:path";
import { getAuthSecret, safeEqual } from "./auth";
import { getSupabase } from "./supabase";

const DATA_DIR = process.env.VERCEL ? path.join("/tmp", "data") : path.join(process.cwd(), "data");
const PROFILE_FILE = path.join(DATA_DIR, "profile.json");
const PBKDF2_ITERATIONS = 100_000;

export interface TeacherProfile {
  id: string;
  name: string;
  school: string;
  subject: string;
  email: string;
  passwordHash?: string;
  geminiKeyCipher?: string;
  updatedAt: string;
}

function loadDiskProfile(): TeacherProfile | null {
  try {
    if (fs.existsSync(PROFILE_FILE)) {
      return JSON.parse(fs.readFileSync(PROFILE_FILE, "utf-8")) as TeacherProfile;
    }
  } catch {
    // ignore
  }
  return null;
}

function saveDiskProfile(p: TeacherProfile): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(PROFILE_FILE, JSON.stringify(p, null, 2), "utf-8");
  } catch {
    // ignore
  }
}

let cachedProfile: TeacherProfile = loadDiskProfile() || {
  id: "default_teacher",
  name: "Thầy/Cô Giáo",
  school: "Trường THPT",
  subject: "Toán học",
  email: "giaovien@lophocso.edu.vn",
  updatedAt: new Date().toISOString(),
};

const enc = new TextEncoder();
const dec = new TextDecoder();

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

/**
 * Hashes a password with PBKDF2-HMAC-SHA256 (100,000 iterations + 16-byte random salt).
 * Output format: `pbkdf2$100000$<saltHex>$<hashHex>`
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
    },
    keyMaterial,
    256
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toHex(salt)}$${toHex(new Uint8Array(bits))}`;
}

async function verifyLegacySha256(password: string, legacyHex: string): Promise<boolean> {
  const salt = process.env.AUTH_SECRET || "kts_salt_2025";
  const hashBuf = await crypto.subtle.digest("SHA-256", enc.encode(`${salt}:${password}`));
  return safeEqual(toHex(new Uint8Array(hashBuf)), legacyHex);
}

export async function verifyPasswordHash(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return false;
  if (storedHash.startsWith("pbkdf2$")) {
    const parts = storedHash.split("$");
    if (parts.length !== 4) return false;
    const iterations = parseInt(parts[1], 10);
    const salt = fromHex(parts[2]);
    const expectedHex = parts[3];
    if (!Number.isFinite(iterations) || iterations < 1000 || salt.length === 0) return false;

    const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt: salt as BufferSource,
        iterations,
      },
      keyMaterial,
      256
    );
    return safeEqual(toHex(new Uint8Array(bits)), expectedHex);
  }
  // Legacy single-round SHA-256 compatibility
  return verifyLegacySha256(password, storedHash);
}

async function deriveAesKey(): Promise<CryptoKey> {
  const rawHash = await crypto.subtle.digest("SHA-256", enc.encode(`aes-gcm:${getAuthSecret()}`));
  return crypto.subtle.importKey("raw", rawHash, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/** Encrypts a sensitive API key at rest using AES-256-GCM (`aesgcm$<ivHex>$<cipherHex>`). */
export async function encryptSecret(plainText: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey();
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    enc.encode(plainText)
  );
  return `aesgcm$${toHex(iv)}$${toHex(new Uint8Array(encrypted))}`;
}

export async function decryptSecret(cipherText?: string): Promise<string | undefined> {
  if (!cipherText || !cipherText.startsWith("aesgcm$")) return undefined;
  const parts = cipherText.split("$");
  if (parts.length !== 3) return undefined;
  try {
    const iv = fromHex(parts[1]);
    const data = fromHex(parts[2]);
    const key = await deriveAesKey();
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      data as BufferSource
    );
    return dec.decode(decrypted);
  } catch {
    return undefined;
  }
}

export function maskApiKey(key?: string): string | null {
  if (!key || !key.trim()) return null;
  const clean = key.trim();
  if (clean.length <= 8) return "••••••••";
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

export async function getEffectiveGeminiApiKey(): Promise<string | undefined> {
  const profile = await getTeacherProfile();
  const fromProfile = await decryptSecret(profile.geminiKeyCipher);
  if (fromProfile && fromProfile.trim()) return fromProfile.trim();
  const fromEnv = (process.env.GEMINI_API_KEY || "").trim();
  return fromEnv || undefined;
}

export async function getTeacherProfile(): Promise<TeacherProfile> {
  const supabase = getSupabase();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("teacher_profile")
        .select("*")
        .eq("id", "default_teacher")
        .maybeSingle();

      if (!error && data) {
        cachedProfile = {
          id: data.id || "default_teacher",
          name: data.name || cachedProfile.name,
          school: data.school || cachedProfile.school,
          subject: data.subject || cachedProfile.subject,
          email: data.email || cachedProfile.email,
          passwordHash: data.password_hash || undefined,
          geminiKeyCipher: data.gemini_key_cipher || cachedProfile.geminiKeyCipher,
          updatedAt: data.updated_at || new Date().toISOString(),
        };
      }
    } catch (err) {
      console.warn("Supabase getTeacherProfile fallback to memory:", err);
    }
  }
  return cachedProfile;
}

export async function updateTeacherProfile(updates: Partial<TeacherProfile>): Promise<TeacherProfile> {
  cachedProfile = {
    ...cachedProfile,
    ...updates,
    updatedAt: new Date().toISOString(),
  };

  saveDiskProfile(cachedProfile);

  const supabase = getSupabase();
  if (supabase) {
    try {
      const fullPayload = {
        id: "default_teacher",
        name: cachedProfile.name,
        school: cachedProfile.school,
        subject: cachedProfile.subject,
        email: cachedProfile.email,
        password_hash: cachedProfile.passwordHash || null,
        gemini_key_cipher: cachedProfile.geminiKeyCipher || null,
        updated_at: cachedProfile.updatedAt,
      };
      const res = await supabase.from("teacher_profile").upsert(fullPayload);
      if (res.error) {
        await supabase.from("teacher_profile").upsert({
          id: "default_teacher",
          name: cachedProfile.name,
          school: cachedProfile.school,
          subject: cachedProfile.subject,
          email: cachedProfile.email,
          password_hash: cachedProfile.passwordHash || null,
          updated_at: cachedProfile.updatedAt,
        });
      }
    } catch (err) {
      console.warn("Supabase updateTeacherProfile error:", err);
    }
  }

  return cachedProfile;
}

export async function hasCustomPassword(): Promise<boolean> {
  const profile = await getTeacherProfile();
  return Boolean(profile.passwordHash || (process.env.TEACHER_PASSWORD && process.env.TEACHER_PASSWORD.trim()));
}

export async function verifyTeacherPassword(input: string): Promise<boolean> {
  const clean = (input || "").trim();
  if (!clean) return false;
  const normalized = clean.toLowerCase();

  const profile = await getTeacherProfile();

  // 1. Custom hashed password set in Settings takes highest priority and locks default password
  if (profile.passwordHash) {
    if (await verifyPasswordHash(clean, profile.passwordHash)) return true;
    const envPw = (process.env.TEACHER_PASSWORD || "").trim();
    return Boolean(envPw && envPw !== "giaovien" && safeEqual(clean, envPw));
  }

  // 2. Explicit environment variable TEACHER_PASSWORD
  const envPw = (process.env.TEACHER_PASSWORD || "").trim();
  if (envPw) {
    return safeEqual(clean, envPw);
  }

  // 3. Block insecure default password in production unless ALLOW_DEFAULT_PASSWORD=true
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEFAULT_PASSWORD !== "true") {
    return false;
  }

  return normalized === "giaovien" || normalized === "giáo viên";
}
