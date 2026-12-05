/**
 * Spotify Web API でエピソードの正確なURLを探す。
 * SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET が無ければ何もしない（検索リンクで代用）。
 * 開発者モードは search の limit 上限が10。
 */

export type SpotifyEpisode = {
  name: string;
  release_date?: string;
  external_urls?: { spotify?: string };
};

const norm = (s: string) =>
  s.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");

/** 候補の中から、タイトルが一致し公開日が近いものを選ぶ */
export function pickEpisode(
  title: string,
  publishedAt: string | null,
  candidates: SpotifyEpisode[],
): string | null {
  const want = norm(title);
  if (!want) return null;
  const near = (ep: SpotifyEpisode) => {
    if (!publishedAt || !ep.release_date) return true;
    const diff = Math.abs(new Date(ep.release_date).getTime() - new Date(publishedAt).getTime());
    return diff <= 4 * 86_400_000;
  };
  const scored = candidates
    .filter((ep) => ep?.name && ep.external_urls?.spotify)
    .map((ep) => {
      const got = norm(ep.name);
      const score = got === want ? 2 : got.length >= 6 && (got.includes(want) || want.includes(got)) ? 1 : 0;
      return { ep, score };
    })
    .filter((x) => x.score > 0 && near(x.ep))
    .sort((a, b) => b.score - a.score);
  return scored[0]?.ep.external_urls?.spotify ?? null;
}

let cached: { token: string; until: number } | null = null;

async function token(): Promise<string | null> {
  const id = process.env.SPOTIFY_CLIENT_ID;
  const secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (cached && cached.until > Date.now() + 60_000) return cached.token;
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    cache: "no-store",
  });
  if (!res.ok) return null;
  const j = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, until: Date.now() + j.expires_in * 1000 };
  return j.access_token;
}

export function spotifyEnabled() {
  return !!(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET);
}

/** 見つかれば https://open.spotify.com/episode/... を返す */
export async function findEpisodeUrl(
  title: string,
  show: string | null,
  publishedAt: string | null,
): Promise<string | null> {
  const t = await token();
  if (!t) return null;
  const search = async (q: string) => {
    const p = new URLSearchParams({ q: q.slice(0, 200), type: "episode", market: "JP", limit: "10" });
    const res = await fetch(`https://api.spotify.com/v1/search?${p}`, {
      headers: { Authorization: `Bearer ${t}` },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`spotify ${res.status}`);
    const j = (await res.json()) as { episodes?: { items?: (SpotifyEpisode | null)[] } };
    return (j.episodes?.items ?? []).filter(Boolean) as SpotifyEpisode[];
  };
  // まず「番組名＋タイトル」、だめなら「タイトルだけ」
  for (const q of [show ? `${show} ${title}` : null, title].filter(Boolean) as string[]) {
    const hit = pickEpisode(title, publishedAt, await search(q));
    if (hit) return hit;
  }
  return null;
}
