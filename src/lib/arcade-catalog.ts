export type MathArcadeGameId =
  | "doan-do-thi"
  | "bang-bien-thien"
  | "vong-tron-luong-giac"
  | "vecto-oxyz"
  | "dao-ham-nguyen-ham";

export interface ArcadeGame {
  id: MathArcadeGameId;
  title: string;
  category: "Khảo sát hàm số" | "Giải tích 11-12" | "Lượng giác 10-11" | "Hình học Oxyz";
  description: string;
  emoji: string;
  gradient: string;
  color: string;
  tag: string;
  instructions: string;
  objective: string;
  dimension: "2D";
  gradeMin: number;
  gradeMax: number;
  grades: string;
  grade: string;
  minutes: number;
  duration: string;
}

export const ARCADE_CATEGORIES = [
  "Tất cả",
  "Khảo sát hàm số",
  "Giải tích 11-12",
  "Lượng giác 10-11",
  "Hình học Oxyz",
] as const;

export const ARCADE_GAMES: ArcadeGame[] = [
  {
    id: "doan-do-thi",
    title: "Đoán Đồ Thị Hàm Số",
    category: "Khảo sát hàm số",
    description: "Nhìn đường cong, tiệm cận và cực trị động — bắt trúng hàm số chuẩn xác.",
    emoji: "📈",
    gradient: "from-blue-600 to-indigo-600",
    color: "#dbeafe",
    tag: "Toán 10 & 12",
    instructions:
      "Quan sát đồ thị SVG được vẽ động theo tham số thực (nhánh phải cùng, cực trị, đường tiệm cận đứng/ngang/xiên, giao trục tung) và chọn đúng hàm số hoặc dấu hệ số.",
    objective:
      "Thành thạo nhận diện nhanh đồ thị hàm bậc hai, bậc ba, bậc bốn trùng phương và phân thức hữu tỉ trong đề chuẩn BGD 2025.",
    dimension: "2D",
    gradeMin: 10,
    gradeMax: 12,
    grades: "Lớp 10–12",
    grade: "Khối 10–12",
    minutes: 5,
    duration: "5 phút",
  },
  {
    id: "bang-bien-thien",
    title: "Đọc Nhanh Bảng Biến Thiên",
    category: "Khảo sát hàm số",
    description: "Đọc dấu đạo hàm y' và mũi tên biến thiên để chốt cực trị, đồng biến và tiệm cận.",
    emoji: "📊",
    gradient: "from-purple-600 to-fuchsia-600",
    color: "#f3e8ff",
    tag: "Trọng tâm 12",
    instructions:
      "Đọc bảng xét dấu y' và chiều biến thiên y được sinh ngẫu nhiên mỗi lượt để xác định khoảng đồng biến, điểm cực đại/cực tiểu hoặc số nghiệm phương trình f(x) = m.",
    objective:
      "Rèn phản xạ 5 giây cho nhóm câu Bảng biến thiên xuất hiện 100% trong đề thi Tốt nghiệp THPT.",
    dimension: "2D",
    gradeMin: 12,
    gradeMax: 12,
    grades: "Lớp 12",
    grade: "Khối 12",
    minutes: 5,
    duration: "5 phút",
  },
  {
    id: "vong-tron-luong-giac",
    title: "Vòng Tròn Lượng Giác Phản Xạ",
    category: "Lượng giác 10-11",
    description: "Làm chủ góc đặc biệt radian và giá trị sin, cos, tan trên đường tròn đơn vị.",
    emoji: "🧭",
    gradient: "from-cyan-600 to-teal-600",
    color: "#ccfbf1",
    tag: "Toán 10 & 11",
    instructions:
      "Quan sát điểm M được đánh dấu trực tiếp trên đường tròn lượng giác SVG (kèm hình chiếu trục sin/cos) và chọn đúng số đo góc hoặc giá trị lượng giác.",
    objective:
      "Ghi nhớ trực quan các góc lượng giác đặc biệt và dấu giá trị lượng giác ở 4 góc phần tư.",
    dimension: "2D",
    gradeMin: 10,
    gradeMax: 11,
    grades: "Lớp 10–11",
    grade: "Khối 10–11",
    minutes: 5,
    duration: "5 phút",
  },
  {
    id: "vecto-oxyz",
    title: "Đấu Trí Tọa Độ Vectơ & Oxyz",
    category: "Hình học Oxyz",
    description: "Tính nhẩm thần tốc tọa độ vectơ, tích vô hướng, mặt phẳng và mặt cầu Oxyz.",
    emoji: "🧊",
    gradient: "from-emerald-600 to-green-600",
    color: "#d1fae5",
    tag: "Toán 10 & 12",
    instructions:
      "Quan sát mô hình hệ trục Oxyz trực quan và giải nhanh 6 câu hỏi sinh tham số ngẫu nhiên về trung điểm, trọng tâm, tích vô hướng, vectơ pháp tuyến và bán kính mặt cầu.",
    objective:
      "Tăng tốc độ tính nhẩm chính xác phần Hình học tọa độ phẳng Oxy (Lớp 10) và không gian Oxyz (Lớp 12).",
    dimension: "2D",
    gradeMin: 10,
    gradeMax: 12,
    grades: "Lớp 10 & 12",
    grade: "Khối 10 & 12",
    minutes: 5,
    duration: "5 phút",
  },
  {
    id: "dao-ham-nguyen-ham",
    title: "Đạo Hàm & Nguyên Hàm Siêu Tốc",
    category: "Giải tích 11-12",
    description: "Đua combo công thức đạo hàm, hệ số góc tiếp tuyến, nguyên hàm và tích phân.",
    emoji: "⚡",
    gradient: "from-amber-500 to-orange-600",
    color: "#fef3c7",
    tag: "Toán 11 & 12",
    instructions:
      "Trả lời nhanh chuỗi 6 bài toán giải tích sinh số ngẫu nhiên mỗi ván: đạo hàm hàm hợp, tiếp tuyến, nguyên hàm cơ bản và tích phân xác định.",
    objective:
      "Thuộc lòng bảng công thức Đạo hàm (Lớp 11) và Nguyên hàm - Tích phân (Lớp 12) không nhầm dấu.",
    dimension: "2D",
    gradeMin: 11,
    gradeMax: 12,
    grades: "Lớp 11–12",
    grade: "Khối 11–12",
    minutes: 5,
    duration: "5 phút",
  },
];
