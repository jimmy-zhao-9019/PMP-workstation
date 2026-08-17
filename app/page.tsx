"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Store } from "@/lib/store";
import type { Material } from "@/lib/plan";

type BankQ = {
  id: string;
  category: string;
  domain: string;
  answer: string | null;
  multiple: boolean;
};

type KbStatus = {
  ollama: {
    alive: boolean;
    models: string[];
    chatModel: string;
    embedModel: string;
  };
  index: { builtAt: string; count: number; model: string } | null;
  available: { total: number; bySource: Record<string, number> };
};

export default function Dashboard() {
  const [store, setStore] = useState<Store>({});
  const [materials, setMaterials] = useState<Material[]>([]);
  const [bank, setBank] = useState<BankQ[]>([]);
  const [loading, setLoading] = useState(true);
  const [kb, setKb] = useState<KbStatus | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/store").then((r) => r.json()),
      fetch("/data/materials.json").then((r) => r.json()),
      fetch("/data/questions.json").then((r) => r.json()).catch(() => []),
    ]).then(([s, m, q]: [Store, { resources: Material[] }, BankQ[]]) => {
      setStore(s);
      setMaterials(m.resources || []);
      setBank(q || []);
      setLoading(false);
    });
    fetch("/api/kb")
      .then((r) => r.json())
      .then((d: KbStatus) => setKb(d))
      .catch(() => setKb(null));
  }, []);

  const stats = useMemo(() => {
    const videos = materials.filter((m) => m.type === "video");
    const videoDone = videos.filter(
      (v) => store.videoProgress?.[v.id]?.done,
    ).length;
    const quizKeys = Object.keys(store.quiz || {});
    const answered = quizKeys.length;
    const correctTotal = quizKeys.reduce(
      (a, k) => a + (store.quiz?.[k]?.correct || 0),
      0,
    );
    const wrongTotal = quizKeys.reduce(
      (a, k) => a + (store.quiz?.[k]?.wrong || 0),
      0,
    );
    const wrongCount = quizKeys.filter((k) => (store.quiz?.[k]?.wrong || 0) > 0)
      .length;
    const rate =
      correctTotal + wrongTotal > 0
        ? Math.round((correctTotal / (correctTotal + wrongTotal)) * 100)
        : 0;
    const checkinDays = Object.values(store.checkins || {}).filter(Boolean)
      .length;
    const totalQ = bank.length;
    return {
      videos: videos.length,
      videoDone,
      answered,
      totalQ,
      rate,
      wrongCount,
      checkinDays,
    };
  }, [store, materials, bank]);

  const today = new Date().toISOString().slice(0, 10);
  const todaysTasks = (store.plan || []).filter((t) => t.date === today);

  if (loading) {
    return <div className="text-slate-400">加载中…</div>;
  }

  const cards = [
    {
      label: "视频进度",
      value: `${stats.videoDone}/${stats.videos}`,
      sub: "已完成 / 总课程",
      href: "/videos",
      color: "bg-blue-50 text-blue-700",
    },
    {
      label: "刷题量",
      value: `${stats.answered}`,
      sub: `题库共 ${stats.totalQ} 题`,
      href: "/quiz",
      color: "bg-amber-50 text-amber-700",
    },
    {
      label: "正确率",
      value: `${stats.rate}%`,
      sub: "累计作答",
      href: "/quiz",
      color: "bg-emerald-50 text-emerald-700",
    },
    {
      label: "待复习错题",
      value: `${stats.wrongCount}`,
      sub: "错题库",
      href: "/wrong",
      color: "bg-rose-50 text-rose-700",
    },
    {
      label: "累计打卡",
      value: `${stats.checkinDays} 天`,
      sub: "学习连续性",
      href: "/plan",
      color: "bg-violet-50 text-violet-700",
    },
  ];

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-semibold text-slate-800">学习仪表盘</h1>
      <p className="mt-1 text-sm text-slate-500">
        高效备考 · 看视频 + 刷题 + 错题复习。今天也要稳稳推进。
      </p>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {cards.map((c) => (
          <Link key={c.label} href={c.href}>
            <div className={`rounded-2xl ${c.color} p-4 transition-shadow hover:shadow-md`}>
              <div className="text-xs opacity-80">{c.label}</div>
              <div className="mt-1 text-2xl font-semibold">{c.value}</div>
              <div className="mt-1 text-[11px] opacity-70">{c.sub}</div>
            </div>
          </Link>
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-800">今日任务</h2>
          {todaysTasks.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">
              今天计划里没有排任务，去「学习计划」查看完整排程，或直接开始刷题。
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {todaysTasks.map((t) => (
                <li
                  key={t.id}
                  className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"
                >
                  <span className="text-slate-700">
                    <span className="mr-2 rounded bg-blue-100 px-1.5 py-0.5 text-[11px] text-blue-700">
                      {t.phase}
                    </span>
                    {t.title}
                  </span>
                  <span className="text-xs text-slate-400">
                    {t.done ? "已完成" : "待完成"}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link
            href="/plan"
            className="mt-4 inline-block text-sm font-medium text-blue-600 hover:underline"
          >
            查看完整学习计划 →
          </Link>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-800">快速入口</h2>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <QuickLink href="/quiz" title="开始刷题" desc="答完自动弹 AI 解析" />
            <QuickLink href="/graph" title="知识图谱" desc="93 知识点 · 可视化" />
            <QuickLink href="/ask" title="AI 问答" desc="本地模型 + 知识库" />
            <QuickLink href="/wrong" title="复习错题" desc="间隔重复巩固" />
            <QuickLink href="/videos" title="继续看课" desc="第六/七版精讲" />
            <QuickLink href="/materials" title="资料库" desc="教材/讲义/导图" />
          </div>
          <div className="mt-5 rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
            提示：A001 建议「看视频 + 刷题、不啃书」，三轮复习法已内置到「学习计划」。
            距离考试 {store.examDate || "2026-09-12"}，时间紧，优先刷模考与错题。
          </div>
        </section>
      </div>

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-800">
            本地 AI 学习中枢
          </h2>
          <span className="text-[11px] text-slate-400">
            全部在本机运行，数据不出网
          </span>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  kb?.ollama.alive ? "bg-emerald-500" : "bg-slate-300"
                }`}
              />
              本地模型
            </div>
            <div className="mt-1 truncate text-sm font-medium text-slate-800">
              {kb ? kb.ollama.chatModel : "检测中…"}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-slate-400">
              向量：{kb ? kb.ollama.embedModel : "—"}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-xs text-slate-500">知识库索引</div>
            <div className="mt-1 text-sm font-medium text-slate-800">
              {kb?.index ? `${kb.index.count} 片段` : "未建索引"}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">
              {kb?.index
                ? `更新于 ${kb.index.builtAt.slice(0, 10)}`
                : `可索引 ${kb?.available.total ?? 0} 片段`}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-xs text-slate-500">知识图谱</div>
            <div className="mt-1 text-sm font-medium text-slate-800">
              {kb?.available.bySource.graph ?? 0} 知识点
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">
              教材 {kb?.available.bySource.material ?? 0} · 笔记{" "}
              {kb?.available.bySource.obsidian ?? 0}
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 text-sm">
          <Link
            href="/ask"
            className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700"
          >
            去问答
          </Link>
          <Link
            href="/graph"
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-slate-700 hover:bg-slate-50"
          >
            看知识图谱
          </Link>
          <Link
            href="/quiz"
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-slate-700 hover:bg-slate-50"
          >
            刷题（自动出解析）
          </Link>
        </div>
      </section>
    </div>
  );
}

function QuickLink({
  href,
  title,
  desc,
}: {
  href: string;
  title: string;
  desc: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-xl border border-slate-200 p-3 transition-colors hover:border-blue-300 hover:bg-blue-50"
    >
      <div className="text-sm font-medium text-slate-800">{title}</div>
      <div className="mt-0.5 text-[11px] text-slate-400">{desc}</div>
    </Link>
  );
}
