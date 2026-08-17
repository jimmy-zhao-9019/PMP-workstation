import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { chatStream, ollamaAlive, CHAT_MODEL, type ChatMsg } from "@/lib/ollama";
import { search, keywordSearch, kbExists, type Hit } from "@/lib/kb";
import { knowledgeInventory, readGraph } from "@/lib/corpus";
import { cachePath } from "@/lib/explain";

export const dynamic = "force-dynamic";

const BANK = path.join(process.cwd(), "public", "data", "questions.json");

type Q = {
  id: string;
  stem: string;
  options: string[];
  answer: string | null;
  category: string;
};

const SOURCE_LABEL: Record<string, string> = {
  graph: "知识图谱",
  material: "本地教材",
  obsidian: "Obsidian 笔记",
  explanation: "历史解析",
};

export async function POST(req: NextRequest) {
  const b = (await req.json()) as {
    messages: { role: "user" | "assistant"; content: string }[];
    useRag?: boolean;
    qid?: string;
    nodeId?: string;
  };
  const msgs = b.messages || [];
  const last = [...msgs].reverse().find((m) => m.role === "user");
  if (!last) return NextResponse.json({ error: "空问题" }, { status: 400 });

  if (!(await ollamaAlive())) {
    return NextResponse.json(
      {
        error:
          "本地 Ollama 未运行。请先启动 Ollama（打开 Ollama.app 或执行 ollama serve）后重试。",
      },
      { status: 503 },
    );
  }

  const useRag = b.useRag !== false;
  let hits: Hit[] = [];
  const extra: string[] = [];

  // 带题目上下文：把原题与已有解析一起给模型
  if (b.qid) {
    try {
      const bank = JSON.parse(fs.readFileSync(BANK, "utf8")) as Q[];
      const q = bank.find((x) => x.id === b.qid);
      if (q) {
        const letters = q.options.map((_, i) => String.fromCharCode(65 + i));
        extra.push(
          `【学员正在讨论的题目】\n题干：${q.stem}\n选项：\n${q.options
            .map((o, i) => `${letters[i]}. ${o}`)
            .join("\n")}\n标准答案：${q.answer || "题库未收录"}`,
        );
        const p = cachePath(q.id);
        if (fs.existsSync(p)) {
          const c = JSON.parse(fs.readFileSync(p, "utf8")) as {
            markdown: string;
          };
          extra.push(`【该题已有解析】\n${c.markdown.slice(0, 1500)}`);
        }
      }
    } catch {
      // 忽略
    }
  }

  // 带知识点上下文
  if (b.nodeId) {
    try {
      const n = readGraph().nodes.find((x) => x.id === b.nodeId);
      if (n) {
        extra.push(
          `【学员正在查看的知识点】${n.code || ""} ${n.name}\n定义：${n.summary}\n${n.outputs ? "关键产出：" + n.outputs + "\n" : ""}${n.exam ? "考试要点：" + n.exam : ""}`,
        );
      }
    } catch {
      // 忽略
    }
  }

  if (useRag && kbExists()) {
    // 用最近两轮对话拼检索查询，兼顾追问
    const ctxQuery = msgs
      .filter((m) => m.role === "user")
      .slice(-2)
      .map((m) => m.content)
      .join(" ")
      .slice(0, 500);
    try {
      hits = await search(ctxQuery, 6);
    } catch {
      hits = keywordSearch(ctxQuery, 6);
    }
  }

  const ragBlock = hits.length
    ? hits
        .map(
          (h, i) =>
            `[资料${i + 1}｜${SOURCE_LABEL[h.source] || h.source}｜${h.title}]\n${h.text.slice(0, 900)}`,
        )
        .join("\n\n")
    : "";

  const system = `你是「PMP 学习工作站」的驻站备考顾问，服务一位 2026-09-12 参加 PMP 考试的中国学员。用简体中文回答，专业、直接、可落地。

你所在的工作站已经具备以下本地知识资产，回答时可以主动引导学员去用：
${knowledgeInventory()}
工作站还包含：2782 道结构化题库（刷题中心 /quiz）、错题本（/wrong）、知识图谱（/graph）、备考资料与视频（/materials、/videos）、本页问答（/ask）。
学员的本地 Obsidian 库可以保存解析、知识点和问答记录。

回答要求：
1. 先直接回答问题，再补充必要的展开，不要绕圈子。
2. 涉及 PMBOK 标准知识时给出准确表述（过程名、过程组、输入输出、公式）。有计算题时列出公式与代入过程。
3. 若引用了下方提供的本地资料，在相关结论后用「（据：资料N）」标注。
4. 明确区分预测型与敏捷/混合语境下的不同做法。
5. 不确定的内容要说明不确定，不要编造 PMBOK 条目或页码。
6. 适度使用 Markdown 小标题和列表，但不要过度分节；篇幅与问题复杂度匹配。
7. 若问题与 PMP 备考无关，简短回应并把话题引回备考。`;

  const userBlocks: string[] = [];
  if (extra.length) userBlocks.push(extra.join("\n\n"));
  if (ragBlock)
    userBlocks.push(
      `【从本地知识库检索到的资料】（若与 PMBOK 标准冲突，以标准为准）\n${ragBlock}`,
    );
  userBlocks.push(`【学员的问题】\n${last.content}`);

  const history: ChatMsg[] = msgs
    .slice(0, -1)
    .slice(-6)
    .map((m) => ({ role: m.role, content: m.content }));

  const payload: ChatMsg[] = [
    { role: "system", content: system },
    ...history,
    { role: "user", content: userBlocks.join("\n\n") },
  ];

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) =>
        controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        send({
          t: "meta",
          model: CHAT_MODEL,
          rag: useRag && kbExists(),
          refs: hits.map((h) => ({
            title: h.title,
            source: h.source,
            label: SOURCE_LABEL[h.source] || h.source,
            score: Math.round(h.score * 1000) / 1000,
            excerpt: h.text.slice(0, 240),
            nodeId: h.nodeId,
          })),
        });
        for await (const d of chatStream(payload, {
          temperature: 0.4,
          numCtx: 16384,
        })) {
          send({ t: "delta", v: d });
        }
        send({ t: "done" });
      } catch (e) {
        send({ t: "error", message: String(e) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
