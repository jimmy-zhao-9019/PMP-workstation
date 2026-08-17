import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { chatStream, ollamaAlive, CHAT_MODEL } from "@/lib/ollama";
import {
  buildContext,
  readCache,
  writeCache,
  type ExplainQ,
  type Cached,
} from "@/lib/explain";

export const dynamic = "force-dynamic";

const BANK = path.join(process.cwd(), "public", "data", "questions.json");

let bankCache: ExplainQ[] | null = null;
function getBank(): ExplainQ[] {
  if (!bankCache) bankCache = JSON.parse(fs.readFileSync(BANK, "utf8")) as ExplainQ[];
  return bankCache;
}

export async function GET(req: NextRequest) {
  const qid = req.nextUrl.searchParams.get("qid");
  if (!qid) return NextResponse.json({ error: "missing qid" }, { status: 400 });
  const c = readCache(qid);
  if (c) return NextResponse.json({ cached: true, ...c });
  return NextResponse.json({ cached: false });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    qid: string;
    choice?: string[];
    force?: boolean;
  };
  const q = getBank().find((x) => x.id === body.qid);
  if (!q) return NextResponse.json({ error: "question not found" }, { status: 404 });

  const enc = new TextEncoder();

  // 命中缓存：一次性返回，前端瞬间展示
  if (!body.force) {
    const c = readCache(q.id);
    if (c) {
      const s = new ReadableStream({
        start(controller) {
          controller.enqueue(
            enc.encode(
              JSON.stringify({
                t: "meta",
                cached: true,
                nodes: c.nodes,
                refs: c.refs,
                model: c.model,
              }) + "\n",
            ),
          );
          controller.enqueue(
            enc.encode(JSON.stringify({ t: "delta", v: c.markdown }) + "\n"),
          );
          controller.enqueue(enc.encode(JSON.stringify({ t: "done" }) + "\n"));
          controller.close();
        },
      });
      return new Response(s, {
        headers: { "Content-Type": "application/x-ndjson; charset=utf-8" },
      });
    }
  }

  if (!(await ollamaAlive())) {
    return NextResponse.json(
      {
        error:
          "本地 Ollama 未运行。请先启动 Ollama（打开 Ollama.app 或执行 ollama serve）后重试。",
      },
      { status: 503 },
    );
  }

  const { system, user, nodes, refs } = await buildContext(q, body.choice);

  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) =>
        controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      let full = "";
      try {
        send({
          t: "meta",
          cached: false,
          model: CHAT_MODEL,
          nodes: nodes.map((n) => ({
            id: n.id,
            name: n.name,
            code: n.code,
            area: n.area || n.cat,
          })),
          refs,
        });
        for await (const delta of chatStream(
          [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          { temperature: 0.25, numCtx: 8192 },
        )) {
          full += delta;
          send({ t: "delta", v: delta });
        }
        // 落盘缓存，供二次秒开与预生成复用
        if (full.trim().length > 80) {
          writeCache(q, full, nodes, refs);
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
