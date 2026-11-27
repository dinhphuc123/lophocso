# Capability Map: Lớp Học Số — Thực Chiến V1

Bản nâng cấp V1 gồm **5 năng lực (capabilities)** độc lập, kiểm thử được từng phần và sắp xếp theo chiều phụ thuộc một chiều rõ ràng:

| Module ID | Trách nhiệm chính (Responsibility) | Phụ thuộc (Depends on) |
| :--- | :--- | :--- |
| `security-and-schema` | Khóa RLS Supabase (`service_role` only), băm mật khẩu `PBKDF2`, mã hóa `gemini_api_key`, chuẩn hóa Schema V1 (`classes`, `exam_attempts`, `game_rooms`, `question_bank`, `game_leaderboards`) và lưu bền vững phiên thi trên Serverless (`tab_switches`, chống nộp trùng). | — |
| `roster-and-gradebook` | Định danh học sinh thống nhất (`STT 01–50` + `PIN 4 số` + nhớ phiên 1 chạm trên điện thoại); cổng vào thi Online theo Lớp/STT/PIN; Sổ điểm khớp theo `(class, stt)` và Báo cáo phổ điểm đếm 4 mức thật 100%. | `security-and-schema` |
| `authoring-bank-ai` | Lưu thời gian câu hỏi `timeLimitSec` thông minh (`NB 30s / TH 60s / VD 90s / VDC & TF 120s`, đọc tag `[90s]` từ Word); đẩy ảnh `.docx` lên Supabase Storage (`exam-assets`); nhúng hình vào `.pptx`; Ngân hàng câu hỏi cá nhân & trợ lý Gemini AI. | `security-and-schema` |
| `vision-omr-plickers` | Bộ mã ArUco 50 thẻ không đụng độ xoay + thuật toán quét đa thẻ đồng thời trên khung hình camera; mẫu phiếu A4 OMR có 4 mốc định vị góc + pipeline Homography chấm thật `< 200ms/tờ` trên trình duyệt. | `roster-and-gradebook` |
| `classroom-gamification-v2` | 4 hình thức chơi (*Đấu Tổ Tivi*, *Plickers 50 mã*, *Live PIN 2 nhịp độ: Đồng bộ & Blooket Rush*, *Tự Luyện 24/7 leo Bảng Vàng*); điều khiển đồng hồ trực tiếp trên Tivi (`Pause / +15s / +30s / ∞`); 5 sân khấu THPT hoạt họa thật + khui Hộp Bí Mật & xem `[HDG]` trên điện thoại; 5 game *Math Arcade* KaTeX động (gỡ 10 game Tiểu học) & thưởng thẳng Sao ĐGTX chống cày ảo. | `roster-and-gradebook`, `authoring-bank-ai` |

**Thứ tự xây dựng (Build Order):**
`security-and-schema` → `roster-and-gradebook` & `authoring-bank-ai` → `vision-omr-plickers` & `classroom-gamification-v2`
