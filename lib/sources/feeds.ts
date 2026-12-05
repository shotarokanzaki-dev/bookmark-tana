import { XMLParser } from "fast-xml-parser";
import type { FeedKind, FeedSpec, ParsedItem } from "./types";
import { asArray, cleanText, decodeEntities, hostOf, normalizeUrl, toIso } from "./util";

/* ───────── URL を組み立てる ───────── */

export function hatenaFeedUrl(keyword: string): string {
  // はてブのキーワード検索。sort=recent で新着順、users=3 で最低限の質を担保
  // target=all でタイトル・本文・タグを横断（既定のタグ検索だと取りこぼしが多い）
  return `https://b.hatena.ne.jp/q/${encodeURIComponent(keyword)}?mode=rss&sort=recent&users=3&target=all`;
}

export function noteFeedUrl(hashtag: string): string {
  const tag = hashtag.replace(/^#/, "");
  return `https://note.com/hashtag/${encodeURIComponent(tag)}/rss`;
}

export function itunesSearchUrl(keyword: string): string {
  const p = new URLSearchParams({
    term: keyword,
    media: "podcast",
    entity: "podcastEpisode",
    country: "JP",
    lang: "ja_jp",
    limit: "50",
  });
  return `https://itunes.apple.com/search?${p.toString()}`;
}

export function feedSpecsFor(category: { keywords: string[]; note_hashtags: string[] }): FeedSpec[] {
  const specs: FeedSpec[] = [];
  for (const raw of category.keywords) {
    const kw = raw.trim();
    if (!kw) continue;
    specs.push({ kind: "hatena", query: kw, url: hatenaFeedUrl(kw) });
    specs.push({ kind: "itunes", query: kw, url: itunesSearchUrl(kw) });
  }
  for (const raw of category.note_hashtags) {
    const tag = raw.trim().replace(/^#/, "");
    if (!tag) continue;
    specs.push({ kind: "note", query: tag, url: noteFeedUrl(tag) });
  }
  return specs;
}

/* ───────── パース ───────── */

const xml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  removeNSPrefix: true,
  textNodeName: "#text",
  // はてブは日本語をすべて &#x30AD; 形式で送ってくるため、パーサーの実体展開上限（1000）に
  // すぐ達する。展開は自前の decodeEntities に任せる
  processEntities: false,
  htmlEntities: false,
});

const linkOf = (v: unknown) => decodeEntities(String(v ?? "")).trim();

/** はてブ検索 RSS（RSS 1.0 / RDF） */
export function parseHatena(body: string): ParsedItem[] {
  const doc = xml.parse(body);
  const items = asArray(doc?.RDF?.item ?? doc?.rss?.channel?.item);
  return items.flatMap((it: Record<string, unknown>) => {
    const url = normalizeUrl(linkOf(it.link ?? it["@about"]));
    const title = cleanText(it.title, 200);
    if (!url || !title) return [];
    return [{
      url,
      kind: "article" as const,
      source: "hatena" as const,
      title,
      summary: cleanText(it.description),
      siteName: hostOf(url),
      publishedAt: toIso(linkOf(it.date ?? it.pubDate)),
      durationSec: null,
    }];
  });
}

/** note ハッシュタグ RSS（RSS 2.0） */
export function parseNote(body: string): ParsedItem[] {
  const doc = xml.parse(body);
  const items = asArray(doc?.rss?.channel?.item);
  return items.flatMap((it: Record<string, unknown>) => {
    const url = normalizeUrl(linkOf(it.link));
    const title = cleanText(it.title, 200);
    if (!url || !title) return [];
    const creator = cleanText(it.creatorName ?? it.creator, 60);
    return [{
      url,
      kind: "article" as const,
      source: "note" as const,
      title,
      summary: cleanText(it.description),
      siteName: creator ? `note · ${creator}` : "note",
      publishedAt: toIso(linkOf(it.pubDate)),
      durationSec: null,
    }];
  });
}

type ItunesEpisode = {
  wrapperType?: string;
  kind?: string;
  trackName?: string;
  collectionName?: string;
  trackViewUrl?: string;
  episodeUrl?: string;
  releaseDate?: string;
  trackTimeMillis?: number;
  description?: string;
  shortDescription?: string;
};

/** iTunes Search API（entity=podcastEpisode）の JSON */
export function parseItunes(body: string): ParsedItem[] {
  let json: { results?: ItunesEpisode[] };
  try {
    json = JSON.parse(body);
  } catch {
    return [];
  }
  return asArray(json.results).flatMap((ep) => {
    if (ep.wrapperType !== "podcastEpisode" && ep.kind !== "podcast-episode") return [];
    const url = normalizeUrl(ep.trackViewUrl ?? ep.episodeUrl ?? "");
    const title = cleanText(ep.trackName, 200);
    if (!url || !title) return [];
    return [{
      url,
      kind: "podcast" as const,
      source: "itunes" as const,
      title,
      summary: cleanText(ep.shortDescription || ep.description),
      siteName: cleanText(ep.collectionName, 80),
      publishedAt: toIso(ep.releaseDate),
      durationSec: ep.trackTimeMillis ? Math.round(ep.trackTimeMillis / 1000) : null,
    }];
  });
}

export function parseFeed(kind: FeedKind, body: string): ParsedItem[] {
  switch (kind) {
    case "hatena": return parseHatena(body);
    case "note": return parseNote(body);
    case "itunes": return parseItunes(body);
  }
}

/* ───────── 取得 ───────── */

export async function fetchFeed(spec: FeedSpec, timeoutMs = 10_000): Promise<ParsedItem[]> {
  const res = await fetch(spec.url, {
    headers: { "User-Agent": "bookmark-tana/0.1 (+https://github.com/)", Accept: "*/*" },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseFeed(spec.kind, await res.text());
}
