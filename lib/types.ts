export type Item = {
  id: string;
  url: string;
  kind: "article" | "podcast";
  source: "hatena" | "note" | "itunes";
  title: string;
  summary: string | null;
  site_name: string | null;
  published_at: string | null;
  duration_sec: number | null;
  spotify_url?: string | null;
};

export type Category = {
  id: string;
  name: string;
  keywords: string[];
  note_hashtags: string[];
  exclude_keywords: string[];
  article_count: number;
  podcast_count: number;
  position: number;
};

export type DailyEntry = {
  id: string;
  category_id: string;
  read_at: string | null;
  item: Item;
};

export type ShelfEntry = {
  id: string;
  memo: string;
  category_id: string | null;
  created_at: string;
  item: Item;
};
