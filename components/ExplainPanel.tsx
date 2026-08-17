"use client";

/**
 * 答题解析面板。刷题与错题本共用。
 * 无论答对答错都会出现；解析由本地 ollama 生成并缓存，二次打开秒开。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Markdown from "./Markdown";

export type ExplainQ = {
  id: string;
  stem: string;
  options: string[];
  answer: string | null;
  multiple: boolean;
  category: string;
  domain: string;
};

type NodeRef = { id: string; name: string; code?: string; area?: string };

export default function ExplainPanel({
  q,
  choice,
  correct,
  images,
  onNext,
  nextLabel,
  onClose,
}: {
  q: ExplainQ;
  choice: string[];
  correct: boolean | null;
  images?: string[];
  onNext?: () => void;
  nextLabel?: string;
  onClose?: () => void;
}) {
  const [md, setMd] = useState("");
  const [nodes, setNodes] = useState<NodeRef[]>([]);
  const [refs, setRefs] = useState<{ title: string; source: string }[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [err, setErr] = useState("");
  const [cached, setCached] = useState(false);
  const [saved, setSaved] = useState<null | string>(null);
  const abort = useRef<AbortController | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const run = useCallback(
    async (force = false) => {
      abort.current?.abort();
      const ac = new AbortController();
      abort.current = ac;
      setState("loading");
      setMd("");
      setErr("");
      setSaved(null);
      try {
        const r = await fetch("/api/explain", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ qid: q.id, choice, force }),
          signal: ac.signal,
        });
        if (!r.ok) {
          const j = (await r.json().catch(() => ({}))) as { error?: string };
          setErr(j.error || `请求失败（${r.status}）`);
          setState("error");
          return;
        }
        const reader = r.body!.getReader();
        const dec = new TextDecoder();
        let buf = "";
        let acc = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() || "";
          for (const line of lines) {
            if (!line.trim()) continue;
            let j: {
              t: string;
              v?: string;
              nodes?: NodeRef[];
              refs?: { title: string; source: string }[];
              cached?: boolean;
              message?: string;
            };
            try {
              j = JSON.parse(line);
            } catch {
              continue;
            }
            if (j.t === "meta") {
              setNodes(j.nodes || []);
              setRefs(j.refs || []);
              setCached(!!j.cached);
            } else if (j.t === "delta") {
              acc += j.v || "";
              setMd(acc);
            } else if (j.t === "error") {
              setErr(j.message || "生成失败");
              setState("error");
              return;
            }
          }
        }
        setState("done");
      } catch (e) {
        if ((e as Error).name !== "AbortError") {
          setErr(String(e));
          setState("error");
        }
      }
    },
    [q.id, choice],
  );

  useEffect(() => {
    run(false);
    return () => abort.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.id]);

  // 流式内容增长时自动跟随滚动
  useEffect(() => {
    const el = bodyRef.current;
    if (el && state === "loading") el.scrollTop = el.scrollHeight;
  }, [md, state]);

  const saveToObsidian = async () => {
    setSaved("saving");
    try {
      const r = await fetch("/api/obsidian", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "explanation",
          qid: q.id,
          stem: q.stem,
          options: q.options,
          answer: q.answer,
          choice,
          correct,
          markdown: md,
          nodes,
        }),
      });
      const j = (await r.json()) as { ok?: boolean; rel?: string; error?: string };
      setSaved(j.ok ? `已存入 Obsidian：${j.rel}` : `失败：${j.error}`);
    } catch (e) {
      setSaved(`失败：${String(e)}`);
    }
  };

  const answerText = q.answer || "题库未收录";
  const letters = q.options.map((_, i) => String.fromCharCode(65 + i));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-6">
      <div className="flex h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:h-[86vh] sm:rounded-2xl">
        {/* 头部：判定结果 */}
        <div
          className={`flex items-center justify-between px-5 py-3.5 ${
            correct === null
              ? "bg-slate-100"
              : correct
                ? "bg-emerald-50"
                : "bg-rose-50"
          }`}
        >
          <div className="flex items-center gap-3">
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-full text-base font-semibold text-white ${
                correct === null
                  ? "bg-slate-400"
                  : correct
                    ? "bg-emerald-500"
                    : "bg-rose-500"
              }`}
            >
              {correct === null ? "?" : correct ? "✓" : "✗"}
            </span>
            <div>
              <div
                className={`text-sm font-semibold ${
                  correct === null
                    ? "text-slate-700"
                    : correct
                      ? "text-emerald-700"
                      : "text-rose-700"
                }`}
              >
                {correct === null ? "本题无标准答案" : correct ? "回答正确" : "回答错误"}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                你选 {choice.join("") || "—"}　·　正确答案 {answerText}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm text-slate-400 hover:bg-white/60 hover:text-slate-600"
          >
            关闭
          </button>
        </div>

        {/* 题干与选项回顾 */}
        <div className="max-h-40 shrink-0 overflow-y-auto border-b border-slate-100 bg-slate-50/60 px-5 py-3">
          <div className="text-[13px] leading-6 text-slate-700">{q.stem}</div>
          {images && images.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {images.map((src) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={src}
                  src={src}
                  alt=""
                  className="max-h-32 rounded border border-slate-200 bg-white object-contain"
                />
              ))}
            </div>
          )}
          <div className="mt-2 space-y-1">
            {q.options.map((o, i) => {
              const L = letters[i];
              const isAns = (q.answer || "").includes(L);
              const isMine = choice.includes(L);
              return (
                <div
                  key={i}
                  className={`flex gap-2 rounded-md px-2 py-1 text-xs leading-5 ${
                    isAns
                      ? "bg-emerald-100 text-emerald-800"
                      : isMine
                        ? "bg-rose-100 text-rose-700"
                        : "text-slate-500"
                  }`}
                >
                  <span className="font-medium">{L}</span>
                  <span className="flex-1">{o}</span>
                  {isAns && <span className="shrink-0 text-[10px]">正确</span>}
                  {isMine && !isAns && (
                    <span className="shrink-0 text-[10px]">你的选择</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 知识点标签 */}
        {nodes.length > 0 && (
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-slate-100 px-5 py-2.5">
            <span className="text-[11px] text-slate-400">涉及知识点</span>
            {nodes.map((n) => (
              <a
                key={n.id}
                href={`/graph?node=${encodeURIComponent(n.id)}`}
                className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] text-blue-700 hover:bg-blue-100"
              >
                {n.code ? `${n.code} ` : ""}
                {n.name}
              </a>
            ))}
          </div>
        )}

        {/* 解析正文 */}
        <div ref={bodyRef} className="flex-1 overflow-y-auto px-5 py-3">
          {state === "loading" && !md && (
            <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
              本地模型正在生成解析…
            </div>
          )}
          {state === "error" && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <div className="font-medium">解析生成失败</div>
              <div className="mt-1 text-xs leading-5">{err}</div>
              <button
                onClick={() => run(true)}
                className="mt-2 rounded-lg bg-amber-600 px-3 py-1.5 text-xs text-white hover:bg-amber-700"
              >
                重试
              </button>
            </div>
          )}
          {md && <Markdown text={md} />}
          {state === "loading" && md && (
            <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-blue-500 align-middle" />
          )}
          {refs.length > 0 && state === "done" && (
            <div className="mt-4 rounded-xl bg-slate-50 px-3 py-2.5">
              <div className="text-[11px] text-slate-400">
                检索到的本地资料（{refs.length}）
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {refs.map((r, i) => (
                  <span
                    key={i}
                    className="rounded bg-white px-2 py-0.5 text-[11px] text-slate-500 ring-1 ring-slate-200"
                  >
                    {r.title.slice(0, 28)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 底部操作 */}
        <div className="shrink-0 border-t border-slate-100 px-5 py-3">
          {saved && (
            <div className="mb-2 text-[11px] text-slate-500">
              {saved === "saving" ? "正在写入…" : saved}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {onNext && (
              <button
                onClick={onNext}
                className="flex-1 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
              >
                {nextLabel || "继续下一题"}
              </button>
            )}
            <a
              href={`/ask?q=${encodeURIComponent(`关于这道题我还想深入了解：${q.stem.slice(0, 120)}`)}&qid=${encodeURIComponent(q.id)}`}
              className="rounded-xl bg-slate-100 px-3 py-2.5 text-sm text-slate-600 hover:bg-slate-200"
            >
              追问 AI
            </a>
            <button
              onClick={saveToObsidian}
              disabled={!md || state === "loading"}
              className="rounded-xl bg-slate-100 px-3 py-2.5 text-sm text-slate-600 hover:bg-slate-200 disabled:opacity-40"
            >
              存入 Obsidian
            </button>
            {cached && (
              <button
                onClick={() => run(true)}
                className="rounded-xl px-2 py-2.5 text-xs text-slate-400 hover:text-slate-600"
                title="重新生成解析"
              >
                重新生成
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
