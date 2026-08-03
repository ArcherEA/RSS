-- Media enclosures (podcast audio, video attachments) per article.
alter table public.articles
  add column if not exists enclosure_url text,
  add column if not exists enclosure_type text;
