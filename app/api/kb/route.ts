import { NextRequest, NextResponse } from "next/server";
import { buildIndex, readMeta, kbExists } from "@/lib/kb";
import { collectAll } from "@/lib/corpus";
import { ollamaAlive, listModels, CHAT_MODEL, EMBED_MODEL } from "@/lib/ollama";

export const dynamic = "force-dynamic";

/** 索引状态 */
export async function GET() {
  const alive = await ollamaAlive();
  const models = alive ? await listModels() : [];
  const pending = collectAll();
  const bySource: Record<string, number> = {};
  for (const c of pending) bySource[c.source] = (bySource[c.source] || 0) + 1;
  return NextResponse.json({
    ollama: { alive, models, chatModel: CHAT_MODEL, embedModel: EMBED_MODEL },
    index: kbExists() ? readMeta() : null,
    available: { total: pending.length, bySource },
  });
}

/** 重建索引（流式返回进度） */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { sources?: string[] };
  const chunks = collectAll(body.sources);
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) =>
        controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        send({ phase: "start", total: chunks.length });
        const meta = await buildIndex(chunks, (done, total) => {
          send({ phase: "progress", done, total });
        });
        send({ phase: "done", meta });
      } catch (e) {
        send({ phase: "error", message: String(e) });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8" },
  });
}
