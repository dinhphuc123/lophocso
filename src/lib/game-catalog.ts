import type { GameMode, GamePacingMode, RushPowerUpKind } from "./game-store";
import type { Question } from "./types";

export interface GameCatalogItem {
  mode: GameMode;
  icon: string;
  name: string;
  shortName: string;
  badge: string;
  pedagogyFit: string;
  tagline: string;
  howToPlay: string[];
  proTip: string;
}

export const GAME_CATALOG: Record<GameMode, GameCatalogItem> = {
  race: {
    mode: "race",
    icon: "🏁",
    name: "Khởi Động Tốc Độ",
    shortName: "Khởi Động Tốc Độ",
    badge: "KHỞI ĐỘNG · PHẢN XẠ",
    pedagogyFit: "Đầu giờ 5–7 phút · Câu Nhận biết – Thông hiểu",
    tagline: "6 làn bứt tốc trực tiếp trên Tivi. Nắm chắc công thức nền tảng, giữ chuỗi đúng liên tiếp để bứt phá dẫn đầu.",
    howToPlay: [
      "Đọc đề Toán và chốt đáp án chính xác trong thời gian quy định để tiến về vạch đích.",
      "Trả lời đúng càng nhanh, điểm tốc độ cộng thêm càng cao.",
      "Đúng liên tiếp từ 2 câu trở lên kích hoạt Chuỗi Tăng Tốc giúp vươn lên nhóm dẫn đầu.",
    ],
    proTip: "Độ chính xác quyết định chuỗi điểm — đọc chắc đề trước khi chạm đáp án!",
  },
  golden_bell: {
    mode: "golden_bell",
    icon: "🔔",
    name: "Đấu Trường 100",
    shortName: "Đấu Trường 100",
    badge: "TỔNG ÔN · LOẠI TRỰC TIẾP",
    pedagogyFit: "Ôn tập chương / HK · Đủ 3 dạng đề BGD 2025",
    tagline: "Sàn đấu 50 vị trí theo STT lớp. Trả lời sai tạm rời sàn luyện tập, Giáo viên có Quyền Cứu Trợ Sư Phạm đưa cả lớp trở lại!",
    howToPlay: [
      "Mỗi thí sinh giữ 1 vị trí chính thức trên sàn đấu theo số thứ tự lớp.",
      "Trả lời đúng để đi tiếp; nếu sai, em chuyển sang Chế độ Tự Luyện trên điện thoại.",
      "Giáo viên có thể kích hoạt Quyền Cứu Trợ Sư Phạm để khôi phục quyền thi đấu cho toàn lớp.",
    ],
    proTip: "Khi tạm rời sàn, hãy tiếp tục giải nháp và bấm thử trên điện thoại để sẵn sàng quay lại bất cứ lúc nào.",
  },
  mystery_box: {
    mode: "mystery_box",
    icon: "🎯",
    name: "Ô Cửa Bí Mật",
    shortName: "Ô Cửa Bí Mật",
    badge: "NGOẠI KHÓA · LẬT TÌNH THẾ",
    pedagogyFit: "Tiết sinh hoạt / Ôn nhẹ nhàng · Câu NB – TH",
    tagline: "Giải đúng câu Toán để mở 1 trong 16 Ô Cửa điểm thưởng. Khi bật Công Bằng Học Thuật, mọi ô đều là phần thưởng tích cực!",
    howToPlay: [
      "Mỗi câu trả lời đúng trao cho em 1 quyền mở Ô Cửa Bí Mật trên màn hình.",
      "Ô cửa chứa các mốc thưởng (+200đ, +300đ, Nhân đôi ×2, Khiên bảo hộ hoặc Đổi thế trận).",
      "Nếu Thầy/Cô bật chế độ Công Bằng Học Thuật, toàn bộ hiệu ứng trừ/đổi điểm được chuyển thành điểm thưởng khuyến khích.",
    ],
    proTip: "Tập trung giải đúng câu Toán trước — chỉ người làm đúng mới có quyền mở ô cửa!",
  },
  arena: {
    mode: "arena",
    icon: "⚔️",
    name: "Hợp Lực Chinh Phục",
    shortName: "Hợp Lực Chinh Phục",
    badge: "LUYỆN ĐỀ KHÓ · VD–VDC",
    pedagogyFit: "Chuyên đề Vận dụng – Vận dụng cao · Hợp tác 3 nhóm",
    tagline: "Cả lớp chia làm 3 vai trò chuyên môn (Tiên Phong · Giải Thuật · Hỗ Trợ) cùng giải quyết mục tiêu điểm chung của toàn lớp!",
    howToPlay: [
      "Chọn 1 trong 3 vai trò ở Phòng chờ: ⚔️ Tiên Phong (thưởng giải nhanh), 🧙 Giải Thuật (thưởng chuỗi đúng), 💚 Hỗ Trợ (cộng điểm khích lệ bạn yếu hơn).",
      "Mỗi câu giải đúng đóng góp trực tiếp vào Thanh Mục Tiêu Chinh Phục của cả lớp trên Tivi.",
      "Khi vượt 60% chặng đường, thử thách chuyển sang Pha Nước Rút đòi hỏi cả lớp tập trung cao độ.",
    ],
    proTip: "Vai trò Hỗ Trợ giúp nâng mặt bằng điểm cả lớp để không bạn nào bị bỏ lại phía sau ở đề khó!",
  },
  farm: {
    mode: "farm",
    icon: "🌱",
    name: "Tích Lũy Kiến Thức",
    shortName: "Tích Lũy Kiến Thức",
    badge: "CỦNG CỐ BÀI MỚI · LÃI KÉP",
    pedagogyFit: "Củng cố sau bài giảng · Rèn tính kiên trì & chính xác",
    tagline: "Mỗi câu đúng bồi đắp thành quả qua 4 bậc (Khởi Mầm ➔ Vững Gốc ➔ Kết Trái ➔ Mùa Vàng +1200đ), nhân đôi ở Chặng Thuận Lợi!",
    howToPlay: [
      "Trả lời đúng giúp mức tích lũy của em thăng 4 bậc liên tiếp (từ +120đ lên tới +1200đ).",
      "Em chủ động chọn: Chốt điểm an toàn ngay hoặc tích lũy tiếp chờ Chặng Nhân Đôi (×2 điểm chốt).",
      "Đạt Chuỗi 3 câu đúng liên tiếp được cấp Lá Chắn Bảo Toàn miễn phí giúp giữ vững bậc tích lũy.",
    ],
    proTip: "Kiên trì giải đúng 4 câu liên tiếp và chốt điểm đúng nhịp Nhân Đôi mang lại hiệu suất tối đa (+2400đ)!",
  },
  bomb: {
    mode: "bomb",
    icon: "⏱️",
    name: "Bản Lĩnh Phòng Thi",
    shortName: "Bản Lĩnh Phòng Thi",
    badge: "RÈN TÂM LÝ · QUẢN LÝ GIỜ",
    pedagogyFit: "Rèn tốc độ & tâm lý phòng thi · Tự động bảo vệ giờ câu VD–VDC",
    tagline: "3 Quyền Bảo Toàn ❤️❤️❤️, rèn phản xạ phân bổ thời gian qua 3 chặng (câu VD/VDC & Đúng-Sai luôn được giữ đủ giờ làm nháp).",
    howToPlay: [
      "Mỗi học sinh có 3 Quyền Bảo Toàn; trả lời sai hoặc quá giờ sẽ giảm 1 quyền.",
      "Ở các câu cơ bản, nhịp đồng hồ tăng dần qua từng chặng; riêng câu VD/VDC luôn được bảo vệ đủ thời gian suy nghĩ.",
      "Giải đúng liên tiếp 3 câu được khôi phục +1 Quyền Bảo Toàn để duy trì vị thế đến cuối bài.",
    ],
    proTip: "Phân bổ thời gian tỉnh táo như trong phòng thi thật: câu nhận biết chốt gọn, câu vận dụng nháp chắc!",
  },
  tower_defense: {
    mode: "tower_defense",
    icon: "🛡️",
    name: "Vượt Chướng Ngại Vật",
    shortName: "Vượt Chướng Ngại Vật",
    badge: "PHÒNG TUYẾN LỚP HỌC",
    pedagogyFit: "Ôn tập đồng đều cả lớp · Nâng cao trách nhiệm tập thể",
    tagline: "Mỗi câu đúng nâng cấp Lá Chắn Tri Thức (Cấp 1➔4) bảo vệ Điểm Bền Vững 1000 HP của tập thể lớp qua từng đợt thử thách!",
    howToPlay: [
      "Chọn hướng chuyên sâu ở Phòng chờ: ❄️ Điều Hòa (giảm mất điểm tập thể), 🔥 Bứt Phá (+25đ), ⚡ Tinh Thông (+35đ khi giải nhanh).",
      "Mỗi câu đúng nâng cấp Lá Chắn cá nhân từ Cấp 1 lên Cấp 4; câu bỏ trống hoặc sai làm hao hụt Điểm Bền Vững của lớp.",
      "Cả lớp đạt mục tiêu xuất sắc khi bảo toàn Điểm Bền Vững trên 0 sau toàn bộ đề thi.",
    ],
    proTip: "Tinh thần tập thể là chìa khóa: nhóm học khá chọn hệ ❄️ Điều Hòa sẽ giảm tới 60% rủi ro mất điểm cho cả lớp!",
  },
  gold_miner: {
    mode: "gold_miner",
    icon: "💎",
    name: "Chinh Phục Đỉnh Cao",
    shortName: "Chinh Phục Đỉnh Cao",
    badge: "TĂNG TỐC · ĐỊNH TÂM",
    pedagogyFit: "Luyện tập 15 phút giữa tiết · Tạo hứng khởi tức thì",
    tagline: "Giải đúng câu Toán mở quyền Định Tâm ngắm mốc thưởng Kim Cương (+500đ) trong 2 giây — vừa rèn Toán vừa rèn sự điềm tĩnh!",
    howToPlay: [
      "Chỉ khi giải đúng câu Toán, em mới nhận được 1 lượt bấm Định Tâm nhận thưởng.",
      "Quan sát kim chỉ hướng và chạm đúng vạch trung tâm 💎 (+500đ) trong 1 nhịp duy nhất.",
      "Ngay sau 1 giây chốt thưởng, màn hình quay lại sẵn sàng cho câu Toán tiếp theo không gây xao nhãng.",
    ],
    proTip: "Giữ nhịp thở bình tĩnh sau khi giải xong câu Toán để chạm trúng tâm +500đ!",
  },
  cyber_gates: {
    mode: "cyber_gates",
    icon: "🔐",
    name: "Giải Mã 5 Chuyên Đề",
    shortName: "Giải Mã Chuyên Đề",
    badge: "TÌNH HUỐNG THỰC TẾ",
    pedagogyFit: "Toán thực tế & tư duy mô hình hóa",
    tagline: "Mở khóa 5 mốc kiến thức qua chuỗi bài toán thực tiễn có gợi ý từng bước.",
    howToPlay: [
      "Đọc bài toán thực tế và mở Gợi Ý Tư Duy nếu cần định hướng công thức.",
      "Hoàn thành từng mốc để thu thập trọn bộ 5 Chứng Nhận Chuyên Đề.",
    ],
    proTip: "Tận dụng khung Gợi Ý Tư Duy ở các bài toán mô hình hóa thực tế dài.",
  },
  error_detective: {
    mode: "error_detective",
    icon: "🔍",
    name: "Thám Tử Sai Lầm",
    shortName: "Thám Tử Sai Lầm",
    badge: "SOI LỖI · BẪY TOÁN HỌC",
    pedagogyFit: "Hình thành kiến thức & Luyện tập · Tránh lỗi sai kinh điển",
    tagline: "Phát hiện lỗi sai kinh điển (điều kiện xác định, đổi dấu, công thức đạo hàm/nguyên hàm) — thưởng cao cho độ chính xác!",
    howToPlay: [
      "Đọc kỹ từng bước lập luận hoặc 4 phương án để phát hiện đúng điểm gài bẫy.",
      "Chế độ ưu tiên độ chính xác (+150đ cơ bản, thưởng chuỗi +40đ) thay vì bấm vội.",
      "Sau mỗi câu, Giáo viên chốt ngay lỗi sai hay gặp nhất trên Tivi để cả lớp ghi nhớ.",
    ],
    proTip: "Kiểm tra điều kiện xác định và dấu bất đẳng thức trước khi chọn đáp án!",
  },
  math_match: {
    mode: "math_match",
    icon: "🧩",
    name: "Ghép Đôi Toán Học",
    shortName: "Ghép Đôi Toán Học",
    badge: "KHỞI ĐỘNG · TRỰC QUAN",
    pedagogyFit: "Khởi động & Hình thành kiến thức · Hàm số ↔ Đồ thị / Công thức",
    tagline: "Phản xạ ghép nhanh Hàm số ↔ Đồ thị, Nguyên hàm ↔ Đạo hàm, Mặt phẳng ↔ Vectơ pháp tuyến với thưởng tốc độ cao.",
    howToPlay: [
      "Nhận diện nhanh cặp tương ứng giữa đề bài (đồ thị/bảng biến thiên/công thức) và đáp án.",
      "Trả lời chính xác và nhanh tay để nhận tối đa +80đ thưởng tốc độ mỗi câu.",
      "Giữ chuỗi đúng liên tiếp để nhân điểm ghép đôi trên bảng xếp hạng Tivi.",
    ],
    proTip: "Nhìn dáng đồ thị, tiệm cận và giao điểm trục tung để ghép đôi trong 5 giây!",
  },
  step_ladder: {
    mode: "step_ladder",
    icon: "🪜",
    name: "Nấc Thang Tư Duy",
    shortName: "Nấc Thang Tư Duy",
    badge: "PHÂN HÓA · TỪNG BƯỚC",
    pedagogyFit: "Luyện tập – Vận dụng phân hóa · NB → TH → VD",
    tagline: "Leo từng nấc từ Nhận biết → Thông hiểu → Vận dụng: học sinh yếu vững điểm bậc dưới, học sinh khá bứt phá đỉnh cao!",
    howToPlay: [
      "Mỗi câu giải đúng giúp em leo thêm 1 bậc trên Thang Tư Duy (Mốc 1 → Mốc 2 → Đỉnh Cao).",
      "Trả lời sai không bị trừ điểm — chỉ dừng lại ở bậc hiện tại để củng cố chắc chắn.",
      "Chuỗi đúng liên tiếp cộng thưởng leo thang mạnh (+50đ/bậc) giúp bứt phá ở các câu Vận dụng.",
    ],
    proTip: "Chắc chắn từng bậc cơ bản trước khi tăng tốc ở nhóm câu Vận dụng!",
  },
  tf_court: {
    mode: "tf_court",
    icon: "⚖️",
    name: "Tòa Án Đúng – Sai",
    shortName: "Tòa Án Đúng – Sai",
    badge: "PHẦN II BGD 2025",
    pedagogyFit: "Chuyên biệt 4 mệnh đề a, b, c, d · Thang lũy tiến BGD 2025",
    tagline: "Đấu trường phán quyết 4 mệnh đề Đúng/Sai chuẩn đề thi TN THPT 2025 (0,1 → 0,25 → 0,5 → 1,0đ), rèn tư duy phản biện từng ý!",
    howToPlay: [
      "Phán quyết cẩn thận từng mệnh đề a, b, c, d là Đúng hay Sai (90 giây/câu).",
      "Điểm câu Đúng/Sai tính theo chuẩn lũy tiến BGD 2025: đúng 4/4 ý đạt trọn điểm tuyệt đối!",
      "Khi công bố đáp án trên Tivi, cả lớp cùng đối chiếu từng ý đúng/sai để sửa lỗ hổng kiến thức.",
    ],
    proTip: "Chỉ cần sai 1 ý sẽ mất nửa số điểm — hãy kiểm tra kỹ phản ví dụ cho mỗi mệnh đề!",
  },
  review_train: {
    mode: "review_train",
    icon: "🚂",
    name: "Chuyến Tàu Ôn Tập",
    shortName: "Chuyến Tàu Ôn Tập",
    badge: "CHIẾU TIVI · 8 GA ÔN TẬP",
    pedagogyFit: "Tổng ôn chương / Dự giờ · Cả lớp cùng đẩy tàu về đích",
    tagline: "Đoàn tàu Tri Thức vượt 8 ga hành trình trên Tivi! Mỗi câu cả lớp trả lời đúng giúp tàu tiến thêm km, kèm Nhịp Dừng Sư Phạm để GV chốt bài.",
    howToPlay: [
      "Cả lớp (cá nhân hoặc 4 Tổ) cùng giải từng câu Toán để đẩy Chuyến Tàu vượt 8 ga từ Khởi Hành đến Về Đích.",
      "Mỗi câu đúng cộng km cho đoàn tàu chung của lớp; khi công bố đáp án, Tivi hiện Nhịp Dừng Sư Phạm để Thầy/Cô giảng nhanh lỗi sai.",
      "Phù hợp cả chế độ 4 Tổ trên Tivi (0 thiết bị HS) lẫn điện thoại cá nhân.",
    ],
    proTip: "Dùng rất mượt cho tiết ôn tập chương hoặc tiết thao giảng — học sinh vừa hào hứng vừa có nhịp dừng chốt kiến thức!",
  },
};

export const POWERUP_INFO: Record<
  RushPowerUpKind,
  { icon: string; name: string; desc: string }
> = {
  double: {
    icon: "⚡",
    name: "Nhân Đôi ×2",
    desc: "Nhân đôi số điểm nhận được ở câu trả lời đúng tiếp theo.",
  },
  shield: {
    icon: "🛡️",
    name: "Lá Chắn Bảo Toàn",
    desc: "Bảo vệ điểm số của em trước mọi biến động trong trận.",
  },
  steal_15: {
    icon: "🎯",
    name: "Bứt Tốc Nhóm Đầu",
    desc: "Rút ngắn khoảng cách điểm với vị trí dẫn đầu (hoặc +150đ ở chế độ Công Bằng).",
  },
  freeze: {
    icon: "❄️",
    name: "Nhịp Dừng Chiến Thuật",
    desc: "Tạo lợi thế nhịp độ 5 giây (hoặc kích hoạt Nhân Đôi ở chế độ Công Bằng).",
  },
};

export function getGameCatalogItem(mode?: string | null): GameCatalogItem {
  if (mode && mode in GAME_CATALOG) {
    return GAME_CATALOG[mode as GameMode];
  }
  return GAME_CATALOG.race;
}

export interface ExamGameRecommendation {
  recommendedMode: GameMode;
  recommendedPacing: GamePacingMode;
  recommendedFairPlay: boolean;
  hardCount: number;
  tfCount: number;
  reason: string;
}

/**
 * Analyzes an exam's question levels & types to recommend the optimal THPT academic stage,
 * pacing mode, and Fair-Play setting so teachers never accidentally rush VD/VDC math problems.
 */
export function recommendStageForExam(questions: Question[] = []): ExamGameRecommendation {
  const playable = questions.filter((q) => q.type !== "essay");
  const total = playable.length || 1;
  const hardCount = playable.filter((q) => q.level === "VD" || q.level === "VDC").length;
  const tfCount = playable.filter((q) => q.type === "true_false").length;
  const hardRatio = (hardCount + tfCount) / total;

  if (hardCount >= 3 || hardRatio >= 0.35) {
    return {
      recommendedMode: "arena",
      recommendedPacing: "untimed",
      recommendedFairPlay: true,
      hardCount,
      tfCount,
      reason: `Đề có ${hardCount} câu VD/VDC và ${tfCount} câu Đúng/Sai — nên dùng "⚔️ Hợp Lực Chinh Phục" + Nhịp Không đếm ngược + Công Bằng Học Thuật để học sinh nháp sâu.`,
    };
  }

  if (tfCount >= 2 || total >= 12) {
    return {
      recommendedMode: "golden_bell",
      recommendedPacing: "synchronized",
      recommendedFairPlay: true,
      hardCount,
      tfCount,
      reason: `Đề tổng ôn ${playable.length} câu (${tfCount} câu Đúng/Sai) — hợp nhất với "🔔 Đấu Trường 100" Đồng bộ từng câu để Thầy/Cô chốt lời giải trực tiếp.`,
    };
  }

  return {
    recommendedMode: "race",
    recommendedPacing: "synchronized",
    recommendedFairPlay: false,
    hardCount,
    tfCount,
    reason: `Đề gọn ${playable.length} câu nền tảng — rất hợp bật "🏁 Khởi Động Tốc Độ" hoặc "🛡️ Vượt Chướng Ngại Vật" để khuấy động cả lớp!`,
  };
}
