import { GameLeaderboardEntry, ParticipationLog } from "./types";
import { getSupabase, saveClass } from "./supabase";
import { loadMergedClasses } from "@/app/api/classes/route";
import { verifyClassStudentPin } from "./roster";

declare global {
  var __lhsGameLeaderboardsMap: Map<string, GameLeaderboardEntry> | undefined;
}

function getLeaderboardMap(): Map<string, GameLeaderboardEntry> {
  if (!globalThis.__lhsGameLeaderboardsMap) {
    globalThis.__lhsGameLeaderboardsMap = new Map<string, GameLeaderboardEntry>();
  }
  return globalThis.__lhsGameLeaderboardsMap;
}

export function buildLeaderboardEntryId(
  targetId: string,
  className: string,
  studentStt: number,
  studentName: string
): string {
  const cls = className.trim().toLowerCase() || "free";
  const who = studentStt > 0 ? `stt_${studentStt}` : studentName.trim().toLowerCase().replace(/\s+/g, "_");
  return `lb:${targetId}:${cls}:${who}`;
}

export interface SubmitSoloScoreInput {
  targetId: string;
  targetType: "exam" | "arcade";
  targetTitle?: string;
  mode: string;
  className: string;
  studentStt: number;
  studentPin?: string;
  studentName: string;
  avatar: string;
  score: number;
  accuracyPercent: number;
  timeMs: number;
}

/**
 * Records a Solo 24/7 Exam Game or Math Arcade score:
 * - Verifies `(className, studentStt, studentPin)` when the class exists in the system so students cannot spoof records.
 * - Updates `bestScore`, `bestAccuracy`, `bestTimeMs`, and increments `attemptsCount`.
 * - Awards `+1 ĐGTX Star` (`game_reward`) AT MOST ONCE per `(targetId, student)` on first `>= 80%` accuracy!
 */
export async function recordLeaderboardAttempt(input: SubmitSoloScoreInput): Promise<{
  entry: GameLeaderboardEntry;
  starJustAwarded: boolean;
}> {
  const classes = await loadMergedClasses();
  const matchedClass = classes.find(
    (c) => c.name.toLowerCase() === input.className.trim().toLowerCase()
  );

  let verifiedName = input.studentName.trim() || "Học sinh";
  const verifiedStt = Math.max(0, Math.floor(input.studentStt || 0));

  if (matchedClass && (matchedClass.roster?.length || 0) > 0 && verifiedStt > 0) {
    const ok = verifyClassStudentPin(matchedClass, verifiedStt, input.studentPin || "");
    if (!ok) {
      throw new Error("Mã PIN 4 chữ số không đúng với danh sách lớp!");
    }
    verifiedName = ok.name;
  }

  const id = buildLeaderboardEntryId(input.targetId, input.className, verifiedStt, verifiedName);
  const map = getLeaderboardMap();
  const supabase = getSupabase();

  let existing = map.get(id);
  if (!existing && supabase) {
    try {
      const { data } = await supabase
        .from("game_leaderboards")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (data) {
        existing = {
          id: String(data.id),
          targetId: String(data.target_id),
          targetType: (data.target_type as "exam" | "arcade") || "exam",
          mode: String(data.mode || "race"),
          className: String(data.class_name || ""),
          studentStt: Number(data.student_stt) || 0,
          studentName: String(data.student_name || ""),
          avatar: String(data.avatar || "fox"),
          bestScore: Number(data.best_score) || 0,
          bestAccuracy: Number(data.best_accuracy) || 0,
          bestTimeMs: Number(data.best_time_ms) || 0,
          attemptsCount: Number(data.attempts_count) || 0,
          starRewarded: Boolean(data.star_rewarded),
          updatedAt: String(data.updated_at || new Date().toISOString()),
        };
      }
    } catch {}
  }

  const cleanScore = Math.max(0, Math.round(input.score));
  const cleanAcc = Math.max(0, Math.min(100, Number(input.accuracyPercent.toFixed(1))));
  const cleanTime = Math.max(500, Math.round(input.timeMs));

  const qualifiesForStar = cleanAcc >= 80 && Boolean(matchedClass);
  const starJustAwarded = qualifiesForStar && !(existing?.starRewarded);

  const isBetterScore =
    !existing ||
    cleanScore > existing.bestScore ||
    (cleanScore === existing.bestScore && cleanTime < existing.bestTimeMs);

  const nextEntry: GameLeaderboardEntry = {
    id,
    targetId: input.targetId,
    targetType: input.targetType,
    mode: input.mode || "race",
    className: matchedClass?.name || input.className.trim() || "Tự do",
    studentStt: verifiedStt,
    studentName: verifiedName,
    avatar: input.avatar || "fox",
    bestScore: isBetterScore ? cleanScore : existing!.bestScore,
    bestAccuracy: existing ? Math.max(existing.bestAccuracy, cleanAcc) : cleanAcc,
    bestTimeMs: isBetterScore ? cleanTime : existing!.bestTimeMs,
    attemptsCount: (existing?.attemptsCount || 0) + 1,
    starRewarded: Boolean(existing?.starRewarded || starJustAwarded),
    updatedAt: new Date().toISOString(),
  };

  map.set(id, nextEntry);

  if (supabase) {
    try {
      await supabase.from("game_leaderboards").upsert({
        id: nextEntry.id,
        target_id: nextEntry.targetId,
        target_type: nextEntry.targetType,
        mode: nextEntry.mode,
        class_name: nextEntry.className,
        student_stt: nextEntry.studentStt,
        student_name: nextEntry.studentName,
        avatar: nextEntry.avatar,
        best_score: nextEntry.bestScore,
        best_accuracy: nextEntry.bestAccuracy,
        best_time_ms: nextEntry.bestTimeMs,
        attempts_count: nextEntry.attemptsCount,
        star_rewarded: nextEntry.starRewarded,
        updated_at: nextEntry.updatedAt,
      });
    } catch {}
  }

  // Award +1 ĐGTX Star on first >= 80% accuracy
  if (starJustAwarded && matchedClass) {
    const newLog: ParticipationLog = {
      id: `plog-solo-${Date.now().toString(36)}-${verifiedStt}`,
      classId: matchedClass.id,
      studentStt: verifiedStt || undefined,
      studentName: verifiedName,
      category: "game_reward",
      stars: 1,
      note: `Tự luyện 24/7 đạt ${cleanAcc}%: "${input.targetTitle || input.targetId}"`,
      createdAt: nextEntry.updatedAt,
    };
    const updatedClass = {
      ...matchedClass,
      participationLogs: [newLog, ...(matchedClass.participationLogs || [])],
    };
    saveClass(updatedClass);
    if (supabase) {
      try {
        await supabase
          .from("classes")
          .update({ participation_logs: updatedClass.participationLogs })
          .eq("id", updatedClass.id);
      } catch {}
    }
  }

  return { entry: nextEntry, starJustAwarded };
}

export async function listLeaderboardEntries(
  targetId: string,
  className?: string
): Promise<GameLeaderboardEntry[]> {
  const map = getLeaderboardMap();
  const supabase = getSupabase();

  if (supabase) {
    try {
      const { data } = await supabase
        .from("game_leaderboards")
        .select("*")
        .eq("target_id", targetId)
        .order("best_score", { ascending: false })
        .limit(50);
      if (Array.isArray(data)) {
        for (const r of data as Array<Record<string, unknown>>) {
          const item: GameLeaderboardEntry = {
            id: String(r.id),
            targetId: String(r.target_id),
            targetType: (r.target_type as "exam" | "arcade") || "exam",
            mode: String(r.mode || "race"),
            className: String(r.class_name || ""),
            studentStt: Number(r.student_stt) || 0,
            studentName: String(r.student_name || ""),
            avatar: String(r.avatar || "fox"),
            bestScore: Number(r.best_score) || 0,
            bestAccuracy: Number(r.best_accuracy) || 0,
            bestTimeMs: Number(r.best_time_ms) || 0,
            attemptsCount: Number(r.attempts_count) || 1,
            starRewarded: Boolean(r.star_rewarded),
            updatedAt: String(r.updated_at || new Date().toISOString()),
          };
          map.set(item.id, item);
        }
      }
    } catch {}
  }

  let items = Array.from(map.values()).filter((x) => x.targetId === targetId);
  if (className && className !== "ALL") {
    items = items.filter((x) => x.className.toLowerCase() === className.toLowerCase());
  }

  return items.sort((a, b) =>
    b.bestScore !== a.bestScore ? b.bestScore - a.bestScore : a.bestTimeMs - b.bestTimeMs
  );
}

export function clearLeaderboardsForTests(): void {
  getLeaderboardMap().clear();
}
