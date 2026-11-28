# Client Portal and Admin Integration Architecture

**Review date:** 2026-11-28  
**Purpose:** Define the current integration boundary, security and consistency gaps, and a staged implementation plan. This is an architecture preparation artifact; it does not alter the live database or replace existing service pages.

## Executive decision

Treat the Supabase project used by `client/` and `admin/` as the target system of record. Both apps already use Supabase Auth and the Supabase Data API, and their RLS policies and service migrations are being built around the same `public` schema. Keep domain records in their existing service tables. Use RLS-protected reads for resident/admin queues and database functions (RPC) for multi-step or policy-sensitive operations. Keep browser applications on the publishable key only.

Do not route new client work through the Express API. It uses a separate in-memory cookie session and direct PostgreSQL queries, has an admin-only API boundary, and does not implement the current Supabase resident workflows. It may connect to the same PostgreSQL project through `DATABASE_URL`, but this must be confirmed from deployment configuration before treating it as a shared runtime. Keep it in maintenance mode until legacy accounts and deployments are accounted for; then migrate or retire it in a separately reviewed change.

The integration target is:

```mermaid
flowchart LR
  RP[Resident portal] -->|Supabase Auth JWT; RLS reads; RPC writes| S[Supabase API and database]
  AD[Admin system] -->|Supabase Auth JWT; role checked by RLS/RPC| S
  S --> DB[(Domain tables and private Storage)]
  DB -->|refetch on view entry or mutation| RP
  DB -->|refetch on queue refresh| AD
  DB --> OUT[Transactional notification outbox]
  OUT --> WORKER[Edge Function or worker]
  WORKER --> CH[Email or other delivery channel]
```

The database remains authoritative. UI checks improve usability but never grant access. Keep read-after-write confirmation and refetch in the current apps; introduce realtime only if measured operational needs justify it.

## Current system map

| Layer | Current implementation | Integration consequence |
|---|---|---|
| Resident portal | React/Vite in `client/`; Supabase JS client, Supabase Auth, Data API, RPC, and private Storage | Authenticated client operations are directly subject to Supabase grants and RLS. |
| Admin app | Multi-page Vite app in `admin/`; same environment variable names and Supabase JS client; management modules query Supabase directly | It is already a shared-data interface for the Supabase-backed services. Confirm both deployments point at the same project before rollout. |
| Supabase | `public` domain tables, `auth.users`, `app_user_profiles`, RLS, SQL functions, triggers, and private Storage buckets | This is the target shared database/API boundary. Check migration history and deployed schema before applying local migrations. |
| Express backend | `backend/`; custom username/password accounts, 8-hour in-memory sessions, route middleware, controllers/models using `pg` | Separate legacy authentication/API. Every route after `router.use(requireAuth, requireAdmin)` is admin-only. Direct PG access does not inherit Supabase API RLS. |
| Legacy data setup | `backend/models/databaseSetup.js` creates the earlier resource schema and applies `backend/migrations/` using a separate migration table | Do not let this startup runner become the deployment mechanism for Supabase migrations or newer domain features. |

`SUPABASE_MIGRATION.md` describes the admin app as migrated to Supabase and the Express backend as legacy. Its deployment and migration notes are older than several local service migrations, so check the hosted migration list and current schema before implementation.

## Service-by-service map

| Service | Resident side | Admin side | Shared records and controls | Gap to close |
|---|---|---|---|---|
| Document requests | `client/src/DocumentServices.jsx` renders a catalog, but submissions and history are stored in `localStorage`; no DB insert occurs | Legacy Supabase admin data module reads/updates `document_requests`; old Express endpoints also exist | `public.document_requests`, resident read-own/admin policies; tracking migration adds reference and status history | **Critical:** replace local-only submit/history with a resident-scoped database operation, map the actual form fields, upload files privately, persist staff remarks/status history, and confirm admin queue projection. The legacy table currently lacks purpose, copy/release options, and attachment relations. |
| Complaints/reports | `client/src/ComplaintReports.jsx` inserts complaints and evidence, reads reports and activity, posts resident replies | Supabase-backed admin complaint page manages queue and activity | `complaints`, `complaint_activity`, `complaint_attachments`; staff/resident policies; private `complaint-evidence` bucket; `resident_visible` separates internal notes | Shared path exists. Keep all resident reads filtered by RLS; expose only resident-visible activity. Admin assignment/status/remarks should continue through its staff-authorized workflow. |
| Assistance | `client/src/features/assistance/AssistancePage.jsx` inserts requests/events/files and signs private file URLs | `admin/assistance.js` reads queue, updates assignment/status, records events | `assistance_requests`, `assistance_request_events`, `assistance_request_attachments`, private bucket; staff and owner RLS | Shared path exists. Add database-side status transition/audit and notification rules; current staff writes are direct table operations with column grants and policy, so validate allowed transitions server-side. |
| Appointments | `client/src/Appointments.jsx` uses slot lookup and book/change/cancel RPCs | `admin/appointments.js` manages schedules/types and uses staff RPCs for booking changes | `appointments`, availability/types/settings, change history, slot and staff RPCs; resident/staff RLS | Strongest domain boundary. Keep capacity/conflict checks in RPC transactions. Review any admin-side availability previews as advisory only. Ensure resident-visible appointment history/notifications are defined separately from staff availability audit. |
| Transactions | `client/src/features/transactions/pages/TransactionsPage.jsx` aggregates service reads in the browser | Admin services remain domain-specific queues | Service-specific references and timelines; `complaint_activity`, assistance events, appointment history, document status history | Unified view is a projection, not a second transaction table. Implement a shared query/view/RPC when the list grows; preserve each domain status vocabulary. The transaction tracking migration currently captures complaints in a generic status table as well as `complaint_activity`; consolidate on the domain timeline instead of maintaining duplicate histories. |
| Notifications | Dashboard currently contains fixed/sample notifications; no notification table or service found | No shared notification center found | None found in local schema/migrations | Add a recipient-scoped notification table and transactional outbox. Do not treat announcements as personal notifications. Persist read state. |
| Announcements | Dashboard reads `announcements` for published dates; presentation falls back to sample content when empty | Supabase management CRUD | `announcements` with `date_published`; public read policy for dates through today and admin write policy | Remove sample fallback in connected mode. Publication visibility is date-based only; add explicit publication/archive/category fields only if confirmed requirements need them. |
| Events | Dashboard uses local sample event data | No event management page/table found in inspected admin/schema files | None found | Define the event entity and publication rules before exposing an event admin/client flow. |
| Profile / residency | `ResidentProfile.jsx` reads profile, submits corrections/residency evidence and household queries/RPCs | `ResidentReview.jsx` handles staff reviews/households | Profile, household, correction, residency and audit tables/functions/RLS/private storage | Shared Supabase path exists. Review resident exposure of verification remarks and audit data; keep private staff notes out of resident projections. |
| Feedback | No dedicated resident feedback submission module found | No feedback admin module found | No feedback entity found | Define a separate feedback model with optional related transaction, rating/category, response, and RLS. Avoid using complaint or assistance records for general suggestions. |

The local transaction tracking migration adds `transaction_status_history` for complaints and document requests. Complaints already have `complaint_activity` with resident visibility; use that as the complaint history source. This duplicate is a migration design issue to resolve before that migration is deployed, not by adding another timeline table.

## Authorization and trust boundaries

1. **Identity:** Supabase Auth is canonical for the client/admin apps. Resolve a resident through `app_user_profiles.user_id = auth.uid()`; never accept a resident ID from request payload as proof of ownership.
2. **Resident reads:** Enable RLS and scope each row through the authenticated profile link. Keep sensitive activity rows guarded by `resident_visible`. Storage object reads must join the object path to an authorized domain record; private buckets and short-lived signed URLs only.
3. **Resident writes:** Grant only required columns/operations. Server-controlled fields (status, assignment, ownership, reference, approval, staff remarks) must be set by defaults or privileged RPCs, not trusted from client payloads.
4. **Staff writes:** Verify `app_user_profiles.role` in database policy/RPC, not only JavaScript page guards. Document the staff permission model consistently: current generic admin pages require `admin`; assistance and appointment flows allow `admin` or `staff`; other modules must not accidentally broaden access.
5. **Administrative notes:** Store private notes separately or mark them non-visible and enforce this in RLS. Do not select broad `*` event records into resident views when private fields may be added later.
6. **Files:** Validate size/type and object path on the server/database boundary. Keep evidence separate from released artifacts. A released document should have an explicit release/approval relation before the resident can obtain a signed URL.
7. **Legacy Express:** Its `pg` pool may bypass RLS. Never expose it as a resident API without replacing its trust model with verified Supabase JWT authentication, transaction ownership checks, least-privilege DB roles, and equivalent audit policies. Do not bridge two identity stores ad hoc.

## API and data boundaries

Use Supabase's Data API as the existing transport for RLS-protected reads and simple permitted CRUD. Use SQL RPCs for operations that must be atomic, enforce a domain transition, write audit/history, or create notifications. Use a server-side Edge Function only for secrets or external delivery (for example email); it must verify the caller JWT or use a tightly scoped service role after a database authorization check.

Proposed operation map (names are contracts to agree before coding, not a request to create duplicate routes):

| Operation | Boundary | Authorization / transaction rules |
|---|---|---|
| Submit document request | `submit_document_request` RPC (and private Storage upload flow) | Resident from `auth.uid()`; validate type, purpose and requirements; create reference, initial status/history, attachment metadata, and notification event atomically. |
| Review document request | `review_document_request` RPC | Admin/staff permission; allowlisted transitions; record actor, old/new status, resident-visible message vs private note; enqueue notification. |
| Submit complaint/assistance | Keep existing table/RLS or adopt RPC only if multi-row submission needs atomicity | Owner derived from auth; validate service fields; initial event and notification committed with request; private object ownership verified. |
| Process complaint/assistance | Domain-specific staff RPCs | Existing status vocabularies; role/assignment checks; append event, never overwrite history; separate resident-facing message from internal notes. |
| Book/change/cancel appointment | Keep existing slot/book/change/cancel RPCs | Existing row/advisory locking and capacity checks remain database-authoritative; append history and notification in the same transaction. |
| List resident transactions | RLS-filtered view or `get_my_transactions` RPC | Resolve owner using auth; return a normalized read projection with original entity ID/reference/status/dates; do not store duplicate transaction rows. |
| Read/mark notifications | RLS Data API or small RPC | Recipient is `auth.uid()`; update only own read state. Paginate by creation time. |
| Published content | RLS-protected reads | Public/ resident read only when published and within schedule; no unpublished fields in public projection. |
| Submit/review feedback | Feedback-specific table/RPC | Resident owns submission; authorized staff can respond; optionally link to an owned transaction without exposing it to other residents. |

For API consistency, return domain data plus stable `reference`, `status`, and timestamps; preserve service-specific statuses. Normalize known PostgREST/RPC errors in the client into friendly messages. Page list reads by cursor/date or bounded range and select explicit columns rather than `*`.

## Status, history, and notification consistency

- Each domain table owns its current status and its allowed transitions.
- Append immutable history with `entity type/id`, previous and next status, actor, timestamp, resident-visible message, and private note separation where required.
- Add a transactional notification outbox row in the same transaction as the domain update. A retryable worker delivers email/push; a failed external delivery must not roll back the business record.
- Personal notification rows include recipient, category, title/message, related entity/reference, optional route, `read_at`, and creation time. RLS scopes both reads and read-state updates to the recipient.
- Client refetches after mutations and on entry/focus. Admin queues refetch after writes. Add realtime only after testing the existing Supabase Realtime publication and a concrete freshness requirement.
- A transaction center should join/project domain entities. Do not synchronize duplicate statuses into a generic transaction table.

## Migration and implementation sequence

1. **Environment and schema inventory:** Confirm client/admin production variables point to the same Supabase project; inspect hosted migration history and deployed schema. Identify whether the legacy Express deployment and database are still used. No production state has been checked as part of this local review.
2. **Close the document-request gap:** Agree on fields and admin review states; add compatible columns/attachments/history if needed; migrate the client form off `localStorage`; create an owner-bound submission operation; verify that the existing admin document queue sees the same row. Preserve existing requests and give each a stable unique reference.
3. **Normalize workflow writes:** Keep appointment RPCs; move assistance and complaint staff transitions to database functions if direct staff writes cannot guarantee valid transitions, audit, and outbox writes. Avoid changing working form UX.
4. **Notification foundation:** Add recipient notifications and outbox with RLS and delivery retry behavior; wire meaningful service events. Replace hardcoded resident notification examples with persisted rows.
5. **Content and feedback:** Replace sample announcement fallbacks with published records; add events and feedback domain entities only after confirming fields, publication rules, retention, and admin ownership.
6. **Tracking read model:** Create one RLS-safe transaction list projection over existing service records; retain original entity links and status histories. Remove duplicate complaint status capture from the proposed tracking migration before it is applied.
7. **Legacy retirement:** After an account/data/deployment audit, move any remaining required Express capability behind Supabase JWT authorization or migrate it to the target services, then decommission the custom session path and duplicate schema runner in a separately staged release.

## Acceptance checks for implementation

- A resident submission is visible in the admin queue from the same Supabase record, and an admin update is visible to the owning resident after refetch.
- Changing resident IDs or entity IDs in browser requests cannot reveal or mutate another resident's records or files.
- Anonymous requests cannot read private records; resident queries cannot read other residents, unpublished content, internal notes, or another person's notification.
- Every privileged transition appends actor/time/old/new status and a resident-visible message only when intended.
- Appointment capacity is still enforced under concurrent bookings by the database function.
- Notification creation is committed with its triggering event; external delivery failures are retryable and do not duplicate domain mutations.
- Local builds and service-level authorization tests pass; hosted migration and role setup are verified in a non-production project before production rollout.
