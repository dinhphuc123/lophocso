"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  FileText,
  Gamepad2,
  Users,
  Menu,
} from "lucide-react";

interface TeacherMobileNavProps {
  onOpenMenu: () => void;
}

const TABS = [
  { label: "Tổng quan", href: "/teacher/dashboard", icon: LayoutDashboard },
  { label: "Đề thi", href: "/teacher/exams", icon: FileText },
  { label: "Game", href: "/teacher/games", icon: Gamepad2 },
  { label: "Lớp học", href: "/teacher/classes", icon: Users },
] as const;

export function TeacherMobileNav({ onOpenMenu }: TeacherMobileNavProps) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Điều hướng nhanh giáo viên"
      className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-card/95 backdrop-blur-xl border-t border-border/90 shadow-[0_-8px_24px_-12px_rgba(15,23,42,0.12)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-16 px-1.5">
        {TABS.map((tab) => {
          const isActive =
            pathname === tab.href ||
            (tab.href !== "/teacher/dashboard" && pathname.startsWith(tab.href));
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={isActive ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl min-h-[44px] transition-colors ${
                isActive
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span
                className={`flex items-center justify-center w-10 h-7 rounded-full transition-colors ${
                  isActive ? "bg-blue-50 dark:bg-blue-950/70" : ""
                }`}
              >
                <Icon className={`w-5 h-5 ${isActive ? "stroke-[2.4]" : "stroke-[1.9]"}`} />
              </span>
              <span className={`text-[11px] leading-none ${isActive ? "font-bold" : "font-medium"}`}>
                {tab.label}
              </span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Mở thêm chức năng"
          className="flex flex-col items-center justify-center gap-1 rounded-xl min-h-[44px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
        >
          <span className="flex items-center justify-center w-10 h-7 rounded-full">
            <Menu className="w-5 h-5 stroke-[1.9]" />
          </span>
          <span className="text-[11px] leading-none font-medium">Thêm</span>
        </button>
      </div>
    </nav>
  );
}
