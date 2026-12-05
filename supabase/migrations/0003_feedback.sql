-- スワイプの「合う / 合わない」と、学習から外した言葉・サイト
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  category_id uuid references public.categories(id) on delete cascade,
  verdict smallint not null check (verdict in (-1, 1)),
  created_at timestamptz not null default now(),
  unique (user_id, item_id)
);
create index feedback_user_idx on public.feedback (user_id, category_id);
create index feedback_item_idx on public.feedback (item_id);
create index feedback_category_idx on public.feedback (category_id);

create table public.tuning_ignores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid references public.categories(id) on delete cascade,
  kind text not null check (kind in ('word', 'source')),
  value text not null,
  created_at timestamptz not null default now(),
  constraint tuning_ignores_unique unique nulls not distinct (user_id, category_id, kind, value)
);
create index tuning_ignores_category_idx on public.tuning_ignores (category_id);

alter table public.feedback enable row level security;
alter table public.tuning_ignores enable row level security;
create policy "own feedback" on public.feedback for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own tuning ignores" on public.tuning_ignores for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
