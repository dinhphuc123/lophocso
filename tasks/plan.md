# Implementation Plan: Nâng Cấp Thực Chiến Lớp Học Số (V1)

Source spec: `spec/SPEC-upgrade-v1.md`  
Capability map: `spec/capability-map.md`  
Task checklist: `tasks/todo.md`

## 1. Tổng quan Kế hoạch
Kế hoạch triển khai chia toàn bộ bản nâng cấp V1 thành **5 giai đoạn (15 lát cắt dọc - vertical slices)** bám chặt theo đồ thị phụ thuộc:
1. **Phase 1 (`security-and-schema`):** Khóa chặt bảo mật RLS, `PBKDF2`, `AES-GCM`, Schema DB 8 bảng và phiên làm bài bền vững trên Serverless.
2. **Phase 2 (`roster-and-gradebook`):** Định danh học sinh thống nhất (`STT 01–50` + `PIN 4 số` + phiên đăng nhập 1 chạm trên điện thoại) và Báo cáo phổ điểm thật 100%.
3. **Phase 3 (`authoring-bank-ai`):** Gán thời gian thông minh `timeLimitSec` cho câu Toán, lưu ảnh `.docx` lên Supabase Storage, nhúng hình vào `.pptx`, Ngân hàng câu hỏi & trợ lý Gemini AI.
4. **Phase 4 (`vision-omr-plickers`):** Plickers 50 mã ArUco quét đa thẻ đồng thời & Chấm phiếu giấy A4 OMR thật bằng Homography `< 0.2s/tờ`.
5. **Phase 5 (`classroom-gamification-v2`):** Hệ sinh thái Game THPT đa phương thức (*Đấu Tổ Tivi, Plickers, Live PIN Đồng bộ & Blooket Rush, Tự Luyện 24/7 Bảng Vàng*), điều khiển đồng hồ trực tiếp trên Tivi (`Pause / +15s / +30s / ∞`), 5 sân khấu hoạt họa thật, 5 game *Math Arcade* đồ thị động chuẩn KaTeX (gỡ 10 game Tiểu học) và thưởng thẳng Sao ĐGTX chống cày ảo.

## 2. Các Quyết định Kiến trúc Trọng tâm
1. **Đồng hồ Game điều khiển bởi Server Timestamp + Offset:** Mỗi câu hỏi có `timeLimitSec` riêng (ưu tiên `question.timeLimitSec` → fallback thông minh theo `level` và `type`: `NB=30s`, `TH=60s`, `VD=90s`, `VDC/TF=120s`, hoặc `0` khi bật chế độ `untimed`). Khi giáo viên bấm `Pause`, server ghi `pausedRemainingMs`; khi bấm `Resume` hoặc `+15s / +30s`, server cập nhật mốc đích và phát SSE ngay lập tức để mọi máy khách đồng bộ mượt mà.
2. **Kiến trúc 1 Engine — 4 Kịch bản Chơi:** Mở rộng `GameRoom` với `controlMode` (`'tv_teams' | 'plickers_class' | 'mobile_pin'`) và `pacingMode` (`'synchronized' | 'rush' | 'untimed'`). Ở chế độ `rush` (Blooket), mỗi học sinh có con trỏ câu hỏi hoán vị riêng trên điện thoại trong khoảng `rushDurationSec` (`180s..900s`), trả lời đúng được mở sự kiện `MysteryBoxEffect` ngay trên điện thoại và cập nhật đường đua trực tiếp trên Tivi.
3. **Game Tự Luyện 24/7 & Chống Cày Sao Ảo (`game_leaderboards`):** Chạy bất đồng bộ không tốn kết nối SSE giữ phòng; lưu kỷ lục cao nhất `(best_score, best_accuracy, best_time_ms)` theo `(target_id, class_name, student_stt)`. Cờ `star_rewarded` đảm bảo mỗi học sinh chỉ tự nhận `+1 Sao ĐGTX` đúng 1 lần đầu tiên đạt $\ge 80\%$ trên mỗi đề/game, trong khi vẫn thoải mái chơi lại để phá kỷ lục Bảng Vàng.
4. **Tọa độ OMR nguồn đơn & 50 mã ArUco khoảng cách Hamming xoay $\ge 3$:** Đảm bảo độ chính xác quang học cho lớp học thực tế tới 50 học sinh mà không tốn chi phí API.

## 3. Lộ trình Tác vụ & Điểm kiểm tra (Phases & Checkpoints)

### Phase 1: Bảo mật, Schema DB V1 & Phiên thi Bền vững (`security-and-schema`)
- **Task 1:** `PBKDF2` password hashing + `AES-256-GCM` cho Gemini Key + chặn mật khẩu mặc định `"giaovien"` trên production.
- **Task 2:** Chuẩn hóa `supabase/schema.sql` V1 (8 bảng bật RLS), cập nhật `SqlFixModal.tsx` và chuyển `SupabaseRoomAdapter` sang bảng `game_rooms`.
- **Task 3:** Đồng bộ `exam_attempts` + `tab_switches` + chống nộp bài trùng trên Supabase.
- **Checkpoint 1:** `npm run typecheck && npm test` xanh 100%.

### Phase 2: Định danh Học sinh 1 Chạm (STT + PIN) & Phổ điểm Thật (`roster-and-gradebook`)
- **Task 4:** Module `roster.ts` & giao diện Lớp học tự cấp `STT (01–50)` + `PIN 4 số`, kèm phiên đăng nhập học sinh lưu trên điện thoại (`lhs_student_session`).
- **Task 5:** Cổng vào Phòng thi Online theo Lớp/STT/PIN & hiển thị huy hiệu `tab_switches` trên trang Kết quả.
- **Task 6:** Xóa công thức giả `0.6 / 0.4` tại `/teacher/reports`, tính phổ điểm 4 mức thật & khớp Sổ điểm ưu tiên theo `STT`.
- **Checkpoint 2:** Chuỗi Lớp học → Đăng nhập 1 chạm → Thi Online → Sổ điểm & Báo cáo chạy chuẩn xác.

### Phase 3: Thời gian Câu hỏi, Supabase Storage, PPTX Hình & Gemini AI (`authoring-bank-ai`)
- **Task 7:** Bổ sung `timeLimitSec` thông minh (`30/60/90/120s`, đọc nhãn `[90s]` từ Word, chỉnh sửa ở Trình tạo/sửa đề) + đẩy ảnh `.docx` lên Supabase Storage & nhúng hình vào `.pptx`.
- **Task 8:** Ngân hàng câu hỏi tự động tích lũy (`/teacher/question-bank`) & nhận diện chuyên đề Toán 10–11–12 chuẩn GDPT 2018.
- **Task 9:** Cài đặt Gemini API Key & trợ lý AI trên trình soạn đề (Giải chi tiết `[HDG]`, Tạo câu tương tự đổi số, Gắn nhãn chuyên đề/mức độ).
- **Checkpoint 3:** Soạn đề có hình & thời gian câu → Lưu Storage & Ngân hàng → AI hỗ trợ → Xuất `.pptx` có hình.

### Phase 4: Thị giác Máy tính cho Plickers 50 Thẻ & OMR A4 (`vision-omr-plickers`)
- **Task 10:** Mở rộng `card-scanner.ts` lên **50 mã ArUco** không đụng độ xoay, `detectCardsInFrame()` quét đa thẻ đồng thời gắn đúng `STT + Họ tên` lớp học.
- **Task 11:** Pipeline `omr-layout.ts` & `omr-vision.ts` (4 mốc góc + Homography `< 0.2s/tờ`), xóa 100% `Math.random()` ở `/teacher/omr`.
- **Checkpoint 4:** Quét đa thẻ Plickers & chấm phiếu A4 OMR nghiêng phối cảnh đạt độ chính xác 100% trên bộ kiểm thử.

### Phase 5: Hệ Sinh Thái Game THPT, Điện Thoại 24/7 & Điều Khiển Thời Gian (`classroom-gamification-v2`)
- **Task 12:** Nâng cấp `GameRoomEngine` hỗ trợ 5 chế độ THPT (`golden_bell` có Phao Cứu Trợ, `race`, `mystery_box` Bamboozle, `arena`, `cyber_gates`), 3 `controlMode` (*Đấu Tổ Tivi*, *Plickers*, *Mobile PIN*), 2 `pacingMode` (*Đồng bộ* & *Blooket Rush*), và điều khiển đồng hồ trực tiếp (`Pause / Resume / +15s / +30s / ∞`).
- **Task 13:** Thiết kế lại màn hình Tạo phòng Game (bảng chỉnh nhanh thời gian từng câu/đồng loạt, chọn Tổ/Lớp, chọn nhịp độ) & Sân khấu Tivi Host hoạt họa thật cho cả 5 chế độ + thanh điều khiển đồng hồ trực tiếp + thưởng thẳng Sao ĐGTX.
- **Task 14:** Nâng cấp trải nghiệm Điện thoại Học sinh: màn hình `/play` đăng nhập 1 chạm + `/play/[pin]` tự tay khui *Hộp Bí Mật*/cướp điểm & đọc lời giải `[HDG]` KaTeX + xây dựng chế độ **Game Tự Luyện 24/7 (`/play/solo/[examId]`)** kèm **Bảng Vàng Kỷ Lục Lớp** và chống cày Sao ảo.
- **Task 15:** Gỡ bỏ 10 game Tiểu học *Hạt Mầm* & `@ts-nocheck`; xây dựng mới **5 game Math Arcade chuẩn Toán THPT** (*Đoán Đồ Thị, Đọc Bảng Biến Thiên, Vòng Tròn Lượng Giác, Vectơ Oxyz, Đạo Hàm - Nguyên Hàm*) với KaTeX + đồ thị SVG động, hỗ trợ cả **Đấu 2 Đội trên Tivi** và **Đua Top trên điện thoại**.
- **Checkpoint 5 (Hoàn tất V1):** `npm run lint && npm run typecheck && npm test && npm run build` thành công 100%.

## 4. Rủi ro & Giải pháp Giảm thiểu
| Rủi ro | Mức độ | Giải pháp giảm thiểu |
| :--- | :---: | :--- |
| Đồng hồ trên điện thoại học sinh bị trôi lệch khi giáo viên bấm `Pause` hoặc `+30s` nhiều lần | Trung bình | Server gửi kèm `remainingMs`, `isPaused` và `serverNow` ở mọi sự kiện SSE; client chỉ nội suy mượt giữa hai bản tin dựa trên `performance.now()` thay vì tự giữ mốc bắt đầu cố định. |
| Trong chế độ *Blooket Rush*, 40 học sinh gửi kết quả và cướp điểm liên tục gây tranh chấp dữ liệu | Cao | Tận dụng `withRoomLock(pin)` trong tiến trình kết hợp hàm gộp nguyên tử theo sự kiện điểm cộng/trừ trên Redis/Supabase đã kiểm chứng tải đồng thời. |
| Bóng đổ trên phiếu OMR A4 hoặc thẻ Plickers | Cao | Dùng ngưỡng thích nghi Integral Image cục bộ + kiểm tra biên độ tương phản tâm ô so với vành ngoài và đánh dấu màu vàng ô nghi ngờ để giáo viên chạm xác nhận. |
