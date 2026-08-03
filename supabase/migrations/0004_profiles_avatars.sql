-- Profiles (one row per user) + avatars storage bucket.
-- An avatar is two things: a FILE in the `avatars` bucket and a URL POINTER
-- stored on the profile row. Read: public. Write: owner only
-- (table gated by id, storage gated by the top folder = user id).

-- 1. profiles ---------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  avatar_url text,
  display_name text,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- public read; owner-only writes (auth.uid() must equal the row's id)
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated using (true);
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert to authenticated with check (auth.uid() = id);
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- 2. guarantee a profile row exists for every user --------------------------
-- New users: trigger on signup. Existing users: one-time backfill below.
-- security definer so the insert runs with the function owner's rights
-- (the auth.users trigger fires before the new user has a session of its own).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  insert into public.profiles (id)
  values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$fn$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- backfill rows for users who already signed up before this migration
insert into public.profiles (id)
  select id from auth.users
  on conflict (id) do nothing;

-- 3. avatars storage bucket -------------------------------------------------
-- public = true  => object URLs from getPublicUrl() are world-readable.
-- size / mime limits are enforced server-side by Storage on every upload.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars', 'avatars', true,
  2097152,                                    -- 2 MB
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

-- 4. storage policies -------------------------------------------------------
-- storage.objects has no user_id column, so ownership is enforced by the
-- path convention: files live at  <user_id>/<filename>  and the policy
-- checks that the first folder segment equals the caller's uid.
-- RLS is already enabled on storage.objects by Supabase.
drop policy if exists avatars_read on storage.objects;
create policy avatars_read on storage.objects
  for select using (bucket_id = 'avatars');

drop policy if exists avatars_insert on storage.objects;
create policy avatars_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists avatars_update on storage.objects;
create policy avatars_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists avatars_delete on storage.objects;
create policy avatars_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
