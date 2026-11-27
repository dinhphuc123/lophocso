-- Schema Cơ sở dữ liệu Supabase Chuẩn V1 cho Lớp Học Số (lophocso)
-- Bảo mật: Bật Row Level Security (RLS) trên toàn bộ 8 bảng, chỉ cho phép Server (service_role) truy cập.

-- 1. Bảng Đề thi (Exams)
CREATE TABLE IF NOT EXISTS public.exams (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT,
    duration INTEGER DEFAULT 45,
    duration_minutes INTEGER DEFAULT 45,
    target_class TEXT DEFAULT 'Toàn trường',
    deadline TEXT,
    total_questions INTEGER DEFAULT 0,
    status TEXT DEFAULT 'open',
    subject TEXT DEFAULT 'Toán học',
    grade TEXT DEFAULT '12',
    questions JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS target_class TEXT DEFAULT 'Toàn trường';
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS duration_minutes INTEGER DEFAULT 45;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS deadline TEXT;

-- 2. Bảng Lớp học (Classes - đầy đủ danh sách định danh STT+PIN, Nhóm & Sao ĐGTX)
CREATE TABLE IF NOT EXISTS public.classes (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    grade TEXT DEFAULT '12',
    students JSONB DEFAULT '[]'::jsonb,
    roster JSONB DEFAULT '[]'::jsonb,
    groups JSONB DEFAULT '[]'::jsonb,
    participation_logs JSONB DEFAULT '[]'::jsonb,
    participation_config JSONB,
    student_count INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.classes ADD COLUMN IF NOT EXISTS students JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.classes ADD COLUMN IF NOT EXISTS roster JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.classes ADD COLUMN IF NOT EXISTS groups JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.classes ADD COLUMN IF NOT EXISTS participation_logs JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.classes ADD COLUMN IF NOT EXISTS participation_config JSONB;

-- 3. Bảng Phiên làm bài trực tuyến bền vững trên Serverless (Exam Attempts)
CREATE TABLE IF NOT EXISTS public.exam_attempts (
    id TEXT PRIMARY KEY,
    exam_id TEXT NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
    class_name TEXT NOT NULL DEFAULT '',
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

-- 4. Bảng Bài nộp học sinh (Submissions)
CREATE TABLE IF NOT EXISTS public.submissions (
    id TEXT PRIMARY KEY,
    exam_id TEXT REFERENCES public.exams(id) ON DELETE CASCADE,
    student_name TEXT NOT NULL,
    student_id TEXT,
    student_stt INTEGER,
    class_name TEXT,
    exam_code TEXT DEFAULT '101',
    tab_switches INTEGER DEFAULT 0,
    source TEXT DEFAULT 'online',
    answers JSONB DEFAULT '{}'::jsonb,
    score NUMERIC(5, 2) DEFAULT 0,
    total_score NUMERIC(5, 2) DEFAULT 10,
    details JSONB DEFAULT '[]'::jsonb,
    started_at TIMESTAMPTZ DEFAULT NOW(),
    submitted_at TIMESTAMPTZ DEFAULT NOW(),
    graded_at TIMESTAMPTZ
);
ALTER TABLE public.submissions ADD COLUMN IF NOT EXISTS student_stt INTEGER;
ALTER TABLE public.submissions ADD COLUMN IF NOT EXISTS exam_code TEXT DEFAULT '101';
ALTER TABLE public.submissions ADD COLUMN IF NOT EXISTS tab_switches INTEGER DEFAULT 0;
ALTER TABLE public.submissions ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'online';
CREATE INDEX IF NOT EXISTS idx_submissions_exam ON public.submissions(exam_id);

-- 5. Bảng Phòng Game Trực Tiếp (Game Rooms - tách biệt hoàn toàn khỏi bảng exams)
CREATE TABLE IF NOT EXISTS public.game_rooms (
    pin TEXT PRIMARY KEY,
    mode TEXT NOT NULL DEFAULT 'arena',
    exam_id TEXT,
    state TEXT NOT NULL DEFAULT 'lobby',
    current_question_index INTEGER DEFAULT 0,
    room_data JSONB,
    questions JSONB DEFAULT '[]'::jsonb,
    players JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.game_rooms ADD COLUMN IF NOT EXISTS room_data JSONB;

-- 6. Bảng Hồ sơ & Bảo mật Giáo viên (Teacher Profile)
CREATE TABLE IF NOT EXISTS public.teacher_profile (
    id TEXT PRIMARY KEY DEFAULT 'default_teacher',
    name TEXT DEFAULT 'Thầy/Cô Giáo',
    school TEXT DEFAULT 'Trường THPT',
    subject TEXT DEFAULT 'Toán học',
    email TEXT DEFAULT 'giaovien@lophocso.edu.vn',
    password_hash TEXT,
    gemini_key_cipher TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.teacher_profile ADD COLUMN IF NOT EXISTS gemini_key_cipher TEXT;

-- 7. Bảng Ngân hàng Câu hỏi Tự động Tích lũy (Question Bank)
CREATE TABLE IF NOT EXISTS public.question_bank (
    id TEXT PRIMARY KEY,
    content_hash TEXT UNIQUE NOT NULL,
    grade TEXT NOT NULL DEFAULT '12',
    subject TEXT NOT NULL DEFAULT 'Toán học',
    topic TEXT NOT NULL DEFAULT 'Hàm số & Đồ thị',
    type TEXT NOT NULL,
    level TEXT NOT NULL DEFAULT 'TH',
    question JSONB NOT NULL,
    source_exam_id TEXT REFERENCES public.exams(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_qbank_filter ON public.question_bank(grade, topic, type, level);

-- 8. Bảng Vàng Kỷ Lục Game Tự Luyện 24/7 & Theo dõi thưởng Sao lần đầu (Game Leaderboards)
CREATE TABLE IF NOT EXISTS public.game_leaderboards (
    id TEXT PRIMARY KEY,
    target_id TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT 'exam',
    mode TEXT NOT NULL DEFAULT 'race',
    class_name TEXT NOT NULL,
    student_stt INTEGER NOT NULL DEFAULT 0,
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

-- 9. Bucket lưu trữ ảnh hình học & đồ thị đề thi (Supabase Storage)
INSERT INTO storage.buckets (id, name, public)
VALUES ('exam-assets', 'exam-assets', true)
ON CONFLICT (id) DO NOTHING;

-- 10. Khóa chặt Row Level Security (RLS) trên toàn bộ 8 bảng — chỉ cấp quyền cho service_role
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_bank ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_leaderboards ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
    public.exams,
    public.classes,
    public.exam_attempts,
    public.submissions,
    public.game_rooms,
    public.teacher_profile,
    public.question_bank,
    public.game_leaderboards
FROM anon, authenticated;

GRANT ALL ON TABLE
    public.exams,
    public.classes,
    public.exam_attempts,
    public.submissions,
    public.game_rooms,
    public.teacher_profile,
    public.question_bank,
    public.game_leaderboards
TO service_role;
