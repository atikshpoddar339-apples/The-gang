-- The Boys Gang — initial database schema
create extension if not exists pgcrypto;

create table if not exists public.members (
  id text primary key check (id in ('siaansh','atiksh','sunny','ryan','mahilan')),
  name text not null,
  nickname text not null,
  auth_user_id uuid unique references auth.users(id) on delete set null,
  claim_code_hash text,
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

-- The signed-in user's auth identity must match a claimed member row.
create or replace function public.current_member_id()
returns text language sql stable security definer set search_path = public
as $$
  select id from public.members where auth_user_id = auth.uid() limit 1;
$$;

grant execute on function public.current_member_id() to authenticated;

drop policy if exists "Members can view member directory" on public.members;
create policy "Members can view member directory" on public.members
for select to authenticated using (auth_user_id = auth.uid() or public.current_member_id() is not null);

drop policy if exists "Members can view hangouts" on public.hangouts;
create policy "Members can view hangouts" on public.hangouts for select to authenticated using (public.current_member_id() is not null);
drop policy if exists "Members can create hangouts" on public.hangouts;
create policy "Members can create hangouts" on public.hangouts for insert to authenticated with check (created_by = public.current_member_id());
drop policy if exists "Creators or members can edit hangouts" on public.hangouts;
create policy "Creators or members can edit hangouts" on public.hangouts for update to authenticated using (public.current_member_id() is not null) with check (public.current_member_id() is not null);
drop policy if exists "Members can delete hangouts" on public.hangouts;
create policy "Members can delete hangouts" on public.hangouts for delete to authenticated using (public.current_member_id() is not null);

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

-- Claim hashes are never readable from the browser: no anon/authenticated select
-- policy exposes them. The Edge Function uses the service-role key only server-side.
grant select on public.members to authenticated;
grant select,insert,update,delete on public.hangouts to authenticated;
grant select,insert,update,delete on public.rsvps to authenticated;
grant select,insert,update on public.availability to authenticated;

-- Configure each one-time claim code in the Supabase SQL editor. Replace each
-- placeholder with a unique private code. Never commit real codes to GitHub:
-- update public.members set claim_code_hash=encode(digest('YOUR_PRIVATE_CODE','sha256'),'hex') where id='siaansh';
-- Repeat for atiksh, sunny, ryan, and mahilan.