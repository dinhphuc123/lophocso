import { Exam, Question } from "./types";

export interface LevelCount {
  nb: number;
  th: number;
  vd: number;
  vdc: number;
  total: number;
}

export interface LevelPoints {
  nb: number;
  th: number;
  vd: number;
  vdc: number;
  total: number;
}

export interface MatrixRow {
  partTitle: string;
  formatName: string;
  questionCount: LevelCount;
  points: LevelPoints;
}

export interface SpecificationItem {
  id: string;
  index: number;
  part: string;
  format: string;
  topic: string;
  level: "NB" | "TH" | "VD" | "VDC";
  competency: string; // Yêu cầu cần đạt
  points: number;
}

export interface ExamMatrixResult {
  exam: Exam;
  rows: MatrixRow[];
  totalQuestions: LevelCount;
  totalPoints: LevelPoints;
  percentage: {
    nb: number;
    th: number;
    vd: number;
    vdc: number;
  };
  specifications: SpecificationItem[];
}

export const GDPT2018_MATH_TOPICS_BY_GRADE: Record<"10" | "11" | "12", string[]> = {
  "10": [
    "Mệnh đề & Tập hợp",
    "Bất phương trình & Hệ BPT bậc nhất hai ẩn",
    "Hàm số bậc hai & Đồ thị",
    "Hệ thức lượng trong tam giác & Vectơ",
    "Phương pháp tọa độ trong mặt phẳng Oxy",
    "Đại số tổ hợp & Nhị thức Newton",
    "Thống kê & Xác suất cổ điển",
  ],
  "11": [
    "Hàm số lượng giác & Phương trình lượng giác",
    "Dãy số, Cấp số cộng & Cấp số nhân",
    "Giới hạn & Hàm số liên tục",
    "Hàm số mũ & Hàm số lôgarit",
    "Đạo hàm & Quy tắc tính đạo hàm",
    "Quan hệ song song & vuông góc trong không gian",
    "Xác suất có điều kiện & Mẫu số liệu ghép nhóm",
  ],
  "12": [
    "Ứng dụng đạo hàm & Khảo sát hàm số",
    "Nguyên hàm - Tích phân & Ứng dụng",
    "Vectơ & Phương pháp tọa độ không gian Oxyz",
    "Thống kê mẫu số liệu ghép nhóm (Phương sai, Độ lệch chuẩn)",
    "Xác suất có điều kiện & Công thức Bayes",
  ],
};

export function inferMathTopic(question: Pick<Question, "text" | "topic">, gradeHint?: string): string {
  if (question.topic && question.topic.trim()) return question.topic.trim();
  const raw = question.text || "";
  const plain = raw.replace(/\s+/g, " ").trim();

  // Grade 12 & General THPT high-precision patterns
  if (/nguyên hàm|tích phân|\\int\b|diện tích hình phẳng|khối tròn xoay/i.test(plain)) {
    return "Nguyên hàm - Tích phân & Ứng dụng";
  }
  if (/Oxyz|mặt cầu|mặt phẳng\s*\([PQRαβ]\)|vectơ pháp tuyến|vectơ chỉ phương|\([0-9+-]+\s*;\s*[0-9+-]+\s*;\s*[0-9+-]+\)/i.test(plain)) {
    return "Vectơ & Phương pháp tọa độ không gian Oxyz";
  }
  if (/công thức Bayes|xác suất có điều kiện|P\([A-Z]\s*\|\s*[A-Z]\)|biết rằng|hộp I.*hộp II/i.test(plain)) {
    return "Xác suất có điều kiện & Công thức Bayes";
  }
  if (/ghép nhóm|khoảng biến thiên|tứ phân vị|phương sai|độ lệch chuẩn/i.test(plain)) {
    return "Thống kê mẫu số liệu ghép nhóm (Phương sai, Độ lệch chuẩn)";
  }
  if (/tiệm cận|đồng biến|nghịch biến|cực trị|cực đại|cực tiểu|giá trị lớn nhất|giá trị nhỏ nhất|bảng biến thiên/i.test(plain)) {
    return "Ứng dụng đạo hàm & Khảo sát hàm số";
  }

  // Grade 11 patterns
  if (/sin\b|cos\b|tan\b|cot\b|\\sin|\\cos|\\tan|lượng giác|chu kì/i.test(plain)) {
    return "Hàm số lượng giác & Phương trình lượng giác";
  }
  if (/cấp số cộng|cấp số nhân|công sai|công bội|dãy số\s*\(u_n\)/i.test(plain)) {
    return "Dãy số, Cấp số cộng & Cấp số nhân";
  }
  if (/\\lim\b|giới hạn|liên tục tại/i.test(plain)) {
    return "Giới hạn & Hàm số liên tục";
  }
  if (/\\log|lôgarit|logarit|ln\b|hàm số mũ/i.test(plain)) {
    return "Hàm số mũ & Hàm số lôgarit";
  }
  if (/hình chóp|lăng trụ|góc giữa đường thẳng và mặt phẳng|khoảng cách từ.*đến mặt phẳng|nhị diện/i.test(plain)) {
    return "Quan hệ song song & vuông góc trong không gian";
  }
  if (/đạo hàm|tiếp tuyến/i.test(plain)) {
    return gradeHint === "11" ? "Đạo hàm & Quy tắc tính đạo hàm" : "Ứng dụng đạo hàm & Khảo sát hàm số";
  }

  // Grade 10 patterns
  if (/mệnh đề|tập hợp|\\cap\b|\\cup\b|\\subset/i.test(plain)) {
    return "Mệnh đề & Tập hợp";
  }
  if (/miền nghiệm|bất phương trình bậc nhất hai ẩn/i.test(plain)) {
    return "Bất phương trình & Hệ BPT bậc nhất hai ẩn";
  }
  if (/parabol|bậc hai/i.test(plain)) {
    return "Hàm số bậc hai & Đồ thị";
  }
  if (/elip|hypebol|Oxy|đường tròn.*tâm I/i.test(plain)) {
    return "Phương pháp tọa độ trong mặt phẳng Oxy";
  }
  if (/hoán vị|chỉnh hợp|tổ hợp|nhị thức Newton|C_\d+|A_\d+/i.test(plain)) {
    return "Đại số tổ hợp & Nhị thức Newton";
  }
  if (/xác suất|biến cố|ngẫu nhiên/i.test(plain)) {
    return gradeHint === "10" ? "Thống kê & Xác suất cổ điển" : "Xác suất có điều kiện & Công thức Bayes";
  }
  if (/tam giác|định lí cosin|định lí sin|tích vô hướng/i.test(plain)) {
    return "Hệ thức lượng trong tam giác & Vectơ";
  }

  if (gradeHint === "10") return "Hàm số bậc hai & Đồ thị";
  if (gradeHint === "11") return "Hàm số lượng giác & Phương trình lượng giác";
  return "Ứng dụng đạo hàm & Khảo sát hàm số";
}

export function inferGradeFromExam(exam: Pick<Exam, "grade" | "title" | "subject" | "targetClass">): "10" | "11" | "12" {
  const combined = `${exam.grade || ""} ${exam.targetClass || ""} ${exam.subject || ""} ${exam.title || ""}`;
  if (/\b10[A-Z0-9]*\b|toán\s*10|khối\s*10|lớp\s*10/i.test(combined)) return "10";
  if (/\b11[A-Z0-9]*\b|toán\s*11|khối\s*11|lớp\s*11/i.test(combined)) return "11";
  return "12";
}

export function calculateExamMatrix(exam: Exam): ExamMatrixResult {
  const mc: Question[] = [];
  const tf: Question[] = [];
  const sa: Question[] = [];
  const es: Question[] = [];

  exam.questions.forEach((q) => {
    if (q.type === "multiple_choice") mc.push(q);
    else if (q.type === "true_false") tf.push(q);
    else if (q.type === "short_answer") sa.push(q);
    else if (q.type === "essay") es.push(q);
  });

  // 1. Part I - Multiple Choice (0.25 pts/question)
  const mcCount: LevelCount = { nb: 0, th: 0, vd: 0, vdc: 0, total: mc.length };
  mc.forEach((q) => {
    const lvl = (q.level?.toUpperCase() || "NB") as "NB" | "TH" | "VD" | "VDC";
    if (lvl === "NB") mcCount.nb++;
    else if (lvl === "TH") mcCount.th++;
    else if (lvl === "VD") mcCount.vd++;
    else if (lvl === "VDC") mcCount.vdc++;
    else mcCount.nb++;
  });
  const mcPoints: LevelPoints = {
    nb: +(mcCount.nb * 0.25).toFixed(2),
    th: +(mcCount.th * 0.25).toFixed(2),
    vd: +(mcCount.vd * 0.25).toFixed(2),
    vdc: +(mcCount.vdc * 0.25).toFixed(2),
    total: +(mcCount.total * 0.25).toFixed(2),
  };

  // 2. Part II - True / False (4 subquestions = 1.0 pt, each subquestion has its own level)
  const tfCount: LevelCount = { nb: 0, th: 0, vd: 0, vdc: 0, total: 0 };
  tf.forEach((q) => {
    if (q.type === "true_false") {
      q.subQuestions.forEach((sub) => {
        tfCount.total++;
        const lvl = (sub.level?.toUpperCase() || q.level?.toUpperCase() || "TH") as "NB" | "TH" | "VD" | "VDC";
        if (lvl === "NB") tfCount.nb++;
        else if (lvl === "TH") tfCount.th++;
        else if (lvl === "VD") tfCount.vd++;
        else if (lvl === "VDC") tfCount.vdc++;
        else tfCount.th++;
      });
    }
  });
  // In CV 7991, 1 question = 1.0 point, 4 questions = 4.0 points total
  const tfTotalPoints = +(tf.length * 1.0).toFixed(2);
  const tfPtsPerSub = tfCount.total > 0 ? tfTotalPoints / tfCount.total : 0.25;
  const tfPoints: LevelPoints = {
    nb: +(tfCount.nb * tfPtsPerSub).toFixed(2),
    th: +(tfCount.th * tfPtsPerSub).toFixed(2),
    vd: +(tfCount.vd * tfPtsPerSub).toFixed(2),
    vdc: +(tfCount.vdc * tfPtsPerSub).toFixed(2),
    total: tfTotalPoints,
  };

  // 3. Part III - Short Answer (0.5 pts/question)
  const saCount: LevelCount = { nb: 0, th: 0, vd: 0, vdc: 0, total: sa.length };
  sa.forEach((q) => {
    const lvl = (q.level?.toUpperCase() || "VD") as "NB" | "TH" | "VD" | "VDC";
    if (lvl === "NB") saCount.nb++;
    else if (lvl === "TH") saCount.th++;
    else if (lvl === "VD") saCount.vd++;
    else if (lvl === "VDC") saCount.vdc++;
    else saCount.vd++;
  });
  const saPoints: LevelPoints = {
    nb: +(saCount.nb * 0.5).toFixed(2),
    th: +(saCount.th * 0.5).toFixed(2),
    vd: +(saCount.vd * 0.5).toFixed(2),
    vdc: +(saCount.vdc * 0.5).toFixed(2),
    total: +(saCount.total * 0.5).toFixed(2),
  };

  // 4. Part IV - Essay (if present)
  const esCount: LevelCount = { nb: 0, th: 0, vd: 0, vdc: 0, total: es.length };
  let esTotalPoints = 0;
  es.forEach((q) => {
    const lvl = (q.level?.toUpperCase() || "VD") as "NB" | "TH" | "VD" | "VDC";
    if (lvl === "NB") esCount.nb++;
    else if (lvl === "TH") esCount.th++;
    else if (lvl === "VD") esCount.vd++;
    else if (lvl === "VDC") esCount.vdc++;
    else esCount.vd++;
    esTotalPoints += q.points || 1.0;
  });
  const esPtsPerQ = esCount.total > 0 ? esTotalPoints / esCount.total : 1.0;
  const esPoints: LevelPoints = {
    nb: +(esCount.nb * esPtsPerQ).toFixed(2),
    th: +(esCount.th * esPtsPerQ).toFixed(2),
    vd: +(esCount.vd * esPtsPerQ).toFixed(2),
    vdc: +(esCount.vdc * esPtsPerQ).toFixed(2),
    total: +esTotalPoints.toFixed(2),
  };

  const rows: MatrixRow[] = [
    {
      partTitle: "Phần I",
      formatName: "Trắc nghiệm nhiều lựa chọn (4 phương án chọn 1)",
      questionCount: mcCount,
      points: mcPoints,
    },
    {
      partTitle: "Phần II",
      formatName: "Trắc nghiệm Đúng / Sai (Mỗi câu gồm 4 lệnh hỏi a, b, c, d)",
      questionCount: tfCount,
      points: tfPoints,
    },
    {
      partTitle: "Phần III",
      formatName: "Trắc nghiệm trả lời ngắn (Điền số / kết quả)",
      questionCount: saCount,
      points: saPoints,
    },
  ];

  if (es.length > 0) {
    rows.push({
      partTitle: "Phần IV",
      formatName: "Tự luận",
      questionCount: esCount,
      points: esPoints,
    });
  }

  const totalQuestions: LevelCount = {
    nb: mcCount.nb + tfCount.nb + saCount.nb + esCount.nb,
    th: mcCount.th + tfCount.th + saCount.th + esCount.th,
    vd: mcCount.vd + tfCount.vd + saCount.vd + esCount.vd,
    vdc: mcCount.vdc + tfCount.vdc + saCount.vdc + esCount.vdc,
    total: mcCount.total + tfCount.total + saCount.total + esCount.total,
  };

  const totalPoints: LevelPoints = {
    nb: +(mcPoints.nb + tfPoints.nb + saPoints.nb + esPoints.nb).toFixed(2),
    th: +(mcPoints.th + tfPoints.th + saPoints.th + esPoints.th).toFixed(2),
    vd: +(mcPoints.vd + tfPoints.vd + saPoints.vd + esPoints.vd).toFixed(2),
    vdc: +(mcPoints.vdc + tfPoints.vdc + saPoints.vdc + esPoints.vdc).toFixed(2),
    total: +(mcPoints.total + tfPoints.total + saPoints.total + esPoints.total).toFixed(2),
  };

  const grandTotal = totalPoints.total || 10;
  const percentage = {
    nb: Math.round((totalPoints.nb / grandTotal) * 100),
    th: Math.round((totalPoints.th / grandTotal) * 100),
    vd: Math.round((totalPoints.vd / grandTotal) * 100),
    vdc: Math.round((totalPoints.vdc / grandTotal) * 100),
  };

  // Generate specification details
  const specifications: SpecificationItem[] = [];
  let specIndex = 1;

  exam.questions.forEach((q) => {
    let part = "Phần I";
    let format = "Trắc nghiệm nhiều lựa chọn";
    if (q.type === "true_false") {
      part = "Phần II";
      format = "Trắc nghiệm Đúng / Sai";
    } else if (q.type === "short_answer") {
      part = "Phần III";
      format = "Trả lời ngắn";
    } else if (q.type === "essay") {
      part = "Phần IV";
      format = "Tự luận";
    }

    const gradeHint = inferGradeFromExam(exam);
    const topic = inferMathTopic(q, gradeHint);

    const lvl = (q.level?.toUpperCase() || "TH") as "NB" | "TH" | "VD" | "VDC";
    const competency = lvl === "NB"
      ? "Nhận biết các khái niệm, định lý và công thức cơ bản."
      : lvl === "TH"
      ? "Thông hiểu và tính toán trực tiếp với các số liệu/đồ thị đã cho."
      : lvl === "VD"
      ? "Vận dụng kiến thức giải quyết bài toán thực tế hoặc kết hợp nhiều bước suy luận."
      : "Vận dụng cao trong bài toán tối ưu và hình học mô hình phức hợp.";

    specifications.push({
      id: q.id,
      index: specIndex++,
      part,
      format,
      topic,
      level: lvl,
      competency,
      points: q.points || (q.type === "multiple_choice" ? 0.25 : q.type === "true_false" ? 1.0 : 0.5),
    });
  });

  return {
    exam,
    rows,
    totalQuestions,
    totalPoints,
    percentage,
    specifications,
  };
}
