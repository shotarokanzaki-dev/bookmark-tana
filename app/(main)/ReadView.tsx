"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { hideItem, markRead, setMute, toggleShelf } from "@/app/actions";
import { ItemCard } from "@/components/ItemCard";
import type { Category, DailyEntry } from "@/lib/types";

type Toast = { text: string; undo: () => void } | null;

export function ReadView({
  categories, entries, shelfItemIds,
}: {
  categories: Category[];
  entries: DailyEntry[];
  shelfItemIds: string[];
}) {
  const [active, setActive] = useState(categories[0]?.id ?? "");
  const [read, setRead] = useState(() => new Set(entries.filter((e) => e.read_at).map((e) => e.id)));
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [shelved, setShelved] = useState(() => new Set(shelfItemIds));
  const [menu, setMenu] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const close = () => setMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  const show = (t: Toast) => {
    clearTimeout(timer.current);
    setToast(t);
    timer.current = setTimeout(() => setToast(null), 5000);
  };

  const visible = useMemo(
    () => entries.filter((e) => e.category_id === active && !hidden.has(e.id)),
    [entries, active, hidden],
  );
  const remaining = visible.filter((e) => !read.has(e.id)).length;
  const allDone = entries.length > 0 && entries.every((e) => read.has(e.id) || hidden.has(e.id));

  const open = (id: string) => {
    if (read.has(id)) return;
    setRead(new Set(read).add(id));
    void markRead(id);
  };

  const hideLocal = (ids: string[], on: boolean) => {
    setHidden((h) => {
      const n = new Set(h);
      ids.forEach((id) => (on ? n.add(id) : n.delete(id)));
      return n;
    });
  };

  const hideOne = (e: DailyEntry) => {
    hideLocal([e.id], true);
    void hideItem(e.id, true);
    show({ text: "この記事を隠しました", undo: () => { hideLocal([e.id], false); void hideItem(e.id, false); } });
  };

  const muteSource = (e: DailyEntry) => {
    const isShow = e.item.kind === "podcast";
    const keyOf = (x: DailyEntry) =>
      x.item.kind === "podcast" || x.item.source === "note" ? x.item.site_name : hostOf(x.item.url);
    const value = keyOf(e);
    if (!value) return;
    const kind = isShow ? "show" : "site";
    const same = entries.filter((x) => x.item.kind === e.item.kind && keyOf(x) === value).map((x) => x.id);
    hideLocal(same, true);
    void setMute(kind, value, true);
    show({
      text: isShow ? `「${value}」を表示しません` : `${value} を表示しません`,
      undo: () => { hideLocal(same, false); void setMute(kind, value, false); },
    });
  };

  const shelf = (e: DailyEntry) => {
    const on = !shelved.has(e.item.id);
    const n = new Set(shelved);
    if (on) n.add(e.item.id); else n.delete(e.item.id);
    setShelved(n);
    void toggleShelf(e.item.id, e.category_id, on);
  };

  if (!categories.length) {
    return (
      <div className="done">
        <h2>カテゴリがありません</h2>
        <p>読みたい分野を登録すると、毎朝届きます。</p>
        <Link className="btn primary" href="/categories/new">カテゴリを作る</Link>
      </div>
    );
  }

  return (
    <>
      <div className="chips" role="tablist">
        {categories.map((c) => (
          <button key={c.id} className="chip" role="tab" aria-pressed={c.id === active} onClick={() => setActive(c.id)}>
            {c.name}
          </button>
        ))}
      </div>

      {allDone ? (
        <div className="done">
          <h2>今日はここまで</h2>
          <p>また明日の朝に届きます。気になったものは棚にあります。</p>
          <Link className="btn soft" href="/shelf">棚を見る</Link>
        </div>
      ) : visible.length === 0 ? (
        <div className="done">
          <h2>このカテゴリの今日の分はありません</h2>
          <p>キーワードを足すと見つかりやすくなります。</p>
          <Link className="btn soft" href={`/categories/${active}`}>キーワードを見直す</Link>
        </div>
      ) : (
        <>
          <p className="remaining">{remaining ? `あと ${remaining} 本` : "このカテゴリは読み終わりました"}</p>
          {visible.map((e) => (
            <ItemCard key={e.id} item={e.item} read={read.has(e.id)} onOpen={() => open(e.id)}>
              <button className="btn" aria-pressed={shelved.has(e.item.id)} onClick={() => shelf(e)}>
                {shelved.has(e.item.id) ? "棚にあります" : "棚に置く"}
              </button>
              <span className="spacer" />
              <div className="menu" onClick={(ev) => ev.stopPropagation()}>
                <button className="btn ghost" aria-label="興味なし" aria-expanded={menu === e.id}
                  onClick={() => setMenu(menu === e.id ? null : e.id)}>⋯</button>
                {menu === e.id && (
                  <div className="menu-pop" role="menu">
                    <button role="menuitem" onClick={() => { setMenu(null); muteSource(e); }}>
                      {e.item.kind === "podcast" ? "この番組を表示しない" : e.item.source === "note" ? "この書き手を表示しない" : "このサイトを表示しない"}
                    </button>
                    <button role="menuitem" onClick={() => { setMenu(null); hideOne(e); }}>
                      この{e.item.kind === "podcast" ? "回" : "記事"}だけ隠す
                    </button>
                  </div>
                )}
              </div>
            </ItemCard>
          ))}
        </>
      )}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          <button onClick={() => { toast.undo(); setToast(null); }}>元に戻す</button>
        </div>
      )}
    </>
  );
}

function hostOf(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return null; }
}
