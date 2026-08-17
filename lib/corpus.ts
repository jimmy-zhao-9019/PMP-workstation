/**
 * 知识库语料收集。四路来源：
 *  graph       — PMP 知识图谱 93 个节点（权威骨架）
 *  obsidian    — Obsidian 库中的 markdown 笔记
 *  material    — 资料库预抽取的文本（scripts/extract_corpus.py 产出）
 *  explanation — 刷题时 AI 生成并缓存的题目解析（越刷越丰富）
 */
import fs from "fs";
import path from "path";
import type { Chunk } from "./kb";

export const OBSIDIAN_VAULT =
  process.env.PMP_OBSIDIAN_VAULT ||
  "/Users/zyj/obsidian-个人知识库/个人学习工作使用";
export const OBSIDIAN_PMP_DIR = path.join(OBSIDIAN_VAULT, "PMP");

const CORPUS_DIR = path.join(process.cwd(), "data", "kb", "corpus");
const EXPL_DIR = path.join(process.cwd(), "data", "explanations");
const GRAPH = path.join(process.cwd(), "public", "data", "pmp-graph.json");

export type GraphNode = {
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

export type Graph = {
  nodes: GraphNode[];
  edges: { source: string; target: string; rel: string }[];
  stats: Record<string, number>;
};

export function readGraph(): Graph {
  return JSON.parse(fs.readFileSync(GRAPH, "utf8")) as Graph;
}

/**
 * 文本切块：标题 → 空行 → 单换行 → 字符窗口（带重叠）。
 * PDF 抽出的文本常常没有空行，必须有硬切兜底，否则会得到极少的超长块。
 */
function hardSplit(t: string, maxLen: number, overlap = 120): string[] {
  const out: string[] = [];
  // 优先在句末断开
  const sentences = t.split(/(?<=[。！？；\n])/);
  let cur = "";
  for (const s of sentences) {
    if (s.length > maxLen) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
      for (let i = 0; i < s.length; i += maxLen - overlap) {
        out.push(s.slice(i, i + maxLen).trim());
      }
      continue;
    }
    if ((cur + s).length > maxLen && cur) {
      out.push(cur.trim());
      cur = cur.slice(-overlap) + s;
    } else {
      cur += s;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function splitText(text: string, maxLen = 900): string[] {
  const blocks: string[] = [];
  const parts = text.split(/\n(?=#{1,4}\s)/);
  for (const p of parts) {
    const t = p.trim();
    if (!t) continue;
    if (t.length <= maxLen) {
      blocks.push(t);
      continue;
    }
    const paras = t.split(/\n{2,}/);
    let cur = "";
    const flush = () => {
      const c = cur.trim();
      if (!c) return;
      if (c.length > maxLen) blocks.push(...hardSplit(c, maxLen));
      else blocks.push(c);
      cur = "";
    };
    for (const para of paras) {
      if ((cur + "\n\n" + para).length > maxLen && cur) {
        flush();
        cur = para;
      } else {
        cur = cur ? cur + "\n\n" + para : para;
      }
    }
    flush();
  }
  return blocks.filter((b) => b.replace(/\s/g, "").length >= 30);
}

function walk(dir: string, exts: string[], out: string[] = []): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, exts, out);
    else if (exts.includes(path.extname(e.name).toLowerCase())) out.push(p);
  }
  return out;
}

export function collectGraphChunks(): Chunk[] {
  const g = readGraph();
  const areaMap = new Map(g.nodes.map((n) => [n.id, n.name]));
  return g.nodes.map((n) => {
    const lines: string[] = [];
    const kind =
      n.type === "process"
        ? `PMP 过程 ${n.code}`
        : n.type === "concept"
          ? `PMP 概念（${n.cat}）`
          : n.type === "area"
            ? "PMP 知识领域"
            : n.type === "group"
              ? "PMP 过程组"
              : "PMP 考试领域";
    lines.push(`【${kind}】${n.name}`);
    if (n.area) lines.push(`所属知识领域：${n.area}；过程组：${n.group}`);
    lines.push(`定义：${n.summary}`);
    if (n.outputs) lines.push(`关键产出：${n.outputs}`);
    if (n.exam) lines.push(`考试要点：${n.exam}`);
    const dom = areaMap.get(n.domain);
    if (dom) lines.push(`考试领域：${dom}`);
    lines.push(`相关关键词：${n.keywords.slice(0, 12).join("、")}`);
    return {
      id: `graph:${n.id}`,
      text: lines.join("\n"),
      source: "graph",
      title: n.name,
      nodeId: n.id,
    };
  });
}

export function collectObsidianChunks(): Chunk[] {
  const out: Chunk[] = [];
  const files = walk(OBSIDIAN_VAULT, [".md"]);
  for (const f of files) {
    let raw = "";
    try {
      raw = fs.readFileSync(f, "utf8");
    } catch {
      continue;
    }
    const rel = path.relative(OBSIDIAN_VAULT, f);
    const title = path.basename(f, ".md");
    const blocks = splitText(raw);
    blocks.forEach((b, i) => {
      out.push({
        id: `obsidian:${rel}#${i}`,
        text: `【Obsidian 笔记】${title}\n${b}`,
        source: "obsidian",
        title,
        ref: rel,
      });
    });
  }
  return out;
}

export function collectMaterialChunks(): Chunk[] {
  const out: Chunk[] = [];
  if (!fs.existsSync(CORPUS_DIR)) return out;
  const files = walk(CORPUS_DIR, [".txt", ".md"]);
  for (const f of files) {
    let raw = "";
    try {
      raw = fs.readFileSync(f, "utf8");
    } catch {
      continue;
    }
    const title = path.basename(f).replace(/\.(txt|md)$/i, "");
    splitText(raw).forEach((b, i) => {
      out.push({
        id: `material:${title}#${i}`,
        text: `【备考资料】${title}\n${b}`,
        source: "material",
        title,
        ref: path.basename(f),
      });
    });
  }
  return out;
}

export function collectExplanationChunks(): Chunk[] {
  const out: Chunk[] = [];
  if (!fs.existsSync(EXPL_DIR)) return out;
  for (const f of fs.readdirSync(EXPL_DIR)) {
    if (!f.endsWith(".json")) continue;
    try {
      const d = JSON.parse(
        fs.readFileSync(path.join(EXPL_DIR, f), "utf8"),
      ) as { qid: string; stem: string; markdown: string };
      if (!d.markdown || d.markdown.length < 60) continue;
      out.push({
        id: `explanation:${d.qid}`,
        text: `【题目解析】${d.stem}\n${d.markdown}`.slice(0, 3000),
        source: "explanation",
        title: d.stem.slice(0, 40),
        ref: d.qid,
      });
    } catch {
      // 跳过坏文件
    }
  }
  return out;
}

export function collectAll(sources?: string[]): Chunk[] {
  const want = (s: string) => !sources || sources.includes(s);
  const all: Chunk[] = [];
  if (want("graph")) all.push(...collectGraphChunks());
  if (want("obsidian")) all.push(...collectObsidianChunks());
  if (want("material")) all.push(...collectMaterialChunks());
  if (want("explanation")) all.push(...collectExplanationChunks());
  return all;
}

/** 给 LLM 的工作站知识清单摘要（让模型知道本地有什么） */
export function knowledgeInventory(): string {
  const g = readGraph();
  const areas = g.nodes.filter((n) => n.type === "area");
  const concepts = g.nodes.filter((n) => n.type === "concept");
  const procs = g.nodes.filter((n) => n.type === "process");
  const lines = [
    `本工作站内置 PMP 知识图谱：${procs.length} 个标准过程、${areas.length} 个知识领域、${concepts.length} 个敏捷与通用概念。`,
    `知识领域：${areas.map((a) => a.name).join("、")}。`,
    `概念节点：${concepts.map((c) => c.name).join("、")}。`,
  ];
  return lines.join("\n");
}
