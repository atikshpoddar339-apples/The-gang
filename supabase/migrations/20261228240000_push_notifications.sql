-- Web push subscriptions, one row per browser/device a member enabled notifications on.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  member_id text not null references public.members(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, delete on public.push_subscriptions to authenticated;

create policy "Members can view their own push subscriptions"
  on public.push_subscriptions for select to authenticated
  using (private.current_member_id() = member_id);
create policy "Members can add their own push subscriptions"
  on public.push_subscriptions for insert to authenticated
  with check (private.current_member_id() = member_id);
create policy "Members can remove their own push subscriptions"
  on public.push_subscriptions for delete to authenticated
  using (private.current_member_id() = member_id);

-- Daily job that checks for hangouts happening tomorrow and pushes a reminder.
-- The secret header lets send-reminders trust this call without a user session.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'send-hangout-reminders',
  '0 16 * * *', -- ~8-9am Pacific depending on daylight saving
  $$
  select net.http_post(
    url := 'https://kysgvixqaxoibptsptxu.supabase.co/functions/v1/send-reminders',
    -- The real secret was set directly on the live database and is not committed here.
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','SET_DIRECTLY_ON_LIVE_DATABASE_NOT_IN_THIS_FILE'),
    body := '{}'::jsonb
  );
  $$
);
