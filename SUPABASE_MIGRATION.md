# Supabase setup and migration guide

## Project status

- `client/` is a React + Vite resident portal with email/password sign-in, public resident registration, password reset, and public announcements.
- `admin/` is now a separate Vite app. Its existing management pages use Supabase Auth and the Supabase Data API for residents, document requests, complaints, officials, announcements, and the admin dashboard.
- `backend/` remains the legacy Express + Postgres app. Its custom username/password sessions are no longer used by the updated admin pages. Keep it available until any old accounts and other deployments have been moved.
- The hosted project's migration history currently contains `20261128000100` through `20261128000400`. Versions 001–003 also exist locally, but version 004 has no matching local migration file. A hosted dry run therefore stops with `DbPushMissingLocalError` before it can preview the newer local migrations.
- A read-only hosted schema inspection on 2026-11-28 found only the eight legacy public tables (`announcements`, `app_user_profiles`, `complaints`, `document_requests`, `officials`, `residents`, `schema_migrations`, and `users`). All eight have RLS enabled. No Storage buckets were present.
- The new local migrations 005, 006, 010, 011, and 012 are not recorded in hosted migration history and their tables and Storage buckets are not present there. The newer portal modules will not work against the hosted project until migration history is reconciled and these migrations are safely applied.

## Supabase migrations

1. `supabase/migrations/20261128000100_legacy_schema_baseline.sql` records the existing table structure using `CREATE TABLE/INDEX IF NOT EXISTS`. It adds no sample rows and does not overwrite existing table data.
2. `supabase/migrations/20261128000200_auth_roles_and_rls.sql` adds the protected `app_user_profiles` role links, admin checks, row policies, the admin dashboard RPC, and limited table grants.
3. `supabase/migrations/20261128000300_public_resident_registration.sql` adds resident contact/account fields and a secure `auth.users` trigger. A successful Auth signup creates the Supabase Auth identity, a linked resident row, and a resident role row together. The resident record starts at `Pending Verification`; an admin can change it to `Verified` in Resident Records. Passwords are stored only by Supabase Auth. This version is recorded as applied remotely.

The hosted history also contains version `20261128000400`, but the corresponding migration file is missing from this checkout. Do not push the pending migrations or repair the remote history until that migration is recovered or the hosted schema and migration ledger are reconciled deliberately. The audit used read-only queries and did not modify the hosted database.

The policies allow public reads of announcements dated today or earlier; admins can manage the console records; a signed-in resident or official can read only records linked to their profile. The old `users` password table and legacy migration table remain inaccessible through the Supabase Data API.

The hosted migration ledger records 001–004, including the public registration migration 003. The contents and purpose of remote version 004 still need to be recovered because its local file is missing.

## Sign-in and account setup

Both apps use email and password. Residents can register from the client portal. Supabase Auth creates their login identity; the database trigger creates the resident/profile records and marks the account `Pending Verification`. Admins approve or reject registrations in the Resident Records page by changing Account Status. The first admin still must be created separately in Supabase Auth, then given an `admin` row in `app_user_profiles` by a trusted setup step.

Legacy accounts use custom scrypt password hashes. Those hashes cannot be copied into Supabase Auth. Invite existing users or have them reset their passwords as accounts are moved. The old Express login can remain temporarily for users who have not moved.

## Prepare local environment files

Copy the examples, then edit each local file. Use the Supabase project URL and **publishable** key from Project Settings → API. The publishable key is okay in browser apps. Never use a secret/service-role key or database password in either file or any `VITE_` variable.

`client/.env.local`:

```text
VITE_SUPABASE_URL=<project URL>
VITE_SUPABASE_PUBLISHABLE_KEY=<publishable key>
VITE_ADMIN_APP_URL=http://localhost:5174
```

`admin/.env.local`:

```text
VITE_SUPABASE_URL=<same project URL>
VITE_SUPABASE_PUBLISHABLE_KEY=<same publishable key>
VITE_CLIENT_APP_URL=http://localhost:5173
```

These local files are ignored by Git. Do not paste their values into chat.

## Run the apps locally

Run commands yourself from PowerShell. The React client uses the dependencies already listed in its package file; the admin app has its own package file and needs its first install.

In one PowerShell window:

```powershell
Set-Location "F:\VScode\Web Development\Tutorial\client"
npm ci
npm run dev
```

In a second PowerShell window:

```powershell
Set-Location "F:\VScode\Web Development\Tutorial\admin"
npm install
npm run dev
```

The client opens at `http://localhost:5173`; the admin app uses `http://localhost:5174`. The admin data screens and sign-in require the migrations to be applied and an admin Auth user to have its protected role row. Before that setup, connection or permission errors are expected.

To build each app locally after setup:

```powershell
Set-Location "F:\VScode\Web Development\Tutorial\client"
npm run build
npm run preview

Set-Location "F:\VScode\Web Development\Tutorial\admin"
npm run build
npm run preview
```

## Hosted setup sequence

1. Recover or reconcile remote migration `20261128000400` and its schema before attempting a hosted migration push.
2. Review all pending local migration files and preview them against the intended target. The current hosted dry run fails because version 004 is missing locally; do not push until the history discrepancy is resolved.
3. In Supabase Authentication, enable Email sign-in. Create the first administrator account through the Dashboard, then add that user to `app_user_profiles` with role `admin` through a trusted SQL Editor action. Never grant the role through user metadata or public signup.
4. In the Dashboard's Auth URL settings, allow the local URLs above and both production app URLs. Set the production Site URL to the client app. Configure email confirmation/recovery and production SMTP before sending real invitations.
5. Deploy the trusted invite function only after migrations are applied. It checks the caller's database-backed admin role, invites by email, and links the invitation to a resident or official. It uses the platform's server-side service-role environment; that key is never in frontend code.
6. In the Supabase Edge Function secrets, set `ADMIN_APP_URL` and `CLIENT_APP_URL` to the exact production origins. These control the invite email destination and the function's CORS allowlist.
7. Create separate Vercel projects with `client/` and `admin/` as their respective root directories. Add the two Supabase browser variables to both projects. Set `VITE_ADMIN_APP_URL` in the client project and `VITE_CLIENT_APP_URL` in the admin project to their production app URLs.

The legacy Express service still owns its old login routes and startup migration runner. Do not delete or stop its deployment until you have confirmed no remaining users or pages depend on it.

## Docker-free Supabase commands

`db pull` and `db dump` use Docker for the shadow/dump database. The read-only schema query used earlier avoids Docker. To inspect schema and migration history again:

```powershell
Set-Location "F:\VScode\Web Development\Tutorial"
npx supabase db query --remote --read-only --file supabase/inspect_remote_schema.sql
npx supabase migration list --remote
```

To preview the local migrations without applying them:

```powershell
npx supabase db push --dry-run --remote
```

The current preview stops at the missing local version 004, before it can list the pending migrations. It does not run SQL. Do not push until the remote migration discrepancy is reconciled.

To deploy the invite function without Docker, the CLI supports API bundling:

```powershell
npx supabase functions deploy create-profile-account --remote --use-api
```

This deploys server-side code to the linked hosted project. Run it only after its required migrations and Dashboard settings are in place.
