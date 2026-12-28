alter table public.members
  add column if not exists display_name text,
  add column if not exists avatar_path text;

update public.members set display_name = name where display_name is null;

alter table public.members
  drop constraint if exists members_display_name_length;
alter table public.members
  add constraint members_display_name_length
  check (display_name is null or char_length(btrim(display_name)) between 1 and 32);

grant update (display_name, avatar_path) on public.members to authenticated;
create policy "Members can update their own profile"
  on public.members for update to authenticated
  using (auth_user_id = (select auth.uid()))
  with check (auth_user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('member-media', 'member-media', false, 5242880, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public=false, file_size_limit=5242880, allowed_mime_types=array['image/jpeg','image/png','image/webp','image/gif'];

create table if not exists public.member_stories (
  id uuid primary key default gen_random_uuid(),
  member_id text not null references public.members(id) on delete cascade,
  caption text not null default '',
  created_at timestamptz not null default now()
);
create table if not exists public.member_story_photos (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.member_stories(id) on delete cascade,
  storage_path text not null unique,
  sort_order integer not null default 0
);
alter table public.member_stories enable row level security;
alter table public.member_story_photos enable row level security;

create policy "Members can view active stories"
  on public.member_stories for select to authenticated
  using (private.current_member_id() is not null and created_at > now() - interval '24 hours');
create policy "Members can post their own stories"
  on public.member_stories for insert to authenticated
  with check (private.current_member_id() = member_id);
create policy "Members can delete their own stories"
  on public.member_stories for delete to authenticated
  using (private.current_member_id() = member_id);

create policy "Members can view story photos"
  on public.member_story_photos for select to authenticated
  using (private.current_member_id() is not null and exists (
    select 1 from public.member_stories s
    where s.id = story_id and s.created_at > now() - interval '24 hours'
  ));
create policy "Members can add photos to their stories"
  on public.member_story_photos for insert to authenticated
  with check (exists (
    select 1 from public.member_stories s
    where s.id = story_id and s.member_id = private.current_member_id()
  ));
create policy "Members can delete photos from their stories"
  on public.member_story_photos for delete to authenticated
  using (exists (
    select 1 from public.member_stories s
    where s.id = story_id and s.member_id = private.current_member_id()
  ));

create policy "Members can view member media"
  on storage.objects for select to authenticated
  using (bucket_id = 'member-media' and private.current_member_id() is not null);
create policy "Members can upload their own media"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'member-media' and split_part(name, '/', 2) = private.current_member_id());
create policy "Members can update their own media"
  on storage.objects for update to authenticated
  using (bucket_id = 'member-media' and split_part(name, '/', 2) = private.current_member_id())
  with check (bucket_id = 'member-media' and split_part(name, '/', 2) = private.current_member_id());
create policy "Members can delete their own media"
  on storage.objects for delete to authenticated
  using (bucket_id = 'member-media' and split_part(name, '/', 2) = private.current_member_id());

grant select, insert, delete on public.member_stories to authenticated;
grant select, insert, delete on public.member_story_photos to authenticated;
