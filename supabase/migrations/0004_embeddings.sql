-- 意味の近さで選ぶための埋め込み（Cloudflare Workers AI / plamo-embedding-1b）
create extension if not exists vector with schema extensions;

alter table public.items add column embedding extensions.halfvec;
alter table public.categories add column intent_embedding extensions.halfvec;

-- 埋め込みをまとめて書き込む（収集ジョブ＝service role 専用）
create function public.set_item_embeddings(p jsonb) returns void
language sql security invoker set search_path = '' as $$
  update public.items i
     set embedding = (r.v)::extensions.halfvec
    from jsonb_to_recordset(p) as r(id uuid, v text)
   where i.id = r.id;
$$;

-- 候補ごとに「カテゴリの意図」「合う記事の平均」「合わない記事の平均」との近さ（-1〜1）を返す
create function public.score_candidates(p_user uuid, p_category uuid, p_items uuid[])
returns table (item_id uuid, intent_sim float8, like_sim float8, dislike_sim float8)
language sql stable security invoker set search_path = '' as $$
  with pos as (
    select extensions.avg(i.embedding) as v from public.feedback f join public.items i on i.id = f.item_id
     where f.user_id = p_user and f.category_id = p_category and f.verdict = 1 and i.embedding is not null
  ), neg as (
    select extensions.avg(i.embedding) as v from public.feedback f join public.items i on i.id = f.item_id
     where f.user_id = p_user and f.category_id = p_category and f.verdict = -1 and i.embedding is not null
  ), cat as (
    select intent_embedding as v from public.categories where id = p_category
  )
  select i.id,
         case when (select v from cat) is null then null else 1 - (i.embedding operator(extensions.<=>) (select v from cat)) end,
         case when (select v from pos) is null then null else 1 - (i.embedding operator(extensions.<=>) (select v from pos)) end,
         case when (select v from neg) is null then null else 1 - (i.embedding operator(extensions.<=>) (select v from neg)) end
    from public.items i
   where i.id = any(p_items) and i.embedding is not null;
$$;

revoke execute on function public.set_item_embeddings(jsonb) from public, anon, authenticated;
revoke execute on function public.score_candidates(uuid, uuid, uuid[]) from public, anon, authenticated;
