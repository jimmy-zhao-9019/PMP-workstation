"use client";

import { useEffect, useMemo, useState } from "react";
import type { Store, PlanTask } from "@/lib/store";
import type { Material } from "@/lib/plan";
import { generatePlan } from "@/lib/plan";

const PHASES = ["基础", "提升", "冲刺"];

export default function PlanPage() {
  const [store, setStore] = useState<Store>({});
  const [materials, setMaterials] = useState<Material[]>([]);
  const [examDate, setExamDate] = useState("2026-09-12");

  useEffect(() => {
    fetch("/api/store")
      .then((r) => r.json())
      .then((s: Store) => {
        setStore(s);
        setExamDate(s.examDate || "2026-09-12");
        if (!s.plan) buildPlan(s);
      });
    fetch("/data/materials.json")
      .then((r) => r.json())
      .then((m: { resources: Material[] }) => setMaterials(m.resources || []));
  }, []);

  const buildPlan = (s: Store) => {
    fetch("/data/materials.json")
      .then((r) => r.json())
      .then((m: { resources: Material[] }) => {
        const plan = generatePlan(
          m.resources || [],
          s.examDate || "2026-09-12",
          s.startDate || new Date().toISOString().slice(0, 10),
        );
        const ns = { ...s, plan };
        setStore(ns);
        fetch("/api/store", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plan }),
        }).catch(() => {});
      });
  };

  const saveExam = () => {
    const ns = { ...store, examDate };
    setStore(ns);
    fetch("/api/store", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ examDate }),
    }).catch(() => {});
    buildPlan(ns);
  };

  const toggleTask = (id: string) => {
    const plan = (store.plan || []).map((t) =>
      t.id === id ? { ...t, done: !t.done } : t,
    );
    const ns = { ...store, plan };
    setStore(ns);
    fetch("/api/store", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan }),
    }).catch(() => {});
  };

  const phaseStats = useMemo(() => {
    const plan = store.plan || [];
    return PHASES.map((p) => {
      const tasks = plan.filter((t) => t.phase === p);
      const done = tasks.filter((t) => t.done).length;
      return { phase: p, total: tasks.length, done };
    });
  }, [store.plan]);

  const today = new Date().toISOString().slice(0, 10);
  const upcoming = (store.plan || [])
    .filter((t) => t.date >= today)
    .slice(0, 10);

  const checkinDays = Object.values(store.checkins || {}).filter(Boolean).length;

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-800">学习计划</h1>
          <p className="mt-1 text-sm text-slate-500">
            内置 A001 三轮复习法，按考试日期自动排程（已压缩进你的复习周期）。
          </p>
        </div>
        <div className="flex items-end gap-2">
          <div>
            <div className="text-xs text-slate-400">考试日期</div>
            <input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
            />
          </div>
          <button
            onClick={saveExam}
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700"
          >
            重排
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-3 gap-3">
        {phaseStats.map((s) => (
          <div key={s.phase} className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-sm text-slate-600">第 {s.phase}阶段</div>
            <div className="mt-1 text-xl font-semibold text-slate-800">
              {s.done}/{s.total}
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100">
              <div
                className="h-1.5 rounded-full bg-blue-600"
                style={{ width: s.total ? `${(s.done / s.total) * 100}%` : "0%" }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-800">近期任务</h2>
        {upcoming.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">暂无排程，点击右上「重排」生成。</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {upcoming.map((t: PlanTask) => (
              <li
                key={t.id}
                className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
              >
                <span className="min-w-0">
                  <span className="mr-2 rounded bg-blue-100 px-1.5 py-0.5 text-[11px] text-blue-700">
                    {t.date.slice(5)}
                  </span>
                  <span className="text-sm text-slate-700">{t.title}</span>
                </span>
                <button
                  onClick={() => toggleTask(t.id)}
                  className={`shrink-0 rounded-md px-2.5 py-1 text-xs ${
                    t.done
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-white text-slate-500 ring-1 ring-slate-200"
                  }`}
                >
                  {t.done ? "已完成" : "标记"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-5 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
        <span>累计打卡</span>
        <span className="text-lg font-semibold text-slate-800">{checkinDays}</span>
        <span>天 · 保持连续性能提升 retention</span>
      </div>
    </div>
  );
}
