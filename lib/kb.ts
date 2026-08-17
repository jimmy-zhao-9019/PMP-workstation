/**
 * 本地向量知识库。
 * chunks.json 存文本与元数据，vectors.f32 存归一化向量（Float32，行优先）。
 * 向量矩阵进程内缓存，检索用点积（已归一化 => 等价余弦相似度）。
 */
import fs from "fs";
import path from "path";
import { embed, EMBED_DIM } from "./ollama";

export const KB_DIR = path.join(process.cwd(), "data", "kb");
const CHUNKS = path.join(KB_DIR, "chunks.json");
const VECTORS = path.join(KB_DIR, "vectors.f32");
const META = path.join(KB_DIR, "index.json");

export type Chunk = {
  id: string;
  text: string;
  /** graph | obsidian | material | explanation */
  source: string;
  title: string;
  ref?: string;
  nodeId?: string;
};

export type KbMeta = {
  builtAt: string;
  model: string;
  dim: number;
  count: number;
  bySource: Record<string, number>;
};

let cacheVec: Float32Array | null = null;
let cacheChunks: Chunk[] | null = null;
let cacheStamp = 0;

export function kbExists(): boolean {
  return fs.existsSync(CHUNKS) && fs.existsSync(VECTORS) && fs.existsSync(META);
}

export function readMeta(): KbMeta | null {
  try {
    return JSON.parse(fs.readFileSync(META, "utf8")) as KbMeta;
  } catch {
    return null;
  }
}

function load(): { vec: Float32Array; chunks: Chunk[] } | null {
  if (!kbExists()) return null;
  const stamp = fs.statSync(VECTORS).mtimeMs;
  if (cacheVec && cacheChunks && stamp === cacheStamp) {
    return { vec: cacheVec, chunks: cacheChunks };
  }
  const buf = fs.readFileSync(VECTORS);
  const vec = new Float32Array(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  );
  const chunks = JSON.parse(fs.readFileSync(CHUNKS, "utf8")) as Chunk[];
  cacheVec = vec;
  cacheChunks = chunks;
  cacheStamp = stamp;
  return { vec, chunks };
}

export type Hit = Chunk & { score: number };

/** 语义检索 top-k。可选 sources 过滤。 */
export async function search(
  query: string,
  k = 6,
  sources?: string[],
): Promise<Hit[]> {
  const data = load();
  if (!data) return [];
  const [qv] = await embed([query]);
  if (!qv) return [];
  const { vec, chunks } = data;
  const dim = EMBED_DIM;
  const scored: Hit[] = [];
  for (let i = 0; i < chunks.length; i++) {
    if (sources && !sources.includes(chunks[i].source)) continue;
    let s = 0;
    const off = i * dim;
    for (let j = 0; j < dim; j++) s += vec[off + j] * qv[j];
    scored.push({ ...chunks[i], score: s });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, k);
}

/** 关键词兜底检索（未建索引或 ollama 不可用时） */
export function keywordSearch(query: string, k = 6): Hit[] {
  const data = load();
  if (!data) return [];
  const terms = query
    .split(/[\s,，。、？?！!的是什么如何为何]+/)
    .filter((t) => t.length >= 2);
  const out: Hit[] = [];
  for (const c of data.chunks) {
    let s = 0;
    for (const t of terms) if (c.text.includes(t)) s += 1;
    if (s > 0) out.push({ ...c, score: s / Math.max(terms.length, 1) });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, k);
}

/** 写入索引：分批向量化，避免一次请求过大 */
export async function buildIndex(
  chunks: Chunk[],
  onProgress?: (done: number, total: number) => void,
): Promise<KbMeta> {
  fs.mkdirSync(KB_DIR, { recursive: true });
  const dim = EMBED_DIM;
  const out = new Float32Array(chunks.length * dim);
  const BATCH = 16;
  for (let i = 0; i < chunks.length; i += BATCH) {
    const slice = chunks.slice(i, i + BATCH);
    const vs = await embed(slice.map((c) => c.text.slice(0, 4000)));
    for (let j = 0; j < vs.length; j++) {
      const v = vs[j];
      const off = (i + j) * dim;
      for (let d = 0; d < dim && d < v.length; d++) out[off + d] = v[d];
    }
    onProgress?.(Math.min(i + BATCH, chunks.length), chunks.length);
  }
  const bySource: Record<string, number> = {};
  for (const c of chunks) bySource[c.source] = (bySource[c.source] || 0) + 1;
  const meta: KbMeta = {
    builtAt: new Date().toISOString(),
    model: process.env.PMP_EMBED_MODEL || "bge-m3:latest",
    dim,
    count: chunks.length,
    bySource,
  };
  fs.writeFileSync(CHUNKS, JSON.stringify(chunks), "utf8");
  fs.writeFileSync(VECTORS, Buffer.from(out.buffer));
  fs.writeFileSync(META, JSON.stringify(meta, null, 2), "utf8");
  cacheVec = null;
  cacheChunks = null;
  return meta;
}
