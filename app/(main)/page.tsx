import { redirect } from "next/navigation";
import { AccountLink } from "@/components/TabBar";
import { visibleDeliveryDate } from "@/lib/format";
import { requireUser } from "@/lib/supabase/server";
import type { Category, DailyEntry, Item } from "@/lib/types";
import { ReadView } from "./ReadView";

export const dynamic = "force-dynamic";

export default async function ReadPage() {
  const { supabase, user } = await requireUser();
  const { data: profile } = await supabase
    .from("profiles").select("delivery_hour,onboarded").eq("user_id", user.id).maybeSingle();
  if (!profile?.onboarded) redirect("/onboarding");

  const day = visibleDeliveryDate(profile.delivery_hour);
  const [{ data: cats }, { data: daily }, { data: shelf }] = await Promise.all([
    supabase.from("categories").select("*").order("position"),
    supabase
      .from("daily_items")
      .select("id,category_id,read_at,item:items(id,url,kind,source,title,summary,site_name,published_at,duration_sec,spotify_url)")
      .eq("delivered_on", day)
      .is("hidden_at", null)
      .order("created_at"),
    supabase.from("shelf").select("item_id"),
  ]);
  const ids = (daily ?? []).map((d) => (d.item as unknown as { id: string } | null)?.id).filter(Boolean) as string[];
  const { data: fb } = ids.length
    ? await supabase.from("feedback").select("item_id").eq("verdict", 1).in("item_id", ids)
    : { data: [] as { item_id: string }[] };

  const entries = ((daily ?? []) as unknown as (Omit<DailyEntry, "item"> & { item: Item | null })[])
    .filter((d): d is DailyEntry => !!d.item);

  const [y, m, d] = day.split("-").map(Number);
  const label = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("ja-JP", {
    month: "long", day: "numeric", weekday: "short", timeZone: "UTC",
  });

  return (
    <>
      <header className="topbar">
        <div>
          <h1>今日の分</h1>
          <div className="date">{label}</div>
        </div>
        <AccountLink />
      </header>
      <ReadView
        categories={(cats ?? []) as Category[]}
        entries={entries}
        shelfItemIds={(shelf ?? []).map((s) => s.item_id as string)}
        likedItemIds={(fb ?? []).map((f) => f.item_id as string)}
        day={day}
      />
    </>
  );
}
