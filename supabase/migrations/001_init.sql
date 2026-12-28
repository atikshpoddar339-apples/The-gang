-- The Boys Gang — initial database schema
create extension if not exists pgcrypto;

create table if not exists public.members (
  id text primary key check (id in ('siaansh','atiksh','sunny','ryan','mahilan')),
  name text not null,
  nickname text not null,
  auth_user_id uuid unique references auth.users(id) on delete set null,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);

insert into public.members (id,name,nickname) values
 ('siaansh','Siaansh','Snatch'),
 ('atiksh','Atiksh','Apple'),
 ('sunny','Sunny','Sun-Bun'),
 ('ryan','Ryan','Rhino'),
 ('mahilan','Mahilan','moohi')
on conflict (id) do update set name=excluded.name,nickname=excluded.nickname;

-- Private table: no browser-facing policies or grants. Only the service-role
-- Edge Function can read or mutate one-time claim hashes.
create table if not exists public.member_claims (
  member_id text primary key references public.members(id) on delete cascade,
  claim_code_hash text not null,
  created_at timestamptz not null default now()
);
alter table public.member_claims enable row level security;
revoke all on public.member_claims from anon, authenticated;

create table if not exists public.hangouts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 90),
  event_date date not null,
  event_time time,
  location text,
  description text,
  created_by text not null references public.members(id),
  created_at timestamptz not null default now()
);

create table if not exists public.rsvps (
  id uuid primary key default gen_random_uuid(),
  hangout_id uuid not null references public.hangouts(id) on delete cascade,
  member_id text not null references public.members(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','going','maybe','no')),
  updated_at timestamptz not null default now(),
  unique(hangout_id,member_id)
);

create table if not exists public.availability (
  member_id text primary key references public.members(id) on delete cascade,
  status text not null default 'unknown' check (status in ('free','maybe','busy')),
  updated_at timestamptz not null default now()
);

alter table public.members enable row level security;
alter table public.hangouts enable row level security;
alter table public.rsvps enable row level security;
alter table public.availability enable row level security;

create or replace function public.current_member_id()
returns text language sql stable security definer set search_path = public
as $$
  select id from public.members where auth_user_id = auth.uid() limit 1;
$$;
grant execute on function public.current_member_id() to authenticated;

drop policy if exists "Members can view member directory" on public.members;
create policy "Members can view member directory" on public.members
for select to authenticated using (public.current_member_id() is not null);

drop policy if exists "Members can view hangouts" on public.hangouts;
create policy "Members can view hangouts" on public.hangouts for select to authenticated using (public.current_member_id() is not null);
drop policy if exists "Members can create hangouts" on public.hangouts;
create policy "Members can create hangouts" on public.hangouts for insert to authenticated with check (created_by = public.current_member_id());
drop policy if exists "Creators can edit hangouts" on public.hangouts;
create policy "Creators can edit hangouts" on public.hangouts for update to authenticated using (created_by = public.current_member_id()) with check (created_by = public.current_member_id());
drop policy if exists "Creators can delete hangouts" on public.hangouts;
create policy "Creators can delete hangouts" on public.hangouts for delete to authenticated using (created_by = public.current_member_id());

drop policy if exists "Members can view RSVPs" on public.rsvps;
create policy "Members can view RSVPs" on public.rsvps for select to authenticated using (public.current_member_id() is not null);
drop policy if exists "Members can RSVP as themselves" on public.rsvps;
create policy "Members can RSVP as themselves" on public.rsvps for insert to authenticated with check (member_id = public.current_member_id());
drop policy if exists "Members can update their RSVP" on public.rsvps;
create policy "Members can update their RSVP" on public.rsvps for update to authenticated using (member_id = public.current_member_id()) with check (member_id = public.current_member_id());
drop policy if exists "Members can remove their RSVP" on public.rsvps;
create policy "Members can remove their RSVP" on public.rsvps for delete to authenticated using (member_id = public.current_member_id());

drop policy if exists "Members can view availability" on public.availability;
create policy "Members can view availability" on public.availability for select to authenticated using (public.current_member_id() is not null);
drop policy if exists "Members can set own availability" on public.availability;
create policy "Members can set own availability" on public.availability for insert to authenticated with check (member_id = public.current_member_id());
drop policy if exists "Members can update own availability" on public.availability;
create policy "Members can update own availability" on public.availability for update to authenticated using (member_id = public.current_member_id()) with check (member_id = public.current_member_id());

grant select on public.members to authenticated;
grant select,insert,update,delete on public.hangouts to authenticated;
grant select,insert,update,delete on public.rsvps to authenticated;
grant select,insert,update on public.availability to authenticated;
-- Intentionally do not grant anon/authenticated any access to member_claims.

-- Set each one-time code hash in Supabase SQL Editor. Use a different long
-- private code for each member. Never commit actual codes to GitHub.
-- insert into public.member_claims(member_id,claim_code_hash)
-- values ('siaansh', encode(digest('YOUR_PRIVATE_CODE','sha256'),'hex'));
-- Repeat for atiksh, sunny, ryan, and mahilan.

-- Enable live cross-device updates for the app's shared tables.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='hangouts') then
    alter publication supabase_realtime add table public.hangouts;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='rsvps') then
    alter publication supabase_realtime add table public.rsvps;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='availability') then
    alter publication supabase_realtime add table public.availability;
  end if;
end $$;
