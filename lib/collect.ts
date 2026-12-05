import "server-only";
import { createAdminClient } from "./supabase/server";
import { feedSpecsFor, fetchFeed } from "./sources/feeds";
import type { FeedKind, ParsedItem } from "./sources/types";
import { hostOf } from "./sources/util";
import { selectForCategory, type Candidate, type MuteSet } from "./select";
import { jstDate } from "./format";
import { findEpisodeUrl, spotifyEnabled } from "./spotify";
import { buildProfile, sourceKeyOf, type FeedbackRow } from "./tuning";
import { embedAll, embeddingEnabled, textForEmbedding, toVectorLiteral } from "./embed";
import type { Semantic } from "./select";

type Category = {
  id: string;
  user_id: string;
  keywords: string[];
  note_hashtags: string[];
  exclude_keywords: string[];
  article_count: number;
  podcast_count: number;
};

type FeedRow = { id: string; kind: FeedKind; url: string; query: string; last_fetched_at: string | null };

export type CollectResult = {
  categories: number;
  feedsFetched: number;
  feedErrors: number;
  itemsUpserted: number;
  delivered: number;
  spotifyResolved: number;
  embedded: number;
  embedErrors: string[];
};

const FRESH_MS = 60 * 60 * 1000; // 1時間以内に取ったフィードは取り直さない
const CONCURRENCY = 8;

async function pool<T>(list: T[], n: number, fn: (t: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, list.length) }, async () => {
      while (i < list.length) await fn(list[i++]);
    }),
  );
}

/**
 * 収集して配る。
 * - userId なし：毎朝のジョブ（全ユーザー）
 * - userId あり：オンボーディング直後やカテゴリ追加直後の「今すぐ集める」
 */
export async function collect(opts: { userId?: string; now?: Date } = {}): Promise<CollectResult> {
  const db = createAdminClient();
  const now = opts.now ?? new Date();
  const today = jstDate(now);
  const result: CollectResult = { categories: 0, feedsFetched: 0, feedErrors: 0, itemsUpserted: 0, delivered: 0, spotifyResolved: 0, embedded: 0, embedErrors: [] };

  // 1. カテゴリを読む
  let q = db.from("categories").select("id,user_id,keywords,note_hashtags,exclude_keywords,article_count,podcast_count");
  if (opts.userId) q = q.eq("user_id", opts.userId);
  const { data: cats, error: catErr } = await q;
  if (catErr) throw catErr;
  const categories = (cats ?? []) as Category[];
  result.categories = categories.length;
  if (!categories.length) return result;

  // 2. カテゴリ → フィード（URLで共有）
  const specsByCat = new Map(categories.map((c) => [c.id, feedSpecsFor(c)]));
  const allSpecs = new Map([...specsByCat.values()].flat().map((s) => [s.url, s]));
  if (allSpecs.size) {
    const { error } = await db
      .from("feeds")
      .upsert([...allSpecs.values()], { onConflict: "url", ignoreDuplicates: true });
    if (error) throw error;
  }
  const { data: feedRows, error: feedErr } = await db
    .from("feeds")
    .select("id,kind,url,query,last_fetched_at")
    .in("url", [...allSpecs.keys()]);
  if (feedErr) throw feedErr;
  const feedByUrl = new Map((feedRows as FeedRow[]).map((f) => [f.url, f]));

  const feedIdsByCat = new Map<string, string[]>();
  for (const c of categories) {
    const ids = specsByCat.get(c.id)!.map((s) => feedByUrl.get(s.url)?.id).filter(Boolean) as string[];
    feedIdsByCat.set(c.id, ids);
    await db.from("category_feeds").delete().eq("category_id", c.id);
    if (ids.length) {
      await db.from("category_feeds").insert(ids.map((feed_id) => ({ category_id: c.id, feed_id })));
    }
  }

  // 3. フィードを取る（全ユーザーで1回ずつ）
  const toFetch = [...feedByUrl.values()].filter(
    (f) => !f.last_fetched_at || now.getTime() - new Date(f.last_fetched_at).getTime() > FRESH_MS,
  );
  await pool(toFetch, CONCURRENCY, async (feed) => {
    let parsed: ParsedItem[] = [];
    let errMsg: string | null = null;
    try {
      parsed = await fetchFeed({ kind: feed.kind, url: feed.url, query: feed.query });
      result.feedsFetched++;
    } catch (e) {
      errMsg = e instanceof Error ? e.message : String(e);
      result.feedErrors++;
    }
    if (parsed.length) {
      const rows = parsed.map((p) => ({
        url: p.url,
        kind: p.kind,
        source: p.source,
        title: p.title,
        summary: p.summary,
        site_name: p.siteName,
        published_at: p.publishedAt,
        duration_sec: p.durationSec,
      }));
      const { data: up, error } = await db.from("items").upsert(rows, { onConflict: "url" }).select("id");
      if (!error && up) {
        result.itemsUpserted += up.length;
        await db
          .from("feed_items")
          .upsert(up.map((r) => ({ feed_id: feed.id, item_id: r.id })), { ignoreDuplicates: true });
      }
    }
    await db
      .from("feeds")
      .update({ last_fetched_at: now.toISOString(), last_error: errMsg })
      .eq("id", feed.id);
  });

  // 3.5 埋め込み（新しい記事と、意図が未計算のカテゴリ）
  const useEmbedding = embeddingEnabled();
  if (useEmbedding) {
    const { data: needCats } = await db
      .from("categories").select("id,name,keywords,note_hashtags")
      .in("id", categories.map((c) => c.id)).is("intent_embedding", null);
    if (needCats?.length) {
      const vecs = await embedAll(needCats.map((c) =>
        `${c.name}：${[...(c.keywords as string[]), ...(c.note_hashtags as string[])].join("、")}`), 2, result.embedErrors);
      await Promise.all(needCats.map((c, i) => vecs[i]
        ? db.from("categories").update({ intent_embedding: toVectorLiteral(vecs[i]!) }).eq("id", c.id)
        : null));
    }
    const since = new Date(now.getTime() - 8 * 86_400_000).toISOString();
    // 1回あたり最大 1000 件ずつ、時間の許す限り（関数の上限 300 秒に余裕を残す）
    const started = Date.now();
    while (Date.now() - started < 150_000) {
      const { data: needItems } = await db
        .from("items").select("id,title,summary")
        .is("embedding", null).gte("created_at", since)
        .order("created_at", { ascending: false }).limit(500);
      if (!needItems?.length) break;
      const vecs = await embedAll(needItems.map((it) => textForEmbedding(it.title as string, it.summary as string | null)), 2, result.embedErrors);
      const rows = needItems.flatMap((it, i) => (vecs[i] ? [{ id: it.id, v: toVectorLiteral(vecs[i]!) }] : []));
      for (let i = 0; i < rows.length; i += 50) {
        const { error } = await db.rpc("set_item_embeddings", { p: rows.slice(i, i + 50) });
        if (error) { if (result.embedErrors.length < 5) result.embedErrors.push(`db: ${error.message}`); }
        else result.embedded += rows.slice(i, i + 50).length;
      }
      if (rows.length < needItems.length / 2) break; // 埋め込みが失敗続きなら打ち切る
    }
  }

  // 4. ユーザーごとに配る
  const cutoff = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const seenFrom = new Date(now.getTime() - 90 * 86_400_000).toISOString().slice(0, 10);
  const byUser = new Map<string, Category[]>();
  for (const c of categories) byUser.set(c.user_id, [...(byUser.get(c.user_id) ?? []), c]);

  for (const [userId, userCats] of byUser) {
    const [{ data: muteRows }, { data: seenRows }, { data: fbRows }, { data: igRows }] = await Promise.all([
      db.from("mutes").select("kind,value").eq("user_id", userId),
      db.from("daily_items").select("item_id,category_id,delivered_on").eq("user_id", userId).gte("delivered_on", seenFrom),
      db.from("feedback").select("verdict,category_id,items!inner(title,kind,source,url,site_name)").eq("user_id", userId)
        .order("created_at", { ascending: false }).limit(2000),
      db.from("tuning_ignores").select("kind,value,category_id").eq("user_id", userId),
    ]);
    const feedback: FeedbackRow[] = (fbRows ?? []).map((r) => {
      const it = r.items as unknown as { title: string; kind: string; source: string; url: string; site_name: string | null };
      return { verdict: r.verdict as 1 | -1, category_id: r.category_id as string | null, title: it.title, sourceKey: sourceKeyOf(it) };
    });
    const ignores = (igRows ?? []) as { kind: "word" | "source"; value: string; category_id: string | null }[];
    const mutes: MuteSet = { sites: new Set(), shows: new Set() };
    for (const m of muteRows ?? []) (m.kind === "site" ? mutes.sites : mutes.shows).add(m.value);
    const seen = new Set((seenRows ?? []).map((r) => r.item_id as string));
    const doneToday = new Set(
      (seenRows ?? []).filter((r) => r.delivered_on === today).map((r) => r.category_id as string),
    );

    for (const cat of userCats) {
      if (doneToday.has(cat.id)) continue; // 同じ日に二度配らない
      const feedIds = feedIdsByCat.get(cat.id) ?? [];
      if (!feedIds.length) continue;
      const { data: rows } = await db
        .from("feed_items")
        .select("feed_id, items!inner(id,kind,title,summary,site_name,url,published_at)")
        .in("feed_id", feedIds)
        .gte("items.published_at", cutoff)
        .limit(1000);

      const noteFeeds = new Set(
        [...feedByUrl.values()].filter((f) => f.kind === "note" && feedIds.includes(f.id)).map((f) => f.id),
      );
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

      const keywords = [...cat.keywords, ...cat.note_hashtags];
      const tuning = feedback.length ? buildProfile(feedback, cat.id, keywords, ignores) : undefined;
      let semantic: Semantic | undefined;
      if (useEmbedding && candidates.length) {
        const { data: sims } = await db.rpc("score_candidates", {
          p_user: userId, p_category: cat.id, p_items: [...new Set(candidates.map((c) => c.id))],
        });
        if (sims?.length) {
          semantic = new Map((sims as { item_id: string; intent_sim: number | null; like_sim: number | null; dislike_sim: number | null }[])
            .map((r) => [r.item_id, { intent: r.intent_sim, like: r.like_sim, dislike: r.dislike_sim }]));
        }
      }
      const picked = selectForCategory(candidates, cat, seen, mutes, hostOf, now, 7, tuning, semantic);
      if (!picked.length) continue;
      const { error } = await db.from("daily_items").upsert(
        picked.map((p) => ({ user_id: userId, category_id: cat.id, item_id: p.id, delivered_on: today })),
        { onConflict: "user_id,item_id,delivered_on", ignoreDuplicates: true },
      );
      if (!error) {
        result.delivered += picked.length;
        picked.forEach((p) => seen.add(p.id)); // 別カテゴリで同じ記事を重ねない
      }
    }
  }

  // 5. 配ったポッドキャストの Spotify エピソードURLを探す（未確認のものだけ）
  if (spotifyEnabled()) {
    let q2 = db
      .from("daily_items")
      .select("items!inner(id,title,site_name,published_at,kind,spotify_checked_at)")
      .eq("delivered_on", today)
      .eq("items.kind", "podcast")
      .is("items.spotify_checked_at", null)
      .limit(300);
    if (opts.userId) q2 = q2.eq("user_id", opts.userId);
    const { data: pods } = await q2;
    const uniq = new Map<string, { id: string; title: string; site_name: string | null; published_at: string | null }>();
    for (const r of pods ?? []) {
      const it = r.items as unknown as { id: string; title: string; site_name: string | null; published_at: string | null };
      uniq.set(it.id, it);
    }
    await pool([...uniq.values()], 3, async (it) => {
      try {
        const url = await findEpisodeUrl(it.title, it.site_name, it.published_at);
        await db.from("items").update({ spotify_url: url, spotify_checked_at: new Date().toISOString() }).eq("id", it.id);
        if (url) result.spotifyResolved++;
      } catch {
        // 一時的な失敗は次回に回す（checked_at を付けない）
      }
    });
  }

  // 6. 古い配信を掃除（未読は翌日消える仕様。履歴は重複防止のため90日だけ残す）
  if (!opts.userId) {
    await db.from("daily_items").delete().lt("delivered_on", seenFrom);
    // 古い記事の埋め込みは消す（評価に使った記事のぶんは残す）
    const old = new Date(now.getTime() - 30 * 86_400_000).toISOString();
    const { data: keep } = await db.from("feedback").select("item_id");
    const keepIds = (keep ?? []).map((k) => k.item_id as string);
    let q3 = db.from("items").update({ embedding: null }).lt("created_at", old).not("embedding", "is", null);
    if (keepIds.length) q3 = q3.not("id", "in", `(${keepIds.join(",")})`);
    await q3;
  }

  return result;
}
