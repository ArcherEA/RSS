-- RSS reader schema: feeds are global/deduped, subscriptions & read state are per user.

create table if not exists public.feeds (
  id uuid primary key default gen_random_uuid(),
  url text not null unique,
  title text,
  site_url text,
  description text,
  last_fetched_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  user_id uuid not null references auth.users (id) on delete cascade,
  feed_id uuid not null references public.feeds (id) on delete cascade,
  custom_title text,
  folder text,
  created_at timestamptz not null default now(),
  primary key (user_id, feed_id)
);

create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  feed_id uuid not null references public.feeds (id) on delete cascade,
  guid text not null,
  title text,
  url text,
  author text,
  content_html text,
  summary text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (feed_id, guid)
);

create table if not exists public.article_states (
  user_id uuid not null references auth.users (id) on delete cascade,
  article_id uuid not null references public.articles (id) on delete cascade,
  is_read boolean not null default false,
  is_starred boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, article_id)
);

create index if not exists articles_feed_published_idx
  on public.articles (feed_id, published_at desc);
create index if not exists subscriptions_feed_idx
  on public.subscriptions (feed_id);

alter table public.feeds enable row level security;
alter table public.subscriptions enable row level security;
alter table public.articles enable row level security;
alter table public.article_states enable row level security;

-- feeds: any signed-in user can see and register feed URLs; only the
-- service role (Edge Function) updates fetch metadata.
drop policy if exists feeds_select on public.feeds;
create policy feeds_select on public.feeds
  for select to authenticated using (true);
drop policy if exists feeds_insert on public.feeds;
create policy feeds_insert on public.feeds
  for insert to authenticated with check (true);

-- subscriptions: owner-only.
drop policy if exists subscriptions_select on public.subscriptions;
create policy subscriptions_select on public.subscriptions
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists subscriptions_insert on public.subscriptions;
create policy subscriptions_insert on public.subscriptions
  for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists subscriptions_update on public.subscriptions;
create policy subscriptions_update on public.subscriptions
  for update to authenticated using (auth.uid() = user_id);
drop policy if exists subscriptions_delete on public.subscriptions;
create policy subscriptions_delete on public.subscriptions
  for delete to authenticated using (auth.uid() = user_id);

-- articles: readable by any signed-in user; written only by service role.
drop policy if exists articles_select on public.articles;
create policy articles_select on public.articles
  for select to authenticated using (true);

-- article_states: owner-only.
drop policy if exists article_states_select on public.article_states;
create policy article_states_select on public.article_states
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists article_states_insert on public.article_states;
create policy article_states_insert on public.article_states
  for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists article_states_update on public.article_states;
create policy article_states_update on public.article_states
  for update to authenticated using (auth.uid() = user_id);
drop policy if exists article_states_delete on public.article_states;
create policy article_states_delete on public.article_states
  for delete to authenticated using (auth.uid() = user_id);

-- Unread count per subscribed feed for the calling user.
create or replace function public.get_unread_counts()
returns table (feed_id uuid, unread_count bigint)
language sql
security invoker
set search_path = public
as $fn$
  select s.feed_id, count(a.id) as unread_count
  from subscriptions s
  join articles a on a.feed_id = s.feed_id
  left join article_states st
    on st.article_id = a.id and st.user_id = auth.uid()
  where s.user_id = auth.uid()
    and coalesce(st.is_read, false) = false
  group by s.feed_id
$fn$;
