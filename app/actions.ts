"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { collect } from "@/lib/collect";
import { loadUserContext, pickForCategory, resolveSpotify } from "@/lib/pick";
import { COUNT_OPTIONS, HOUR_OPTIONS, PRESETS } from "@/lib/format";
import { createAdminClient, requireUser } from "@/lib/supabase/server";

const splitList = (s: FormDataEntryValue | null) =>
  [...new Set(String(s ?? "").split(/[,、\n]/).map((x) => x.trim().replace(/^#/, "")).filter(Boolean))].slice(0, 20);

const pickCount = (v: unknown, fallback = 5) => {
  const n = Number(v);
  return (COUNT_OPTIONS as readonly number[]).includes(n) ? n : fallback;
};

/* ───────── 読む ───────── */

export async function markRead(dailyId: string) {
  const { supabase } = await requireUser();
  await supabase.from("daily_items").update({ read_at: new Date().toISOString() }).eq("id", dailyId).is("read_at", null);
}

export async function hideItem(dailyId: string, hidden: boolean) {
  const { supabase } = await requireUser();
  await supabase.from("daily_items").update({ hidden_at: hidden ? new Date().toISOString() : null }).eq("id", dailyId);
  revalidatePath("/");
}

export async function setMute(kind: "site" | "show", value: string, muted: boolean) {
  const { supabase, user } = await requireUser();
  if (muted) {
    await supabase.from("mutes").upsert({ user_id: user.id, kind, value }, { onConflict: "user_id,kind,value", ignoreDuplicates: true });
  } else {
    await supabase.from("mutes").delete().eq("user_id", user.id).eq("kind", kind).eq("value", value);
  }
  revalidatePath("/");
}

/* ───────── 棚 ───────── */

export async function toggleShelf(itemId: string, categoryId: string | null, on: boolean) {
  const { supabase, user } = await requireUser();
  if (on) {
    await supabase.from("shelf").upsert(
      { user_id: user.id, item_id: itemId, category_id: categoryId },
      { onConflict: "user_id,item_id", ignoreDuplicates: true },
    );
  } else {
    await supabase.from("shelf").delete().eq("user_id", user.id).eq("item_id", itemId);
  }
  revalidatePath("/shelf");
}

export async function updateShelf(shelfId: string, patch: { memo?: string; category_id?: string | null }) {
  const { supabase } = await requireUser();
  const clean: Record<string, unknown> = {};
  if (patch.memo !== undefined) clean.memo = patch.memo.slice(0, 2000);
  if (patch.category_id !== undefined) clean.category_id = patch.category_id;
  await supabase.from("shelf").update(clean).eq("id", shelfId);
  revalidatePath("/shelf");
}

/* ───────── カテゴリ ───────── */

export async function saveCategory(formData: FormData) {
  const { supabase, user } = await requireUser();
  const id = String(formData.get("id") ?? "");
  const row = {
    name: String(formData.get("name") ?? "").trim().slice(0, 40) || "無題",
    keywords: splitList(formData.get("keywords")),
    note_hashtags: splitList(formData.get("note_hashtags")),
    exclude_keywords: splitList(formData.get("exclude_keywords")),
  };
  let categoryId = id;
  if (id) {
    // キーワードが変わったら意図の埋め込みを作り直す
    await supabase.from("categories").update({ ...row, intent_embedding: null }).eq("id", id);
  } else {
    const { count } = await supabase.from("categories").select("id", { count: "exact", head: true });
    const { data } = await supabase
      .from("categories")
      .insert({ ...row, user_id: user.id, position: count ?? 0 })
      .select("id")
      .single();
    categoryId = data?.id ?? "";
  }
  // 新しく作ったカテゴリは今日の分をすぐ集める
  if (!id && categoryId) await collect({ userId: user.id });
  revalidatePath("/categories");
  revalidatePath("/");
  redirect("/categories");
}

export async function deleteCategory(id: string) {
  const { supabase } = await requireUser();
  await supabase.from("categories").delete().eq("id", id);
  revalidatePath("/categories");
  revalidatePath("/");
}

export async function moveCategory(id: string, dir: -1 | 1) {
  const { supabase } = await requireUser();
  const { data } = await supabase.from("categories").select("id,position").order("position");
  const list = data ?? [];
  const i = list.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await Promise.all(list.map((c, k) => supabase.from("categories").update({ position: k }).eq("id", c.id)));
  revalidatePath("/categories");
  revalidatePath("/");
}

/* ───────── 配信設定・アカウント ───────── */

export async function setDeliveryHour(hour: number) {
  const { supabase, user } = await requireUser();
  if (!(HOUR_OPTIONS as readonly number[]).includes(hour)) return;
  await supabase.from("profiles").update({ delivery_hour: hour }).eq("user_id", user.id);
  revalidatePath("/account");
  revalidatePath("/");
}

export async function setCategoryCounts(id: string, field: "article_count" | "podcast_count", value: number) {
  const { supabase } = await requireUser();
  await supabase.from("categories").update({ [field]: pickCount(value) }).eq("id", id);
  revalidatePath("/account");
}

export async function signOut() {
  const { supabase } = await requireUser();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function deleteAccount() {
  const { supabase, user } = await requireUser();
  await supabase.auth.signOut();
  await createAdminClient().auth.admin.deleteUser(user.id); // 関連データは cascade で消える
  redirect("/login?deleted=1");
}

/* ───────── オンボーディング ───────── */

export async function finishOnboarding(picks: { key: string; keywords: string[] }[]) {
  const { supabase, user } = await requireUser();
  const rows = picks
    .map((p, i) => {
      const preset = PRESETS.find((x) => x.key === p.key);
      if (!preset) return null;
      const keywords = p.keywords.map((k) => k.trim()).filter(Boolean).slice(0, 20);
      return { user_id: user.id, name: preset.name, keywords, note_hashtags: keywords.slice(0, 3), position: i };
    })
    .filter((r): r is NonNullable<typeof r> => !!r && r.keywords.length > 0);
  if (rows.length) await supabase.from("categories").insert(rows);
  await supabase.from("profiles").update({ onboarded: true }).eq("user_id", user.id);
  const result = await collect({ userId: user.id });
  return { delivered: result.delivered };
}

/* ───────── スワイプ（合う / 合わない） ───────── */

/** verdict: 1=合う, -1=合わない（一覧から消す）, null=取り消し */
export async function setFeedback(dailyId: string, itemId: string, categoryId: string, verdict: 1 | -1 | null) {
  const { supabase, user } = await requireUser();
  if (verdict === null) {
    await supabase.from("feedback").delete().eq("user_id", user.id).eq("item_id", itemId);
  } else {
    await supabase.from("feedback").upsert(
      { user_id: user.id, item_id: itemId, category_id: categoryId, verdict },
      { onConflict: "user_id,item_id" },
    );
  }
  await supabase
    .from("daily_items")
    .update({ hidden_at: verdict === -1 ? new Date().toISOString() : null })
    .eq("id", dailyId);
}

/** 学んだ言葉・出どころを学習から外す / 戻す */
export async function setTuningIgnore(categoryId: string | null, kind: "word" | "source", value: string, ignored: boolean) {
  const { supabase, user } = await requireUser();
  if (ignored) {
    await supabase.from("tuning_ignores").upsert(
      { user_id: user.id, category_id: kind === "source" ? null : categoryId, kind, value },
      { onConflict: "user_id,category_id,kind,value", ignoreDuplicates: true },
    );
  } else {
    let q = supabase.from("tuning_ignores").delete().eq("user_id", user.id).eq("kind", kind).eq("value", value);
    q = kind === "source" || !categoryId ? q.is("category_id", null) : q.eq("category_id", categoryId);
    await q;
  }
  revalidatePath("/categories");
}

/** カテゴリの学習をまっさらにする */
export async function resetTuning(categoryId: string) {
  const { supabase, user } = await requireUser();
  await supabase.from("feedback").delete().eq("user_id", user.id).eq("category_id", categoryId);
  await supabase.from("tuning_ignores").delete().eq("user_id", user.id).eq("category_id", categoryId);
  revalidatePath("/categories");
}

/* ───────── 次の候補（Tinder型：スワイプするたびに補充） ───────── */

const ITEM_COLS = "id,url,kind,source,title,summary,site_name,published_at,duration_sec,spotify_url";

/** カテゴリの次の候補を n 本、指定日の「読む」に足して返す。尽きたら空配列 */
export async function fetchMore(categoryId: string, day: string, n = 1) {
  const { user } = await requireUser();
  const db = createAdminClient();
  const now = new Date();
  const { data: cat } = await db
    .from("categories").select("id,user_id,keywords,note_hashtags,exclude_keywords,article_count,podcast_count")
    .eq("id", categoryId).eq("user_id", user.id).maybeSingle();
  if (!cat) return [];

  const ctx = await loadUserContext(db, user.id, now);
  // 記事・ポッドキャストのうち、このカテゴリで出すものだけから多めに選び、点数の高い順に n 本
  const rule = {
    ...cat,
    article_count: cat.article_count > 0 ? n : 0,
    podcast_count: cat.podcast_count > 0 ? n : 0,
  };
  const picked = await pickForCategory(db, ctx, cat, now, rule); // 記事 n 本 → ポッドキャスト n 本の順で返る
  const arts = picked.filter((c) => c.kind === "article");
  const pods = picked.filter((c) => c.kind === "podcast");
  // 今日すでに出ている比率を見て、足りない方を優先（設定の本数比に近づける）
  const { data: todays } = await db.from("daily_items").select("items!inner(kind)")
    .eq("user_id", user.id).eq("category_id", cat.id).eq("delivered_on", day);
  const podNow = (todays ?? []).filter((t) => (t.items as unknown as { kind: string }).kind === "podcast").length;
  const wantPod = cat.podcast_count / Math.max(1, cat.article_count + cat.podcast_count);
  const preferPod = podNow / Math.max(1, (todays ?? []).length) < wantPod;
  const chosen = (preferPod ? [...pods, ...arts] : [...arts, ...pods]).slice(0, n);
  if (!chosen.length) return [];

  await resolveSpotify(db, chosen.map((c) => c.id));
  const { data: inserted } = await db
    .from("daily_items")
    .upsert(
      chosen.map((c) => ({ user_id: user.id, category_id: cat.id, item_id: c.id, delivered_on: day })),
      { onConflict: "user_id,item_id,delivered_on", ignoreDuplicates: true },
    )
    .select(`id,category_id,read_at,item:items(${ITEM_COLS})`);
  return (inserted ?? []) as unknown as import("@/lib/types").DailyEntry[];
}

/** 棚から外したものを元に戻す（メモとカテゴリも戻す） */
export async function restoreShelf(itemId: string, categoryId: string | null, memo: string, createdAt: string) {
  const { supabase, user } = await requireUser();
  await supabase.from("shelf").upsert(
    { user_id: user.id, item_id: itemId, category_id: categoryId, memo, created_at: createdAt },
    { onConflict: "user_id,item_id" },
  );
  revalidatePath("/shelf");
}
