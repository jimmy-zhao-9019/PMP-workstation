"use client";

/**
 * 极简 markdown 渲染（无第三方依赖）：标题、列表、加粗、行内代码、段落。
 * 解析文本与问答回复都用它，保证本地零依赖。
 */
import React from "react";

function inline(s: string, keyPrefix: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) {
      out.push(
        <strong key={`${keyPrefix}-b${i++}`} className="font-semibold text-slate-900">
          {tok.slice(2, -2)}
        </strong>,
      );
    } else {
      out.push(
        <code
          key={`${keyPrefix}-c${i++}`}
          className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.85em] text-slate-700"
        >
          {tok.slice(1, -1)}
        </code>,
      );
    }
    last = m.index + tok.length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

export default function Markdown({ text }: { text: string }) {
  const lines = text.split("\n");
  const nodes: React.ReactNode[] = [];
  let list: string[] = [];
  let key = 0;

  const flushList = () => {
    if (list.length === 0) return;
    nodes.push(
      <ul key={`ul${key++}`} className="my-2 space-y-1.5 pl-1">
        {list.map((it, i) => (
          <li key={i} className="flex gap-2 text-[13px] leading-6 text-slate-700">
            <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300" />
            <span>{inline(it, `li${key}-${i}`)}</span>
          </li>
        ))}
      </ul>,
    );
    list = [];
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flushList();
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      flushList();
      const level = h[1].length;
      const cls =
        level <= 2
          ? "mt-4 mb-1.5 flex items-center gap-2 text-[13px] font-semibold text-blue-700"
          : "mt-3 mb-1 text-[13px] font-semibold text-slate-800";
      nodes.push(
        <div key={`h${key++}`} className={cls}>
          {level <= 2 && (
            <span className="h-3.5 w-1 rounded-full bg-blue-500" />
          )}
          {inline(h[2], `h${key}`)}
        </div>,
      );
      continue;
    }
    const li = /^[-*+]\s+(.*)$/.exec(line) || /^\d+[.)]\s+(.*)$/.exec(line);
    if (li) {
      list.push(li[1]);
      continue;
    }
    flushList();
    nodes.push(
      <p key={`p${key++}`} className="my-1.5 text-[13px] leading-6 text-slate-700">
        {inline(line, `p${key}`)}
      </p>,
    );
  }
  flushList();
  return <div className="markdown">{nodes}</div>;
}
