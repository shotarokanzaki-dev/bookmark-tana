"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { deleteCategory, saveCategory } from "@/app/actions";
import type { Category } from "@/lib/types";

function TagInput({ name, label, hint, initial, prefix = "" }: {
  name: string; label: string; hint: string; initial: string[]; prefix?: string;
}) {
  const [tags, setTags] = useState(initial);
  const [draft, setDraft] = useState("");
  const add = () => {
    const parts = draft.split(/[,、\s]+/).map((s) => s.trim().replace(/^#/, "")).filter(Boolean);
    if (parts.length) setTags([...new Set([...tags, ...parts])].slice(0, 20));
    setDraft("");
  };
  return (
    <div className="field">
      <label>{label}</label>
      <input type="hidden" name={name} value={tags.join(",")} />
      <div>
        {tags.map((t) => (
          <span className="tag" key={t}>
            {prefix}{t}
            <button type="button" aria-label={`${t}を外す`} onClick={() => setTags(tags.filter((x) => x !== t))}>×</button>
          </span>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <input className="input" value={draft} placeholder="入力して追加"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } }} />
        <button type="button" className="btn soft" onClick={add}>追加</button>
      </div>
      <span className="hint">{hint}</span>
    </div>
  );
}

function Submit({ isNew }: { isNew: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn primary block" disabled={pending}>
      {pending ? (isNew ? "今日の分を集めています…" : "保存しています…") : "保存"}
    </button>
  );
}

export function CategoryForm({ category }: { category: Category | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const isNew = !category;

  return (
    <form action={saveCategory}>
      <input type="hidden" name="id" value={category?.id ?? ""} />
      <div className="panel">
        <div className="field">
          <label htmlFor="name">名前</label>
          <input id="name" name="name" className="input" required maxLength={40}
            defaultValue={category?.name ?? ""} placeholder="例：スタートアップ" />
        </div>
        <TagInput name="keywords" label="キーワード" initial={category?.keywords ?? []}
          hint="はてブとポッドキャストをこの言葉で探します。" />
        <TagInput name="note_hashtags" label="noteのハッシュタグ" prefix="#" initial={category?.note_hashtags ?? []}
          hint="noteはハッシュタグ単位で集めます。" />
        <TagInput name="exclude_keywords" label="除外キーワード" initial={category?.exclude_keywords ?? []}
          hint="この言葉を含むものは届きません（例：PR、求人）。" />
      </div>
      <Submit isNew={isNew} />
      {!isNew && (
        <button type="button" className="btn danger block" style={{ marginTop: 10 }} disabled={pending}
          onClick={() => {
            if (!confirm(`「${category.name}」を削除しますか？棚に置いたものは未分類として残ります。`)) return;
            start(async () => { await deleteCategory(category.id); router.replace("/categories"); });
          }}>
          このカテゴリを削除
        </button>
      )}
    </form>
  );
}
