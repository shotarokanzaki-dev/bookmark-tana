export type FeedKind = "hatena" | "note" | "itunes";
export type ItemKind = "article" | "podcast";

/** 取得元から得た1件。DBの items に対応する */
export type ParsedItem = {
  url: string;
  kind: ItemKind;
  source: FeedKind;
  title: string;
  summary: string | null;
  siteName: string | null; // 記事はサイト名、ポッドキャストは番組名
  publishedAt: string | null; // ISO
  durationSec: number | null;
};

export type FeedSpec = { kind: FeedKind; query: string; url: string };
