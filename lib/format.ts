/** Spotify の検索URL（API不要）。番組名＋エピソード名で検索させる */
export function spotifySearchUrl(show: string | null, episode: string): string {
  // 長すぎると何もヒットしないので、エピソード名だけで検索する
  const q = (episode || show || "").slice(0, 80);
  return `https://open.spotify.com/search/${encodeURIComponent(q)}/episodes`;
}

/** 日本時間の「今日」（YYYY-MM-DD） */
export function jstDate(d = new Date()): string {
  return new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

export function jstHour(d = new Date()): number {
  return new Date(d.getTime() + 9 * 3600_000).getUTCHours();
}

/**
 * いま「読む」に出す日付。配信時刻前なら前日分を出す。
 * 収集は毎朝 4:00 JST 前後に全員分まとめて行い、表示を配信時刻で切り替える。
 */
export function visibleDeliveryDate(deliveryHour: number, now = new Date()): string {
  const today = jstDate(now);
  if (jstHour(now) >= deliveryHour) return today;
  return jstDate(new Date(now.getTime() - 86_400_000));
}

export function formatDuration(sec: number | null): string | null {
  if (!sec) return null;
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ""}` : `${m}分`;
}

export const SOURCE_LABEL = {
  hatena: "はてブ",
  note: "note",
  itunes: "ポッドキャスト",
} as const;

export const COUNT_OPTIONS = [0, 1, 2, 3, 5, 7, 10] as const;
export const HOUR_OPTIONS = [5, 6, 7, 8] as const;

export const PRESETS: { key: string; name: string; keywords: string[] }[] = [
  { key: "su", name: "スタートアップ", keywords: ["資金調達", "PMF", "シード", "採用"] },
  { key: "pd", name: "プロダクト", keywords: ["プロダクト", "UX", "ユーザーインタビュー"] },
  { key: "mg", name: "経営", keywords: ["取締役会", "組織", "経営"] },
  { key: "hr", name: "採用", keywords: ["採用", "面接", "オンボーディング"] },
  { key: "mk", name: "マーケティング", keywords: ["マーケティング", "SEO", "ブランディング"] },
  { key: "dev", name: "個人開発", keywords: ["個人開発", "Next.js", "Supabase"] },
  { key: "ai", name: "AI", keywords: ["生成AI", "LLM"] },
  { key: "kid", name: "子育て", keywords: ["子育て", "保育園", "知育"] },
];
