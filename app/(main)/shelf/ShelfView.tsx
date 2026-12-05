"use client";

import { useMemo, useState } from "react";
import { toggleShelf, updateShelf } from "@/app/actions";
import { ItemCard } from "@/components/ItemCard";
import type { Category, ShelfEntry } from "@/lib/types";

const norm = (s: string) => s.normalize("NFKC").toLowerCase();

export function ShelfView({ categories, entries: initial }: { categories: Category[]; entries: ShelfEntry[] }) {
  const [entries, setEntries] = useState(initial);
  const [active, setActive] = useState<string>("all");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [memo, setMemo] = useState("");

  const list = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    return entries.filter((e) => {
      if (active === "none" ? e.category_id : active !== "all" && e.category_id !== active) return false;
      if (!words.length) return true;
      const hay = norm(`${e.item.title} ${e.item.summary ?? ""} ${e.item.site_name ?? ""} ${e.memo}`);
      return words.every((w) => hay.includes(w));
    });
  }, [entries, active, q]);

  const patch = (id: string, p: Partial<ShelfEntry>) =>
    setEntries((es) => es.map((e) => (e.id === id ? { ...e, ...p } : e)));

  const remove = (e: ShelfEntry) => {
    setEntries((es) => es.filter((x) => x.id !== e.id));
    void toggleShelf(e.item.id, null, false);
  };

  return (
    <>
      <div className="search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
          <circle cx="11" cy="11" r="6.5" /><path d="m20 20-4-4" />
        </svg>
        <input className="input" type="search" placeholder="タイトル・メモで探す" value={q}
          onChange={(e) => setQ(e.target.value)} aria-label="棚を検索" />
      </div>
      <div className="chips">
        <button className="chip" aria-pressed={active === "all"} onClick={() => setActive("all")}>すべて</button>
        {categories.map((c) => (
          <button key={c.id} className="chip" aria-pressed={active === c.id} onClick={() => setActive(c.id)}>{c.name}</button>
        ))}
        <button className="chip" aria-pressed={active === "none"} onClick={() => setActive("none")}>未分類</button>
      </div>

      {list.length === 0 ? (
        <div className="done">
          <h2>{entries.length ? "見つかりませんでした" : "棚はまだ空です"}</h2>
          <p>{entries.length ? "別の言葉で探してみてください。" : "「読む」で気になったものを棚に置くと、ここに並びます。"}</p>
        </div>
      ) : (
        list.map((e) => (
          <div key={e.id}>
            <ItemCard item={e.item}>
              <button className="btn" onClick={() => { setEditing(editing === e.id ? null : e.id); setMemo(e.memo); }}>
                {e.memo ? "メモ" : "メモを書く"}
              </button>
              <span className="spacer" />
              <select className="select" style={{ width: "auto", minHeight: 38, fontSize: 13, padding: "4px 8px" }}
                aria-label="カテゴリ" value={e.category_id ?? ""}
                onChange={(ev) => {
                  const v = ev.target.value || null;
                  patch(e.id, { category_id: v });
                  void updateShelf(e.id, { category_id: v });
                }}>
                <option value="">未分類</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </ItemCard>
            {e.memo && editing !== e.id && (
              <p className="muted" style={{ margin: "-6px 8px 14px", whiteSpace: "pre-wrap" }}>📝 {e.memo}</p>
            )}
            {editing === e.id && (
              <div className="panel" style={{ marginTop: -6 }}>
                <textarea className="textarea" value={memo} onChange={(ev) => setMemo(ev.target.value)}
                  placeholder="読んで思ったこと、あとで見返したい理由など" aria-label="メモ" autoFocus />
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  <button className="btn primary" onClick={() => {
                    patch(e.id, { memo });
                    void updateShelf(e.id, { memo });
                    setEditing(null);
                  }}>保存</button>
                  <button className="btn ghost" onClick={() => setEditing(null)}>やめる</button>
                  <span className="spacer" />
                  <button className="btn danger" onClick={() => remove(e)}>棚から外す</button>
                </div>
              </div>
            )}
          </div>
        ))
      )}
    </>
  );
}
