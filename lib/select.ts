import type { ItemKind } from "./sources/types";

/** カテゴリに配る候補を選ぶ純粋関数（DBに依存しない） */

export type Candidate = {
  id: string;
  kind: ItemKind;
  title: string;
  summary: string | null;
  siteName: string | null;
  url: string;
  publishedAt: string | null;
  /** どのフィード種別から来たか（note ハッシュタグ由来ならキーワード一致を問わない） */
  viaHashtag: boolean;
};

export type CategoryRule = {
  keywords: string[];
  exclude_keywords: string[];
  article_count: number;
  podcast_count: number;
};

export type MuteSet = { sites: Set<string>; shows: Set<string> };

const norm = (s: string) => s.normalize("NFKC").toLowerCase();

export function matchesKeywords(c: Candidate, keywords: string[]): boolean {
  if (c.viaHashtag) return true;
  // ポッドキャストは番組名にキーワードが入っているだけの回を拾わないよう、タイトルと説明だけで判定
  const hay = norm(c.kind === "podcast" ? `${c.title} ${c.summary ?? ""}` : `${c.title} ${c.summary ?? ""} ${c.siteName ?? ""}`);
  return keywords.some((k) => k.trim() && hay.includes(norm(k.trim())));
}

export function hitsExclude(c: Candidate, excludes: string[]): boolean {
  const hay = norm(`${c.title} ${c.summary ?? ""}`);
  return excludes.some((k) => k.trim() && hay.includes(norm(k.trim())));
}

export function isMuted(c: Candidate, mutes: MuteSet, host: (url: string) => string | null): boolean {
  if (c.kind === "podcast") return !!c.siteName && mutes.shows.has(c.siteName);
  // note は note.com 全体ではなく書き手単位（siteName = "note · 書き手"）でミュートする
  if (c.siteName && mutes.sites.has(c.siteName)) return true;
  const h = host(c.url);
  return !!h && mutes.sites.has(h);
}

/**
 * 1カテゴリ分を選ぶ。
 * - 既に配ったもの（seen）、ミュート、除外キーワードを外す
 * - 新しい順に記事 article_count 本 / ポッドキャスト podcast_count 本
 * - 同じサイト・番組が並びすぎないよう1サイト2本まで
 */
export function selectForCategory(
  candidates: Candidate[],
  rule: CategoryRule,
  seen: Set<string>,
  mutes: MuteSet,
  host: (url: string) => string | null,
  now = new Date(),
  maxAgeDays = 7,
): Candidate[] {
  const cutoff = now.getTime() - maxAgeDays * 86_400_000;
  const uniq = new Map<string, Candidate>();
  for (const c of candidates) {
    const prev = uniq.get(c.id);
    uniq.set(c.id, prev ? { ...prev, viaHashtag: prev.viaHashtag || c.viaHashtag } : c);
  }

  const ok = [...uniq.values()]
    .filter((c) => !seen.has(c.id))
    .filter((c) => !c.publishedAt || new Date(c.publishedAt).getTime() >= cutoff)
    .filter((c) => matchesKeywords(c, rule.keywords))
    .filter((c) => !hitsExclude(c, rule.exclude_keywords))
    .filter((c) => !isMuted(c, mutes, host))
    .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));

  const pick = (kind: ItemKind, n: number) => {
    const out: Candidate[] = [];
    const perSite = new Map<string, number>();
    for (const c of ok) {
      if (out.length >= n) break;
      if (c.kind !== kind) continue;
      const key = (kind === "podcast" ? c.siteName : host(c.url)) ?? c.id;
      const used = perSite.get(key) ?? 0;
      if (used >= 2) continue;
      perSite.set(key, used + 1);
      out.push(c);
    }
    return out;
  };

  return [...pick("article", rule.article_count), ...pick("podcast", rule.podcast_count)];
}
