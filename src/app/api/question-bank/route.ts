import { NextResponse } from "next/server";
import { teacherOnly } from "@/lib/auth";
import {
  drawExamQuestionsFromBank,
  indexExamQuestionsIntoBank,
  queryQuestionBank,
} from "@/lib/question-bank";
import { getExams, getSupabase } from "@/lib/supabase";
import { Exam } from "@/lib/types";

export async function GET(req: Request) {
  const denied = await teacherOnly(req);
  if (denied) return denied;

  const url = new URL(req.url);
  const items = await queryQuestionBank({
    grade: url.searchParams.get("grade") || undefined,
    topic: url.searchParams.get("topic") || undefined,
    type: url.searchParams.get("type") || undefined,
    level: url.searchParams.get("level") || undefined,
    search: url.searchParams.get("q") || undefined,
  });

  return NextResponse.json({
    success: true,
    total: items.length,
    items,
  });
}

export async function POST(req: Request) {
  const denied = await teacherOnly(req);
  if (denied) return denied;

  const body = await req.json().catch(() => ({}));

  if (body.action === "sync_all_exams") {
    const exams: Exam[] = [...getExams()];
    const supabase = getSupabase();
    if (supabase) {
      try {
        const { data } = await supabase.from("exams").select("*");
        if (Array.isArray(data)) {
          for (const row of data as Array<Record<string, unknown>>) {
            if (String(row.id || "").startsWith("__room__")) continue;
            exams.push({
              id: String(row.id),
              title: String(row.title || ""),
              subject: String(row.subject || "Toán học"),
              grade: row.grade ? String(row.grade) : undefined,
              targetClass: String(row.target_class || "Toàn trường"),
              durationMinutes: Number(row.duration_minutes || row.duration) || 45,
              status: "open",
              createdAt: String(row.created_at || new Date().toISOString()),
              questions: Array.isArray(row.questions) ? (row.questions as Exam["questions"]) : [],
            });
          }
        }
      } catch {}
    }

    let indexed = 0;
    for (const ex of exams) {
      const res = await indexExamQuestionsIntoBank(ex);
      indexed += res.length;
    }
    const items = await queryQuestionBank();
    return NextResponse.json({ success: true, indexedCount: indexed, total: items.length, items });
  }

  if (body.action === "draw_exam") {
    const questions = await drawExamQuestionsFromBank({
      grade: body.grade,
      topic: body.topic,
      multipleChoiceCount: Number(body.multipleChoiceCount ?? 12),
      trueFalseCount: Number(body.trueFalseCount ?? 4),
      shortAnswerCount: Number(body.shortAnswerCount ?? 6),
    });
    return NextResponse.json({ success: true, questions });
  }

  return NextResponse.json({ success: false, error: "Hành động không hợp lệ" }, { status: 400 });
}
