"use client";

import { useEffect, useMemo, useState } from "react";
import type { Material } from "@/lib/plan";
import type { Store } from "@/lib/store";
import XmindViewer from "@/components/XmindViewer";

const MODULES = [
  { id: "guide", name: "学习说明" },
  { id: "textbook", name: "教材" },
  { id: "handout", name: "讲义" },
  { id: "mindmap", name: "思维导图" },
  { id: "practice", name: "练习" },
  { id: "mock", name: "模拟考试" },
];

function enc(p: string) {
  return encodeURIComponent(p);
}

export default function MaterialsPage() {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [store, setStore] = useState<Store>({});
  const [active, setActive] = useState<Material | null>(null);
  const [tab, setTab] = useState<string>("guide");

  useEffect(() => {
    fetch("/data/materials.json")
      .then((r) => r.json())
      .then((m: { resources: Material[] }) => setMaterials(m.resources || []));
    fetch("/api/store")
      .then((r) => r.json())
      .then((s: Store) => setStore(s));
  }, []);

  const grouped = useMemo(() => {
    const map: Record<string, Material[]> = {};
    for (const m of materials) {
      (map[m.module] ||= []).push(m);
    }
    return map;
  }, [materials]);

  const list = grouped[tab] || [];

  const openMaterial = (m: Material) => {
    setActive(m);
    const materials2 = {
      ...(store.materials || {}),
      [m.id]: { opened: ((store.materials?.[m.id]?.opened || 0) + 1), done: store.materials?.[m.id]?.done || false },
    };
    setStore((s) => ({ ...s, materials: materials2 }));
    fetch("/api/store", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ materials: materials2 }),
    }).catch(() => {});
  };

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-2xl font-semibold text-slate-800">资料库</h1>
      <p className="mt-1 text-sm text-slate-500">
        A001–A012 全部资料，按类型浏览。PDF 内嵌阅读，视频内嵌播放，docx/xmind 可下载。
      </p>

      <div className="mt-5 flex gap-6">
        {/* left: tabs + list */}
        <div className="w-full md:w-1/2">
          <div className="flex flex-wrap gap-2">
            {MODULES.map((mod) => (
              <button
                key={mod.id}
                onClick={() => setTab(mod.id)}
                className={`rounded-full px-3 py-1.5 text-sm transition-colors ${
                  tab === mod.id
                    ? "bg-blue-600 text-white"
                    : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                }`}
              >
                {mod.name}
                <span className="ml-1 text-xs opacity-70">
                  {(grouped[mod.id] || []).length}
                </span>
              </button>
            ))}
          </div>

          <div className="mt-4 space-y-2">
            {list.map((m) => (
              <button
                key={m.id}
                onClick={() => openMaterial(m)}
                className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-sm transition-colors ${
                  active?.id === m.id
                    ? "border-blue-300 bg-blue-50"
                    : "border-slate-200 bg-white hover:border-blue-200"
                }`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-slate-800">{m.name}</span>
                  {m.group && (
                    <span className="text-[11px] text-slate-400">{m.group}</span>
                  )}
                </span>
                <span className="ml-2 shrink-0 text-[11px] text-slate-400">
                  {m.ext.toUpperCase()}
                </span>
              </button>
            ))}
            {list.length === 0 && (
              <p className="text-sm text-slate-400">该分类暂无资料。</p>
            )}
          </div>
        </div>

        {/* right: viewer */}
        <div className="hidden w-1/2 md:block">
          <div className="sticky top-4 rounded-2xl border border-slate-200 bg-white p-3">
            {!active && (
              <div className="flex h-96 items-center justify-center text-sm text-slate-400">
                选择左侧资料开始查看
              </div>
            )}
            {active && (active.ext === "mp4" || active.ext === "mov") && (
              <video
                key={active.id}
                controls
                className="h-72 w-full rounded-lg bg-black"
                src={`/api/file?path=${enc(active.relpath)}`}
              />
            )}
            {active && active.ext === "pdf" && (
              <iframe
                key={active.id}
                className="h-[28rem] w-full rounded-lg"
                src={`/api/file?path=${enc(active.relpath)}`}
                title={active.name}
              />
            )}
            {active && active.ext === "xmind" && (
              <XmindViewer relpath={active.relpath} />
            )}
            {active && active.ext === "docx" && (
              <div className="flex h-96 flex-col items-center justify-center gap-3 text-sm text-slate-500">
                <span>{active.name}</span>
                <a
                  href={`/api/file?path=${enc(active.relpath)}`}
                  download={active.name}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
                >
                  下载 / 打开
                </a>
              </div>
            )}
            {active && (
              <div className="mt-2 truncate text-xs text-slate-400">
                {active.relpath}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
