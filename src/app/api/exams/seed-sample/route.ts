import { NextResponse } from "next/server";
import { teacherOnly } from "@/lib/auth";
import { getSupabase, saveExam } from "@/lib/supabase";
import type { Exam } from "@/lib/types";

function buildBgd2025SampleExam(): Exam {
  return {
    id: `exam_sample_bgd2025_${Date.now()}`,
    code: "101",
    title: "Đề Toán 12 Mẫu Chuẩn BGD 2025 (Đủ 3 Dạng · Demo 8 Chế Độ)",
    subject: "Toán học",
    grade: "12",
    targetClass: "12A1",
    durationMinutes: 25,
    status: "open",
    createdAt: new Date().toISOString(),
    questions: [
      {
        id: "s_q1",
        type: "multiple_choice",
        level: "NB",
        topic: "Ứng dụng đạo hàm",
        points: 0.5,
        timeLimitSec: 30,
        text: "Cho hàm số $y = x^3 - 3x + 2$. Đạo hàm $y'$ của hàm số là:",
        options: [
          { id: "A", text: "$y' = 3x^2 - 3$" },
          { id: "B", text: "$y' = 3x^2 + 3$" },
          { id: "C", text: "$y' = x^2 - 3$" },
          { id: "D", text: "$y' = 3x^2 - 1$" },
        ],
        correctAnswer: "A",
        explanation: "Áp dụng công thức $(x^n)' = n x^{n-1}$ ta có $y' = 3x^2 - 3$.",
      },
      {
        id: "s_q2",
        type: "multiple_choice",
        level: "NB",
        topic: "Nguyên hàm - Tích phân",
        points: 0.5,
        timeLimitSec: 30,
        text: "Giá trị của tích phân $I = \\int_{0}^{2} 2x\\,dx$ bằng:",
        options: [
          { id: "A", text: "$2$" },
          { id: "B", text: "$4$" },
          { id: "C", text: "$6$" },
          { id: "D", text: "$8$" },
        ],
        correctAnswer: "B",
        explanation: "$I = \\left. x^2 \\right|_0^2 = 2^2 - 0^2 = 4$.",
      },
      {
        id: "s_q3",
        type: "multiple_choice",
        level: "TH",
        topic: "Hình học Oxyz",
        points: 0.5,
        timeLimitSec: 45,
        text: "Trong không gian $Oxyz$, cho mặt phẳng $(P): 2x - y + 3z - 5 = 0$. Một vectơ pháp tuyến của $(P)$ là:",
        options: [
          { id: "A", text: "$\\vec{n} = (2; 1; 3)$" },
          { id: "B", text: "$\\vec{n} = (2; -1; -5)$" },
          { id: "C", text: "$\\vec{n} = (2; -1; 3)$" },
          { id: "D", text: "$\\vec{n} = (-2; -1; 3)$" },
        ],
        correctAnswer: "C",
        explanation: "Hệ số của $x, y, z$ trong phương trình $(P)$ lần lượt là $(2; -1; 3)$.",
      },
      {
        id: "s_q4",
        type: "multiple_choice",
        level: "TH",
        topic: "Mũ & Logarit",
        points: 0.5,
        timeLimitSec: 45,
        text: "Nghiệm của phương trình $\\log_2(x - 1) = 3$ là:",
        options: [
          { id: "A", text: "$x = 7$" },
          { id: "B", text: "$x = 8$" },
          { id: "C", text: "$x = 9$" },
          { id: "D", text: "$x = 10$" },
        ],
        correctAnswer: "C",
        explanation: "Điều kiện $x > 1$. Ta có $x - 1 = 2^3 = 8 \\Rightarrow x = 9$.",
      },
      {
        id: "s_q5",
        type: "multiple_choice",
        level: "VD",
        topic: "Ứng dụng đạo hàm",
        points: 1.0,
        timeLimitSec: 90,
        text: "Giá trị lớn nhất của hàm số $f(x) = x^3 - 3x + 1$ trên đoạn $[0; 2]$ bằng:",
        options: [
          { id: "A", text: "$1$" },
          { id: "B", text: "$3$" },
          { id: "C", text: "$-1$" },
          { id: "D", text: "$5$" },
        ],
        correctAnswer: "B",
        explanation: "$f'(x) = 3x^2 - 3 = 0 \\Rightarrow x = 1 \\in [0; 2]$. Tính $f(0) = 1,\\ f(1) = -1,\\ f(2) = 3 \\Rightarrow \\max_{[0;2]} f(x) = 3$.",
      },
      {
        id: "s_q6",
        type: "true_false",
        level: "TH",
        topic: "Ứng dụng đạo hàm",
        points: 2.0,
        timeLimitSec: 120,
        text: "Cho hàm số $f(x) = x^2 - 4x + 3$. Xét tính Đúng/Sai của các mệnh đề sau:",
        subQuestions: [
          { id: "a", text: "Đạo hàm của hàm số là $f'(x) = 2x - 4$.", isCorrect: true },
          { id: "b", text: "Hàm số đồng biến trên khoảng $(-\\infty; 2)$.", isCorrect: false },
          { id: "c", text: "Giá trị cực tiểu của hàm số bằng $-1$.", isCorrect: true },
          { id: "d", text: "Đồ thị hàm số cắt trục hoành tại đúng $1$ điểm.", isCorrect: false },
        ],
        explanation: "$f'(x) = 2x - 4 = 0 \\Leftrightarrow x = 2$. Hàm nghịch biến trên $(-\\infty; 2)$, đồng biến trên $(2; +\\infty)$, $y_{CT} = f(2) = -1$, cắt $Ox$ tại $x = 1$ và $x = 3$.",
      },
      {
        id: "s_q7",
        type: "short_answer",
        level: "VD",
        topic: "Nguyên hàm - Tích phân",
        points: 2.5,
        timeLimitSec: 90,
        text: "Tính diện tích hình phẳng giới hạn bởi đồ thị hàm số $y = x^2$, trục hoành và hai đường thẳng $x = 0$, $x = 3$. (Nhập kết quả là số nguyên)",
        correctAnswers: ["9", "9.0"],
        explanation: "$S = \\int_{0}^{3} x^2\\,dx = \\left. \\frac{x^3}{3} \\right|_0^3 = \\frac{27}{3} = 9$.",
      },
      {
        id: "s_q8",
        type: "short_answer",
        level: "VDC",
        topic: "Xác suất thống kê",
        points: 2.5,
        timeLimitSec: 120,
        text: "Một lớp có $10$ học sinh gồm $6$ nam và $4$ nữ. Chọn ngẫu nhiên $2$ học sinh đi trực nhật. Xác suất để chọn được $2$ học sinh cùng giới tính bằng bao nhiêu? (Làm tròn đến 2 chữ số thập phân, VD: 0.47)",
        correctAnswers: ["0.47", "0,47", "7/15"],
        explanation: "Số cách chọn $n(\\Omega) = C_{10}^2 = 45$. Số cách chọn cùng giới: $C_6^2 + C_4^2 = 15 + 6 = 21$. Xác suất $P = \\frac{21}{45} = \\frac{7}{15} \\approx 0,47$.",
      },
    ],
  };
}

export async function POST(req: Request) {
  const denied = await teacherOnly(req);
  if (denied) return denied;

  const exam = buildBgd2025SampleExam();
  saveExam(exam);

  const supabase = getSupabase();
  if (supabase) {
    try {
      await supabase.from("exams").upsert({
        id: exam.id,
        code: exam.code,
        title: exam.title,
        subject: exam.subject,
        grade: exam.grade,
        target_class: exam.targetClass,
        duration_minutes: exam.durationMinutes,
        status: exam.status,
        questions: exam.questions,
        created_at: exam.createdAt,
      });
    } catch {
      // memory fallback already saved
    }
  }

  return NextResponse.json({ success: true, exam });
}
