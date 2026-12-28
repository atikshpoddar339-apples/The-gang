-- Private notification email addresses for the five reserved members.
-- Browser roles cannot read this table; the Edge Function accesses it with service_role.
create table if not exists public.member_notification_emails (
  member_id text primary key references public.members(id) on delete cascade,
  email text not null,
  updated_at timestamptz not null default now(),
  constraint member_notification_emails_valid_email
    check (email = btrim(email) and email ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}$')
);

alter table public.member_notification_emails enable row level security;
revoke all on public.member_notification_emails from anon, authenticated;
grant all on public.member_notification_emails to service_role;
