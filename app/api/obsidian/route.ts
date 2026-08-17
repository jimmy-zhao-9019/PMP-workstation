import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { OBSIDIAN_VAULT, OBSIDIAN_PMP_DIR, readGraph } from "@/lib/corpus";

export const dynamic = "force-dynamic";

/** 安全：只允许写入 Obsidian 库下的 PMP 目录 */
function ensureDir(sub: string): string {
  const dir = path.join(OBSIDIAN_PMP_DIR, sub);
  const resolved = path.resolve(dir);
  if (!resolved.startsWith(path.resolve(OBSIDIAN_PMP_DIR))) {
    throw new Error("非法路径");
  }
  fs.mkdirSync(resolved, { recursive: true });
  return resolved;
}

function safeFile(s: string, max = 60): string {
  return (
    s
      .replace(/[\\/:*?"<>|#^[\]]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max) || "未命名"
  );
}

export async function GET() {
  const exists = fs.existsSync(OBSIDIAN_VAULT);
  let notes = 0;
  const walk = (d: string) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name));
      else if (e.name.endsWith(".md")) notes++;
    }
  };
  walk(OBSIDIAN_PMP_DIR);
  return NextResponse.json({
    vault: OBSIDIAN_VAULT,
    vaultExists: exists,
    pmpDir: OBSIDIAN_PMP_DIR,
    pmpNotes: notes,
  });
}

export async function POST(req: NextRequest) {
  const b = (await req.json()) as {
    kind: "explanation" | "node" | "chat";
    qid?: string;
    stem?: string;
    options?: string[];
    answer?: string | null;
    choice?: string[];
    correct?: boolean | null;
    markdown?: string;
    nodes?: { id: string; name: string; code?: string }[];
    nodeId?: string;
    title?: string;
    content?: string;
    question?: string;
  };

  try {
    if (!fs.existsSync(OBSIDIAN_VAULT)) {
      return NextResponse.json(
        { error: `Obsidian 库不存在：${OBSIDIAN_VAULT}` },
        { status: 400 },
      );
    }
    const now = new Date();
    const stamp = now.toISOString().slice(0, 10);

    if (b.kind === "explanation") {
      const dir = ensureDir("错题解析");
      const title = safeFile(`${b.qid} ${(b.stem || "").slice(0, 30)}`);
      const file = path.join(dir, `${title}.md`);
      const letters = (b.options || []).map((_, i) =>
        String.fromCharCode(65 + i),
      );
      const tags = ["PMP", "刷题解析"];
      for (const n of b.nodes || []) tags.push(n.name.replace(/\s+/g, ""));
      const fm = [
        "---",
        `title: "${(b.stem || "").slice(0, 60).replace(/"/g, "'")}"`,
        `qid: ${b.qid}`,
        `date: ${stamp}`,
        `result: ${b.correct === null ? "无标准答案" : b.correct ? "正确" : "错误"}`,
        `answer: ${b.answer || "未收录"}`,
        `choice: ${(b.choice || []).join("") || "-"}`,
        `tags: [${tags.map((t) => `"${t}"`).join(", ")}]`,
        "---",
        "",
      ].join("\n");
      const body = [
        `# ${b.stem}`,
        "",
        "## 选项",
        ...(b.options || []).map(
          (o, i) =>
            `- **${letters[i]}.** ${o}${(b.answer || "").includes(letters[i]) ? "  ✅" : ""}${
              (b.choice || []).includes(letters[i]) &&
              !(b.answer || "").includes(letters[i])
                ? "  ❌（我的选择）"
                : ""
            }`,
        ),
        "",
        b.markdown || "",
        "",
        "## 关联知识点",
        ...(b.nodes || []).map((n) => `- [[PMP知识点/${safeFile(n.name)}]]`),
        "",
        `> 由 PMP 学习工作站生成于 ${now.toLocaleString("zh-CN")}`,
      ].join("\n");
      fs.writeFileSync(file, fm + body, "utf8");
      return NextResponse.json({
        ok: true,
        rel: path.relative(OBSIDIAN_VAULT, file),
        abs: file,
      });
    }

    if (b.kind === "node") {
      const g = readGraph();
      const n = g.nodes.find((x) => x.id === b.nodeId);
      if (!n)
        return NextResponse.json({ error: "知识点不存在" }, { status: 404 });
      const dir = ensureDir("PMP知识点");
      const file = path.join(dir, `${safeFile(n.name)}.md`);
      const fm = [
        "---",
        `title: "${n.name}"`,
        `code: ${n.code || "-"}`,
        `area: ${n.area || n.cat || "-"}`,
        `group: ${n.group || "-"}`,
        `date: ${stamp}`,
        `tags: ["PMP", "知识点"${n.area ? `, "${n.area}"` : ""}]`,
        "---",
        "",
      ].join("\n");
      const body = [
        `# ${n.code ? n.code + " " : ""}${n.name}`,
        "",
        n.area ? `**知识领域**：${n.area}　**过程组**：${n.group}` : `**分类**：${n.cat}`,
        "",
        "## 定义",
        n.summary,
        ...(n.outputs ? ["", "## 关键产出", n.outputs] : []),
        ...(n.exam ? ["", "## 考试要点", n.exam] : []),
        "",
        "## 关键词",
        n.keywords.slice(0, 20).map((k) => `#${k.replace(/\s+/g, "")}`).join(" "),
        "",
        `## 题库关联`,
        `本知识点在工作站题库中命中 **${n.qcount}** 道题。`,
        "",
        `> 由 PMP 学习工作站生成于 ${now.toLocaleString("zh-CN")}`,
      ].join("\n");
      fs.writeFileSync(file, fm + body, "utf8");
      return NextResponse.json({
        ok: true,
        rel: path.relative(OBSIDIAN_VAULT, file),
        abs: file,
      });
    }

    if (b.kind === "chat") {
      const dir = ensureDir("问答记录");
      // 兼容两种调用：前端传 content（完整 Markdown），或直接传 question + answer
      const content =
        b.content ||
        [
          b.question ? `## 问\n${b.question}` : "",
          b.answer ? `\n## 答\n${b.answer}` : "",
        ]
          .filter(Boolean)
          .join("\n");
      if (!content.trim()) {
        return NextResponse.json({ error: "内容为空，未写入" }, { status: 400 });
      }
      const file = path.join(
        dir,
        `${stamp} ${safeFile(b.title || b.question || "PMP 问答", 40)}.md`,
      );
      const fm = [
        "---",
        `title: "${safeFile(b.title || b.question || "PMP 问答", 60)}"`,
        `date: ${stamp}`,
        `tags: ["PMP", "问答"]`,
        "---",
        "",
      ].join("\n");
      fs.writeFileSync(
        file,
        fm +
          content +
          `\n\n> 由 PMP 学习工作站生成于 ${now.toLocaleString("zh-CN")}\n`,
        "utf8",
      );
      return NextResponse.json({
        ok: true,
        rel: path.relative(OBSIDIAN_VAULT, file),
        abs: file,
      });
    }

    return NextResponse.json({ error: "未知 kind" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
