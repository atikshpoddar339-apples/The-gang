# The Boys Gang — Hangout HQ

A private hangout planner for five fixed members. GitHub Pages hosts the frontend; Supabase Auth and Postgres provide password login and shared data across devices.

## Features
- Dashboard, hangout creation/editing/deletion, RSVP statuses
- Monthly calendar and five fixed member profiles
- Email notifications for new, updated, and cancelled hangouts, plus RSVP updates
- One-time private account claim codes and Supabase Row Level Security

## 1. Create a Supabase project
Create a project at https://supabase.com. Copy the Project URL and publishable (or legacy anon) key from Project Settings → API. Put them in `js/config.js`. Never put the service-role key in browser code or GitHub.

## 2. Create the database
Paste and run `supabase/migrations/001_init.sql` in the Supabase SQL Editor.

## 3. Set up five private one-time codes
Create a unique, long random code for each person. Give each code privately to its matching member. Never commit these codes to GitHub.
In Supabase SQL Editor, run this once per person, replacing the code and member ID:
```sql
insert into public.member_claims(member_id,claim_code_hash)
values ('siaansh', encode(digest('REPLACE_WITH_A_LONG_PRIVATE_CODE','sha256'),'hex'));
```
Repeat for `atiksh`, `sunny`, `ryan`, and `mahilan`. Only the hash is stored in the private `member_claims` table, which has no browser access. The claim function deletes it after a successful claim.

## 4. Deploy the claim function
Install the Supabase CLI, then:
```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy claim-member
```
Supabase Edge Functions receive `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` server-side. If not, set them as function secrets. The service-role key must never go in frontend files.

## 5. Enable GitHub Pages
Open repository Settings → Pages and select GitHub Actions as the deployment source. The included workflow deploys on pushes to `main`. Open the Pages URL; each member selects First time here?, claims their reserved name using their private code, and creates a password. Later they log in with that name and password.

## Member roster
| Name | Nickname | Account ID |
|---|---|---|
| Siaansh | Snatch | `siaansh` |
| Atiksh | Apple | `atiksh` |
| Sunny | Sun-Bun | `sunny` |
| Ryan | Rhino | `ryan` |
| Mahilan | moohi | `mahilan` |

## Security
Passwords are managed by Supabase Auth. RLS restricts member-specific writes. Claim-code hashes are isolated in a private table and never exposed to signed-in browsers. The app listens for database changes so new plans, RSVPs, and availability updates appear across devices. The five identities are fixed. GitHub Pages source is public, so do not put setup codes, passwords, or private information in frontend files. Have the database policies reviewed before storing sensitive information.


## 6. Email notifications

Email addresses are stored separately from the public member directory in `public.member_notification_emails`. The table has RLS enabled and no browser-role access. Add each member's address directly in the Supabase SQL Editor; this works even before that member claims their Hangout HQ account:

```sql
insert into public.member_notification_emails (member_id, email) values
  ('siaansh', 'SIAANSH_EMAIL'),
  ('atiksh', 'ATIKSH_EMAIL'),
  ('sunny', 'SUNNY_EMAIL'),
  ('ryan', 'RYAN_EMAIL'),
  ('mahilan', 'MAHILAN_EMAIL')
on conflict (member_id) do update
set email = excluded.email, updated_at = now();
```

Replace the placeholders with the real addresses before running the query. Keep addresses out of GitHub and public frontend files.

The `send-hangout-email` Edge Function sends one private email per recipient. It is called after a hangout is created, edited, cancelled, or an RSVP is saved. It verifies the signed-in member and uses the server-side service-role key to read the private address table.

To activate delivery:
1. Create a Resend account and verify a sending domain you control. The sender address must belong to that verified domain.
2. Create a Resend API key with sending access.
3. In Supabase Dashboard → Edge Functions → Secrets, add:
   - `RESEND_API_KEY` = your Resend API key
   - `FROM_EMAIL` = e.g. `Hangout HQ <updates@your-verified-domain.com>`
4. Keep the API key only in Supabase secrets. Never add it to `js/config.js`, GitHub, or this README.

Until the two secrets and recipient addresses are configured, Hangout HQ still saves hangouts and RSVPs normally; emails are simply skipped. Resend's shared test sender is for test-only delivery, not sending to the whole group. See [Supabase Edge Function secrets](https://supabase.com/docs/guides/functions/secrets) and [Resend](https://resend.com/docs).

## Local preview
```bash
python3 -m http.server 8000
```
Visit http://localhost:8000 after configuring Supabase.

## Site activity log
The dashboard records a visit whenever Hangout HQ loads. Visitors who are not signed in appear as **Guest visitor**; members with an active session appear by display name. Successful sign-ins and sign-outs are recorded separately. The log is shared with signed-in members and updates live. It stores only the event type, member ID when authenticated, and timestamp — no IP address or device fingerprint.
