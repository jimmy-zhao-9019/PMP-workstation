"use client";

/**
 * PMP 知识图谱可视化。纯 SVG + 自写力导向布局，无第三方依赖。
 * 支持：缩放拖拽、节点点击、按考试领域配色、题目数量映射节点大小。
 */
import { useEffect, useMemo, useRef, useState } from "react";

export type GNode = {
  id: string;
  type: string;
  name: string;
  label: string;
  code?: string;
  area?: string;
  group?: string;
  cat?: string;
  summary: string;
  outputs?: string;
  exam?: string;
  keywords: string[];
  domain: string;
  qids: string[];
  qcount: number;
};
export type GEdge = { source: string; target: string; rel: string };

type Sim = { id: string; x: number; y: number; vx: number; vy: number; r: number };

export const DOMAIN_COLOR: Record<string, { fill: string; ring: string; text: string }> = {
  "d-people": { fill: "#f59e0b", ring: "#fbbf24", text: "人" },
  "d-process": { fill: "#3b82f6", ring: "#60a5fa", text: "过程" },
  "d-business": { fill: "#10b981", ring: "#34d399", text: "商业环境" },
};

const TYPE_R: Record<string, number> = {
  domain: 26,
  group: 18,
  area: 15,
  process: 8,
  concept: 9,
};

export default function KnowledgeGraph({
  nodes,
  edges,
  selected,
  onSelect,
  filterDomain,
  filterType,
  query,
}: {
  nodes: GNode[];
  edges: GEdge[];
  selected: string | null;
  onSelect: (id: string) => void;
  filterDomain: string;
  filterType: string;
  query: string;
}) {
  const W = 1000;
  const H = 720;
  const [sim, setSim] = useState<Sim[]>([]);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return nodes.filter((n) => {
      if (filterDomain !== "全部" && n.domain !== filterDomain) return false;
      if (filterType !== "全部" && n.type !== filterType) return false;
      if (q) {
        const hay = (n.name + n.keywords.join(" ") + (n.summary || "")).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [nodes, filterDomain, filterType, query]);

  const visibleIds = useMemo(() => new Set(visible.map((n) => n.id)), [visible]);
  const visEdges = useMemo(
    () => edges.filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target)),
    [edges, visibleIds],
  );

  // 力导向：只在可见集合变化时重算
  useEffect(() => {
    if (visible.length === 0) {
      setSim([]);
      return;
    }
    const byDomain: Record<string, number> = {
      "d-people": -1,
      "d-process": 0,
      "d-business": 1,
    };
    let pts: Sim[] = visible.map((n, i) => {
      const seed = byDomain[n.domain] ?? 0;
      const ang = (i / visible.length) * Math.PI * 2;
      const rad = n.type === "domain" ? 90 : 210 + (i % 7) * 26;
      return {
        id: n.id,
        x: W / 2 + seed * 210 + Math.cos(ang) * rad * 0.55,
        y: H / 2 + Math.sin(ang) * rad * 0.5,
        vx: 0,
        vy: 0,
        r: TYPE_R[n.type] || 8,
      };
    });
    const idx = new Map(pts.map((p, i) => [p.id, i]));
    const links = visEdges
      .map((e) => ({ s: idx.get(e.source)!, t: idx.get(e.target)! }))
      .filter((l) => l.s !== undefined && l.t !== undefined);

    const ITER = 260;
    for (let step = 0; step < ITER; step++) {
      const alpha = 1 - step / ITER;
      // 斥力（近似：只对较近的点计算）
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          let dx = pts[j].x - pts[i].x;
          let dy = pts[j].y - pts[i].y;
          let d2 = dx * dx + dy * dy;
          if (d2 > 90000 || d2 === 0) continue;
          const d = Math.sqrt(d2);
          const minD = pts[i].r + pts[j].r + 16;
          const force = (900 / d2) * alpha * 22 + (d < minD ? (minD - d) * 0.5 : 0);
          dx /= d;
          dy /= d;
          pts[i].vx -= dx * force;
          pts[i].vy -= dy * force;
          pts[j].vx += dx * force;
          pts[j].vy += dy * force;
        }
      }
      // 引力
      for (const l of links) {
        const a = pts[l.s];
        const b = pts[l.t];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const target = 78;
        const f = ((d - target) / d) * 0.045 * alpha * 10;
        a.vx += dx * f;
        a.vy += dy * f;
        b.vx -= dx * f;
        b.vy -= dy * f;
      }
      // 向心 + 阻尼
      for (const p of pts) {
        p.vx += (W / 2 - p.x) * 0.0022 * alpha * 10;
        p.vy += (H / 2 - p.y) * 0.0022 * alpha * 10;
        p.vx *= 0.72;
        p.vy *= 0.72;
        p.x += p.vx;
        p.y += p.vy;
        p.x = Math.max(p.r + 6, Math.min(W - p.r - 6, p.x));
        p.y = Math.max(p.r + 6, Math.min(H - p.r - 6, p.y));
      }
    }
    setSim(pts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible.map((v) => v.id).join(","), visEdges.length]);

  const posMap = useMemo(() => new Map(sim.map((s) => [s.id, s])), [sim]);

  // 滚轮缩放：React 的 onWheel 是被动监听，preventDefault 无效会导致页面一起滚动，
  // 所以这里手动挂非被动的原生监听。
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault();
      setView((v) => ({
        ...v,
        k: Math.min(3, Math.max(0.45, v.k * (e.deltaY < 0 ? 1.12 : 0.89))),
      }));
    };
    el.addEventListener("wheel", handler, { passive: false });
    return () => el.removeEventListener("wheel", handler);
  }, []);

  // 选中节点的邻居高亮
  const neighbors = useMemo(() => {
    if (!selected) return new Set<string>();
    const s = new Set<string>();
    for (const e of edges) {
      if (e.source === selected) s.add(e.target);
      if (e.target === selected) s.add(e.source);
    }
    return s;
  }, [selected, edges]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 to-white">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="h-[64vh] w-full cursor-grab active:cursor-grabbing"
        onMouseDown={(e) => {
          drag.current = { sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y };
        }}
        onMouseMove={(e) => {
          if (!drag.current) return;
          setView((v) => ({
            ...v,
            x: drag.current!.ox + (e.clientX - drag.current!.sx),
            y: drag.current!.oy + (e.clientY - drag.current!.sy),
          }));
        }}
        onMouseUp={() => (drag.current = null)}
        onMouseLeave={() => (drag.current = null)}
      >
        <defs>
          <radialGradient id="glow">
            <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
          {/* 边 */}
          {visEdges.map((e, i) => {
            const a = posMap.get(e.source);
            const b = posMap.get(e.target);
            if (!a || !b) return null;
            const hot =
              selected &&
              (e.source === selected || e.target === selected);
            return (
              <line
                key={i}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={hot ? "#3b82f6" : "#cbd5e1"}
                strokeWidth={hot ? 1.8 : 0.7}
                strokeOpacity={selected ? (hot ? 0.9 : 0.22) : 0.55}
              />
            );
          })}
          {/* 节点 */}
          {visible.map((n) => {
            const p = posMap.get(n.id);
            if (!p) return null;
            const c = DOMAIN_COLOR[n.domain] || DOMAIN_COLOR["d-process"];
            const isSel = selected === n.id;
            const isNb = neighbors.has(n.id);
            const dim = selected && !isSel && !isNb;
            const r = p.r + Math.min(6, n.qcount / 60);
            return (
              <g
                key={n.id}
                transform={`translate(${p.x},${p.y})`}
                onClick={(ev) => {
                  ev.stopPropagation();
                  onSelect(n.id);
                }}
                className="cursor-pointer"
                opacity={dim ? 0.28 : 1}
              >
                {isSel && <circle r={r + 16} fill="url(#glow)" />}
                <circle
                  r={r}
                  fill={c.fill}
                  fillOpacity={n.type === "process" || n.type === "concept" ? 0.85 : 0.95}
                  stroke={isSel ? "#1e293b" : c.ring}
                  strokeWidth={isSel ? 2.4 : 1}
                />
                {(n.type === "domain" || n.type === "group" || n.type === "area" || isSel || isNb) && (
                  <text
                    y={r + 11}
                    textAnchor="middle"
                    className="pointer-events-none select-none"
                    style={{
                      fontSize: n.type === "domain" ? 13 : n.type === "group" ? 11 : 9.5,
                      fontWeight: n.type === "process" || n.type === "concept" ? 400 : 600,
                      fill: "#334155",
                    }}
                  >
                    {n.label.length > 12 ? n.label.slice(0, 12) + "…" : n.label}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* 图例与控制 */}
      <div className="pointer-events-none absolute left-3 top-3 flex flex-col gap-1.5 rounded-xl bg-white/85 px-3 py-2 text-[11px] text-slate-600 backdrop-blur">
        <div className="font-medium text-slate-700">考试领域</div>
        {Object.entries(DOMAIN_COLOR).map(([k, v]) => (
          <div key={k} className="flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: v.fill }}
            />
            {v.text}
          </div>
        ))}
        <div className="mt-1 text-slate-400">圆越大 = 关联题目越多</div>
      </div>
      <div className="absolute right-3 top-3 flex gap-1">
        <button
          onClick={() => setView({ x: 0, y: 0, k: 1 })}
          className="rounded-lg bg-white/85 px-2.5 py-1 text-[11px] text-slate-600 shadow-sm backdrop-blur hover:bg-white"
        >
          重置视图
        </button>
      </div>
      <div className="absolute bottom-3 left-3 rounded-lg bg-white/85 px-2.5 py-1 text-[11px] text-slate-500 backdrop-blur">
        显示 {visible.length} 个节点 · {visEdges.length} 条关系 · 滚轮缩放，拖拽平移
      </div>
    </div>
  );
}
