import { AccountLink } from "@/components/TabBar";
import { requireUser } from "@/lib/supabase/server";
import type { Category, Item, ShelfEntry } from "@/lib/types";
import { ShelfView } from "./ShelfView";

export const dynamic = "force-dynamic";

export default async function ShelfPage() {
  const { supabase } = await requireUser();
  const [{ data: cats }, { data: rows }] = await Promise.all([
    supabase.from("categories").select("*").order("position"),
    supabase
      .from("shelf")
      .select("id,memo,category_id,created_at,item:items(id,url,kind,source,title,summary,site_name,published_at,duration_sec,spotify_url)")
      .order("created_at", { ascending: false })
      .limit(1000),
  ]);
  const entries = ((rows ?? []) as unknown as (Omit<ShelfEntry, "item"> & { item: Item | null })[])
    .filter((r): r is ShelfEntry => !!r.item);

  return (
    <>
      <header className="topbar">
        <h1>棚</h1>
        <AccountLink />
      </header>
      <ShelfView categories={(cats ?? []) as Category[]} entries={entries} />
    </>
  );
}
