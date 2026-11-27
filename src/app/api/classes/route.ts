import { NextResponse } from "next/server";
import { teacherOnly } from "@/lib/auth";
import { getSupabase, deleteClass, getClasses, saveClass, getSubmissions, getExams } from "@/lib/supabase";
import { ensureClassRoster, regenerateAllClassPins, regenerateStudentPin } from "@/lib/roster";
import { ClassRoom, ClassStudent } from "@/lib/types";

const parseStudents = (v: unknown): string[] =>
  (Array.isArray(v) ? v : String(v ?? "").split(/\r?\n/))
    .map((s) => String(s).trim())
    .filter(Boolean)
    .slice(0, 200);

export async function loadMergedClasses(): Promise<ClassRoom[]> {
  const supabase = getSupabase();
  const localClasses = getClasses().map(ensureClassRoster);
  const localMap = new Map(localClasses.map((c) => [c.id, c]));
  const localByName = new Map(localClasses.map((c) => [c.name.toLowerCase(), c]));

  if (supabase) {
    try {
      const { data, error } = await supabase.from("classes").select("*").order("name");
      if (!error && Array.isArray(data)) {
        const remoteClasses: ClassRoom[] = data.map((row: Record<string, unknown>) => {
          const id = String(row.id);
          const name = String(row.name || "");
          const local = localMap.get(id) || localByName.get(name.toLowerCase());
          const supaStudents =
            Array.isArray(row.students) && row.students.length > 0 ? (row.students as string[]) : null;
          const supaRoster =
            Array.isArray(row.roster) && row.roster.length > 0 ? (row.roster as ClassStudent[]) : undefined;
          const supaGroups = Array.isArray(row.groups) ? (row.groups as ClassRoom["groups"]) : undefined;
          const supaLogs = Array.isArray(row.participation_logs)
            ? (row.participation_logs as ClassRoom["participationLogs"])
            : undefined;
          const supaConfig =
            row.participation_config && typeof row.participation_config === "object"
              ? (row.participation_config as ClassRoom["participationConfig"])
              : undefined;

          const hydrated = ensureClassRoster({
            id,
            name,
            grade: row.grade ? String(row.grade) : local?.grade,
            students: supaStudents || local?.students || [],
            roster: supaRoster || local?.roster,
            groups: supaGroups || local?.groups || [],
            participationLogs: supaLogs || local?.participationLogs || [],
            participationConfig: supaConfig || local?.participationConfig,
          });
          saveClass(hydrated);
          return hydrated;
        });

        const remoteIds = new Set(remoteClasses.map((c) => c.id));
        const extraLocal = localClasses.filter((c) => !remoteIds.has(c.id));
        return [...remoteClasses, ...extraLocal];
      }
    } catch (e) {
      console.warn("Supabase classes query error:", e);
    }
  }

  return localClasses;
}

export async function GET(req: Request) {
  const denied = await teacherOnly(req);
  if (denied) return denied;

  const url = new URL(req.url);
  const gradebook = url.searchParams.get("gradebook");
  const supabase = getSupabase();
  const mergedClasses = await loadMergedClasses();

  if (gradebook === "true") {
    let submissions: Array<{
      id: string;
      examId: string;
      studentStt?: number;
      studentName: string;
      studentClass?: string;
      tabSwitches?: number;
      score: number;
      submittedAt: string;
    }> = [];
    let exams: Array<{ id: string; title: string }> = [];

    if (supabase) {
      try {
        const [sRes, eRes] = await Promise.all([
          supabase
            .from("submissions")
            .select("id, exam_id, student_stt, student_name, class_name, tab_switches, score, submitted_at"),
          supabase.from("exams").select("id, title"),
        ]);

        if (sRes.data && Array.isArray(sRes.data)) {
          submissions = sRes.data.map((s: Record<string, unknown>) => ({
            id: String(s.id),
            examId: String(s.exam_id),
            studentStt: typeof s.student_stt === "number" ? s.student_stt : undefined,
            studentName: String(s.student_name),
            studentClass: s.class_name ? String(s.class_name) : undefined,
            tabSwitches: typeof s.tab_switches === "number" ? s.tab_switches : 0,
            score: Number(s.score) || 0,
            submittedAt: String(s.submitted_at || new Date().toISOString()),
          }));
        } else if (sRes.error) {
          // Fallback if student_stt / tab_switches columns are not yet migrated
          const sFallback = await supabase
            .from("submissions")
            .select("id, exam_id, student_name, class_name, score, submitted_at");
          if (Array.isArray(sFallback.data)) {
            submissions = sFallback.data.map((s: Record<string, unknown>) => ({
              id: String(s.id),
              examId: String(s.exam_id),
              studentName: String(s.student_name),
              studentClass: s.class_name ? String(s.class_name) : undefined,
              score: Number(s.score) || 0,
              submittedAt: String(s.submitted_at || new Date().toISOString()),
            }));
          }
        }

        if (eRes.data && Array.isArray(eRes.data)) {
          exams = eRes.data
            .filter((e: Record<string, unknown>) => !String(e.id || "").startsWith("__room__"))
            .map((e: Record<string, unknown>) => ({
              id: String(e.id),
              title: String(e.title),
            }));
        }
      } catch (err) {
        console.warn("Supabase gradebook query error:", err);
      }
    }

    if (submissions.length === 0) {
      submissions = getSubmissions().map((s) => ({
        id: s.id,
        examId: s.examId,
        studentStt: s.studentStt,
        studentName: s.studentName,
        studentClass: s.studentClass,
        tabSwitches: s.tabSwitches,
        score: s.score,
        submittedAt: s.submittedAt,
      }));
    }
    if (exams.length === 0) {
      exams = getExams().map((e) => ({ id: e.id, title: e.title }));
    }

    return NextResponse.json({ success: true, classes: mergedClasses, submissions, exams });
  }

  return NextResponse.json({ success: true, classes: mergedClasses });
}

export async function POST(req: Request) {
  const denied = await teacherOnly(req);
  if (denied) return denied;

  const body = await req.json().catch(() => ({}));
  const allExisting = await loadMergedClasses();

  // Optional PIN management actions
  if (body.action === "regenerate_all_pins" || body.action === "regenerate_student_pin") {
    const target = allExisting.find((c) => c.id === body.id);
    if (!target) {
      return NextResponse.json({ success: false, error: "Không tìm thấy lớp học" }, { status: 404 });
    }
    const updated =
      body.action === "regenerate_all_pins"
        ? regenerateAllClassPins(target)
        : regenerateStudentPin(target, Number(body.stt));
    saveClass(updated);
    const supabase = getSupabase();
    if (supabase) {
      try {
        await supabase.from("classes").upsert({
          id: updated.id,
          name: updated.name,
          grade: updated.grade || "12",
          students: updated.students,
          roster: updated.roster,
          groups: updated.groups || [],
          participation_logs: updated.participationLogs || [],
          participation_config: updated.participationConfig || null,
          student_count: updated.students.length,
        });
      } catch {}
    }
    return NextResponse.json({ success: true, class: updated });
  }

  const name = typeof body.name === "string" ? body.name.trim().slice(0, 40) : "";
  if (!name) return NextResponse.json({ success: false, error: "Tên lớp không được để trống" }, { status: 400 });

  const id = typeof body.id === "string" && body.id ? body.id : `lop-${Date.now().toString(36)}`;
  const existingLocal = allExisting.find(
    (c) => c.id === id || c.name.toLowerCase() === name.toLowerCase()
  );
  const grade = typeof body.grade === "string" ? body.grade : existingLocal?.grade || "12";
  const students = body.students !== undefined ? parseStudents(body.students) : existingLocal?.students || [];
  const incomingRoster = Array.isArray(body.roster) ? (body.roster as ClassStudent[]) : existingLocal?.roster;
  const groups = Array.isArray(body.groups) ? body.groups : existingLocal?.groups || [];
  const participationLogs = Array.isArray(body.participationLogs)
    ? body.participationLogs
    : existingLocal?.participationLogs || [];
  const participationConfig =
    body.participationConfig && typeof body.participationConfig === "object"
      ? body.participationConfig
      : existingLocal?.participationConfig;

  const newClass = ensureClassRoster({
    id,
    name,
    grade,
    students,
    roster: incomingRoster,
    groups,
    participationLogs,
    participationConfig,
  });

  saveClass(newClass);

  let supabaseWarning: string | null = null;
  let sqlToRun: string | null = null;

  const supabase = getSupabase();
  if (supabase) {
    try {
      const fullRecord = {
        id: newClass.id,
        name: newClass.name,
        grade: newClass.grade,
        students: newClass.students,
        roster: newClass.roster || [],
        groups: newClass.groups || [],
        participation_logs: newClass.participationLogs || [],
        participation_config: newClass.participationConfig || null,
        student_count: newClass.students.length,
      };

      const res1 = await supabase.from("classes").upsert(fullRecord);
      if (res1.error) {
        const errMsg = res1.error.message || "";
        const isRls =
          errMsg.toLowerCase().includes("row-level security") ||
          errMsg.toLowerCase().includes("policy") ||
          errMsg.toLowerCase().includes("permission denied");

        if (isRls) {
          supabaseWarning =
            "Supabase từ chối quyền ghi (chưa cấu hình SUPABASE_SERVICE_ROLE_KEY trên Server). Dữ liệu đã lưu cục bộ.";
        } else {
          supabaseWarning =
            "Bảng 'classes' trên Supabase chưa cập nhật đủ cột V1 (roster / groups / participation_logs). Hãy bấm xem hướng dẫn SQL Chuẩn V1 để đồng bộ đầy đủ.";
        }
        sqlToRun = "V1_MIGRATION";

        await supabase.from("classes").upsert({
          id: newClass.id,
          name: newClass.name,
          grade: newClass.grade,
          students: newClass.students,
          student_count: newClass.students.length,
        });
      }
    } catch (e: unknown) {
      const err = e instanceof Error ? e.message : String(e);
      supabaseWarning = `Đã lưu lớp cục bộ. Không thể kết nối Supabase: ${err}`;
    }
  }

  return NextResponse.json({
    success: true,
    class: newClass,
    warning: supabaseWarning,
    sqlToRun,
  });
}

export async function DELETE(req: Request) {
  const denied = await teacherOnly(req);
  if (denied) return denied;

  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id) return NextResponse.json({ success: false, error: "Thiếu ID lớp" }, { status: 400 });

  const supabase = getSupabase();
  if (supabase) {
    try {
      await supabase.from("classes").delete().eq("id", id);
    } catch (e) {
      console.error("Supabase deleteClass failed:", e);
    }
  }

  deleteClass(id);
  return NextResponse.json({ success: true });
}
