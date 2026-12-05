"use client";

import { useState, useTransition } from "react";
import { deleteAccount, setCategoryCounts, setDeliveryHour, signOut } from "@/app/actions";
import { COUNT_OPTIONS, HOUR_OPTIONS } from "@/lib/format";
import type { Category } from "@/lib/types";

export function AccountView({ email, deliveryHour, categories }: {
  email: string; deliveryHour: number; categories: Category[];
}) {
  const [hour, setHour] = useState(deliveryHour);
  const [pending, start] = useTransition();

  return (
    <>
      <section className="panel">
        <h2>配信設定</h2>
        <div className="row">
          <div className="grow">毎朝届く時刻</div>
          <select className="select" value={hour} aria-label="配信時刻"
            onChange={(e) => { const h = Number(e.target.value); setHour(h); void setDeliveryHour(h); }}>
            {HOUR_OPTIONS.map((h) => <option key={h} value={h}>{h}:00</option>)}
          </select>
        </div>
        <p className="muted" style={{ margin: "12px 0 4px" }}>カテゴリごとの本数</p>
        {categories.map((c) => (
          <div className="row" key={c.id}>
            <div className="grow" style={{ fontWeight: 500 }}>{c.name}</div>
            <label className="muted" style={{ display: "flex", alignItems: "center", gap: 4 }}>
              記事
              <select className="select" defaultValue={c.article_count}
                onChange={(e) => void setCategoryCounts(c.id, "article_count", Number(e.target.value))}>
                {COUNT_OPTIONS.map((n) => <option key={n} value={n}>{n}本</option>)}
              </select>
            </label>
            <label className="muted" style={{ display: "flex", alignItems: "center", gap: 4 }}>
              Podcast
              <select className="select" defaultValue={c.podcast_count}
                onChange={(e) => void setCategoryCounts(c.id, "podcast_count", Number(e.target.value))}>
                {COUNT_OPTIONS.map((n) => <option key={n} value={n}>{n}本</option>)}
              </select>
            </label>
          </div>
        ))}
        <p className="muted" style={{ margin: "10px 0 0" }}>読まなかった分は翌日には消えます。</p>
      </section>

      <section className="panel">
        <h2>アカウント</h2>
        <div className="row"><div className="grow muted">メール</div><div>{email}</div></div>
        <div className="row"><a className="grow" href="/terms">利用規約</a></div>
        <div className="row"><a className="grow" href="/privacy">プライバシーポリシー</a></div>
      </section>

      <button className="btn block" disabled={pending} onClick={() => start(() => signOut())}>ログアウト</button>
      <button className="btn danger block" style={{ marginTop: 10 }} disabled={pending}
        onClick={() => {
          if (!confirm("アカウントを削除すると、カテゴリと棚がすべて消え、元に戻せません。削除しますか？")) return;
          start(() => deleteAccount());
        }}>
        アカウントを削除
      </button>
    </>
  );
}
