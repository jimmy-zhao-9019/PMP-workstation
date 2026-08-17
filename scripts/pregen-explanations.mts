/**
 * 批量预生成全题库解析，落盘到 data/explanations/{qid}.json（与 API 缓存格式一致）。
 * 断点续跑：已缓存的题自动跳过（坏缓存/占位符也会被 readCache 判为无效，自动重生成）。
 * 用法（从任意目录均可，路径按脚本位置推导）：
 *   tsx scripts/pregen-explanations.mts            # 默认并发 3
 *   CONC=4 tsx scripts/pregen-explanations.mts     # 调高并发
 *   LIMIT=20 tsx scripts/pregen-explanations.mts   # 先试跑前 20 题
 *   FORCE=1 tsx scripts/pregen-explanations.mts    # 重生成已有缓存
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { generateAndCache, readCache, type ExplainQ } from "../lib/explain";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BANK = path.resolve(__dirname, "..", "public", "data", "questions.json");
const CONC = Math.max(1, Math.min(8, Number(process.env.CONC || 3)));
const FORCE = process.env.FORCE === "1";
const LIMIT = process.env.LIMIT ? Number(process.env.LIMIT) : undefined;

const bank = JSON.parse(fs.readFileSync(BANK, "utf8")) as ExplainQ[];
const pendingAll = FORCE ? bank : bank.filter((q) => !readCache(q.id));
const pending = LIMIT && LIMIT > 0 ? pendingAll.slice(0, LIMIT) : pendingAll;

let done = 0;
let fail = 0;
const skipped = bank.length - pendingAll.length;
let nextIdx = 0; // 跨 worker 共享的滑动窗口计数器

console.log(
  `[pregen] 总 ${bank.length} 题 | 有效缓存 ${skipped} | 待生成 ${pending.length} | 并发 ${CONC}${FORCE ? " | FORCE 重生成" : ""}`,
);

async function worker(): Promise<void> {
  while (true) {
    const idx = nextIdx++;
    if (idx >= pending.length) return;
    const q = pending[idx];
    const t0 = Date.now();
    try {
      await generateAndCache(q, { temperature: 0.2 });
      done++;
      const ms = Date.now() - t0;
      if (done % 25 === 0 || ms > 120000) {
        console.log(
          `[pregen] ${done + skipped}/${bank.length} 成功 ${done} 失败 ${fail} | 最近 ${q.id} 用时 ${(ms / 1000).toFixed(1)}s`,
        );
      }
    } catch (e) {
      try {
        await generateAndCache(q, { temperature: 0.2 });
        done++;
        console.log(`[pregen] 重试成功 ${q.id}`);
      } catch (e2) {
        fail++;
        console.error(`[pregen] 失败 ${q.id}: ${String(e2).slice(0, 140)}`);
      }
    }
  }
}

async function main(): Promise<void> {
  const pool = Array.from({ length: CONC }, () => worker());
  await Promise.all(pool);

  console.log(
    `\n[pregen] 完成：成功 ${done} / 待生成 ${pending.length} | 失败 ${fail} | 累计有效缓存 ${done + skipped}/${bank.length}`,
  );
  if (fail > 0) {
    console.log(
      `[pregen] 有 ${fail} 题失败，重跑本命令即可断点续跑（自动跳过已成功的）。`,
    );
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
