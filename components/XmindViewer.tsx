"use client";

import { useEffect, useState } from "react";

type MindNode = { title: string; children: MindNode[] };

function enc(p: string) {
  return encodeURIComponent(p);
}

function Branch({ node, depth }: { node: MindNode; depth: number }) {
  const [open, setOpen] = useState(depth < 2);
  const hasChildren = node.children && node.children.length > 0;
  const palette = [
    "bg-blue-600",
    "bg-emerald-600",
    "bg-amber-500",
    "bg-violet-600",
    "bg-rose-500",
    "bg-cyan-600",
  ];
  const color = palette[depth % palette.length];
  return (
    <div className="relative">
      <div className="flex items-start gap-2 py-1">
        {hasChildren ? (
          <button
            onClick={() => setOpen((o) => !o)}
            className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs text-slate-600 hover:bg-slate-300"
            aria-label={open ? "折叠" : "展开"}
          >
            {open ? "−" : "+"}
          </button>
        ) : (
          <span className="mt-2 ml-1 mr-1 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300" />
        )}
        <div
          className={`rounded-lg px-3 py-1.5 text-sm leading-6 ${
            depth === 0
              ? "font-semibold text-white " + color
              : "bg-white text-slate-700 ring-1 ring-slate-200"
          }`}
        >
          {node.title}
          {hasChildren && (
            <span className="ml-2 text-xs text-slate-400">
              ({node.children.length})
            </span>
          )}
        </div>
      </div>
      {hasChildren && open && (
        <div className="ml-6 border-l border-slate-200 pl-3">
          {node.children.map((c, i) => (
            <Branch key={i} node={c} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function XmindViewer({ relpath }: { relpath: string }) {
  const [tree, setTree] = useState<MindNode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    setError(null);
    setTree(null);
    fetch(`/api/xmind?path=${enc(relpath)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("加载失败 " + r.status))))
      .then((d: MindNode) => setTree(d))
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, [relpath]);

  return (
    <div className="max-h-[34rem] overflow-auto rounded-lg bg-slate-50 p-4">
      {loading && <div className="py-10 text-center text-sm text-slate-400">加载思维导图中…</div>}
      {error && (
        <div className="py-6 text-center text-sm text-rose-600">
          {error}
          <div className="mt-2">
            <a
              href={`/api/file?path=${enc(relpath)}`}
              download
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-white hover:bg-blue-700"
            >
              下载原文件
            </a>
          </div>
        </div>
      )}
      {tree && <Branch node={tree} depth={0} />}
    </div>
  );
}
