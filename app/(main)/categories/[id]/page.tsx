import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import type { Category } from "@/lib/types";
import { buildProfile, sourceKeyOf, summarize, type FeedbackRow } from "@/lib/tuning";
import { CategoryForm } from "./CategoryForm";
import { LearnedPanel, type Learned } from "./LearnedPanel";

export const maxDuration = 120;

export default async function CategoryEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const isNew = id === "new";
  let category: Category | null = null;
  let learned: Learned | null = null;
  if (!isNew) {
    const { supabase } = await requireUser();
    const { data } = await supabase.from("categories").select("*").eq("id", id).maybeSingle();
    if (!data) notFound();
    category = data as Category;

    const [{ data: fb }, { data: ig }] = await Promise.all([
      supabase.from("feedback").select("verdict,category_id,items!inner(title,kind,source,url,site_name)")
        .order("created_at", { ascending: false }).limit(2000),
      supabase.from("tuning_ignores").select("kind,value,category_id"),
    ]);
    const rows: FeedbackRow[] = (fb ?? []).map((r) => {
      const it = r.items as unknown as { title: string; kind: string; source: string; url: string; site_name: string | null };
      return { verdict: r.verdict as 1 | -1, category_id: r.category_id as string | null, title: it.title, sourceKey: sourceKeyOf(it) };
    });
    const profile = buildProfile(rows, category.id, [...category.keywords, ...category.note_hashtags],
      (ig ?? []) as { kind: "word" | "source"; value: string; category_id: string | null }[]);
    learned = { ...summarize(profile), total: rows.filter((r) => r.category_id === category!.id).length };
  }
  return (
    <>
      <header className="topbar">
        <Link href="/categories" className="btn ghost" style={{ paddingLeft: 0 }}>← カテゴリ</Link>
      </header>
      <h1 style={{ fontSize: 20, margin: "0 2px 14px" }}>{isNew ? "カテゴリを追加" : "カテゴリを編集"}</h1>
      <CategoryForm category={category} />
      {category && learned && (
        <div style={{ marginTop: 14 }}>
          <LearnedPanel categoryId={category.id} learned={learned} />
        </div>
      )}
    </>
  );
}
