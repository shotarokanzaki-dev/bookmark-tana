/**
 * スワイプの「合う / 合わない」から好みを学ぶ（LLMなし）。
 * - 言葉：タイトルを単語に分け、カテゴリごとに「合う」で＋、「合わない」で−
 * - 出どころ：サイト（記事）・書き手（note）・番組（ポッドキャスト）ごとに＋−。こちらは全カテゴリ共通
 * 学んだ内容はカテゴリ画面に出し、利用者が個別に外せる。
 */

export type FeedbackRow = {
  verdict: 1 | -1;
  category_id: string | null;
  title: string;
  sourceKey: string | null;
};

export type Tally = { pos: number; neg: number };
export type Profile = {
  words: Map<string, Tally>;   // このカテゴリの言葉
  sources: Map<string, Tally>; // 全カテゴリ共通の出どころ
};

const seg = new Intl.Segmenter("ja", { granularity: "word" });
const ONLY_KANA_PARTICLE = /^[぀-ゟ]{1,2}$/; // ひらがな1〜2文字（助詞など）
const STOP = new Set(["こと", "ため", "よう", "もの", "これ", "それ", "について", "する", "した", "ある", "いる", "なる", "the", "and", "for", "with", "from", "your", "you", "how", "what", "why", "about"]);

export const normWord = (s: string) => s.normalize("NFKC").toLowerCase().trim();

/** タイトルから学習に使う言葉を取り出す（重複なし） */
export function wordsOf(title: string, exclude: string[] = []): string[] {
  const ex = new Set(exclude.map(normWord));
  const out = new Set<string>();
  for (const s of seg.segment(title.normalize("NFKC"))) {
    if (!s.isWordLike) continue;
    const w = normWord(s.segment);
    if (w.length < 2 || /^\d+$/.test(w) || ONLY_KANA_PARTICLE.test(w) || STOP.has(w) || ex.has(w)) continue;
    out.add(w);
  }
  return [...out];
}

/** 記事の出どころのキー。記事はドメイン、noteは書き手、ポッドキャストは番組名 */
export function sourceKeyOf(it: { kind: string; source: string; url: string; site_name: string | null }): string | null {
  if (it.kind === "podcast" || it.source === "note") return it.site_name;
  try { return new URL(it.url).hostname.replace(/^www\./, ""); } catch { return null; }
}

const add = (m: Map<string, Tally>, k: string, v: 1 | -1) => {
  const t = m.get(k) ?? { pos: 0, neg: 0 };
  if (v > 0) t.pos++; else t.neg++;
  m.set(k, t);
};

export function buildProfile(
  rows: FeedbackRow[],
  categoryId: string,
  categoryKeywords: string[],
  ignores: { kind: "word" | "source"; value: string; category_id: string | null }[] = [],
): Profile {
  const igWords = new Set(ignores.filter((i) => i.kind === "word" && (i.category_id === categoryId || !i.category_id)).map((i) => normWord(i.value)));
  const igSources = new Set(ignores.filter((i) => i.kind === "source").map((i) => i.value));
  const words = new Map<string, Tally>();
  const sources = new Map<string, Tally>();
  for (const r of rows) {
    if (r.sourceKey && !igSources.has(r.sourceKey)) add(sources, r.sourceKey, r.verdict);
    if (r.category_id !== categoryId) continue;
    for (const w of wordsOf(r.title, categoryKeywords)) if (!igWords.has(w)) add(words, w, r.verdict);
  }
  return { words, sources };
}

/** -1〜1。件数が少ないうちは0に寄せる */
export const weight = (t: Tally) => (t.pos - t.neg) / (t.pos + t.neg + 1);

const clip = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** 好みの点数（だいたい -2〜2）。何も学んでいなければ0 */
export function preferenceScore(p: Profile | undefined, title: string, sourceKey: string | null): number {
  if (!p) return 0;
  let w = 0;
  for (const word of wordsOf(title)) {
    const t = p.words.get(word);
    if (t) w += weight(t);
  }
  const s = sourceKey ? p.sources.get(sourceKey) : undefined;
  return 0.8 * clip(w, -1.5, 1.5) + (s ? weight(s) : 0);
}

/** 3回以上「合わない」で一度も「合う」がない出どころは出さない */
export function isRejectedSource(p: Profile | undefined, sourceKey: string | null): boolean {
  if (!p || !sourceKey) return false;
  const t = p.sources.get(sourceKey);
  return !!t && t.neg >= 3 && t.pos === 0;
}

/** カテゴリ画面に出す「学んだこと」 */
export function summarize(p: Profile, n = 8) {
  const rank = (m: Map<string, Tally>, sign: 1 | -1) =>
    [...m.entries()]
      .map(([k, t]) => ({ value: k, w: weight(t), count: t.pos + t.neg }))
      .filter((x) => (sign > 0 ? x.w >= 0.3 : x.w <= -0.3))
      .sort((a, b) => sign * (b.w - a.w) || b.count - a.count)
      .slice(0, n);
  return {
    likedWords: rank(p.words, 1),
    dislikedWords: rank(p.words, -1),
    likedSources: rank(p.sources, 1),
    dislikedSources: rank(p.sources, -1),
  };
}
