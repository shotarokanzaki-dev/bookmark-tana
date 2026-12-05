-- ブクマ棚 v2（RSS版）初期スキーマ
-- 共有データ（feeds / items）はサーバーの収集ジョブだけが書く。
-- ユーザーデータ（categories / daily_items / shelf / mutes / profiles）は RLS で本人だけ。

create extension if not exists pg_trgm with schema extensions;

-- ───────── ユーザー設定 ─────────
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  delivery_hour smallint not null default 6 check (delivery_hour between 0 and 23),
  onboarded boolean not null default false,
  created_at timestamptz not null default now()
);

-- 新規ユーザー作成時に profiles を自動作成
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────── カテゴリ ─────────
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  keywords text[] not null default '{}',
  note_hashtags text[] not null default '{}',
  exclude_keywords text[] not null default '{}',
  article_count smallint not null default 5 check (article_count in (0,1,2,3,5,7,10)),
  podcast_count smallint not null default 5 check (podcast_count in (0,1,2,3,5,7,10)),
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index categories_user_idx on public.categories (user_id, position);

-- ───────── 共有：フィードと記事 ─────────
create type public.feed_kind as enum ('hatena', 'note', 'itunes');
create type public.item_kind as enum ('article', 'podcast');

create table public.feeds (
  id uuid primary key default gen_random_uuid(),
  kind public.feed_kind not null,
  query text not null,             -- キーワード or ハッシュタグ
  url text not null unique,
  last_fetched_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  url text not null unique,
  kind public.item_kind not null,
  source public.feed_kind not null,
  title text not null,
  summary text,
  site_name text,                  -- 記事のサイト名 / ポッドキャストの番組名
  published_at timestamptz,
  duration_sec integer,
  created_at timestamptz not null default now()
);
create index items_published_idx on public.items (published_at desc);
create index items_title_trgm on public.items using gin (title extensions.gin_trgm_ops);

create table public.feed_items (
  feed_id uuid not null references public.feeds(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  primary key (feed_id, item_id)
);
create index feed_items_item_idx on public.feed_items (item_id);

create table public.category_feeds (
  category_id uuid not null references public.categories(id) on delete cascade,
  feed_id uuid not null references public.feeds(id) on delete cascade,
  primary key (category_id, feed_id)
);
create index category_feeds_feed_idx on public.category_feeds (feed_id);

-- ───────── 毎朝の配信 ─────────
create table public.daily_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  delivered_on date not null,
  read_at timestamptz,
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, item_id, delivered_on)
);
create index daily_items_user_day_idx on public.daily_items (user_id, delivered_on);
create index daily_items_category_idx on public.daily_items (category_id);
create index daily_items_item_idx on public.daily_items (item_id);

-- ───────── 棚 ─────────
create table public.shelf (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  memo text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, item_id)
);
create index shelf_user_idx on public.shelf (user_id, created_at desc);
create index shelf_item_idx on public.shelf (item_id);
create index shelf_category_idx on public.shelf (category_id);

-- ───────── 興味なし（ミュート） ─────────
create type public.mute_kind as enum ('site', 'show');
create table public.mutes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind public.mute_kind not null,
  value text not null,
  created_at timestamptz not null default now(),
  unique (user_id, kind, value)
);

-- ───────── RLS ─────────
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.feeds enable row level security;
alter table public.items enable row level security;
alter table public.feed_items enable row level security;
alter table public.category_feeds enable row level security;
alter table public.daily_items enable row level security;
alter table public.shelf enable row level security;
alter table public.mutes enable row level security;

create policy "own profile" on public.profiles
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own categories" on public.categories
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own daily items" on public.daily_items
  for select to authenticated using (user_id = (select auth.uid()));
create policy "update own daily items" on public.daily_items
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own shelf" on public.shelf
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own mutes" on public.mutes
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 記事本体はログインユーザーなら読める（公開RSSの内容なので）。書き込みは service role のみ。
create policy "read items" on public.items for select to authenticated using (true);

-- feeds / feed_items / category_feeds はポリシーなし＝クライアントから不可（service role のみ）

-- トリガー関数は API から呼ばせない
revoke execute on function public.handle_new_user() from public, anon, authenticated;
