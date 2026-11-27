# Spec: Lớp Học Số Thực Chiến — V1

Liên kết tài liệu gốc:
- Ý định đã xác nhận: `docs/intent/upgrade-v1.md`
- Bản đồ năng lực: `spec/capability-map.md`

---

## 1. Giả định Kỹ thuật (Explicit Assumptions)
1. **Triển khai Server-only Supabase Key:** Trên Vercel và `.env.local`, ứng dụng dùng `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` ở tầng Next.js API Routes (bật RLS, thu hồi toàn bộ quyền của `anon`). Chế độ chạy local không cấu hình Supabase vẫn hoạt động đầy đủ trên bộ nhớ tạm để chạy `npm test` và demo.
2. **Trình duyệt mục tiêu:** Chrome / Safari / Edge hiện đại trên điện thoại giáo viên, điện thoại học sinh và Tivi thông minh / máy tính chiếu lớp học.
3. **Tích hợp Gemini AI gọn nhẹ:** Gọi trực tiếp REST API chuẩn `v1beta` (`gemini-2.5-flash` với `responseMimeType: "application/json"` và `responseSchema`) bằng `fetch` gốc của Node 24, dùng khóa mã hóa `AES-256-GCM` trong Cài đặt giáo viên hoặc `GEMINI_API_KEY`.
4. **Đồng bộ thời gian Game chính xác:** Trạng thái đồng hồ phòng game được tính toán từ mốc server (`questionStartedAt`, `bonusTimeMs`, `pausedAt`, `pausedRemainingMs`, `untimed`) kèm `serverNow` trong gói tin SSE để khi giáo viên bấm `⏸️ Tạm dừng` hoặc `+15s / +30s` trên Tivi, toàn bộ 45 điện thoại học sinh cập nhật khớp từng giây không bị giật lùi.
5. **Tương thích ngược dữ liệu cũ:** Đề thi cũ (chưa có `timeLimitSec`, ảnh Base64) và lớp học cũ (`students: string[]`) tự động được chuẩn hóa khi đọc mà không cần nhập lại.

---

## 2. Mục tiêu & Tiêu chí Nghiệp vụ (Objective)
Xây dựng nền tảng khảo thí & game hóa Toán THPT khép kín cho 1 giáo viên cá nhân trên hạ tầng miễn phí Vercel + Supabase:
- **Định danh thống nhất 1 chạm (`ClassStudent`):** Mỗi học sinh có `stt (1..50)`, `name`, `pin (4 số)` và phiên đăng nhập lưu trên điện thoại (`lhs_student_session`) dùng chung cho cả Phòng thi Online, Đấu Live PIN, Game Tự Luyện 24/7 và Math Arcade.
- **Khảo thí & Thị giác máy tính thật 100%:** Bóc tách đề Word `.docx` (lưu ảnh lên Supabase Storage, nhúng hình vào `.pptx`, tự tích lũy Ngân hàng câu hỏi), quét đồng thời nhiều thẻ Plickers (50 mã ArUco), và chấm phiếu A4 OMR thật dưới `200ms/tờ` bằng Homography 4 góc.
- **Game hóa THPT đa kịch bản & Làm chủ thời gian:**
  - **4 hình thức tổ chức:** `tv_teams` (Đấu Tổ trực tiếp trên Tivi 0 thiết bị), `plickers_class` (nạp sẵn cả lớp quét thẻ), `mobile_pin` (hỗ trợ gạt **Nhịp đồng bộ từng câu** hoặc **Nhịp đua tự do theo phút kiểu Blooket** `3–15 phút`), và **Solo 24/7** (`/play/solo/[examId]` & `/arcade`) leo **Bảng Vàng Kỷ Lục Lớp**.
  - **Thời gian linh hoạt cho Toán THPT:** Tự động gán `timeLimitSec` thông minh theo câu (`NB: 30s`, `TH: 60s`, `VD: 90s`, `VDC` hoặc `true_false`: `120s`; đọc nhãn `[90s]` từ Word), sửa riêng từng câu hoặc áp dụng đồng loạt khi Soạn đề & Tạo phòng Game, hỗ trợ chế độ `∞ Không đếm ngược`, và điều khiển trực tiếp trên Tivi Host (`⏸️ Tạm dừng / Tiếp tục`, `+15s`, `+30s`, `+1 phút`).
  - **5 Sân khấu Đấu trường THPT hoạt họa thật:** `golden_bell` (sàn 50 ghế `#STT` + nút *Phao Cứu Trợ*), `race` (đường đua F1 nhiều làn + Nitro), `mystery_box` (lưới 12–16 Hộp Bí Mật kiểu Bamboozle; học sinh tự khui hộp/cướp điểm/bật khiên ngay trên điện thoại), `arena` (Đấu Boss RPG), `cyber_gates` (Mật Vụ 5 Cánh Cổng cho mọi đề Toán) — kèm hiển thị **Lời giải `[HDG]` KaTeX** ngay trên điện thoại sau mỗi câu.
  - **Math Arcade chuẩn Toán THPT:** Gỡ bỏ 10 game Tiểu học *Hạt Mầm*; nâng cấp 5 game phản xạ (*Đoán Đồ Thị, Đọc Bảng Biến Thiên, Vòng Tròn Lượng Giác, Vectơ Oxyz, Đạo Hàm - Nguyên Hàm*) chuẩn KaTeX + đồ thị SVG động khớp phương trình, hỗ trợ Đấu 2 Đội trên Tivi & Đua Top trên điện thoại.
  - **Thưởng Sao ĐGTX sạch sẽ:** Xóa cơ chế tự tạo cột đề thi rác; cộng thẳng vào `participationLogs` của lớp (chế độ Tự Luyện 24/7 chỉ tự thưởng `+1 Sao` ở lần đầu đạt $\ge 80\%$ trên mỗi đề để chống cày điểm ảo).

---

## 3. Tech Stack & Lệnh Thực Thi (Commands)

- **Framework:** Next.js `16.3.5` (App Router, `src/proxy.ts`), React `19.2.4`, TypeScript `5`, Node.js `>=24`
- **Styling & Math:** Tailwind CSS `v4`, KaTeX `0.19.1`, Lucide Icons
- **Database & Storage:** Supabase PostgreSQL + Supabase Storage bucket `exam-assets`

```bash
# Chạy máy chủ phát triển
npm run dev

# Kiểm tra kiểu tĩnh TypeScript
npm run typecheck

# Kiểm tra chuẩn mã nguồn ESLint
npm run lint

# Chạy toàn bộ Unit & Concurrency Tests
npm test

# Chạy 1 file test cụ thể
npx tsx --test tests/game-timer.test.ts

# Kiểm tra tổng thể trước khi chốt mỗi giai đoạn
npm run check && npm test
```

---

## 4. Cấu trúc Thư mục Dự án (Project Structure)

```text
docs/intent/          → Tài liệu tuyên bố ý định đã chốt (upgrade-v1.md)
spec/                 → Bản đồ năng lực & Đặc tả kỹ thuật sống (capability-map.md, SPEC-upgrade-v1.md)
tasks/                → Kế hoạch triển khai & Checklist tác vụ (plan.md, todo.md)
supabase/schema.sql   → Định nghĩa bảng PostgreSQL, Index, Storage bucket & chính sách RLS chuẩn V1
src/lib/core/         → Tầng Domain & Repository OOP:
  ├── exam-grader.ts          → Chiến lược chấm 4 phần chuẩn CV 7991
  ├── game-engine.ts          → Engine 5 chế độ THPT, 3 controlMode, 2 pacingMode & điều khiển đồng hồ
  └── repositories.ts         → Repositories cho Exams, Submissions, Classes, Attempts, Leaderboards
src/lib/              → Các bộ xử lý chuyên sâu:
  ├── auth.ts / profile.ts    → Cookie HMAC, PBKDF2 password hashing, AES-GCM key encryption
  ├── roster.ts               → Định danh lớp học (STT 1..50 + PIN 4 số) & phiên học sinh 1 chạm
  ├── question-timer.ts       → Tự động gán & chuẩn hóa timeLimitSec theo mức độ/loại câu Toán
  ├── card-scanner.ts         → 50 mẫu ArUco 4x4 + thuật toán quét đa thẻ trong 1 khung hình
  ├── omr-layout.ts / omr-vision.ts → Tọa độ chuẩn hóa A4 OMR & pipeline Homography < 200ms
  ├── storage.ts              → Upload ảnh đề thi lên Supabase Storage (hash SHA-256 chống trùng)
  ├── question-bank.ts        → Tự động trích xuất, khử trùng lặp & truy vấn Ngân hàng câu hỏi
  └── gemini-ai.ts            → Trợ lý Gemini (giải [HDG], tạo câu tương tự đổi số, phân loại chuyên đề)
src/components/games/ → Sân khấu hoạt họa THPT & Math Arcade:
  ├── stages/                 → RungChuongVangStage, F1RaceStage, MysteryBoxStage, BossArenaStage
  └── math-arcade/            → 5 game phản xạ Toán THPT TypeScript sạch + đồ thị SVG động + KaTeX
src/app/play/         → Cổng Game điện thoại học sinh (/play, /play/[pin], /play/solo/[examId])
tests/                → Unit tests & concurrency tests (*.test.ts)
```

---

## 5. Thiết kế Schema Cơ sở Dữ liệu Chuẩn V1 (`supabase/schema.sql`)

```sql
-- 1. Hồ sơ Giáo viên (mật khẩu PBKDF2 & khóa Gemini mã hóa AES-GCM)
ALTER TABLE public.teacher_profile
  ADD COLUMN IF NOT EXISTS gemini_key_cipher TEXT;

-- 2. Lớp học (danh sách định danh STT+PIN, nhóm và sao ĐGTX)
ALTER TABLE public.classes
  ADD COLUMN IF NOT EXISTS roster JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS groups JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS participation_logs JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS participation_config JSONB;

-- 3. Phiên làm bài trực tuyến bền vững trên Serverless
CREATE TABLE IF NOT EXISTS public.exam_attempts (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  class_name TEXT NOT NULL,
  student_stt INTEGER,
  student_name TEXT NOT NULL,
  exam_code TEXT DEFAULT '101',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  answered_count INTEGER DEFAULT 0,
  total_questions INTEGER DEFAULT 0,
  tab_switches INTEGER DEFAULT 0,
  submitted BOOLEAN DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_exam_attempts_exam ON public.exam_attempts(exam_id);

-- 4. Bài nộp học sinh (bổ sung STT, mã đề, số lần chuyển tab và nguồn điểm)
ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS student_stt INTEGER,
  ADD COLUMN IF NOT EXISTS exam_code TEXT DEFAULT '101',
  ADD COLUMN IF NOT EXISTS tab_switches INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'online';
CREATE INDEX IF NOT EXISTS idx_submissions_exam ON public.submissions(exam_id);

-- 5. Ngân hàng câu hỏi tự động tích lũy (khử trùng theo content_hash)
CREATE TABLE IF NOT EXISTS public.question_bank (
  id TEXT PRIMARY KEY,
  content_hash TEXT UNIQUE NOT NULL,
  grade TEXT NOT NULL DEFAULT '12',
  subject TEXT NOT NULL DEFAULT 'Toán học',
  topic TEXT NOT NULL DEFAULT 'Chưa phân loại',
  type TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'TH',
  question JSONB NOT NULL,
  source_exam_id TEXT REFERENCES public.exams(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_qbank_filter ON public.question_bank(grade, topic, type, level);

-- 6. Bảng Vàng Kỷ Lục Game Tự Luyện 24/7 & Theo dõi thưởng Sao lần đầu (chống cày điểm ảo)
CREATE TABLE IF NOT EXISTS public.game_leaderboards (
  id TEXT PRIMARY KEY, -- "${target_id}:${class_name}:${student_stt}"
  target_id TEXT NOT NULL, -- exam_id hoặc arcade_game_id
  target_type TEXT NOT NULL DEFAULT 'exam', -- 'exam' | 'arcade'
  mode TEXT NOT NULL DEFAULT 'race',
  class_name TEXT NOT NULL,
  student_stt INTEGER NOT NULL,
  student_name TEXT NOT NULL,
  avatar TEXT DEFAULT 'fox',
  best_score INTEGER NOT NULL DEFAULT 0,
  best_accuracy NUMERIC(5, 2) NOT NULL DEFAULT 0,
  best_time_ms INTEGER NOT NULL DEFAULT 0,
  attempts_count INTEGER NOT NULL DEFAULT 1,
  star_rewarded BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_leaderboard_target ON public.game_leaderboards(target_id, class_name, best_score DESC);

-- 7. Bật Row Level Security (RLS) trên toàn bộ bảng — chặn truy cập trực tiếp từ anon key
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_bank ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_leaderboards ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.exams, public.classes, public.submissions, public.exam_attempts,
  public.game_rooms, public.teacher_profile, public.question_bank, public.game_leaderboards
FROM anon, authenticated;

GRANT ALL ON TABLE
  public.exams, public.classes, public.submissions, public.exam_attempts,
  public.game_rooms, public.teacher_profile, public.question_bank, public.game_leaderboards
TO service_role;
```

---

## 6. Quy chuẩn Mã nguồn (Code Style)

- Toàn bộ logic tính điểm, trộn đề, thời gian câu hỏi, trạng thái vật phẩm Hộp Bí Mật và xử lý ảnh OMR/ArUco phải tách thành hàm/lớp TypeScript thuần (không có `// @ts-nocheck`, không dùng `any`) trong `src/lib/` để kiểm thử trực tiếp bằng Node Test Runner.
- Mọi API Route của giáo viên bắt buộc gọi `const denied = await teacherOnly(req); if (denied) return denied;` ở dòng đầu tiên; mọi API trả dữ liệu cho học sinh bắt buộc đi qua `toPublicExam` / `toPublicQuestion` (chỉ trả `explanation` cho câu học sinh vừa nộp xong trong chế độ Game Reveal / Solo 24/7).

---

## 7. Chiến lược Kiểm thử (Testing Strategy)

- **Framework:** Node.js built-in test runner (`tsx --test tests/*.test.ts`).
- **Bộ bài kiểm thử bắt buộc:**
  - `tests/auth.test.ts` & `tests/profile.test.ts`: PBKDF2 hash/verify, chặn `"giaovien"` trên production, mã hóa `AES-GCM` cho Gemini Key.
  - `tests/roster.test.ts` & `tests/attempts.test.ts`: Cấp `STT 1..50` + `PIN 4 số`, xác thực PIN khi thi/chơi game, chống nộp trùng, log `tabSwitches`, tính phổ điểm 4 mức thật.
  - `tests/question-timer.test.ts` & `tests/game-concurrent.test.ts`: Tự gán `timeLimitSec` (`30/60/90/120s`), đọc tag `[90s]` từ văn bản đề, điều khiển `pause / resume / +15s / +30s / untimed`, chế độ `Blooket Rush`, hồi sinh *Rung Chuông Vàng*, vật phẩm *Hộp Bí Mật*, chống cày Sao ảo ở *Solo 24/7* (`star_rewarded` chỉ bật 1 lần khi `accuracy >= 80%`), và 35+ học sinh nộp đồng thời không mất điểm.
  - `tests/card-scanner.test.ts` & `tests/omr-vision.test.ts`: 50 mã ArUco không đụng độ xoay + quét đa thẻ đồng thời; đọc phiếu A4 OMR nghiêng phối cảnh chính xác 100% trong `< 200ms`.
  - `tests/pptx-export.test.ts`, `tests/question-bank.test.ts`, `tests/math-arcade.test.ts`: Xuất `.pptx` có ảnh, khử trùng Ngân hàng câu hỏi, và bộ sinh câu hỏi + đồ thị động cho 5 game Math Arcade.

---

## 8. Ranh giới An toàn (Boundaries)

- **Always:** Chạy `npm run typecheck` và `npm test` xanh 100% sau mỗi tác vụ; giữ fallback In-Memory khi chạy local không có biến môi trường Supabase; lọc đáp án trước khi gửi câu hỏi đang mở cho học sinh.
- **Ask First:** Cài đặt thêm bất kỳ package npm mới nào vào `package.json`.
- **Never:** Commit khóa bí mật lên Git; lộ `passwordHash`, `geminiKeyCipher` hay danh sách `pin` của lớp ra public API; dùng `Math.random()` để giả lập chấm OMR hay báo cáo; tự đẻ cột đề thi rác khi học sinh chơi game.

---

## 9. Tiêu chí Hoàn thành Đo lường được (Success Criteria)

1. **Bảo mật & CSDL:** 8 bảng trong `supabase/schema.sql` bật RLS chuẩn; mật khẩu `"giaovien"` bị khóa ở production; phòng game lưu vào `game_rooms` (sạch bản ghi `__room__*`).
2. **Định danh & Báo cáo:** Lớp 48 học sinh có đủ `STT 01..48` + `PIN 4 số`; học sinh đăng nhập 1 lần trên điện thoại dùng xuyên suốt Thi & Game; `/teacher/reports` đếm chính xác 100% 4 mức học lực.
3. **Thị giác máy tính:** Plickers đủ 50 thẻ quét đa điểm cùng lúc; OMR A4 đọc thật `< 200ms/tờ` khớp tự động họ tên học sinh theo STT.
4. **Học liệu & AI:** Ảnh `.docx` lưu trên Supabase Storage; `.pptx` nhúng đầy đủ hình đồ thị; Ngân hàng câu hỏi & trợ lý Gemini AI hoạt động trơn tru.
5. **Game THPT, Điện thoại & Thời gian:**
   - Gán và chỉnh sửa mượt mà `timeLimitSec` cho từng câu hỏi ở cả Soạn đề & Tạo phòng Game; các nút `⏸️ Tạm dừng`, `+15s`, `+30s`, `∞ Không đếm ngược` trên Tivi hoạt động chuẩn xác.
   - Đủ 4 hình thức chơi (*Đấu Tổ Tivi*, *Plickers*, *Live PIN Đồng bộ / Blooket Rush*, *Solo 24/7 Bảng Vàng*), 5 sân khấu hoạt họa thật, khui *Hộp Bí Mật* & xem lời giải `[HDG]` KaTeX ngay trên điện thoại.
   - Xóa sạch 10 game Tiểu học & `@ts-nocheck`; hoàn thiện 5 game *Math Arcade* Toán THPT đồ thị động; thưởng thẳng Sao ĐGTX và chặn cày Sao lặp lại ở chế độ Tự Luyện 24/7.

---

## 10. Ngoài phạm vi — Để dành cho V2 (Out of Scope / Deferred)
- Đa tài khoản giáo viên (Multi-tenant Organization / School Portal).
- Ứng dụng Mobile Native trên App Store / Google Play.
- Chấm tự động bài giải Tự luận viết tay nhiều trang bằng OCR.

## 11. Câu hỏi Mở (Open Questions)
- *Không còn câu hỏi mở.* Bản Đặc tả & Kế hoạch V1 đã hoàn chỉnh 100%, sẵn sàng thực thi từ Phase 1.
