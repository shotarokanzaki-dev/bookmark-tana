import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import type { Category } from "@/lib/types";
import { CategoryForm } from "./CategoryForm";

export const maxDuration = 120;

export default async function CategoryEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const isNew = id === "new";
  let category: Category | null = null;
  if (!isNew) {
    const { supabase } = await requireUser();
    const { data } = await supabase.from("categories").select("*").eq("id", id).maybeSingle();
    if (!data) notFound();
    category = data as Category;
  }
  return (
    <>
      <header className="topbar">
        <Link href="/categories" className="btn ghost" style={{ paddingLeft: 0 }}>← カテゴリ</Link>
      </header>
      <h1 style={{ fontSize: 20, margin: "0 2px 14px" }}>{isNew ? "カテゴリを追加" : "カテゴリを編集"}</h1>
      <CategoryForm category={category} />
    </>
  );
}
