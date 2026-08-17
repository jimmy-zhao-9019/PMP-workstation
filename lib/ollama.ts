/**
 * 本地 Ollama 调用封装。
 * 对话模型：qwen3.5:9b（262K 上下文）
 * 向量模型：bge-m3:latest（1024 维）
 * 全部走 127.0.0.1，不出本机。
 */

export const OLLAMA_HOST = process.env.OLLAMA_HOST || "http://127.0.0.1:11434";
export const CHAT_MODEL = process.env.PMP_CHAT_MODEL || "qwen3.5:9b";
export const EMBED_MODEL = process.env.PMP_EMBED_MODEL || "bge-m3:latest";
export const EMBED_DIM = 1024;

export type ChatMsg = { role: "system" | "user" | "assistant"; content: string };

export async function listModels(): Promise<string[]> {
  try {
    const r = await fetch(`${OLLAMA_HOST}/api/tags`, { cache: "no-store" });
    if (!r.ok) return [];
    const d = (await r.json()) as { models?: { name: string }[] };
    return (d.models || []).map((m) => m.name);
  } catch {
    return [];
  }
}

export async function ollamaAlive(): Promise<boolean> {
  try {
    const r = await fetch(`${OLLAMA_HOST}/api/version`, { cache: "no-store" });
    return r.ok;
  } catch {
    return false;
  }
}

/** 批量向量化，返回归一化后的向量 */
export async function embed(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const r = await fetch(`${OLLAMA_HOST}/api/embed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: EMBED_MODEL, input: texts }),
  });
  if (!r.ok) throw new Error(`embed failed: ${r.status} ${await r.text()}`);
  const d = (await r.json()) as { embeddings: number[][] };
  return (d.embeddings || []).map(normalize);
}

export function normalize(v: number[]): number[] {
  let s = 0;
  for (const x of v) s += x * x;
  const n = Math.sqrt(s) || 1;
  return v.map((x) => x / n);
}

/** 非流式对话，返回完整文本 */
export async function chat(
  messages: ChatMsg[],
  opts: { temperature?: number; numCtx?: number; think?: boolean } = {},
): Promise<string> {
  const r = await fetch(`${OLLAMA_HOST}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: CHAT_MODEL,
      messages,
      stream: false,
      think: opts.think ?? false,
      options: {
        temperature: opts.temperature ?? 0.3,
        num_ctx: opts.numCtx ?? 8192,
      },
    }),
  });
  if (!r.ok) throw new Error(`chat failed: ${r.status} ${await r.text()}`);
  const d = (await r.json()) as { message?: { content?: string } };
  return d.message?.content || "";
}

/**
 * 流式对话，产出纯文本增量。
 * think:false 关闭 qwen3.5 的思考链，避免刷题时等待过久。
 */
export async function* chatStream(
  messages: ChatMsg[],
  opts: { temperature?: number; numCtx?: number; think?: boolean } = {},
): AsyncGenerator<string> {
  const r = await fetch(`${OLLAMA_HOST}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: CHAT_MODEL,
      messages,
      stream: true,
      think: opts.think ?? false,
      options: {
        temperature: opts.temperature ?? 0.3,
        num_ctx: opts.numCtx ?? 8192,
      },
    }),
  });
  if (!r.ok || !r.body) {
    throw new Error(`chat stream failed: ${r.status}`);
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() || "";
    for (const line of lines) {
      const t = line.trim();
      if (!t) continue;
      try {
        const j = JSON.parse(t) as {
          message?: { content?: string };
          done?: boolean;
        };
        const c = j.message?.content;
        if (c) yield c;
      } catch {
        // 忽略半行
      }
    }
  }
}
