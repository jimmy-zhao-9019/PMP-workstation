/**
 * 题目解析：共享生成逻辑。
 * route.ts 与 scripts/pregen-explanations.mts 共用，保证 prompt 与缓存格式单一来源。
 * 全部走本地 Ollama，不出本机。
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { chatStream, CHAT_MODEL } from "./ollama";
import { search, keywordSearch, kbExists } from "./kb";
import { readGraph, type GraphNode } from "./corpus";

export type ExplainQ = {
  id: string;
  category: string;
  domain: string;
  stem: string;
  options: string[];
  answer: string | null;
  multiple: boolean;
};

export type Cached = {
  qid: string;
  stem: string;
  markdown: string;
  nodes: { id: string; name: string; code?: string; area?: string }[];
  refs: { title: string; source: string }[];
  model: string;
  createdAt: string;
};

// 兼容 Next(__dirname 可用) 与 tsx ESM 运行(无 __dirname) 两种环境
const MOD_DIR =
  typeof __dirname !== "undefined"
    ? __dirname
    : dirname(fileURLToPath(import.meta.url));

// 解析项目根目录（决定 data/explanations 落盘位置）。
// 关键坑：Next 用 Turbopack 编译后，服务端模块的 import.meta.url 会被改写到
// 虚拟根（如 /ROOT），不能再依赖它定位数据目录，否则会 mkdir('/ROOT/data/explanations') 报 ENOENT。
// 这里优先用 process.cwd()（dev/start 与预生成脚本都从项目根启动，cwd 即真实根），
// 退路再从本文件位置向上查找含 public/data/questions.json 的目录（兼容 tsx 任意目录运行）。
function projectRoot(): string {
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, "public", "data", "questions.json"))) {
    return cwd;
  }
  let dir = MOD_DIR;
  while (dir !== path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, "public", "data", "questions.json"))) {
      return dir;
    }
    dir = path.dirname(dir);
  }
  return cwd;
}
const EXPL_DIR = path.join(projectRoot(), "data", "explanations");

let graphCache: GraphNode[] | null = null;
function getNodes(): GraphNode[] {
  if (!graphCache) graphCache = readGraph().nodes;
  return graphCache;
}

/** 用知识图谱关键词定位题目涉及的知识点 */
export function locateNodes(q: ExplainQ, limit = 4): GraphNode[] {
  const text = q.stem + " " + q.options.join(" ");
  const scored: { n: GraphNode; s: number }[] = [];
  for (const n of getNodes()) {
    if (n.type === "domain" || n.type === "group") continue;
    let s = 0;
    for (const k of new Set(n.keywords)) {
      if (k.length < 3) continue;
      if (text.includes(k)) s += k.length >= 5 ? 2 : 1;
    }
    if (n.type === "process" && text.includes(n.name)) s += 3;
    if (s > 0) scored.push({ n, s });
  }
  scored.sort((a, b) => b.s - a.s);
  return scored.slice(0, limit).map((x) => x.n);
}

export function cachePath(qid: string) {
  return path.join(EXPL_DIR, `${qid.replace(/[^\w\u4e00-\u9fff-]/g, "_")}.json`);
}

/** 读已落盘的解析缓存；损坏或不存在返回 null */
export function readCache(qid: string): Cached | null {
  const p = cachePath(qid);
  if (!fs.existsSync(p)) return null;
  try {
    const c = JSON.parse(fs.readFileSync(p, "utf8")) as Cached;
    const md = c.markdown || "";
    // 过短或仍带模板占位符（早期 prompt bug 产物）一律视为无效，触发重生成
    if (md.trim().length < 80 || md.includes("简述该选项") || md.includes("简述该"))
      return null;
    return c;
  } catch {
    return null;
  }
}

export function writeCache(
  q: ExplainQ,
  markdown: string,
  nodes: GraphNode[],
  refs: { title: string; source: string }[],
): Cached {
  fs.mkdirSync(EXPL_DIR, { recursive: true });
  const c: Cached = {
    qid: q.id,
    stem: q.stem,
    markdown: markdown.trim(),
    nodes: nodes.map((n) => ({
      id: n.id,
      name: n.name,
      code: n.code,
      area: n.area || n.cat,
    })),
    refs,
    model: CHAT_MODEL,
    createdAt: new Date().toISOString(),
  };
  fs.writeFileSync(cachePath(q.id), JSON.stringify(c, null, 1), "utf8");
  return c;
}

/** 构造给模型的 system/user 与检索到的知识点、资料来源 */
export async function buildContext(
  q: ExplainQ,
  choice?: string[],
): Promise<{
  system: string;
  user: string;
  nodes: GraphNode[];
  refs: { title: string; source: string }[];
}> {
  const nodes = locateNodes(q);
  const letters = q.options.map((_, i) => String.fromCharCode(65 + i));
  const optText = q.options.map((o, i) => `${letters[i]}. ${o}`).join("\n");

  // RAG：用题干 + 命中知识点名称做检索
  const query = [q.stem, ...nodes.map((n) => n.name)].join(" ").slice(0, 500);
  let hits: { title: string; source: string; text: string; score: number }[] = [];
  if (kbExists()) {
    try {
      hits = await search(query, 5);
    } catch {
      hits = keywordSearch(query, 5);
    }
  }
  const nodeCtx = nodes
    .map(
      (n) =>
        `- ${n.code ? n.code + " " : ""}${n.name}（${n.area || n.cat || ""}${n.group ? "/" + n.group : ""}）：${n.summary}${n.exam ? " 考点：" + n.exam : ""}`,
    )
    .join("\n");
  const ragCtx = hits
    .map((h, i) => `[资料${i + 1}｜${h.title}]\n${h.text.slice(0, 700)}`)
    .join("\n\n");

  const known = q.answer
    ? `本题标准答案：${q.answer}`
    : `注意：题库未收录本题标准答案，请你依据 PMP 标准知识判断出最可能的正确答案，并在开头明确标注「AI 推断答案：X（题库未收录，仅供参考）」。`;
  const chose = choice?.length ? `学员本次选择：${choice.join("")}` : "";

  const system = `你是资深 PMP 备考讲师，PMBOK 第六/七版与敏捷实践指南都很熟。你为中国学员讲题，用简体中文，直接、具体、不说套话。
输出严格使用以下四个二级标题的 Markdown，不要添加其他标题，不要写开场问候：

## 知识点定位
指出本题考查的 PMP 知识点（过程名/知识领域/过程组，或敏捷概念），并说明它在考纲中属于「人 / 过程 / 商业环境」哪个领域。2-4 行。

## 为什么这个答案正确
解释正确选项背后的 PMP 原则或标准做法，说明命题人想考什么。要落到具体依据（如"变更必须先走变更控制流程""服务型领导应先移除障碍"），不要空泛。3-6 行。

## 其他选项为什么错
逐个列出除正确答案外的每个选项。每行格式：先写选项字母和该选项的真实内容关键词（不要写"简述该选项"这类占位符），再用 → 接具体错因。
错因必须落到实处：时序颠倒、角色越位、越权、时机不对、混淆输入与输出、本身表述正确但不切题等。
示例格式：- B. 获取资源 → 时序颠倒，团队章程是本过程的输入而非输出。

## 考场抓手
给 1-3 条可复用的判题技巧或记忆点，帮助下次遇到同类题快速命中。`;

  const user = `题目分类：${q.category}｜领域：${q.domain}｜${q.multiple ? "多选题" : "单选题"}
题干：${q.stem}

选项：
${optText}

${known}
${chose}

${nodeCtx ? `本工作站知识图谱命中的相关知识点：\n${nodeCtx}` : ""}

${ragCtx ? `本地备考资料检索片段（可参考，若与 PMP 标准冲突以标准为准）：\n${ragCtx}` : ""}`;

  return {
    system,
    user,
    nodes,
    refs: hits.map((h) => ({ title: h.title, source: h.source })),
  };
}

/** 生成并落盘（供批量预生成脚本调用）。固定 temperature 保证可复现。 */
export async function generateAndCache(
  q: ExplainQ,
  opts: { temperature?: number } = {},
): Promise<Cached> {
  const { system, user, nodes, refs } = await buildContext(q);
  let full = "";
  for await (const d of chatStream(
    [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    { temperature: opts.temperature ?? 0.2, numCtx: 8192 },
  )) {
    full += d;
  }
  return writeCache(q, full, nodes, refs);
}
