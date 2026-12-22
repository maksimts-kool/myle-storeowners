# CLAUDE.md

Context for AI agents working in this repo. Single-maintainer hobby project for a
Roblox mall Discord community — no external deployers, so skip deployment docs.

## What the app is

Verified Discord members browse mall stores on a map. Store owners upload
`.rbxl` files and suggest a shop name; a game owner (admin) reviews both and
assigns stores to people. Every notification is a Discord DM sent through a
separate bot repo (`mylebot`, `src/features/portal/`).

## Stack & layout

```
frontend/  React 18 + Vite + Mantine 7 + React Query + axios (SPA)
backend/   Fastify 5 + Prisma 7 + PostgreSQL, Zod validation, JWT cookie session
compose.yml  web (Caddy) + api + db
compose.portainer.yml  the same without db, for the server's shared PostgreSQL (production)
```

| Path | What |
| --- | --- |
| `backend/src/routes/` | `auth`, `stores`, `admin`, `people`, `notifications`, `settings`, `debug` |
| `backend/src/services/` | `store-service`, `access`, `retention`, `file-storage`, `notifier`, `room`, `roblox-identity` |
| `backend/src/config.ts` | All env vars, parsed and validated in one place |
| `backend/prisma/schema.prisma` | Data model |
| `backend/prisma/migrations/` | Versioned SQL, applied on deploy |
| `backend/tests/` | API tests against a real Postgres and a fake bot |
| `frontend/src/pages/` | Landing, Map, Store, Review, StoresAdmin, People, Permissions, Templates, Messages, Settings |
| `frontend/src/components/` | Layout, MallMap, UploadPanel, VersionHistory, ReviewActions, StoreFormModal, RoomDiagram |
| `frontend/src/utils/mall.ts` | The mall's floor plan, measured in the Roblox place |
| `frontend/src/theme.ts`, `index.css` | Colours and sign styling |

## Commands

```powershell
cd backend;  npm run dev; npm run typecheck; npm run db:migrate; npm run seed
cd frontend; npm run dev; npm run typecheck
```

After changes, run `npm run typecheck` in both packages, and the backend tests:

```bash
docker run -d --name portal-test-pg -e POSTGRES_PASSWORD=test -e POSTGRES_DB=portal_test -p 127.0.0.1:55439:5432 postgres:17-alpine
cd backend; TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55439/portal_test npm test
```

The tests empty every table, so they refuse a database whose name doesn't
contain `test` and never fall back to `DATABASE_URL`.

## Domain rules worth knowing before editing

**Submission lifecycle.** Upload → `PENDING` → admin `approves` / `declines`
(with reason) / `publishes`. Publishing replaces the prior live version
(`SUPERSEDED`), which can be published again to go back to it. A new upload
replaces that store's `PENDING` file (`REPLACED`), never an approved one. The
state shown to people is *derived* in `store-service`, not stored; members only
ever see what is live, not that something is in review.

**Declining is final.** The rejected file is deleted from the volume there and
then and `filePath` is cleared (`hasFile: false` in the DTO). The row survives as
history, but it can no longer be approved, published, downloaded or renamed —
the owner has to upload a new file. There is deliberately no per-version delete
endpoint; nothing else removes an upload by hand.

**History is kept for 12 months.** `services/retention.ts` runs on a timer and
deletes `DECLINED`, `SUPERSEDED` and `REPLACED` versions 12 months after they
ended (`endedAt`, not the upload date), plus their files, and notification log
rows 12 months after they were created. The live file and anything still in
review are never purged, however old.

**Version ID** is code + number, e.g. `A1-v5`. `Store.signVersion` is what the
in-game sign should show; an admin can correct it at any time, because the sign
is edited by hand. Uploads continue after the highest of the sign, the store's
starting number and the last upload.

**A submission's file name is a label.** Stored bytes are named after the version
id, so a rename (`PATCH /api/admin/stores/:code/versions/:id`) only changes what
the portal shows and what downloads are called, and may not change the extension.

**Store states.** `OPEN`, `CLOSED`, `VACANT`. A vacant store has no owner:
assigning one opens it, removing one makes it vacant. `hidden` stores are seen
only by game owners (A4 became the cargo bay, A6 is the MyL-E Store; both are
landmarks on the map and take no uploads).

**A handover is a fresh start.** The new owner gets the templates and what they
upload themselves, never the previous owner's files (`ownerSince`). A file still
in review stays in the queue, marked as from the previous owner.

**Shop names** are suggested by the owner and shown once a game owner approves.

**Roles.**
- *Game owner* — Discord ID in `ADMIN_DISCORD_IDS` (fixed, can't be removed in the
  portal, so there is always a way back in) or in the `GameOwner` table (added on
  the People page). Always full access.
- *Store owner* — verified member assigned to ≥1 store. Manages own stores.
- *Member* — verified. Browses the mall. Store owners are members in stores that
  aren't theirs.

**Permissions.** Game owners switch what store owners and members may do
(`RolePermissions`, one row; the defaults are in `services/access.ts`). Role and
permissions are read again on every request (`request.access`), so a change also
reaches people already logged in. Decide through `abilities()` in
`store-service`, never by role alone. A new permission = a column plus migration,
a default in `access.ts`, a check in `abilities()` or the DTO, and a row in the
frontend's `PermissionsPage`.

**Debug role preview.** Game owners can act as another role via a signed session
override (`routes/debug.ts`). Registered only when `PUBLIC_BASE_URL` is
localhost — must never be reachable on the deployed site. Keep it that way.

## Conventions and gotchas

- **Migrations, never `db push`.** Edit `schema.prisma`, run `npm run db:migrate`
  against a *dev* database (it needs a shadow DB), commit
  `prisma/migrations/`. The API container runs `migrate deploy` at startup, so
  what ships is exactly the reviewed SQL. Production was baselined at `0_init`
  on 2026-07-20; don't regenerate or rewrite that migration.
- **Notifications are best-effort.** `NotificationLog` is both the log (exact
  text, recipient, result) and the send queue: a store action only adds a row,
  and `services/notifier.ts` sends it in the background and retries while the
  bot is away. A DM must never block or fail the store action. Adding one = a
  method in `notifier.ts`, a call site, a switch in `schema.prisma` and
  `routes/settings.ts`, and its label in the frontend's `utils/status.ts` and
  `SettingsPage`.
- **Lock the store first.** Anything that numbers, publishes, hands over or names
  a store takes `lockStore` inside its transaction, so simultaneous requests
  can't collide.
- **Uploads** live on the `store_files` volume (`STORE_FILES_DIR`); the DB stores
  metadata only. Accepted: `.rbxl`, `.rbxlx`, up to `MAX_UPLOAD_BYTES` (250 MB).
- **Permission checks belong in the backend.** Hiding UI is not access control —
  every owner/admin route re-checks the role server-side.
- **Owner picker** comes from the bot (`BOT_NOTIFY_URL`): only Bloxlink-verified
  members sharing the bot's Discord server. Empty URL disables DMs *and* the
  picker — handle that path gracefully. A bot that doesn't answer is a 503
  `bot_unavailable`, never "not verified".
- **Errors** are `{ error, message }`. The frontend shows `message` as is
  (`errorMessage` in `api/client.ts`), so write it for the person reading it.
- **Moving a store in the game** means editing `utils/mall.ts`. A store missing
  there still works and is listed below the map.
- **Sign colours carry meaning**, as in the game: orange for floors and finding
  your way, blue for stores, pink only for "yours".
- Frontend server state goes through React Query; invalidate the relevant keys
  after mutations rather than refetching manually.
- Ten initial stores (A1–A3, A5 floor 1, B1–B6 floor 2, all vacant) are seeded
  only into an empty database; after that stores are managed in the portal, and
  a deleted store stays deleted.
