# SWB Free Zone Platform

Back office for the free zone licensing and services platform. This repository holds **Phase 1: back-office foundation** and **Phase 2: configuration core**. See [PROJECT_PLAN.md](PROJECT_PLAN.md) for the full roadmap.

## What Phase 1 includes

| Area | What works |
| --- | --- |
| Sign-in | Staff sign in through Keycloak (OIDC code flow with PKCE). The session is server-side in Redis, held in an httpOnly cookie. |
| Staff users | Invite (Keycloak sends a verify-email + set-password link), edit, assign roles, deactivate/reactivate (ends all sessions), resend invite, password reset |
| Roles & permissions | Roles with team and reporting line, a permission matrix, a protected Super Admin role, a guard so at least one super admin always remains |
| Leave | Staff leave with overlap checks. "On leave today" shows on the dashboard and the user list. |
| Audit log | Every sign-in and change, with actor, IP, request id and before/after values. Filterable, with a diff view. |
| Notifications | In-app bell and list. Email goes through a BullMQ queue to SMTP (Mailpit locally). |
| Files | Upload to S3-compatible storage (SeaweedFS locally). Downloads are streamed through the API with access checks. Used for profile photos. |
| UI | Black-and-white design, English and Arabic (RTL), light and dark themes, a collapsible sidebar, a ⌘K command menu |

## What Phase 2 adds

Admins can build a service with no code (form, process stages and document templates) and run requests through it.

| Area | What works |
| --- | --- |
| Multi-tenant | Each free zone is a tenant, chosen by the host name of the request. Every query is scoped to the tenant in the API. Sessions are bound to the tenant they signed in on. |
| Masters | Reference lists (countries, activities, legal forms, holidays, fees and more) in one engine. Built-in lists have fixed fields; admins can add custom lists with their own fields. CSV import (checked in full before anything is saved), CSV export and a template download. |
| Forms | In-house form builder: sections, 13 field types, validation rules, conditional fields, and fields picked from master lists. Live preview. Versioned: drafts, publish, retire. |
| Processes | Process builder: work stages with parallel tasks, queues, automatic or manual assignment, SLAs in working hours, decisions (complete, go to stage, ask the applicant for more information), field access per stage, and documents, emails and WhatsApp messages on stage entry. Live checks block publishing a broken flow. |
| Queues | Groups of staff, defined by roles. Auto-assignment picks the available member with the fewest open tasks and skips staff who are away or on leave. |
| Templates | Documents (HTML to PDF through Gotenberg), emails and WhatsApp texts with `{{ variable \| filter }}` placeholders, live preview and English/Arabic versions. |
| Services | Link a form and a process. A readiness checklist must pass before a service can be activated. Inactive services can be test-run. |
| Requests and tasks | Staff start requests for applicants, submit them, work tasks (claim, release, reassign, decide), return them for more information and see the activity log and generated documents. An SLA sweep every 5 minutes flags overdue tasks. |
| Settings | Tenant name and working calendar (time zone, working days and hours). Public holidays come from the Holidays master. |

Each request keeps the form and process version it started on, so publishing a new version never changes requests already running. WhatsApp messages are prepared and logged; sending them comes with the integrations phase.

## Run it locally (Docker)

Prerequisite: Docker Desktop with about 6 GB of memory.

```bash
cp .env.example .env      # first time only
docker compose up --build
```

The first start takes a few minutes: Keycloak builds its database and imports the realm. After that:

| Service | URL | Login |
| --- | --- | --- |
| **Back office** | http://localhost:3100 | `admin@swb.local` / `Admin@12345` |
| API (direct) | http://localhost:4100/api/health | — |
| Keycloak admin console | http://localhost:8180/admin | `kcadmin` / `kcadmin_local_pw` |
| Mailpit (all outgoing email) | http://localhost:8125 | — |
| Gotenberg (HTML to PDF) | internal only (`gotenberg:3000`) | — |
| Postgres | `localhost:5442` | `swb` / `swb_local_pw`, database `swb` |
| Redis | `localhost:6389` | — |

Host ports are shifted (3100, 4100, 5442, ...) so they don't clash with other local projects.

Code changes in `apps/api` and `apps/admin` reload automatically. After changing a `package.json`, rebuild and renew the dependency volumes:

```bash
docker compose up --build -V api admin
```

Stop with `docker compose down`. Add `-v` to also wipe the database, Keycloak and stored files.

## Repository layout

```
apps/
  api/      NestJS modular monolith (TypeScript, Prisma, PostgreSQL, Redis, BullMQ)
    prisma/   schema, migrations, seed (permissions, starter roles, bootstrap admin)
    src/      auth · users · roles · leaves · audit · files · notifications · dashboard · health
              tenants · masters · forms · processes · templates · workflow (engine, requests, tasks, services)
  admin/    Next.js back-office app (React, Tailwind, shadcn-style components, next-intl)
    messages/ en.json and ar.json
docker/
  keycloak/ staff realm import + black-and-white login theme
  postgres/ init script (creates the keycloak database)
  seaweedfs/ local S3 credentials
docs/brand/ original logo + monochrome versions
```

## How access works

1. The browser only talks to the admin app (`:3100`). `/api/*` is proxied to the API, so the session cookie stays first-party.
2. `/api/auth/login` redirects to Keycloak. The callback exchanges the code over the internal Docker network, verifies the ID token and creates a Redis session.
3. A staff user must already exist in the back office (invited, or the seeded admin). A Keycloak login with no matching staff record is refused.
4. Every API route needs a session unless marked `@Public()`. Routes marked `@RequirePermissions(...)` also need those permissions. Mutating requests must send the `X-SWB-CSRF: 1` header.
5. Permission codes live in `apps/api/src/auth/permissions.ts`. Add new codes there and the seed syncs them into the database.

## Tenants

Each free zone is a tenant with its own staff, roles, masters, forms, processes, templates and requests. The API picks the tenant from the host name the browser used. A host no tenant claims falls back to `DEFAULT_TENANT_CODE` (`swb`), which owns `localhost`.

Create another tenant:

```bash
docker compose exec api pnpm tenant:create --code zone2 --name "Zone Two" --domain zone2.localhost --admin admin@zone2.local
```

This adds the tenant, its starter roles, queues, templates and masters, an example service (leave it out with `--no-example`), and the first admin in Keycloak. All tenants share one Keycloak realm, so the same email can only be an account in one tenant.

The admin's invite email is sent only once Keycloak accepts the tenant's address. If the script reports an invalid redirect URI, add `https://<domain>/*` (or `http://` locally) to the **backoffice** client in the Keycloak admin console under Valid redirect URIs, Valid post logout redirect URIs and Web origins, then run the same command again. It is safe to re-run.

## Useful commands

```bash
corepack pnpm install                                     # host install, for the editor and type checks
corepack pnpm --filter @swb/api test                      # API unit tests
corepack pnpm --filter @swb/api typecheck
corepack pnpm --filter @swb/admin typecheck
docker compose exec api pnpm prisma migrate dev --name <change>   # new database migration
docker compose logs -f api                                 # follow API logs
docker compose exec api pnpm tenant:create                 # prints its options (see Tenants above)
```

## Local-only settings to change before any shared environment

- Every password and secret in `.env` and `docker/keycloak/realm-staff.json` (client secrets, admin password).
- `sslRequired` in the staff realm (`none` locally; use `external` or `all` behind HTTPS) and `COOKIE_SECURE=true`. Remove the `keycloak-setup` service, which turns HTTPS off for the master realm so the admin console works locally.
- Tenant isolation is enforced in the API only. Add PostgreSQL row-level security as a second safeguard before go-live.
- Keycloak runs in `start-dev` mode here. Use `start` with a production database and hostname configuration in other environments.

## Notes

- **Keycloak 26.8** checks an admin-API audience. The `backoffice-service` client therefore needs the `kc-admin-api` client scope (already set in the realm file). Without it, inviting staff fails with "identity_provider_error 401".
- Locally, the audit log records the admin container's IP. Behind a real load balancer, the client IP comes from `X-Forwarded-For`.
