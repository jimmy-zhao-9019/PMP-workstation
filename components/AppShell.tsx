"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import type { Store } from "@/lib/store";

const NAV = [
  { href: "/", label: "仪表盘", short: "仪表" },
  { href: "/materials", label: "资料库", short: "资料" },
  { href: "/videos", label: "视频学堂", short: "视频" },
  { href: "/quiz", label: "刷题中心", short: "刷题" },
  { href: "/wrong", label: "错题本", short: "错题" },
  { href: "/graph", label: "知识图谱", short: "图谱" },
  { href: "/ask", label: "AI 问答", short: "问答" },
  { href: "/plan", label: "学习计划", short: "计划" },
];

const ICONS: Record<string, ReactNode> = {
  仪表盘: (
    <path d="M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z" />
  ),
  资料库: <path d="M4 4h16v4H4V4zm0 6h16v4H4v-4zm0 6h16v4H4v-4z" />,
  视频学堂: (
    <path d="M4 4h16a2 2 0 012 2v12a2 2 0 01-2 2H4a2 2 0 01-2-2V6a2 2 0 012-2zm6 4v8l6-4-6-4z" />
  ),
  刷题中心: (
    <path d="M4 4h16v16H4V4zm2 4h12v2H6V8zm0 4h12v2H6v-2zm0 4h8v2H6v-2z" />
  ),
  错题本: (
    <path d="M12 2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 14.8 7.2 17l.9-5.4L4.2 7.7l5.4-.8L12 2z" />
  ),
  学习计划: (
    <path d="M5 3h14a2 2 0 012 2v16l-9-4-9 4V5a2 2 0 012-2zm0 2v12.7l7-3.1 7 3.1V5H5z" />
  ),
  知识图谱: (
    <path d="M12 2a3 3 0 012.83 4h.34A3 3 0 1118 11.83V13a3 3 0 11-2 2.83V16h-.17A3 3 0 119.17 16H9v-.17A3 3 0 116 13v-1.17A3 3 0 119.17 8h.34A3 3 0 0112 2zm0 2a1 1 0 100 2 1 1 0 000-2zM7 10a1 1 0 100 2 1 1 0 000-2zm10 0a1 1 0 100 2 1 1 0 000-2zm-5 6a1 1 0 100 2 1 1 0 000-2z" />
  ),
  "AI 问答": (
    <path d="M4 3h16a2 2 0 012 2v10a2 2 0 01-2 2H9l-5 4V5a2 2 0 012-2zm7 3v2h2V6h-2zm0 4v6h2v-6h-2z" />
  ),
};

function daysLeft(examDate?: string): number | null {
  if (!examDate) return null;
  const ms = new Date(examDate + "T00:00:00").getTime() - Date.now();
  return Math.max(0, Math.round(ms / 86400000));
}

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [store, setStore] = useState<Store>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    fetch("/api/store")
      .then((r) => r.json())
      .then((s: Store) => {
        setStore(s);
        if (!s.examDate) {
          // default exam date: 2026-09-12
          fetch("/api/store", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              examDate: "2026-09-12",
              startDate:
                new Date().toISOString().slice(0, 10),
            }),
          })
            .then((r) => r.json())
            .then((s2: Store) => setStore(s2));
        }
      })
      .finally(() => setLoaded(true));
  }, []);

  const left = daysLeft(store.examDate);
  const today = new Date().toISOString().slice(0, 10);
  const checkedIn = store.checkins?.[today];

  const checkIn = () => {
    const checkins = { ...(store.checkins || {}), [today]: true };
    fetch("/api/store", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checkins }),
    })
      .then((r) => r.json())
      .then((s: Store) => setStore(s));
  };

  return (
    <div className="flex h-full min-h-screen">
      {/* Sidebar */}
      <aside className="hidden w-56 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="px-5 py-5">
          <div className="text-lg font-semibold text-slate-800">PMP 学习工作站</div>
          <div className="mt-1 text-xs text-slate-400">备考辅助 · 刷题 + 计划</div>
        </div>
        <nav className="flex-1 space-y-1 px-3">
          {NAV.map((n) => {
            const active =
              n.href === "/" ? pathname === "/" : pathname.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                  active
                    ? "bg-brand-soft font-medium text-blue-700"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-5 w-5 fill-current"
                  aria-hidden
                >
                  {ICONS[n.label]}
                </svg>
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-slate-200 px-4 py-4">
          <div className="text-xs text-slate-500">距考试</div>
          <div className="text-2xl font-semibold text-slate-800">
            {left === null ? "—" : `${left} 天`}
          </div>
          <div className="mt-2 text-xs text-slate-400">
            {store.examDate || "2026-09-12"}
          </div>
          <button
            onClick={checkIn}
            disabled={!!checkedIn}
            className={`mt-3 w-full rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              checkedIn
                ? "cursor-default bg-slate-100 text-slate-400"
                : "bg-blue-600 text-white hover:bg-blue-700"
            }`}
          >
            {checkedIn ? "今日已打卡 ✓" : "今日打卡"}
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* mobile top bar */}
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:hidden">
          <span className="font-semibold text-slate-800">PMP 工作站</span>
          <span className="text-sm text-slate-500">
            距考 {left === null ? "—" : `${left}天`}
          </span>
        </header>
        {/* mobile nav */}
        <nav className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-2 py-2 md:hidden">
          {NAV.map((n) => {
            const active =
              n.href === "/" ? pathname === "/" : pathname.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs ${
                  active
                    ? "bg-brand-soft font-medium text-blue-700"
                    : "text-slate-600"
                }`}
              >
                {n.short}
              </Link>
            );
          })}
        </nav>
        <main className="flex-1 overflow-y-auto scroll-thin px-4 py-5 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
