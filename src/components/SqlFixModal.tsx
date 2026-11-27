"use client";

import { useState } from "react";
import { X, Copy, CheckCircle2, ExternalLink, ShieldCheck } from "lucide-react";

const SECURE_V1_SQL = `-- Schema & Bảo mật Chuẩn V1 (Bật RLS, chỉ mở cho SUPABASE_SERVICE_ROLE_KEY ở Server)
ALTER TABLE public.classes
  ADD COLUMN IF NOT EXISTS students JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS roster JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS groups JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS participation_logs JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS participation_config JSONB;

ALTER TABLE public.teacher_profile
  ADD COLUMN IF NOT EXISTS gemini_key_cipher TEXT;

ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS student_stt INTEGER,
  ADD COLUMN IF NOT EXISTS exam_code TEXT DEFAULT '101',
  ADD COLUMN IF NOT EXISTS tab_switches INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'online';

ALTER TABLE public.game_rooms
  ADD COLUMN IF NOT EXISTS room_data JSONB;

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

INSERT INTO storage.buckets (id, name, public)
VALUES ('exam-assets', 'exam-assets', true)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_bank ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_leaderboards ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.exams, public.classes, public.exam_attempts, public.submissions,
  public.game_rooms, public.teacher_profile, public.question_bank, public.game_leaderboards
FROM anon, authenticated;

GRANT ALL ON TABLE
  public.exams, public.classes, public.exam_attempts, public.submissions,
  public.game_rooms, public.teacher_profile, public.question_bank, public.game_leaderboards
TO service_role;`;

interface SqlFixModalProps {
  onClose: () => void;
}

export function SqlFixModal({ onClose }: SqlFixModalProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(SECURE_V1_SQL);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-lg flex flex-col gap-0 overflow-hidden">
        <div className="flex items-center gap-3 px-5 py-4 bg-emerald-50 dark:bg-emerald-950/60 border-b border-emerald-200 dark:border-emerald-800">
          <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
          <div className="flex-1">
            <div className="font-bold text-emerald-900 dark:text-emerald-200 text-sm">
              Cấu hình CSDL & Bảo mật Supabase Chuẩn V1
            </div>
            <div className="text-emerald-700 dark:text-emerald-400 text-xs mt-0.5">
              Bật Row Level Security (RLS) chống lộ đáp án & cập nhật đủ bảng V1
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-emerald-600 hover:text-emerald-900 dark:hover:text-emerald-200 cursor-pointer p-1 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-3 text-xs text-muted-foreground">
          <div className="flex items-start gap-2">
            <span className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">1</span>
            <span>
              Đặt biến môi trường server <code className="font-mono text-foreground">SUPABASE_URL</code> và{" "}
              <code className="font-mono text-foreground">SUPABASE_SERVICE_ROLE_KEY</code> trên Vercel / <code className="font-mono">.env.local</code> (không dùng <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>).
            </span>
          </div>
          <div className="flex items-start gap-2">
            <span className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">2</span>
            <span>
              Mở{" "}
              <a
                href="https://supabase.com/dashboard"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 hover:underline inline-flex items-center gap-0.5"
              >
                Supabase SQL Editor <ExternalLink className="w-3 h-3" />
              </a>
              , dán đoạn SQL bên dưới và bấm <strong className="text-foreground">Run</strong>.
            </span>
          </div>
        </div>

        <div className="px-5 pb-2">
          <pre className="bg-gray-950 text-green-400 text-[11px] font-mono rounded-xl p-4 max-h-56 overflow-auto whitespace-pre leading-relaxed">
            {SECURE_V1_SQL}
          </pre>
        </div>

        <div className="flex items-center gap-3 px-5 py-4 border-t border-border bg-muted/30">
          <button
            onClick={handleCopy}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer transition-colors"
          >
            {copied ? (
              <>
                <CheckCircle2 className="w-4 h-4" /> Đã sao chép SQL!
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" /> Sao chép lệnh SQL Chuẩn V1
              </>
            )}
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-border text-xs font-semibold hover:bg-muted cursor-pointer transition-colors"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
