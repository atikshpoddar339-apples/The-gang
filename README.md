# The Boys Gang — Hangout HQ

A private hangout planner for five fixed members. GitHub Pages hosts the frontend; Supabase Auth and Postgres provide password login and shared data across devices.

## Features
- Dashboard, hangout creation/editing/deletion, RSVP statuses
- Monthly calendar and shared availability board
- Five fixed member profiles and password-based accounts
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

## Local preview
```bash
python3 -m http.server 8000
```
Visit http://localhost:8000 after configuring Supabase.