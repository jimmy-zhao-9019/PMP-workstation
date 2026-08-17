"use client";

import { useEffect, useMemo, useState } from "react";
import type { Store } from "@/lib/store";
import ExplainPanel from "@/components/ExplainPanel";

type Q = {
  id: string;
  category: string;
  domain: string;
  stem: string;
  options: string[];
  answer: string | null;
  multiple: boolean;
};

export default function WrongPage() {
  const [bank, setBank] = useState<Q[]>([]);
  const [store, setStore] = useState<Store>({});
  const [wrongIds, setWrongIds] = useState<string[]>([]);
  const [session, setSession] = useState<Q[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  // 解析面板（复习流程内 & 列表里都可打开）
  const [explain, setExplain] = useState<{
    q: Q;
    choice: string[];
    correct: boolean | null;
  } | null>(null);
  const [imgMap, setImgMap] = useState<Record<string, string[]>>({});

  useEffect(() => {
    fetch("/data/questions.json")
      .then((r) => r.json())
      .then((b: Q[]) => setBank(b || []))
      .catch(() => setBank([]));
    fetch("/api/store")
      .then((r) => r.json())
      .then((s: Store) => {
        setStore(s);
        const ids = Object.keys(s.quiz || {}).filter(
          (k) => (s.quiz?.[k]?.wrong || 0) > 0,
        );
        setWrongIds(ids);
      });
    fetch("/data/question-images.json")
      .then((r) => r.json())
      .then((m: Record<string, string[]>) => setImgMap(m || {}))
      .catch(() => setImgMap({}));
  }, []);

  const wrongQs = useMemo(
    () => bank.filter((q) => wrongIds.includes(q.id)),
    [bank, wrongIds],
  );

  // questions that actually have a parsed answer can be auto-graded
  const reviewable = useMemo(
    () => wrongQs.filter((q) => q.answer),
    [wrongQs],
  );

  const removeWrong = (id: string) => {
    const q = { ...(store.quiz || {}) };
    delete q[id];
    const ns = { ...store, quiz: q };
    setStore(ns);
    fetch("/api/store", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quiz: q }),
    }).catch(() => {});
    setWrongIds(Object.keys(q).filter((k) => (q[k]?.wrong || 0) > 0));
  };

  const startReview = () => {
    if (reviewable.length === 0) return;
    setSession(reviewable);
    setIdx(0);
    setSelected([]);
    setRevealed(false);
  };

  const current = session?.[idx];
  const answerArr = current?.answer ? current.answer.split(",") : [];

  const markReviewed = (id: string, reviewed: boolean) => {
    const q = store.quiz || {};
    const next = { ...q, [id]: { ...(q[id] || { correct: 0, wrong: 0 }), reviewed } };
    const ns = { ...store, quiz: next };
    setStore(ns);
    fetch("/api/store", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quiz: next }),
    }).catch(() => {});
  };

  const toggle = (letter: string) => {
    if (revealed) return;
    if (current?.multiple)
      setSelected((s) =>
        s.includes(letter) ? s.filter((x) => x !== letter) : [...s, letter],
      );
    else setSelected([letter]);
  };

  const isCorrect =
    answerArr.length > 0 &&
    selected.slice().sort().join(",") === answerArr.slice().sort().join(",");

  const confirm = () => {
    if (!current) return;
    const correct = isCorrect;
    const q = store.quiz || {};
    const prev = q[current.id] || { correct: 0, wrong: 0 };
    const next = {
      ...q,
      [current.id]: {
        correct: prev.correct + (correct ? 1 : 0),
        wrong: prev.wrong + (correct ? 0 : 1),
        lastChoice: selected.join(","),
        reviewed: correct ? true : prev.reviewed,
      },
    };
    setStore({ ...store, quiz: next });
    fetch("/api/store", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quiz: next }),
    }).catch(() => {});
    setRevealed(true);
    // 错题最需要解析，答完直接弹
    setExplain({
      q: current,
      choice: selected,
      correct: answerArr.length === 0 ? null : correct,
    });
  };

  const next = () => {
    if (!session) return;
    setExplain(null);
    markReviewed(current!.id, true);
    if (idx + 1 >= session.length) {
      setSession(null);
      const ids = Object.keys(store.quiz || {}).filter(
        (k) => (store.quiz?.[k]?.wrong || 0) > 0,
      );
      setWrongIds(ids);
    } else {
      setIdx(idx + 1);
      setSelected([]);
      setRevealed(false);
    }
  };

  if (session) {
    return (
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between text-sm text-slate-500">
          <span>
            错题 {idx + 1} / {session.length}
          </span>
          <span>{current?.domain}</span>
        </div>
        <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200">
          <div
            className="h-1.5 rounded-full bg-rose-500"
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
              let cls = "border-slate-200 bg-white hover:border-blue-300";
              if (revealed && isAnswer) cls = "border-emerald-400 bg-emerald-50";
              else if (revealed && isSel && !isAnswer)
                cls = "border-rose-400 bg-rose-50";
              else if (isSel) cls = "border-blue-400 bg-blue-50";
              return (
                <button
                  key={i}
                  onClick={() => toggle(letter)}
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
                  isCorrect
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-rose-50 text-rose-700"
                }`}
              >
                正确答案：{current?.answer || "（暂未解析）"}
              </div>
              <div className="mt-3 flex gap-2">
                <button
                  onClick={() =>
                    current &&
                    setExplain({
                      q: current,
                      choice: selected,
                      correct: answerArr.length === 0 ? null : isCorrect,
                    })
                  }
                  className="flex-1 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
                >
                  查看解析
                </button>
                <button
                  onClick={next}
                  className="rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-700"
                >
                  {idx + 1 >= session.length ? "完成复习" : "下一题"}
                </button>
              </div>
            </div>
          )}
        </div>

        {explain && (
          <ExplainPanel
            q={explain.q}
            choice={explain.choice}
            correct={explain.correct}
            images={imgMap[explain.q.id]}
            onNext={next}
            nextLabel={idx + 1 >= session.length ? "完成复习" : "继续下一题"}
            onClose={() => setExplain(null)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold text-slate-800">错题本</h1>
      <p className="mt-1 text-sm text-slate-500">
        答错的题自动归集于此，按间隔重复复习，直到做对即移出。
      </p>

      {wrongQs.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-400">
          还没有错题。去刷题中心做几题，答错的会在这里出现。
        </div>
      ) : (
        <>
          <div className="mt-5 flex items-center justify-between">
            <span className="text-sm text-slate-500">
              待复习 {wrongQs.length} 题（可评分 {reviewable.length} 题）
            </span>
            {reviewable.length > 0 ? (
              <button
                onClick={startReview}
                className="rounded-lg bg-rose-500 px-4 py-2 text-sm font-medium text-white hover:bg-rose-600"
              >
                开始复习
              </button>
            ) : (
              <span className="text-sm text-slate-400">
                当前错题均无解析答案，可点「移除」清理
              </span>
            )}
          </div>
          <ul className="mt-3 space-y-2">
            {wrongQs.map((q) => {
              const st = store.quiz?.[q.id];
              return (
                <li
                  key={q.id}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
                >
                  <div className="line-clamp-2 text-slate-700">{q.stem}</div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      {q.category} · 错 {st?.wrong || 0} / 对 {st?.correct || 0}
                      {st?.reviewed ? " · 已复习" : ""}
                      {q.answer
                        ? ` · 正确答案 ${q.answer}`
                        : " · 暂无答案，请对照资料"}
                    </span>
                    <span className="ml-2 flex shrink-0 gap-1.5">
                      <button
                        onClick={() =>
                          setExplain({
                            q,
                            choice: (st?.lastChoice || "")
                              .split(",")
                              .filter(Boolean),
                            correct: q.answer ? false : null,
                          })
                        }
                        className="rounded-md border border-slate-200 px-2 py-0.5 text-slate-500 hover:border-blue-300 hover:text-blue-600"
                      >
                        解析
                      </button>
                      <button
                        onClick={() => removeWrong(q.id)}
                        className="rounded-md border border-slate-200 px-2 py-0.5 text-slate-500 hover:border-rose-300 hover:text-rose-500"
                      >
                        移除
                      </button>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {explain && (
        <ExplainPanel
          q={explain.q}
          choice={explain.choice}
          correct={explain.correct}
          images={imgMap[explain.q.id]}
          onClose={() => setExplain(null)}
        />
      )}
    </div>
  );
}
