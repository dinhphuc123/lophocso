# Statement of Intent: Nâng Cấp Thực Chiến Lớp Học Số (V1)

- **Trạng thái:** Đã xác nhận toàn diện (Confirmed — Hệ thống Lõi + Phân hệ Game & Điện thoại + Thời gian Linh hoạt)
- **Ngày cập nhật:** 2026-11-27
- **Phiên bản mục tiêu:** `1.0.0` (từ nền `0.6.1`)

## 1. Tuyên bố Ý định Thống nhất (Confirmed Intent)

- **Outcome (Mục tiêu đầu ra):** Biến `lophocso` thành nền tảng dạy học, khảo thí & game hóa Toán THPT thực chiến khép kín, đồng bộ 1 danh sách học sinh duy nhất (`Lớp + #STT 01–50 + PIN 4 số + Linh vật`) xuyên suốt:
  1. **Trên lớp không điện thoại:** Trình chiếu tương tác, Đấu Tổ trực tiếp trên Tivi, Quét đa thẻ Plickers 50 mã và Chấm phiếu giấy A4 OMR thật bằng camera (`< 0.2s/tờ`).
  2. **Trên điện thoại học sinh (ở nhà hoặc tiết ôn tập mở):** Làm bài kiểm tra Online, Đấu Live PIN 2 nhịp độ (*Đồng bộ từng câu* hoặc *Đua tự do theo phút kiểu Blooket*), và **Game Tự Luyện 24/7 leo Bảng Vàng Kỷ Lục Lớp**.
  3. **Quản trị thông minh:** Làm chủ hoàn toàn thời gian từng câu Toán (trước & ngay trong trận), Ngân hàng câu hỏi tự tích lũy có trợ lý Gemini AI, và quy đổi điểm thưởng sạch sẽ vào **Quỹ Sao ĐGTX**.
- **User (Người dùng):** Cá nhân 1 giáo viên THPT (môn Toán khối 10–11–12) và học sinh các lớp thầy/cô trực tiếp giảng dạy.
- **Why now (Lý do thực hiện):** Xử lý triệt để các điểm nghẽn hiện tại: đứt gãy định danh học sinh, OMR & phổ điểm dùng hàm giả lập (`Math.random()`, chia cứng `60/40`), giới hạn 40 thẻ ArUco thiếu sĩ số, khóa phòng game khi thiếu điện thoại, thời gian câu hỏi cứng nhắc `15–30s` khiến câu Toán vận dụng/Đúng-Sai bị khoanh bừa, 5/7 chế độ game chỉ có chữ tĩnh, thiếu chế độ tự chơi 24/7 trên điện thoại, lẫn 10 game Tiểu học *Hạt Mầm*, đẻ cột đề thi rác khi thưởng điểm, và lỗ hổng tắt RLS trên Supabase.
- **Success (Tiêu chí thành công):**
  1. **Định danh 1 chạm & Phổ điểm thật 100%:** Mỗi học sinh có `STT (01–50)` + `PIN 4 số` (nhớ phiên đăng nhập trên điện thoại cho cả Thi & Game); chấm OMR, quét Plickers, thi Online hay thưởng Game đều tự động khớp đúng dòng học sinh trong Sổ điểm.
  2. **Thị giác máy tính thật trên trình duyệt:** Chấm phiếu A4 OMR dưới `0.2s/tờ` bằng 4 mốc góc + Homography; quét đồng thời nhiều thẻ Plickers (50 mã) trong một khung hình camera.
  3. **Học liệu, Storage & Gemini AI:** Ảnh `.docx` lưu trên **Supabase Storage**, giữ nguyên hình đồ thị khi xuất `.pptx`, tự động gom câu hỏi vào **Ngân hàng câu hỏi cá nhân**, và tích hợp tùy chọn **Gemini API Key** (giải chi tiết `[HDG]`, sinh câu tương tự đổi số liệu, gắn chuyên đề Toán 10–11–12).
  4. **Hệ sinh thái Game THPT & Điện thoại 24/7:**
     - **4 Hình thức chơi:** *Đấu Tổ Tivi*, *Lớp học Plickers 50 mã*, *Đấu Live PIN điện thoại* (Đồng bộ từng câu hoặc Đua tự do Blooket), và *Game Tự Luyện 24/7 ở nhà* kèm **Bảng Vàng Lớp**.
     - **5 Sân khấu Đấu trường THPT hoạt họa thật:** *Rung Chuông Vàng* (sàn 50 ghế + Phao Cứu Trợ), *Đường Đua F1* (xe chạy nhiều làn + Nitro), *Hộp Bí Mật Chiến Thuật* (tự tay chạm khui hộp / cướp điểm ngay trên điện thoại), *Đấu Boss RPG*, *Mật Vụ 5 Cánh Cổng* — hiện **Lời giải `[HDG]` (KaTeX)** ngay trên điện thoại sau mỗi câu.
     - **Math Arcade chuẩn Toán THPT:** Gỡ bỏ 10 game Tiểu học; nâng cấp 5 game phản xạ (*Đoán Đồ Thị, Đọc Bảng Biến Thiên, Vòng Tròn Lượng Giác, Vectơ Oxyz, Đạo Hàm - Nguyên Hàm*) chuẩn KaTeX + đồ thị SVG động, hỗ trợ Đấu 2 Đội trên Tivi & Đua Top trên điện thoại.
     - **Kiểm soát Thời gian Toàn diện:** Tự gán thông minh (`NB: 30s`, `TH: 60s`, `VD: 90s`, `VDC / Đúng-Sai: 120s`, đọc nhãn `[90s]` từ Word), sửa riêng từng câu hoặc chỉnh đồng loạt khi Soạn đề / Tạo phòng Game, chọn tổng phút (`3–15p`) cho Blooket Rush, chế độ `∞ Không giới hạn giờ`, và nút trực tiếp trên Tivi Host (**`⏸️ Tạm dừng`**, **`+15s`**, **`+30s`**) đồng bộ tức thì xuống điện thoại học sinh.
     - **Thưởng Sao ĐGTX chống cày ảo:** Xóa cơ chế đẻ cột đề thi rác; cộng thẳng vào Quỹ Sao ĐGTX (chế độ Tự Luyện 24/7 chỉ tự thưởng `+1 Sao` lần đầu đạt $\ge 80\%$ trên mỗi đề).
  5. **Bảo mật & Chống gian lận Serverless:** Bật RLS toàn bộ bảng (`SUPABASE_SERVICE_ROLE_KEY`), băm mật khẩu `PBKDF2`, chặn mật khẩu mặc định trên production, lưu bền vững `exam_attempts` + `tab_switches` và chống nộp trùng trên DB.
- **Constraint (Ràng buộc cứng):** Tốc độ 60fps trên Tivi/điện thoại bằng SVG/CSS/Canvas + Web Audio thuần, nằm gọn trong gói miễn phí của **Vercel + Supabase** (500MB PostgreSQL + 1GB Storage), không bắt buộc phí API bên ngoài cho luồng dạy học hàng ngày.
- **Out of scope (Ngoài phạm vi V1):**
  - Không làm đa tài khoản giáo viên / phân quyền Tổ bộ môn / thu phí SaaS.
  - Không cưỡng bức Fullscreen hay tự động thu bài khi học sinh lỡ thoát màn hình điện thoại.
  - Không giữ và không bảo trì 10 mini-game Tiểu học (*Hạt Mầm*), không cho đặt biệt danh ẩn danh lộn xộn trong lớp chính khóa, không cộng dồn Sao khi cày lặp lại cùng một đề ở nhà, không làm game di chuyển thế giới mở 3D.
