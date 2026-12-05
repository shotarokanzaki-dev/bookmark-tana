import Link from "next/link";
import { AccountLink } from "@/components/TabBar";
import { requireUser } from "@/lib/supabase/server";
import type { Category } from "@/lib/types";
import { CategoryRowActions } from "./CategoryRowActions";

export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  const { supabase } = await requireUser();
  const { data } = await supabase.from("categories").select("*").order("position");
  const cats = (data ?? []) as Category[];

  return (
    <>
      <header className="topbar">
        <h1>カテゴリ</h1>
        <AccountLink />
      </header>
      <p className="muted" style={{ margin: "0 2px 14px" }}>
        キーワードとnoteのハッシュタグを決めておくと、はてブ・note・ポッドキャストから毎朝集めます。
      </p>
      {cats.map((c, i) => (
        <div className="panel" key={c.id}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Link href={`/categories/${c.id}`} style={{ flex: 1, textDecoration: "none" }}>
              <div style={{ fontWeight: 700, fontSize: 16 }}>{c.name}</div>
              <div className="muted">
                {[...c.keywords, ...c.note_hashtags.map((t) => `#${t}`)].join("・") || "キーワード未設定"}
              </div>
            </Link>
            <CategoryRowActions id={c.id} first={i === 0} last={i === cats.length - 1} />
          </div>
        </div>
      ))}
      <Link className="btn primary block" href="/categories/new">カテゴリを追加</Link>
    </>
  );
}
