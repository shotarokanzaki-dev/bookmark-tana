"use client";

import { useState, useTransition } from "react";
import { resetTuning, setTuningIgnore } from "@/app/actions";

type Entry = { value: string };
export type Learned = {
  likedWords: Entry[];
  dislikedWords: Entry[];
  likedSources: Entry[];
  dislikedSources: Entry[];
  total: number;
};

export function LearnedPanel({ categoryId, learned }: { categoryId: string; learned: Learned }) {
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [cleared, setCleared] = useState(false);

  const drop = (kind: "word" | "source", value: string) => {
    setGone((g) => new Set(g).add(`${kind}:${value}`));
    void setTuningIgnore(categoryId, kind, value, true);
  };

  const row = (label: string, list: Entry[], kind: "word" | "source", neg = false) => {
    const items = list.filter((e) => !gone.has(`${kind}:${e.value}`));
    if (!items.length) return null;
    return (
      <div>
        <div className="muted">{label}</div>
        <div className="learned">
          {items.map((e) => (
            <span className={`tag${neg ? " neg" : ""}`} key={e.value}>
              {e.value}
              <button type="button" aria-label={`${e.value}を学習から外す`} onClick={() => drop(kind, e.value)}>×</button>
            </span>
          ))}
        </div>
      </div>
    );
  };

  if (cleared || learned.total === 0) {
    return (
      <div className="panel">
        <h2>学んだこと</h2>
        <p className="muted" style={{ margin: 0 }}>
          まだありません。「読む」でカードを右（合う）か左（合わない）にスワイプすると、ここに好みがたまります。
        </p>
      </div>
    );
  }

  return (
    <div className="panel">
      <h2>学んだこと</h2>
      <p className="muted" style={{ margin: "0 0 10px" }}>
        スワイプ {learned.total} 回分から。違うと思うものは × で外せます。
      </p>
      {row("よく合う言葉", learned.likedWords, "word")}
      {row("合わない言葉", learned.dislikedWords, "word", true)}
      {row("よく合うサイト・番組（全カテゴリ共通）", learned.likedSources, "source")}
      {row("合わないサイト・番組（全カテゴリ共通）", learned.dislikedSources, "source", true)}
      <button type="button" className="btn ghost" disabled={pending} style={{ paddingLeft: 0 }}
        onClick={() => {
          if (!confirm("このカテゴリで学んだ好みをすべて消しますか？")) return;
          start(async () => { await resetTuning(categoryId); setCleared(true); });
        }}>
        このカテゴリの学習をリセット
      </button>
    </div>
  );
}
