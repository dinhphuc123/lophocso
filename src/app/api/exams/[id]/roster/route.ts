import { NextResponse } from "next/server";
import { getExamWithFallback } from "@/lib/supabase";
import { getCyberGatesPresetExam } from "@/lib/cyber-gates-presets";
import { loadMergedClasses } from "@/app/api/classes/route";
import { toPublicClassRoster } from "@/lib/roster";

/**
 * Returns the sanitized student roster (`{ stt, name, sbd }`, NEVER `pin`)
 * for an exam's target class (or all classes if targetClass === "Toàn trường").
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const exam = getCyberGatesPresetExam(id) || (await getExamWithFallback(id));
  if (!exam) {
    return NextResponse.json({ success: false, error: "Không tìm thấy đề thi" }, { status: 404 });
  }

  const allClasses = await loadMergedClasses();
  const target = exam.targetClass?.trim();
  const matching =
    target && target !== "Toàn trường"
      ? allClasses.filter((c) => c.name.toLowerCase() === target.toLowerCase())
      : allClasses;

  const classesWithStudents = (matching.length > 0 ? matching : allClasses).filter(
    (c) => (c.roster?.length || c.students?.length || 0) > 0
  );

  return NextResponse.json({
    success: true,
    targetClass: exam.targetClass,
    requiresPin: classesWithStudents.length > 0,
    classes: classesWithStudents.map(toPublicClassRoster),
  });
}
