-- Spotify のエピソードページURL（見つからなければ null のまま、検索リンクで代用）
alter table public.items add column spotify_url text, add column spotify_checked_at timestamptz;
