-- Require a nonblank title, a time, and a nonblank location on new/updated hangouts.
-- NOT VALID preserves any older incomplete rows while enforcing the rules going forward.
alter table public.hangouts
  add constraint hangouts_title_not_blank
  check (char_length(btrim(title)) > 0) not valid;

alter table public.hangouts
  add constraint hangouts_time_required
  check (event_time is not null) not valid;

alter table public.hangouts
  add constraint hangouts_location_required
  check (location is not null and char_length(btrim(location)) > 0) not valid;
