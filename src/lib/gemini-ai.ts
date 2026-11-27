import type { Question } from "./types";
import { decryptSecret, getTeacherProfile } from "./profile";
import { inferQuestionTimeSec } from "./question-timer";

export const GEMINI_MODEL = "gemini-2.5-flash";

export async function resolveActiveGeminiApiKey(): Promise<string | null> {
  const profile = await getTeacherProfile();
  const decrypted = await decryptSecret(profile.geminiKeyCipher);
  if (decrypted && decrypted.trim()) return decrypted.trim();
  const envKey = (process.env.GEMINI_API_KEY || "").trim();
  return envKey || null;
}

export interface GeminiCallOptions {
  apiKey: string;
  systemInstruction: string;
  userPrompt: string;
  responseSchema: Record<string, unknown>;
  fetchImpl?: typeof fetch;
}

export async function callGeminiStructuredJson<T>(opts: GeminiCallOptions): Promise<T> {
  const fetchFn = opts.fetchImpl || fetch;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(
    opts.apiKey
  )}`;

  const payload = {
    systemInstruction: {
      parts: [{ text: opts.systemInstruction }],
    },
    contents: [
      {
        role: "user",
        parts: [{ text: opts.userPrompt }],
      },
    ],
    generationConfig: {
      temperature: 0.25,
      responseMimeType: "application/json",
      responseSchema: opts.responseSchema,
    },
  };

  const res = await fetchFn(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini API trả lỗi (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };

  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error("Gemini không trả về dữ liệu JSON hợp lệ.");
  }

  return JSON.parse(rawText) as T;
}

function formatQuestionForPrompt(q: Question): string {
  const base = [`Loại câu: ${q.type}`, `Đề bài: ${q.text}`];
  if (q.type === "multiple_choice") {
    base.push(
      "Các phương án:\n" + q.options.map((o) => `${o.id}. ${o.text}`).join("\n"),
      `Đáp án hiện tại: ${q.correctAnswer}`
    );
  } else if (q.type === "true_false") {
    base.push(
      "Các mệnh đề Đúng/Sai:\n" +
        q.subQuestions.map((s) => `${s.id}) ${s.text} [${s.isCorrect ? "Đúng" : "Sai"}]`).join("\n")
    );
  } else if (q.type === "short_answer") {
    base.push(`Đáp án trả lời ngắn: ${(q.correctAnswers || []).join(" || ")}`);
  }
  return base.join("\n");
}

/** 1. Generates concise step-by-step KaTeX explanation `[HDG]` and verifies the answer key. */
export async function generateQuestionSolutionAi(
  question: Question,
  apiKey: string,
  fetchImpl?: typeof fetch
): Promise<{ explanation: string; verifiedAnswer?: string; level?: "NB" | "TH" | "VD" | "VDC"; topic?: string }> {
  return callGeminiStructuredJson({
    apiKey,
    fetchImpl,
    systemInstruction:
      "Bạn là giáo viên Toán THPT Việt Nam theo chương trình GDPT 2018. Hãy viết lời giải ngắn gọn, chính xác, trình bày đẹp với công thức LaTeX đặt trong cặp dấu $...$.",
    userPrompt: `Hãy giải chi tiết câu hỏi sau và xác định chuyên đề, mức độ nhận thức (NB/TH/VD/VDC):\n\n${formatQuestionForPrompt(
      question
    )}`,
    responseSchema: {
      type: "OBJECT",
      properties: {
        explanation: { type: "STRING", description: "Lời giải chi tiết bằng tiếng Việt có công thức $LaTeX$" },
        verifiedAnswer: { type: "STRING", description: "Đáp án đúng xác nhận lại (VD: A, B, C, D hoặc giá trị số)" },
        level: { type: "STRING", enum: ["NB", "TH", "VD", "VDC"] },
        topic: { type: "STRING" },
      },
      required: ["explanation", "level", "topic"],
    },
  });
}

/** 2. Generates a similar THPT Math question with swapped numbers/parameters and clean answer key. */
export async function generateSimilarQuestionAi(
  question: Question,
  apiKey: string,
  fetchImpl?: typeof fetch
): Promise<Question> {
  interface RawClone {
    text: string;
    level: "NB" | "TH" | "VD" | "VDC";
    topic: string;
    explanation: string;
    options?: Array<{ id: "A" | "B" | "C" | "D"; text: string }>;
    correctAnswer?: "A" | "B" | "C" | "D";
    subQuestions?: Array<{ id: "a" | "b" | "c" | "d"; text: string; isCorrect: boolean }>;
    shortAnswers?: string[];
  }

  const cloned = await callGeminiStructuredJson<RawClone>({
    apiKey,
    fetchImpl,
    systemInstruction:
      "Bạn là giáo viên Toán THPT Việt Nam (GDPT 2018). Hãy tạo 1 câu hỏi tương tự cùng dạng toán, cùng mức độ nhưng thay đổi số liệu hợp lý để ra kết quả đẹp, không trùng lặp câu gốc. Tất cả công thức Toán viết bằng $LaTeX$.",
    userPrompt: `Tạo 1 câu hỏi tương tự (giữ nguyên loại câu '${question.type}') từ câu gốc sau:\n\n${formatQuestionForPrompt(
      question
    )}`,
    responseSchema: {
      type: "OBJECT",
      properties: {
        text: { type: "STRING" },
        level: { type: "STRING", enum: ["NB", "TH", "VD", "VDC"] },
        topic: { type: "STRING" },
        explanation: { type: "STRING" },
        options: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              id: { type: "STRING", enum: ["A", "B", "C", "D"] },
              text: { type: "STRING" },
            },
            required: ["id", "text"],
          },
        },
        correctAnswer: { type: "STRING", enum: ["A", "B", "C", "D"] },
        subQuestions: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              id: { type: "STRING", enum: ["a", "b", "c", "d"] },
              text: { type: "STRING" },
              isCorrect: { type: "BOOLEAN" },
            },
            required: ["id", "text", "isCorrect"],
          },
        },
        shortAnswers: {
          type: "ARRAY",
          items: { type: "STRING" },
        },
      },
      required: ["text", "level", "topic", "explanation"],
    },
  });

  const newId = `q-ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const timeLimitSec = inferQuestionTimeSec({ type: question.type, level: cloned.level });

  if (question.type === "multiple_choice") {
    const opts =
      cloned.options && cloned.options.length === 4
        ? cloned.options
        : [
            { id: "A" as const, text: "Phương án A" },
            { id: "B" as const, text: "Phương án B" },
            { id: "C" as const, text: "Phương án C" },
            { id: "D" as const, text: "Phương án D" },
          ];
    return {
      id: newId,
      type: "multiple_choice",
      text: cloned.text,
      options: opts,
      correctAnswer: cloned.correctAnswer || "A",
      level: cloned.level,
      topic: cloned.topic,
      explanation: cloned.explanation,
      points: question.points ?? 0.25,
      timeLimitSec,
    };
  }

  if (question.type === "true_false") {
    const subs =
      cloned.subQuestions && cloned.subQuestions.length === 4
        ? cloned.subQuestions
        : question.subQuestions.map((s) => ({ ...s }));
    return {
      id: newId,
      type: "true_false",
      text: cloned.text,
      subQuestions: subs,
      level: cloned.level,
      topic: cloned.topic,
      explanation: cloned.explanation,
      points: question.points ?? 1.0,
      timeLimitSec,
    };
  }

  if (question.type === "short_answer") {
    return {
      id: newId,
      type: "short_answer",
      text: cloned.text,
      correctAnswers: cloned.shortAnswers && cloned.shortAnswers.length > 0 ? cloned.shortAnswers : ["0"],
      level: cloned.level,
      topic: cloned.topic,
      explanation: cloned.explanation,
      points: question.points ?? 0.5,
      timeLimitSec,
    };
  }

  return {
    id: newId,
    type: "essay",
    text: cloned.text,
    level: cloned.level,
    topic: cloned.topic,
    explanation: cloned.explanation,
    points: question.points ?? 1.0,
    timeLimitSec,
  };
}
