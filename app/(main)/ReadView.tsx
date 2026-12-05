"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { fetchMore, markRead, setFeedback, setMute, toggleShelf } from "@/app/actions";
import { ItemCard } from "@/components/ItemCard";
import { SwipeCard } from "@/components/SwipeCard";
import type { Category, DailyEntry } from "@/lib/types";

type Toast = { text: string; undo: () => void } | null;

export function ReadView({
  categories, entries: initialEntries, shelfItemIds, likedItemIds, day,
}: {
  categories: Category[];
  entries: DailyEntry[];
  day: string;
  shelfItemIds: string[];
  likedItemIds: string[];
}) {
  const [active, setActive] = useState(categories[0]?.id ?? "");
  const [entries, setEntries] = useState(initialEntries);
  const [exhausted, setExhausted] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState<Set<string>>(new Set());

  /** 次の候補を足す（Tinder型）。尽きたらそのカテゴリは打ち止め */
  const more = async (categoryId: string, n = 1) => {
    if (exhausted.has(categoryId)) return;
    setLoading((l) => new Set(l).add(categoryId));
    try {
      const added = await fetchMore(categoryId, day, n);
      if (!added.length) setExhausted((x) => new Set(x).add(categoryId));
      else setEntries((es) => [...es, ...added.filter((a) => !es.some((e) => e.id === a.id))]);
    } finally {
      setLoading((l) => { const m = new Set(l); m.delete(categoryId); return m; });
    }
  };
  const [read, setRead] = useState(() => new Set(entries.filter((e) => e.read_at).map((e) => e.id)));
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [shelved, setShelved] = useState(() => new Set(shelfItemIds));
  const [liked, setLiked] = useState(() => new Set(likedItemIds));
  const [hint, setHint] = useState(false);
  useEffect(() => {
    try { setHint(localStorage.getItem("tana.swipeHint") !== "done"); } catch { setHint(true); }
  }, []);
  const closeHint = () => {
    setHint(false);
    try { localStorage.setItem("tana.swipeHint", "done"); } catch {}
  };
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

  // 一覧が空になったら自動で次を出す
  useEffect(() => {
    if (active && visible.length === 0 && !exhausted.has(active) && !loading.has(active)) void more(active, 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, visible.length]);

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

  const toggleLiked = (itemId: string, on: boolean) =>
    setLiked((l) => { const n = new Set(l); if (on) n.add(itemId); else n.delete(itemId); return n; });

  const like = (e: DailyEntry) => {
    if (liked.has(e.item.id)) return;
    toggleLiked(e.item.id, true);
    void setFeedback(e.id, e.item.id, e.category_id, 1).then(() => more(e.category_id));
    show({ text: "「合う」と覚えました", undo: () => { toggleLiked(e.item.id, false); void setFeedback(e.id, e.item.id, e.category_id, null); } });
  };

  const unlike = (e: DailyEntry) => {
    toggleLiked(e.item.id, false);
    void setFeedback(e.id, e.item.id, e.category_id, null);
  };

  const dislike = (e: DailyEntry) => {
    const wasLiked = liked.has(e.item.id);
    toggleLiked(e.item.id, false);
    hideLocal([e.id], true);
    void setFeedback(e.id, e.item.id, e.category_id, -1).then(() => more(e.category_id));
    show({
      text: "「合わない」と覚えました",
      undo: () => {
        hideLocal([e.id], false);
        if (wasLiked) toggleLiked(e.item.id, true);
        void setFeedback(e.id, e.item.id, e.category_id, wasLiked ? 1 : null);
      },
    });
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

      {visible.length === 0 ? (
        loading.has(active) ? (
          <div className="done"><div className="spinner" style={{ margin: "8px auto" }} /><p>次の候補を探しています</p></div>
        ) : (
          <div className="done">
            <h2>このカテゴリの候補は出し切りました</h2>
            <p>また明日の朝、新しい記事が届きます。キーワードを足すと候補が増えます。</p>
            <Link className="btn soft" href={`/categories/${active}`}>キーワードを見直す</Link>
          </div>
        )
      ) : (
        <>
          {hint && (
            <div className="hint" role="note">
              <p>カードを<b>右へ</b>スワイプで「合う」、<b>左へ</b>で「合わない」。スワイプするたびに次の候補が下に届き、だんだん好みに寄っていきます。</p>
              <button onClick={closeHint} aria-label="閉じる">×</button>
            </div>
          )}
          <p className="remaining">{remaining ? `未読 ${remaining} 本` : "このカテゴリは読み終わりました"}</p>
          {visible.map((e) => (
            <SwipeCard key={e.id} onLike={() => like(e)} onDislike={() => dislike(e)}>
            <ItemCard item={e.item} read={read.has(e.id)} liked={liked.has(e.item.id)} onOpen={() => open(e.id)}>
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
                    {liked.has(e.item.id) ? (
                      <button role="menuitem" onClick={() => { setMenu(null); unlike(e); }}>「合う」を取り消す</button>
                    ) : (
                      <button role="menuitem" onClick={() => { setMenu(null); like(e); }}>合う</button>
                    )}
                    <button role="menuitem" onClick={() => { setMenu(null); dislike(e); }}>合わない（消す）</button>
                  </div>
                )}
              </div>
            </ItemCard>
            </SwipeCard>
          ))}
          <div style={{ textAlign: "center", padding: "4px 0 16px" }}>
            {exhausted.has(active) ? (
              <p className="muted">このカテゴリの候補は出し切りました。また明日届きます。</p>
            ) : (
              <button className="btn soft" disabled={loading.has(active)} onClick={() => void more(active, 3)}>
                {loading.has(active) ? "探しています…" : "次の候補を見る"}
              </button>
            )}
          </div>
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
