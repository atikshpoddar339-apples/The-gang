-- Persistent site visit and authentication activity log.
create table if not exists public.site_activity (
  id uuid primary key default gen_random_uuid(),
  member_id text references public.members(id) on delete set null,
  event_type text not null check (event_type in ('site_visit','sign_in','sign_out')),
  created_at timestamptz not null default now()
);
create index if not exists site_activity_created_at_idx on public.site_activity (created_at desc);
alter table public.site_activity enable row level security;
revoke all on public.site_activity from anon, authenticated;
grant insert on public.site_activity to anon, authenticated;
grant select on public.site_activity to authenticated;

drop policy if exists "Visitors can log anonymous site visits" on public.site_activity;
create policy "Visitors can log anonymous site visits" on public.site_activity
for insert to anon with check (member_id is null and event_type = 'site_visit');

drop policy if exists "Members can log their own site activity" on public.site_activity;
create policy "Members can log their own site activity" on public.site_activity
for insert to authenticated with check (
  event_type in ('site_visit','sign_in','sign_out')
  and member_id = private.current_member_id()
);

drop policy if exists "Members can view site activity" on public.site_activity;
create policy "Members can view site activity" on public.site_activity
for select to authenticated using (private.current_member_id() is not null);

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='site_activity') then
    alter publication supabase_realtime add table public.site_activity;
  end if;
end $$;
