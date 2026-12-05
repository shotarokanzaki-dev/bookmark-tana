import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { embeddingEnabled } from "./embed";
import { selectForCategory, type Candidate, type CategoryRule, type MuteSet, type Semantic } from "./select";
import { hostOf } from "./sources/util";
import { findEpisodeUrl, spotifyEnabled } from "./spotify";
import { buildProfile, sourceKeyOf, type FeedbackRow } from "./tuning";

/** ユーザーごとの選定材料（ミュート・既に配った記事・スワイプ履歴） */
export type UserContext = {
  userId: string;
  mutes: MuteSet;
  seen: Set<string>;
  seenRows: { item_id: string; category_id: string; delivered_on: string }[];
  feedback: FeedbackRow[];
  ignores: { kind: "word" | "source"; value: string; category_id: string | null }[];
};

export async function loadUserContext(db: SupabaseClient, userId: string, now: Date): Promise<UserContext> {
  const seenFrom = new Date(now.getTime() - 90 * 86_400_000).toISOString().slice(0, 10);
  const [{ data: muteRows }, { data: seenRows }, { data: fbRows }, { data: igRows }] = await Promise.all([
    db.from("mutes").select("kind,value").eq("user_id", userId),
    db.from("daily_items").select("item_id,category_id,delivered_on").eq("user_id", userId).gte("delivered_on", seenFrom),
    db.from("feedback").select("verdict,category_id,items!inner(title,kind,source,url,site_name)").eq("user_id", userId)
      .order("created_at", { ascending: false }).limit(2000),
    db.from("tuning_ignores").select("kind,value,category_id").eq("user_id", userId),
  ]);
  const mutes: MuteSet = { sites: new Set(), shows: new Set() };
  for (const m of muteRows ?? []) (m.kind === "site" ? mutes.sites : mutes.shows).add(m.value);
  const feedback: FeedbackRow[] = (fbRows ?? []).map((r) => {
    const it = r.items as unknown as { title: string; kind: string; source: string; url: string; site_name: string | null };
    return { verdict: r.verdict as 1 | -1, category_id: r.category_id as string | null, title: it.title, sourceKey: sourceKeyOf(it) };
  });
  const rows = (seenRows ?? []) as UserContext["seenRows"];
  return {
    userId,
    mutes,
    seen: new Set(rows.map((r) => r.item_id)),
    seenRows: rows,
    feedback,
    ignores: (igRows ?? []) as UserContext["ignores"],
  };
}

type Cat = CategoryRule & { id: string; keywords: string[]; note_hashtags: string[] };

/** 1カテゴリ分の候補を集めて、好みも含めて選ぶ */
export async function pickForCategory(
  db: SupabaseClient,
  ctx: UserContext,
  cat: Cat,
  now: Date,
  rule: CategoryRule = cat,
): Promise<Candidate[]> {
  const { data: cf } = await db.from("category_feeds").select("feed_id, feeds!inner(kind)").eq("category_id", cat.id);
  const feedIds = (cf ?? []).map((r) => r.feed_id as string);
  if (!feedIds.length) return [];
  const noteFeeds = new Set((cf ?? []).filter((r) => (r.feeds as unknown as { kind: string }).kind === "note").map((r) => r.feed_id as string));

  const cutoff = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const { data: rows } = await db
    .from("feed_items")
    .select("feed_id, items!inner(id,kind,title,summary,site_name,url,published_at)")
    .in("feed_id", feedIds)
    .gte("items.published_at", cutoff)
    .limit(1000);

  const candidates: Candidate[] = (rows ?? []).map((r) => {
    const it = r.items as unknown as {
      id: string; kind: "article" | "podcast"; title: string; summary: string | null;
      site_name: string | null; url: string; published_at: string | null;
    };
    return {
      id: it.id, kind: it.kind, title: it.title, summary: it.summary, siteName: it.site_name,
      url: it.url, publishedAt: it.published_at, viaHashtag: noteFeeds.has(r.feed_id as string),
    };
  });
  if (!candidates.length) return [];

  const tuning = ctx.feedback.length
    ? buildProfile(ctx.feedback, cat.id, [...cat.keywords, ...cat.note_hashtags], ctx.ignores)
    : undefined;

  let semantic: Semantic | undefined;
  if (embeddingEnabled()) {
    const { data: sims } = await db.rpc("score_candidates", {
      p_user: ctx.userId, p_category: cat.id, p_items: [...new Set(candidates.map((c) => c.id))],
    });
    if (sims?.length) {
      semantic = new Map((sims as { item_id: string; intent_sim: number | null; like_sim: number | null; dislike_sim: number | null }[])
        .map((r) => [r.item_id, { intent: r.intent_sim, like: r.like_sim, dislike: r.dislike_sim }]));
    }
  }
  return selectForCategory(candidates, { ...cat, ...rule }, ctx.seen, ctx.mutes, hostOf, now, 7, tuning, semantic);
}

/** 新しく配るポッドキャストの Spotify URL を、まだ調べていなければ調べる */
export async function resolveSpotify(db: SupabaseClient, itemIds: string[]): Promise<number> {
  if (!spotifyEnabled() || !itemIds.length) return 0;
  const { data } = await db.from("items")
    .select("id,title,site_name,published_at")
    .in("id", itemIds).eq("kind", "podcast").is("spotify_checked_at", null);
  let found = 0;
  for (const it of data ?? []) {
    try {
      const url = await findEpisodeUrl(it.title as string, it.site_name as string | null, it.published_at as string | null);
      await db.from("items").update({ spotify_url: url, spotify_checked_at: new Date().toISOString() }).eq("id", it.id);
      if (url) found++;
    } catch {
      // 次回に回す
    }
  }
  return found;
}
