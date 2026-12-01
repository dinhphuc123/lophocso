import type { GameMode, RushPowerUpKind } from "./game-store";

export interface GameCatalogItem {
  mode: GameMode;
  icon: string;
  name: string;
  shortName: string;
  badge: string;
  tagline: string;
  howToPlay: string[];
  proTip: string;
}

export const GAME_CATALOG: Record<GameMode, GameCatalogItem> = {
  race: {
    mode: "race",
    icon: "🏎️",
    name: "Tốc Độ F1 — Đường Đua Tri Thức",
    shortName: "Tốc Độ F1",
    badge: "TỐC ĐỘ F1",
    tagline: "Đường đua 6 làn xe F1 trực tiếp trên Tivi. Trả lời đúng liên tiếp kích hoạt lửa Nitro tăng tốc vượt mặt!",
    howToPlay: [
      "Đọc câu hỏi trên Tivi hoặc điện thoại và bấm đáp án nhanh nhất có thể.",
      "Trả lời đúng càng nhanh, xe F1 càng tăng tốc mạnh và cộng điểm thưởng tốc độ.",
      "Đúng liên tiếp từ 2 câu trở lên sẽ kích hoạt Chuỗi Nitro (Streak) bứt phá lên Top 1.",
    ],
    proTip: "Đừng bấm vội khi chưa đọc kỹ đề — giữ chuỗi đúng liên tiếp giúp vượt mặt nhanh hơn nhiều!",
  },
  golden_bell: {
    mode: "golden_bell",
    icon: "🔔",
    name: "Rung Chuông Vàng — Sàn Đấu Sinh Tồn",
    shortName: "Rung Chuông Vàng",
    badge: "CÓ PHAO CỨU TRỢ",
    tagline: "Sàn đấu 50 ghế theo STT lớp. Trả lời sai tạm rời sàn, thầy/cô có thể tung Phao Cứu Trợ hồi sinh cả lớp!",
    howToPlay: [
      "Mỗi học sinh bắt đầu với 1 mạng sống trên sàn đấu 50 ghế.",
      "Trả lời đúng để trụ lại vòng tiếp theo; trả lời sai sẽ chuyển sang chế độ Khán giả luyện tập.",
      "Khi nhiều bạn rời sàn, thầy/cô có thể bấm nút Phao Cứu Trợ để hồi sinh toàn bộ lớp!",
    ],
    proTip: "Ngay cả khi tạm rời sàn, em vẫn có thể bấm thử đáp án ở chế độ Khán giả để sẵn sàng khi được cứu trợ.",
  },
  mystery_box: {
    mode: "mystery_box",
    icon: "🎁",
    name: "Kho Báu Bí Ẩn — Lật Kèo Đổi Điểm",
    shortName: "Kho Báu Bí Ẩn",
    badge: "LẬT KÈO BẤT NGỜ",
    tagline: "Trả lời đúng để mở Hộp Kho Báu: +300đ, Nhân đôi, Khiên bảo vệ, Cướp 25% hoặc Đổi điểm đầy kịch tính!",
    howToPlay: [
      "Mỗi câu trả lời đúng tặng em 1 lượt mở Hộp Kho Báu bí mật ngay trên màn hình.",
      "Bên trong hộp có thể là điểm thưởng lớn (+200, +300), Nhân đôi câu sau, Khiên bảo vệ hoặc Cướp điểm.",
      "Cẩn thận với Hộp Bom (-20% điểm) — nếu đang có Khiên, em sẽ tự động chặn được Bom và Cướp điểm!",
    ],
    proTip: "Chưa đến câu cuối cùng thì chưa ai chắc chắn thắng — hãy giữ vững tinh thần để lật kèo!",
  },
  arena: {
    mode: "arena",
    icon: "⚔️",
    name: "Đại Chiến Boss — Hợp Sức Cả Lớp",
    shortName: "Đại Chiến Boss",
    badge: "HỢP SỨC CẢ LỚP",
    tagline: "Cả lớp cùng tung đòn tấn công Boss Toán Học trên Tivi. Ai gây sát thương lớn nhất sẽ trở thành MVP!",
    howToPlay: [
      "Mỗi câu trả lời đúng của bất kỳ thành viên nào đều tung đòn trừ máu Boss trên Tivi.",
      "Máu Boss tự động cân bằng theo sĩ số lớp để cả lớp phối hợp hạ gục trước khi hết câu hỏi.",
      "Học sinh gây tổng sát thương (điểm số) cao nhất sẽ được vinh danh MVP toàn lớp.",
    ],
    proTip: "Càng nhiều bạn trả lời đúng cùng lúc, đòn Combo cả lớp càng mạnh để hạ Boss thật nhanh!",
  },
  bomb: {
    mode: "bomb",
    icon: "💣",
    name: "Gỡ Bom Hẹn Giờ",
    shortName: "Gỡ Bom",
    badge: "3 MẠNG SỐNG",
    tagline: "Bảo toàn 3 trái tim qua từng câu hỏi Toán đầy áp lực.",
    howToPlay: [
      "Mỗi học sinh có 3 trái tim sinh mạng.",
      "Trả lời sai hoặc hết giờ sẽ mất 1 trái tim.",
      "Giữ vững trái tim và tích điểm cao nhất đến câu cuối cùng.",
    ],
    proTip: "Ưu tiên độ chính xác trước tốc độ để bảo toàn cả 3 trái tim!",
  },
  cyber_gates: {
    mode: "cyber_gates",
    icon: "🛡️",
    name: "Giải Mã 5 Cổng An Ninh Số",
    shortName: "5 Cổng An Ninh",
    badge: "KHÁM PHÁ",
    tagline: "Mở khóa 5 khiên bảo vệ qua các tình huống thực tế.",
    howToPlay: [
      "Đọc tình huống và dùng Kính Lúp Manh Mối nếu cần gợi ý.",
      "Trả lời đúng từng cổng để mở khóa đủ 5 Khiên An Ninh.",
    ],
    proTip: "Bấm nút Kính Lúp Manh Mối khi gặp câu hỏi tình huống khó.",
  },
  farm: {
    mode: "farm",
    icon: "🌾",
    name: "Nông Trại Tri Thức — Mùa Vàng Bội Thu",
    shortName: "Nông Trại Tri Thức",
    badge: "NUÔI CÂY ×10 LÃI",
    tagline: "Trả lời đúng giúp cây lớn qua 4 cấp (Mầm ➔ Lúa Vàng ➔ Dâu Tây ➔ Táo Kim Cương), canh Mưa Vàng ×2 để thu hoạch bùng nổ!",
    howToPlay: [
      "Mỗi câu trả lời đúng giúp nông sản trên ruộng tiến hóa lên cấp cao hơn (giá trị tăng gấp 10 lần từ +120đ lên +1200đ).",
      "Em tự quyết định chiến thuật: Thu hoạch ăn chắc ngay hoặc nuôi tiếp chờ 🌧️ Mưa Vàng Phù Sa (nhân ×2 tiền thu hoạch)!",
      "Dựng 🎎 Bù Nhìn Bảo Vệ (150đ hoặc miễn phí khi đạt Chuỗi ×3) để chặn đứng 🦗 Bão Châu Chấu bảo vệ mùa màng.",
    ],
    proTip: "Giữ cây lên Táo Kim Cương (+1200đ) và thu hoạch đúng lúc Mưa Vàng Phù Sa sẽ mang về +2400đ chỉ trong 1 cú chạm!",
  },
};

export const POWERUP_INFO: Record<
  RushPowerUpKind,
  { icon: string; name: string; desc: string }
> = {
  double: {
    icon: "⚡",
    name: "Nhân Đôi x2",
    desc: "Nhân đôi số điểm nhận được ở câu trả lời đúng tiếp theo.",
  },
  shield: {
    icon: "🛡️",
    name: "Khiên Bảo Vệ",
    desc: "Chặn 1 lần bị cướp điểm hoặc dính hiệu ứng xấu từ đối thủ.",
  },
  steal_15: {
    icon: "🏴‍☠️",
    name: "Cướp 15% Điểm",
    desc: "Lấy ngay 15% điểm của người đang dẫn đầu bảng xếp hạng.",
  },
  freeze: {
    icon: "❄️",
    name: "Đóng Băng",
    desc: "Làm chậm đối thủ dẫn đầu trong vài giây để em bứt tốc vượt lên.",
  },
};

export function getGameCatalogItem(mode?: string | null): GameCatalogItem {
  if (mode && mode in GAME_CATALOG) {
    return GAME_CATALOG[mode as GameMode];
  }
  return GAME_CATALOG.race;
}
