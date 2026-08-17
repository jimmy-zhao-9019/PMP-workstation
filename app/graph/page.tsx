"use client";

import { useEffect, useMemo, useState } from "react";
import KnowledgeGraph, {
  DOMAIN_COLOR,
  type GEdge,
  type GNode,
} from "@/components/KnowledgeGraph";

type Graph = { nodes: GNode[]; edges: GEdge[]; stats: Record<string, number> };
type Q = { id: string; stem: string; options: string[]; answer: string | null };

const TYPES = [
  { k: "全部", label: "全部" },
  { k: "domain", label: "考试领域" },
  { k: "group", label: "过程组" },
  { k: "area", label: "知识领域" },
  { k: "process", label: "49 过程" },
  { k: "concept", label: "敏捷与概念" },
];

export default function GraphPage() {
  const [g, setG] = useState<Graph | null>(null);
  const [bank, setBank] = useState<Q[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [domain, setDomain] = useState("全部");
  const [type, setType] = useState("全部");
  const [query, setQuery] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [view, setView] = useState<"graph" | "list">("graph");

  useEffect(() => {
    fetch("/data/pmp-graph.json")
      .then((r) => r.json())
      .then(setG);
    fetch("/data/questions.json")
      .then((r) => r.json())
      .then(setBank);
    const u = new URL(window.location.href);
    const n = u.searchParams.get("node");
    if (n) setSel(n);
  }, []);

  const node = useMemo(
    () => g?.nodes.find((n) => n.id === sel) || null,
    [g, sel],
  );

  const relNodes = useMemo(() => {
    if (!g || !sel) return [];
    const ids = new Set<string>();
    for (const e of g.edges) {
      if (e.source === sel) ids.add(e.target);
      if (e.target === sel) ids.add(e.source);
    }
    return g.nodes.filter((n) => ids.has(n.id));
  }, [g, sel]);

  const sampleQs = useMemo(() => {
    if (!node || bank.length === 0) return [];
    const set = new Set(node.qids);
    return bank.filter((q) => set.has(q.id)).slice(0, 6);
  }, [node, bank]);

  const listNodes = useMemo(() => {
    if (!g) return [];
    const q = query.trim().toLowerCase();
    return g.nodes
      .filter((n) => {
        if (domain !== "全部" && n.domain !== domain) return false;
        if (type !== "全部" && n.type !== type) return false;
        if (q && !(n.name + n.keywords.join(" ")).toLowerCase().includes(q))
          return false;
        return true;
      })
      .sort((a, b) => (a.code || "z").localeCompare(b.code || "z"));
  }, [g, domain, type, query]);

  const saveNode = async () => {
    if (!node) return;
    setSaved("saving");
    const r = await fetch("/api/obsidian", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "node", nodeId: node.id }),
    });
    const j = (await r.json()) as { ok?: boolean; rel?: string; error?: string };
    setSaved(j.ok ? `已存入 ${j.rel}` : `失败：${j.error}`);
  };

  if (!g) {
    return (
      <div className="mx-auto max-w-6xl">
        <h1 className="text-2xl font-semibold text-slate-800">知识图谱</h1>
        <p className="mt-4 text-sm text-slate-500">正在加载图谱…</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-800">PMP 知识图谱</h1>
          <p className="mt-1 text-sm text-slate-500">
            {g.stats.processes} 个标准过程 · {g.stats.concepts} 个敏捷与通用概念 ·{" "}
            {g.stats.areas} 个知识领域 · 共 {g.stats.nodes} 节点 / {g.stats.edges} 关系
          </p>
        </div>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
          {(["graph", "list"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`rounded-lg px-3 py-1.5 text-xs ${
                view === v ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"
              }`}
            >
              {v === "graph" ? "图谱视图" : "清单视图"}
            </button>
          ))}
        </div>
      </div>

      {/* 筛选 */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索知识点、关键词，如 挣值 / 冲突 / 关键路径"
          className="w-64 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400"
        />
        <select
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          className="rounded-xl border border-slate-200 px-2.5 py-2 text-sm text-slate-600 outline-none"
        >
          <option value="全部">全部领域</option>
          {Object.entries(DOMAIN_COLOR).map(([k, v]) => (
            <option key={k} value={k}>
              {v.text}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap gap-1.5">
          {TYPES.map((t) => (
            <button
              key={t.k}
              onClick={() => setType(t.k)}
              className={`rounded-full px-2.5 py-1 text-xs ${
                type === t.k
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_340px]">
        <div>
          {view === "graph" ? (
            <KnowledgeGraph
              nodes={g.nodes}
              edges={g.edges}
              selected={sel}
              onSelect={setSel}
              filterDomain={domain}
              filterType={type}
              query={query}
            />
          ) : (
            <div className="max-h-[64vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white">
              {listNodes.map((n) => {
                const c = DOMAIN_COLOR[n.domain] || DOMAIN_COLOR["d-process"];
                return (
                  <button
                    key={n.id}
                    onClick={() => setSel(n.id)}
                    className={`flex w-full items-start gap-3 border-b border-slate-100 px-4 py-2.5 text-left hover:bg-slate-50 ${
                      sel === n.id ? "bg-blue-50" : ""
                    }`}
                  >
                    <span
                      className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                      style={{ background: c.fill }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="text-sm text-slate-800">
                        {n.code ? (
                          <span className="mr-1.5 font-mono text-xs text-slate-400">
                            {n.code}
                          </span>
                        ) : null}
                        {n.name}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-slate-400">
                        {n.area || n.cat || ""} · {n.summary.slice(0, 46)}…
                      </span>
                    </span>
                    {n.qcount > 0 && (
                      <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                        {n.qcount} 题
                      </span>
                    )}
                  </button>
                );
              })}
              {listNodes.length === 0 && (
                <div className="p-6 text-center text-sm text-slate-400">
                  无匹配知识点
                </div>
              )}
            </div>
          )}
        </div>

        {/* 详情侧栏 */}
        <div className="max-h-[64vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4">
          {!node ? (
            <div className="py-10 text-center text-sm text-slate-400">
              点击图中节点查看详情
              <div className="mt-2 text-xs">
                含定义、关键产出、考试要点、关联题目
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  {node.code && (
                    <div className="font-mono text-xs text-slate-400">
                      {node.code}
                    </div>
                  )}
                  <h2 className="text-base font-semibold text-slate-800">
                    {node.name}
                  </h2>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {node.area && (
                      <Tag>{node.area}</Tag>
                    )}
                    {node.group && <Tag>{node.group}过程组</Tag>}
                    {node.cat && <Tag>{node.cat}</Tag>}
                    <Tag>
                      {(DOMAIN_COLOR[node.domain] || DOMAIN_COLOR["d-process"]).text}
                    </Tag>
                  </div>
                </div>
              </div>

              <Section title="定义">{node.summary}</Section>
              {node.outputs && <Section title="关键产出">{node.outputs}</Section>}
              {node.exam && (
                <Section title="考试要点" accent>
                  {node.exam}
                </Section>
              )}

              {node.keywords.length > 1 && (
                <div className="mt-3">
                  <div className="text-[11px] font-medium text-slate-400">关键词</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {[...new Set(node.keywords)].slice(0, 14).map((k) => (
                      <button
                        key={k}
                        onClick={() => setQuery(k)}
                        className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-200"
                      >
                        {k}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {relNodes.length > 0 && (
                <div className="mt-3">
                  <div className="text-[11px] font-medium text-slate-400">
                    相邻知识点（{relNodes.length}）
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {relNodes.slice(0, 12).map((r) => (
                      <button
                        key={r.id}
                        onClick={() => setSel(r.id)}
                        className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] text-blue-700 hover:bg-blue-100"
                      >
                        {r.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {node.qcount > 0 && (
                <div className="mt-4 rounded-xl bg-slate-50 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-600">
                      题库关联 {node.qcount} 题
                    </span>
                    <a
                      href={`/quiz?node=${encodeURIComponent(node.id)}&kw=${encodeURIComponent(node.name)}`}
                      className="text-[11px] text-blue-600 hover:underline"
                    >
                      去练这些题
                    </a>
                  </div>
                  <div className="mt-2 space-y-1">
                    {sampleQs.map((q) => (
                      <div
                        key={q.id}
                        className="truncate text-[11px] text-slate-500"
                        title={q.stem}
                      >
                        · {q.stem.slice(0, 42)}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={`/ask?q=${encodeURIComponent(`请系统讲解 PMP 知识点「${node.name}」，包括它的定位、常见考法和易混淆点`)}&node=${encodeURIComponent(node.id)}`}
                  className="flex-1 rounded-xl bg-blue-600 px-3 py-2 text-center text-xs font-medium text-white hover:bg-blue-700"
                >
                  让 AI 深入讲解
                </a>
                <button
                  onClick={saveNode}
                  className="rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-600 hover:bg-slate-200"
                >
                  存入 Obsidian
                </button>
              </div>
              {saved && (
                <div className="mt-2 text-[11px] text-slate-500">
                  {saved === "saving" ? "写入中…" : saved}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
      {children}
    </span>
  );
}

function Section({
  title,
  children,
  accent,
}: {
  title: string;
  children: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <div className="mt-3">
      <div className="text-[11px] font-medium text-slate-400">{title}</div>
      <div
        className={`mt-1 rounded-lg px-2.5 py-2 text-[12.5px] leading-6 ${
          accent ? "bg-amber-50 text-amber-900" : "bg-slate-50 text-slate-700"
        }`}
      >
        {children}
      </div>
    </div>
  );
}
