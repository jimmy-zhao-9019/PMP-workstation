"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Markdown from "@/components/Markdown";

type Ref = {
  title: string;
  source: string;
  label: string;
  score: number;
  excerpt: string;
  nodeId?: string;
};
type Msg = {
  role: "user" | "assistant";
  content: string;
  refs?: Ref[];
  streaming?: boolean;
};

type KbStatus = {
  ollama: { alive: boolean; models: string[]; chatModel: string; embedModel: string };
  index: null | {
    builtAt: string;
    model: string;
    count: number;
    bySource: Record<string, number>;
  };
  available: { total: number; bySource: Record<string, number> };
};

const PRESETS = [
  "挣值管理的 CPI、SPI、EAC 怎么算？给我一个完整例题",
  "变更请求的完整处理流程是什么？情境题怎么选",
  "确认范围和控制质量有什么区别？总是搞混",
  "敏捷项目中相关方临时加需求，正确做法是什么",
  "帮我梳理 49 个过程里最容易考混的输入输出",
  "根据我的错题，我应该重点补哪个知识领域",
];

const SRC_COLOR: Record<string, string> = {
  graph: "bg-blue-50 text-blue-700",
  material: "bg-emerald-50 text-emerald-700",
  obsidian: "bg-violet-50 text-violet-700",
  explanation: "bg-amber-50 text-amber-700",
};

export default function AskPage() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [useRag, setUseRag] = useState(true);
  const [kb, setKb] = useState<KbStatus | null>(null);
  const [ctx, setCtx] = useState<{ qid?: string; nodeId?: string }>({});
  const [reindex, setReindex] = useState<string | null>(null);
  const [showPanel, setShowPanel] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);

  const loadKb = useCallback(() => {
    fetch("/api/kb")
      .then((r) => r.json())
      .then(setKb)
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadKb();
    const u = new URL(window.location.href);
    const q = u.searchParams.get("q");
    const qid = u.searchParams.get("qid") || undefined;
    const nodeId = u.searchParams.get("node") || undefined;
    setCtx({ qid, nodeId });
    if (q) setInput(q);
  }, [loadKb]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs]);

  const send = async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || busy) return;
    setInput("");
    const history = [...msgs, { role: "user" as const, content }];
    setMsgs([...history, { role: "assistant", content: "", streaming: true }]);
    setBusy(true);
    const ac = new AbortController();
    abort.current = ac;
    try {
      const r = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history.map((m) => ({ role: m.role, content: m.content })),
          useRag,
          qid: ctx.qid,
          nodeId: ctx.nodeId,
        }),
        signal: ac.signal,
      });
      if (!r.ok) {
        const j = (await r.json().catch(() => ({}))) as { error?: string };
        setMsgs((m) => {
          const c = [...m];
          c[c.length - 1] = {
            role: "assistant",
            content: `⚠️ ${j.error || `请求失败（${r.status}）`}`,
          };
          return c;
        });
        return;
      }
      const reader = r.body!.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let acc = "";
      let refs: Ref[] = [];
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const line of lines) {
          if (!line.trim()) continue;
          let j: { t: string; v?: string; refs?: Ref[]; message?: string };
          try {
            j = JSON.parse(line);
          } catch {
            continue;
          }
          if (j.t === "meta") refs = j.refs || [];
          else if (j.t === "delta") {
            acc += j.v || "";
            setMsgs((m) => {
              const c = [...m];
              c[c.length - 1] = {
                role: "assistant",
                content: acc,
                refs,
                streaming: true,
              };
              return c;
            });
          } else if (j.t === "error") {
            acc += `\n\n⚠️ ${j.message}`;
          }
        }
      }
      setMsgs((m) => {
        const c = [...m];
        c[c.length - 1] = { role: "assistant", content: acc, refs };
        return c;
      });
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        setMsgs((m) => {
          const c = [...m];
          c[c.length - 1] = { role: "assistant", content: `⚠️ ${String(e)}` };
          return c;
        });
      }
    } finally {
      setBusy(false);
      // 解析写入后索引可增量刷新
      loadKb();
    }
  };

  const doReindex = async () => {
    setReindex("running");
    try {
      const r = await fetch("/api/kb", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const reader = r.body!.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const j = JSON.parse(line) as {
              phase: string;
              done?: number;
              total?: number;
              message?: string;
            };
            if (j.phase === "progress")
              setReindex(`向量化中 ${j.done}/${j.total}`);
            else if (j.phase === "done") setReindex("完成");
            else if (j.phase === "error") setReindex(`失败：${j.message}`);
          } catch {
            // 忽略
          }
        }
      }
      loadKb();
      setTimeout(() => setReindex(null), 2500);
    } catch (e) {
      setReindex(`失败：${String(e)}`);
    }
  };

  const saveChat = async () => {
    if (msgs.length === 0) return;
    setSaved("saving");
    const content = msgs
      .map((m) => (m.role === "user" ? `## 我问\n${m.content}` : `## AI 答\n${m.content}`))
      .join("\n\n");
    const title = msgs.find((m) => m.role === "user")?.content.slice(0, 30) || "PMP 问答";
    const r = await fetch("/api/obsidian", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "chat", title, content }),
    });
    const j = (await r.json()) as { ok?: boolean; rel?: string; error?: string };
    setSaved(j.ok ? `已存入 ${j.rel}` : `失败：${j.error}`);
  };

  const idx = kb?.index;

  return (
    <div className="mx-auto flex h-[calc(100vh-7rem)] max-w-4xl flex-col">
      {/* 顶部状态条 */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-800">AI 问答</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            本机 {kb?.ollama.chatModel || "ollama"} 驱动
            {idx
              ? ` · 已索引 ${idx.count} 个知识片段`
              : " · 尚未建立向量索引"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setUseRag((v) => !v)}
            className={`rounded-full px-3 py-1.5 text-xs ${
              useRag
                ? "bg-emerald-600 text-white"
                : "bg-slate-100 text-slate-500 hover:bg-slate-200"
            }`}
            title="开启后先检索本地知识库再回答"
          >
            {useRag ? "知识库增强 已开" : "知识库增强 已关"}
          </button>
          <button
            onClick={() => setShowPanel((v) => !v)}
            className="rounded-full bg-slate-100 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-200"
          >
            知识库
          </button>
          {msgs.length > 0 && (
            <>
              <button
                onClick={saveChat}
                className="rounded-full bg-slate-100 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-200"
              >
                存入 Obsidian
              </button>
              <button
                onClick={() => {
                  setMsgs([]);
                  setCtx({});
                }}
                className="rounded-full px-2 py-1.5 text-xs text-slate-400 hover:text-slate-600"
              >
                清空
              </button>
            </>
          )}
        </div>
      </div>

      {/* 知识库面板 */}
      {showPanel && (
        <div className="mb-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-medium text-slate-700">本地知识库</div>
            <button
              onClick={doReindex}
              disabled={reindex === "running" || !!reindex?.startsWith("向量化")}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {reindex && reindex !== "完成" ? reindex : "重建索引"}
            </button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-slate-400">Ollama</div>
              <div className="mt-1 text-slate-700">
                {kb?.ollama.alive ? "运行中" : "未运行"}
              </div>
              <div className="mt-1 text-slate-500">
                对话 {kb?.ollama.chatModel}
                <br />
                向量 {kb?.ollama.embedModel}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-slate-400">索引</div>
              {idx ? (
                <>
                  <div className="mt-1 text-slate-700">{idx.count} 片段</div>
                  <div className="mt-1 space-y-0.5 text-slate-500">
                    {Object.entries(idx.bySource).map(([k, v]) => (
                      <div key={k}>
                        {k === "graph"
                          ? "知识图谱"
                          : k === "material"
                            ? "本地教材"
                            : k === "obsidian"
                              ? "Obsidian"
                              : "题目解析"}
                        ：{v}
                      </div>
                    ))}
                  </div>
                  <div className="mt-1 text-[10px] text-slate-400">
                    建于 {new Date(idx.builtAt).toLocaleString("zh-CN")}
                  </div>
                </>
              ) : (
                <div className="mt-1 text-slate-500">未建立</div>
              )}
            </div>
          </div>
          {kb && kb.available.total !== (idx?.count || 0) && (
            <div className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
              待索引片段 {kb.available.total} 个（当前索引 {idx?.count || 0} 个）。
              刷题产生新解析后重建索引，问答就能引用这些解析。
            </div>
          )}
        </div>
      )}

      {/* 对话区 */}
      <div className="flex-1 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4">
        {msgs.length === 0 ? (
          <div className="py-6">
            {ctx.qid || ctx.nodeId ? (
              <div className="mb-4 rounded-xl bg-blue-50 px-3 py-2 text-xs text-blue-800">
                已带入上下文（{ctx.qid ? `题目 ${ctx.qid}` : `知识点 ${ctx.nodeId}`}），
                直接提问即可，AI 已知道你在看什么。
              </div>
            ) : null}
            <div className="text-sm font-medium text-slate-600">
              可以问我任何 PMP 备考问题
            </div>
            <p className="mt-1 text-xs text-slate-400">
              回答会先检索本机的 PMP 知识图谱、PMBOK 中文教材、思维导图与你的 Obsidian
              笔记，再由本地模型生成，全程不出本机。
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  onClick={() => send(p)}
                  className="rounded-xl border border-slate-200 px-3 py-2.5 text-left text-xs leading-5 text-slate-600 hover:border-blue-300 hover:bg-blue-50/40"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {msgs.map((m, i) => (
              <div key={i}>
                {m.role === "user" ? (
                  <div className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-blue-600 px-3.5 py-2 text-[13px] leading-6 text-white">
                      {m.content}
                    </div>
                  </div>
                ) : (
                  <div className="max-w-[92%]">
                    {m.refs && m.refs.length > 0 && (
                      <details className="mb-1.5 rounded-xl bg-slate-50 px-3 py-2">
                        <summary className="cursor-pointer text-[11px] text-slate-500">
                          参考了本地 {m.refs.length} 处资料
                        </summary>
                        <div className="mt-2 space-y-1.5">
                          {m.refs.map((r, j) => (
                            <div key={j} className="text-[11px]">
                              <span
                                className={`mr-1.5 rounded px-1.5 py-0.5 ${
                                  SRC_COLOR[r.source] || "bg-slate-100 text-slate-600"
                                }`}
                              >
                                资料{j + 1} {r.label}
                              </span>
                              <span className="text-slate-600">{r.title}</span>
                              <div className="mt-0.5 line-clamp-2 text-slate-400">
                                {r.excerpt}
                              </div>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                    <div className="rounded-2xl rounded-bl-md bg-slate-50 px-3.5 py-2">
                      <Markdown text={m.content} />
                      {m.streaming && (
                        <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-blue-500 align-middle" />
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
            <div ref={endRef} />
          </div>
        )}
      </div>

      {saved && (
        <div className="pt-2 text-[11px] text-slate-500">
          {saved === "saving" ? "写入中…" : saved}
        </div>
      )}

      {/* 输入区 */}
      <div className="pt-3">
        <div className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-white p-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={2}
            placeholder="输入问题，Enter 发送，Shift+Enter 换行"
            className="max-h-32 flex-1 resize-none bg-transparent px-2 py-1.5 text-[13px] leading-6 outline-none"
          />
          {busy ? (
            <button
              onClick={() => abort.current?.abort()}
              className="rounded-xl bg-slate-200 px-4 py-2.5 text-sm text-slate-600 hover:bg-slate-300"
            >
              停止
            </button>
          ) : (
            <button
              onClick={() => send()}
              disabled={!input.trim()}
              className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40"
            >
              发送
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
