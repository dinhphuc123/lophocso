# Task Breakdown: Nâng Cấp Thực Chiến Lớp Học Số (V1)

Mỗi tác vụ dưới đây là một lát cắt dọc (vertical slice) hoàn chỉnh, chạm tối đa ~5 file và đi kèm lệnh kiểm chứng tự động.

---

## Phase 1: Bảo mật, Schema DB V1 & Phiên thi Bền vững (`security-and-schema`)

### Task 1: Băm mật khẩu PBKDF2, mã hóa khóa Gemini & chặn mật khẩu mặc định Production
**Description:** Nâng cấp băm mật khẩu giáo viên sang `PBKDF2-SHA256` (100.000 vòng, salt ngẫu nhiên, tương thích ngược hash cũ), thêm mã hóa `AES-256-GCM` cho Gemini API Key, và khóa mật khẩu mặc định `"giaovien"` khi chạy `production`.

**Acceptance criteria:**
- [x] Mật khẩu lưu định dạng `pbkdf2$100000$<salt>$<hash>` và xác thực chính xác.
- [x] Mật khẩu mặc định `"giaovien"` bị từ chối khi `NODE_ENV === "production"` và chưa đặt mật khẩu.
- [x] Gemini API Key được mã hóa trước khi lưu và chỉ trả bản che (`AIza...xxxx`) ra API.

**Verification:**
- [x] Tests pass: `npx tsx --test tests/auth.test.ts tests/profile.test.ts`
- [x] Typecheck: `npm run typecheck`

**Dependencies:** None  
**Files likely touched:** `src/lib/auth.ts`, `src/lib/profile.ts`, `src/app/api/teacher/profile/route.ts`, `tests/auth.test.ts`, `tests/profile.test.ts`  
**Estimated scope:** Medium (5 files)

---

### Task 2: Chuẩn hóa Schema Supabase V1 (8 bảng bật RLS), SqlFixModal & Game Rooms Table
**Description:** Cập nhật `supabase/schema.sql` và `SqlFixModal.tsx` sang bật `ENABLE ROW LEVEL SECURITY` trên toàn bộ 8 bảng (`exams`, `classes`, `submissions`, `exam_attempts`, `game_rooms`, `teacher_profile`, `question_bank`, `game_leaderboards`), chỉ cấp quyền cho `service_role`, và chuyển `SupabaseRoomAdapter` sang dùng bảng `game_rooms` thay vì tạo `__room__*` trong `exams`.

**Acceptance criteria:**
- [x] Không còn `DISABLE ROW LEVEL SECURITY` hay `GRANT ALL ... TO anon` trong `schema.sql` và `SqlFixModal.tsx`.
- [x] `SupabaseRoomAdapter` đọc/ghi/xóa phòng game trên bảng `game_rooms` giữ nguyên cơ chế gộp `mergeRooms`.

**Verification:**
- [x] Tests pass: `npx tsx --test tests/redis-adapter.test.ts tests/game-concurrent.test.ts`
- [x] Typecheck: `npm run typecheck`

**Dependencies:** Task 1  
**Files likely touched:** `supabase/schema.sql`, `src/lib/supabase.ts`, `src/lib/redis-adapter.ts`, `src/components/SqlFixModal.tsx`, `tests/redis-adapter.test.ts`  
**Estimated scope:** Medium (5 files)

---

### Task 3: Lưu bền vững Phiên làm bài (`exam_attempts`), Chống nộp trùng & Log chuyển tab
**Description:** Đồng bộ `AttemptTracker` với bảng `exam_attempts` trên Supabase để không mất `startedAt` khi Serverless cold-start, chặn nộp trùng trên cả RAM và Supabase `submissions`, và lưu `tabSwitches` qua `/heartbeat` & `/submit`.

**Acceptance criteria:**
- [x] Học sinh đã nộp bài trên Supabase bị chặn `409` nếu cố nộp lại kể cả sau khi xóa RAM server.
- [x] `tabSwitches` được cập nhật qua `/heartbeat` và lưu vào `StudentSubmission.tabSwitches`.

**Verification:**
- [x] Tests pass: `npx tsx --test tests/attempts.test.ts`
- [x] Typecheck: `npm run typecheck`

**Dependencies:** Task 2  
**Files likely touched:** `src/lib/types.ts`, `src/lib/core/repositories.ts`, `src/app/api/exams/[id]/start/route.ts`, `src/app/api/exams/[id]/heartbeat/route.ts`, `src/app/api/exams/[id]/submit/route.ts`  
**Estimated scope:** Medium (5 files)

### Checkpoint 1: Sau Phase 1 (Tasks 1–3)
- [x] `npm run typecheck && npm test` xanh 100%

---

## Phase 2: Định danh Học sinh 1 Chạm (STT + PIN) & Phổ điểm Thật (`roster-and-gradebook`)

### Task 4: Danh sách lớp định danh `STT (01–50)` + `PIN 4 số` & Phiên Học sinh 1 chạm
**Description:** Tạo `src/lib/roster.ts` quản lý `ClassStudent` (`{ stt, name, pin }`) tự cấp STT & PIN 4 số khi nhập Excel mà không làm mất PIN cũ khi cập nhật sĩ số, kèm helper lưu phiên học sinh đã xác thực trên điện thoại (`lhs_student_session`) dùng chung cho Thi & Game; cập nhật `/teacher/classes` hiển thị, cấp lại và in bảng STT+PIN.

**Acceptance criteria:**
- [x] Nhập danh sách 48 học sinh từ Excel tự sinh `stt: 1..48` và `pin` 4 chữ số; thêm học sinh mới giữ nguyên PIN học sinh cũ.
- [x] Đồng bộ đầy đủ `roster`, `groups`, `participation_logs`, `participation_config` lên Supabase `classes`.

**Verification:**
- [x] Tests pass: `npx tsx --test tests/roster.test.ts tests/excel-parser.test.ts`
- [x] Typecheck: `npm run typecheck`

**Dependencies:** Task 2  
**Files likely touched:** `src/lib/roster.ts`, `src/app/api/classes/route.ts`, `src/app/teacher/classes/page.tsx`, `tests/roster.test.ts`  
**Estimated scope:** Medium (4 files)

---

### Task 5: Cổng vào Phòng thi Online theo Lớp/STT/PIN & Huy hiệu Chuyển tab
**Description:** Tạo API `GET /api/exams/[id]/roster` trả danh sách `{ stt, name }` của lớp (ẩn hoàn toàn `pin`), nâng cấp `/exam/[id]` cho học sinh chọn Lớp → Tên (`#STT`) + nhập PIN 4 số (tự điền nếu đã có phiên `lhs_student_session`), và hiển thị cảnh báo `tabSwitches` trên `/teacher/exams/[id]/results`.

**Acceptance criteria:**
- [x] API `/api/exams/[id]/roster` không lộ trường `pin`; `/start` từ chối nếu nhập sai PIN đối với lớp có `roster`.
- [x] Trang Kết quả của giáo viên hiển thị rõ `#STT` và huy hiệu cảnh báo nếu `tabSwitches > 0`.

**Verification:**
- [x] Tests pass: `npx tsx --test tests/roster.test.ts tests/attempts.test.ts`
- [x] Typecheck: `npm run typecheck`

**Dependencies:** Task 3, Task 4  
**Files likely touched:** `src/app/api/exams/[id]/roster/route.ts`, `src/app/api/exams/[id]/start/route.ts`, `src/app/exam/[id]/page.tsx`, `src/app/teacher/exams/[id]/results/page.tsx`  
**Estimated scope:** Medium (4 files)

---

### Task 6: Báo cáo Phổ điểm Thật 100% & Khớp Sổ điểm Chính xác theo STT
**Description:** Xóa bỏ công thức giả `remaining * 0.6` / `0.4` tại `/teacher/reports`, tính chính xác số lượng và % của 4 mức (`Giỏi >= 8.0`, `Khá 6.5–7.99`, `Đạt 5.0–6.49`, `Chưa đạt < 5.0`) trên tổng bài nộp thực tế, và khớp Sổ điểm ưu tiên theo `(className, studentStt)`.

**Acceptance criteria:**
- [x] Phổ điểm trên `/teacher/reports` phản ánh chính xác 100% dữ liệu bài nộp thực tế và lọc được theo lớp/đề.
- [x] Hai học sinh trùng họ tên trong cùng một lớp vẫn lên đúng 2 dòng điểm riêng nhờ `studentStt`.

**Verification:**
- [x] Tests pass: `npx tsx --test tests/participation.test.ts`
- [x] Typecheck: `npm run typecheck`

**Dependencies:** Task 4  
**Files likely touched:** `src/lib/types.ts`, `src/lib/core/repositories.ts`, `src/app/teacher/reports/page.tsx`, `src/lib/participation.ts`, `tests/participation.test.ts`  
**Estimated scope:** Medium (5 files)

### Checkpoint 2: Sau Phase 2 (Tasks 4–6)
- [x] `npm run typecheck && npm test` xanh 100%

---

## Phase 3: Thời gian Câu hỏi, Supabase Storage, PPTX Hình & Gemini AI (`authoring-bank-ai`)

### Task 7: Thời gian Câu hỏi `timeLimitSec` Thông minh, Supabase Storage & Xuất `.pptx` có Hình
**Description:** Tạo `src/lib/question-timer.ts` tự gán `timeLimitSec` thông minh (`NB: 30s`, `TH: 60s`, `VD: 90s`, `VDC` hoặc `true_false`: `120s`) và hỗ trợ đọc tag `[90s]` ngay trong `parser.ts`; đẩy ảnh `.docx` lên Supabase Storage (`exam-assets` chống trùng `SHA-256`) qua `src/lib/storage.ts`; nâng cấp `pptx-export.ts` nhúng hình đồ thị vào slide PowerPoint.

**Acceptance criteria:**
- [x] Câu hỏi tách từ Word tự có `timeLimitSec` đúng theo mức độ/dạng câu hoặc theo nhãn `[60s]` ghi trong đề.
- [x] Ảnh `.docx` lưu qua URL Supabase Storage khi có cấu hình; file `.pptx` xuất ra nhúng đầy đủ ảnh trong `ppt/media/`.

**Verification:**
- [x] Tests pass: `npx tsx --test tests/question-timer.test.ts tests/pptx-export.test.ts tests/parser.test.ts`
- [x] Typecheck: `npm run typecheck`

**Dependencies:** Task 2  
**Files likely touched:** `src/lib/question-timer.ts`, `src/lib/parser.ts`, `src/lib/storage.ts`, `src/lib/docx-parser.ts`, `src/lib/pptx-export.ts`, `tests/question-timer.test.ts`  
**Estimated scope:** Medium (5 files)

---

### Task 8: Ngân hàng Câu hỏi Tự động Tích lũy & Phân loại Chuyên đề Toán 10–11–12
**Description:** Tự động khử trùng lặp (`content_hash`) và lưu câu hỏi từ mọi đề thi vào `question_bank` (`src/lib/question-bank.ts`), mở rộng nhận diện chuyên đề GDPT 2018 cho cả Toán 10–11–12 trong `matrix-calculator.ts`, và tạo trang `/teacher/question-bank` để lọc/rút đề mới nhanh.

**Acceptance criteria:**
- [x] Tải 2 đề có câu trùng nhau chỉ lưu 1 bản ghi trong Ngân hàng câu hỏi; lọc được theo Khối 10/11/12, Chuyên đề, Loại câu, Mức độ và tạo đề mới từ các câu đã chọn.

**Verification:**
- [x] Tests pass: `npx tsx --test tests/question-bank.test.ts`
- [x] Typecheck: `npm run typecheck`

**Dependencies:** Task 7  
**Files likely touched:** `src/lib/question-bank.ts`, `src/lib/matrix-calculator.ts`, `src/app/api/question-bank/route.ts`, `src/app/teacher/question-bank/page.tsx`, `src/components/sites/dethiso/TeacherSidebar.tsx`, `tests/question-bank.test.ts`  
**Estimated scope:** Medium (5 files)

---

### Task 9: Trợ lý Gemini AI Soạn đề, Chỉnh `timeLimitSec` từng câu & Cài đặt Khóa API
**Description:** Thêm quản lý Gemini API Key trong `/teacher/settings`, xây dựng `src/lib/gemini-ai.ts` + `/api/ai/assist` (JSON Schema structured output), và bổ sung vào màn hình Tạo/Sửa đề: ô chỉnh `timeLimitSec` cho từng câu + 3 nút AI (*Giải chi tiết `[HDG]`*, *Tạo câu tương tự đổi số liệu*, *Tự gắn chuyên đề & mức độ*).

**Acceptance criteria:**
- [x] Giáo viên chỉnh được số giây cho từng câu hỏi ngay trên màn hình Tạo/Sửa đề.
- [x] Cả 3 tác vụ Gemini AI trả về công thức KaTeX chuẩn xác và báo lỗi rõ ràng nếu chưa cấu hình API Key.

**Verification:**
- [x] Tests pass: `npx tsx --test tests/gemini-ai.test.ts`
- [x] Typecheck: `npm run typecheck`

**Dependencies:** Task 1, Task 7, Task 8  
**Files likely touched:** `src/lib/gemini-ai.ts`, `src/app/api/ai/assist/route.ts`, `src/app/teacher/settings/page.tsx`, `src/app/teacher/exams/create/page.tsx`, `src/app/teacher/exams/[id]/edit/page.tsx`, `tests/gemini-ai.test.ts`  
**Estimated scope:** Medium (5 files)

### Checkpoint 3: Sau Phase 3 (Tasks 7–9)
- [x] `npm run typecheck && npm test` xanh 100%

---

## Phase 4: Thị giác Máy tính cho Plickers 50 Thẻ & OMR A4 (`vision-omr-plickers`)

### Task 10: Nâng cấp Plickers lên 50 Mã ArUco & Quét Đa Thẻ Đồng Thời Gắn Danh Sách Lớp
**Description:** Mở rộng `ARUCO_4X4_PATTERNS` lên 50 mã có khoảng cách Hamming xoay $\ge 3$, cài đặt `detectCardsInFrame()` nhận diện đồng thời nhiều thẻ tứ giác viền đen trong 1 khung hình camera, và gắn `/teacher/cards-print` + `/teacher/games/scan/[pin]` với `STT + Họ tên` thật của lớp.

**Acceptance criteria:**
- [x] 50 mẫu ArUco không đụng độ dưới cả 4 góc xoay; `detectCardsInFrame()` quét trúng đồng thời $\ge 4$ thẻ trong 1 khung ảnh kiểm thử.
- [x] Thẻ in ra có đúng `#STT • Họ và tên` của lớp đã chọn và khi quét gửi đúng định danh học sinh vào phòng đấu trí.

**Verification:**
- [x] Tests pass: `npx tsx --test tests/card-scanner.test.ts`
- [x] Typecheck: `npm run typecheck`

**Dependencies:** Task 4  
**Files likely touched:** `src/lib/card-scanner.ts`, `src/app/teacher/cards-print/page.tsx`, `src/app/teacher/games/scan/[pin]/page.tsx`, `tests/card-scanner.test.ts`  
**Estimated scope:** Medium (4 files)

---

### Task 11: Động cơ Chấm Phiếu Giấy OMR A4 Thật bằng Homography (< 0.2s/tờ)
**Description:** Xây dựng bản đồ tọa độ chuẩn `src/lib/omr-layout.ts` (4 mốc định vị góc, STT `01–50`, Mã đề `101–104`, Phần I–II–III) dùng chung cho bản in A4 và bộ đọc `src/lib/omr-vision.ts` (ngưỡng thích nghi Integral Image + Homography $3\times 3$ + đo độ đen & cảnh báo độ tin cậy); xóa sạch `Math.random()` trong `/teacher/omr`.

**Acceptance criteria:**
- [x] Xóa 100% `Math.random()` khỏi `teacher/omr/page.tsx`; `scanOmrImageData()` đọc đúng 100% phiếu kiểm thử bị xoay nghiêng trong `< 200ms` và tự điền họ tên học sinh theo STT lớp chọn.

**Verification:**
- [x] Tests pass: `npx tsx --test tests/omr-vision.test.ts tests/omr-scorer.test.ts`
- [x] Typecheck: `npm run typecheck`

**Dependencies:** Task 4  
**Files likely touched:** `src/lib/omr-layout.ts`, `src/lib/omr-vision.ts`, `src/app/teacher/omr/page.tsx`, `tests/omr-vision.test.ts`  
**Estimated scope:** Medium (4 files)

### Checkpoint 4: Sau Phase 4 (Tasks 10–11)
- [x] `npm run typecheck && npm test` xanh 100%

---

## Phase 5: Hệ Sinh Thái Game THPT, Điện Thoại 24/7 & Điều Khiển Thời Gian (`classroom-gamification-v2`)

### Task 12: Nâng cấp `GameRoomEngine` (5 Chế độ THPT, 3 Hình thức vào phòng, 2 Nhịp độ & Điều khiển Đồng hồ Live)
**Description:** Tái cấu trúc `src/lib/core/game-engine.ts` và `game-store.ts`: tinh gọn thành 5 chế độ chuẩn THPT (`golden_bell` có lệnh `rescue` Phao Cứu Trợ, `race`, `mystery_box` Bamboozle với 6 hiệu ứng vật phẩm/cướp điểm/đổi điểm/khiên/bom, `arena`, `cyber_gates` tương thích mọi đề thi); hỗ trợ `controlMode` (`tv_teams` nạp sẵn Tổ, `plickers_class` nạp sẵn sĩ số lớp, `mobile_pin`), `pacingMode` (`synchronized`, `rush` đua tự do theo phút `rushDurationSec`, `untimed` không đếm ngược); dùng `timeLimitSec` riêng của từng câu và bổ sung lệnh điều khiển đồng hồ trực tiếp (`pause`, `resume`, `add_time` `+15s/+30s/+60s`).

**Acceptance criteria:**
- [x] Phòng `tv_teams` và `plickers_class` khởi tạo sẵn danh sách Tổ/Học sinh để bấm *Bắt đầu* ngay không cần chờ điện thoại.
- [x] Mỗi câu chuyển sang lấy đúng `question.timeLimitSec` (hoặc vô hạn nếu `untimed`); các lệnh `pause`, `resume`, `add_time` (+15s/+30s) và `rescue` (hồi sinh Rung Chuông Vàng) tính toán `remainingMs` chính xác tới từng mili-giây.
- [x] Chế độ `mystery_box` và nhịp `rush` (Blooket) xử lý đúng mở hộp/cướp điểm đồng thời cho 35+ người chơi không phát sinh race condition.

**Verification:**
- [x] Tests pass: `npx tsx --test tests/game-concurrent.test.ts tests/game-timer.test.ts`
- [x] Typecheck: `npm run typecheck`

**Dependencies:** Task 4, Task 7  
**Files likely touched:** `src/lib/core/game-engine.ts`, `src/lib/game-store.ts`, `src/app/api/games/rooms/route.ts`, `src/app/api/games/rooms/[pin]/route.ts`, `tests/game-timer.test.ts`  
**Estimated scope:** Medium (5 files)

---

### Task 13: Màn hình Tạo Phòng Linh hoạt, 5 Sân khấu Hoạt họa Tivi Host & Thưởng Sao ĐGTX
**Description:** Cập nhật `/teacher/games` cho phép chọn Hình thức chơi (*Đấu Tổ Tivi / Quét thẻ Plickers / Điện thoại PIN*), chọn Nhịp độ (*Đồng bộ / Blooket Rush 3–15p / ∞ Không đếm ngược*) và chỉnh nhanh thời gian từng câu hoặc đồng loạt ngay trước khi mở phòng; xây dựng component sân khấu hoạt họa thật `src/components/games/GameStages.tsx` (*Sàn 50 ghế Rung Chuông Vàng + nút Phao Cứu Trợ, Đường đua F1 nhiều làn + Nitro, Bảng 16 Hộp Bí Mật Đấu Tổ, Boss RPG rung lắc*), gắn thanh nút `⏸️ Tạm dừng / +15s / +30s` trên Tivi Host và đổi kết thúc game sang cộng thẳng **Sao ĐGTX** (bỏ tự động đẻ cột đề thi rác).

**Acceptance criteria:**
- [x] Giáo viên chỉnh được thời gian từng câu/đồng loạt lúc tạo phòng và bấm `Pause / +15s / +30s` mượt mà ngay trên màn hình chiếu.
- [x] Chế độ *Đấu Tổ trên Tivi* cho phép đại diện các Tổ chọn đáp án & mở *Hộp Bí Mật* trực tiếp trên màn hình Tivi từ đầu đến cuối trận mà không cần điện thoại phụ.
- [x] Kết thúc trận đấu không tự tạo đề thi rác; bấm thưởng cộng thẳng Sao vào `participationLogs` của Tổ/học sinh.

**Verification:**
- [x] Tests pass: `npx tsx --test tests/game-timer.test.ts tests/participation.test.ts`
- [x] Typecheck: `npm run typecheck`

**Dependencies:** Task 12  
**Files likely touched:** `src/app/teacher/games/page.tsx`, `src/components/games/GameStages.tsx`, `src/components/games/HostModals.tsx`, `src/app/teacher/games/host/[pin]/page.tsx`, `src/app/api/games/bonus-points/route.ts`  
**Estimated scope:** Medium (5 files)

---

### Task 14: Trải nghiệm Điện thoại Học sinh (Live Tương tác Vật phẩm + Game Tự Luyện 24/7 Bảng Vàng)
**Description:** Nâng cấp `/play` dùng đăng nhập học sinh 1 chạm (`Lớp + #STT + PIN 4 số + Linh vật`); nâng cấp `/play/[pin]` hỗ trợ cả nhịp *Đồng bộ* lẫn *Blooket Rush*, cho học sinh **tự tay chạm khui Hộp Bí Mật / chọn mục tiêu cướp điểm** và hiển thị **Lời giải `[HDG]` KaTeX** ngay trên điện thoại sau mỗi câu; xây dựng chế độ **Game Tự Luyện 24/7** (`/play/solo/[examId]` + API `/api/games/leaderboard`) lưu kỷ lục vào `game_leaderboards` và chỉ tự thưởng `+1 Sao ĐGTX` ở lần đầu tiên đạt $\ge 80\%$ mỗi đề.

**Acceptance criteria:**
- [x] Học sinh trên điện thoại khui được *Hộp Bí Mật*, đồng hồ trên máy tự dừng/cộng thêm giờ tức thì khi giáo viên bấm `Pause / +30s`, và đọc được lời giải `[HDG]` KaTeX ngay sau khi chốt câu.
- [x] Học sinh ở nhà vào `/play/solo/[examId]` tự chơi 24/7 không cần giáo viên mở phòng, lên **Bảng Vàng Kỷ Lục Lớp**, chơi lại 5 lần cùng 1 đề chỉ được cộng `+1 Sao ĐGTX` đúng 1 lần duy nhất khi đạt $\ge 80\%$.

**Verification:**
- [x] Tests pass: `npx tsx --test tests/leaderboard.test.ts`
- [x] Typecheck: `npm run typecheck`

**Dependencies:** Task 4, Task 12  
**Files likely touched:** `src/app/play/page.tsx`, `src/app/play/[pin]/page.tsx`, `src/app/play/solo/[examId]/page.tsx`, `src/app/api/games/leaderboard/route.ts`, `tests/leaderboard.test.ts`  
**Estimated scope:** Medium (5 files)

---

### Task 15: Tái thiết Math Arcade Chuẩn Toán THPT (Đồ thị SVG Động, KaTeX, Đấu 2 Đội & Đua Top)
**Description:** Xóa bỏ 10 mini-game Tiểu học *Hạt Mầm* và file `Games2D.tsx` (`@ts-nocheck`); xây dựng mới bộ **5 game Phản xạ Toán THPT** bằng TypeScript chuẩn (`src/components/games/math-arcade/MathArcadeEngine.tsx`): (1) *Đoán Đồ Thị Hàm Số*, (2) *Đọc Bảng Biến Thiên & Xét Dấu Đạo Hàm (mới)*, (3) *Vòng Tròn Lượng Giác*, (4) *Đấu Trí Vectơ & Oxyz*, (5) *Đạo Hàm & Nguyên Hàm Siêu Tốc* — dùng `MathText` (KaTeX), vẽ đồ thị/bảng biến thiên/hệ trục SVG động khớp 100% tham số câu hỏi, hỗ trợ cả **Đấu 2 Đội trên Tivi** và **Đua Top Bảng Vàng trên điện thoại** (`/arcade`).

**Acceptance criteria:**
- [x] Không còn `@ts-nocheck` hay game Tiểu học trên trang chủ `/`, `/arcade` và `/teacher/games`.
- [x] Cả 5 game Math Arcade hiển thị công thức KaTeX sắc nét, hình SVG thay đổi thực tế theo đúng hệ số hàm số/tọa độ sinh ngẫu nhiên mỗi câu, chơi được chế độ Đấu 2 Đội trên Tivi và lưu kỷ lục Bảng Vàng trên điện thoại.

**Verification:**
- [x] Tests pass: `npx tsx --test tests/arcade.test.ts`
- [x] Full check: `npm run check && npm test`

**Dependencies:** Task 14  
**Files likely touched:** `src/lib/arcade-catalog.ts`, `src/components/games/math-arcade/MathArcadeEngine.tsx`, `src/app/page.tsx`, `src/app/arcade/page.tsx`, `src/app/arcade/[id]/page.tsx`, `tests/arcade.test.ts`  
**Estimated scope:** Medium (5–6 files)

---

## Checkpoint Cuối (Hoàn tất Nâng cấp Toàn diện V1)
- [x] Toàn bộ 15 Tasks hoàn thành đầy đủ tiêu chí nghiệm thu
- [x] `npm run lint && npm run typecheck && npm test && npm run build` thành công 100% không lỗi
- [x] Rà soát bảo mật & hiệu năng lần cuối (RLS bật trên cả 8 bảng, sạch mock data, sạch `@ts-nocheck`)
