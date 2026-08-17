"use client";

import { useEffect, useMemo, useState } from "react";
import type { Store } from "@/lib/store";
import ExplainPanel from "@/components/ExplainPanel";

type Q = {
  id: string;
  source: string;
  category: string;
  sub: string;
  num: number;
  domain: string;
  stem: string;
  options: string[];
  answer: string | null;
  multiple: boolean;
};

const CATEGORIES = [
  "全部",
  "章节练习",
  "敏捷专项",
  "模考",
  "多选题",
  "考前综合",
];
const DOMAINS = ["全部", "人", "过程", "商业环境", "未分类"];

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function QuizPage() {
  const [bank, setBank] = useState<Q[]>([]);
  const [store, setStore] = useState<Store>({});
  const [category, setCategory] = useState("全部");
  const [domain, setDomain] = useState("全部");
  const [count, setCount] = useState(10);
  const [onlyAnswered, setOnlyAnswered] = useState(true);
  const [session, setSession] = useState<Q[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [showExplain, setShowExplain] = useState(false);
  const [autoExplain, setAutoExplain] = useState(true);
  const [sessionStat, setSessionStat] = useState({ correct: 0, wrong: 0 });
  const [summary, setSummary] = useState<{ correct: number; total: number } | null>(
    null,
  );
  // 来自知识图谱的定向练题：?node=<图谱节点id>&kw=<知识点名>
  const [focus, setFocus] = useState<{
    kw: string;
    nodeId?: string;
    qids?: string[];
  } | null>(null);
  const [imgMap, setImgMap] = useState<Record<string, string[]>>({});

  useEffect(() => {
    fetch("/data/questions.json")
      .then((r) => r.json())
      .then((b: Q[]) => setBank(b || []))
      .catch(() => setBank([]));
    fetch("/api/store")
      .then((r) => r.json())
      .then((s: Store) => setStore(s));
    fetch("/data/question-images.json")
      .then((r) => r.json())
      .then((m: Record<string, string[]>) => setImgMap(m || {}))
      .catch(() => setImgMap({}));

    const u = new URL(window.location.href);
    const kw = u.searchParams.get("kw");
    const nodeId = u.searchParams.get("node") || undefined;
    if (!kw && !nodeId) return;
    setFocus({ kw: kw || "", nodeId });
    if (!nodeId) return;
    fetch("/data/pmp-graph.json")
      .then((r) => r.json())
      .then((g: { nodes: { id: string; name: string; qids?: string[] }[] }) => {
        const n = g.nodes.find((x) => x.id === nodeId);
        if (n) setFocus({ kw: kw || n.name, nodeId, qids: n.qids || [] });
      })
      .catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    const qidSet =
      focus?.qids && focus.qids.length > 0 ? new Set(focus.qids) : null;
    return bank.filter((q) => {
      if (focus) {
        const hit = qidSet
          ? qidSet.has(q.id)
          : focus.kw
            ? (q.stem + " " + (q.options || []).join(" ")).includes(focus.kw)
            : true;
        if (!hit) return false;
      }
      // 防御性：跳过题干缺失/过短、选项不足 2 个的坏题
      if (
        !q.stem ||
        q.stem.trim().length < 4 ||
        !q.options ||
        q.options.length < 2
      )
        return false;
      const catOk =
        category === "全部"
          ? true
          : category === "多选题"
            ? q.multiple
            : q.category === category;
      const domOk = domain === "全部" || q.domain === domain;
      const ansOk = onlyAnswered ? !!q.answer : true;
      return catOk && domOk && ansOk;
    });
  }, [bank, category, domain, onlyAnswered, focus]);

  const start = () => {
    const n = Math.min(count, filtered.length);
    setSession(shuffle(filtered).slice(0, n));
    setIdx(0);
    setSelected([]);
    setRevealed(false);
    setShowExplain(false);
    setSessionStat({ correct: 0, wrong: 0 });
    setSummary(null);
  };

  const current = session?.[idx];
  const answerArr = current?.answer ? current.answer.split(",") : [];

  const toggleSelect = (letter: string) => {
    if (revealed) return;
    if (current?.multiple) {
      setSelected((s) =>
        s.includes(letter) ? s.filter((x) => x !== letter) : [...s, letter],
      );
    } else {
      setSelected([letter]);
    }
  };

  const record = (correct: boolean) => {
    if (!current) return;
    const q = store.quiz || {};
    const prev = q[current.id] || { correct: 0, wrong: 0 };
    const next = {
      ...q,
      [current.id]: {
        correct: prev.correct + (correct ? 1 : 0),
        wrong: prev.wrong + (correct ? 0 : 1),
        lastChoice: selected.join(","),
        reviewed: prev.reviewed || false,
      },
    };
    const ns = { ...store, quiz: next };
    setStore(ns);
    fetch("/api/store", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quiz: next }),
    }).catch(() => {});
  };

  const isCorrect =
    answerArr.length > 0 &&
    selected.slice().sort().join(",") === answerArr.slice().sort().join(",");

  const confirm = () => {
    if (!current || selected.length === 0) return;
    if (answerArr.length > 0) {
      record(isCorrect);
      setSessionStat((s) => ({
        correct: s.correct + (isCorrect ? 1 : 0),
        wrong: s.wrong + (isCorrect ? 0 : 1),
      }));
    }
    setRevealed(true);
    // 无论对错都弹解析
    if (autoExplain) setShowExplain(true);
  };

  const next = () => {
    if (!session) return;
    setShowExplain(false);
    if (idx + 1 >= session.length) {
      setSummary({
        correct: sessionStat.correct,
        total: sessionStat.correct + sessionStat.wrong,
      });
      setSession(null);
    } else {
      setIdx(idx + 1);
      setSelected([]);
      setRevealed(false);
    }
  };

  if (bank.length === 0) {
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="text-2xl font-semibold text-slate-800">刷题中心</h1>
        <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">
          题库正在抽取中（从 A005 / A007 / A008 / A010 / A012 解析题目）。
          资料库与视频学堂可正常使用，题库就绪后这里会自动出现题目。
        </div>
      </div>
    );
  }

  if (summary) {
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="text-2xl font-semibold text-slate-800">本次结果</h1>
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <div className="text-5xl font-semibold text-blue-600">
            {summary.total > 0
              ? Math.round((summary.correct / summary.total) * 100)
              : 0}
            %
          </div>
          <p className="mt-2 text-sm text-slate-500">
            本次答对 {summary.correct} / 计分 {summary.total} 题
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <button
              onClick={() => setSummary(null)}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700"
            >
              再来一组
            </button>
            <a
              href="/wrong"
              className="rounded-lg bg-slate-100 px-4 py-2 text-sm text-slate-600 hover:bg-slate-200"
            >
              去看错题
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="text-2xl font-semibold text-slate-800">刷题中心</h1>
        <p className="mt-1 text-sm text-slate-500">
          共 {bank.length} 题（已含答案 {bank.filter((b) => b.answer).length} 题）。
          选范围后开始。
        </p>
        {focus && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm">
            <span className="text-blue-800">
              定向练题：<b>{focus.kw || focus.nodeId}</b>
              <span className="ml-2 text-xs text-blue-600">
                命中 {filtered.length} 题
                {focus.qids ? "（按知识图谱关联）" : "（按关键词匹配）"}
              </span>
            </span>
            <button
              onClick={() => {
                setFocus(null);
                window.history.replaceState(null, "", "/quiz");
              }}
              className="ml-auto rounded-full bg-white px-3 py-1 text-xs text-blue-700 hover:bg-blue-100"
            >
              清除，练全部
            </button>
          </div>
        )}
        <div className="mt-6 space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          <Field label="分类">
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => (
                <Chip key={c} active={category === c} onClick={() => setCategory(c)}>
                  {c}
                </Chip>
              ))}
            </div>
          </Field>
          <Field label="领域">
            <div className="flex flex-wrap gap-2">
              {DOMAINS.map((d) => (
                <Chip key={d} active={domain === d} onClick={() => setDomain(d)}>
                  {d}
                </Chip>
              ))}
            </div>
          </Field>
          <Field label="题量">
            <div className="flex flex-wrap gap-2">
              {[10, 20, 30, filtered.length].map((n) => (
                <Chip key={n} active={count === n} onClick={() => setCount(n)}>
                  {n === filtered.length ? "全部" : n}
                </Chip>
              ))}
            </div>
          </Field>
          <Field label="答案">
            <div className="flex flex-wrap gap-2">
              <Chip active={onlyAnswered} onClick={() => setOnlyAnswered(true)}>
                仅含已解析答案（推荐）
              </Chip>
              <Chip active={!onlyAnswered} onClick={() => setOnlyAnswered(false)}>
                包含无答案题（AI 推断）
              </Chip>
            </div>
          </Field>
          <Field label="解析">
            <div className="flex flex-wrap gap-2">
              <Chip active={autoExplain} onClick={() => setAutoExplain(true)}>
                答完自动弹出解析（推荐）
              </Chip>
              <Chip active={!autoExplain} onClick={() => setAutoExplain(false)}>
                手动点开
              </Chip>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              解析由本机 Ollama（qwen3.5:9b）结合 PMP 知识图谱与本地教材生成，
              含知识点定位、正确原因、逐项错因，首次生成后会缓存。
            </p>
          </Field>
          <button
            onClick={start}
            disabled={filtered.length === 0}
            className="w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            开始刷题（{Math.min(count, filtered.length)} 题）
          </button>
          {filtered.length === 0 && (
            <p className="text-xs text-slate-400">该范围暂无题目。</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>
          第 {idx + 1} / {session.length} 题
        </span>
        <span>
          {current?.category} · {current?.domain}
        </span>
      </div>
      <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200">
        <div
          className="h-1.5 rounded-full bg-blue-600"
          style={{ width: `${((idx + 1) / session.length) * 100}%` }}
        />
      </div>

      <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="text-sm leading-7 text-slate-800">{current?.stem}</div>
        {current && imgMap[current.id] && imgMap[current.id].length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {imgMap[current.id].map((src) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={src}
                src={src}
                alt=""
                className="max-h-56 rounded-lg border border-slate-200 bg-white object-contain"
              />
            ))}
          </div>
        )}
        <div className="mt-4 space-y-2">
          {current?.options.map((opt, i) => {
            const letter = String.fromCharCode(65 + i);
            const isSel = selected.includes(letter);
            const isAnswer = answerArr.includes(letter);
            let cls =
              "border-slate-200 bg-white hover:border-blue-300";
            if (revealed && isAnswer) cls = "border-emerald-400 bg-emerald-50";
            else if (revealed && isSel && !isAnswer)
              cls = "border-rose-400 bg-rose-50";
            else if (isSel) cls = "border-blue-400 bg-blue-50";
            return (
              <button
                key={i}
                onClick={() => toggleSelect(letter)}
                className={`flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left text-sm ${cls}`}
              >
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-medium text-slate-600">
                  {letter}
                </span>
                <span className="text-slate-700">{opt}</span>
              </button>
            );
          })}
        </div>

        {!revealed ? (
          <button
            onClick={confirm}
            disabled={selected.length === 0}
            className="mt-4 w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            确认答案
          </button>
        ) : (
          <div className="mt-4">
            <div
              className={`rounded-lg px-3 py-2 text-sm ${
                answerArr.length === 0
                  ? "bg-slate-100 text-slate-600"
                  : isCorrect
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-rose-50 text-rose-700"
              }`}
            >
              正确答案：{current?.answer || "（题库未收录，解析中由 AI 推断）"}
            </div>
            <div className="mt-3 flex gap-2">
              <button
                onClick={() => setShowExplain(true)}
                className="flex-1 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
              >
                查看解析
              </button>
              <button
                onClick={next}
                className="rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-700"
              >
                {idx + 1 >= session.length ? "查看结果" : "下一题"}
              </button>
            </div>
          </div>
        )}
      </div>

      {showExplain && current && (
        <ExplainPanel
          q={current}
          choice={selected}
          correct={answerArr.length === 0 ? null : isCorrect}
          images={imgMap[current.id]}
          onNext={next}
          nextLabel={idx + 1 >= session.length ? "完成并查看结果" : "继续下一题"}
          onClose={() => setShowExplain(false)}
        />
      )}
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 text-xs font-medium text-slate-500">{label}</div>
      {children}
    </div>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 text-sm transition-colors ${
        active
          ? "bg-blue-600 text-white"
          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
      }`}
    >
      {children}
    </button>
  );
}
