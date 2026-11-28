# Supabase migration notes

## Current project layout

- `client/` is the React 19 + Vite client. Its Supabase client already exists at `client/src/lib/supabase.js` and reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
- `admin/` is the existing static HTML/CSS/JavaScript admin UI. Its pages call the Express routes below; it is not yet wired to Supabase Auth or the Data API.
- `backend/` is an Express + `pg` application. It owns the current login/session flow, request validation, and CRUD operations.
- `backend/models/databaseSetup.js` creates the legacy schema and demo seed records. `backend/migrations/` contains four incremental migrations.
- `supabase/config.jsonc` is CLI configuration. The repo is linked to a hosted Supabase project.

## Existing behavior and intended Supabase destination

| Existing behavior | Current location | Intended destination |
| --- | --- | --- |
| Login, logout, current session | `backend/auth.js`, `backend/controllers/apiController.js`, `backend/models/userModel.js` | Supabase Auth sessions. The current username/password table uses custom scrypt hashes; migrate accounts through password resets/invitations, not by copying those hashes. |
| Admin role checks | Express `requireAdmin` and `users.role` | A protected role row linked to `auth.users`, with database RLS policies. Never trust browser-editable user metadata. |
| Create resident/official login | `POST /account`, `userModel.createProfileAccount` | Trusted Edge Function using Auth Admin APIs after checking the caller's database-backed admin role. The current DB transaction/unique-link rules must be retained. |
| Dashboard totals | `dashboardModel.getSummary` | `public.get_admin_dashboard_summary()` RPC, gated by the database-backed admin role. |
| Residents, officials, announcements CRUD | API routes + resource models | Supabase Data API under admin-only RLS; announcements dated today or earlier are publicly readable. |
| Document requests and complaints CRUD | API routes + models/controller | Admin-only management plus read access to a signed-in resident's own linked rows. Submissions remain admin-only until the citizen workflow is confirmed. |
| Resident search and pagination | `residentModel.findPage` | Filtered/paginated Supabase queries with the same search behavior, or a database function if query complexity warrants it. |
| Request/complaint resident names | SQL joins in the models | Supabase foreign-key relationship selects, guarded by RLS on both tables. |
| Input validation, generated IDs, defaults | Express controller | Database constraints/defaults for invariants; client-side validation for usability. Keep trusted authorization and privileged account creation server-side. |

## Hosted schema inspection and migrations

The Docker-free read-only inspection found seven public tables: `residents`, `document_requests`, `officials`, `announcements`, `complaints`, `users`, and the legacy Express `schema_migrations` table. All seven have RLS enabled, but there were no policies. Browser access is therefore denied by default. The legacy Express app can continue using its direct database connection.

The Supabase CLI migration history is empty even though the database contains these tables. Two migrations now record a baseline using `CREATE TABLE/INDEX IF NOT EXISTS` and add a protected Auth role table plus RLS policies. The baseline does not seed rows or alter existing data. It follows the inspected hosted `ON DELETE SET NULL` behavior for legacy user profile links, which differs from `backend/migrations/004_add_user_profile_links.sql`.

The new policies let the public read announcements dated today or earlier, signed-in residents and officials read only their linked rows, and admins manage the existing console resources. The database dashboard RPC preserves the existing summary counts. Legacy `users` and `schema_migrations` stay inaccessible through the Supabase Data API. New profile-role rows cannot be written by ordinary clients.

Files added:

- `supabase/migrations/20261128000100_legacy_schema_baseline.sql`
- `supabase/migrations/20261128000200_auth_roles_and_rls.sql`
- `supabase/inspect_remote_schema.sql` for repeatable read-only inspection

The old `users` table stores password hashes and is not a replacement for Supabase Auth. Keep the old backend and data intact until each existing account and route has an agreed migration path. Review the SQL and hosted dry-run before applying anything.

## Inspecting the hosted schema without Docker

`supabase db pull --remote` needs Docker because it starts a temporary Postgres shadow database (and may use a dump container). The failed attempt stopped at that local Docker step, before it wrote a schema file or asked to update remote migration history. Do not retry it unless Docker is available.

For read-only inspection, the CLI's `db query --remote --read-only` uses the hosted project's read-only query path and does not start the local stack. The query is saved in `supabase/inspect_remote_schema.sql`. From the project root, run:

```powershell
npx supabase db query --remote --read-only --file supabase/inspect_remote_schema.sql
npx supabase migration list --remote
```

Share the output, or save it for your project notes. This inspects public table shapes, constraints, RLS flags, policies, and remote migration history without returning table data. It does not make a local migration file.

## Local environment

Copy `client/.env.example` to `client/.env.local`, then fill in the project URL and publishable key from the Supabase Dashboard. These are the only Supabase values intended for browser code. Never put a secret/service-role key or database password in a `VITE_` variable. Keep backend-only secrets in a server environment and out of source control.

The existing client Supabase file already uses the requested variable names; it does not need to be recreated.

## Commands to run from PowerShell

Run these yourself; no Docker-based local database is needed for this hosted workflow.

```powershell
# Install the repository's backend and Supabase CLI dependencies
Set-Location "F:\VScode\Web Development\Tutorial"
npm ci

# Inspect the hosted database (Docker-free; read-only)
npx supabase db query --remote --read-only --file supabase/inspect_remote_schema.sql
npx supabase migration list --remote

# Install and run the React app
Set-Location "F:\VScode\Web Development\Tutorial\client"
npm ci
npm run dev

# Build a Vite deployment preview locally
npm run build
npm run preview

# Preview local migrations on the hosted project; this does not apply them
Set-Location "F:\VScode\Web Development\Tutorial"
npx supabase db push --dry-run --remote
```

Do not run `supabase db push --remote` until the preview and migration contents have been reviewed and you explicitly choose to apply them. `supabase db pull` requires Docker; do not use it in this Docker-free workflow.

## Dashboard and deployment work still needed

- Confirm whether residents and officials sign in with email, phone, or another identifier. Supabase Auth uses an email/phone identity; the current backend uses usernames.
- Decide how existing accounts receive new Auth credentials. The custom scrypt password hashes cannot be imported as Supabase Auth passwords.
- Create the first administrator through a controlled Dashboard/admin workflow, then add its role using a trusted database operation. Do not allow public self-signup to grant an admin role.
- Set Auth email verification, password recovery, SMTP, and redirect allowlist after the real local and production domains are known. `supabase/config.jsonc` only describes local CLI Auth settings; it does not update hosted Auth settings.
- Create separate Vercel projects with `admin/` and `client/` as their root directories if both apps should have their own domains. Set the client's two public Supabase environment variables in Vercel. The admin app still uses same-origin Express routes, so it cannot be deployed as a standalone static site until its backend/API calls are migrated or a backend deployment URL is designed.
- Keep the legacy Express deployment available until the admin UI has been switched over and its behavior verified.
