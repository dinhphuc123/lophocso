"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Bell, Menu, Moon, Plus, Sun, User } from "lucide-react";

interface TeacherHeaderProps {
  onOpenSidebar: () => void;
}

function getInitialGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 11) return "Chào buổi sáng, Thầy/Cô";
  if (hour >= 11 && hour < 14) return "Chào buổi trưa, Thầy/Cô";
  if (hour >= 14 && hour < 18) return "Chào buổi chiều, Thầy/Cô";
  return "Chào buổi tối, Thầy/Cô";
}

export function TeacherHeader({ onOpenSidebar }: TeacherHeaderProps) {
  const [greeting, setGreeting] = useState("Xin chào, Thầy/Cô");
  const [teacherName, setTeacherName] = useState("Giáo viên");
  const [school, setSchool] = useState("Lớp Học Số · lophocso.edu.vn");
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    // Client-only local timezone greeting avoids UTC/VN SSR hydration #418 mismatch
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGreeting(getInitialGreeting());
    try {
      const savedTheme = localStorage.getItem("lhs_theme");
      if (savedTheme === "dark") {
        document.documentElement.classList.add("dark");
        setDarkMode(true);
      }
    } catch {}
    fetch("/api/teacher/profile")
      .then((r) => r.json())
      .then((data) => {
        if (data.success && data.profile) {
          if (data.profile.name) setTeacherName(data.profile.name);
          if (data.profile.school) setSchool(data.profile.school);
        }
      })
      .catch(() => {});
  }, []);

  const toggleTheme = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("lhs_theme", next ? "dark" : "light");
    } catch {}
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-card/90 backdrop-blur-xl border-b border-border/80 flex items-center justify-between px-4 sm:px-6 md:px-8">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onOpenSidebar}
          className="lg:hidden w-10 h-10 flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer shrink-0"
          aria-label="Mở menu điều hướng"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0">
          <h1 className="text-base sm:text-lg font-extrabold text-foreground tracking-tight flex items-center gap-1.5 truncate">
            <span className="truncate">{greeting}</span>
            <span className="text-base sm:text-lg shrink-0">👋</span>
          </h1>
          <p className="text-xs text-muted-foreground hidden sm:block truncate">
            Quản lý đề thi, lớp học và tổ chức đấu trường tương tác trực tiếp
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <Link
          href="/teacher/exams/create"
          className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Tạo đề mới</span>
        </Link>

        <button
          type="button"
          onClick={toggleTheme}
          className="w-10 h-10 flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
          title={darkMode ? "Chuyển sang giao diện Sáng" : "Chuyển sang giao diện Tối"}
          aria-label="Đổi giao diện Sáng / Tối"
        >
          {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
        </button>

        {/* Notifications */}
        <button 
          className="relative w-10 h-10 flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
          title="Thông báo hệ thống"
          aria-label="Thông báo hệ thống"
        >
          <Bell className="w-4 h-4" />
          <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-blue-600 ring-2 ring-card" />
        </button>

        {/* User profile link */}
        <Link 
          href="/teacher/settings" 
          title="Cài đặt tài khoản"
          className="flex items-center gap-2.5 pl-2.5 border-l border-border/80 hover:opacity-85 transition-opacity"
        >
          <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 text-white flex items-center justify-center font-semibold text-xs shadow-xs">
            <User className="w-4 h-4" />
          </div>
          <div className="hidden md:block text-left text-xs max-w-[150px]">
            <div className="font-bold text-foreground leading-tight truncate">{teacherName}</div>
            <div className="text-[11px] text-muted-foreground truncate">{school}</div>
          </div>
        </Link>
      </div>
    </header>
  );
}
