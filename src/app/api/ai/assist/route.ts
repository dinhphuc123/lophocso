import { NextResponse } from "next/server";
import { teacherOnly } from "@/lib/auth";
import {
  generateQuestionSolutionAi,
  generateSimilarQuestionAi,
  resolveActiveGeminiApiKey,
} from "@/lib/gemini-ai";
import { Question } from "@/lib/types";

export async function POST(req: Request) {
  const denied = await teacherOnly(req);
  if (denied) return denied;

  const apiKey = await resolveActiveGeminiApiKey();
  if (!apiKey) {
    return NextResponse.json(
      {
        success: false,
        code: "MISSING_GEMINI_KEY",
        error:
          "Chưa cấu hình Gemini API Key. Thầy/Cô hãy vào mục 'Cài đặt tài khoản' để dán Gemini API Key miễn phí từ Google AI Studio.",
      },
      { status: 400 }
    );
  }

  try {
    const body = await req.json();
    const action = String(body.action || "");
    const question = body.question as Question | undefined;

    if (!question || !question.text) {
      return NextResponse.json({ success: false, error: "Thiếu dữ liệu câu hỏi" }, { status: 400 });
    }

    if (action === "solve_hdg") {
      const result = await generateQuestionSolutionAi(question, apiKey);
      return NextResponse.json({ success: true, result });
    }

    if (action === "clone_similar") {
      const similarQuestion = await generateSimilarQuestionAi(question, apiKey);
      return NextResponse.json({ success: true, question: similarQuestion });
    }

    return NextResponse.json({ success: false, error: "Tác vụ AI không hợp lệ" }, { status: 400 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
