"use client";

import { useEffect, useMemo, useState } from "react";
import type { Material } from "@/lib/plan";
import type { Store } from "@/lib/store";

const GROUPS = [
  "第六版精讲",
  "第七版精讲",
  "冲刺串讲",
  "模考讲题·一",
  "模考讲题·二",
];

function enc(p: string) {
  return encodeURIComponent(p);
}

export default function VideosPage() {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [store, setStore] = useState<Store>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [group, setGroup] = useState<string>(GROUPS[0]);

  useEffect(() => {
    fetch("/data/materials.json")
      .then((r) => r.json())
      .then((m: { resources: Material[] }) => {
        const vids = (m.resources || []).filter((x) => x.type === "video");
        setMaterials(vids);
        if (vids.length) setActiveId(vids[0].id);
      });
    fetch("/api/store")
      .then((r) => r.json())
      .then((s: Store) => setStore(s));
  }, []);

  const byGroup = useMemo(() => {
    const map: Record<string, Material[]> = {};
    for (const m of materials) {
      if (m.group) (map[m.group] ||= []).push(m);
    }
    return map;
  }, [materials]);

  const active = materials.find((m) => m.id === activeId) || null;
  const list = byGroup[group] || [];

  const markDone = (id: string, done: boolean) => {
    const vp = { ...(store.videoProgress || {}), [id]: { position: store.videoProgress?.[id]?.position || 0, done } };
    const ns = { ...store, videoProgress: vp };
    setStore(ns);
    fetch("/api/store", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoProgress: vp }),
    }).catch(() => {});
  };

  const total = materials.length;
  const done = materials.filter((m) => store.videoProgress?.[m.id]?.done).length;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-800">视频学堂</h1>
          <p className="mt-1 text-sm text-slate-500">
            精讲视频 + 冲刺 + 模考讲题。看完一节点「完成」记录进度。
          </p>
        </div>
        <div className="text-sm text-slate-500">
          已完成 <span className="font-semibold text-slate-700">{done}</span> / {total}
        </div>
      </div>

      <div className="mt-5 flex gap-6">
        <div className="w-full md:w-1/2">
          <div className="flex flex-wrap gap-2">
            {GROUPS.map((g) => (
              <button
                key={g}
                onClick={() => setGroup(g)}
                className={`rounded-full px-3 py-1.5 text-sm transition-colors ${
                  group === g
                    ? "bg-blue-600 text-white"
                    : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                }`}
              >
                {g}
                <span className="ml-1 text-xs opacity-70">
                  {(byGroup[g] || []).length}
                </span>
              </button>
            ))}
          </div>

          <div className="mt-4 space-y-2">
            {list.map((m, i) => {
              const isDone = store.videoProgress?.[m.id]?.done;
              return (
                <button
                  key={m.id}
                  onClick={() => setActiveId(m.id)}
                  className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors ${
                    activeId === m.id
                      ? "border-blue-300 bg-blue-50"
                      : "border-slate-200 bg-white hover:border-blue-200"
                  }`}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs text-slate-500">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-slate-800">
                    {m.name.replace(/\.mp4$/, "")}
                  </span>
                  {isDone && (
                    <span className="shrink-0 text-xs text-emerald-600">✓</span>
                  )}
                </button>
              );
            })}
            {list.length === 0 && (
              <p className="text-sm text-slate-400">该分组暂无视频。</p>
            )}
          </div>
        </div>

        <div className="hidden w-1/2 md:block">
          <div className="sticky top-4 rounded-2xl border border-slate-200 bg-white p-3">
            {active ? (
              <>
                <video
                  key={active.id}
                  controls
                  autoPlay
                  className="aspect-video w-full rounded-lg bg-black"
                  src={`/api/file?path=${enc(active.relpath)}`}
                />
                <div className="mt-2 flex items-center justify-between">
                  <span className="truncate text-sm text-slate-700">
                    {active.name.replace(/\.mp4$/, "")}
                  </span>
                  <button
                    onClick={() =>
                      markDone(active.id, !store.videoProgress?.[active.id]?.done)
                    }
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                      store.videoProgress?.[active.id]?.done
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {store.videoProgress?.[active.id]?.done ? "已完成 ✓" : "标记完成"}
                  </button>
                </div>
              </>
            ) : (
              <div className="flex h-96 items-center justify-center text-sm text-slate-400">
                选择视频开始播放
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
