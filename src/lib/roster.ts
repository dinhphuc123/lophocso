import { ClassRoom, ClassStudent } from "./types";
import { safeEqual } from "./auth";

export const MAX_CLASS_ROSTER = 60;
export const STUDENT_SESSION_STORAGE_KEY = "lhs_student_session_v1";

export interface PublicClassRoster {
  id: string;
  name: string;
  grade?: string;
  students: Array<{ stt: number; name: string; sbd: string }>;
}

export interface StudentDeviceSession {
  classId?: string;
  className: string;
  stt: number;
  name: string;
  pin: string;
  avatar: string;
  savedAt: string;
}

export function normalizeRosterName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Generates a random 4-digit PIN (1000..9999), avoiding trivial repeats like 0000 or 1111. */
export function generatePin4(): string {
  const arr = new Uint32Array(1);
  for (let attempt = 0; attempt < 10; attempt++) {
    crypto.getRandomValues(arr);
    const num = 1000 + (arr[0] % 9000);
    const str = String(num);
    if (!/^(\d)\1{3}$/.test(str)) return str;
  }
  return "2026";
}

export function formatSttSbd(stt: number): string {
  return String(Math.max(1, Math.floor(stt))).padStart(2, "0");
}

/**
 * Synchronizes `students: string[]` with `existingRoster?: ClassStudent[]`:
 * - Assigns sequential STT 1..N in list order.
 * - Preserves existing 4-digit PINs for students already in the class (matched by normalized name).
 * - Generates fresh 4-digit PINs only for newly added students.
 */
export function syncClassRoster(
  studentNames: string[],
  existingRoster?: ClassStudent[]
): ClassStudent[] {
  const cleanNames = studentNames
    .map((s) => String(s ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, MAX_CLASS_ROSTER);

  // Pool of existing entries grouped by normalized name (handles duplicate names gracefully in order)
  const poolByName = new Map<string, ClassStudent[]>();
  if (Array.isArray(existingRoster)) {
    for (const item of existingRoster) {
      if (!item || typeof item.name !== "string") continue;
      const key = normalizeRosterName(item.name);
      const bucket = poolByName.get(key) || [];
      bucket.push(item);
      poolByName.set(key, bucket);
    }
  }

  return cleanNames.map((name, idx) => {
    const stt = idx + 1;
    const key = normalizeRosterName(name);
    const bucket = poolByName.get(key);
    const matched = bucket && bucket.length > 0 ? bucket.shift() : undefined;
    const validPin = matched?.pin && /^\d{4}$/.test(matched.pin) ? matched.pin : generatePin4();

    return {
      stt,
      name,
      pin: validPin,
      sbd: formatSttSbd(stt),
    };
  });
}

/** Ensures a ClassRoom has both `students` and `roster` populated and consistent. */
export function ensureClassRoster(cls: ClassRoom): ClassRoom {
  const namesFromRoster = Array.isArray(cls.roster) ? cls.roster.map((r) => r.name).filter(Boolean) : [];
  const effectiveNames =
    Array.isArray(cls.students) && cls.students.length > 0 ? cls.students : namesFromRoster;
  const syncedRoster = syncClassRoster(effectiveNames, cls.roster);
  return {
    ...cls,
    students: syncedRoster.map((r) => r.name),
    roster: syncedRoster,
  };
}

export function regenerateAllClassPins(cls: ClassRoom): ClassRoom {
  const synced = ensureClassRoster(cls);
  const nextRoster = (synced.roster || []).map((r) => ({
    ...r,
    pin: generatePin4(),
  }));
  return { ...synced, roster: nextRoster };
}

export function regenerateStudentPin(cls: ClassRoom, stt: number): ClassRoom {
  const synced = ensureClassRoster(cls);
  const nextRoster = (synced.roster || []).map((r) =>
    r.stt === stt ? { ...r, pin: generatePin4() } : r
  );
  return { ...synced, roster: nextRoster };
}

/** Verifies `(stt, pin)` against a class's roster in constant time. */
export function verifyClassStudentPin(
  cls: ClassRoom,
  stt: number,
  inputPin: string
): ClassStudent | null {
  const cleanPin = String(inputPin ?? "").trim();
  if (!/^\d{4}$/.test(cleanPin)) return null;
  const synced = ensureClassRoster(cls);
  const student = synced.roster?.find((r) => r.stt === stt);
  if (!student) return null;
  return safeEqual(student.pin, cleanPin) ? student : null;
}

/** Strips sensitive `pin` values before sending class roster to student browsers. */
export function toPublicClassRoster(cls: ClassRoom): PublicClassRoster {
  const synced = ensureClassRoster(cls);
  return {
    id: synced.id,
    name: synced.name,
    grade: synced.grade,
    students: (synced.roster || []).map((r) => ({
      stt: r.stt,
      name: r.name,
      sbd: r.sbd || formatSttSbd(r.stt),
    })),
  };
}

export function loadStudentSession(): StudentDeviceSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STUDENT_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StudentDeviceSession;
    if (
      parsed &&
      typeof parsed.className === "string" &&
      typeof parsed.stt === "number" &&
      typeof parsed.name === "string" &&
      typeof parsed.pin === "string"
    ) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveStudentSession(session: StudentDeviceSession): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STUDENT_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore quota errors
  }
}

export function clearStudentSession(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(STUDENT_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}
