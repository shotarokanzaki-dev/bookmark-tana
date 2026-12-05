import type { ItemKind } from "./sources/types";
import { isRejectedSource, preferenceScore, type Profile } from "./tuning";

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

/** 日本語の記事か（タイトルか説明に、かな・漢字が入っているか）。海外サイト・英語の番組を外す */
export function isJapanese(c: Pick<Candidate, "title" | "summary">): boolean {
  return /[\u3040-\u30FF\u4E00-\u9FFF]/.test(`${c.title} ${c.summary ?? ""}`);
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

/** 学習用の出どころキー（記事＝ドメイン、note＝書き手、ポッドキャスト＝番組） */
export function candidateSourceKey(c: Candidate, host: (url: string) => string | null): string | null {
  if (c.kind === "podcast" || c.siteName?.startsWith("note · ")) return c.siteName;
  return host(c.url);
}

/**
 * 1カテゴリ分を選ぶ。
 * - 既に配ったもの（seen）、ミュート、除外キーワードを外す
 * - 新しい順に記事 article_count 本 / ポッドキャスト podcast_count 本
 * - 同じサイト・番組が並びすぎないよう1サイト2本まで
 * - tuning（スワイプで学んだ好み）があれば、新しさ＋好みの点数で並べる
 */
export function selectForCategory(
  candidates: Candidate[],
  rule: CategoryRule,
  seen: Set<string>,
  mutes: MuteSet,
  host: (url: string) => string | null,
  now = new Date(),
  maxAgeDays = 7,
  tuning?: Profile,
): Candidate[] {
  const cutoff = now.getTime() - maxAgeDays * 86_400_000;
  const uniq = new Map<string, Candidate>();
  for (const c of candidates) {
    const prev = uniq.get(c.id);
    uniq.set(c.id, prev ? { ...prev, viaHashtag: prev.viaHashtag || c.viaHashtag } : c);
  }

  const ok = [...uniq.values()]
    .filter((c) => !seen.has(c.id))
    .filter(isJapanese)
    .filter((c) => !c.publishedAt || new Date(c.publishedAt).getTime() >= cutoff)
    .filter((c) => matchesKeywords(c, rule.keywords))
    .filter((c) => !hitsExclude(c, rule.exclude_keywords))
    .filter((c) => !isMuted(c, mutes, host))
    .filter((c) => !isRejectedSource(tuning, candidateSourceKey(c, host)));

  const span = maxAgeDays * 86_400_000;
  const score = (c: Candidate) => {
    const age = c.publishedAt ? now.getTime() - new Date(c.publishedAt).getTime() : span;
    const fresh = 1 - Math.min(Math.max(age, 0), span) / span; // 0〜1
    return fresh + preferenceScore(tuning, c.title, candidateSourceKey(c, host));
  };
  const scores = new Map(ok.map((c) => [c.id, score(c)]));
  ok.sort((a, b) => scores.get(b.id)! - scores.get(a.id)! || (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));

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
